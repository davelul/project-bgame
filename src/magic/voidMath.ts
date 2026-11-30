/**
 * Tallene og regnestykkene bak det svarte hullet, uten grafikk og fysikk,
 * så de kan testes.
 */
import type { Explosion } from './blast';
import { tune } from '../balance/tune';

export const VOID = tune('spells', 'VOID', {
  /** Hvor langt unna du kan åpne det (m). */
  range: 45,
  /** Hvor høyt over bakken det henger (m). */
  hover: 2.6,
  /** Hvor lenge det lever (s). */
  life: 7,
  /** Hvor lang tid det bruker på å åpne seg og på å kollapse (s). */
  grow: 0.8,
  collapse: 0.7,
  /** Radius på den svarte kula når hullet er fullt åpent (m). */
  core: 0.9,
  /** Hvor langt det drar i ting (m). */
  reach: 15,
  /** Hvor sterkt det drar: fart (m/s²) = pull / avstand², og høyeste drag (`maxPull`). */
  pull: 420,
  maxPull: 45,
  /** Hvor mye ting svinger rundt i stedet for rett inn (0..1). */
  swirl: 0.45,
  /** Ting som kommer nærmere enn dette (m) blir spist. */
  eat: 1.5,
  /** Faste ting (gjerder, vegger) nærmere enn dette (m) rives løs. */
  rip: 6.5,
  /** Når det biter av trær, hus og steiner (s etter åpning), og hvor stort. */
  bites: [1.4, 3.1, 4.8] as readonly number[],
  bite: 2.2,
  biteGrow: 0.45,
  /** Hvor fort du selv dras mot hullet (m/s, høyst). */
  playerPull: 7,
  /** Skade per sekund hvis du er helt inntil. */
  burn: 16,
  cooldown: 10,
} as const);

/** Hvor stort hullet er (0..1) `t` sekunder etter at det åpnet seg. */
export function voidScale(t: number): number {
  if (t <= 0) return 0;
  if (t < VOID.grow) {
    const k = t / VOID.grow;
    return 1 - Math.pow(1 - k, 3);
  }
  const end = VOID.life - VOID.collapse;
  if (t < end) return 1;
  if (t >= VOID.life) return 0;
  // Kollaps: blåser seg litt opp, så klapper det sammen
  const k = (t - end) / VOID.collapse;
  return k < 0.3 ? 1 + 0.25 * (k / 0.3) : 1.25 * (1 - (k - 0.3) / 0.7) ** 2;
}

/** Hvor fort (m/s²) noe i avstand `d` dras mot hullet. 0 utenfor rekkevidden. */
export function pullAccel(d: number, scale = 1): number {
  if (d >= VOID.reach || scale <= 0) return 0;
  const edge = Math.min(1, (VOID.reach - d) / 3);
  return Math.min(VOID.maxPull, VOID.pull / Math.max(1, d * d)) * scale * edge;
}

/** Hvor fort du selv dras inn (m/s) i avstand `d`. */
export function playerPullSpeed(d: number, scale = 1): number {
  if (d >= VOID.reach || scale <= 0) return 0;
  return Math.min(VOID.playerPull, 110 / Math.max(1, d * d) + 0.6 * (1 - d / VOID.reach)) * scale;
}

/** Smellet når hullet kollapser: større jo mer det har spist. */
export function collapseExplosion(eaten: number): Explosion {
  const k = Math.min(1, eaten / 25);
  return {
    radius: 8 + 4 * k,
    strength: 12 + 12 * k,
    lift: 1,
    damage: 60 + 140 * k,
    damageReach: 3.5 + 2 * k,
    selfDamage: 30 + 20 * k,
    selfReach: 4.5 + 2 * k,
    element: 'void',
  };
}
