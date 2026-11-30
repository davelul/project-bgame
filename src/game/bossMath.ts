/**
 * Når sjefene i skogen kommer, hvor mye de tåler og hvor store de er. Den
 * siste sjefen avslutter runden: slår du den, har du vunnet.
 *
 * Skogen har tre sjefer (bestemt med Petter): Slimkongen etter 7 minutter,
 * Edderkoppen etter 14 og Trollet etter 20. Edderkoppen og Trollet er
 * foreløpig store utgaver av de vanlige monstrene til de er designet.
 */
import type { ItemId } from './meta';
import { tune } from '../balance/tune';

export interface BossSpec {
  /** Sekunder ut i runden. */
  at: number;
  name: string;
  /** Den lille undertittelen i introen når sjefen kommer. */
  epithet: string;
  kind: 'slime' | 'troll' | 'spider';
  /** Liv. */
  hp: number;
  /** Hvor mye større enn et vanlig monster (troll og edderkopp). */
  scale: number;
  /** Hudfarge (troll) eller kropp og øyne (edderkopp). */
  look?: string | [string, string];
  /** Den siste sjefen: slå den, og du har vunnet. */
  final?: boolean;
  /** Det sjefen slipper første gang du slår den, til utstyr-siden. */
  trophy?: ItemId;
}

export const BOSSES: readonly BossSpec[] = tune('bosses', 'BOSSES', [
  { at: 420, name: 'The Slime King', epithet: 'Ate his own subjects. Still hungry.', kind: 'slime', hp: 3600, scale: 1, trophy: 'slimeCrown' },
  { at: 840, name: 'The Spider', epithet: 'Eight legs. Zero friends.', kind: 'spider', hp: 7000, scale: 1.7, look: ['#2e2440', '#ff4f6d'] },
  { at: 1200, name: 'The Troll', epithet: "Hasn't seen the sun in a thousand years. Doesn't like you either.", kind: 'troll', hp: 14000, scale: 1.95, look: '#4f6b3a', final: true },
]);

/** Hvor lenge en runde varer før den siste sjefen kommer (s). */
export const RUN_LENGTH = BOSSES[BOSSES.length - 1]!.at;
