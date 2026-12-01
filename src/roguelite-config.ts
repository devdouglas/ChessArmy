/**
 * Roguelite rules config: prices, unlocks, in-run availability, regions, globals.
 * "Regions" are terrain-generator presets (not campaign-map provinces).
 * Shipped defaults live in public/data/roguelite.json and match the previous
 * hard-coded constants. The admin page can override them in localStorage;
 * Export downloads a JSON file you can drop back into public/data/.
 */
import {
  PROMOTION_TOKEN_TYPES,
  TOKEN_LABEL,
  UNIT_TOKEN_LABEL,
  isBreakableObstacleType,
  statsOf,
  type BreakableObstacleType,
  type PromotionTokenType,
  type UnitType,
} from './engine';
import { UNIT_STATS, UNIT_TYPES } from './roster';
import { BLESSING_LABEL, BLESSING_TYPES, isBlessingType, type BlessingType } from './blessings';
import {
  BUILTIN_TERRAIN_PRESETS,
  getTerrainPreset,
  listBuiltinTerrainPresets,
  listUserTerrainPresets,
} from './terrain-gen';

export const ROGUE_CONFIG_VERSION = 1;
export const ROGUE_CONFIG_STORAGE_KEY = 'chessarmy-roguelite-config-v1';
/** Previous admin save, kept so an accidental overwrite can be undone. */
export const ROGUE_CONFIG_BACKUP_KEY = 'chessarmy-roguelite-config-backup-v1';
export const ROGUE_PROGRESS_STORAGE_KEY = 'chessarmy-roguelite-progress-v1';

export const ROGUE_UNLOCK_TYPES = [
  'always',
  'never',
  'playGames',
  'reachBattle',
  'killUnits',
  'haveCoins',
  'reachBattleNoLoss',
  'winWithUnits',
  'killsWith',
  'breakObstacles',
] as const;

export type RogueUnlockType = (typeof ROGUE_UNLOCK_TYPES)[number];
export { BREAKABLE_OBSTACLE_TYPES, isBreakableObstacleType, type BreakableObstacleType } from './engine';

/** A single unlock condition. All conditions on a unit/promo must be met. */
export type RogueUnlockCondition =
  | { type: 'always' }
  | { type: 'never' }
  | { type: 'playGames'; count: number }
  | { type: 'reachBattle'; battle: number }
  | { type: 'killUnits'; count: number; unitType: string | null }
  | { type: 'haveCoins'; count: number }
  | { type: 'reachBattleNoLoss'; battle: number }
  | { type: 'winWithUnits'; count: number; unitType: string }
  | { type: 'killsWith'; count: number; unitType: string }
  | { type: 'breakObstacles'; count: number; obstacleType: BreakableObstacleType | null };

/** All conditions must be met. Empty means always. */
export type RogueUnlock = RogueUnlockCondition[];

export const ROGUE_UNLOCK_TYPE_LABEL: Record<RogueUnlockType, string> = {
  always: 'Always',
  never: 'Never',
  playGames: 'Play games',
  reachBattle: 'Reach battle',
  killUnits: 'Kill units',
  haveCoins: 'Have coins',
  reachBattleNoLoss: 'Reach battle with no losses',
  winWithUnits: 'Win with units',
  killsWith: 'Kills with units',
  breakObstacles: 'Break obstacles',
};

export type RogueGlobals = {
  startGold: number;
  goalBattles: number;
  startCount: number;
  shopSize: number;
  promoCost: number;
  firstPromoFree: boolean;
  enemyPromoStart: number;
  scoutRegenPer: number;
  wealthyGoldPer: number;
  starGoldPerStar: number;
  endlessAfterGoal: boolean;
};

/**
 * A map-generation preset as used in roguelite (the Regions admin list).
 */
export type RogueRegionCfg = {
  enabled: boolean;
  fromBattle: number;
  toBattle: number | null;
  weight: number;
};

export type RogueRegionInfo = {
  id: string;
  name: string;
  difficulty: number;
  builtin?: boolean;
};

export type RogueUnitCfg = {
  used: boolean;
  unlock: RogueUnlock;
  fromBattle: number;
  toBattle: number | null;
  /** Gold cost. null = use the unit's value stat (legacy). */
  price: number | null;
  inShop: boolean;
  inStartPool: boolean;
  inEnemyPool: boolean;
};

export type RoguePromoCfg = {
  used: boolean;
  unlock: RogueUnlock;
  fromBattle: number;
  inShop: boolean;
  enemyAllowed: boolean;
};

export type RogueBlessingCfg = {
  used: boolean;
  unlock: RogueUnlock;
  fromBattle: number;
};

/** Hex radius bounds for roguelite battle maps (the default map is 5). */
export const ROGUE_MAP_RADIUS_MIN = 3;
export const ROGUE_MAP_RADIUS_MAX = 9;
const GOAL_LIST_MAX = 12;

/** What the player is handed for winning a goal battle. */
export type RogueGoalPrize = {
  gold: number;
  /** Units added to the army (units from other eras than the run's are skipped). */
  units: UnitType[];
  /** Permanent promotions, each stamped on a random survivor with a free slot. */
  promos: PromotionTokenType[];
  blessings: BlessingType[];
};

/** Rules that change from the battle after the goal onward. Later goals override earlier ones. */
export type RogueGoalEffects = {
  /** Hex radius of battle maps. null = unchanged. */
  mapRadius: number | null;
  /** Enemy promotions are active from the next battle (never later than they already are). */
  enemyPromosOn: boolean;
  /** One-off extra enemy units added for the next battle (they stay in the enemy army). */
  enemyExtraUnits: number;
  /** From the next battle on, the highest-value cavalry (mounted) unit in the army also gets the General promotion. */
  cavalryGeneral: boolean;
  /** Victory shop size from the next battle. null = unchanged. */
  shopSize: number | null;
};

/** A goal battle: winning `battle` pays the prize and applies the effects. The last goal ends the level. */
export type RogueGoalCfg = {
  battle: number;
  title: string;
  prize: RogueGoalPrize;
  effects: RogueGoalEffects;
};

export type RogueConfig = {
  version: number;
  globals: RogueGlobals;
  /** Sorted by battle, unique battles, never empty. The last one is `globals.goalBattles`. */
  goals: RogueGoalCfg[];
  units: Record<string, Partial<RogueUnitCfg>>;
  promotions: Record<string, Partial<RoguePromoCfg>>;
  /** Missing in older files: every blessing defaults to enabled and unlocked. */
  blessings?: Record<string, Partial<RogueBlessingCfg>>;
  regions: Record<string, Partial<RogueRegionCfg>>;
};

export type RogueProgress = {
  runsCompleted: number;
  bestBattle: number;
  regionsCleared: string[];
  /** Roguelite runs started. Migrated up to at least `runsCompleted`. */
  gamesPlayed: number;
  /** Enemy units killed, keyed by unit type. */
  kills: Record<string, number>;
  /** Highest purse seen in a run (after rewards or purchases). */
  maxCoins: number;
  /** Highest battle started or won in a run with no player unit lost. */
  bestNoLossBattle: number;
  /** Best living count of each unit type in a winning player army. */
  winsWith: Record<string, number>;
  /** Obstacles fully broken or felled, keyed by token type. */
  broken: Record<string, number>;
  /** Enemy kills scored by the player's unit type. */
  killsBy: Record<string, number>;
  /** Unlock ids (`u:type` / `p:id` / `b:id`) already toasted. */
  seenUnlocks: string[];
};

export type RoguePoolPurpose = 'shop' | 'start' | 'enemy';

export const DEFAULT_ROGUE_GLOBALS: RogueGlobals = {
  startGold: 0,
  goalBattles: 10,
  startCount: 2,
  shopSize: 3,
  promoCost: 1,
  firstPromoFree: true,
  enemyPromoStart: 7,
  scoutRegenPer: 2,
  wealthyGoldPer: 1,
  starGoldPerStar: 1,
  endlessAfterGoal: true,
};

function int(n: unknown, fallback: number, min = 0, max = 999): number {
  const v = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(v)));
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/** Prefer `used`; accept legacy `listed` from older JSON / localStorage. */
function usedFlag(raw: { used?: unknown; listed?: unknown } | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  if (typeof raw.used === 'boolean') return raw.used;
  if (typeof raw.listed === 'boolean') return raw.listed;
  return fallback;
}

function sanitizeUnlockCondition(raw: unknown): RogueUnlockCondition | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as {
    type?: unknown;
    battle?: unknown;
    count?: unknown;
    unitType?: unknown;
    regionId?: unknown;
  };
  let t = src.type;
  // Migrate old single-condition kinds.
  if (t === 'battleAtLeast') t = 'reachBattle';
  if (t === 'runsCompleted') t = 'playGames';
  if (t === 'regionCleared') return { type: 'always' };
  if (t === 'never') return { type: 'never' };
  if (t === 'playGames') return { type: 'playGames', count: int(src.count, 1, 1, 999) };
  if (t === 'reachBattle') return { type: 'reachBattle', battle: int(src.battle, 1, 1, 999) };
  if (t === 'killUnits') {
    const typ = String(src.unitType ?? '').trim();
    return { type: 'killUnits', count: int(src.count, 1, 1, 9999), unitType: typ || null };
  }
  if (t === 'haveCoins') return { type: 'haveCoins', count: int(src.count, 1, 1, 9999) };
  if (t === 'reachBattleNoLoss') {
    return { type: 'reachBattleNoLoss', battle: int(src.battle, 1, 1, 999) };
  }
  if (t === 'winWithUnits') {
    const typ = String(src.unitType ?? '').trim();
    return { type: 'winWithUnits', count: int(src.count, 1, 1, 99), unitType: typ };
  }
  if (t === 'killsWith') {
    const typ = String(src.unitType ?? '').trim();
    return { type: 'killsWith', count: int(src.count, 1, 1, 9999), unitType: typ };
  }
  if (t === 'breakObstacles') {
    const typ = String((src as { obstacleType?: unknown }).obstacleType ?? '').trim();
    return {
      type: 'breakObstacles',
      count: int(src.count, 1, 1, 9999),
      obstacleType: isBreakableObstacleType(typ) ? typ : null,
    };
  }
  if (t === 'always') return { type: 'always' };
  return null;
}

export function sanitizeUnlock(raw: unknown): RogueUnlock {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  const out: RogueUnlockCondition[] = [];
  for (const item of list) {
    const c = sanitizeUnlockCondition(item);
    if (c) out.push(c);
  }
  // never already fails; drop redundant always when mixed with real conditions.
  const meaningful = out.filter((c) => c.type !== 'always');
  if (meaningful.some((c) => c.type === 'never')) return [{ type: 'never' }];
  if (!meaningful.length) return [{ type: 'always' }];
  return meaningful;
}

export function defaultUnitCfg(type: UnitType): RogueUnitCfg {
  const rec = !!UNIT_STATS[type]?.recruitable;
  return {
    used: rec,
    unlock: [{ type: 'always' }],
    fromBattle: 1,
    toBattle: null,
    price: null,
    inShop: rec,
    inStartPool: rec,
    inEnemyPool: rec,
  };
}

export function defaultPromoCfg(id: PromotionTokenType): RoguePromoCfg {
  const isGeneral = id === 'general';
  return {
    used: !isGeneral,
    // Range +1 (damage) is earned: play 3 games to unlock it.
    unlock: id === 'rangeDmg1' ? [{ type: 'playGames', count: 3 }] : [{ type: 'always' }],
    fromBattle: 1,
    inShop: !isGeneral,
    enemyAllowed: id !== 'general' && id !== 'scout' && id !== 'wealthy',
  };
}

function mergeUnit(type: UnitType, raw?: Partial<RogueUnitCfg>): RogueUnitCfg {
  const d = defaultUnitCfg(type);
  if (!raw) return d;
  const toBattle =
    raw.toBattle == null || raw.toBattle === ('' as unknown)
      ? d.toBattle
      : int(raw.toBattle, d.toBattle ?? 0, 1, 999);
  return {
    used: usedFlag(raw, d.used),
    unlock: raw.unlock ? sanitizeUnlock(raw.unlock) : d.unlock,
    fromBattle: raw.fromBattle == null ? d.fromBattle : int(raw.fromBattle, d.fromBattle, 1, 999),
    toBattle: raw.toBattle == null ? d.toBattle : toBattle,
    price: raw.price == null || raw.price === ('' as unknown) ? d.price : int(raw.price, 0, 0, 9999),
    inShop: bool(raw.inShop, d.inShop),
    inStartPool: bool(raw.inStartPool, d.inStartPool),
    inEnemyPool: bool(raw.inEnemyPool, d.inEnemyPool),
  };
}

function mergePromo(id: PromotionTokenType, raw?: Partial<RoguePromoCfg>): RoguePromoCfg {
  const d = defaultPromoCfg(id);
  if (!raw) return d;
  return {
    used: usedFlag(raw, d.used),
    unlock: raw.unlock ? sanitizeUnlock(raw.unlock) : d.unlock,
    fromBattle: raw.fromBattle == null ? d.fromBattle : int(raw.fromBattle, d.fromBattle, 1, 999),
    inShop: bool(raw.inShop, d.inShop),
    enemyAllowed: bool(raw.enemyAllowed, d.enemyAllowed),
  };
}

function defaultBlessingCfg(_id: BlessingType): RogueBlessingCfg {
  return { used: true, unlock: sanitizeUnlock({ type: 'always' }), fromBattle: 1 };
}

function mergeBlessing(id: BlessingType, raw?: Partial<RogueBlessingCfg>): RogueBlessingCfg {
  const d = defaultBlessingCfg(id);
  if (!raw) return d;
  return {
    used: usedFlag(raw, d.used),
    unlock: raw.unlock ? sanitizeUnlock(raw.unlock) : d.unlock,
    fromBattle: raw.fromBattle == null ? d.fromBattle : int(raw.fromBattle, d.fromBattle, 1, 999),
  };
}

/** Same battle windows Auto used before regions were configurable: 1, 4, or 8. */
export function defaultRegionFromBattle(difficulty: number): number {
  if (difficulty <= 1) return 1;
  if (difficulty === 2) return 4;
  return 8;
}

export function defaultRegionCfg(id: string): RogueRegionCfg {
  const p = getTerrainPreset(id) ?? BUILTIN_TERRAIN_PRESETS.find((x) => x.id === id);
  const difficulty = p?.difficulty ?? 1;
  return {
    enabled: difficulty > 0,
    fromBattle: defaultRegionFromBattle(difficulty),
    toBattle: null,
    weight: 1,
  };
}

function mergeRegion(id: string, raw?: Partial<RogueRegionCfg>): RogueRegionCfg {
  const d = defaultRegionCfg(id);
  if (!raw) return d;
  const toBattle =
    raw.toBattle == null || raw.toBattle === ('' as unknown)
      ? d.toBattle
      : int(raw.toBattle, d.toBattle ?? 0, 1, 999);
  return {
    enabled: bool(raw.enabled, d.enabled),
    fromBattle: raw.fromBattle == null ? d.fromBattle : int(raw.fromBattle, d.fromBattle, 1, 999),
    toBattle: raw.toBattle == null ? d.toBattle : toBattle,
    weight: raw.weight == null ? d.weight : int(raw.weight, d.weight, 0, 999),
  };
}

function rawRegionsMap(raw: unknown): Record<string, Partial<RogueRegionCfg>> {
  // Ignore leftover arrays from old Early/Late or campaign-map saves.
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, Partial<RogueRegionCfg>> = {};
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (id && val && typeof val === 'object' && !Array.isArray(val)) {
      out[id] = val as Partial<RogueRegionCfg>;
    }
  }
  return out;
}

export function defaultRogueGoal(battle: number): RogueGoalCfg {
  return {
    battle: int(battle, 10, 1, 999),
    title: '',
    prize: { gold: 0, units: [], promos: [], blessings: [] },
    effects: {
      mapRadius: null,
      enemyPromosOn: false,
      enemyExtraUnits: 0,
      cavalryGeneral: false,
      shopSize: null,
    },
  };
}

function idList<T extends string>(raw: unknown, ok: (v: unknown) => v is T): T[] {
  return Array.isArray(raw) ? raw.filter(ok).slice(0, GOAL_LIST_MAX) : [];
}

function isUnitTypeId(v: unknown): v is UnitType {
  return typeof v === 'string' && (UNIT_TYPES as readonly string[]).includes(v);
}

function isPrizePromo(v: unknown): v is PromotionTokenType {
  return (
    typeof v === 'string' &&
    v !== 'general' &&
    (PROMOTION_TOKEN_TYPES as readonly string[]).includes(v)
  );
}

function sanitizeGoal(raw: unknown): RogueGoalCfg | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as {
    battle?: unknown;
    title?: unknown;
    prize?: Partial<RogueGoalPrize>;
    effects?: Partial<RogueGoalEffects>;
  };
  if (src.battle == null) return null;
  const goal = defaultRogueGoal(int(src.battle, 10, 1, 999));
  goal.title = typeof src.title === 'string' ? src.title.trim().slice(0, 60) : '';
  const p = src.prize && typeof src.prize === 'object' ? src.prize : {};
  goal.prize = {
    gold: int(p.gold, 0, 0, 9999),
    units: idList(p.units, isUnitTypeId),
    promos: idList(p.promos, isPrizePromo),
    blessings: idList(p.blessings, isBlessingType),
  };
  const e = src.effects && typeof src.effects === 'object' ? src.effects : {};
  goal.effects = {
    mapRadius:
      e.mapRadius == null || (e.mapRadius as unknown) === ''
        ? null
        : int(e.mapRadius, 5, ROGUE_MAP_RADIUS_MIN, ROGUE_MAP_RADIUS_MAX),
    enemyPromosOn: bool(e.enemyPromosOn, false),
    enemyExtraUnits: int(e.enemyExtraUnits, 0, 0, 16),
    cavalryGeneral: bool(e.cavalryGeneral, false),
    shopSize:
      e.shopSize == null || (e.shopSize as unknown) === '' ? null : int(e.shopSize, 3, 1, 12),
  };
  return goal;
}

/** Sorted, unique battles. Falls back to one empty goal at `fallbackBattle` (the old goalBattles). */
export function sanitizeGoals(raw: unknown, fallbackBattle: number): RogueGoalCfg[] {
  const out: RogueGoalCfg[] = [];
  const seen = new Set<number>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const g = sanitizeGoal(item);
      if (!g || seen.has(g.battle)) continue;
      seen.add(g.battle);
      out.push(g);
      if (out.length >= GOAL_LIST_MAX) break;
    }
  }
  if (!out.length) out.push(defaultRogueGoal(fallbackBattle));
  out.sort((a, b) => a.battle - b.battle);
  return out;
}

export function sanitizeRogueConfig(raw: unknown): RogueConfig {
  const src = raw && typeof raw === 'object' ? (raw as Partial<RogueConfig>) : {};
  const g: Partial<RogueGlobals> = src.globals && typeof src.globals === 'object' ? src.globals : {};
  const globals: RogueGlobals = {
    startGold: int(g.startGold, DEFAULT_ROGUE_GLOBALS.startGold, 0, 9999),
    goalBattles: int(g.goalBattles, DEFAULT_ROGUE_GLOBALS.goalBattles, 1, 999),
    startCount: int(g.startCount, DEFAULT_ROGUE_GLOBALS.startCount, 1, 16),
    shopSize: int(g.shopSize, DEFAULT_ROGUE_GLOBALS.shopSize, 1, 12),
    promoCost: int(g.promoCost, DEFAULT_ROGUE_GLOBALS.promoCost, 0, 99),
    firstPromoFree: bool(g.firstPromoFree, DEFAULT_ROGUE_GLOBALS.firstPromoFree),
    enemyPromoStart: int(g.enemyPromoStart, DEFAULT_ROGUE_GLOBALS.enemyPromoStart, 1, 999),
    scoutRegenPer: int(g.scoutRegenPer, DEFAULT_ROGUE_GLOBALS.scoutRegenPer, 0, 20),
    wealthyGoldPer: int(g.wealthyGoldPer, DEFAULT_ROGUE_GLOBALS.wealthyGoldPer, 0, 20),
    starGoldPerStar: int(g.starGoldPerStar, DEFAULT_ROGUE_GLOBALS.starGoldPerStar, 0, 20),
    endlessAfterGoal: bool(g.endlessAfterGoal, DEFAULT_ROGUE_GLOBALS.endlessAfterGoal),
  };
  const rawRegions = rawRegionsMap((src as { regions?: unknown }).regions);
  const regionIds = new Set<string>([
    ...BUILTIN_TERRAIN_PRESETS.map((p) => p.id),
    ...Object.keys(rawRegions),
  ]);
  const regions: Record<string, Partial<RogueRegionCfg>> = {};
  for (const id of regionIds) {
    regions[id] = mergeRegion(id, rawRegions[id]);
  }
  const units: Record<string, Partial<RogueUnitCfg>> = {};
  if (src.units && typeof src.units === 'object') {
    for (const [id, val] of Object.entries(src.units)) {
      if (id && val && typeof val === 'object') units[id] = { ...(val as Partial<RogueUnitCfg>) };
    }
  }
  const promotions: Record<string, Partial<RoguePromoCfg>> = {};
  if (src.promotions && typeof src.promotions === 'object') {
    for (const [id, val] of Object.entries(src.promotions)) {
      if (id && val && typeof val === 'object') promotions[id] = { ...(val as Partial<RoguePromoCfg>) };
    }
  }
  const blessings: Record<string, Partial<RogueBlessingCfg>> = {};
  if (src.blessings && typeof src.blessings === 'object') {
    for (const [id, val] of Object.entries(src.blessings)) {
      if (isBlessingType(id) && val && typeof val === 'object') {
        blessings[id] = { ...(val as Partial<RogueBlessingCfg>) };
      }
    }
  }
  const goals = sanitizeGoals((src as { goals?: unknown }).goals, globals.goalBattles);
  // The last goal is the level end; keep the old single-number field in step with it.
  globals.goalBattles = goals[goals.length - 1]!.battle;
  return { version: ROGUE_CONFIG_VERSION, globals, goals, units, promotions, blessings, regions };
}

export const DEFAULT_ROGUE_CONFIG: RogueConfig = sanitizeRogueConfig({
  version: ROGUE_CONFIG_VERSION,
  globals: { ...DEFAULT_ROGUE_GLOBALS },
  units: {},
  promotions: {},
});

/** Local override wins from the first frame; shipped JSON only fills in when there is none. */
let current: RogueConfig = readLocalOverride() ?? structuredCloneDefault();
let loadedFromFile = false;
/** True once loadRogueConfig has merged shipped + local + server. Admin saves wait for this. */
let configReady = false;

/** Set while a local save has not reached the server. Survives reloads, so an offline edit is not lost. */
const ROGUE_UNPUSHED_KEY = 'chessarmy-roguelite-config-unpushed-v1';

function setUnpushed(on: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (on) localStorage.setItem(ROGUE_UNPUSHED_KEY, '1');
    else localStorage.removeItem(ROGUE_UNPUSHED_KEY);
  } catch {
    /* private mode */
  }
}

function hasUnpushed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(ROGUE_UNPUSHED_KEY);
  } catch {
    return false;
  }
}

/** Same save key as the level/unit store (sync.ts). */
const ROGUE_SERVER_KEY = 'warchess-oneshot';
/** Browser copy is the working copy; the server file is the saved copy (overwritten on every push). */
export type RogueServerState = 'idle' | 'saving' | 'saved' | 'offline';
let serverState: RogueServerState = 'idle';
let serverListener: ((s: RogueServerState) => void) | null = null;
let pushTimer = 0;
let pendingPush = false;

export function getRogueServerState(): RogueServerState {
  return serverState;
}

export function onRogueServerState(fn: ((s: RogueServerState) => void) | null): void {
  serverListener = fn;
}

function setServerState(next: RogueServerState): void {
  serverState = next;
  serverListener?.(next);
}

function rogueServerUrl(): string | null {
  if (typeof fetch === 'undefined' || typeof document === 'undefined') return null;
  return new URL('api.php?roguelite=1', document.baseURI).href;
}

/** POST the full config; the server replaces its file. */
async function postRogueConfig(body: string, keepalive: boolean): Promise<boolean> {
  const url = rogueServerUrl();
  if (!url) return false;
  try {
    const res = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      keepalive,
      headers: { 'Content-Type': 'application/json', 'X-Warchess-Key': ROGUE_SERVER_KEY },
      body,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Push `current` now. Edits that land during the request queue another push. */
export async function flushRoguePush(): Promise<boolean> {
  clearTimeout(pushTimer);
  pushTimer = 0;
  if (!pendingPush) return serverState === 'saved';
  pendingPush = false;
  setServerState('saving');
  const body = JSON.stringify(current);
  const ok = await postRogueConfig(body, body.length < 60000);
  if (ok) {
    if (!pendingPush) setUnpushed(false);
    setServerState(pendingPush ? 'saving' : 'saved');
    return true;
  }
  pendingPush = true;
  setServerState('offline');
  return false;
}

function queueRoguePush(): void {
  pendingPush = true;
  setUnpushed(true);
  setServerState('saving');
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => void flushRoguePush(), 400);
}

if (typeof window !== 'undefined') {
  // Don't lose the last edit if the tab closes inside the debounce window.
  window.addEventListener('pagehide', () => {
    if (pendingPush) void flushRoguePush();
  });
}

/** Fetch the server copy. Server wins when it has one; otherwise a browser-only copy is pushed up. */
async function pullRogueServer(local: RogueConfig | null): Promise<void> {
  const url = rogueServerUrl();
  if (!url) return;
  let server: RogueConfig | null;
  try {
    const res = await fetch(url, { cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { config?: unknown };
    server = data.config ? sanitizeRogueConfig(data.config) : null;
  } catch {
    setServerState('offline');
    return;
  }
  // Unpushed local edit (saved while the server was unreachable): it wins over the server copy.
  if (server && !(local && hasUnpushed())) {
    current = server;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ROGUE_CONFIG_STORAGE_KEY, JSON.stringify(server));
      }
    } catch {
      /* private mode: server copy still applies this session */
    }
    setServerState('saved');
  } else if (local) {
    queueRoguePush();
  } else {
    setServerState('idle');
  }
}

export function isRogueConfigReady(): boolean {
  return configReady;
}

export function regionRogueCfg(id: string, cfg: RogueConfig = current): RogueRegionCfg {
  return mergeRegion(id, cfg.regions[id]);
}

function compareRogueRegionPresets(a: RogueRegionInfo, b: RogueRegionInfo, cfg: RogueConfig): number {
  if (a.difficulty !== b.difficulty) return a.difficulty - b.difficulty;
  const fa = regionRogueCfg(a.id, cfg).fromBattle;
  const fb = regionRogueCfg(b.id, cfg).fromBattle;
  if (fa !== fb) return fa - fb;
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/** Terrain presets ordered by difficulty, then from-battle, then name. */
export function listRogueRegionPresets(cfg: RogueConfig = current): RogueRegionInfo[] {
  const seen = new Set<string>();
  const out: RogueRegionInfo[] = [];
  const add = (row: RogueRegionInfo) => {
    if (!row.id || seen.has(row.id)) return;
    seen.add(row.id);
    out.push(row);
  };
  for (const p of listBuiltinTerrainPresets()) {
    add({ id: p.id, name: p.name, difficulty: p.difficulty, builtin: true });
  }
  for (const p of listUserTerrainPresets()) {
    add({ id: p.id, name: p.name, difficulty: p.difficulty, builtin: false });
  }
  for (const id of Object.keys(cfg.regions)) {
    if (seen.has(id)) continue;
    const p = getTerrainPreset(id);
    add({
      id,
      name: p?.name ?? id,
      difficulty: p?.difficulty ?? 1,
      builtin: !!p?.builtin,
    });
  }
  out.sort((a, b) => compareRogueRegionPresets(a, b, cfg));
  return out;
}

export function regionAvailableInBattle(id: string, battle: number, cfg: RogueConfig = current): boolean {
  const c = regionRogueCfg(id, cfg);
  if (!c.enabled || c.weight <= 0) return false;
  if (battle < c.fromBattle) return false;
  if (c.toBattle != null && battle > c.toBattle) return false;
  return true;
}

function knownRegionIds(cfg: RogueConfig = current): Set<string> {
  return new Set(listRogueRegionPresets(cfg).map((r) => r.id));
}

function structuredCloneDefault(): RogueConfig {
  return sanitizeRogueConfig(DEFAULT_ROGUE_CONFIG);
}

export function getRogueConfig(): RogueConfig {
  return current;
}

export function unitRogueCfg(type: UnitType): RogueUnitCfg {
  return mergeUnit(type, current.units[type]);
}

export function promoRogueCfg(id: PromotionTokenType): RoguePromoCfg {
  return mergePromo(id, current.promotions[id]);
}

export function blessingRogueCfg(id: BlessingType, cfg: RogueConfig = current): RogueBlessingCfg {
  return mergeBlessing(id, cfg.blessings?.[id]);
}

function intMap(raw: unknown, max = 99999): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k) continue;
    const n = int(v, 0, 0, max);
    if (n > 0) out[k] = n;
  }
  return out;
}

export function emptyRogueProgress(): RogueProgress {
  return {
    runsCompleted: 0,
    bestBattle: 0,
    regionsCleared: [],
    gamesPlayed: 0,
    kills: {},
    maxCoins: 0,
    bestNoLossBattle: 0,
    winsWith: {},
    broken: {},
    killsBy: {},
    seenUnlocks: [],
  };
}

export function sanitizeRogueProgress(raw: unknown): RogueProgress {
  const src = raw && typeof raw === 'object' ? (raw as Partial<RogueProgress>) : {};
  const known = knownRegionIds();
  const regionsCleared = Array.isArray(src.regionsCleared)
    ? [
        ...new Set(
          src.regionsCleared.filter((id): id is string => {
            if (typeof id !== 'string' || !id) return false;
            // Drop invented Early/Late ids and leftover campaign-map ids.
            if (id === 'early' || id === 'late') return false;
            return known.size ? known.has(id) : true;
          }),
        ),
      ]
    : [];
  const runsCompleted = int(src.runsCompleted, 0, 0, 9999);
  return {
    runsCompleted,
    bestBattle: int(src.bestBattle, 0, 0, 9999),
    regionsCleared,
    gamesPlayed: Math.max(int(src.gamesPlayed, 0, 0, 9999), runsCompleted),
    kills: intMap(src.kills),
    maxCoins: int(src.maxCoins, 0, 0, 99999),
    bestNoLossBattle: int(src.bestNoLossBattle, 0, 0, 9999),
    winsWith: intMap(src.winsWith, 99),
    broken: intMap(src.broken),
    killsBy: intMap(src.killsBy),
    seenUnlocks: seenUnlockIds(src.seenUnlocks),
  };
}

function readProgress(): RogueProgress {
  try {
    if (typeof localStorage === 'undefined') return emptyRogueProgress();
    const raw = localStorage.getItem(ROGUE_PROGRESS_STORAGE_KEY);
    if (!raw) return emptyRogueProgress();
    return sanitizeRogueProgress(JSON.parse(raw) as unknown);
  } catch {
    return emptyRogueProgress();
  }
}

function writeProgress(p: RogueProgress): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(ROGUE_PROGRESS_STORAGE_KEY, JSON.stringify(sanitizeRogueProgress(p)));
  } catch {
    /* private mode */
  }
}

export function getRogueProgress(): RogueProgress {
  return readProgress();
}

export function setRogueProgress(p: RogueProgress): void {
  writeProgress(p);
}

function seenUnlockIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const id of raw) {
    if (typeof id !== 'string' || !id || seen.has(id)) continue;
    if (!id.startsWith('u:') && !id.startsWith('p:') && !id.startsWith('b:')) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export type RogueUnlockToast = {
  id: string;
  kind: 'unit' | 'promo' | 'blessing';
  typeId: string;
  name: string;
  condition?: string;
};

let unlockToastHandler: ((items: RogueUnlockToast[]) => void) | null = null;

/** UI hook for gameplay unlock toasts. Not called for admin or setRogueProgress. */
export function setRogueUnlockToastHandler(
  handler: ((items: RogueUnlockToast[]) => void) | null,
): void {
  unlockToastHandler = handler;
}

export function unlockedRogueItemIds(progress: RogueProgress, battle = Math.max(1, progress.bestBattle)): string[] {
  const out: string[] = [];
  for (const typ of UNIT_TYPES) {
    const c = unitRogueCfg(typ);
    if (!c.used) continue;
    if (unlockSatisfied(c.unlock, progress, battle)) out.push(`u:${typ}`);
  }
  for (const id of PROMOTION_TOKEN_TYPES) {
    const c = promoRogueCfg(id);
    if (!c.used) continue;
    if (unlockSatisfied(c.unlock, progress, battle)) out.push(`p:${id}`);
  }
  for (const id of BLESSING_TYPES) {
    const c = blessingRogueCfg(id);
    if (!c.used) continue;
    if (unlockSatisfied(c.unlock, progress, battle)) out.push(`b:${id}`);
  }
  return out;
}

function toastForUnlock(id: string, prev: RogueProgress, next: RogueProgress, battle: number): RogueUnlockToast {
  const typeId = id.slice(2);
  if (id.startsWith('b:')) {
    const c = blessingRogueCfg(typeId as BlessingType);
    return {
      id,
      kind: 'blessing',
      typeId,
      name: BLESSING_LABEL[typeId as BlessingType] ?? typeId,
      condition: newlyMetConditionLine(c.unlock, prev, next, battle),
    };
  }
  if (id.startsWith('p:')) {
    const c = promoRogueCfg(typeId as PromotionTokenType);
    return {
      id,
      kind: 'promo',
      typeId,
      name: UNIT_TOKEN_LABEL[typeId as PromotionTokenType] ?? typeId,
      condition: newlyMetConditionLine(c.unlock, prev, next, battle),
    };
  }
  const c = unitRogueCfg(typeId as UnitType);
  return {
    id,
    kind: 'unit',
    typeId,
    name: UNIT_STATS[typeId as UnitType]?.name ?? typeId,
    condition: newlyMetConditionLine(c.unlock, prev, next, battle),
  };
}

function newlyMetConditionLine(
  unlock: RogueUnlock,
  prev: RogueProgress,
  next: RogueProgress,
  battle: number,
): string | undefined {
  for (const cond of sanitizeUnlock(unlock)) {
    if (cond.type === 'always' || cond.type === 'never') continue;
    if (!conditionSatisfied(cond, prev, battle) && conditionSatisfied(cond, next, battle)) {
      return unlockConditionLabel(cond);
    }
  }
  return undefined;
}

function commitGameplayProgress(next: RogueProgress): RogueProgress {
  const prev = readProgress();
  const battle = Math.max(1, next.bestBattle, prev.bestBattle);
  const before = new Set(unlockedRogueItemIds(prev, Math.max(1, prev.bestBattle)));
  const after = unlockedRogueItemIds(next, battle);
  const seen = new Set(prev.seenUnlocks);
  const fresh: RogueUnlockToast[] = [];
  for (const id of after) {
    if (before.has(id) || seen.has(id)) continue;
    seen.add(id);
    fresh.push(toastForUnlock(id, prev, next, battle));
  }
  const written = sanitizeRogueProgress({ ...next, seenUnlocks: [...seen] });
  writeProgress(written);
  if (fresh.length) unlockToastHandler?.(fresh);
  return written;
}

export type RogueProgressPatch = {
  regionId?: string;
  kills?: Record<string, number>;
  /** Kills scored by player unit type. */
  killsBy?: Record<string, number>;
  gold?: number;
  lostUnit?: boolean;
  /** Living player unit counts at a battle win, by type. */
  army?: Record<string, number>;
  /** Battle just started, with no player unit lost in this run so far. */
  noLossBattle?: number;
  /** Obstacles broken this match, by token type. */
  broken?: Record<string, number>;
};

function addCounts(into: Record<string, number>, add?: Record<string, number>): Record<string, number> {
  if (!add) return into;
  const out = { ...into };
  for (const [k, v] of Object.entries(add)) {
    const n = Math.max(0, Math.floor(v));
    if (!k || n <= 0) continue;
    out[k] = (out[k] ?? 0) + n;
  }
  return out;
}

function maxCounts(into: Record<string, number>, seen?: Record<string, number>): Record<string, number> {
  if (!seen) return into;
  const out = { ...into };
  for (const [k, v] of Object.entries(seen)) {
    const n = Math.max(0, Math.floor(v));
    if (!k || n <= 0) continue;
    out[k] = Math.max(out[k] ?? 0, n);
  }
  return out;
}

function applyProgressPatch(prev: RogueProgress, battle: number, patch: RogueProgressPatch = {}): RogueProgress {
  const b = int(battle, 0, 0, 9999);
  const id = patch.regionId?.trim() ?? '';
  const regionsCleared =
    id && !prev.regionsCleared.includes(id) ? [...prev.regionsCleared, id] : prev.regionsCleared;
  const noLoss = !patch.lostUnit
    ? Math.max(prev.bestNoLossBattle, b, patch.noLossBattle ?? 0)
    : Math.max(prev.bestNoLossBattle, patch.noLossBattle ?? 0);
  return {
    ...prev,
    bestBattle: Math.max(prev.bestBattle, b),
    regionsCleared,
    kills: addCounts(prev.kills, patch.kills),
    killsBy: addCounts(prev.killsBy, patch.killsBy),
    maxCoins: Math.max(prev.maxCoins, int(patch.gold, 0, 0, 99999)),
    bestNoLossBattle: noLoss,
    winsWith: maxCounts(prev.winsWith, patch.army),
    broken: addCounts(prev.broken, patch.broken),
  };
}

/** Update stored meta-progress after a battle win (`battle` is the battle just won). */
export function recordRogueBattleWin(
  battle: number,
  regionId?: string,
  patch: RogueProgressPatch = {},
): RogueProgress {
  const prev = readProgress();
  const next = applyProgressPatch(prev, battle, { ...patch, regionId: regionId ?? patch.regionId });
  return commitGameplayProgress(next);
}

/** Record kills / gold / a lost unit when a roguelite match ends in defeat. */
export function recordRogueMatchProgress(battle: number, patch: RogueProgressPatch): RogueProgress {
  const prev = readProgress();
  const next = applyProgressPatch(prev, 0, { ...patch, lostUnit: patch.lostUnit ?? true });
  // Defeat should not raise bestBattle; applyProgressPatch with battle 0 keeps it.
  void battle;
  return commitGameplayProgress(next);
}

/** Count a run start as a game played, and note starting gold / battle 1 if still clean. */
export function recordRogueRunStarted(gold = 0): RogueProgress {
  const prev = readProgress();
  const next: RogueProgress = {
    ...prev,
    gamesPlayed: prev.gamesPlayed + 1,
    maxCoins: Math.max(prev.maxCoins, int(gold, 0, 0, 99999)),
    bestNoLossBattle: Math.max(prev.bestNoLossBattle, 1),
  };
  return commitGameplayProgress(next);
}

/** Track the highest purse held. */
export function recordRogueGold(gold: number): RogueProgress {
  const prev = readProgress();
  const maxCoins = Math.max(prev.maxCoins, int(gold, 0, 0, 99999));
  if (maxCoins === prev.maxCoins) return prev;
  const next = { ...prev, maxCoins };
  return commitGameplayProgress(next);
}

/** A new battle has started in a still-clean run. */
export function recordRogueNoLossBattle(battle: number): RogueProgress {
  const prev = readProgress();
  const bestNoLossBattle = Math.max(prev.bestNoLossBattle, int(battle, 0, 0, 9999));
  if (bestNoLossBattle === prev.bestNoLossBattle) return prev;
  const next = { ...prev, bestNoLossBattle };
  return commitGameplayProgress(next);
}

/** Count a finished goal run (player opts out after the goal battle). */
export function recordRogueRunCompleted(): RogueProgress {
  const prev = readProgress();
  const next = { ...prev, runsCompleted: prev.runsCompleted + 1 };
  return commitGameplayProgress(next);
}

export function killsCounted(progress: RogueProgress, unitType?: string | null): number {
  if (unitType) return progress.kills[unitType] ?? 0;
  return Object.values(progress.kills).reduce((n, v) => n + v, 0);
}

export function obstaclesBroken(progress: RogueProgress, obstacleType?: string | null): number {
  if (obstacleType) return progress.broken[obstacleType] ?? 0;
  return Object.values(progress.broken).reduce((n, v) => n + v, 0);
}

export function conditionSatisfied(
  cond: RogueUnlockCondition,
  progress: RogueProgress,
  battle = 1,
): boolean {
  switch (cond.type) {
    case 'always':
      return true;
    case 'never':
      return false;
    case 'playGames':
      return progress.gamesPlayed >= cond.count;
    case 'reachBattle':
      return battle >= cond.battle || progress.bestBattle >= cond.battle;
    case 'killUnits':
      return killsCounted(progress, cond.unitType) >= cond.count;
    case 'haveCoins':
      return progress.maxCoins >= cond.count;
    case 'reachBattleNoLoss':
      return progress.bestNoLossBattle >= cond.battle;
    case 'winWithUnits':
      return (progress.winsWith[cond.unitType] ?? 0) >= cond.count;
    case 'killsWith':
      return !!cond.unitType && (progress.killsBy[cond.unitType] ?? 0) >= cond.count;
    case 'breakObstacles':
      return obstaclesBroken(progress, cond.obstacleType) >= cond.count;
    default:
      return false;
  }
}

export function unlockSatisfied(unlock: RogueUnlock, progress: RogueProgress, battle = 1): boolean {
  return sanitizeUnlock(unlock).every((c) => conditionSatisfied(c, progress, battle));
}

export type UnlockConditionStatus = {
  type: RogueUnlockType;
  /** Condition with X filled in, e.g. "Play 5 games". */
  label: string;
  /** Progress toward the target, e.g. "3/5 games". */
  text: string;
  current: number;
  target: number;
  done: boolean;
};

/** Max for reach-battle X: the goal battle when endless mode is off, otherwise 999. */
export function unlockBattleParamMax(
  globals: Pick<RogueGlobals, 'goalBattles' | 'endlessAfterGoal'>,
): number {
  if (globals.endlessAfterGoal) return 999;
  return Math.max(1, int(globals.goalBattles, 1, 1, 999));
}

export function unlockConditionLabel(cond: RogueUnlockCondition): string {
  switch (cond.type) {
    case 'always':
      return 'Always';
    case 'never':
      return 'Never';
    case 'playGames':
      return `Play ${cond.count} game${cond.count === 1 ? '' : 's'}`;
    case 'reachBattle':
      return `Reach battle ${cond.battle}`;
    case 'killUnits': {
      const who = cond.unitType ? unitLabel(cond.unitType) : 'units';
      return `Kill ${cond.count} ${who}`;
    }
    case 'haveCoins':
      return `Have ${cond.count} coin${cond.count === 1 ? '' : 's'}`;
    case 'reachBattleNoLoss':
      return `Reach battle ${cond.battle} with no losses`;
    case 'winWithUnits':
      return `Win a battle with ${cond.count} ${unitLabel(cond.unitType)}`;
    case 'killsWith':
      return `Get ${cond.count} ${cond.count === 1 ? 'kill' : 'kills'} with ${unitLabel(cond.unitType)}`;
    case 'breakObstacles': {
      const who = cond.obstacleType
        ? TOKEN_LABEL[cond.obstacleType]
        : cond.count === 1
          ? 'obstacle'
          : 'obstacles';
      return `Break ${cond.count} ${who}`;
    }
    default:
      return '';
  }
}

function progressText(current: number, target: number, unit: string): string {
  const cur = Math.max(0, current);
  return `${Math.min(cur, target)}/${target} ${unit}`;
}

function unitLabel(id: string | null | undefined): string {
  if (!id) return 'units';
  return UNIT_STATS[id as UnitType]?.name ?? id;
}

export function describeUnlockCondition(
  cond: RogueUnlockCondition,
  progress: RogueProgress,
  battle = 1,
): UnlockConditionStatus {
  const done = conditionSatisfied(cond, progress, battle);
  const label = unlockConditionLabel(cond);
  switch (cond.type) {
    case 'always':
      return { type: 'always', label, text: 'Always unlocked', current: 1, target: 1, done: true };
    case 'never':
      return { type: 'never', label, text: 'Never', current: 0, target: 1, done: false };
    case 'playGames':
      return {
        type: 'playGames',
        label,
        text: progressText(progress.gamesPlayed, cond.count, cond.count === 1 ? 'game' : 'games'),
        current: progress.gamesPlayed,
        target: cond.count,
        done,
      };
    case 'reachBattle': {
      const cur = Math.max(battle, progress.bestBattle);
      return {
        type: 'reachBattle',
        label,
        text: progressText(cur, cond.battle, cond.battle === 1 ? 'battle' : 'battles'),
        current: cur,
        target: cond.battle,
        done,
      };
    }
    case 'killUnits': {
      const cur = killsCounted(progress, cond.unitType);
      const who = cond.unitType ? unitLabel(cond.unitType) : cond.count === 1 ? 'unit' : 'units';
      return {
        type: 'killUnits',
        label,
        text: progressText(cur, cond.count, who),
        current: cur,
        target: cond.count,
        done,
      };
    }
    case 'haveCoins':
      return {
        type: 'haveCoins',
        label,
        text: progressText(progress.maxCoins, cond.count, cond.count === 1 ? 'coin' : 'coins'),
        current: progress.maxCoins,
        target: cond.count,
        done,
      };
    case 'reachBattleNoLoss':
      return {
        type: 'reachBattleNoLoss',
        label,
        text: progressText(
          progress.bestNoLossBattle,
          cond.battle,
          cond.battle === 1 ? 'battle' : 'battles',
        ),
        current: progress.bestNoLossBattle,
        target: cond.battle,
        done,
      };
    case 'winWithUnits': {
      const cur = progress.winsWith[cond.unitType] ?? 0;
      const who = unitLabel(cond.unitType);
      return {
        type: 'winWithUnits',
        label,
        text: progressText(cur, cond.count, who),
        current: cur,
        target: cond.count,
        done,
      };
    }
    case 'killsWith': {
      const cur = cond.unitType ? (progress.killsBy[cond.unitType] ?? 0) : 0;
      return {
        type: 'killsWith',
        label,
        text: progressText(cur, cond.count, 'kills'),
        current: cur,
        target: cond.count,
        done,
      };
    }
    case 'breakObstacles': {
      const cur = obstaclesBroken(progress, cond.obstacleType);
      const who = cond.obstacleType
        ? TOKEN_LABEL[cond.obstacleType]
        : cond.count === 1
          ? 'obstacle'
          : 'obstacles';
      return {
        type: 'breakObstacles',
        label,
        text: progressText(cur, cond.count, who),
        current: cur,
        target: cond.count,
        done,
      };
    }
    default:
      return { type: 'always', label: '', text: '', current: 0, target: 0, done: false };
  }
}

export function describeUnlock(
  unlock: RogueUnlock,
  progress: RogueProgress,
  battle = 1,
): UnlockConditionStatus[] {
  return sanitizeUnlock(unlock)
    .filter((c) => c.type !== 'always')
    .map((c) => describeUnlockCondition(c, progress, battle));
}

export function unitAvailableInRun(type: UnitType, battle: number, purpose: RoguePoolPurpose, progress: RogueProgress): boolean {
  const c = unitRogueCfg(type);
  if (!c.used) return false;
  if (purpose === 'shop' && !c.inShop) return false;
  if (purpose === 'start' && !c.inStartPool) return false;
  if (purpose === 'enemy' && !c.inEnemyPool) return false;
  // Unlocks are player progress; the enemy only follows the battle range.
  if (purpose !== 'enemy' && !unlockSatisfied(c.unlock, progress, battle)) return false;
  if (battle < c.fromBattle) return false;
  if (c.toBattle != null && battle > c.toBattle) return false;
  return true;
}

export function promoAvailableInRun(
  id: PromotionTokenType,
  battle: number,
  purpose: 'shop' | 'enemy',
  progress: RogueProgress,
): boolean {
  const c = promoRogueCfg(id);
  if (!c.used) return false;
  if (purpose === 'shop' && !c.inShop) return false;
  if (purpose === 'enemy' && !c.enemyAllowed) return false;
  if (purpose !== 'enemy' && !unlockSatisfied(c.unlock, progress, battle)) return false;
  if (battle < c.fromBattle) return false;
  return true;
}

/** Blessing is switched on, unlocked, and in range for this battle. */
export function blessingAvailableInRun(id: BlessingType, battle: number, progress: RogueProgress): boolean {
  const c = blessingRogueCfg(id);
  if (!c.used) return false;
  if (!unlockSatisfied(c.unlock, progress, battle)) return false;
  return battle >= c.fromBattle;
}

export function configuredUnitCost(type: UnitType): number {
  const c = unitRogueCfg(type);
  if (c.price != null) return Math.max(0, Math.floor(c.price));
  return Math.max(0, Math.floor(statsOf(type).value));
}

export function applyRogueConfig(raw: unknown): RogueConfig {
  current = sanitizeRogueConfig(raw);
  return current;
}

/**
 * Write the override to localStorage. Returns false when nothing was stored
 * (storage full, private mode, or config not loaded yet). The previous stored
 * value moves to the backup key first.
 */
export function saveRogueConfigLocal(cfg: RogueConfig): boolean {
  if (!configReady) return false;
  current = sanitizeRogueConfig(cfg);
  try {
    if (typeof localStorage === 'undefined') return false;
    const prev = localStorage.getItem(ROGUE_CONFIG_STORAGE_KEY);
    if (prev) localStorage.setItem(ROGUE_CONFIG_BACKUP_KEY, prev);
    localStorage.setItem(ROGUE_CONFIG_STORAGE_KEY, JSON.stringify(current));
  } catch {
    return false;
  }
  queueRoguePush();
  return true;
}

export function hasRogueConfigBackup(): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(ROGUE_CONFIG_BACKUP_KEY);
  } catch {
    return false;
  }
}

/** Swap the previous save back in (and keep the current one as the new backup). */
export function restoreRogueConfigBackup(): RogueConfig | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(ROGUE_CONFIG_BACKUP_KEY);
    if (!raw) return null;
    const cfg = sanitizeRogueConfig(JSON.parse(raw) as unknown);
    const cur = localStorage.getItem(ROGUE_CONFIG_STORAGE_KEY);
    if (cur) localStorage.setItem(ROGUE_CONFIG_BACKUP_KEY, cur);
    localStorage.setItem(ROGUE_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
    current = cfg;
  } catch {
    return null;
  }
  queueRoguePush();
  return current;
}

export function clearRogueConfigLocal(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ROGUE_CONFIG_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

export function hasRogueConfigOverride(): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(ROGUE_CONFIG_STORAGE_KEY);
  } catch {
    return false;
  }
}

function readLocalOverride(): RogueConfig | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(ROGUE_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeRogueConfig(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/**
 * Load shipped JSON then apply a localStorage override (admin edits).
 * Safe to call more than once. Missing files leave the built-in seed in place.
 */
export async function loadRogueConfig(opts: { skipServer?: boolean } = {}): Promise<RogueConfig> {
  if (typeof fetch === 'undefined') {
    const local = readLocalOverride();
    if (local) current = local;
    configReady = true;
    return current;
  }
  if (!loadedFromFile) {
    try {
      const url = new URL('data/roguelite.json', document.baseURI).href;
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        current = sanitizeRogueConfig(await res.json());
        loadedFromFile = true;
      }
    } catch {
      /* offline / missing file — keep seed */
    }
  }
  const local = readLocalOverride();
  if (local) current = local;
  if (!opts.skipServer) await pullRogueServer(local);
  configReady = true;
  return current;
}

export async function reloadShippedRogueConfig(): Promise<RogueConfig> {
  loadedFromFile = false;
  current = structuredCloneDefault();
  clearRogueConfigLocal();
  // Skip the server pull: it still holds the old config until this push replaces it.
  const cfg = await loadRogueConfig({ skipServer: true });
  queueRoguePush();
  return cfg;
}
