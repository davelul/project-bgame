/**
 * Når sjefene kommer, hvor mye de tåler og hvor store de er. Den siste
 * sjefen avslutter runden: slår du den, har du vunnet.
 */
export interface BossSpec {
  /** Sekunder ut i runden. */
  at: number;
  name: string;
  kind: 'troll' | 'spider';
  hp: number;
  /** Hvor mye større enn et vanlig monster. */
  scale: number;
  /** Hudfarge (troll) eller kropp og øyne (edderkopp). */
  look?: string | [string, string];
  /** Den siste sjefen: slå den, og du har vunnet. */
  final?: boolean;
}

export const BOSSES: readonly BossSpec[] = [
  { at: 300, name: 'Kjempetrollet', kind: 'troll', hp: 2600, scale: 1.45, look: '#7f9a5a' },
  { at: 600, name: 'Edderkoppdronningen', kind: 'spider', hp: 4200, scale: 1.7, look: ['#2e2440', '#ff4f6d'] },
  { at: 900, name: 'Steintrollet', kind: 'troll', hp: 7500, scale: 1.6, look: '#7d8f8c' },
  { at: 1200, name: 'Skogens herre', kind: 'troll', hp: 14000, scale: 1.95, look: '#4f6b3a', final: true },
];

/** Hvor lenge en runde varer før den siste sjefen kommer (s). */
export const RUN_LENGTH = BOSSES[BOSSES.length - 1]!.at;
