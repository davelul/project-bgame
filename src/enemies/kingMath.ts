/**
 * Tallene og reglene for Slimkongen, den første sjefen i skogen. Ingen
 * grafikk her, så det kan testes. Skaden er en andel av magikerens maks liv,
 * så den er like farlig uansett hvor mye liv du har samlet.
 */
import { tune } from '../balance/tune';

export const KING = tune('bosses', 'KING', {
  /** Radius for den store kongen og de to små (m). */
  radius: 2.3,
  smallRadius: 1.25,
  /** Hvor flat kroppen er (høyde/bredde). */
  squash: 0.8,

  /** Små hopp etter magikeren: tid mellom hoppene (s), vanlig og når han er sint. */
  hopEvery: 1.05,
  hopEveryRage: 0.75,
  /** Hvor lenge et lite hopp varer (s). */
  hopTime: 0.55,
  /** Hvor høyt og langt et lite hopp går (m). */
  hopHeight: 1.3,
  hopDist: 3.2,

  /** Tid mellom angrepene (s): vanlig, og når han er sint. */
  attackEvery: 3.6,
  attackEveryRage: 2.3,

  /** Stort hopp: tid han synker sammen (vanlig og sint), tid i lufta, høyde og tid før han går videre (s, m). */
  crouch: 0.8,
  crouchRage: 0.5,
  airTime: 1.2,
  jumpHeight: 7,
  recover: 0.7,
  /** Hvor langt utenfor kroppen landingen treffer (m). */
  landReach: 1.2,
  /** Skade når han lander på deg (andel av ditt maks liv). */
  landDamage: 0.35,
  /**
   * Sjokkbølgen: farten, hvor langt den går, hvor tykk den er og skaden.
   * Den går fortere enn du løper (8,2 m/s) og langt utover, så du må hoppe.
   */
  ringSpeed: 12,
  ringMax: 45,
  ringWidth: 0.8,
  ringDamage: 0.15,
  /** Hvor høyt over bakken du må være for å hoppe over ringen (m). */
  ringClear: 0.35,
  /** Slimpølene: blir liggende til sjefen er slått. Fart (andel) og skade per sekund i en pøl, og maks antall. */
  puddleSlow: 0.55,
  puddleDps: 0.04,
  puddleMax: 160,
  /** Antall store hopp etter hverandre når han er sint. */
  rageJumps: 3,

  /** Spytt: tid før slimene kommer, og hvor mange. */
  spitWind: 0.7,
  spitMin: 3,
  spitMax: 5,

  /** Sluk: hvor nær du må være, tid før munnen lukkes, og hvor lenge du sitter fast. */
  swallowRange: 1.3,
  swallowWind: 0.55,
  swallowCooldown: 9,
  holdMax: 3,
  holdDps: 0.1,
  /** Antall kast inni ham før han spytter deg ut. */
  struggleNeed: 3,

  /** Å komme borti ham: skade og hvor ofte. */
  touchDamage: 0.1,
  touchEvery: 1,

  /** Under denne andelen av livet blir han sint (fase to). */
  rageAt: 0.5,
  /** Hvor lang tid fargen bruker på å bli rød (s). */
  rageBlend: 1.5,
  /** Hver lille konge får denne andelen av livet til den store. */
  splitShare: 0.25,
} as const);

export type KingAttack = 'jump' | 'spit' | 'swallow';

/**
 * Velger neste angrep. Er du nær nok og slukingen er klar, sluker han deg.
 * Ellers stort hopp (oftest) eller spytt. Små konger sluker ikke.
 */
export function pickAttack(rng: () => number, edgeDist: number, swallowReady: boolean, small: boolean): KingAttack {
  if (!small && swallowReady && edgeDist <= KING.swallowRange) return 'swallow';
  return rng() < 0.6 ? 'jump' : 'spit';
}

/** Treffer landingen? `dist` er fra midten av kongen til magikeren (vannrett). */
export function landingHits(dist: number, radius: number): boolean {
  return dist <= radius + KING.landReach;
}

/**
 * Treffer sjokkbølgen magikeren? Ringen er `ringR` fra midten; du er trygg
 * hvis du er over den (hopper) eller ikke der den er akkurat nå.
 */
export function ringHits(dist: number, fromR: number, toR: number, heightAboveGround: number): boolean {
  if (heightAboveGround > KING.ringClear) return false;
  // Ringen gikk fra fromR til toR denne gangen: traff den deg på veien?
  return dist >= fromR - KING.ringWidth / 2 && dist <= toR + KING.ringWidth / 2;
}

/** Hvor mange slimer han spytter ut. */
export function spitCount(rng: () => number, small: boolean): number {
  if (small) return 2;
  return KING.spitMin + Math.floor(rng() * (KING.spitMax - KING.spitMin + 1));
}

/** Høyden i et hopp som tar `total` sekunder og når `peak` meter (parabel). */
export function arc(t: number, total: number, peak: number): number {
  const k = Math.min(1, Math.max(0, t / total));
  return 4 * peak * k * (1 - k);
}
