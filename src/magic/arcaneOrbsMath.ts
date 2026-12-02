/**
 * Arcane Orbs: reglene for kulene som går i bane rundt magikeren. Rene
 * regnestykker, så de kan testes uten nettleser. Tegningen står i
 * ArcaneOrbs.ts.
 *
 * Bestemt med Petter: den første passive formelen. To kuler fra start, og
 * kortene gir flere kuler (høyst 6), mer skade og større bane.
 */
import { tune } from '../balance/tune';

export const ARCANE_ORBS = tune('spells', 'ARCANE_ORBS', {
  /** Antall kuler før kort. */
  count: 2,
  /** Flest kuler, uansett kort. */
  maxCount: 6,
  /** Skade hver gang en kule treffer et monster. */
  damage: 25,
  /** Radius på banen rundt magikeren (m), før kort. */
  orbit: 2.5,
  /** Så lang tid bruker en kule på én runde rundt magikeren (s). */
  period: 2.2,
  /** Hvor mye banen puster inn og ut (andel av radiusen), så kulene dekker et belte og ikke bare en strek. */
  weave: 0.16,
  /** Så langt fra midten av kula treffer den (m), i tillegg til monsterets størrelse. */
  size: 0.55,
  /** Et monster som er truffet kan ikke treffes igjen av kulene før det har gått så lang tid (s). */
  hitGap: 0.35,
  /** Dytt i kulas fartsretning når den treffer (m/s). */
  knock: 2.2,
  /** Hvor høyt over bakken kulene svever (m). */
  height: 1.0,
});

/** Hvor mange kuler som går i bane, med `extra` fra kortene. */
export function orbCount(extra: number): number {
  return Math.max(1, Math.min(ARCANE_ORBS.maxCount, Math.round(ARCANE_ORBS.count + extra)));
}

/** Vinkelen (radianer) til kule `i` av `n` når banen har snurret `turn` radianer: jevnt fordelt rundt. */
export function orbAngle(i: number, n: number, turn: number): number {
  return turn + (i / Math.max(1, n)) * Math.PI * 2;
}

/** Hvor fort banen snurrer (radianer per sekund). */
export function orbSpin(period: number = ARCANE_ORBS.period): number {
  return period > 0 ? (Math.PI * 2) / period : 0;
}

/**
 * Korteste vei (radianer, mellom -π og π) fra vinkel `from` til `to`. Brukes
 * når kulene skal fordele seg på nytt etter at det har kommet en til.
 */
export function angleStep(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
