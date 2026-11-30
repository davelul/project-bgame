/**
 * Lyn i stormen: når det slår ned, hvor det treffer (høye ting først) og
 * hvordan lynstrålen ser ut. Ren matematikk, så den kan testes.
 */
import type { Rng } from '../../core/random';
import type { Explosion } from '../../magic/blast';
import { tune } from '../../balance/tune';

export const LIGHTNING = tune('spells', 'LIGHTNING', {
  /** Tid mellom lynene i full storm: korteste og lengste (s). */
  minWait: 4,
  maxWait: 12,
  /** Under denne stormstyrken kommer det ikke lyn. */
  threshold: 0.55,
  /** Lynet slår ned innenfor denne avstanden fra magikeren (m)… */
  reach: 55,
  /** …men sjelden nærmere enn dette. */
  near: 9,
  /** Sjanse for at lynet slår ned nær magikeren (kan treffe deg!). */
  closeChance: 0.12,
  /** Et tre innenfor denne avstanden fra nedslaget trekker til seg lynet (m). */
  treeSnap: 10,
  /** Høyden lynet starter fra (m over bakken). */
  height: 70,
  /** Hvor lenge lynstrålen vises (s) og blinkene i den. */
  life: 0.45,
  /** Lyden går 343 m/s: torden kommer etter glimtet. */
  soundSpeed: 343,
  /** Radius for ilden lynet tenner (m). */
  ignite: 2.2,
} as const);

export const LIGHTNING_EXPLOSION: Explosion = tune('spells', 'LIGHTNING_EXPLOSION', {
  element: 'lightning',
  radius: 4.5,
  strength: 8,
  lift: 1.6,
  damage: 45,
  damageReach: 2.2,
  selfDamage: 40,
  selfReach: 4,
});

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Noe høyt lynet kan slå ned i: toppen av et tre. */
export interface StrikeCandidate extends Point3 {
  /** Hvor høyt det står over bakken (m). */
  height: number;
}

/** Sekunder til neste lyn. Oftere jo mer storm det er; aldri under terskelen. */
export function nextStrikeWait(rng: Rng, storm: number): number {
  if (storm < LIGHTNING.threshold) return Infinity;
  const k = (storm - LIGHTNING.threshold) / (1 - LIGHTNING.threshold);
  const base = LIGHTNING.minWait + rng() * (LIGHTNING.maxWait - LIGHTNING.minWait);
  return base / Math.max(0.35, k);
}

/**
 * Hvor lynet slår ned. Velger et tilfeldig punkt rundt magikeren; står det
 * et tre i nærheten, slår lynet ned i toppen av det (høye trær først).
 * Returnerer `tree` = indeksen til treet, eller -1 for bakken.
 */
export function pickStrike(
  rng: Rng,
  centre: Point3,
  candidates: readonly StrikeCandidate[],
  groundAt: (x: number, z: number) => number,
): Point3 & { tree: number } {
  const close = rng() < LIGHTNING.closeChance;
  const a = rng() * Math.PI * 2;
  const r = close ? 2 + rng() * (LIGHTNING.near - 2) : LIGHTNING.near + Math.sqrt(rng()) * (LIGHTNING.reach - LIGHTNING.near);
  const x = centre.x + Math.cos(a) * r;
  const z = centre.z + Math.sin(a) * r;
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const d = Math.hypot(c.x - x, c.z - z);
    if (d > LIGHTNING.treeSnap) continue;
    // Høye trær trekker lynet til seg fra lenger unna
    const score = d - c.height * 0.6;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best >= 0) {
    const c = candidates[best];
    return { x: c.x, y: c.y, z: c.z, tree: best };
  }
  return { x, y: groundAt(x, z), z, tree: -1 };
}

/**
 * En takkete lynstråle fra `top` til `bottom`. Første og siste punkt er
 * nøyaktig start og slutt; punktene imellom slenger til sidene.
 */
export function boltPath(rng: Rng, top: Point3, bottom: Point3, segments: number, jag = 1): Point3[] {
  const pts: Point3[] = [{ ...top }];
  const len = Math.hypot(bottom.x - top.x, bottom.y - top.y, bottom.z - top.z);
  const sway = (len / segments) * 0.55 * jag;
  let ox = 0;
  let oz = 0;
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    // Avviket vandrer, men trekkes mot null nær bunnen så lynet treffer målet
    ox = (ox + (rng() - 0.5) * 2 * sway) * (1 - t * 0.35);
    oz = (oz + (rng() - 0.5) * 2 * sway) * (1 - t * 0.35);
    const fade = Math.sin(Math.PI * t);
    pts.push({
      x: top.x + (bottom.x - top.x) * t + ox * fade,
      y: top.y + (bottom.y - top.y) * t + (rng() - 0.5) * sway * 0.3,
      z: top.z + (bottom.z - top.z) * t + oz * fade,
    });
  }
  pts.push({ ...bottom });
  return pts;
}

/** Hvor lenge det går før tordenen høres (s). */
export function thunderDelay(dist: number): number {
  return Math.max(0, dist) / LIGHTNING.soundSpeed;
}
