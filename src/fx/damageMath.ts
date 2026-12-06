/**
 * Skadetallene: hvilken farge hvert element har, hvor store tallene blir og
 * hvordan de flyr. Rene regnestykker, så de kan testes uten nettleser.
 *
 * Fargene følger elementet (bestemt med Petter): rød for ild, blå for is,
 * gul for lyn, lilla for det svarte hullet og hvit for ren kraft (kraftstøt,
 * kutt, skjold).
 */
export type DamageElement = 'physical' | 'fire' | 'ice' | 'lightning' | 'void' | 'crit' | 'slime' | 'solar' | 'arcane' | 'demon';

export const ELEMENT_COLORS: Record<DamageElement, string> = {
  physical: '#ffffff',
  fire: '#ff4b2b',
  ice: '#4fb4ff',
  lightning: '#ffe02e',
  void: '#b36bff',
  crit: '#ffdf3b',
  slime: '#78f06a',
  solar: '#ffd84d',
  arcane: '#9cc9ff',
  demon: '#ff3550',
};

export const DAMAGE_NUMBERS = {
  /** Hvor lenge et tall lever (s). */
  life: 0.95,
  /** Bevegelsen på skjermen, i tallhøyder per sekund: opp, til siden, og hvor fort den bremser opp. */
  up: 4.4,
  side: 1.4,
  gravity: 2.6,
  /** Høyde på et siffer i skjermen, som andel av skjermhøyden. */
  height: 0.046,
  /** Flest tall på skjermen samtidig (de eldste byttes ut). */
  max: 320,
  /** Små, jevne skader (brann) samles og vises omtrent så ofte (s). */
  dotEvery: 0.45,
  /** Skader under dette vises ikke. */
  min: 0.5,
} as const;

/** Teksten i tallet: hele tall, uten desimaler. */
export function damageText(amount: number): string {
  return String(Math.max(1, Math.round(amount)));
}

/** Store treff gir større tall (1 for et vanlig treff, opp til 1,8). */
export function damageScale(amount: number): number {
  return Math.min(1.8, Math.max(0.85, 0.7 + Math.log10(Math.max(1, amount)) * 0.32));
}

/** Liten sprett når tallet dukker opp, så rolig størrelse, og så krymper det litt. */
export function popScale(t: number): number {
  if (t < 0.08) return 0.3 + (t / 0.08) * 1.1;
  if (t < 0.22) return 1.4 - ((t - 0.08) / 0.14) * 0.4;
  return 1 - Math.max(0, t - 0.6) * 0.5;
}

/** Hvor synlig tallet er (blekner på slutten). */
export function fade(t: number, life: number = DAMAGE_NUMBERS.life): number {
  const left = life - t;
  return left >= 0.3 ? 1 : Math.max(0, left / 0.3);
}
