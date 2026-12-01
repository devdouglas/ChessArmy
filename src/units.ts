import {
  abilitiesEqual,
  sanitizeAbilities,
  type AbilityId,
} from './abilities';
import {
  DEFAULT_UNIT_STATS,
  GLYPH_ONLY_KITS,
  KIT_TRAITS,
  TRAIT_FIELDS,
  isCustomUnitId,
  isUnitRole,
  STOCK_UNIT_TYPES,
  UNIT_STATS,
  UNIT_TYPES,
  sanitizeClimbLevel,
  sanitizeShootArc,
  sanitizeUnitCategory,
  sanitizeUnitClass,
  defaultSight,
  statsOf,
  type ShootArc,
  type UnitCategory,
  type UnitClass,
  type UnitRole,
  type UnitStats,
  type UnitTraits,
  type UnitType,
} from './engine';
import { notifyPersist } from './persist-hook';

const STORAGE_KEY = 'chessarmy-unit-stats-v2';
/** Pre-AP rename. Still read so custom units / HP / hex armor are not wiped. */
const LEGACY_STORAGE_KEY = 'chessarmy-unit-stats-v1';
const DELETED_KEY = 'chessarmy-unit-deleted-v1';
const MAX_UNITS = 48;

/**
 * Tombstones for deleted custom units (id → deleted-at ms). Unit ids are random and never
 * reused, so a tombstone is permanent: no older roster (server, git copy, other tab, legacy
 * key) can bring the unit back.
 */
const deletedUnits: Record<string, number> = readDeletedUnits();

function readDeletedUnits(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(DELETED_KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, number> = {};
    for (const [id, ts] of Object.entries(raw)) {
      const n = Number(ts);
      if (id && Number.isFinite(n) && n > 0) out[id] = n;
    }
    return out;
  } catch {
    return {};
  }
}

function writeDeletedUnits(): void {
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify(deletedUnits));
  } catch {
    /* ignore quota / private mode */
  }
}

export function listDeletedUnits(): Record<string, number> {
  return { ...deletedUnits };
}

export function isUnitDeleted(id: string): boolean {
  return (deletedUnits[id] ?? 0) > 0;
}

/** Merge tombstones from the server; drops any live unit they cover. */
export function replaceDeletedUnits(map: Record<string, number>): void {
  for (const [id, ts] of Object.entries(map)) {
    deletedUnits[id] = Math.max(deletedUnits[id] ?? 0, Number(ts) || 0);
  }
  writeDeletedUnits();
  for (const id of Object.keys(deletedUnits)) {
    if (!isCustomUnitId(id) || !UNIT_TYPES.includes(id)) continue;
    delete UNIT_STATS[id];
    UNIT_TYPES.splice(UNIT_TYPES.indexOf(id), 1);
  }
}

export type EditableStat = Exclude<
  keyof UnitStats,
  'name' | 'chess' | 'category' | 'role' | 'shootArc' | 'abilities' | keyof UnitTraits
>;

const INT_FIELDS = [
  'move',
  'sight',
  'shoot',
  'shootMin',
  'actionPointGain',
  'actionPointSpendCap',
  'shootCooldown',
  'value',
  'moveBudget',
  'actionPoints',
  'ammo',
  'hp',
  'meleeDamage',
  'charge',
  'shootDamage',
  'splashDamage',
  'armor',
  'armorFront',
  'armorFrontLeft',
  'armorFrontRight',
  'armorFlankLeft',
  'armorFlankRight',
  'armorRear',
  'damageFront',
  'damageFrontLeft',
  'damageFrontRight',
  'damageFlankLeft',
  'damageFlankRight',
  'damageRear',
  'climbLevel',
] as const satisfies readonly EditableStat[];

const CLAMP: Record<(typeof INT_FIELDS)[number], { min: number; max: number }> = {
  move: { min: 0, max: 8 },
  sight: { min: 1, max: 16 },
  shoot: { min: 0, max: 12 },
  shootMin: { min: 0, max: 12 },
  actionPointGain: { min: 1, max: 3 },
  actionPointSpendCap: { min: 0, max: 12 },
  shootCooldown: { min: 0, max: 6 },
  value: { min: 0, max: 999 },
  moveBudget: { min: 0, max: 12 },
  actionPoints: { min: 0, max: 12 },
  ammo: { min: 0, max: 20 },
  hp: { min: 1, max: 10 },
  meleeDamage: { min: 0, max: 10 },
  charge: { min: 0, max: 10 },
  shootDamage: { min: 0, max: 10 },
  splashDamage: { min: 0, max: 10 },
  armor: { min: -2, max: 2 },
  armorFront: { min: -2, max: 2 },
  armorFrontLeft: { min: -2, max: 2 },
  armorFrontRight: { min: -2, max: 2 },
  armorFlankLeft: { min: -2, max: 2 },
  armorFlankRight: { min: -2, max: 2 },
  armorRear: { min: -2, max: 2 },
  damageFront: { min: 0, max: 2 },
  damageFrontLeft: { min: 0, max: 2 },
  damageFrontRight: { min: 0, max: 2 },
  damageFlankLeft: { min: 0, max: 2 },
  damageFlankRight: { min: 0, max: 2 },
  damageRear: { min: 0, max: 2 },
  climbLevel: { min: 0, max: 3 },
};

function clampInt(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(v)));
}

function roleFrom(type: UnitType, raw: Partial<UnitStats> | undefined): UnitRole {
  if (raw && isUnitRole(raw.role)) return raw.role;
  if (isUnitRole(type)) return type;
  return 'soldier';
}

function bool(raw: unknown, fallback: boolean): boolean {
  return typeof raw === 'boolean' ? raw : fallback;
}

type LegacyStats = Partial<UnitStats> & { noHigh?: boolean };

/** Old kit flags: noHigh blocked hills; passWater was swim-through. Missing climbLevel migrates. */
function waterClimbFrom(
  role: UnitRole,
  s: LegacyStats,
  d: UnitStats,
): { passWater: boolean; climbLevel: number } {
  if (s.climbLevel !== undefined && s.climbLevel !== null) {
    return {
      passWater: bool(s.passWater, d.passWater),
      climbLevel: sanitizeClimbLevel(s.climbLevel, d.climbLevel),
    };
  }
  const noHigh =
    typeof s.noHigh === 'boolean'
      ? s.noHigh
      : role === 'elephant' ||
        role === 'catapult' ||
        role === 'ballista' ||
        role === 'tank' ||
        role === 'dummy';
  const swam =
    s.passWater === true || role === 'scout' || role === 'lightcavalry';
  if (!noHigh || swam) return { passWater: true, climbLevel: 2 };
  return { passWater: false, climbLevel: 0 };
}

/** One-shot migrate from old stamina/actions shape into actionPoints max. */
function migrateActionPoints(s: LegacyStats & { actionPoints?: unknown; actions?: unknown }, d: UnitStats): number {
  if (s.actionPoints !== undefined && s.actionPoints !== null) {
    return clampInt(s.actionPoints, CLAMP.actionPoints.min, CLAMP.actionPoints.max, d.actionPoints);
  }
  const oldPool = (s as { stamina?: unknown }).stamina;
  const oldGain = (s as { actions?: unknown }).actions;
  const pool =
    typeof oldPool === 'number'
      ? oldPool
      : d.actionPoints === 0
        ? 0
        : Math.max(0, d.actionPoints - 1);
  const gain = typeof oldGain === 'number' ? oldGain : d.actionPointGain;
  const next = pool === 0 ? 0 : Math.max(pool + 1, gain + 1);
  return clampInt(next, CLAMP.actionPoints.min, CLAMP.actionPoints.max, d.actionPoints);
}

export function sanitizeUnitStats(
  type: UnitType,
  raw: Partial<UnitStats> | undefined,
): UnitStats {
  const dRole = roleFrom(type, raw);
  const d = DEFAULT_UNIT_STATS[dRole];
  const traits = KIT_TRAITS[dRole];
  const s = (raw ?? {}) as LegacyStats;
  const mobility = waterClimbFrom(dRole, s, d);
  const name =
    typeof s.name === 'string' && s.name.trim()
      ? s.name.trim().slice(0, 32)
      : d.name;
  const chess =
    typeof s.chess === 'string' && s.chess.trim()
      ? s.chess.trim().slice(0, 24)
      : d.chess;
  const armor = clampInt(s.armor, CLAMP.armor.min, CLAMP.armor.max, d.armor);
  const hadGeneralAbility =
    Array.isArray(s.abilities) && (s.abilities as unknown[]).includes('general');
  let abilities = sanitizeAbilities(s.abilities, d.abilities);
  if (bool(s.canHide, false) && !abilities.includes('hide')) {
    abilities = [...abilities, 'hide'];
  }
  const actionPointGain = clampInt(
    (s as { actionPointGain?: unknown; actions?: unknown }).actionPointGain ??
      (s as { actions?: unknown }).actions,
    CLAMP.actionPointGain.min,
    CLAMP.actionPointGain.max,
    d.actionPointGain,
  );
  const actionPoints = migrateActionPoints(s, d);
  // Missing spend cap → former formula (gain+1 with pool; else max(1, gain)).
  const spendFallback =
    actionPoints > 0 ? actionPointGain + 1 : Math.max(1, actionPointGain);
  const next: UnitStats = {
    name,
    chess,
    category: sanitizeUnitCategory(s.category ?? d.category),
    recruitable: bool(s.recruitable, d.recruitable),
    role: dRole,
    unitClass: sanitizeUnitClass(s.unitClass, d.unitClass),
    passWater: mobility.passWater,
    canHide: abilities.includes('hide'),
    climbLevel: mobility.climbLevel,
    passUnits: bool(s.passUnits, traits.passUnits),
    infantry: bool(s.infantry, traits.infantry),
    king: bool(s.king, d.king) || hadGeneralAbility,
    abilities,
    move: clampInt(s.move, CLAMP.move.min, CLAMP.move.max, d.move),
    sight: clampInt(s.sight, CLAMP.sight.min, CLAMP.sight.max, d.sight),
    shoot: clampInt(s.shoot, CLAMP.shoot.min, CLAMP.shoot.max, d.shoot),
    shootMin: clampInt(s.shootMin, CLAMP.shootMin.min, CLAMP.shootMin.max, d.shootMin),
    shootArc: sanitizeShootArc(s.shootArc ?? d.shootArc),
    actionPointGain,
    actionPointSpendCap: clampInt(
      s.actionPointSpendCap,
      CLAMP.actionPointSpendCap.min,
      CLAMP.actionPointSpendCap.max,
      spendFallback,
    ),
    shootCooldown: clampInt(
      s.shootCooldown,
      CLAMP.shootCooldown.min,
      CLAMP.shootCooldown.max,
      d.shootCooldown,
    ),
    value: clampInt(s.value, CLAMP.value.min, CLAMP.value.max, d.value),
    moveBudget: clampInt(s.moveBudget, CLAMP.moveBudget.min, CLAMP.moveBudget.max, d.moveBudget),
    actionPoints,
    ammo: clampInt(s.ammo, CLAMP.ammo.min, CLAMP.ammo.max, d.ammo),
    hp: clampInt(s.hp, CLAMP.hp.min, CLAMP.hp.max, d.hp),
    meleeDamage: clampInt(
      s.meleeDamage,
      CLAMP.meleeDamage.min,
      CLAMP.meleeDamage.max,
      d.meleeDamage,
    ),
    charge: clampInt(
      s.charge,
      CLAMP.charge.min,
      CLAMP.charge.max,
      (s as { overrun?: unknown }).overrun === true ? Math.max(1, d.charge) : d.charge,
    ),
    shootDamage: clampInt(
      s.shootDamage,
      CLAMP.shootDamage.min,
      CLAMP.shootDamage.max,
      d.shootDamage,
    ),
    splashDamage: clampInt(
      s.splashDamage,
      CLAMP.splashDamage.min,
      CLAMP.splashDamage.max,
      d.splashDamage,
    ),
    armor,
    hexArmor: bool(s.hexArmor, d.hexArmor),
    armorFront: clampInt(s.armorFront, CLAMP.armorFront.min, CLAMP.armorFront.max, armor),
    armorFrontLeft: clampInt(
      s.armorFrontLeft,
      CLAMP.armorFrontLeft.min,
      CLAMP.armorFrontLeft.max,
      armor,
    ),
    armorFrontRight: clampInt(
      s.armorFrontRight,
      CLAMP.armorFrontRight.min,
      CLAMP.armorFrontRight.max,
      armor,
    ),
    armorFlankLeft: clampInt(
      s.armorFlankLeft,
      CLAMP.armorFlankLeft.min,
      CLAMP.armorFlankLeft.max,
      armor,
    ),
    armorFlankRight: clampInt(
      s.armorFlankRight,
      CLAMP.armorFlankRight.min,
      CLAMP.armorFlankRight.max,
      armor,
    ),
    armorRear: clampInt(s.armorRear, CLAMP.armorRear.min, CLAMP.armorRear.max, armor),
    hexDamage: bool(s.hexDamage, d.hexDamage),
    damageFront: clampInt(s.damageFront, CLAMP.damageFront.min, CLAMP.damageFront.max, d.damageFront),
    damageFrontLeft: clampInt(
      s.damageFrontLeft,
      CLAMP.damageFrontLeft.min,
      CLAMP.damageFrontLeft.max,
      d.damageFrontLeft,
    ),
    damageFrontRight: clampInt(
      s.damageFrontRight,
      CLAMP.damageFrontRight.min,
      CLAMP.damageFrontRight.max,
      d.damageFrontRight,
    ),
    damageFlankLeft: clampInt(
      s.damageFlankLeft,
      CLAMP.damageFlankLeft.min,
      CLAMP.damageFlankLeft.max,
      d.damageFlankLeft,
    ),
    damageFlankRight: clampInt(
      s.damageFlankRight,
      CLAMP.damageFlankRight.min,
      CLAMP.damageFlankRight.max,
      d.damageFlankRight,
    ),
    damageRear: clampInt(s.damageRear, CLAMP.damageRear.min, CLAMP.damageRear.max, d.damageRear),
  };
  const legacySplash = (s as { splash?: unknown }).splash;
  if (legacySplash === false) next.splashDamage = 0;
  if (next.shootMin > next.shoot) next.shootMin = next.shoot;
  const floor = defaultSight(next.move, next.shoot);
  if (s.sight === undefined || s.sight === null) next.sight = floor;
  else next.sight = Math.max(floor, next.sight);
  return next;
}

function clearCustomUnits(): void {
  for (const type of [...UNIT_TYPES]) {
    if (isUnitRole(type)) continue;
    delete UNIT_STATS[type];
  }
  UNIT_TYPES.length = 0;
  UNIT_TYPES.push(...STOCK_UNIT_TYPES);
}

function writeStock(next: Record<UnitRole, UnitStats>): void {
  for (const type of STOCK_UNIT_TYPES) {
    Object.assign(UNIT_STATS[type], next[type]);
  }
}

function registerCustom(type: UnitType, stats: UnitStats): void {
  if (isUnitRole(type) || !isCustomUnitId(type)) return;
  UNIT_STATS[type] = stats;
  if (!UNIT_TYPES.includes(type)) UNIT_TYPES.push(type);
}

export function persistUnitStats(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(UNIT_STATS));
  } catch {
    /* ignore quota / private mode */
  }
  notifyPersist();
}

function ingestRoster(raw: Partial<Record<string, Partial<UnitStats>>>): void {
  clearCustomUnits();
  for (const type of STOCK_UNIT_TYPES) {
    Object.assign(UNIT_STATS[type], sanitizeUnitStats(type, raw[type]));
  }
  for (const type of Object.keys(raw)) {
    if (UNIT_TYPES.length >= MAX_UNITS) break;
    if (!isCustomUnitId(type) || isUnitDeleted(type)) continue;
    registerCustom(type, sanitizeUnitStats(type, raw[type]));
  }
}

export function applyRemoteUnitStats(
  raw: Partial<Record<UnitType, Partial<UnitStats>>>,
): void {
  if (!raw || typeof raw !== 'object') return;
  ingestRoster(raw);
}

function parseStoredRoster(
  raw: string | null,
): Partial<Record<string, Partial<UnitStats>>> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<string, Partial<UnitStats>>>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function customUnitCount(raw: Partial<Record<string, Partial<UnitStats>>>): number {
  return Object.keys(raw).filter((id) => isCustomUnitId(id) && !isUnitDeleted(id)).length;
}

/**
 * Prefer the richer local roster. v2 may be a stock-only write after the AP
 * rename; v1 still holds customs / HP / hex armor until migrated.
 */
function pickStoredRoster(): {
  raw: Partial<Record<string, Partial<UnitStats>>>;
  fromLegacy: boolean;
} | null {
  const v2 = parseStoredRoster(localStorage.getItem(STORAGE_KEY));
  const v1 = parseStoredRoster(localStorage.getItem(LEGACY_STORAGE_KEY));
  if (v1 && (!v2 || customUnitCount(v1) > customUnitCount(v2))) {
    return { raw: v1, fromLegacy: true };
  }
  if (v2) return { raw: v2, fromLegacy: false };
  if (v1) return { raw: v1, fromLegacy: true };
  return null;
}

export function loadUnitStats(): void {
  try {
    const picked = pickStoredRoster();
    if (!picked) return;
    ingestRoster(picked.raw);
    // Sanitize migrates actions/stamina → actionPointGain/actionPoints; persist v2.
    if (picked.fromLegacy) persistUnitStats();
    // v2 is the truth from here on. A leftover v1 with more units would resurrect deleted ones.
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    clearCustomUnits();
    writeStock(structuredClone(DEFAULT_UNIT_STATS));
  }
}

export function resetUnitStats(): void {
  clearCustomUnits();
  writeStock(structuredClone(DEFAULT_UNIT_STATS));
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  notifyPersist();
}

export function unitStatsAreStock(): boolean {
  if (UNIT_TYPES.length !== STOCK_UNIT_TYPES.length) return false;
  return STOCK_UNIT_TYPES.every((type) => {
    const a = UNIT_STATS[type];
    const b = DEFAULT_UNIT_STATS[type];
    return (
      a.name === b.name &&
      a.category === b.category &&
      a.recruitable === b.recruitable &&
      a.role === b.role &&
      a.unitClass === b.unitClass &&
      INT_FIELDS.every((k) => a[k] === b[k]) &&
      TRAIT_FIELDS.every((k) => a[k] === b[k]) &&
      a.passWater === b.passWater &&
      a.shootArc === b.shootArc &&
      a.hexArmor === b.hexArmor &&
      a.hexDamage === b.hexDamage &&
      abilitiesEqual(a.abilities, b.abilities)
    );
  });
}

export function patchUnitClass(type: UnitType, unitClass: UnitClass): void {
  const next = sanitizeUnitStats(type, {
    ...statsOf(type),
    unitClass: sanitizeUnitClass(unitClass),
  });
  Object.assign(UNIT_STATS[type], next);
  persistUnitStats();
}

export function patchUnitCategory(type: UnitType, category: UnitCategory): void {
  const next = sanitizeUnitStats(type, {
    ...statsOf(type),
    category: sanitizeUnitCategory(category),
  });
  Object.assign(UNIT_STATS[type], next);
  persistUnitStats();
}

export function patchUnitShootArc(type: UnitType, shootArc: ShootArc): void {
  const next = sanitizeUnitStats(type, {
    ...statsOf(type),
    shootArc: sanitizeShootArc(shootArc),
  });
  Object.assign(UNIT_STATS[type], next);
  persistUnitStats();
}

/** Writes kit glyph + traits. Glyph-only kits (tower, javelin, horse archer, dude, wolf, ships) leave numbers and flags. */
export function patchUnitKit(type: UnitType, role: UnitRole): void {
  if (!isUnitRole(role) || !UNIT_TYPES.includes(type)) return;
  const kit = DEFAULT_UNIT_STATS[role];
  const prev = statsOf(type);
  const next = sanitizeUnitStats(type, {
    ...prev,
    role,
    ...(GLYPH_ONLY_KITS.has(role) ? {} : { chess: kit.chess, ...KIT_TRAITS[role] }),
  });
  Object.assign(UNIT_STATS[type], next);
  persistUnitStats();
}

export function patchUnitName(type: UnitType, name: string): void {
  const next = sanitizeUnitStats(type, { ...statsOf(type), name });
  Object.assign(UNIT_STATS[type], next);
  persistUnitStats();
}

export function patchUnitAbility(type: UnitType, id: AbilityId, on: boolean): void {
  const prev = statsOf(type);
  const abilities = on
    ? sanitizeAbilities([...prev.abilities, id])
    : prev.abilities.filter((a) => a !== id);
  const next = sanitizeUnitStats(type, {
    ...prev,
    abilities,
    canHide: abilities.includes('hide'),
  });
  Object.assign(UNIT_STATS[type], next);
  persistUnitStats();
}

export function patchUnitStat(type: UnitType, field: EditableStat, value: number | boolean): void {
  const prev = statsOf(type);
  const seed =
    field === 'hexArmor' && value === true
      ? {
          ...prev,
          hexArmor: true,
          armorFront: prev.armor,
          armorFrontLeft: prev.armor,
          armorFrontRight: prev.armor,
          armorFlankLeft: prev.armor,
          armorFlankRight: prev.armor,
          armorRear: prev.armor,
        }
      : field === 'hexDamage' && value === true
        ? {
            ...prev,
            hexDamage: true,
            damageFront: 0,
            damageFrontLeft: 0,
            damageFrontRight: 0,
            damageFlankLeft: 0,
            damageFlankRight: 0,
            damageRear: 0,
          }
        : { ...prev, [field]: value };
  const next = sanitizeUnitStats(type, seed);
  Object.assign(UNIT_STATS[type], next);
  persistUnitStats();
}

function uniqueCopyName(base: string): string {
  const root = base.replace(/\s+\d+$/, '').trim() || 'Unit';
  const taken = new Set(UNIT_TYPES.map((t) => statsOf(t).name));
  let n = 2;
  while (taken.has(`${root} ${n}`)) n += 1;
  return `${root} ${n}`;
}

function newUnitId(): UnitType {
  return `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function copyUnit(from: UnitType): UnitType | null {
  if (!UNIT_TYPES.includes(from) || UNIT_TYPES.length >= MAX_UNITS) return null;
  const src = statsOf(from);
  let id = newUnitId();
  while (UNIT_TYPES.includes(id)) id = newUnitId();
  const stats = sanitizeUnitStats(id, { ...src, name: uniqueCopyName(src.name) });
  registerCustom(id, stats);
  persistUnitStats();
  return id;
}

export function deleteCopiedUnit(type: UnitType): boolean {
  if (!isCustomUnitId(type) || !UNIT_TYPES.includes(type)) return false;
  delete UNIT_STATS[type];
  const i = UNIT_TYPES.indexOf(type);
  if (i >= 0) UNIT_TYPES.splice(i, 1);
  deletedUnits[type] = Date.now();
  writeDeletedUnits();
  persistUnitStats();
  return true;
}

export { CLAMP, INT_FIELDS };

loadUnitStats();
