/**
 * Kartene i eventyret, i rekkefølgen du går dem: «veien» på kartskjermen
 * (src/ui/MapScreen.ts). Eventyret skal ha ti kart. Foreløpig finnes bare
 * Skogen. Når den siste sjefen på et kart er slått, åpnes veien til det neste.
 *
 * Bare data og regler her, så det kan testes.
 */
import { BOSSES, RUN_LENGTH } from './bossMath';

export type MapId = 'forest';

export interface MapDef {
  id: MapId;
  name: string;
  /** Kort linje under navnet. */
  tagline: string;
  /** Et par setninger om kartet. */
  text: string;
  /** Sjefene på kartet, i rekkefølge. Den siste åpner veien videre. */
  bosses: readonly string[];
}

/** Hvor mange kart hele eventyret skal ha (rutene på veien). */
export const MAP_COUNT = 10;

/** Kartene som er laget, i rekkefølge langs veien. */
export const MAPS: readonly MapDef[] = [
  {
    id: 'forest',
    name: 'The Forest',
    tagline: 'Where every apprentice begins',
    text: `Slimes, spiders and trolls stir beneath the old pines. Hold out for ${Math.round(RUN_LENGTH / 60)} minutes and bring down all three bosses to open the road onward.`,
    bosses: BOSSES.map((b) => b.name),
  },
];

export function mapById(id: string): MapDef | undefined {
  return MAPS.find((m) => m.id === id);
}

/**
 * En rute på veien:
 * - `open`: kartet er låst opp og kan spilles
 * - `soon`: veien dit er åpnet, men kartet er ikke laget ennå
 * - `next`: neste kart, låst til forrige kart er slått (spørsmålstegn)
 * - `far`: lenger framme på veien (svakt spørsmålstegn)
 */
export type SlotState = 'open' | 'soon' | 'next' | 'far';

export interface MapSlot {
  index: number;
  state: SlotState;
  /** Kartet i ruta, eller null når det er ukjent. */
  map: MapDef | null;
  /** Den siste sjefen her er slått. */
  cleared: boolean;
}

/** Hvor mange ruter som er låst opp: den første, pluss én for hvert kart slått på rad. */
export function unlockedCount(cleared: readonly MapId[]): number {
  let n = 1;
  for (const m of MAPS) {
    if (!cleared.includes(m.id)) break;
    n++;
  }
  return Math.min(n, MAP_COUNT);
}

/** Alle rutene på veien, ut fra hvilke kart som er slått. */
export function mapSlots(cleared: readonly MapId[]): MapSlot[] {
  const unlocked = unlockedCount(cleared);
  const out: MapSlot[] = [];
  for (let i = 0; i < MAP_COUNT; i++) {
    const map = MAPS[i] ?? null;
    let state: SlotState;
    if (i < unlocked) state = map ? 'open' : 'soon';
    // «Neste» er bare ruta rett etter et kart som faktisk kan spilles
    else if (i === unlocked && MAPS[i - 1]) state = 'next';
    else state = 'far';
    out.push({ index: i, state, map: state === 'open' ? map : null, cleared: !!map && cleared.includes(map.id) });
  }
  return out;
}

/** Kan dette kartet spilles nå? */
export function mapOpen(cleared: readonly MapId[], id: MapId): boolean {
  return mapSlots(cleared).some((s) => s.state === 'open' && s.map?.id === id);
}

/** Det lagrede kartvalget, eller det siste åpne kartet hvis valget ikke gjelder lenger. */
export function pickMap(cleared: readonly MapId[], wanted: unknown): MapId {
  const open = mapSlots(cleared).filter((s) => s.state === 'open');
  const hit = open.find((s) => s.map!.id === wanted);
  return (hit ?? open[open.length - 1]!).map!.id;
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
/** Romertall for rutene på veien (0 = I). */
export function roman(index: number): string {
  return ROMAN[index] ?? String(index + 1);
}
