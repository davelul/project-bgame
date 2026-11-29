/**
 * Den håndlagde planen for kartet: hvor lysningen, dammen og skogen ligger.
 * Alle andre verdens-filer leser herfra, så det er ett sted å justere kartet.
 */
export const WORLD = {
  seed: 1337,
  /** Kartets bredde og dybde i meter. */
  size: 160,
  /** Antall ruter i terrenget langs hver side. */
  segments: 160,
  clearing: { x: 0, z: 0, radius: 17 },
  pond: { x: 9, z: -7, radius: 5.5, depth: 1.6, waterLevel: -0.3 },
  /** Sone der de store trærne rundt lysningen står. */
  innerForest: { min: 19, max: 32 },
  /** Bakgrunnsskog. */
  outerForest: { min: 32, max: 72 },
} as const;

/** Hvilken type bygning. */
export type BuildingType = 'cottage' | 'hut';

export interface BuildingSite {
  type: BuildingType;
  x: number;
  z: number;
  /** Bredde langs bygningens x-akse og dybde langs z (m, yttermål på veggene). */
  width: number;
  depth: number;
}

/**
 * Husene i lysningen. Døra vender alltid inn mot midten av lysningen.
 * Hytta står ved skogkanten bak lageret, huset på andre siden av dammen.
 */
export const BUILDINGS: BuildingSite[] = [
  { type: 'cottage', x: -3, z: -12.5, width: 6, depth: 4.6 },
  { type: 'hut', x: -13.6, z: 6, width: 4.2, depth: 3.6 },
];

/** Vinkelen (rundt y) som får bygningens front (+z) til å vende mot midten av lysningen. */
export function buildingYaw(b: Pick<BuildingSite, 'x' | 'z'>): number {
  return Math.atan2(-b.x, -b.z);
}

/** Står punktet på (eller nær) et hus? `margin` utvider fotavtrykket (m). */
export function isInBuilding(x: number, z: number, margin = 0): boolean {
  for (const b of BUILDINGS) {
    const yaw = buildingYaw(b);
    const dx = x - b.x;
    const dz = z - b.z;
    // Inn i husets eget koordinatsystem
    const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    if (Math.abs(lx) < b.width / 2 + margin && Math.abs(lz) < b.depth / 2 + margin) return true;
  }
  return false;
}
