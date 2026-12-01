/**
 * Hvordan hver ting er satt sammen av biter. Den hele tingen tegnes av de
 * samme bitene som flyr når den knuses, så det ser riktig ut når den går i
 * stykker: kasser er planker, tønner er staver, gjerder er stolper og
 * spiler. Steiner sprekker i tilfeldige klumper.
 *
 * Ren geometri-beskrivelse uten Three.js og Rapier, så den kan testes.
 */
import { range, type Rng } from '../../core/random';

export type PieceMaterial =
  | 'wood'
  | 'woodDark'
  | 'woodLight'
  | 'stone'
  | 'stoneDark'
  | 'metal'
  | 'brass'
  | 'roof'
  | 'roofDark'
  | 'moss'
  | 'mossDark'
  | 'glass'
  | 'cloth'
  | 'linen'
  | 'blue'
  | 'green'
  | 'ember'
  | 'potion'
  // Malte props (kasser, tønner og knusbare steiner, se world/props)
  | 'oak'
  | 'oakDark'
  | 'oakLight'
  | 'hoopIron'
  | 'granite'
  | 'slate'
  | 'crackCoal'
  | 'mossProp'
  | 'crystal'
  | 'mushroom'
  | 'stem'
  | 'burnt'
  // Hyttene (se buildings/looks.ts): malt med fargene i hver hjørne-/flate-bit
  | 'log'
  | 'beam'
  | 'tile'
  | 'masonry'
  | 'turf'
  | 'herb'
  | 'petal'
  | 'iron'
  | 'glassWarm'
  | 'potionCyan'
  | 'potionGreen';

/**
 * Hvordan en bit ser ut, når den skal se finere ut enn en ren kasse eller
 * sylinder (en tømmerstokk med bark og endeved, en rad med takstein, en
 * kasse av naturstein). Bare utseendet: kollideren er fortsatt den enkle
 * formen, og biten flyr som én bit når huset knuses.
 */
export interface PieceLook {
  kind: 'log' | 'shingles' | 'masonry' | 'pebble' | 'turf' | 'plank' | 'blob';
  /** Frø for tilfeldighetene i utseendet. */
  seed?: number;
  /** Stokk: hvilke ender som er frie og viser endeveden (1 = −, 2 = +). Kasse: ekstra mål for typen. */
  a?: number;
  b?: number;
}

interface PieceExtras {
  look?: PieceLook;
  /** Farge som ganges med materialet (for bøker, blomster, lappeteppe). */
  tint?: string;
}

/**
 * Felles for alle biter. `decor` = bare pynt (nagler, runer, sopp): tegnes
 * på den hele tingen, men blir ikke til en løs bit og kuttes ikke.
 */
interface PieceBase extends PieceExtras {
  pos: [number, number, number];
  /** Rotasjon (Euler XYZ, radianer). */
  rot: [number, number, number];
  material: PieceMaterial;
  decor?: boolean;
}

export interface BoxPiece extends PieceBase {
  shape: 'box';
  /** Halve størrelser (x, y, z). */
  half: [number, number, number];
  pos: [number, number, number];
  /** Rotasjon (Euler XYZ, radianer). */
  rot: [number, number, number];
  material: PieceMaterial;
}

export interface CylinderPiece extends PieceBase {
  shape: 'cylinder';
  radius: number;
  halfHeight: number;
  pos: [number, number, number];
  rot: [number, number, number];
  material: PieceMaterial;
}

export interface HullPiece extends PieceBase {
  shape: 'hull';
  /** Punkter i bitens eget koordinatsystem (x, y, z, x, y, z, …). */
  points: number[];
  pos: [number, number, number];
  rot: [number, number, number];
  material: PieceMaterial;
}

/** En ring som ligger flatt (rundt y-aksen), som jernbåndene på en tønne. */
export interface RingPiece extends PieceBase {
  shape: 'ring';
  radius: number;
  tube: number;
  pos: [number, number, number];
  rot: [number, number, number];
  material: PieceMaterial;
}

/**
 * En buet tønnestav: står langs y, bredden langs x og tykkelsen langs z
 * (utover). Buker `bulge` m utover på midten, og smalner til `taper` av
 * bredden i endene, så stavene til sammen blir en ekte tønne.
 */
export interface StavePiece extends PieceBase {
  shape: 'stave';
  halfW: number;
  halfHeight: number;
  thick: number;
  bulge: number;
  taper: number;
}

/** Et flatt jernbånd rundt y-aksen (høyde `halfHeight`*2, tykkelse `thick`). */
export interface BandPiece extends PieceBase {
  shape: 'band';
  radius: number;
  halfHeight: number;
  thick: number;
}

export type PieceSpec = BoxPiece | CylinderPiece | HullPiece | RingPiece | StavePiece | BandPiece;

/** Kasse av planker: to planker per side, topp og bunn, og fire hjørnestolper. */
export function cratePieces(size: number): PieceSpec[] {
  const h = size / 2;
  const t = Math.max(0.035, size * 0.06); // planketykkelse
  const pw = size / 4 - 0.006; // halv plankebredde (to planker per side)
  const out: PieceSpec[] = [];
  // Sider (rundt y-aksen)
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    const nx = Math.sin(a);
    const nz = Math.cos(a);
    for (const off of [-size / 4, size / 4]) {
      // Langs siden er tangenten (cos a, -sin a)
      const x = nx * (h - t) + Math.cos(a) * off;
      const z = nz * (h - t) + -Math.sin(a) * off;
      out.push({ shape: 'box', half: [pw, h - t, t], pos: [x, 0, z], rot: [0, a, 0], material: 'wood' });
    }
  }
  // Topp og bunn
  for (const y of [h - t, -h + t]) {
    for (const off of [-size / 4, size / 4]) {
      out.push({ shape: 'box', half: [h, t, pw], pos: [0, y, off], rot: [0, 0, 0], material: y > 0 ? 'wood' : 'woodDark' });
    }
  }
  // Hjørnestolper
  const c = t * 1.3;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      out.push({ shape: 'box', half: [c, h, c], pos: [sx * (h - c), 0, sz * (h - c)], rot: [0, 0, 0], material: 'woodLight' });
    }
  }
  return out;
}

export const BARREL = { radius: 0.38, halfHeight: 0.475, staves: 12 } as const;

/** Tønne av staver rundt, lokk og bunn, og to jernbånd. */
export function barrelPieces(): PieceSpec[] {
  const out: PieceSpec[] = [];
  const n = BARREL.staves;
  const r = BARREL.radius - 0.03;
  const halfW = (Math.PI * r) / n + 0.004;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push({
      shape: 'box',
      half: [halfW, BARREL.halfHeight, 0.03],
      pos: [Math.sin(a) * r, 0, Math.cos(a) * r],
      rot: [0, a, 0],
      material: i % 3 === 0 ? 'woodDark' : 'wood',
    });
  }
  for (const y of [BARREL.halfHeight - 0.05, -BARREL.halfHeight + 0.05]) {
    out.push({ shape: 'cylinder', radius: r - 0.02, halfHeight: 0.025, pos: [0, y, 0], rot: [0, 0, 0], material: 'woodDark' });
  }
  for (const y of [-0.3, 0.3]) {
    out.push({ shape: 'ring', radius: BARREL.radius + 0.005, tube: 0.022, pos: [0, y, 0], rot: [0, 0, 0], material: 'metal' });
  }
  return out;
}

export const FENCE = { height: 1.05, postHalf: 0.065, railHalfH: 0.05, railHalfT: 0.03 } as const;

/**
 * Ett gjerdefelt langs x-aksen, fra -len/2 til len/2, med stolpe i
 * starten (og i slutten hvis `endPost`). To spiler, hver delt i to.
 */
export function fencePieces(len: number, endPost: boolean): PieceSpec[] {
  const out: PieceSpec[] = [];
  const postY = FENCE.height / 2;
  const posts = endPost ? [-len / 2, len / 2] : [-len / 2];
  for (const x of posts) {
    out.push({ shape: 'box', half: [FENCE.postHalf, postY, FENCE.postHalf], pos: [x, postY, 0], rot: [0, 0, 0], material: 'woodDark' });
  }
  for (const y of [0.42, 0.82]) {
    // Litt forskjøvet bruddpunkt så det ser naturlig ut
    const mid = y > 0.6 ? 0.07 : -0.05;
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? -len / 2 : mid;
      const x1 = side < 0 ? mid : len / 2;
      out.push({
        shape: 'box',
        half: [(x1 - x0) / 2, FENCE.railHalfH, FENCE.railHalfT],
        pos: [(x0 + x1) / 2, y, FENCE.postHalf + FENCE.railHalfT],
        rot: [0, 0, 0],
        material: 'wood',
      });
    }
  }
  return out;
}

/**
 * Steinklumper: deler steinen i `count` biter rundt sentrum. Hver bit er
 * et lite, ujevnt konvekst skall.
 */
export function rockPieces(radius: number, count: number, rng: Rng): PieceSpec[] {
  const out: PieceSpec[] = [];
  for (let i = 0; i < count; i++) {
    // Retning til klumpen (jevnt fordelt på en kule)
    const u = (i + 0.5) / count;
    const phi = Math.acos(1 - 2 * u);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const d = radius * 0.45;
    const cx = Math.sin(phi) * Math.cos(theta) * d;
    const cy = Math.cos(phi) * d * 0.7;
    const cz = Math.sin(phi) * Math.sin(theta) * d;
    const r = radius * range(rng, 0.42, 0.55);
    const points: number[] = [];
    for (let k = 0; k < 9; k++) {
      const a = rng() * Math.PI * 2;
      const b = Math.acos(rng() * 2 - 1);
      const rr = r * range(rng, 0.65, 1);
      points.push(Math.sin(b) * Math.cos(a) * rr, Math.cos(b) * rr * 0.8, Math.sin(b) * Math.sin(a) * rr);
    }
    out.push({ shape: 'hull', points, pos: [cx, cy, cz], rot: [0, 0, 0], material: 'stone' });
  }
  return out;
}

/** Hvor stor plass en bit tar (radius), for å sjekke at bitene holder seg innenfor tingen. */
export function pieceReach(p: PieceSpec): number {
  const [x, y, z] = p.pos;
  const centre = Math.hypot(x, y, z);
  if (p.shape === 'box') return centre + Math.hypot(...p.half);
  if (p.shape === 'cylinder') return centre + Math.hypot(p.radius, p.halfHeight);
  if (p.shape === 'ring') return centre + p.radius + p.tube;
  if (p.shape === 'band') return centre + Math.hypot(p.radius + p.thick, p.halfHeight);
  if (p.shape === 'stave') return centre + Math.hypot(p.halfW, p.halfHeight, p.thick + p.bulge);
  let m = 0;
  for (let i = 0; i < p.points.length; i += 3) m = Math.max(m, Math.hypot(p.points[i], p.points[i + 1], p.points[i + 2]));
  return centre + m;
}
