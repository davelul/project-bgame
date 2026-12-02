/**
 * Regnestykkene bak exp og nivåer: hvor mye exp hvert nivå krever, hvilken
 * farge en exp-kule får etter hvor mye den er verdt, og hvordan kulene
 * flyr mot deg når du kommer nær. Ingen grafikk her, så det kan testes.
 */
import { tune } from '../balance/tune';

export const EXP = tune('exp', 'EXP', {
  /** Kulene innenfor denne avstanden flyr mot deg (m). */
  pickupRadius: 3.2,
  /** Så nær må en kule være for å bli tatt (m). */
  collectRadius: 0.65,
  /** Høyden kula svever over bakken (m). */
  hover: 0.55,
  /** Høyden på deg som kulene sikter mot (m over føttene). */
  aimHeight: 0.95,
  /** Flest kuler på bakken samtidig. Kommer det flere, slås de sammen. */
  capacity: 700,
  /** Tyngdekraft mens kula spretter ut fra monsteret (m/s²). */
  gravity: 22,
  /** Fart rett etter at kula «kjenner» deg: et lite hopp bakover (m/s). */
  recoil: 3.2,
  /** Hvor fort kulene øker farten mot deg (m/s²), og høyeste fart (m/s). */
  pull: 46,
  maxSpeed: 26,
} as const);

/** Exp fra de store monstrene. Svermen har sin egen verdi i `SWARM`. */
export const MONSTER_EXP = tune('exp', 'MONSTER_EXP', {
  /** Slim etter størrelse: [ubrukt, lite, middels, stort]. */
  slime: [0, 6, 12, 24] as readonly number[],
  /** Troll og edderkopp. */
  troll: 120,
  spider: 54,
  /** En eggsekk fra The Spider du skyter i stykker. */
  egg: 12,
  /** Sjefene: Slimkongen (og hver av de små han deler seg i), The Spider og The Troll. */
  king: 450,
  smallKing: 180,
  spiderBoss: 900,
  trollBoss: 1800,
} as const);

/**
 * Exp som trengs for hvert nivå i runden: `base` til nivå 2, så `perLevel`
 * mer for hvert nivå, pluss `square` × nivå² (så det blir brattere).
 */
export const LEVEL_CURVE = tune('exp', 'LEVEL_CURVE', {
  /** Exp fra nivå 1 til 2. */
  base: 5,
  /** Så mye mer for hvert nivå. */
  perLevel: 8,
  /** Pluss dette × (nivå − 1)², så det blir brattere og brattere. */
  square: 0.45,
});

/** Exp som trengs for å gå fra `level` til neste. Litt mer for hvert nivå. */
export function expForLevel(level: number): number {
  const n = Math.max(0, Math.floor(level) - 1);
  return Math.round(LEVEL_CURVE.base + LEVEL_CURVE.perLevel * n + LEVEL_CURVE.square * n * n);
}

export interface LevelState {
  level: number;
  /** Exp samlet mot neste nivå. */
  exp: number;
  /** Alt du har samlet i runden. */
  total: number;
}

export function newLevelState(): LevelState {
  return { level: 1, exp: 0, total: 0 };
}

/** Legger til exp, og gir hvor mange nivåer du gikk opp. */
export function addExp(s: LevelState, amount: number): number {
  if (!(amount > 0)) return 0;
  s.exp += amount;
  s.total += amount;
  let ups = 0;
  for (let need = expForLevel(s.level); s.exp >= need; need = expForLevel(s.level)) {
    s.exp -= need;
    s.level++;
    ups++;
  }
  return ups;
}

/** Andel av veien til neste nivå (0–1). */
export function levelProgress(s: LevelState): number {
  return Math.min(1, s.exp / expForLevel(s.level));
}

/** Kulene endrer farge og størrelse etter hvor mye de er verdt. */
export interface OrbTier {
  /** Minste verdi for denne fargen. */
  min: number;
  color: number;
  /** Størrelse (m). */
  size: number;
}

export const ORB_TIERS: readonly OrbTier[] = [
  { min: 0, color: 0x5fe8b0, size: 0.18 },
  { min: 9, color: 0x58b8ff, size: 0.22 },
  { min: 30, color: 0xb67bff, size: 0.27 },
  { min: 90, color: 0xff6fae, size: 0.32 },
  { min: 300, color: 0xffd166, size: 0.38 },
];

/** Livskula: sjelden, rød, og gir litt liv (i stedet for exp). */
export const HEART = tune('exp', 'HEART', {
  color: 0xff3b5c,
  size: 0.3,
  /** Liv den gir. */
  heal: 20,
  /** Sjansen for at et monster slipper en. Elitene i overlevelse slipper alltid en. */
  chance: { swarm: 0.012, beetle: 0.04, slime: 0.04, spider: 0.15, troll: 0.3, king: 0.6, spiderBoss: 0.6, egg: 0.04, trollBoss: 1, leshy: 0.3, glutton: 0.3, wolf: 0.3 },
} as const);

export function tierOf(value: number): number {
  let t = 0;
  for (let i = 0; i < ORB_TIERS.length; i++) if (value >= ORB_TIERS[i]!.min) t = i;
  return t;
}

/**
 * Ett steg for en kule som flyr mot deg. Farten peker mot målet og øker
 * hele tiden, så den til slutt tar deg igjen selv om du løper.
 * Endrer `v` (fart x, y, z) og gir ny fart.
 */
export function homingStep(
  v: Float32Array | number[],
  k: number,
  dx: number,
  dy: number,
  dz: number,
  speed: number,
  dt: number,
): number {
  const d = Math.hypot(dx, dy, dz) || 1;
  const s = Math.min(EXP.maxSpeed, speed + EXP.pull * dt);
  // Styrer mot målet: gammel fart blandes raskt bort, så den ikke går i bane rundt deg
  const turn = Math.min(1, dt * 10);
  v[k] = v[k]! + ((dx / d) * s - v[k]!) * turn;
  v[k + 1] = v[k + 1]! + ((dy / d) * s - v[k + 1]!) * turn;
  v[k + 2] = v[k + 2]! + ((dz / d) * s - v[k + 2]!) * turn;
  return s;
}
