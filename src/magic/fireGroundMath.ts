/**
 * Den brennende bakken etter en Fireball: reglene for hvor det brenner, hvor
 * lenge, og hvor mye det skader. Rene regnestykker, så de kan testes uten
 * nettleser. Tegningen står i FireGround.ts.
 *
 * Bestemt med Petter: flammene blir liggende der kula traff, alt som går i
 * dem tar brannskade over tid, og monstrene brenner litt videre etter at de
 * har gått ut. Brannen sprer seg ikke, og den skader ikke magikeren.
 */
import { tune } from '../balance/tune';

export const FIRE_GROUND = tune('spells', 'FIRE_GROUND', {
  /** Radius på den brennende flekken (m), før kort og talenter. */
  radius: 6,
  /** Hvor lenge bakken brenner (s). */
  duration: 5,
  /** Skade per sekund på alt som står i flammene (følger skaden til Fireball). */
  dps: 40,
  /** Så lenge brenner et monster videre etter at det har gått ut av flammene (s). */
  linger: 3,
  /** Flest flekker som brenner samtidig (den eldste slukner når det kommer en ny). */
  max: 8,
  /** Så høyt over bakken kan kula smelle og likevel tenne bakken under seg (m). */
  maxHeight: 5,
  /** Så lenge er bakken svidd etter at flammene har dødd ut, før gresset har vokst opp igjen (s). Bare utseende. */
  regrow: 14,
});

/**
 * En flekk som brenner. `age >= life` betyr at den er slukket (plassen er
 * ledig); alderen teller videre en stund, så vi vet hvor lenge bakken har
 * vært svidd.
 */
export interface FirePatch {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Skade per sekund. */
  dps: number;
  /** Hvor lenge den brenner til sammen (s), og hvor lenge den har brent. */
  life: number;
  age: number;
}

export function patchAlive(p: FirePatch): boolean {
  return p.age < p.life;
}

/**
 * Plassen en ny flekk skal bruke: en slukket (helst den som har vært slukket
 * lengst, der gresset har vokst mest opp igjen), ellers den som har minst tid igjen.
 */
export function pickSlot(patches: readonly FirePatch[]): number {
  let best = 0;
  let least = Infinity;
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i]!;
    // Negativ = slukket for så lenge siden
    const left = p.life - p.age;
    if (left < least) {
      least = left;
      best = i;
    }
  }
  return best;
}

/**
 * Skade per sekund ved (`x`, `z`): 0 utenfor alle flekker. Flekker som ligger
 * oppå hverandre legges ikke sammen; den sterkeste gjelder.
 */
export function burnAt(patches: readonly FirePatch[], x: number, z: number): number {
  let dps = 0;
  for (let i = 0; i < patches.length; i++) {
    const p = patches[i]!;
    if (p.age >= p.life || p.dps <= dps) continue;
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz <= p.radius * p.radius) dps = p.dps;
  }
  return dps;
}

/**
 * Hvor kraftig flekken brenner akkurat nå (0–1): blusser opp på et øyeblikk,
 * brenner jevnt, og dør ut det siste sekundet.
 */
export function patchGlow(p: FirePatch): number {
  if (p.age >= p.life) return 0;
  const up = Math.min(1, p.age / 0.3);
  const down = Math.min(1, (p.life - p.age) / 1.1);
  return up * down;
}

/**
 * Hvor svidd bakken er (0–1): svis med en gang det tar fyr, holder seg svart
 * en stund etter at flammene er borte, og så vokser gresset opp igjen.
 */
export function patchChar(p: FirePatch, regrow: number = FIRE_GROUND.regrow): number {
  if (p.age < p.life) return Math.min(1, p.age / 0.35);
  if (regrow <= 0) return 0;
  const t = (p.age - p.life) / regrow;
  if (!(t < 1)) return 0;
  const k = Math.max(0, (t - 0.4) / 0.6);
  return 1 - k * k * (3 - 2 * k);
}
