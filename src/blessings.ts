/**
 * Blessings: run-wide boons for the roguelite player. Unlike promotions they ride on the
 * army, not a unit. A random one is gained when a player unit enters a temple; it stays
 * active (shown under the stars) until it triggers.
 */

export const BLESSING_TYPES = ['protected'] as const;
export type BlessingType = (typeof BLESSING_TYPES)[number];

export const BLESSING_LABEL: Record<BlessingType, string> = {
  protected: 'Protected by the gods',
};

export const BLESSING_BLURB: Record<BlessingType, string> = {
  protected:
    'The first unit that dies in combat after this blessing is available again in the next battle, with all its promotions. Used up when it triggers.',
};

export const BLESSING_COLOR: Record<BlessingType, string> = {
  protected: '#f0d060',
};

export function isBlessingType(v: unknown): v is BlessingType {
  return (BLESSING_TYPES as readonly string[]).includes(v as string);
}

/** Drop unknown ids; keeps duplicates (two blessings = two charges). */
export function sanitizeBlessings(raw: unknown): BlessingType[] {
  return Array.isArray(raw) ? raw.filter(isBlessingType) : [];
}

/** Stable pick from `n` options for a seed string (the engine has no RNG). */
export function pickIndex(seed: string, n: number): number {
  if (n <= 1) return 0;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % n;
}
