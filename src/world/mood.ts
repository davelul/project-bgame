/**
 * Stemningen over en runde: dag → gyllen kveld → skumring.
 *
 * Alt her er rene tall, så det kan testes uten grafikk. Været bestemmer
 * fortsatt himmel, lys og tåke hvert bilde; stemningen legges oppå som
 * fargetoner og styrker (se `applyMood` i main.ts og PostFx for
 * fargegraderingen).
 */

export type Rgb = [number, number, number];

export interface Mood {
  /** Sollysets farge. */
  sunColor: Rgb;
  /** Ganges med solstyrken været gir. */
  sun: number;
  /** Solhøyde over horisonten (grader). */
  elevation: number;
  /** Himmellyset ovenfra og gjenskinnet nedenfra. */
  hemiSky: Rgb;
  hemiGround: Rgb;
  /** Ganges med styrken på himmellyset. */
  hemi: number;
  /** Fargetoner som ganges med himmelens farger. */
  skyTop: Rgb;
  skyHorizon: Rgb;
  skyBottom: Rgb;
  /** Fargetone på solskiva og gløden rundt den. */
  sunDisc: Rgb;
  /** Fargetone på tåka og skyene. */
  fog: Rgb;
  cloud: Rgb;
  /** Ganges med lysstyrken i bildet. */
  exposure: number;
  /** Fargegradering: tone over hele bildet og egen tone i skyggene. */
  tint: Rgb;
  shadowTint: Rgb;
  saturation: number;
  contrast: number;
  /** Styrke på gløden rundt lyse ting og på solstrålene. */
  bloom: number;
  rays: number;
  /** Hvor mye ildfluer og glødende sopp som er framme (0–1). */
  glow: number;
}

/** Klar dag: slik skogen ser ut i sandkassa og i starten av en runde. */
export const DAY: Mood = {
  sunColor: [1, 0.94, 0.82],
  sun: 1,
  elevation: 49,
  hemiSky: [0.84, 0.925, 1],
  hemiGround: [0.365, 0.54, 0.27],
  hemi: 1,
  skyTop: [1, 1, 1],
  skyHorizon: [1, 1, 1],
  skyBottom: [1, 1, 1],
  sunDisc: [1, 1, 1],
  fog: [1, 1, 1],
  cloud: [1, 1, 1],
  exposure: 1,
  tint: [1, 1, 1],
  shadowTint: [0, 0.012, 0.03],
  saturation: 1.08,
  contrast: 1.03,
  bloom: 0.5,
  rays: 0.55,
  glow: 0,
};

/** Gyllen kveld: lav, varm sol, lange skygger og kjølige blå skygger. */
export const GOLDEN: Mood = {
  sunColor: [1, 0.68, 0.36],
  sun: 1.25,
  elevation: 23,
  hemiSky: [0.86, 0.8, 0.9],
  hemiGround: [0.5, 0.45, 0.27],
  hemi: 0.88,
  skyTop: [0.95, 0.8, 0.78],
  skyHorizon: [1.18, 0.8, 0.5],
  skyBottom: [1.05, 0.86, 0.7],
  sunDisc: [1.25, 0.8, 0.45],
  fog: [1.12, 0.85, 0.6],
  cloud: [1.1, 0.88, 0.72],
  exposure: 1,
  tint: [1.07, 0.99, 0.88],
  shadowTint: [0.015, 0.01, 0.05],
  saturation: 1.14,
  contrast: 1.05,
  bloom: 0.72,
  rays: 1,
  glow: 0.15,
};

/** Skumring: sola er nesten nede, himmelen er rosa og fiolett, og det gløder i skogen. */
export const DUSK: Mood = {
  sunColor: [1, 0.55, 0.5],
  sun: 0.42,
  elevation: 10,
  hemiSky: [0.62, 0.66, 1],
  hemiGround: [0.3, 0.36, 0.42],
  hemi: 0.95,
  skyTop: [0.42, 0.36, 0.62],
  skyHorizon: [1.02, 0.62, 0.62],
  skyBottom: [0.62, 0.5, 0.62],
  sunDisc: [1.2, 0.5, 0.35],
  fog: [0.6, 0.52, 0.72],
  cloud: [0.85, 0.6, 0.72],
  exposure: 0.96,
  tint: [0.97, 0.97, 1.05],
  shadowTint: [0.02, 0.015, 0.075],
  saturation: 1.1,
  contrast: 1.04,
  bloom: 0.95,
  rays: 0.5,
  glow: 1,
};

/** Når stemningen skifter i en runde (s). Sluttsjefen kommer etter 20 minutter, i skumringen. */
/** Solformørkelsen (ultimaten Eclipse): blåfiolett halvmørke under den svarte sola. Solhøyden settes fra stemningen den blandes inn i. */
export const ECLIPSE_MOOD: Mood = {
  sunColor: [0.75, 0.7, 1],
  sun: 0.28,
  elevation: 49,
  hemiSky: [0.45, 0.48, 0.95],
  hemiGround: [0.2, 0.2, 0.35],
  hemi: 0.75,
  skyTop: [0.18, 0.16, 0.42],
  skyHorizon: [0.42, 0.36, 0.75],
  skyBottom: [0.3, 0.28, 0.5],
  sunDisc: [0, 0, 0],
  fog: [0.35, 0.33, 0.62],
  cloud: [0.4, 0.36, 0.7],
  exposure: 0.95,
  tint: [0.86, 0.86, 1.02],
  shadowTint: [0.03, 0.02, 0.09],
  saturation: 1,
  contrast: 1.08,
  bloom: 1.1,
  rays: 0,
  glow: 1,
};

export const MOOD_TIMES = {
  /** Dagen varer til hit. */
  dayEnd: 5 * 60,
  /** Fra hit er det gyllen kveld. */
  goldenStart: 8 * 60,
  goldenEnd: 13 * 60,
  /** Fra hit er det skumring. */
  duskStart: 17 * 60,
} as const;

const KEYS = Object.keys(DAY) as (keyof Mood)[];

/** En tom stemning å fylle inn i (så vi slipper å lage nye objekter hvert bilde). */
export function createMood(): Mood {
  const m = {} as Record<string, unknown>;
  for (const k of KEYS) {
    const v = DAY[k];
    m[k] = Array.isArray(v) ? [...v] : v;
  }
  return m as unknown as Mood;
}

function smooth(t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

/** Blander to stemninger (t = 0 gir `a`, t = 1 gir `b`) inn i `out`. */
export function mixMood(a: Mood, b: Mood, t: number, out: Mood): Mood {
  const o = out as unknown as Record<string, number | Rgb>;
  for (const k of KEYS) {
    const x = a[k];
    const y = b[k];
    if (typeof x === 'number') o[k] = x + ((y as number) - x) * t;
    else {
      const c = o[k] as Rgb;
      const yy = y as Rgb;
      c[0] = x[0] + (yy[0] - x[0]) * t;
      c[1] = x[1] + (yy[1] - x[1]) * t;
      c[2] = x[2] + (yy[2] - x[2]) * t;
    }
  }
  return out;
}

/**
 * Stemningen `seconds` ut i en runde. `null` (sandkassa og menyen) gir dag.
 */
export function moodAt(seconds: number | null, out: Mood): Mood {
  const T = MOOD_TIMES;
  if (seconds === null || seconds <= T.dayEnd) return mixMood(DAY, DAY, 0, out);
  if (seconds < T.goldenStart) return mixMood(DAY, GOLDEN, smooth((seconds - T.dayEnd) / (T.goldenStart - T.dayEnd)), out);
  if (seconds <= T.goldenEnd) return mixMood(GOLDEN, GOLDEN, 0, out);
  if (seconds < T.duskStart) return mixMood(GOLDEN, DUSK, smooth((seconds - T.goldenEnd) / (T.duskStart - T.goldenEnd)), out);
  return mixMood(DUSK, DUSK, 0, out);
}

/**
 * Solretningen for en solhøyde (grader). Sola står i samme himmelretning
 * hele tiden og synker bare. Høyden rundes til små trinn, så skyggene ikke
 * kryper et lite hakk hvert eneste bilde mens sola går ned.
 */
export function sunDirectionFor(elevationDeg: number, out: { x: number; y: number; z: number }): void {
  const e = (Math.round(elevationDeg * 4) / 4) * (Math.PI / 180);
  const c = Math.cos(e);
  // Himmelretningen (0.55, 0.35) gjort om til lengde 1
  out.x = c * 0.8437;
  out.y = Math.sin(e);
  out.z = c * 0.5369;
}
