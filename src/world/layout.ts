/**
 * Den håndlagde planen for kartet: hvor lysningen, dammen og skogen ligger.
 * Alle andre verdens-filer leser herfra, så det er ett sted å justere kartet.
 */
export const WORLD = {
  seed: 1337,
  /** Kartets bredde og dybde i meter. */
  size: 320,
  /** Antall ruter i terrenget langs hver side (én meter per rute). */
  segments: 320,
  clearing: { x: 0, z: 0, radius: 17 },
  pond: { x: 9, z: -7, radius: 5.5, depth: 1.6, waterLevel: -0.3 },
  /** Sone der de store trærne rundt lysningen står. */
  innerForest: { min: 19, max: 32 },
  /** Skogen rundt. */
  outerForest: { min: 32, max: 72 },
  /** Den store skogen ut mot åsene. */
  deepForest: { min: 72, max: 138 },
  /** Bratte åser rundt hele kartet begynner her (m fra midten)… */
  rimStart: 112,
  /** …og så langt kan du gå. */
  playRadius: 146,
  /** Den andre lysningen, med den gamle ruinen. */
  ruinGlade: { x: -80, z: 66, radius: 13 },
} as const;

/** Et punkt på kartet (x, z). */
export type MapPoint = readonly [number, number];

/**
 * Bekken: renner fra en kilde oppe i åsene i nordøst, ned gjennom skogen
 * og ut i dammen i lysningen. Punktene går fra kilden til dammen.
 */
export const BROOK = {
  points: [
    [84, -114],
    [74, -96],
    [66, -80],
    [52, -66],
    [44, -50],
    [30, -38],
    [22, -24],
    [12, -10],
  ] as MapPoint[],
  /** Bredden på vannet og hvor dypt bekkefaret er (m). */
  width: 1.8,
  depth: 0.75,
  /** Vannet står så høyt over bunnen (m). */
  water: 0.32,
  /**
   * Fossen oppe i åsene: bekken renner utfor en kant `lip` meter fra kilden og
   * faller ned i en kulp. Kulpen er en rund skål midt i en kløft av stein.
   */
  fall: { lip: 12.8, poolAt: 19, poolEnd: 25, poolRadius: 4.6, poolDepth: 0.7, wall: 1.3 },
} as const;

/** Stien fra lysningen (ved hytta) til ruinlysningen. */
export const PATH = {
  points: [
    [-10, 12],
    [-22, 22],
    [-34, 28],
    [-48, 40],
    [-58, 52],
    [-70, 60],
  ] as MapPoint[],
  width: 1.6,
} as const;

/**
 * Nærmeste avstand fra (x, z) til en strek gjennom punktene, og hvor langt
 * langs streken (0 = første punkt, 1 = siste) det nærmeste stedet er.
 */
/** Lengden av hver bit av linja og hele lengden, regnet ut én gang per linje. */
const lineLengths = new WeakMap<readonly MapPoint[], { seg: Float64Array; total: number }>();
function lengthsOf(pts: readonly MapPoint[]): { seg: Float64Array; total: number } {
  let l = lineLengths.get(pts);
  if (!l) {
    const seg = new Float64Array(pts.length);
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += seg[i] = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    lineLengths.set(pts, (l = { seg, total }));
  }
  return l;
}

export function nearestOnLine(x: number, z: number, pts: readonly MapPoint[]): { d: number; t: number; x: number; z: number } {
  // Kalles for hvert punkt i terrenget når spillet starter, så den må være rask
  const { seg, total } = lengthsOf(pts);
  let best = Infinity;
  let bestT = 0;
  let bx = pts[0]![0];
  let bz = pts[0]![1];
  let run = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const c = pts[i]!;
    const ax = a[0];
    const az = a[1];
    const sx = c[0] - ax;
    const sz = c[1] - az;
    const len2 = sx * sx + sz * sz;
    const k = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / len2)) : 0;
    const px = ax + sx * k;
    const pz = az + sz * k;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < best) {
      best = d2;
      bestT = (run + k * seg[i]!) / total;
      bx = px;
      bz = pz;
    }
    run += seg[i]!;
  }
  return { d: Math.sqrt(best), t: bestT, x: bx, z: bz };
}

/**
 * Stedene i skogen (se Places.ts og Trees.ts). `clear` = så stor plass rundt
 * dem holdes fri for trær, steiner og kratt (m).
 */
export const PLACES = {
  /** Haugen huset står på, med steintrapp opp fra lysningen. */
  knoll: { x: -3, z: -12.5, top: 5, foot: 8.6, height: 1.5 },
  /** Brønnen i lysningen. */
  well: { x: 6.4, z: 6.2, clear: 2 },
  /** Brua over bekken: så langt fra kilden (m). */
  bridge: { along: 118, length: 7.2, width: 2.3 },
  /** Den gamle uglestatuen ved stien til ruinen. */
  statue: { x: -41.5, z: 27.5, clear: 4 },
  /** Det hule kjempetreet. */
  hollowTree: { x: 47, z: 41, clear: 13, door: Math.PI * 1.22 },
} as const;

/** Er punktet i bekken, på stien eller i en lysning, så det ikke skal stå trær eller steiner der? */
export function isOpenGround(x: number, z: number, margin = 0): boolean {
  if (nearestOnLine(x, z, BROOK.points).d < BROOK.width + margin) return true;
  if (nearestOnLine(x, z, PATH.points).d < PATH.width + margin) return true;
  for (const p of [PLACES.well, PLACES.statue, PLACES.hollowTree]) if (Math.hypot(x - p.x, z - p.z) < p.clear + margin) return true;
  const g = WORLD.ruinGlade;
  return Math.hypot(x - g.x, z - g.z) < g.radius + margin;
}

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

/** Steintrappa opp til huset: fra foten av haugen (`from`) og opp til døra (`to`), og hvor bred den er. */
export function stairLine(): { x: number; z: number; dx: number; dz: number; from: number; to: number; width: number } {
  const b = BUILDINGS[0]!;
  const len = Math.hypot(b.x, b.z);
  return { x: b.x, z: b.z, dx: -b.x / len, dz: -b.z / len, from: PLACES.knoll.foot - 0.1, to: b.depth / 2 + 0.75, width: 1.7 };
}

/** Er punktet på trappa opp til huset? */
export function onStairs(x: number, z: number, margin = 0): boolean {
  const s = stairLine();
  const along = (x - s.x) * s.dx + (z - s.z) * s.dz;
  const side = (x - s.x) * -s.dz + (z - s.z) * s.dx;
  return along > s.to - 0.4 - margin && along < s.from + 0.4 + margin && Math.abs(side) < s.width / 2 + margin;
}
