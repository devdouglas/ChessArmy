/** Roguelite: randomised maps, shop recruits, permanent player losses, 10 wins then endless. */

import {
  MAX_UNIT_PROMOTIONS,
  PROMOTION_TOKEN_TYPES,
  isPromotionToken,
  promoFitsPiece,
  isStackablePromotion,
  sanitizeUnitTokens,
  statsOf,
  UNIT_TOKEN_LABEL,
  unitTokensOf,
  withStory,
  type AiStyle,
  type Piece,
  type PromotionTokenType,
  type Side,
  type UnitTokenType,
  type UnitType,
} from './engine';
import {
  DEFAULT_ARMY_EDGE,
  RANDOM_ORIENTATION,
  ROGUE_HEX_RADIUS,
  facingFromStamp,
  rogueHexDisk,
  sanitizeStampFacing,
  type ArmyStamp,
} from './map';
import { distance } from './hex';
import {
  BLESSING_LABEL,
  BLESSING_TYPES,
  sanitizeBlessings,
  type BlessingType,
} from './blessings';
import { sanitizePeriod, type Period } from './period';
import { UNIT_STATS, UNIT_TYPES } from './roster';
import {
  configuredUnitCost,
  getRogueConfig,
  getRogueProgress,
  promoAvailableInRun,
  blessingAvailableInRun,
  recordRogueGold,
  recordRogueRunStarted,
  unitAvailableInRun,
  type RogueGoalCfg,
} from './roguelite-config';

export const ROGUE_GOAL = 10;
/** First battle where enemies receive promotions. */
export const ROGUE_PROMO_START = 7;
export const ROGUE_START_COUNT = 2;
/** Gold at run start. Battles pay 1g per earned star. */
export const ROGUE_START_GOLD = 0;
export const ROGUE_SHOP_SIZE = 3;
/** Map regenerates granted per Scout promotion-unit at battle start. */
export const ROGUE_SCOUT_REGEN_PER = 2;
/** Roguelite star copy (win / general lives / no losses). */
export const ROGUE_STAR_LABELS = [
  'Win',
  'General survives',
  'No units lost',
] as const;
/** Anthony's Journey star copy: Fizzgig replaces the General star (Anthony dying ends the run). */
export const ANTHONY_STAR_LABELS = [
  'Win',
  'Fizzgig survives',
  'No other units lost',
] as const;

/** Live values from the roguelite config (seeded to the constants above). */
export function rogueGoal(): number {
  return getRogueConfig().globals.goalBattles;
}
export function rogueStartGold(): number {
  return getRogueConfig().globals.startGold;
}
export function rogueStartCount(): number {
  return getRogueConfig().globals.startCount;
}
export function rogueShopSize(): number {
  return getRogueConfig().globals.shopSize;
}
export function roguePromoGold(): number {
  return getRogueConfig().globals.promoCost;
}
export function rogueScoutRegenPer(): number {
  return getRogueConfig().globals.scoutRegenPer;
}

/** The goal battle at exactly this battle number, if any. */
export function rogueGoalAt(battle: number): RogueGoalCfg | null {
  return getRogueConfig().goals.find((g) => g.battle === battle) ?? null;
}

/** Goals already won before `battle` starts (their effects are live), in battle order. */
function goalsBefore(battle: number): RogueGoalCfg[] {
  return getRogueConfig().goals.filter((g) => g.battle < battle);
}

/** Hex radius of the map for this battle (latest passed goal that sets one wins). */
export function rogueMapRadius(battle: number): number {
  let radius = ROGUE_HEX_RADIUS;
  for (const g of goalsBefore(battle)) {
    if (g.effects.mapRadius != null) radius = g.effects.mapRadius;
  }
  return radius;
}

/** Victory-shop size when rolling offers for `battle` (the upcoming fight). */
export function rogueShopSizeFor(battle: number): number {
  let size = getRogueConfig().globals.shopSize;
  for (const g of goalsBefore(battle)) {
    if (g.effects.shopSize != null) size = g.effects.shopSize;
  }
  return size;
}

/** First battle where enemies get promotions: the global start, pulled earlier by goals. */
export function rogueEnemyPromoStart(battle: number): number {
  let start = getRogueConfig().globals.enemyPromoStart;
  for (const g of goalsBefore(battle)) {
    if (g.effects.enemyPromosOn) start = Math.min(start, g.battle + 1);
  }
  return start;
}

/** How many random enemy promotions to stamp for this battle (0 before the start battle). */
export function rogueEnemyPromoCount(battle: number): number {
  const b = Math.max(0, Math.floor(battle));
  return Math.max(0, b - (rogueEnemyPromoStart(b) - 1));
}

/** True once a passed goal switched on the cavalry General rule for `battle`. */
export function rogueCavalryGeneralOn(battle: number): boolean {
  return goalsBefore(battle).some((g) => g.effects.cavalryGeneral);
}

/** Give the General promotion to the highest-value mounted unit (first one on a tie). */
function giveCavalryGeneral(army: RogueUnit[]): RogueUnit[] {
  let best = -1;
  army.forEach((u, i) => {
    const s = UNIT_STATS[u.type];
    if (s?.unitClass !== 'mounted') return;
    if (best < 0 || s.value > UNIT_STATS[army[best]!.type]!.value) best = i;
  });
  if (best < 0) return army;
  const unit = army[best]!;
  if (unit.unitTokens?.includes('general')) return army;
  return army.map((u, i) =>
    i === best ? { ...u, unitTokens: sanitizeUnitTokens([...(u.unitTokens ?? []), 'general']) } : u,
  );
}

/** One-line summary of a goal's prize and effects for the victory screen. */
export function describeRogueGoal(goal: RogueGoalCfg, period: Period): string {
  const era = sanitizePeriod(period);
  const parts: string[] = [];
  const { prize, effects } = goal;
  if (prize.gold) parts.push(`+${prize.gold} gold`);
  const units = prize.units.filter((t) => UNIT_STATS[t]?.category === era);
  if (units.length) parts.push(`new units: ${units.map((t) => UNIT_STATS[t].name).join(', ')}`);
  if (prize.promos.length) {
    parts.push(`promotions: ${prize.promos.map((t) => UNIT_TOKEN_LABEL[t]).join(', ')}`);
  }
  if (prize.blessings.length) {
    parts.push(`blessings: ${prize.blessings.map((b) => BLESSING_LABEL[b]).join(', ')}`);
  }
  const prizeText = parts.length ? `Prize: ${parts.join('; ')}.` : '';
  const fx: string[] = [];
  if (effects.mapRadius != null) fx.push(`map radius ${effects.mapRadius}`);
  if (effects.enemyPromosOn) fx.push('enemy promotions');
  if (effects.cavalryGeneral) fx.push('General promotion on your best cavalry unit');
  if (effects.enemyExtraUnits) fx.push(`${effects.enemyExtraUnits} extra enemy unit${effects.enemyExtraUnits === 1 ? '' : 's'}`);
  if (effects.shopSize != null) fx.push(`shop size ${effects.shopSize}`);
  const fxText = fx.length ? `From now on: ${fx.join(', ')}.` : '';
  return [prizeText, fxText].filter(Boolean).join(' ');
}

/** Army entry — type plus any kickoff tokens that survive between battles. */
export type RogueUnit = {
  type: UnitType;
  unitTokens?: UnitTokenType[];
};

export type RogueRun = {
  battle: number;
  period: Period;
  playerArmy: RogueUnit[];
  enemyArmy: RogueUnit[];
  aiStyle: AiStyle;
  /** Spendable coin; leftovers carry between battles. */
  gold: number;
  /** Blessings the player holds. Consumed when they trigger. Missing on old runs. */
  blessings?: BlessingType[];
  /** Anthony's Journey: fixed Anthony + Fizzgig start, game over only when Anthony dies. */
  anthony?: boolean;
};

/** Anthony's Journey roster (unit ids from units.json). */
export const ANTHONY_UNIT: UnitType = 'u-mw4vuw6xnwnt'; // Legionaire Anthony
export const ANTHONY_COMPANION: UnitType = 'u-mx4q4s9k9j2a'; // Fizzgig (hero, not recruitable)
export const ANTHONY_PERIOD: Period = 'ancient';

/** Both Journey units exist in the loaded roster. */
export function anthonyJourneyAvailable(): boolean {
  return !!UNIT_STATS[ANTHONY_UNIT] && !!UNIT_STATS[ANTHONY_COMPANION];
}

/** Gold cost for each promotion after the first free pick. */
export const ROGUE_PROMO_COST = 1;

/** Open post-victory shop (offers rolled once per win). */
export type RogueShop = {
  offers: UnitType[];
  /** Units bought this shop, queued onto the next army. */
  purchased: UnitType[];
  /** Gold gained from stars this battle (1 per star). */
  starGold: number;
  /** Gold from Wealthy promotions on living player units. */
  wealthyGold: number;
  /** Gold prize for winning a goal battle. */
  goalGold: number;
  /** Promotion choices — first take free, extras cost ROGUE_PROMO_COST each. */
  promotions: PromotionTokenType[];
  /** True after the free promotion has been claimed this shop. */
  freePromoTaken: boolean;
};

/**
 * Combat kits for the era that the config lists for this purpose.
 * `battle` is the upcoming fight (shop after battle N uses N+1).
 */
export function rogueUnitPool(
  period: Period,
  purpose: 'shop' | 'start' | 'enemy' = 'shop',
  battle = 1,
): UnitType[] {
  const era = sanitizePeriod(period);
  const progress = getRogueProgress();
  return UNIT_TYPES.filter((t) => {
    const s = UNIT_STATS[t];
    if (!s || s.category !== era) return false;
    return unitAvailableInRun(t, battle, purpose, progress);
  });
}

export function rogueUnitCost(type: UnitType): number {
  return configuredUnitCost(type);
}

/**
 * Random recruitable kit for this purpose and battle (from/to range + flags).
 */
export function pickRogueUnit(
  period: Period,
  avoid?: UnitType[],
  purpose: 'shop' | 'start' | 'enemy' = 'shop',
  battle = 1,
): UnitType {
  const pool = rogueUnitPool(period, purpose, battle);
  const prefer = avoid?.length
    ? pool.filter((t) => !avoid.includes(t))
    : pool;
  const list = prefer.length ? prefer : pool;
  if (!list.length) throw new Error(`No recruitable units for ${sanitizePeriod(period)}`);
  return list[Math.floor(Math.random() * list.length)]!;
}

/** The Knight chess piece for this era, else the highest-value unit in the start pool. */
export function pickRogueKnight(period: Period): UnitType {
  const pool = rogueUnitPool(period, 'start', 1);
  const knights = pool.filter((t) => statsOf(t).chess.toLowerCase() === 'knight');
  if (knights.length) {
    return knights[Math.floor(Math.random() * knights.length)]!;
  }
  if (!pool.length) throw new Error(`No recruitable units for ${sanitizePeriod(period)}`);
  const top = Math.max(...pool.map((t) => statsOf(t).value));
  const best = pool.filter((t) => statsOf(t).value === top);
  return best[Math.floor(Math.random() * best.length)]!;
}

/** Three (or fewer) distinct random recruits for the victory shop. */
export function rollRogueShopOffers(
  period: Period,
  count = rogueShopSize(),
  battle = 1,
): UnitType[] {
  const offers: UnitType[] = [];
  const n = Math.max(0, Math.floor(count));
  for (let i = 0; i < n; i++) {
    const pool = rogueUnitPool(period, 'shop', battle);
    if (!pool.length) break;
    offers.push(pickRogueUnit(period, offers, 'shop', battle));
  }
  return offers;
}

/** Distinct random promotions for the victory shop (up to `count`). */
export function rollRoguePromotions(
  count = rogueShopSize(),
  battle = 1,
  /** Anthony's Journey: Anthony is the only General. */
  noGeneral = false,
): PromotionTokenType[] {
  const progress = getRogueProgress();
  const pool = PROMOTION_TOKEN_TYPES.filter(
    (t) => !(noGeneral && t === 'general') && promoAvailableInRun(t, battle, 'shop', progress),
  );
  const out: PromotionTokenType[] = [];
  const n = Math.max(0, Math.min(Math.floor(count), pool.length));
  for (let i = 0; i < n; i++) {
    const j = Math.floor(Math.random() * pool.length);
    out.push(pool.splice(j, 1)[0]!);
  }
  return out;
}

/**
 * Victory shop — `starGold` is 1 per earned star; `wealthyGold` is +1 per
 * Wealthy chevron on living player units. Offers follow each unit's from/to range.
 */

function withRogueGold(run: RogueRun, gold: number): RogueRun {
  const next = { ...run, gold };
  recordRogueGold(gold);
  return next;
}

export function openRogueShop(
  run: RogueRun,
  starGold: number,
  wealthyGold = 0,
): { run: RogueRun; shop: RogueShop } {
  const stars = Math.max(0, Math.floor(starGold));
  const wealth = Math.max(0, Math.floor(wealthyGold));
  const g = getRogueConfig().globals;
  const goalGold = rogueGoalAt(run.battle)?.prize.gold ?? 0;
  const gain = stars * g.starGoldPerStar + wealth * g.wealthyGoldPer + goalGold;
  const nextBattle = run.battle + 1;
  return {
    run: withRogueGold(run, run.gold + gain),
    shop: {
      offers: rollRogueShopOffers(
        run.period,
        rogueShopSizeFor(nextBattle),
        nextBattle,
      ),
      purchased: [],
      starGold: stars * g.starGoldPerStar,
      wealthyGold: wealth * g.wealthyGoldPer,
      goalGold,
      promotions: rollRoguePromotions(rogueShopSizeFor(nextBattle), nextBattle, run.anthony),
      freePromoTaken: false,
    },
  };
}

function enemyPromoPool(battle: number): Exclude<PromotionTokenType, 'general'>[] {
  const progress = getRogueProgress();
  return PROMOTION_TOKEN_TYPES.filter((t) =>
    promoAvailableInRun(t, battle, 'enemy', progress),
  ) as Exclude<PromotionTokenType, 'general'>[];
}

function stackableCount(unit: RogueUnit): number {
  return (unit.unitTokens ?? []).filter(isStackablePromotion).length;
}

/** Drop enemy stackable promos, then stamp `count` random ones (same unit can be hit twice). */
export function applyRogueEnemyPromotions(
  army: RogueUnit[],
  count: number,
  battle = 999,
): RogueUnit[] {
  const n = Math.max(0, Math.floor(count));
  const pool = enemyPromoPool(battle);
  const out: RogueUnit[] = army.map((u) => {
    const kept = (u.unitTokens ?? []).filter((t) => !isStackablePromotion(t));
    return kept.length ? { type: u.type, unitTokens: kept } : { type: u.type };
  });
  if (!n || !out.length || !pool.length) return out;
  for (let i = 0; i < n; i++) {
    // Pick a promo first, then a unit it fits (Range needs a shooter, Attack a melee kit).
    const fits = pool.filter((p) =>
      out.some((u) => stackableCount(u) < MAX_UNIT_PROMOTIONS && promoFitsPiece(p, u.type)),
    );
    if (!fits.length) break;
    const promo = fits[Math.floor(Math.random() * fits.length)]!;
    const eligible = out
      .map((u, idx) => ({ u, idx }))
      .filter(({ u }) => stackableCount(u) < MAX_UNIT_PROMOTIONS && promoFitsPiece(promo, u.type));
    const pick = eligible[Math.floor(Math.random() * eligible.length)]!;
    const unitTokens = sanitizeUnitTokens([
      ...(pick.u.unitTokens ?? []),
      promo,
    ]);
    out[pick.idx] = { type: pick.u.type, unitTokens };
  }
  return out;
}

/**
 * Buy offer at index if affordable. Removes it from the shelf.
 * Returns null when the slot is gone or gold is short.
 */
export function buyRogueShopOffer(
  run: RogueRun,
  shop: RogueShop,
  index: number,
): { run: RogueRun; shop: RogueShop } | null {
  const type = shop.offers[index];
  if (type == null) return null;
  const cost = rogueUnitCost(type);
  if (run.gold < cost) return null;
  const offers = shop.offers.slice();
  offers.splice(index, 1);
  return {
    run: withRogueGold(run, run.gold - cost),
    shop: {
      offers,
      purchased: [...shop.purchased, type],
      starGold: shop.starGold,
      wealthyGold: shop.wealthyGold,
      goalGold: shop.goalGold,
      promotions: shop.promotions,
      freePromoTaken: shop.freePromoTaken,
    },
  };
}

/** Cost to take the promotion at `index` (0 = still free). */
export function roguePromoCost(shop: RogueShop): number {
  if (!shop.freePromoTaken && getRogueConfig().globals.firstPromoFree) return 0;
  return getRogueConfig().globals.promoCost;
}

/**
 * Take promotion offer at index. First is free; later ones cost ROGUE_PROMO_COST.
 * Removes only that offer — extras stay for purchase.
 */
export function takeRoguePromotionOffer(
  run: RogueRun,
  shop: RogueShop,
  index: number,
): { run: RogueRun; shop: RogueShop; promo: PromotionTokenType } | null {
  const promo = shop.promotions[index];
  if (promo == null) return null;
  const cost = roguePromoCost(shop);
  if (run.gold < cost) return null;
  const promotions = shop.promotions.slice();
  promotions.splice(index, 1);
  return {
    run: cost ? withRogueGold(run, run.gold - cost) : run,
    shop: {
      ...shop,
      promotions,
      freePromoTaken: true,
    },
    promo,
  };
}

/** Depth from a side's home edge (0 = rim). */
function edgeDepth(
  h: { col: number; row: number },
  side: Side,
  cols: number,
  rows: number,
): number {
  const edge = DEFAULT_ARMY_EDGE[side];
  if (edge === 'bottom') return rows - 1 - h.row;
  if (edge === 'top') return h.row;
  if (edge === 'left') return h.col;
  return cols - 1 - h.col;
}

function edgeAlong(
  h: { col: number; row: number },
  side: Side,
  cols: number,
  rows: number,
): number {
  const edge = DEFAULT_ARMY_EDGE[side];
  if (edge === 'bottom') return h.col;
  if (edge === 'top') return cols - 1 - h.col;
  if (edge === 'left') return h.row;
  return rows - 1 - h.row;
}

/** Pack an army onto the hex disk rim (centered on the first full-enough rank). */
function stampRogueArmy(
  units: RogueUnit[],
  side: Side,
  cols: number,
  rows: number,
  radius: number,
  center: { col: number; row: number },
): ArmyStamp[] {
  const onDisk = (h: { col: number; row: number }) =>
    distance(h, center, RANDOM_ORIENTATION) <= radius;
  const cells: { col: number; row: number; depth: number; along: number }[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const h = { col, row };
      if (!onDisk(h)) continue;
      cells.push({
        col,
        row,
        depth: edgeDepth(h, side, cols, rows),
        along: edgeAlong(h, side, cols, rows),
      });
    }
  }
  cells.sort((a, b) => a.depth - b.depth || a.along - b.along);

  const picked: { col: number; row: number }[] = [];
  let depth = cells[0]?.depth ?? 0;
  while (picked.length < units.length && depth < Math.max(cols, rows)) {
    const rank = cells
      .filter((c) => c.depth === depth)
      .sort((a, b) => a.along - b.along);
    const need = units.length - picked.length;
    if (rank.length >= need) {
      const start = Math.floor((rank.length - need) / 2);
      for (let i = 0; i < need; i++) {
        const c = rank[start + i]!;
        picked.push({ col: c.col, row: c.row });
      }
      break;
    }
    depth += 1;
  }
  // Overflow: keep taking next rim cells.
  if (picked.length < units.length) {
    for (const c of cells) {
      if (picked.some((p) => p.col === c.col && p.row === c.row)) continue;
      picked.push({ col: c.col, row: c.row });
      if (picked.length >= units.length) break;
    }
  }

  const facing = facingFromStamp({ side });
  const out: ArmyStamp[] = [];
  for (let i = 0; i < units.length; i++) {
    const u = units[i]!;
    const hex = picked[i];
    if (!hex) break;
    const packed = withStory(u.unitTokens, undefined);
    out.push({
      type: u.type,
      col: hex.col,
      row: hex.row,
      side,
      unitTokens: packed.unitTokens,
      facing: sanitizeStampFacing(side, facing),
    });
  }
  return out;
}

export function rogueArmyStamps(
  run: RogueRun,
  cols?: number,
  rows?: number,
  radius = rogueMapRadius(run.battle),
): ArmyStamp[] {
  const disk = rogueHexDisk(radius);
  const c = cols ?? disk.cols;
  const r = rows ?? disk.rows;
  return [
    ...stampRogueArmy(run.playerArmy, 'red', c, r, radius, disk.center),
    ...stampRogueArmy(run.enemyArmy, 'blue', c, r, radius, disk.center),
  ];
}

export function createRogueRun(
  period: Period,
  aiStyle: AiStyle = 'aggressive',
  opts: { anthony?: boolean } = {},
): RogueRun {
  const anthony = !!opts.anthony;
  if (anthony) period = ANTHONY_PERIOD;
  const battle = 1;
  const playerArmy: RogueUnit[] = [];
  const enemyArmy: RogueUnit[] = [];
  const startCount = getRogueConfig().globals.startCount;
  if (anthony) {
    playerArmy.push(
      { type: ANTHONY_UNIT, unitTokens: ['general'] },
      { type: ANTHONY_COMPANION },
    );
  } else {
    // General always starts on the era's Knight, or the highest-value start-pool unit.
    playerArmy.push({
      type: pickRogueKnight(period),
      unitTokens: ['general'],
    });
  }
  while (!anthony && playerArmy.length < startCount) {
    if (!rogueUnitPool(period, 'start', battle).length) break;
    playerArmy.push({
      type: pickRogueUnit(
        period,
        playerArmy.map((u) => u.type),
        'start',
        battle,
      ),
    });
  }
  for (let i = 0; i < startCount; i++) {
    if (!rogueUnitPool(period, 'enemy', battle).length) break;
    enemyArmy.push({
      type: pickRogueUnit(
        period,
        enemyArmy.map((u) => u.type),
        'enemy',
        battle,
      ),
    });
  }
  const run: RogueRun = {
    battle,
    period: sanitizePeriod(period),
    playerArmy,
    enemyArmy: applyRogueEnemyPromotions(
      enemyArmy,
      rogueEnemyPromoCount(battle),
      battle,
    ),
    aiStyle,
    gold: getRogueConfig().globals.startGold,
    blessings: [],
    ...(anthony ? { anthony: true } : {}),
  };
  recordRogueRunStarted(run.gold);
  return run;
}

/** Tokens that should ride with a unit into the next battle. */
function carryTokens(piece: Piece): UnitTokenType[] | undefined {
  const tokens = unitTokensOf(piece).filter(isPromotionToken);
  return tokens.length ? tokens : undefined;
}

/** Living player pieces → army entries (board order). Empty = wipe. */
export function survivorUnits(
  pieces: Piece[],
  playerSide: 'red' | 'blue' = 'red',
): RogueUnit[] {
  return pieces
    .filter((p) => p.side === playerSide)
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .map((p) => {
      const unitTokens = carryTokens(p);
      return unitTokens ? { type: p.type, unitTokens } : { type: p.type };
    });
}

/** Living player pieces → types only. */
export function survivorTypes(
  pieces: Piece[],
  playerSide: 'red' | 'blue' = 'red',
): UnitType[] {
  return survivorUnits(pieces, playerSide).map((u) => u.type);
}

/**
 * After a win + shop: keep living player units, append purchases,
 * enemy gains +1 random unit (from the in-run enemy pool), re-stamp enemy promos,
 * next battle. Past the goal this keeps going until the player dies.
 * Returns null if the player has no survivors (shouldn't happen on a wipeout win).
 */
export function advanceRogueRun(
  run: RogueRun,
  livingPlayer: RogueUnit[],
  purchased: UnitType[] = [],
  /** Blessing carry-over from the finished battle. */
  carry: { revived?: RogueUnit[]; blessings?: BlessingType[] } = {},
): RogueRun | null {
  if (!livingPlayer.length) return null;
  const battle = run.battle + 1;
  const goal = rogueGoalAt(run.battle);
  const era = sanitizePeriod(run.period);
  const prizeUnits = (goal?.prize.units ?? []).filter((t) => UNIT_STATS[t]?.category === era);
  // Journey: a fallen Fizzgig comes back (fresh) for the next battle.
  const fizzgigBack =
    run.anthony &&
    ![...livingPlayer, ...(carry.revived ?? [])].some((u) => u.type === ANTHONY_COMPANION)
      ? [{ type: ANTHONY_COMPANION }]
      : [];
  const withPrize = grantPrizePromos(
    [
      ...livingPlayer,
      ...fizzgigBack,
      ...(carry.revived ?? []).map((u): RogueUnit => ({
        type: u.type,
        ...(u.unitTokens?.length ? { unitTokens: [...u.unitTokens] } : {}),
      })),
      ...purchased.map((type): RogueUnit => ({ type })),
      ...prizeUnits.map((type): RogueUnit => ({ type })),
    ],
    goal?.prize.promos ?? [],
  );
  // Journey: Anthony stays the only General, so no cavalry General rule.
  const playerArmy =
    !run.anthony && rogueCavalryGeneralOn(battle) ? giveCavalryGeneral(withPrize) : withPrize;
  const grown = [...run.enemyArmy];
  const extra = 1 + (goal?.effects.enemyExtraUnits ?? 0);
  for (let i = 0; i < extra; i++) {
    if (!rogueUnitPool(run.period, 'enemy', battle).length) break;
    grown.push({
      type: pickRogueUnit(
        run.period,
        grown.map((u) => u.type),
        'enemy',
        battle,
      ),
    });
  }
  return {
    ...run,
    battle,
    blessings: sanitizeBlessings([
      ...(carry.blessings ?? run.blessings ?? []),
      ...(goal?.prize.blessings ?? []),
    ]),
    playerArmy,
    enemyArmy: applyRogueEnemyPromotions(
      grown,
      rogueEnemyPromoCount(battle),
      battle,
    ),
  };
}

/** Stamp each prize promotion on a random unit that still has a free promotion slot. */
function grantPrizePromos(
  army: RogueUnit[],
  promos: readonly PromotionTokenType[],
): RogueUnit[] {
  const out = army.map((u) => ({ ...u }));
  for (const promo of promos) {
    if (promo === 'general') continue;
    const eligible = out.filter(
      (u) => stackableCount(u) < MAX_UNIT_PROMOTIONS && promoFitsPiece(promo, u.type),
    );
    if (!eligible.length) break;
    const pick = eligible[Math.floor(Math.random() * eligible.length)]!;
    pick.unitTokens = sanitizeUnitTokens([...(pick.unitTokens ?? []), promo]);
  }
  return out;
}

/** Blessings a temple may hand out in this battle (enabled + unlocked). */
export function rogueBlessingPool(battle: number): BlessingType[] {
  const progress = getRogueProgress();
  return BLESSING_TYPES.filter((id) => blessingAvailableInRun(id, battle, progress));
}

/** True after the player finishes the goal battle and opts out (UI clears the run). */
export function rogueRunComplete(run: RogueRun): boolean {
  return run.battle > getRogueConfig().globals.goalBattles;
}

export function rogueBattleLabel(run: RogueRun): string {
  const goal = getRogueConfig().globals.goalBattles;
  if (run.battle > goal) return `Battle ${run.battle}`;
  return `Battle ${run.battle}/${goal}`;
}

export function rogueArmyHint(run: RogueRun): string {
  const you = run.playerArmy.map((u) => statsOf(u.type).name).join(', ');
  const them = run.enemyArmy.map((u) => statsOf(u.type).name).join(', ');
  return `You ${run.playerArmy.length} (${you}) · Enemy ${run.enemyArmy.length} (${them}) · ${run.gold}g`;
}
