import {
  UNIT_STATS,
  isCustomUnitId,
  type UnitStats,
  type UnitType,
} from './engine';
import {
  getDefaultFormationId,
  listDeletedFormations,
  listFormations,
  replaceDeletedFormations,
  replaceFormations,
  setDefaultFormationId,
  type SavedFormation,
} from './formations';
import {
  getDefaultLevelId,
  listDeletedLevels,
  listLevels,
  replaceDeletedLevels,
  replaceLevels,
  setDefaultLevelId,
  type SavedLevel,
} from './levels';
import { setPersistHook, silencePersist } from './persist-hook';
import { mergeByUpdatedAt, mergeDeleted, pruneDeleted } from './store-merge';
import {
  aiChecklistAreStock,
  applyRemoteAiChecklist,
  getAiChecklist,
  persistAiChecklist,
  sanitizeAiChecklist,
} from './ai-config';
import {
  applyRemoteUnitStats,
  listDeletedUnits,
  persistUnitStats,
  replaceDeletedUnits,
  unitStatsAreStock,
} from './units';

export { mergeByUpdatedAt, mergeDeleted, pruneDeleted } from './store-merge';

export type ServerStatus = 'checking' | 'ok' | 'local' | 'err';

export type ServerStore = {
  units: Partial<Record<UnitType, Partial<UnitStats>>> | null;
  aiChecklist: ReturnType<typeof getAiChecklist> | null;
  levels: SavedLevel[];
  defaultLevelId: string | null;
  formations: SavedFormation[];
  defaultFormationId: string | null;
  deletedLevels: Record<string, number>;
  deletedFormations: Record<string, number>;
  /** Deleted custom units (id → ms). A tombstone beats any roster that still lists the unit. */
  deletedUnits: Record<string, number>;
};

const API_URL = `${import.meta.env.BASE_URL}api.php`;
const AUDIO_URL = `${API_URL}?audio=1`;
const SAVE_KEY = 'warchess-oneshot';

export async function listLevelAudio(): Promise<string[]> {
  const res = await fetch(AUDIO_URL, { cache: 'no-store', headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('could not list audio');
  const data = (await res.json()) as { files?: unknown };
  if (!Array.isArray(data.files)) return [];
  return data.files.filter((f): f is string => typeof f === 'string');
}

export async function uploadLevelAudio(file: File): Promise<string> {
  const body = new FormData();
  body.append('file', file, file.name);
  const res = await fetch(AUDIO_URL, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'X-Warchess-Key': SAVE_KEY },
    body,
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; file?: string; error?: string } | null;
  if (!res.ok || !data?.ok || typeof data.file !== 'string' || !data.file) {
    throw new Error(data?.error || 'upload failed');
  }
  return data.file;
}

export async function deleteLevelAudio(file: string): Promise<void> {
  const name = file.replace(/\\/g, '/').split('/').pop() ?? '';
  if (!name) throw new Error('bad audio name');
  const res = await fetch(`${AUDIO_URL}&delete=${encodeURIComponent(name)}`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'X-Warchess-Key': SAVE_KEY, Accept: 'application/json' },
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'delete failed');
  }
}

let status: ServerStatus = 'checking';
let timer = 0;
const listeners = new Set<(s: ServerStatus) => void>();

export function getServerStatus(): ServerStatus {
  return status;
}

export function onServerStatus(fn: (s: ServerStatus) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setStatus(next: ServerStatus): void {
  status = next;
  for (const fn of listeners) fn(next);
}

function asDeletedMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [id, ts] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(ts);
    if (id && Number.isFinite(n) && n > 0) out[id] = n;
  }
  return out;
}

async function pullStore(): Promise<ServerStore | null> {
  try {
    const res = await fetch(API_URL, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<ServerStore>;
    if (!data || typeof data !== 'object') return null;
    return {
      units: data.units && typeof data.units === 'object' ? data.units : null,
      aiChecklist:
        data.aiChecklist && typeof data.aiChecklist === 'object' ? data.aiChecklist : null,
      levels: Array.isArray(data.levels) ? data.levels : [],
      defaultLevelId: data.defaultLevelId ?? null,
      formations: Array.isArray(data.formations) ? data.formations : [],
      defaultFormationId: data.defaultFormationId ?? null,
      deletedLevels: asDeletedMap(data.deletedLevels),
      deletedFormations: asDeletedMap(data.deletedFormations),
      deletedUnits: asDeletedMap(data.deletedUnits),
    };
  } catch {
    return null;
  }
}

function itemStamp(items: { id: string; updatedAt?: number }[]): string {
  return items
    .map((item) => `${item.id}:${Number(item.updatedAt) || 0}`)
    .sort()
    .join('|');
}

function deletedStamp(map: Record<string, number>): string {
  return Object.entries(map)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, ts]) => `${id}:${ts}`)
    .join('|');
}

function localStore(): ServerStore {
  return {
    units: UNIT_STATS,
    aiChecklist: getAiChecklist(),
    levels: listLevels(),
    defaultLevelId: getDefaultLevelId(),
    formations: listFormations(),
    defaultFormationId: getDefaultFormationId(),
    deletedLevels: listDeletedLevels(),
    deletedFormations: listDeletedFormations(),
    deletedUnits: listDeletedUnits(),
  };
}

function rosterCustomCount(
  units: Partial<Record<string, Partial<UnitStats>>> | null | undefined,
  deleted: Record<string, number> = {},
): number {
  if (!units || typeof units !== 'object') return 0;
  return Object.keys(units).filter((id) => isCustomUnitId(id) && !(deleted[id] > 0)).length;
}

/** Roster without the units a tombstone covers. */
function stripDeletedUnits(
  units: Partial<Record<string, Partial<UnitStats>>> | null,
  deleted: Record<string, number>,
): Partial<Record<string, Partial<UnitStats>>> | null {
  if (!units) return units;
  const out: Partial<Record<string, Partial<UnitStats>>> = {};
  for (const [id, stats] of Object.entries(units)) {
    if (!(deleted[id] > 0)) out[id] = stats;
  }
  return out;
}

function unitsStamp(
  units: Partial<Record<string, Partial<UnitStats>>> | null | undefined,
): string {
  if (!units || typeof units !== 'object') return '';
  return Object.keys(units)
    .sort()
    .map((id) => {
      const u = units[id];
      if (!u || typeof u !== 'object') return id;
      const ap =
        u.actionPoints ??
        (u as { stamina?: number }).stamina ??
        '';
      return `${id}:${u.hp ?? ''}:${u.hexArmor ? 1 : 0}:${ap}`;
    })
    .join('|');
}

/** Keep the richer roster (customs / tuned stock). Never let stock-only clobber. */
function pickUnitsRoster(
  remote: Partial<Record<string, Partial<UnitStats>>> | null,
  local: Partial<Record<string, Partial<UnitStats>>> | null,
): Partial<Record<string, Partial<UnitStats>>> | null {
  if (!remote) return local;
  if (!local) return remote;
  const rc = rosterCustomCount(remote);
  const lc = rosterCustomCount(local);
  if (rc !== lc) return rc > lc ? remote : local;
  // Same custom count: prefer remote (shared units.json) when local is stock-shaped.
  if (lc === 0 && unitStatsAreStock()) return remote;
  return remote;
}

export async function pushStore(): Promise<boolean> {
  const body = localStore();
  try {
    // Stock-only local must not overwrite a richer units.json on the server.
    if (rosterCustomCount(body.units, body.deletedUnits) === 0) {
      const remote = await pullStore();
      if (remote && rosterCustomCount(remote.units, mergeDeleted(body.deletedUnits, remote.deletedUnits)) > 0) {
        applyRemoteUnitStats(remote.units!);
        persistUnitStats();
        body.units = UNIT_STATS;
      }
    }
    const res = await fetch(API_URL, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Warchess-Key': SAVE_KEY,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      setStatus('err');
      return false;
    }
    setStatus('ok');
    return true;
  } catch {
    setStatus(status === 'ok' ? 'err' : 'local');
    return false;
  }
}

/** Cancel the debounce and POST now. Save buttons should await this. */
export async function flushStore(): Promise<boolean> {
  window.clearTimeout(timer);
  timer = 0;
  return pushStore();
}

function queuePush(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    void pushStore();
  }, 450);
}

function applyMerged(store: ServerStore): void {
  silencePersist(() => {
    replaceDeletedUnits(store.deletedUnits);
    if (store.units) {
      applyRemoteUnitStats(store.units);
      persistUnitStats();
    }
    if (store.aiChecklist) {
      applyRemoteAiChecklist(store.aiChecklist);
      persistAiChecklist();
    }
    replaceLevels(store.levels);
    replaceDeletedLevels(store.deletedLevels);
    if (store.defaultLevelId) setDefaultLevelId(store.defaultLevelId);
    replaceFormations(store.formations);
    replaceDeletedFormations(store.deletedFormations);
    if (store.defaultFormationId) setDefaultFormationId(store.defaultFormationId);
  });
}

/** Pull shared JSON; merge by id. Newer updatedAt wins that map. */
export async function syncFromServer(): Promise<{
  applied: boolean;
  defaultLevelId: string | null;
}> {
  const remote = await pullStore();
  if (!remote) {
    setStatus('local');
    return { applied: false, defaultLevelId: null };
  }

  const local = localStore();
  const serverEmpty =
    remote.levels.length === 0 &&
    !remote.units &&
    !remote.aiChecklist &&
    remote.formations.length === 0;
  if (
    serverEmpty &&
    (local.levels.length > 0 ||
      !unitStatsAreStock() ||
      !aiChecklistAreStock() ||
      local.formations.length > 0)
  ) {
    const ok = await pushStore();
    if (!ok) setStatus('err');
    return { applied: false, defaultLevelId: getDefaultLevelId() };
  }

  const deletedLevels = pruneDeleted(
    mergeDeleted(local.deletedLevels, remote.deletedLevels),
    [...local.levels, ...remote.levels],
  );
  const deletedFormations = pruneDeleted(
    mergeDeleted(local.deletedFormations, remote.deletedFormations),
    [...local.formations, ...remote.formations],
  );
  const deletedUnits = mergeDeleted(local.deletedUnits, remote.deletedUnits);
  const mergedUnits = pickUnitsRoster(
    stripDeletedUnits(remote.units, deletedUnits),
    stripDeletedUnits(local.units, deletedUnits),
  );
  const merged: ServerStore = {
    units: mergedUnits,
    aiChecklist: sanitizeAiChecklist(remote.aiChecklist ?? local.aiChecklist),
    levels: mergeByUpdatedAt(local.levels, remote.levels, deletedLevels),
    defaultLevelId: remote.defaultLevelId ?? local.defaultLevelId,
    formations: mergeByUpdatedAt(local.formations, remote.formations, deletedFormations),
    defaultFormationId: remote.defaultFormationId ?? local.defaultFormationId,
    deletedLevels,
    deletedFormations,
    deletedUnits,
  };

  const checklistStamp = (c: ServerStore['aiChecklist']) =>
    c ? JSON.stringify(c) : '';

  const localUnitsStamp = unitsStamp(UNIT_STATS);
  const unitsChanged = unitsStamp(merged.units) !== localUnitsStamp;

  const changed =
    unitsChanged ||
    itemStamp(merged.levels) !== itemStamp(local.levels) ||
    itemStamp(merged.formations) !== itemStamp(local.formations) ||
    deletedStamp(merged.deletedLevels) !== deletedStamp(local.deletedLevels) ||
    deletedStamp(merged.deletedFormations) !== deletedStamp(local.deletedFormations) ||
    deletedStamp(merged.deletedUnits) !== deletedStamp(local.deletedUnits) ||
    checklistStamp(merged.aiChecklist) !== checklistStamp(local.aiChecklist);

  if (changed) applyMerged(merged);

  const needsPush =
    unitsStamp(merged.units) !== unitsStamp(remote.units) ||
    itemStamp(merged.levels) !== itemStamp(remote.levels) ||
    itemStamp(merged.formations) !== itemStamp(remote.formations) ||
    deletedStamp(merged.deletedLevels) !== deletedStamp(remote.deletedLevels) ||
    deletedStamp(merged.deletedFormations) !== deletedStamp(remote.deletedFormations) ||
    deletedStamp(merged.deletedUnits) !== deletedStamp(remote.deletedUnits) ||
    checklistStamp(merged.aiChecklist) !== checklistStamp(remote.aiChecklist);
  if (needsPush) {
    const ok = await pushStore();
    if (!ok) setStatus('err');
  } else {
    setStatus('ok');
  }

  return { applied: changed, defaultLevelId: getDefaultLevelId() };
}

setPersistHook(queuePush);

window.addEventListener('pagehide', () => {
  window.clearTimeout(timer);
  timer = 0;
  void pushStore();
});
