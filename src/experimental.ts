/**
 * Toggleable gameplay rules that are still in playtest.
 * Stock = the defaults below. Saved in this browser.
 */
import { notifyPersist } from './persist-hook';

const STORAGE_KEY = 'chessarmy-experimental-v1';

/** Legacy single-key from before the unified experimental screen. */
const LEGACY_GENERAL_INSPIRES_KEY = 'chessarmy-exp-general-inspires';

export const EXPERIMENTAL_RULES = [
  {
    id: 'general-inspires',
    label: 'Generals inspire passively',
    blurb:
      'A General always inspires the friendly units chained to it — no action needed — same as the Inspire ability. Once granted, inspiration sticks until that side’s next turn starts. Off: only the Inspire ability grants it.',
  },
  {
    id: 'melee-no-occupy-kill',
    label: 'Melee attack does not move to hex of killed unit',
    blurb:
      'Stock (unchecked): a melee kill takes the hex — attacker steps onto the corpse. Checked: melee still bumps and kills, but the attacker stays on the hex before; the step-onto move does not run.',
  },
] as const;

export type ExperimentalRuleId = (typeof EXPERIMENTAL_RULES)[number]['id'];

type Flags = Record<ExperimentalRuleId, boolean>;

const DEFAULTS: Flags = {
  'general-inspires': true,
  'melee-no-occupy-kill': false,
};

const RULE_IDS: ExperimentalRuleId[] = EXPERIMENTAL_RULES.map((r) => r.id);

export function isExperimentalRuleId(id: unknown): id is ExperimentalRuleId {
  return typeof id === 'string' && RULE_IDS.includes(id as ExperimentalRuleId);
}

function sanitize(raw: unknown): Flags {
  const out: Flags = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;
  const src = raw as Record<string, unknown>;
  for (const id of RULE_IDS) {
    if (typeof src[id] === 'boolean') out[id] = src[id];
  }
  return out;
}

let flags: Flags = { ...DEFAULTS };

/** Tests / tools: force a flag (null = back to stored / default). */
const overrides: Partial<Record<ExperimentalRuleId, boolean | null>> = {};

export function isExperimentalOn(id: ExperimentalRuleId): boolean {
  const o = overrides[id];
  if (o !== undefined && o !== null) return o;
  return flags[id] !== false;
}

export function setExperimental(id: ExperimentalRuleId, on: boolean): void {
  flags = { ...flags, [id]: on };
  persistExperimental();
}

/** Tests / tools: force a flag (null = clear override). */
export function setExperimentalOverride(id: ExperimentalRuleId, on: boolean | null): void {
  if (on === null) delete overrides[id];
  else overrides[id] = on;
}

export function experimentalAreStock(): boolean {
  return RULE_IDS.every((id) => flags[id] === DEFAULTS[id]);
}

export function persistExperimental(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(flags));
  } catch {
    /* ignore quota / private mode */
  }
  notifyPersist();
}

export function loadExperimental(): void {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      flags = sanitize(JSON.parse(stored) as unknown);
      return;
    }
    // Migrate the old single-key general-inspires toggle if present.
    const legacy = localStorage.getItem(LEGACY_GENERAL_INSPIRES_KEY);
    if (legacy === '1') flags = { ...DEFAULTS, 'general-inspires': true };
    else if (legacy === '0') flags = { ...DEFAULTS, 'general-inspires': false };
  } catch {
    flags = { ...DEFAULTS };
  }
}

export function resetExperimental(): void {
  flags = { ...DEFAULTS };
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_GENERAL_INSPIRES_KEY);
  } catch {
    /* ignore */
  }
  notifyPersist();
}

/** @deprecated Prefer isExperimentalOn('general-inspires'). Kept for engine call sites. */
export function setGeneralInspiresEnabled(on: boolean | null): void {
  setExperimentalOverride('general-inspires', on);
}

export function generalInspiresEnabled(): boolean {
  return isExperimentalOn('general-inspires');
}

export function meleeNoOccupyKillEnabled(): boolean {
  return isExperimentalOn('melee-no-occupy-kill');
}

loadExperimental();
