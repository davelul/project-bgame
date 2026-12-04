/**
 * Regning for Gravity Crush (antigravitasjon), uten grafikk og fysikk, så
 * alt kan testes (se concept-art/spells/gravity-crush.jpg).
 *
 * Gangen i kastet (sekunder fra du klikker):
 *   før     AIM: sonen lyser på bakken der du sikter (ringer og runer)
 *   0.00    CAST: ringen blusser opp, og en søyle av dirrende luft reiser seg
 *   0.15    WEIGHTLESS: alt i sonen mister vekten og stiger til værs
 *   1.65    tyngdekraften smeller tilbake, mange ganger sterkere
 *   1.81    SLAM: alt knuses i bakken (skade, krater, støvbølge)
 *   1.81–5  støvet legger seg, og krateret gløder ut
 */
import { tune } from '../balance/tune';

export const GRAVITY = tune('spells', 'GRAVITY_CRUSH', {
  /** Ventetid mellom hvert kast (s). */
  cooldown: 12,
  /** Så langt unna deg sonen kan legges (m). */
  range: 32,
  /** Radius på sonen (m): 10 m bred. */
  radius: 5,
  /** Fra klikket til monstrene mister vekten (s). */
  liftAt: 0.15,
  /** Så lenge de svever (s). */
  hang: 1.5,
  /** Så høyt de svever, midt i søyla (m). */
  height: 4.2,
  /** Tiden fra tyngdekraften smeller tilbake til de treffer bakken (s). */
  fall: 0.16,
  /** Skaden i smellet. Nok til å knuse alle vanlige monstre. */
  damage: 900,
  /** Sjefer løftes ikke, men tar denne andelen av skaden når smellet går. */
  bossShare: 0.5,
  /** Trykkbølgen etter smellet: så langt ut den dytter ting (m) og hvor hardt (m/s). */
  waveRadius: 11,
  wavePush: 9,
  /** Verden går sakte et øyeblikk idet de treffer (andel av vanlig fart, og hvor lenge i ekte sekunder). */
  hitStop: 0.12,
  hitStopTime: 0.09,
} as const);

/** Tidslinja i sekunder fra klikket. */
export const GRAVITY_T = {
  lift: GRAVITY.liftAt,
  slam: GRAVITY.liftAt + GRAVITY.hang,
  impact: GRAVITY.liftAt + GRAVITY.hang + GRAVITY.fall,
  /** Søyla og lyset er borte, bare krateret ligger igjen. */
  end: GRAVITY.liftAt + GRAVITY.hang + GRAVITY.fall + 3.2,
} as const;

export type GravityPhase = 'cast' | 'weightless' | 'slam' | 'after' | 'done';

export function gravityPhase(t: number): GravityPhase {
  if (t < GRAVITY_T.lift) return 'cast';
  if (t < GRAVITY_T.slam) return 'weightless';
  if (t < GRAVITY_T.impact) return 'slam';
  return t < GRAVITY_T.end ? 'after' : 'done';
}

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number): number => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/**
 * Høyden over bakken (m) for noe som har svevd i `t` sekunder: stiger raskt
 * først, bremser opp og blir hengende og duve. `seed` (0–1) gir hver sin
 * høyde og takt, så de ikke henger på rekke.
 */
export function floatHeight(t: number, height: number = GRAVITY.height, seed = 0.5): number {
  if (t <= 0) return 0;
  const top = height * (0.4 + 1.05 * seed);
  const rise = 1 - Math.exp(-t * (2.6 + seed * 1.4));
  const bob = Math.sin(t * (1.7 + seed * 1.3) + seed * 40) * 0.16 * clamp01(t * 1.5);
  return Math.max(0, top * rise + bob);
}

/** Er (dx, dz) fra midten innenfor sonen? `own` er radiusen til det som står der. */
export function inZone(dx: number, dz: number, radius: number = GRAVITY.radius, own = 0): boolean {
  const r = radius + own * 0.5;
  return dx * dx + dz * dz <= r * r;
}

/** Trykkbølgen: hvor langt ut den er kommet `t` sekunder etter smellet (m). Rask først, så bremser den. */
export function shockRadius(t: number, radius: number = GRAVITY.radius): number {
  if (t <= 0) return radius * 0.6;
  return radius * 0.6 + (GRAVITY.waveRadius * 1.45 - radius * 0.6) * (1 - Math.exp(-t * 3.4));
}

/** Verdens fart (0–1) `t` ekte sekunder etter smellet: et kort hogg der alt står nesten stille. */
export function hitStop(t: number): number {
  if (t < 0 || t >= GRAVITY.hitStopTime) return 1;
  return GRAVITY.hitStop;
}

/** Det effektene tegner akkurat nå, som rene tall. */
export interface GravityLook {
  /** Sikteringen på bakken (0–1). */
  ring: number;
  /** Blusset i ringen når den tennes (0–1). */
  flare: number;
  /** Søyla av dirrende luft (0–1) og hvor høyt den har reist seg (0–1). */
  column: number;
  rise: number;
  /** Lyset i søyla strømmer oppover (+1) mens de svever, og nedover (−1) i smellet. */
  flow: number;
  /** Lysstripene ovenfra i smellet (0–1). */
  streaks: number;
  /** Blitsen i nedslaget (0–1). */
  flash: number;
  /** Krateret (0–1) og gløden i sprekkene (0–1). */
  crater: number;
  ember: number;
  /** Støvbølgen: radius (m) og hvor tett den er (0–1). */
  dustR: number;
  dust: number;
  /** Luften bøyes i søyla (0–1), og rykket nedover i smellet (0–1). */
  bend: number;
  smear: number;
}

export function emptyLook(): GravityLook {
  return { ring: 0, flare: 0, column: 0, rise: 0, flow: 1, streaks: 0, flash: 0, crater: 0, ember: 0, dustR: 0, dust: 0, bend: 0, smear: 0 };
}

/** Sikter du bare (ikke kastet ennå): ringen lyser rolig, uten søyle. */
export function aimLook(out: GravityLook, strength = 1): GravityLook {
  Object.assign(out, emptyLook());
  out.ring = strength;
  return out;
}

/** Utseendet `t` sekunder etter klikket. */
export function gravityLook(t: number, out: GravityLook): GravityLook {
  const T = GRAVITY_T;
  const after = t - T.impact;
  // Ringen er på hele veien, og slukner litt etter smellet
  out.ring = t < T.impact ? 1 : 1 - smooth(0.15, 1.6, after);
  // Blusset: slår til med en gang og faller raskt, med et nytt i smellet
  out.flare = Math.max(Math.exp(-t * 4.2), after >= 0 ? Math.exp(-after * 6) * 0.4 : 0);
  out.rise = smooth(0, 0.55, t);
  out.column = t < T.slam ? smooth(0, 0.3, t) : 1 - smooth(0.05, 0.75, after);
  out.flow = t < T.slam - 0.08 ? 1 : -1;
  out.streaks = t < T.slam - 0.06 ? 0 : after < 0 ? smooth(T.slam - 0.06, T.slam + 0.05, t) : 1 - smooth(0.12, 0.7, after);
  out.flash = after < 0 ? 0 : Math.exp(-after * 9);
  out.crater = after < 0 ? 0 : 1;
  out.ember = after < 0 ? 0 : Math.exp(-after * 0.9);
  out.dustR = shockRadius(after);
  out.dust = after < 0 ? 0 : (1 - smooth(0.9, 2.6, after)) * smooth(0, 0.06, after);
  out.bend = t < T.slam ? smooth(0, 0.4, t) : 1 - smooth(0, 0.35, after);
  out.smear = t < T.slam - 0.04 ? 0 : after < 0 ? 1 : Math.exp(-after * 7);
  return out;
}
