/**
 * Vann: hvor det er vann, hvor mye av en ting som er under vann, oppdrift
 * og motstand. Tre flyter, stein synker sakte, og alt bremses i vannet.
 * Ren matematikk, så den kan testes.
 */

export const WATER = {
  /** Tyngdekraften Rapier bruker (m/s²). */
  gravity: 9.81,
  /** Motstand i vannet (andel fart borte per sekund, helt under vann). */
  drag: 2.4,
  /** Ekstra motstand opp og ned, så ting ikke spretter opp av vannet. */
  verticalDrag: 5,
  /** Motstand på rotasjon. */
  spinDrag: 2.2,
  /** Hvor fort en ting må treffe vannet for å sprute (m/s). */
  splashSpeed: 1.6,
  /** Hvor tregt magikeren går i vann til livet (andel av vanlig fart). */
  wadeSlow: 0.5,
  /** Dybden (m) der magikeren går tregest. */
  wadeDepth: 1.0,
} as const;

export type FloatMaterial = 'wood' | 'stone' | 'other';

/**
 * Hvor tung en ting er i forhold til vann. Under 1 flyter den (og så mye
 * stikker ned i vannet), over 1 synker den.
 */
export const RELATIVE_DENSITY: Record<FloatMaterial, number> = {
  wood: 0.5,
  stone: 2.6,
  other: 0.9,
};

/** En dam: en rund vannflate. */
export interface Pool {
  x: number;
  z: number;
  /** Ytterste kant vannet kan nå (m); bakken bestemmer resten. */
  radius: number;
  /** Høyden på vannflaten. */
  level: number;
}

/** Hvor dypt vannet er i (x, z), eller 0 hvis det er tørt. `ground` = bakkehøyden der. */
export function waterDepth(pool: Pool, x: number, z: number, ground: number): number {
  if (Math.hypot(x - pool.x, z - pool.z) > pool.radius) return 0;
  return Math.max(0, pool.level - ground);
}

/**
 * Hvor stor del av en ting som er under vann (0–1). Tingen er `half` meter
 * høy på hver side av midten sin (`centreY`).
 */
export function submergedFraction(centreY: number, half: number, level: number): number {
  const h = Math.max(0.05, half);
  return Math.min(1, Math.max(0, (level - (centreY - h)) / (2 * h)));
}

/**
 * Oppdrift (m/s² oppover) for en ting som er `sub` under vann og har
 * relativ tetthet `rel`. `gravityScale` = hvor mye tyngdekraften er skrudd
 * opp for tingen, så oppdriften følger med.
 */
export function buoyancyAccel(sub: number, rel: number, gravityScale = 1): number {
  return (WATER.gravity * gravityScale * Math.max(0, sub)) / Math.max(0.05, rel);
}

/** Fartsfaktor etter motstand i ett steg (1 = ingen motstand). */
export function dragFactor(sub: number, dt: number, drag: number = WATER.drag): number {
  return Math.max(0, 1 - drag * Math.max(0, sub) * dt);
}

/** Hvor fort magikeren går i vann som er `depth` meter dypt (andel av vanlig fart). */
export function wadeFactor(depth: number): number {
  const k = Math.min(1, Math.max(0, depth / WATER.wadeDepth));
  return 1 - (1 - WATER.wadeSlow) * k;
}

/** Hvor stort sprutet blir (0–1) når noe med masse `mass` treffer vannet i `speed` m/s. */
export function splashSize(speed: number, mass: number): number {
  if (speed < WATER.splashSpeed) return 0;
  const energy = Math.min(1, (speed - WATER.splashSpeed) / 10);
  const weight = Math.min(1, Math.sqrt(Math.max(0, mass)) / 10);
  return Math.min(1, 0.15 + energy * 0.55 + weight * 0.4);
}

/** Krysser linjen fra `a` til `b` vannflaten i dammen? Gir punktet, eller null. */
export function crossesSurface(
  pool: Pool,
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  groundAt: (x: number, z: number) => number,
): { x: number; y: number; z: number } | null {
  if (a.y < pool.level || b.y >= pool.level) return null;
  const t = (a.y - pool.level) / (a.y - b.y);
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  if (waterDepth(pool, x, z, groundAt(x, z)) <= 0.02) return null;
  return { x, y: pool.level, z };
}
