/**
 * Kassene, tønnene og de knusbare steinene, bygget etter concept-art/props.
 *
 * Hver modell er en liste biter (PieceSpec). Den hele tingen tegnes av de
 * samme bitene som flyr når den knuses, så det ser riktig ut når den går i
 * stykker. Biter merket `decor` (nagler, runer, sopp, mørk steinkjerne) er
 * bare pynt på den hele tingen. Hver modell har også en «skadet» utgave
 * (under halvt liv): planker som har sprukket ut, staver som har sprengt seg
 * løs, og dypere sprekker i steinen.
 */
import * as THREE from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { createRng, range, type Rng } from '../../core/random';
import type { HullPiece, PieceMaterial, PieceSpec } from '../destruction/pieces';
import { seedOf, setSeed } from './paintedPieces';

export type PropShape =
  | { kind: 'box'; half: number }
  | { kind: 'hull'; points: Float32Array };

export interface PropModel {
  key: string;
  pieces: PieceSpec[];
  /** Samme biter, men skadet (vises når livet er under halvparten). */
  damaged: PieceSpec[];
  /** Kollideren til den hele tingen. */
  shape: PropShape;
  /** Hvor langt ned tingen når fra midten (m, positivt tall). */
  bottom: number;
  /** Omtrent hvor stor tingen er (radius, m). */
  size: number;
  /** Tetthet for kollideren (den hele tingen er lett, så den kan dyttes). */
  density: number;
  /** Krystallstein: cyan gnister når den knuses. */
  glitter?: boolean;
}

type V3 = [number, number, number];
const box = (half: V3, pos: V3, material: PieceMaterial, rot: V3 = [0, 0, 0], decor = false): PieceSpec => ({ shape: 'box', half, pos, rot, material, decor: decor || undefined });

/** Gir hver bit et fast fargefrø (så de beholder fargen når de flyttes). */
function seeded(list: PieceSpec[], seed: number): PieceSpec[] {
  list.forEach((p, i) => setSeed(p, seed * 131 + i));
  return list;
}

/** Euler (XYZ) for en rotasjon gitt som kvaternion. */
function euler(q: THREE.Quaternion): V3 {
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  return [e.x, e.y, e.z];
}

/** En kopi av biten, flyttet `d` og vridd `angle` om aksen `axis` (i bitens eget rom). */
function moved(p: PieceSpec, d: V3, axis?: THREE.Vector3, angle = 0): PieceSpec {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rot));
  if (axis && angle) q.multiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
  const c = { ...p, pos: [p.pos[0] + d[0], p.pos[1] + d[1], p.pos[2] + d[2]] as V3, rot: euler(q) } as PieceSpec;
  setSeed(c, seedOf(p));
  return c;
}

const randomAxis = (rng: Rng) => new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();

// ---------------------------------------------------------------------------
// Kasser
// ---------------------------------------------------------------------------

/**
 * Trekasse: tykk ramme langs alle kantene, tre forsenkede planker per side,
 * en skrå Z-bjelke over hver sideflate, smijernsbeslag på alle åtte hjørner
 * med nagler, en innbrent stjernerune og litt mose langs bunnkanten.
 */
export function crateModel(s: number, seed: number): PropModel {
  const rng = createRng(seed);
  const h = s / 2;
  const f = s * 0.09; // rammebjelke
  const rec = 0.025; // så mye plankene ligger inn for rammen
  const t = Math.max(0.022, s * 0.032); // planketykkelse
  const L = s - 2 * f; // innsiden av rammen
  const out: PieceSpec[] = [];
  const frame: PieceMaterial = 'oak';

  // Ramme: fire stolper og åtte liggende bjelker
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(box([f / 2, h, f / 2], [sx * (h - f / 2), 0, sz * (h - f / 2)], frame));
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) out.push(box([h - f, f / 2, f / 2], [0, sy * (h - f / 2), sz * (h - f / 2)], frame));
    for (const sx of [-1, 1]) out.push(box([f / 2, f / 2, h - f], [sx * (h - f / 2), sy * (h - f / 2), 0], frame));
  }

  // Planker på alle seks sider. Flate a (0 = x, 1 = y, 2 = z) med fortegn sa;
  // plankene går langs aksen `along`, og ligger side om side langs `across`.
  const planks: PieceMaterial[] = ['oak', 'oakLight', 'oakDark'];
  const faces: { a: number; sa: number; along: number; across: number }[] = [
    { a: 0, sa: 1, along: 1, across: 2 },
    { a: 0, sa: -1, along: 1, across: 2 },
    { a: 2, sa: 1, along: 0, across: 1 },
    { a: 2, sa: -1, along: 0, across: 1 },
    { a: 1, sa: 1, along: 0, across: 2 },
    { a: 1, sa: -1, along: 0, across: 2 },
  ];
  const n = 3;
  const pw = L / (2 * n) - 0.003;
  for (const fc of faces) {
    for (let i = 0; i < n; i++) {
      const half: V3 = [0, 0, 0];
      const pos: V3 = [0, 0, 0];
      half[fc.a] = t / 2;
      half[fc.along] = L / 2 + f * 0.35;
      half[fc.across] = pw;
      pos[fc.a] = fc.sa * (h - rec - t / 2);
      pos[fc.across] = (i - (n - 1) / 2) * (L / n);
      // Bunnen synes aldri: den er pynt, så kassa ikke blir til altfor mange biter
      const bottom = fc.a === 1 && fc.sa < 0;
      out.push(box(half, pos, bottom ? 'oakDark' : planks[Math.floor(rng() * 3)]!, [0, 0, 0], bottom));
    }
  }

  // Skrå Z-bjelke over de fire sidene (vekslende retning)
  const braceT = t * 0.9;
  const sides = faces.slice(0, 4);
  sides.forEach((fc, k) => {
    const half: V3 = [0, 0, 0];
    const pos: V3 = [0, 0, 0];
    half[fc.a] = braceT / 2;
    half[fc.along] = L * 0.68;
    half[fc.across] = f * 0.42;
    pos[fc.a] = fc.sa * (h - 0.008 - braceT / 2);
    const rot: V3 = [0, 0, 0];
    // Vri bjelken 45° i sideflaten (om flatens normal)
    rot[fc.a] = (k % 2 === 0 ? 1 : -1) * (Math.PI / 4);
    out.push(box(half, pos, 'oakLight', rot));
  });

  // Smijernsbeslag på hjørnene: tre plater per hjørne (platene oppå er løse
  // biter når kassa knuses, resten er pynt), med en nagle på hver
  const c = s * 0.17;
  const pt = 0.006;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const sgn = [sx, sy, sz];
        for (let a = 0; a < 3; a++) {
          const half: V3 = [c / 2, c / 2, c / 2];
          const pos: V3 = [0, 0, 0];
          half[a] = pt;
          for (let k = 0; k < 3; k++) pos[k] = sgn[k]! * (k === a ? h + pt * 0.6 : h - c / 2 + pt);
          out.push(box(half, pos, 'hoopIron', [0, 0, 0], a !== 1 || sy < 0));
          // Nagle midt på platen
          const rp: V3 = [...pos];
          rp[a] += sgn[a]! * pt * 1.4;
          for (let k = 0; k < 3; k++) if (k !== a) rp[k] -= sgn[k]! * c * 0.12;
          const rh: V3 = [0.011, 0.011, 0.011];
          rh[a] = 0.005;
          out.push(box(rh, rp, 'hoopIron', [0, 0, 0], true));
        }
      }
    }
  }

  // Innbrent stjernerune (tre streker i kryss) i et hjørne av én sideflate
  {
    const fc = sides[Math.floor(rng() * 4)]!;
    const k = sides.indexOf(fc);
    const sign = k % 2 === 0 ? 1 : -1;
    const centre: V3 = [0, 0, 0];
    centre[fc.a] = fc.sa * (h - rec + 0.0012);
    // Bjelken går gjennom (+,+) og (-,-) eller (+,-) og (-,+): runa ligger i et ledig hjørne
    centre[fc.along] = L * 0.27;
    centre[fc.across] = -sign * L * 0.27;
    const len = s * 0.075;
    for (let i = 0; i < 3; i++) {
      const half: V3 = [0, 0, 0];
      half[fc.a] = 0.0015;
      half[fc.along] = len;
      half[fc.across] = 0.0065;
      const rot: V3 = [0, 0, 0];
      rot[fc.a] = (i * Math.PI) / 3 + 0.2;
      out.push(box(half, [...centre], 'burnt', rot, true));
    }
  }

  // Mose langs bunnkanten (på rammebjelken) og en flekk på lokket
  for (let i = 0; i < 3; i++) {
    const r: V3 = [0, 0, 0];
    const p: V3 = [0, 0, 0];
    if (i === 2) {
      r[0] = range(rng, 0.06, 0.1) * s;
      r[1] = 0.008;
      r[2] = range(rng, 0.04, 0.06) * s;
      p[0] = range(rng, -0.3, 0.3) * L;
      p[1] = h - rec + 0.003;
      p[2] = range(rng, -0.3, 0.3) * L;
    } else {
      const fc = sides[Math.floor(rng() * 4)]!;
      const flat = fc.a === 0 ? 2 : 0; // vannrett langs flaten
      r[fc.a] = 0.008;
      r[flat] = range(rng, 0.07, 0.12) * s;
      r[1] = range(rng, 0.025, 0.04) * s;
      p[fc.a] = fc.sa * (h + 0.003);
      p[flat] = range(rng, -0.3, 0.3) * L;
      p[1] = -h + f * 0.45;
    }
    out.push(blob(rng, r, p, 'mossProp', true));
  }

  seeded(out, seed);
  // Skadet: plankene har sprukket ut og sitter skjevt, et par er nesten løse
  const dmg = createRng(seed + 99);
  const damaged = out.map((p) => {
    if (p.decor) return p;
    const loose = p.material !== 'hoopIron' && dmg() < 0.18;
    const k = loose ? 1 : 0.35;
    const d: V3 = [(dmg() - 0.5) * 0.02 * k, (dmg() - 0.5) * 0.02 * k, (dmg() - 0.5) * 0.02 * k];
    if (loose) {
      // Ut fra kassa
      for (let a = 0; a < 3; a++) d[a] += Math.sign(p.pos[a]) * (Math.abs(p.pos[a]) > h * 0.7 ? 0.022 : 0);
    }
    return moved(p, d, randomAxis(dmg), (loose ? 0.16 : 0.05) * (dmg() < 0.5 ? -1 : 1));
  });
  return { key: `crate${Math.round(s * 100)}-${seed}`, pieces: out, damaged, shape: { kind: 'box', half: h }, bottom: h, size: h, density: 55 };
}

/** En myk, flat klump (mose, sopphatt): konveks skall rundt en ellipsoide. */
function blob(rng: Rng, r: V3, pos: V3, material: PieceMaterial, decor: boolean): HullPiece {
  const points: number[] = [];
  for (let i = 0; i < 14; i++) {
    const u = (i + 0.5) / 14;
    const phi = Math.acos(1 - 2 * u);
    const th = Math.PI * (1 + Math.sqrt(5)) * i;
    const k = range(rng, 0.8, 1);
    points.push(Math.sin(phi) * Math.cos(th) * r[0] * k, Math.cos(phi) * r[1] * k, Math.sin(phi) * Math.sin(th) * r[2] * k);
  }
  return { shape: 'hull', points, pos, rot: [0, 0, 0], material, decor: decor || undefined };
}

// ---------------------------------------------------------------------------
// Tønner
// ---------------------------------------------------------------------------

export const OAK_BARREL = {
  /** Radius på midten (buken) og i endene (m). */
  rMid: 0.4,
  rEnd: 0.32,
  halfHeight: 0.475,
  staves: 12,
  thick: 0.035,
  /** Høyden til jernbåndene (m fra midten). */
  bands: 0.29,
} as const;

/** Radiusen til tønna i høyden y. */
export function barrelRadius(y: number): number {
  const t = y / OAK_BARREL.halfHeight;
  return OAK_BARREL.rEnd + (OAK_BARREL.rMid - OAK_BARREL.rEnd) * (1 - t * t);
}

/**
 * Eiketønne med ekte buk: tolv buede staver i honning- og valnøttfarge, to
 * hamrede smijernsbånd med nagler, nedsenket lokk med trepropp.
 */
export function barrelModel(seed: number): PropModel {
  const B = OAK_BARREL;
  const rng = createRng(seed);
  const out: PieceSpec[] = [];
  const bulge = B.rMid - B.rEnd;
  const rc = B.rMid - bulge / 2;
  const rhythm: PieceMaterial[] = ['oak', 'oakDark', 'oak', 'oakLight', 'oakDark', 'oak', 'oakLight', 'oak', 'oakDark', 'oak', 'oakLight', 'oakDark'];
  const turn = rng() * Math.PI * 2;
  for (let i = 0; i < B.staves; i++) {
    const a = turn + (i / B.staves) * Math.PI * 2;
    out.push({
      shape: 'stave',
      halfW: ((Math.PI * B.rMid) / B.staves) * 1.0,
      halfHeight: B.halfHeight,
      thick: B.thick,
      bulge,
      taper: B.rEnd / B.rMid,
      pos: [Math.sin(a) * rc, 0, Math.cos(a) * rc],
      rot: [0, a, 0],
      material: rhythm[i % rhythm.length]!,
    });
  }
  // Lokk og bunn, senket ned i tønna så kanten på stavene synes
  const inner = barrelRadius(B.halfHeight - 0.055) - B.thick + 0.004;
  for (const sy of [1, -1]) {
    out.push({ shape: 'cylinder', radius: inner, halfHeight: 0.018, pos: [0, sy * (B.halfHeight - 0.04 - 0.018), 0], rot: [0, rng() * 3, 0], material: sy > 0 ? 'oak' : 'oakDark' });
  }
  // Trepropp i lokket
  out.push({ shape: 'cylinder', radius: 0.036, halfHeight: 0.012, pos: [inner * 0.45, B.halfHeight - 0.04 + 0.008, inner * 0.18], rot: [0, 0, 0], material: 'oakDark', decor: true });
  // Jernbånd med nagler
  for (const sy of [1, -1]) {
    const halfH = 0.04;
    const y = sy * B.bands;
    const r = barrelRadius(B.bands - halfH) - 0.002;
    out.push({ shape: 'band', radius: r, halfHeight: halfH, thick: 0.014, pos: [0, y, 0], rot: [0, 0, 0], material: 'hoopIron' });
    for (let k = 0; k < 8; k++) {
      const a = turn + ((k + 0.5) / 8) * Math.PI * 2;
      const rr = r + 0.014 + 0.003;
      out.push(box([0.011, 0.011, 0.005], [Math.sin(a) * rr, y, Math.cos(a) * rr], 'hoopIron', [0, a, 0], true));
    }
  }
  // Litt mose nede ved bunnen
  {
    const a = rng() * Math.PI * 2;
    const r = barrelRadius(-B.halfHeight + 0.05) + 0.004;
    const p = blob(rng, [0.09, 0.035, 0.012], [Math.sin(a) * r, -B.halfHeight + 0.035, Math.cos(a) * r], 'mossProp', true);
    p.rot = [0, a + Math.PI / 2, 0];
    out.push(p);
  }
  seeded(out, seed);

  // Skadet: stavene har sprengt seg litt ut, ett bånd har sklidd ned, lokket står skjevt
  const dmg = createRng(seed + 99);
  const slip = dmg() < 0.5 ? 1 : -1;
  const xAxis = new THREE.Vector3(1, 0, 0);
  const damaged = out.map((p) => {
    if (p.shape === 'stave') {
      const loose = dmg() < 0.2;
      const a = p.rot[1];
      const outw = loose ? 0.025 : 0.006 * dmg();
      return moved(p, [Math.sin(a) * outw, (dmg() - 0.5) * 0.01, Math.cos(a) * outw], xAxis, (loose ? 0.14 : 0.04) * (dmg() - 0.5) * 2);
    }
    if (p.shape === 'band' && Math.sign(p.pos[1]) === slip) return moved(p, [0, -0.035 * slip, 0], randomAxis(dmg), 0.07);
    if (p.shape === 'cylinder' && !p.decor && p.pos[1] > 0) return moved(p, [0, 0.012, 0], randomAxis(dmg), 0.12);
    return p;
  });

  // Kollider: tønneformen (buken), så den ruller og vugger som en ekte tønne
  const pts: number[] = [];
  for (let j = 0; j <= 6; j++) {
    const y = (j / 6 - 0.5) * 2 * B.halfHeight;
    const r = barrelRadius(y);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      pts.push(Math.sin(a) * r, y, Math.cos(a) * r);
    }
  }
  return { key: `barrel-${seed}`, pieces: out, damaged, shape: { kind: 'hull', points: new Float32Array(pts) }, bottom: B.halfHeight, size: 0.45, density: 70 };
}

// ---------------------------------------------------------------------------
// Knusbare steiner
// ---------------------------------------------------------------------------

type Face = THREE.Vector3[];

/** Klipper et konvekst legeme (liste av flater) så bare det der n·p ≤ d blir igjen. */
function clip(faces: Face[], n: THREE.Vector3, d: number): Face[] {
  const out: Face[] = [];
  const cap: THREE.Vector3[] = [];
  for (const face of faces) {
    const res: THREE.Vector3[] = [];
    for (let i = 0; i < face.length; i++) {
      const a = face[i]!, b = face[(i + 1) % face.length]!;
      const da = n.dot(a) - d, db = n.dot(b) - d;
      if (da <= 0) res.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const p = a.clone().lerp(b, da / (da - db));
        res.push(p);
        cap.push(p);
      }
    }
    if (res.length >= 3) out.push(res);
  }
  if (cap.length >= 3) {
    const pts: THREE.Vector3[] = [];
    for (const p of cap) if (!pts.some((q) => q.distanceToSquared(p) < 1e-10)) pts.push(p);
    if (pts.length >= 3) {
      const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
      const u = new THREE.Vector3(1, 0, 0);
      if (Math.abs(n.x) > 0.9) u.set(0, 1, 0);
      u.sub(n.clone().multiplyScalar(n.dot(u))).normalize();
      const v = n.clone().cross(u);
      pts.sort((p, q) => Math.atan2(p.clone().sub(c).dot(v), p.clone().sub(c).dot(u)) - Math.atan2(q.clone().sub(c).dot(v), q.clone().sub(c).dot(u)));
      out.push(pts);
    }
  }
  return out;
}

/** Flatene til det konvekse skallet rundt punktene. */
function hullFaces(points: THREE.Vector3[]): Face[] {
  const hull = new ConvexHull().setFromPoints(points);
  return hull.faces.map((f) => {
    const face: THREE.Vector3[] = [];
    let e = f.edge;
    do {
      face.push(e.head().point.clone());
      e = e.next;
    } while (e !== f.edge);
    return face;
  });
}

/** Gjør et klippet legeme om til en skall-bit med midten som posisjon. */
function hullPiece(faces: Face[], material: PieceMaterial, decor = false): HullPiece | null {
  const pts: THREE.Vector3[] = [];
  for (const f of faces) for (const p of f) if (!pts.some((q) => q.distanceToSquared(p) < 1e-9)) pts.push(p);
  if (pts.length < 4) return null;
  const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const points: number[] = [];
  for (const p of pts) points.push(p.x - c.x, p.y - c.y, p.z - c.z);
  return { shape: 'hull', points, pos: [c.x, c.y, c.z], rot: [0, 0, 0], material, decor: decor || undefined };
}

/** Høyeste punkt på et konvekst legeme rett over (x, z). */
function topAt(faces: Face[], x: number, z: number): number {
  let top = Infinity;
  for (const f of faces) {
    const n = f[1]!.clone().sub(f[0]!).cross(f[2]!.clone().sub(f[0]!)).normalize();
    if (n.y <= 1e-3) continue;
    const d = n.dot(f[0]!);
    top = Math.min(top, (d - n.x * x - n.z * z) / n.y);
  }
  return top;
}

/** Hvor langt man kommer fra `o` i retning `dir` før man går ut av det konvekse legemet. */
function reachAlong(faces: Face[], o: THREE.Vector3, dir: THREE.Vector3): number {
  let t = Infinity;
  for (const f of faces) {
    const n = f[1]!.clone().sub(f[0]!).cross(f[2]!.clone().sub(f[0]!)).normalize();
    // Flatene peker utover (sjekk mot midten av flaten og origo i laget)
    const nd = n.dot(dir);
    if (nd <= 1e-4) continue;
    t = Math.min(t, (n.dot(f[0]!) - n.dot(o)) / nd);
  }
  return Number.isFinite(t) ? t : 0;
}

/** Steinform: en rund, litt flattrykt klump med flat bunn, med fasetter. */
function boulderFaces(rng: Rng, R: number): Face[] {
  const pts: THREE.Vector3[] = [];
  const count = 34;
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    const phi = Math.acos(1 - 2 * u);
    const th = Math.PI * (1 + Math.sqrt(5)) * i + rng() * 0.4;
    const r = R * range(rng, 0.82, 1.08);
    pts.push(new THREE.Vector3(Math.sin(phi) * Math.cos(th) * r * 1.08, Math.max(-0.42 * R, Math.cos(phi) * r * 0.8), Math.sin(phi) * Math.sin(th) * r * 0.95));
  }
  return hullFaces(pts);
}

export type RockVariant = 'cracked' | 'crystal' | 'slate';

/**
 * Knusbar stein, tre varianter (concept-art/props, kolonne 3):
 * (a) sprukken mosegranitt, (b) samme med lysende cyan krystaller i
 * sprekkene, (c) lagdelt skifer med mosekanter og to små oransje sopper.
 * Sprekkene er ekte: steinen er delt i klumpene den knuses i, med en mørk
 * kjerne bak.
 */
export function rockModel(variant: RockVariant, R: number, seed: number): PropModel {
  const rng = createRng(seed);
  const out: PieceSpec[] = [];
  let outer: Face[];
  const gap = R * 0.055;

  if (variant === 'slate') {
    // Tre–fire skrå skiferlag som trapper seg oppover
    outer = [];
    const layers = 4;
    let y = -0.42 * R;
    let shift = 0;
    let firstSlab: Face[] = [];
    const lean = range(rng, -0.12, 0.12);
    for (let k = 0; k < layers; k++) {
      const th = R * range(rng, 0.17, 0.23);
      const rx = R * (1.25 - k * 0.22) * range(rng, 0.92, 1.05);
      const rz = R * (0.95 - k * 0.12) * range(rng, 0.92, 1.05);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + rng() * 0.3;
        const r = range(rng, 0.82, 1.04);
        for (const [yy, kk] of [[y, 1], [y + th, 0.9]] as const) {
          pts.push(new THREE.Vector3(shift + Math.cos(a) * rx * r * kk, yy + (rng() - 0.5) * th * 0.25 + Math.cos(a) * lean * rx, Math.sin(a) * rz * r * kk));
        }
      }
      const slab = hullFaces(pts);
      if (k === 0) firstSlab = slab;
      outer.push(...slab);
      // Hvert lag sprekker i to
      const n = new THREE.Vector3(range(rng, -1, 1), 0, range(rng, -1, 1)).normalize();
      const d = n.x * shift + range(rng, -0.12, 0.12) * R;
      for (const [sn, sd] of [[n, d - 0.004], [n.clone().negate(), -d - 0.004]] as const) {
        const p = hullPiece(clip(slab, sn, sd), 'slate');
        if (p) out.push(p);
      }
      y += th + 0.003;
      shift -= R * range(rng, 0.12, 0.2);
    }
    // To små oransje skogsopper på siden av det nederste laget
    const a0 = range(rng, -0.6, 0.6);
    for (let i = 0; i < 2; i++) {
      const a = a0 + i * 0.32;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const o = new THREE.Vector3(0, -0.42 * R + R * 0.1 + i * R * 0.04, 0);
      const base = o.clone().addScaledVector(dir, reachAlong(firstSlab, o, dir) - 0.006);
      const hgt = R * (0.2 - i * 0.05);
      out.push(blob(rng, [0.018, hgt / 2, 0.018], [base.x, base.y + hgt / 2, base.z], 'stem', true));
      const cap = blob(rng, [R * (0.12 - i * 0.025), R * 0.055, R * (0.12 - i * 0.025)], [base.x, base.y + hgt + R * 0.015, base.z], 'mushroom', true);
      cap.rot = [range(rng, -0.25, 0.25), 0, range(rng, -0.25, 0.25)];
      out.push(cap);
    }
    // Mosepute på toppen
    out.push(blob(rng, [R * 0.28, R * 0.06, R * 0.2], [shift + R * 0.45, y + R * 0.01, 0], 'mossProp', false));
  } else {
    outer = boulderFaces(rng, R);
    // Seks klumper (Voronoi-celler rundt seks frø), med smale sprekker mellom
    const seeds: THREE.Vector3[] = [];
    // Én klump på toppen, fem rundt sidene (ingen nede i bakken der de ikke synes)
    const count = 6;
    const turn = rng() * Math.PI * 2;
    seeds.push(new THREE.Vector3(range(rng, -0.1, 0.1) * R, R * 0.42, range(rng, -0.1, 0.1) * R));
    for (let i = 1; i < count; i++) {
      const a = turn + (i / (count - 1)) * Math.PI * 2 + range(rng, -0.25, 0.25);
      seeds.push(new THREE.Vector3(Math.cos(a) * R * 0.55, range(rng, -0.15, 0.05) * R, Math.sin(a) * R * 0.5));
    }
    for (let i = 0; i < count; i++) {
      let cell = outer;
      for (let j = 0; j < count; j++) {
        if (j === i) continue;
        const n = seeds[j]!.clone().sub(seeds[i]!).normalize();
        const d = n.dot(seeds[i]!.clone().add(seeds[j]!).multiplyScalar(0.5)) - gap / 2;
        cell = clip(cell, n, d);
      }
      const p = hullPiece(cell, 'granite');
      if (p) out.push(p);
    }
    // Mørk kjerne bak sprekkene
    const core: Face[] = outer.map((f) => f.map((p) => p.clone().multiplyScalar(0.9)));
    const corePiece = hullPiece(core, 'crackCoal', true);
    if (corePiece) out.push(corePiece);
    // Tykke, myke moseputer på toppen
    for (let i = 0; i < 2; i++) {
      const a = rng() * Math.PI * 2;
      const x = Math.cos(a) * R * (0.12 + i * 0.25);
      const z = Math.sin(a) * R * (0.12 + i * 0.25);
      const top = topAt(outer, x, z);
      out.push(blob(rng, [R * range(rng, 0.26, 0.36), R * 0.08, R * range(rng, 0.22, 0.3)], [x, top - R * 0.02, z], 'mossProp', false));
    }
    if (variant === 'crystal') {
      // Lysende krystallspisser som stikker opp av sprekkene
      const pairs: [number, number][] = [];
      for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) pairs.push([i, j]);
      pairs.sort((p, q) => seeds[q[0]]!.y + seeds[q[1]]!.y - seeds[p[0]]!.y - seeds[p[1]]!.y);
      for (let k = 0; k < 3; k++) {
        const [i, j] = pairs[k]!;
        const m = seeds[i]!.clone().add(seeds[j]!).multiplyScalar(0.5);
        const top = topAt(outer, m.x * 0.8, m.z * 0.8);
        const L = R * range(rng, 0.45, 0.7) * (k === 0 ? 1.15 : 1);
        const w = R * range(rng, 0.07, 0.1);
        const pts: number[] = [];
        for (let s = 0; s < 6; s++) {
          const a = (s / 6) * Math.PI * 2;
          pts.push(Math.cos(a) * w, -L * 0.45, Math.sin(a) * w, Math.cos(a) * w * 0.92, L * 0.3, Math.sin(a) * w * 0.92);
        }
        pts.push(0, L * 0.55, 0);
        const dir = new THREE.Vector3(m.x * 0.8, R * 1.3, m.z * 0.8).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const at = new THREE.Vector3(m.x * 0.8, top - R * 0.08, m.z * 0.8).addScaledVector(dir, L * 0.25);
        out.push({ shape: 'hull', points: pts, pos: [at.x, at.y, at.z], rot: euler(q), material: 'crystal' });
      }
    }
  }
  seeded(out, seed);

  // Skadet: klumpene har glidd fra hverandre, så sprekkene blir dype og mørke
  const dmg = createRng(seed + 99);
  const damaged = out.map((p) => {
    if (p.decor || p.material === 'mossProp') return p;
    const c = new THREE.Vector3(...p.pos);
    const outw = c.clone().setY(c.y * 0.4);
    if (outw.lengthSq() < 1e-6) outw.set(dmg() - 0.5, 0, dmg() - 0.5);
    outw.normalize().multiplyScalar(R * range(dmg, 0.04, 0.07));
    return moved(p, [outw.x, outw.y + R * 0.01, outw.z], randomAxis(dmg), range(dmg, 0.03, 0.08));
  });

  // Kollider: skallet rundt selve steinen (uten krystaller, mose og sopp)
  const pts: number[] = [];
  let bottom = 0;
  for (const p of out) {
    if (p.shape !== 'hull' || p.decor || p.material === 'crystal' || p.material === 'mossProp') continue;
    for (let i = 0; i < p.points.length; i += 3) {
      pts.push(p.points[i]! + p.pos[0], p.points[i + 1]! + p.pos[1], p.points[i + 2]! + p.pos[2]);
      bottom = Math.max(bottom, -(p.points[i + 1]! + p.pos[1]));
    }
  }
  return {
    key: `rock-${variant}-${seed}`,
    pieces: out,
    damaged,
    shape: { kind: 'hull', points: new Float32Array(pts) },
    bottom,
    size: R,
    density: 260,
    glitter: variant === 'crystal',
  };
}
