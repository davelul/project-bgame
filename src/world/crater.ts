/**
 * Formen på et meteorkrater: en skål i midten og en vold av jord rundt.
 * Ren regning, så den kan testes.
 */
import { smoothstep } from '../core/random';

export const CRATER = {
  /** Radius til skåla (m). */
  radius: 4.2,
  /** Hvor dyp skåla er i midten (m). */
  depth: 1.7,
  /** Hvor høy volden rundt er, i forhold til dybden. */
  rim: 0.3,
  /** Hvor langt ut volden går, i forhold til radiusen. */
  reach: 1.8,
} as const;

/**
 * Hvor mye bakken heves (+) eller senkes (-) i avstand `d` fra midten.
 * `wobble` (rundt 1) gjør kanten ujevn: større tall = skåla går lenger ut.
 */
export function craterDelta(d: number, radius: number = CRATER.radius, depth: number = CRATER.depth, wobble = 1): number {
  const t = d / (radius * wobble);
  if (t >= CRATER.reach) return 0;
  const bowl = t < 1 ? -depth * (1 - t * t) : 0;
  const rim = depth * CRATER.rim * Math.exp(-(((t - 1) / 0.32) ** 2)) * smoothstep(CRATER.reach, CRATER.reach - 0.4, t);
  return bowl + rim;
}

/** Ujevn kant: litt forskjellig radius i hver retning (rundt 1). */
export function craterWobble(angle: number, seed: number): number {
  return 1 + 0.07 * Math.sin(angle * 3 + seed) + 0.05 * Math.sin(angle * 5 + seed * 2.3) + 0.03 * Math.sin(angle * 9 + seed * 4.1);
}

/** Hvor mye av kraterfargen en trekant i avstand `d` får (0..1). */
export function craterTint(d: number, radius: number = CRATER.radius): number {
  const t = d / radius;
  if (t < 1) return 0.9;
  return 0.9 * smoothstep(CRATER.reach - 0.2, 1, t);
}
