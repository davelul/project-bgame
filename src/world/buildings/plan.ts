/**
 * Tegningene til husene: hvilke deler (veggfelt, gavler, takflater, gulv,
 * mur, pipe, dør og møbler) et hus består av, og hvilke biter hver del er
 * bygget av. Hver del blir en egen ting i spillet som kan knuses for seg.
 *
 * Utseendet følger konseptkunsten i concept-art/buildings: laftede
 * tømmervegger med lafteknuter og lys endeved i hjørnene, buet eikedør med
 * smijernshengsler, sprossevinduer med skodder og blomsterkasser, bratt
 * teglrødt tak med mose og synlige sperrer, natursteinsmur og -pipe. Den
 * lille skogshytta har torvtak med bregner, blomster og sopp.
 *
 * Alt er i husets eget koordinatsystem: origo midt på gulvet, x langs
 * bredden, z langs dybden, og døra i fronten (+z). Ren geometri, så den
 * kan testes.
 */
import * as THREE from 'three';
import { createRng, pick, range, type Rng } from '../../core/random';
import type { DestructibleKind } from '../destruction/damage';
import { barrelPieces, BARREL, type PieceLook, type PieceMaterial, type PieceSpec } from '../destruction/pieces';
import type { BuildingType } from '../layout';

export type BodyKind = 'fixed' | 'kinematic' | 'dynamic';

export interface PartPlan {
  id: string;
  kind: DestructibleKind;
  /** Hvor delens midte (kroppen) er i huset. */
  origin: THREE.Vector3;
  /** Bitene, relativt til `origin` (med husets retning). */
  pieces: PieceSpec[];
  body: BodyKind;
  /** Delene denne hviler på. */
  supports: string[];
  /** Omtrent hvor stor delen er (radius, m). */
  size: number;
}

export interface DoorPlan {
  part: string;
  /** Hvor langt den svinger opp (radianer, innover i huset). */
  openAngle: number;
  /** Midten av døråpningen (for å finne nærmeste dør). */
  centre: THREE.Vector3;
}

export interface LightPlan {
  /** Følger denne delen (en lykt på bordet), ellers står lyset fast. */
  part?: string;
  at: THREE.Vector3;
  color: string;
  intensity: number;
  distance: number;
  flicker: number;
}

export interface BuildingPlan {
  parts: PartPlan[];
  doors: DoorPlan[];
  lights: LightPlan[];
  /** Hvor det brenner i peisen. */
  fires: THREE.Vector3[];
  /** Toppen av pipa, der røyken stiger opp (og delen den hører til). */
  smoke: { at: THREE.Vector3; part: string }[];
  /** Vegghøyde (m). */
  wallHeight: number;
  /** Hvor høyt mønet er over gulvet (m). */
  ridge: number;
}

interface Opening {
  kind: 'door' | 'window';
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  /** Buet topp (døra i hovedhytta). */
  arch?: boolean;
  /** Skodder og blomsterkasse (vinduer). */
  dressed?: boolean;
}

interface Style {
  width: number;
  depth: number;
  height: number;
  /** Veggtykkelse (m), lik diameteren på stokkene. */
  thick: number;
  pitch: number;
  roof: 'tiles' | 'turf';
  /** Takskjegget foran/bak og ved gavlene (m). */
  overhang: number;
  overhangX: number;
  /** Hvor høyt gulvet ligger over det laveste punktet av bakken under huset (m). */
  below: number;
  /** Hvor høyt gulvet er over bakken ved døra (m). */
  step: number;
}

const LOG_R = 0.15;
const LOG_STEP = 0.27;
/** Hvor langt lafteknutene stikker ut forbi hjørnene (m). */
const NOTCH = 0.2;
const MAX_SEGMENT = 1.5;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** Samler biter i husets koordinater, og lager en del av dem. */
class PartBuilder {
  readonly pieces: PieceSpec[] = [];
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();

  /**
   * Legger til en bit. `frame` = posisjon og rotasjon (rundt y) for veggen
   * biten sitter i, `pos`/`rot` er i veggens koordinater.
   */
  add(spec: PieceSpec, frame?: Frame): void {
    if (!frame) {
      this.pieces.push(spec);
      return;
    }
    const fq = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, frame.yaw);
    const p = new THREE.Vector3(...spec.pos).applyQuaternion(fq).add(frame.at);
    this.q.setFromEuler(this.e.set(...spec.rot)).premultiply(fq);
    this.e.setFromQuaternion(this.q, 'XYZ');
    this.pieces.push({ ...spec, pos: [p.x, p.y, p.z], rot: [this.e.x, this.e.y, this.e.z] } as PieceSpec);
  }

  get empty(): boolean {
    return this.pieces.length === 0;
  }

  /** Lager delen. Midten blir midten av boksen rundt bitene, hvis ikke `origin` er gitt. */
  finish(id: string, kind: DestructibleKind, body: BodyKind, supports: string[] = [], origin?: THREE.Vector3): PartPlan {
    const box = new THREE.Box3();
    for (const p of this.pieces) {
      const r = reach(p);
      box.expandByPoint(new THREE.Vector3(p.pos[0] - r, p.pos[1] - r, p.pos[2] - r));
      box.expandByPoint(new THREE.Vector3(p.pos[0] + r, p.pos[1] + r, p.pos[2] + r));
    }
    const o = origin ?? box.getCenter(new THREE.Vector3());
    const pieces = this.pieces.map((p) => ({ ...p, pos: [p.pos[0] - o.x, p.pos[1] - o.y, p.pos[2] - o.z] }) as PieceSpec);
    const size = box.getSize(new THREE.Vector3()).length() / 2;
    return { id, kind, origin: o, pieces, body, supports, size: Math.max(0.2, size * 0.7) };
  }
}

interface Frame {
  at: THREE.Vector3;
  yaw: number;
}

/** Omtrent hvor langt en bit når ut fra midten sin. */
function reach(p: PieceSpec): number {
  if (p.shape === 'box') return Math.max(...p.half);
  if (p.shape === 'cylinder') return Math.max(p.radius, p.halfHeight);
  if (p.shape === 'ring') return p.radius + p.tube;
  if (p.shape !== 'hull') return Math.max(p.halfHeight, p.shape === 'band' ? p.radius + p.thick : p.halfW);
  let m = 0;
  for (let i = 0; i < p.points.length; i += 3) m = Math.max(m, Math.hypot(p.points[i], p.points[i + 1], p.points[i + 2]));
  return m;
}

type Vec3 = [number, number, number];
interface Extra {
  look?: PieceLook;
  tint?: string;
}

const box = (half: Vec3, pos: Vec3, material: PieceMaterial, rot: Vec3 = [0, 0, 0], extra: Extra = {}): PieceSpec => ({
  shape: 'box', half, pos, rot, material, ...extra,
});

const cyl = (radius: number, halfHeight: number, pos: Vec3, material: PieceMaterial, rot: Vec3 = [0, 0, 0], extra: Extra = {}): PieceSpec => ({
  shape: 'cylinder', radius, halfHeight, pos, rot, material, ...extra,
});

const ring = (radius: number, tube: number, pos: Vec3, material: PieceMaterial, rot: Vec3 = [0, 0, 0]): PieceSpec => ({
  shape: 'ring', radius, tube, pos, rot, material,
});

/** Et konvekst skrog av punktene (i husets eller veggens koordinater). */
function hull(points: Vec3[], material: PieceMaterial, extra: Extra = {}): PieceSpec {
  const c = [0, 0, 0];
  for (const p of points) for (let i = 0; i < 3; i++) c[i] += p[i]! / points.length;
  const flat: number[] = [];
  for (const p of points) flat.push(p[0] - c[0]!, p[1] - c[1]!, p[2] - c[2]!);
  return { shape: 'hull', points: flat, pos: [c[0]!, c[1]!, c[2]!], rot: [0, 0, 0], material, ...extra };
}

/** Et flatt stykke (i veggens plan u/y) med tykkelse `t`, sentrert i z = `z`. */
function slabHull(pts: [number, number][], t: number, z: number, material: PieceMaterial, extra: Extra = {}): PieceSpec {
  const out: Vec3[] = [];
  for (const [u, y] of pts) out.push([u, y, z - t / 2], [u, y, z + t / 2]);
  return hull(out, material, extra);
}

/** Euler (XYZ) fra et kvaternion. */
function euler(q: THREE.Quaternion): Vec3 {
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  return [e.x, e.y, e.z];
}

const FLOWERS = ['#f4a9c6', '#fff0a0', '#ffffff', '#c9a3ff', '#ff9e6e', '#ffd36b', '#a9d4ff'];
const BOOKS = ['#a83a32', '#2f6f7a', '#3f7a3a', '#c99a2e', '#6a4a8c', '#7a4a2c', '#2f4d7a', '#b8643a', '#e2d6b8'];

/** En liggende tømmerstokk langs u (x i veggens plan). `free` = endene som viser endeveden (1 = u0, 2 = u1). */
function logPiece(u0: number, u1: number, y: number, z: number, free: number, seed: number, radius = LOG_R): PieceSpec {
  // Sylinderens +y peker mot −u etter rotasjonen, så endene bytter plass
  const a = (free & 1 ? 2 : 0) | (free & 2 ? 1 : 0);
  return cyl(radius, (u1 - u0) / 2, [(u0 + u1) / 2, y, z], 'log', [0, 0, Math.PI / 2], { look: { kind: 'log', seed, a } });
}

/**
 * Deler en vegg (langs u fra -len/2 til len/2) i felt: åpninger får sitt
 * eget felt, og lange vegger deles i biter på høyst 1,5 m.
 */
export function wallSpans(len: number, openings: Opening[], u0 = -len / 2, u1 = len / 2): { u0: number; u1: number; opening?: Opening }[] {
  const sorted = [...openings].sort((a, b) => a.u0 - b.u0);
  const out: { u0: number; u1: number; opening?: Opening }[] = [];
  const solid = (a: number, b: number) => {
    if (b - a < 0.02) return;
    const n = Math.max(1, Math.ceil((b - a) / MAX_SEGMENT));
    for (let i = 0; i < n; i++) out.push({ u0: a + ((b - a) * i) / n, u1: a + ((b - a) * (i + 1)) / n });
  };
  let at = u0;
  for (const o of sorted) {
    solid(at, o.u0);
    out.push({ u0: o.u0, u1: o.u1, opening: o });
    at = o.u1;
  }
  solid(at, u1);
  return out;
}

/**
 * Bygger ett hus eller én hytte. `below` = hvor langt ned muren må gå.
 * `step` = høyden opp til gulvet ved døra. `ground(x, z)` = bakken rundt
 * huset i forhold til gulvet (for ting som står ute, som vedstabelen).
 */
export function planBuilding(
  type: BuildingType,
  width: number,
  depth: number,
  below: number,
  step: number,
  seed = 1,
  ground: (x: number, z: number) => number = () => -step,
): BuildingPlan {
  const rng = createRng(seed);
  const s = () => Math.floor(rng() * 1e6);
  const style: Style =
    type === 'hut'
      ? { width, depth, height: 2.25, thick: 0.3, pitch: (40 * Math.PI) / 180, roof: 'turf', overhang: 0.42, overhangX: 0.4, below, step }
      : { width, depth, height: 2.55, thick: 0.3, pitch: (49 * Math.PI) / 180, roof: 'tiles', overhang: 0.5, overhangX: 0.42, below, step };
  const W = style.width;
  const D = style.depth;
  const H = style.height;
  const t = style.thick;
  const R = (D / 2) * Math.tan(style.pitch);
  const parts: PartPlan[] = [];
  const doors: DoorPlan[] = [];
  const lights: LightPlan[] = [];
  const fires: THREE.Vector3[] = [];
  const smoke: BuildingPlan['smoke'] = [];

  // Hvor åpningene er
  const door: Opening =
    type === 'hut' ? { kind: 'door', u0: -0.5, u1: 0.45, y0: 0, y1: 1.85 } : { kind: 'door', u0: 0.5, u1: 1.45, y0: 0, y1: 2.08, arch: true };
  const win = (u0: number, u1: number, dressed = type === 'cottage'): Opening => ({ kind: 'window', u0, u1, y0: 0.95, y1: 1.75, dressed });
  const walls: { id: string; at: THREE.Vector3; yaw: number; len: number; openings: Opening[]; side: boolean; out: number }[] = [
    { id: 'front', at: new THREE.Vector3(0, 0, D / 2 - t / 2), yaw: 0, len: W, side: false, out: 1, openings: type === 'hut' ? [door] : [win(-1.95, -0.95), door] },
    { id: 'back', at: new THREE.Vector3(0, 0, -(D / 2 - t / 2)), yaw: 0, len: W, side: false, out: -1, openings: type === 'hut' ? [win(0.3, 1.05)] : [win(-1.2, -0.25, false), win(1.15, 2.1, false)] },
    { id: 'right', at: new THREE.Vector3(W / 2 - t / 2, 0, 0), yaw: -Math.PI / 2, len: D, side: true, out: -1, openings: [type === 'hut' ? win(-0.4, 0.4) : win(-0.5, 0.5)] },
    { id: 'left', at: new THREE.Vector3(-(W / 2 - t / 2), 0, 0), yaw: -Math.PI / 2, len: D, side: true, out: 1, openings: [] },
  ];

  // --- Mur og gulv -----------------------------------------------------------------
  const base = new PartBuilder();
  const top = -0.02;
  const bottom = -style.below - 0.3;
  // Fyll under gulvet
  base.add(box([W / 2 - 0.2, (top - bottom) / 2, D / 2 - 0.2], [0, (top + bottom) / 2, 0], 'stoneDark'));
  // Natursteinsmur langs kanten, i felt på høyst 1,6 m
  const wallT = 0.34;
  for (const [axis, sideLen, other] of [['x', W, D], ['z', D - 2 * wallT, W]] as const) {
    for (const sd of [-1, 1]) {
      const n = Math.max(1, Math.ceil(sideLen / 1.6));
      for (let i = 0; i < n; i++) {
        const a = -sideLen / 2 + ((i + 0.5) * sideLen) / n;
        const half = sideLen / n / 2;
        const off = other / 2 + 0.04 - wallT / 2;
        const y = (top + bottom) / 2;
        const hy = (top - bottom) / 2;
        // Steinene på utsiden (og på enden der muren møter hjørnet)
        const outMask = axis === 'x' ? (sd > 0 ? 4 : 8) | (i === 0 ? 2 : 0) | (i === n - 1 ? 1 : 0) : sd > 0 ? 1 : 2;
        if (axis === 'x') base.add(box([half, hy, wallT / 2], [a, y, sd * off], 'masonry', [0, 0, 0], { look: { kind: 'masonry', seed: s(), a: outMask, b: 1.35 } }));
        else base.add(box([wallT / 2, hy, half], [sd * off, y, a], 'masonry', [0, 0, 0], { look: { kind: 'masonry', seed: s(), a: outMask, b: 1.35 } }));
      }
    }
  }
  // Trappestein foran døra
  const doorMid = (door.u0 + door.u1) / 2;
  if (style.step > 0.12) {
    const stepTop = -style.step / 2;
    base.add(box([0.62, Math.max(0.12, (stepTop - bottom) / 2), 0.3], [doorMid, (stepTop + bottom) / 2, D / 2 + 0.3], 'stone', [0, range(rng, -0.05, 0.05), 0], { look: { kind: 'pebble', seed: s(), a: 0.6 } }));
  }
  parts.push(base.finish('foundation', 'foundation', 'fixed'));

  const floor = new PartBuilder();
  // Gulvplankene går inn under veggene, så det ikke blir sprekker langs kanten
  const inD = D - 0.1;
  const boards = Math.ceil(inD / 0.26);
  for (let i = 0; i < boards; i++) {
    const z0 = -inD / 2 + (i * inD) / boards;
    const z1 = -inD / 2 + ((i + 1) * inD) / boards;
    floor.add(box([W / 2 - 0.05, 0.05, (z1 - z0) / 2 - 0.005], [0, -0.05, (z0 + z1) / 2], 'log', [0, 0, 0], { look: { kind: 'plank', seed: s() }, tint: i % 3 === 1 ? '#e8d2b4' : '#d4b48c' }));
  }
  // Et grønt fillerteppe midt i rommet
  const rugAt: [number, number] = type === 'hut' ? [0.2, 0.1] : [-0.3, 0.25];
  const rugHalf: [number, number] = type === 'hut' ? [0.7, 0.5] : [1.05, 0.75];
  floor.add(box([rugHalf[0], 0.008, rugHalf[1]], [rugAt[0], 0.008, rugAt[1]], 'petal', [0, 0, 0], { tint: '#4d7838' }));
  for (let i = 0; i < 5; i++) {
    const z = rugAt[1] - rugHalf[1] + 0.12 + (i * (rugHalf[1] * 2 - 0.24)) / 4;
    floor.add(box([rugHalf[0] - 0.06, 0.01, 0.035], [rugAt[0], 0.012, z], 'petal', [0, 0, 0], { tint: i % 2 ? '#e8dcc0' : '#6a9a48' }));
  }
  parts.push(floor.finish('floor', 'floor', 'fixed', ['foundation']));

  // --- Laftede vegger, felt for felt -------------------------------------------------
  const wallIds: Record<string, string[]> = { front: [], back: [], right: [], left: [] };
  for (const w of walls) {
    const frame: Frame = { at: w.at, yaw: w.yaw };
    // Stokkene stikker ut forbi hjørnene (lafteknutene), og sidene ligger et halvt lag høyere
    const umin = -w.len / 2 - NOTCH;
    const umax = w.len / 2 + NOTCH;
    const spans = wallSpans(w.len, w.openings, umin, umax);
    spans.forEach((sp, si) => {
      const b = new PartBuilder();
      const free = (Math.abs(sp.u0 - umin) < 1e-6 ? 1 : 0) | (Math.abs(sp.u1 - umax) < 1e-6 ? 2 : 0);
      const rows = Math.ceil(H / LOG_STEP) + 1;
      const o = sp.opening;
      for (let r = 0; r < rows; r++) {
        const yc = LOG_R + r * LOG_STEP + (w.side ? LOG_STEP / 2 : 0);
        if (yc > H) continue;
        const y0 = yc - LOG_R;
        const y1 = yc + LOG_R;
        const pieces: [number, number][] = [];
        if (!o) pieces.push([y0, y1]);
        else {
          if (y0 < o.y0) pieces.push([y0, Math.min(y1, o.y0)]);
          if (y1 > o.y1) pieces.push([Math.max(y0, o.y1), y1]);
        }
        for (const [a, c] of pieces) {
          if (c - a < 0.04) continue;
          if (c - a > LOG_R * 1.5) b.add(logPiece(sp.u0, sp.u1, (a + c) / 2, 0, o ? 0 : free, s()), frame);
          else b.add(box([(sp.u1 - sp.u0) / 2 - 0.003, (c - a) / 2 - 0.004, t / 2 - 0.02], [(sp.u0 + sp.u1) / 2, (a + c) / 2, 0], 'log', [0, 0, 0], { look: { kind: 'plank', seed: s() } }), frame);
        }
      }
      // Sideveggene starter et halvt lag opp: en halv stokk under
      if (w.side && !(o && o.kind === 'door')) b.add(box([(sp.u1 - sp.u0) / 2 - 0.003, 0.065, t / 2 - 0.03], [(sp.u0 + sp.u1) / 2, 0.065, 0], 'log', [0, 0, 0], { look: { kind: 'plank', seed: s() } }), frame);
      if (o?.kind === 'window') addWindow(b, frame, o, w.out, t, rng, s);
      if (o?.kind === 'door') addDoorFrame(b, frame, o, t, s);
      if (b.empty) return;
      const id = `${w.id}${si}`;
      wallIds[w.id].push(id);
      parts.push(b.finish(id, 'logWall', 'fixed', ['foundation']));
    });
  }

  // --- Gavlene: trekanten over endeveggene -------------------------------------------------
  for (const [id, sx] of [['gableL', -1], ['gableR', 1]] as const) {
    const b = new PartBuilder();
    const frame: Frame = { at: new THREE.Vector3(sx * (W / 2 - t / 2), 0, 0), yaw: -Math.PI / 2 };
    const startY = H - LOG_R + LOG_STEP / 2 + LOG_R;
    for (let r = 0; ; r++) {
      const ym = startY + r * LOG_STEP;
      // Stokkene slutter under takflaten, så endene ikke stikker gjennom taket
      const half = (D / 2) * (1 - (ym + LOG_R + 0.04 - H) / R);
      if (half < 0.14 || ym > H + R) break;
      b.add(logPiece(-half, half, ym, 0, 3, s()), frame);
    }
    const end = sx < 0 ? 'left' : 'right';
    parts.push(b.finish(id, 'gable', 'fixed', [...wallIds[end]]));
  }

  // --- Taket: to flater, hver delt i to langs mønet -----------------------------------------
  const oh = style.overhang;
  const ohx = style.overhangX;
  const slope = (D / 2 + oh) / Math.cos(style.pitch);
  const roofIds: string[] = [];
  for (const sz of [-1, 1]) {
    for (const half of [-1, 1]) {
      const b = new PartBuilder();
      const x0 = half < 0 ? -(W / 2 + ohx) : 0;
      const x1 = half < 0 ? 0 : W / 2 + ohx;
      const hx = (x1 - x0) / 2;
      const cx = (x0 + x1) / 2;
      const dirY = -Math.sin(style.pitch);
      const dirZ = sz * Math.cos(style.pitch);
      const nY = Math.cos(style.pitch);
      const nZ = sz * Math.sin(style.pitch);
      const rotX = sz > 0 ? style.pitch : Math.PI - style.pitch;
      // Bitens +y peker ut av taket foran, inn bak
      const up = sz > 0 ? 1 : -1;
      /** Et punkt i takflaten: `sl` nedover fra mønet, `lift` ut fra flaten. */
      const at = (x: number, sl: number, lift: number): Vec3 => [x, H + R + dirY * sl + nY * lift, dirZ * sl + nZ * lift];
      const normal = new THREE.Vector3(0, nY, nZ);
      const roofQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, 0));
      // Undertak av mørke bord (taket du ser innenfra), og sperrene under
      b.add(box([hx, 0.022, slope / 2], at(cx, slope / 2, 0.0), 'beam', [rotX, 0, 0], { look: { kind: 'plank', seed: s() } }));
      const nr = Math.max(2, Math.round((hx * 2) / 0.8));
      for (let i = 0; i < nr; i++) {
        const x = x0 + ((i + 0.5) * hx * 2) / nr;
        b.add(box([0.05, 0.075, slope / 2 - 0.05], at(x, slope / 2 - 0.02, -0.095), 'beam', [rotX, 0, 0], { look: { kind: 'plank', seed: s() } }));
      }
      // Vindskiene langs gavlkanten (krysser hverandre over mønet)
      const xEnd = half < 0 ? x0 + 0.05 : x1 - 0.05;
      b.add(box([0.055, 0.12, slope / 2 + 0.14], at(xEnd, slope / 2 - 0.14, 0.05), 'beam', [rotX, 0, 0], { look: { kind: 'plank', seed: s() } }));
      if (style.roof === 'tiles') {
        const rowLen = 0.42;
        const stepS = 0.3;
        const rows = Math.ceil(slope / stepS);
        for (let k = 0; k < rows; k++) {
          const sl = Math.min(slope - rowLen / 2, (k + 0.5) * stepS + 0.04);
          b.add(box([hx - 0.06, 0.03, rowLen / 2], at(cx + (half < 0 ? 0.03 : -0.03), sl, 0.055), 'tile', [rotX, 0, 0], { look: { kind: 'shingles', seed: s(), a: up } }));
        }
        // Mønebjelken
        if (sz > 0) b.add(cyl(0.1, hx, [cx, H + R + 0.1, 0], 'beam', [0, 0, Math.PI / 2], { look: { kind: 'log', seed: s(), a: half < 0 ? 2 : 1 } }));
        // Moseflak på takstein
        const patches = 1 + Math.floor(rng() * 2) + (sz > 0 && half > 0 ? 1 : 0);
        for (let i = 0; i < patches; i++) {
          const sl = range(rng, 0.5, slope - 0.6);
          const x = range(rng, x0 + 0.5, x1 - 0.5);
          // Ikke oppå pipa
          if (type === 'cottage' && x < -1.6 && sl < 1.6) continue;
          // Et flak er noen myke puter som ligger oppå hverandre
          const lumps = 3 + Math.floor(rng() * 3);
          for (let k = 0; k < lumps; k++) {
            const q = roofQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, range(rng, -1.5, 1.5)));
            const dx = range(rng, -0.3, 0.3);
            const ds = range(rng, -0.25, 0.25);
            const tint = pick(rng, ['#ffffff', '#e6f5b8', '#c8dca0', '#a9c47e']);
            b.add(box([range(rng, 0.14, 0.26), range(rng, 0.045, 0.07), range(rng, 0.12, 0.22)], at(x + dx, sl + ds, 0.085 + k * 0.008), 'turf', euler(q), { look: { kind: 'blob', seed: s() }, tint }));
          }
        }
      } else {
        // Torv: tykke, bulkete lag oppå bordene
        const rowLen = 0.5;
        const stepS = 0.4;
        const rows = Math.ceil(slope / stepS);
        for (let k = 0; k < rows; k++) {
          const sl = Math.min(slope - rowLen / 2, (k + 0.5) * stepS);
          b.add(box([hx - 0.03, 0.08, rowLen / 2], at(cx, sl, 0.1), 'turf', [rotX, 0, 0], { look: { kind: 'turf', seed: s(), a: up } }));
        }
        if (sz > 0) b.add(box([hx, 0.08, 0.16], [cx, H + R + 0.13, 0], 'turf', [0, 0, 0], { look: { kind: 'turf', seed: s(), a: 1 } }));
        decorateTurf(b, rng, s, { x0, x1, slope, at, normal, sz });
      }
      // Tørkede urtebunter under takskjegget foran (hovedhytta)
      if (type === 'cottage' && sz > 0 && half < 0) {
        for (const [i, x] of [-2.55, -2.2, -1.85].entries()) {
          const top = at(x, slope - oh * 0.6, -0.12);
          const len = 0.14 + (i % 2) * 0.05;
          b.add(box([0.004, len / 2, 0.004], [x, top[1] - len / 2, top[2]], 'beam'));
          const y = top[1] - len - 0.11;
          const tint = i === 1 ? '#c2a35a' : i === 2 ? '#8aa04a' : '#6f9a3c';
          b.add(hull([[x - 0.06, y + 0.11, top[2] - 0.04], [x + 0.06, y + 0.11, top[2] - 0.04], [x - 0.06, y + 0.11, top[2] + 0.04], [x + 0.06, y + 0.11, top[2] + 0.04], [x, y - 0.13, top[2]], [x - 0.035, y - 0.06, top[2] + 0.05], [x + 0.035, y - 0.06, top[2] - 0.05]], 'herb', { tint }));
          b.add(box([0.05, 0.016, 0.034], [x, y + 0.1, top[2]], 'petal', [0, 0, 0], { tint: '#c9a46e' }));
        }
      }
      const id = `roof${sz > 0 ? 'F' : 'B'}${half > 0 ? 'R' : 'L'}`;
      roofIds.push(id);
      const wallSide = sz > 0 ? 'front' : 'back';
      // Hviler på veggene under seg og gavlen i sin ende
      const under = wallIds[wallSide].filter((wid) => {
        const p = parts.find((pp) => pp.id === wid)!;
        return half < 0 ? p.origin.x < 0.2 : p.origin.x > -0.2;
      });
      parts.push(b.finish(id, 'roof', 'fixed', [...under, half < 0 ? 'gableL' : 'gableR']));
    }
  }

  // Bjelker på tvers inne (som i snittet av hytta)
  {
    const b = new PartBuilder();
    const xs = type === 'hut' ? [0.2] : [-0.85, 1.35];
    for (const x of xs) {
      b.add(box([0.09, 0.1, D / 2 - t / 2], [x, H - 0.02, 0], 'beam', [0, 0, 0], { look: { kind: 'plank', seed: s() } }));
      b.add(box([0.07, R * 0.42, 0.07], [x, H + R * 0.42, 0], 'beam', [0, 0, 0], { look: { kind: 'plank', seed: s() } }));
    }
    parts.push(b.finish('beams', 'post', 'fixed', [...wallIds.front, ...wallIds.back]));
  }

  // Inventar
  const dims: Dims = { W, D, H, R, t };
  if (type === 'cottage') {
    furnishCottage(parts, lights, fires, smoke, dims, rng, s);
    yardCottage(parts, lights, dims, ground, wallIds, rng, s);
  } else furnishHut(parts, lights, dims, rng, s, wallIds.back);

  // --- Døra: henger i hengsler på venstre side av åpningen -------------------------------------
  const db = new PartBuilder();
  const dw = door.u1 - door.u0 - 0.2;
  const hinge = new THREE.Vector3(door.u0 + 0.1, 0.02, D / 2 - t / 2);
  const dz = hinge.z;
  const planks = 5;
  const archR = (door.u1 - door.u0) / 2 - 0.1;
  const spring = door.y1 - (door.u1 - door.u0) / 2;
  const uc = doorMid;
  const topAt = (u: number) => (door.arch ? spring + Math.sqrt(Math.max(0, archR * archR - (u - uc) ** 2)) - 0.012 : door.y1 - 0.03);
  for (let i = 0; i < planks; i++) {
    const ua = hinge.x + (i * dw) / planks + 0.003;
    const ub = hinge.x + ((i + 1) * dw) / planks - 0.003;
    const um = (ua + ub) / 2;
    const tint = i % 2 ? '#e4c9a2' : '#d2ae80';
    db.add(slabHull([[ua, 0.02], [ub, 0.02], [ub, topAt(ub)], [um, topAt(um)], [ua, topAt(ua)]], 0.06, dz, 'log', { tint }));
  }
  if (door.arch) {
    // Smijernshengsler med krøll, og en dørring
    for (const y of [0.42, 1.38]) {
      db.add(box([0.27, 0.026, 0.008], [hinge.x + 0.29, y, dz + 0.038], 'iron'));
      db.add(hull([[hinge.x + 0.55, y + 0.05, dz + 0.03], [hinge.x + 0.55, y - 0.05, dz + 0.03], [hinge.x + 0.64, y, dz + 0.03], [hinge.x + 0.55, y + 0.05, dz + 0.046], [hinge.x + 0.55, y - 0.05, dz + 0.046], [hinge.x + 0.64, y, dz + 0.046]], 'iron'));
      for (const sgn of [-1, 1]) db.add(ring(0.03, 0.007, [hinge.x + 0.2, y + sgn * 0.05, dz + 0.04], 'iron', [Math.PI / 2, 0, 0]));
      db.add(cyl(0.022, 0.07, [hinge.x + 0.01, y, dz + 0.035], 'iron'));
    }
    db.add(cyl(0.032, 0.012, [hinge.x + dw - 0.13, 1.02, dz + 0.04], 'iron', [Math.PI / 2, 0, 0]));
    db.add(ring(0.05, 0.009, [hinge.x + dw - 0.13, 0.97, dz + 0.055], 'iron', [Math.PI / 2, 0, 0]));
  } else {
    // Tverrslåer og en skråstiver (Z), og enkle jernbånd
    const dh = door.y1 - 0.06;
    for (const y of [0.35, dh - 0.35]) db.add(box([dw / 2 - 0.04, 0.06, 0.02], [hinge.x + dw / 2, hinge.y + y, dz - 0.05], 'beam', [0, 0, 0], { look: { kind: 'plank', seed: s() } }));
    db.add(box([dw / 2 - 0.04, 0.055, 0.02], [hinge.x + dw / 2, hinge.y + dh / 2, dz - 0.05], 'beam', [0, 0, Math.atan2(dh - 0.7, dw - 0.08)]));
    for (const y of [0.35, dh - 0.35]) db.add(box([0.2, 0.022, 0.008], [hinge.x + 0.2, y, dz + 0.038], 'iron'));
    db.add(ring(0.045, 0.008, [hinge.x + dw - 0.12, 0.95, dz + 0.05], 'iron', [Math.PI / 2, 0, 0]));
  }
  // Døra henger i veggfeltet med døråpningen
  const doorWall = wallIds.front.find((wid) => Math.abs(parts.find((p) => p.id === wid)!.origin.x - doorMid) < 0.3);
  parts.push(db.finish('door', 'door', 'kinematic', doorWall ? [doorWall] : [], hinge));
  doors.push({ part: 'door', openAngle: 1.7, centre: new THREE.Vector3(doorMid, 1, D / 2) });

  return { parts, doors, lights, fires, smoke, wallHeight: H, ridge: H + R };
}

/** Sprossevindu med karm, varmt glass, og (hvis `dressed`) åpne skodder og blomsterkasse. */
function addWindow(b: PartBuilder, frame: Frame, o: Opening, out: number, t: number, rng: Rng, s: () => number): void {
  const fw = 0.055;
  const ft = t / 2 + 0.025;
  const mid = (o.u0 + o.u1) / 2;
  const w = o.u1 - o.u0;
  const h = o.y1 - o.y0;
  const yc = (o.y0 + o.y1) / 2;
  const plank = (): Extra => ({ look: { kind: 'plank', seed: s() } });
  b.add(box([w / 2 + fw, fw, ft], [mid, o.y1 + fw * 0.5, 0], 'beam', [0, 0, 0], plank()), frame);
  for (const u of [o.u0 + fw, o.u1 - fw]) b.add(box([fw, h / 2, ft], [u, yc, 0], 'beam', [0, 0, 0], plank()), frame);
  // Karmbrettet stikker ut, men ikke inn i rommet
  const sillD = (t / 2 + 0.08) / 2;
  b.add(box([w / 2 + fw * 1.6, 0.032, sillD], [mid, o.y0 - 0.01, out * sillD], 'beam', [0, 0, 0], plank()), frame);
  // Glass og sprosser: tre ruter i bredden, to i høyden
  const wi = w - fw * 4;
  b.add(box([wi / 2, h / 2, 0.01], [mid, yc, 0], 'glassWarm'), frame);
  for (const k of [-1, 1]) b.add(box([0.016, h / 2, 0.026], [mid + (k * wi) / 6, yc, 0], 'beam'), frame);
  b.add(box([wi / 2, 0.016, 0.026], [mid, yc, 0], 'beam'), frame);
  if (!o.dressed) return;
  // Skodder, slått opp flatt mot veggen, med hjerte og tverrslåer
  const face = out * (LOG_R + 0.035);
  const sw = w / 2 + 0.02;
  for (const side of [-1, 1]) {
    const cu = side < 0 ? o.u0 - fw - sw / 2 - 0.015 : o.u1 + fw + sw / 2 + 0.015;
    const sh = h / 2 + 0.06;
    for (let i = 0; i < 3; i++) {
      const u = cu - sw / 2 + ((i + 0.5) * sw) / 3;
      b.add(box([sw / 6 - 0.004, sh, 0.02], [u, yc, face], 'beam', [0, 0, 0], plank()), frame);
    }
    for (const y of [yc - sh * 0.62, yc + sh * 0.62 - 0.05]) b.add(box([sw / 2 - 0.02, 0.035, 0.014], [cu, y, face + out * 0.03], 'beam'), frame);
    // Et lite hjerte skåret ut øverst
    const hy = yc + sh * 0.28;
    const hz = face + out * 0.021;
    for (const k of [-1, 1]) b.add(cyl(0.025, 0.004, [cu + k * 0.021, hy, hz], 'iron', [Math.PI / 2, 0, 0]), frame);
    b.add(slabHull([[cu - 0.044, hy - 0.006], [cu + 0.044, hy - 0.006], [cu, hy - 0.065]], 0.008, hz, 'iron'), frame);
  }
  // Blomsterkasse under karmen, med urter og små blomster
  const bz = out * (LOG_R + 0.1);
  const by = o.y0 - 0.15;
  b.add(box([w / 2 + 0.07, 0.085, 0.085], [mid, by, bz], 'beam', [0, 0, 0], plank()), frame);
  for (const k of [-1, 1]) b.add(box([0.03, 0.03, 0.06], [mid + k * (w / 2 - 0.05), by - 0.11, out * (LOG_R + 0.05)], 'beam'), frame);
  const herbs = 5;
  for (let i = 0; i < herbs; i++) {
    const u = mid - w / 2 + 0.04 + ((i + 0.5) * (w + 0.06)) / herbs + range(rng, -0.03, 0.03);
    b.add(box([range(rng, 0.07, 0.1), range(rng, 0.06, 0.09), 0.065], [u, by + 0.1, bz], 'herb', [0, range(rng, 0, 3), 0], { look: { kind: 'blob', seed: s() } }), frame);
  }
  for (let i = 0; i < 11; i++) {
    const u = mid - w / 2 + range(rng, 0, w + 0.1);
    b.add(box([0.04, 0.028, 0.04], [u, by + range(rng, 0.15, 0.22), bz + range(rng, -0.05, 0.05)], 'petal', [0, 0, 0], { look: { kind: 'blob', seed: s() }, tint: pick(rng, FLOWERS) }), frame);
  }
}

/** Karmen rundt døra: stolper, og for hovedhytta en buet overligger med fyll av tre i hjørnene. */
function addDoorFrame(b: PartBuilder, frame: Frame, o: Opening, t: number, s: () => number): void {
  const fw = 0.05;
  const ft = t / 2 + 0.03;
  const plank = (): Extra => ({ look: { kind: 'plank', seed: s() } });
  const uc = (o.u0 + o.u1) / 2;
  const ro = (o.u1 - o.u0) / 2;
  if (!o.arch) {
    b.add(box([ro + fw, fw, ft], [uc, o.y1 + fw * 0.5, 0], 'beam', [0, 0, 0], plank()), frame);
    for (const u of [o.u0 + fw, o.u1 - fw]) b.add(box([fw, (o.y1 - o.y0) / 2, ft], [u, (o.y0 + o.y1) / 2, 0], 'beam', [0, 0, 0], plank()), frame);
    return;
  }
  const spring = o.y1 - ro;
  for (const u of [o.u0 + fw, o.u1 - fw]) b.add(box([fw, spring / 2, ft], [u, spring / 2, 0], 'beam', [0, 0, 0], plank()), frame);
  // Buen: korte bjelkestykker rundt
  const n = 9;
  const rc = ro - fw;
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI - (i * Math.PI) / n;
    const a1 = Math.PI - ((i + 1) * Math.PI) / n;
    const am = (a0 + a1) / 2;
    const chord = 2 * rc * Math.sin(Math.PI / n / 2);
    b.add(box([chord / 2 + 0.012, fw, ft], [uc + Math.cos(am) * rc, spring + Math.sin(am) * rc, 0], 'beam', [0, 0, am - Math.PI / 2]), frame);
  }
  // Fyll av tre mellom buen og den firkantede åpningen
  const k = 5;
  for (const side of [-1, 1]) {
    for (let i = 0; i < k; i++) {
      const a0 = side < 0 ? Math.PI - (i * Math.PI) / 2 / k : (i * Math.PI) / 2 / k;
      const a1 = side < 0 ? Math.PI - ((i + 1) * Math.PI) / 2 / k : ((i + 1) * Math.PI) / 2 / k;
      const p0: [number, number] = [uc + Math.cos(a0) * ro, spring + Math.sin(a0) * ro];
      const p1: [number, number] = [uc + Math.cos(a1) * ro, spring + Math.sin(a1) * ro];
      if (o.y1 - Math.min(p0[1], p1[1]) < 0.015) continue;
      b.add(slabHull([p0, p1, [p1[0], o.y1 + 0.01], [p0[0], o.y1 + 0.01]], t - 0.04, 0, 'log', { tint: '#d9b98e' }), frame);
    }
  }
}

/** Torvtaket: bregner, markblomster og små oransje sopp langs kanten. */
function decorateTurf(
  b: PartBuilder,
  rng: Rng,
  s: () => number,
  r: { x0: number; x1: number; slope: number; at: (x: number, sl: number, lift: number) => Vec3; normal: THREE.Vector3; sz: number },
): void {
  const toNormal = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, r.normal);
  // Bregner: en vifte av blader som bøyer seg opp og ut
  const ferns = 1 + Math.floor(rng() * 2);
  for (let f = 0; f < ferns; f++) {
    const x = range(rng, r.x0 + 0.5, r.x1 - 0.5);
    const sl = range(rng, 0.5, r.slope - 0.6);
    const c = new THREE.Vector3(...r.at(x, sl, 0.2));
    const fronds = 7;
    for (let i = 0; i < fronds; i++) {
      const yaw = (i / fronds) * Math.PI * 2 + range(rng, -0.2, 0.2);
      const q = toNormal.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, yaw)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -range(rng, 0.45, 0.75)));
      const len = range(rng, 0.26, 0.36);
      const p = c.clone().add(new THREE.Vector3(0, 0, len * 0.9).applyQuaternion(q));
      b.add(box([0.06, 0.014, len], [p.x, p.y, p.z], 'herb', euler(q), { look: { kind: 'blob', seed: s() }, tint: '#9ccf6a' }));
    }
  }
  // Markblomster
  for (let i = 0; i < 14; i++) {
    const p = r.at(range(rng, r.x0 + 0.2, r.x1 - 0.2), range(rng, 0.3, r.slope - 0.25), 0.22);
    b.add(box([0.045, 0.03, 0.045], p, 'petal', [0, 0, 0], { look: { kind: 'blob', seed: s() }, tint: pick(rng, FLOWERS) }));
  }
  // Små oransje hattesopper langs takkanten
  const shrooms = 4;
  for (let i = 0; i < shrooms; i++) {
    const x = range(rng, r.x0 + 0.25, r.x1 - 0.25);
    const base = new THREE.Vector3(...r.at(x, r.slope - range(rng, 0.15, 0.35), 0.19));
    const sc = range(rng, 1.15, 1.6);
    b.add(cyl(0.016 * sc, 0.035 * sc, [base.x, base.y + 0.03 * sc, base.z], 'petal', [range(rng, -0.15, 0.15), 0, range(rng, -0.15, 0.15)], { tint: '#efe2c4' }));
    const capY = base.y + 0.07 * sc;
    const cr = 0.05 * sc;
    const pts: Vec3[] = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      pts.push([base.x + Math.cos(a) * cr, capY, base.z + Math.sin(a) * cr]);
      pts.push([base.x + Math.cos(a) * cr * 0.6, capY + cr * 0.55, base.z + Math.sin(a) * cr * 0.6]);
    }
    pts.push([base.x, capY + cr * 0.75, base.z]);
    b.add(hull(pts, 'petal', { tint: i % 2 ? '#e0742e' : '#d9622a' }));
  }
}

interface Dims {
  W: number;
  D: number;
  H: number;
  R: number;
  t: number;
}

function table(b: PartBuilder, s: () => number, x: number, z: number, w: number, d: number, h: number): void {
  // Tykk bordplate av to planker
  for (const k of [-1, 1]) b.add(box([w / 2, 0.035, d / 4 - 0.004], [x, h - 0.035, z + (k * d) / 4], 'log', [0, 0, 0], { look: { kind: 'plank', seed: s() }, tint: '#e2c39a' }));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) b.add(box([0.04, (h - 0.07) / 2, 0.04], [x + sx * (w / 2 - 0.09), (h - 0.07) / 2, z + sz * (d / 2 - 0.09)], 'beam', [0, 0, 0], { look: { kind: 'plank', seed: s() } }));
  }
  for (const sz of [-1, 1]) b.add(box([w / 2 - 0.12, 0.03, 0.02], [x, h - 0.12, z + sz * (d / 2 - 0.09)], 'beam'));
}

function stool(b: PartBuilder, x: number, z: number): void {
  b.add(cyl(0.18, 0.035, [x, 0.45, z], 'log', [0, 0, 0], { tint: '#e6c79c' }));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add(box([0.024, 0.21, 0.024], [x + Math.cos(a) * 0.115, 0.21, z + Math.sin(a) * 0.115], 'beam', [Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14]));
  }
}

/** En seng langs x (rot = 0) eller langs z, med rutete lappeteppe og pute. */
function bed(b: PartBuilder, s: () => number, x: number, z: number, len: number, wid: number, alongZ: boolean): void {
  const hl = len / 2;
  const hw = wid / 2;
  const half = (a: number, c: number, h: number): Vec3 => (alongZ ? [c, h, a] : [a, h, c]);
  const p = (a: number, y: number, c: number): Vec3 => (alongZ ? [x + c, y, z + a] : [x + a, y, z + c]);
  const plank = (): Extra => ({ look: { kind: 'plank', seed: s() } });
  // Ramme, hjørnestolper med knotter, hode- og fotgavl
  b.add(box(half(hl, hw, 0.07), p(0, 0.3, 0), 'beam', [0, 0, 0], plank()));
  for (const a of [-1, 1]) {
    for (const c of [-1, 1]) {
      const tall = a < 0 ? 0.48 : 0.34;
      b.add(box(half(0.045, 0.045, tall), p(a * (hl - 0.045), tall, c * (hw - 0.045)), 'beam', [0, 0, 0], plank()));
      b.add(box(half(0.05, 0.05, 0.03), p(a * (hl - 0.045), tall * 2 + 0.02, c * (hw - 0.045)), 'beam'));
    }
  }
  b.add(box(half(0.03, hw - 0.06, 0.24), p(-hl + 0.045, 0.66, 0), 'log', [0, 0, 0], { look: { kind: 'plank', seed: s() }, tint: '#d8b486' }));
  b.add(box(half(0.03, hw - 0.06, 0.13), p(hl - 0.045, 0.5, 0), 'log', [0, 0, 0], { look: { kind: 'plank', seed: s() }, tint: '#d8b486' }));
  // Madrass og laken
  b.add(box(half(hl - 0.08, hw - 0.05, 0.07), p(0.0, 0.44, 0), 'petal', [0, 0, 0], { tint: '#efe4cc' }));
  // Lappeteppet: ruter i to grønne toner og litt krem
  const nA = 4;
  const nC = 3;
  const qa0 = -hl * 0.28;
  const qa1 = hl - 0.08;
  for (let i = 0; i < nA; i++) {
    for (let j = 0; j < nC; j++) {
      const a = qa0 + ((i + 0.5) * (qa1 - qa0)) / nA;
      const c = -hw + 0.03 + ((j + 0.5) * (wid - 0.06)) / nC;
      const tint = (i + j) % 2 ? '#4d7838' : (i * 3 + j) % 5 === 2 ? '#e3d6b4' : '#649448';
      b.add(box(half((qa1 - qa0) / nA / 2 - 0.004, (wid - 0.06) / nC / 2 - 0.004, 0.03), p(a, 0.535, c), 'petal', [0, 0, 0], { tint }));
    }
  }
  // Teppet henger litt ned på sidene
  for (const c of [-1, 1]) b.add(box(half((qa1 - qa0) / 2, 0.012, 0.1), p((qa0 + qa1) / 2, 0.46, c * (hw - 0.03)), 'petal', [0, 0, 0], { tint: '#4d7838' }));
  // Brettet laken og en myk pute
  b.add(box(half(0.06, hw - 0.04, 0.035), p(qa0 - 0.04, 0.53, 0), 'petal', [0, 0, 0], { tint: '#f4ecd8' }));
  b.add(box(half(0.15, hw * 0.62, 0.065), p(-hl + 0.26, 0.56, 0), 'petal', [0, 0, 0], { look: { kind: 'blob', seed: s() }, tint: '#fbf3e0' }));
}

/** Messinglykt med glass og en liten flamme. */
function lantern(b: PartBuilder, x: number, y: number, z: number, scale = 1): void {
  const k = scale;
  b.add(cyl(0.085 * k, 0.014 * k, [x, y + 0.014 * k, z], 'brass'));
  b.add(cyl(0.065 * k, 0.1 * k, [x, y + 0.13 * k, z], 'glassWarm'));
  b.add(box([0.018 * k, 0.04 * k, 0.018 * k], [x, y + 0.1 * k, z], 'ember'));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    b.add(box([0.009 * k, 0.11 * k, 0.009 * k], [x + Math.cos(a) * 0.07 * k, y + 0.13 * k, z + Math.sin(a) * 0.07 * k], 'brass'));
  }
  b.add(cyl(0.08 * k, 0.016 * k, [x, y + 0.245 * k, z], 'brass'));
  b.add(hull([[x - 0.06 * k, y + 0.26 * k, z - 0.06 * k], [x + 0.06 * k, y + 0.26 * k, z - 0.06 * k], [x - 0.06 * k, y + 0.26 * k, z + 0.06 * k], [x + 0.06 * k, y + 0.26 * k, z + 0.06 * k], [x, y + 0.33 * k, z]], 'brass'));
  b.add(ring(0.032 * k, 0.007 * k, [x, y + 0.37 * k, z], 'brass', [Math.PI / 2, 0, 0]));
}

/** En rundbunnet flaske med lysende brygg, hals og kork. */
function flask(b: PartBuilder, x: number, y: number, z: number, r: number, mat: PieceMaterial): void {
  const pts: Vec3[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    for (const [yy, rr] of [[0.15, 0.7], [0.5, 1], [0.85, 0.75], [1.05, 0.3]] as const) pts.push([x + Math.cos(a) * r * rr, y + r * yy * 1.4, z + Math.sin(a) * r * rr]);
  }
  b.add(hull(pts, mat));
  b.add(cyl(r * 0.28, r * 0.35, [x, y + r * 1.75, z], 'glass'));
  b.add(cyl(r * 0.3, r * 0.15, [x, y + r * 2.15, z], 'log', [0, 0, 0], { tint: '#c79a6a' }));
}

function furnishCottage(parts: PartPlan[], lights: LightPlan[], fires: THREE.Vector3[], smoke: BuildingPlan['smoke'], d: Dims, rng: Rng, s: () => number): void {
  const { W, D, H, R, t } = d;
  const inX = W / 2 - t;
  const inZ = D / 2 - t;
  // --- Peis og pipe mot venstre gavl ---------------------------------------------------
  const hx = 0.42;
  const hz = 0.64;
  const cx = -inX + hx;
  const front = cx + hx;
  const fire = new PartBuilder();
  const mas = (a: number): Extra => ({ look: { kind: 'masonry', seed: s(), a } });
  const cheekH = 0.78;
  // Bakvegg og sidevanger rundt ildstedet
  fire.add(box([0.11, (H - 0.02) / 2, hz], [cx - hx + 0.11, H / 2, 0], 'masonry', [0, 0, 0], mas(1)));
  for (const sd of [-1, 1]) fire.add(box([hx - 0.11, cheekH / 2, 0.15], [cx + 0.11, cheekH / 2, sd * (hz - 0.15)], 'masonry', [0, 0, 0], mas(1 | (sd > 0 ? 4 : 8))));
  // Rund steinbue over åpningen
  const archR = hz - 0.3 + 0.06;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = Math.PI - ((i + 0.5) * Math.PI) / n;
    const chord = 2 * (archR + 0.08) * Math.sin(Math.PI / n / 2);
    fire.add(box([0.12, 0.085, chord / 2 + 0.01], [front - 0.12, cheekH + Math.sin(a) * (archR + 0.08), Math.cos(a) * (archR + 0.08)], 'masonry', [a - Math.PI / 2, 0, 0], { look: { kind: 'pebble', seed: s(), a: 0 } }));
  }
  // Brystet over buen og opp til taket
  const breastY0 = cheekH + archR + 0.12;
  fire.add(box([hx - 0.12, (breastY0 - cheekH) / 2 + 0.06, hz - 0.3], [cx - 0.08, (cheekH + breastY0) / 2, 0], 'stoneDark'));
  fire.add(box([hx, (H - breastY0) / 2, hz], [cx, (H + breastY0) / 2, 0], 'masonry', [0, 0, 0], mas(1 | 4 | 8)));
  // Tykk mørk peishylle
  fire.add(box([0.13, 0.065, hz + 0.14], [front + 0.04, breastY0 + 0.02, 0], 'beam', [0, 0, 0], { look: { kind: 'plank', seed: s() } }));
  // Helle foran, glør og kubber
  fire.add(box([0.3, 0.025, hz + 0.06], [front + 0.28, 0.025, 0], 'stone', [0, 0, 0], { look: { kind: 'pebble', seed: s(), a: 0 } }));
  fire.add(box([0.2, 0.025, 0.28], [cx + 0.08, 0.04, 0], 'ember'));
  for (const sd of [-1, 1]) fire.add(cyl(0.06, 0.22, [cx + 0.08, 0.1, sd * 0.09], 'log', [Math.PI / 2, 0.35 * sd, 0], { look: { kind: 'log', seed: s(), a: 3 }, tint: '#6a4a34' }));
  fire.add(cyl(0.055, 0.2, [cx + 0.1, 0.2, 0], 'log', [0, 0, Math.PI / 2 + 0.15], { look: { kind: 'log', seed: s(), a: 3 }, tint: '#5a3e2c' }));
  // Ved ved siden av peisen
  for (const [i, [yy, zz]] of [[0.07, 0], [0.07, 0.15], [0.07, 0.3], [0.2, 0.075], [0.2, 0.225], [0.33, 0.15]].entries()) {
    fire.add(cyl(0.068, 0.24, [front + 0.24, yy, hz + 0.24 + zz], 'log', [0, 0, Math.PI / 2], { look: { kind: 'log', seed: s() + i, a: 3 } }));
  }
  parts.push(fire.finish('hearth', 'chimney', 'fixed', ['foundation']));
  fires.push(new THREE.Vector3(cx + 0.08, 0.18, 0));
  lights.push({ at: new THREE.Vector3(front + 0.3, 0.5, 0), color: '#ff8a3a', intensity: 7, distance: 7, flicker: 0.35 });

  // Pipa gjennom taket: smalner av, med helle og mose på toppen
  const chim = new PartBuilder();
  const top = H + R + 0.75;
  const ccx = cx - 0.04;
  const segs = 3;
  for (let i = 0; i < segs; i++) {
    const y0 = H + ((top - H) * i) / segs;
    const y1 = H + ((top - H) * (i + 1)) / segs;
    const sh = i === 0 ? 0 : 0.05;
    chim.add(box([0.34 - sh, (y1 - y0) / 2, 0.42 - sh], [ccx, (y0 + y1) / 2, 0], 'masonry', [0, 0, 0], mas(15)));
  }
  chim.add(box([0.38, 0.05, 0.46], [ccx, top + 0.05, 0], 'stone', [0, 0, 0], { look: { kind: 'pebble', seed: s(), a: 0.8 } }));
  chim.add(box([0.24, 0.07, 0.3], [ccx, top + 0.16, 0], 'masonry', [0, 0, 0], mas(15 | 16)));
  for (const sd of [-1, 1]) chim.add(box([0.2, 0.05, 0.16], [ccx + 0.05, top + 0.12, sd * 0.3], 'turf', [0, range(rng, 0, 3), 0], { look: { kind: 'blob', seed: s() } }));
  parts.push(chim.finish('chimney', 'chimney', 'fixed', ['hearth']));
  smoke.push({ at: new THREE.Vector3(ccx, top + 0.3, 0), part: 'chimney' });

  // --- Bord med tre krakker og en lykt -----------------------------------------------
  const tb = new PartBuilder();
  table(tb, s, -0.3, 0.2, 1.2, 0.76, 0.78);
  parts.push(tb.finish('table', 'table', 'dynamic'));
  for (const [i, [x, z]] of [[-1.1, 0.3], [0.5, 0.05], [-0.3, 0.95]].entries()) {
    const sb = new PartBuilder();
    stool(sb, x, z);
    parts.push(sb.finish(`stool${i}`, 'stool', 'dynamic'));
  }
  const lb = new PartBuilder();
  lantern(lb, -0.4, 0.785, 0.12);
  parts.push(lb.finish('lantern', 'lantern', 'dynamic'));
  lights.push({ part: 'lantern', at: new THREE.Vector3(-0.4, 0.98, 0.12), color: '#ffc27a', intensity: 6, distance: 8, flicker: 0.08 });

  // --- Seng bak til høyre ---------------------------------------------------------
  const bb = new PartBuilder();
  bed(bb, s, inX - 0.97, -inZ + 0.52, 1.9, 0.98, false);
  parts.push(bb.finish('bed', 'bed', 'dynamic'));

  // --- Bokhylle med fargerike bøker og lysende brygg ----------------------------------------
  const sh = new PartBuilder();
  const sx = 0.25;
  const sz = -inZ + 0.18;
  const sw = 0.44;
  const shH = 1.95;
  const plank = (): Extra => ({ look: { kind: 'plank', seed: s() } });
  for (const k of [-1, 1]) sh.add(box([0.028, shH / 2, 0.16], [sx + k * sw, shH / 2, sz], 'beam', [0, 0, 0], plank()));
  const levels = [0.06, 0.5, 0.92, 1.34, 1.92];
  for (const y of levels) sh.add(box([sw + 0.03, 0.02, 0.165], [sx, y, sz], 'beam', [0, 0, 0], plank()));
  sh.add(box([sw, shH / 2, 0.01], [sx, shH / 2, sz - 0.15], 'beam'));
  for (let l = 0; l < 4; l++) {
    const y = levels[l]! + 0.02;
    const room = levels[l + 1]! - y - 0.04;
    let bx = sx - sw + 0.04;
    // Én hylle har flasker til høyre, de andre er fulle av bøker
    const potions = l === 1 || l === 3;
    const stop = potions ? sx + 0.02 : sx + sw - 0.05;
    while (bx < stop) {
      if (rng() < 0.12 && bx < stop - 0.2) {
        // En liten stabel liggende bøker
        let yy = y;
        for (let k = 0; k < 3; k++) {
          const hh = range(rng, 0.022, 0.035);
          sh.add(box([0.09, hh / 2, 0.075], [bx + 0.1, yy + hh / 2, sz + 0.01], 'petal', [0, range(rng, -0.15, 0.15), 0], { tint: pick(rng, BOOKS) }));
          yy += hh;
        }
        bx += 0.22;
        continue;
      }
      const w = range(rng, 0.032, 0.058);
      const h = Math.min(room, range(rng, 0.2, 0.3));
      const lean = rng() < 0.15 ? range(rng, 0.12, 0.25) : range(rng, -0.03, 0.03);
      sh.add(box([w / 2, h / 2, range(rng, 0.075, 0.1)], [bx + w / 2 + Math.max(0, lean) * h * 0.5, y + (h / 2) * Math.cos(lean), sz + 0.01], 'petal', [0, 0, -lean], { tint: pick(rng, BOOKS) }));
      bx += w + (lean > 0.1 ? h * Math.sin(lean) : 0.004);
    }
    if (potions) {
      const mats: PieceMaterial[] = l === 1 ? ['potionCyan', 'potion', 'potionGreen'] : ['potionGreen', 'potionCyan', 'potion'];
      mats.forEach((m, i) => flask(sh, sx + 0.08 + i * 0.12, y, sz + 0.02, range(rng, 0.045, 0.06), m));
    }
  }
  // Krukker og en skål på toppen
  for (let i = 0; i < 3; i++) sh.add(cyl(0.065, 0.06, [sx - 0.27 + i * 0.26, levels[4]! + 0.08, sz], i === 1 ? 'brass' : 'stoneDark'));
  parts.push(sh.finish('shelf', 'shelf', 'dynamic'));
  // Et svakt magisk skjær fra bryggene
  lights.push({ part: 'shelf', at: new THREE.Vector3(sx + 0.2, 1.15, sz + 0.25), color: '#8fe7ff', intensity: 1.6, distance: 3.2, flicker: 0.04 });

  // Tønne inne ved døra
  const br = new PartBuilder();
  for (const p of barrelPieces()) br.add({ ...p, pos: [p.pos[0] + inX - 0.45, p.pos[1] + BARREL.halfHeight + 0.01, p.pos[2] + inZ - 0.45] } as PieceSpec);
  parts.push(br.finish('barrel', 'barrel', 'dynamic'));
}

/** Ute ved hovedhytta: lykt ved døra, vedstabel og en eiketønne. */
function yardCottage(parts: PartPlan[], lights: LightPlan[], d: Dims, ground: (x: number, z: number) => number, wallIds: Record<string, string[]>, rng: Rng, s: () => number): void {
  const { W, D } = d;
  const face = D / 2 + 0.02;
  // Hengende messinglykt på en bjelke til høyre for døra
  const lb = new PartBuilder();
  const lx = 1.78;
  const ly = 2.12;
  lb.add(box([0.05, 0.05, 0.22], [lx, ly, face + 0.2], 'beam', [0, 0, 0], { look: { kind: 'plank', seed: s() } }));
  lb.add(box([0.03, 0.15, 0.03], [lx, ly - 0.12, face + 0.08], 'beam', [Math.PI / 4, 0, 0]));
  lb.add(ring(0.025, 0.006, [lx, ly - 0.08, face + 0.36], 'iron'));
  lb.add(ring(0.025, 0.006, [lx, ly - 0.13, face + 0.36], 'iron', [0, Math.PI / 2, Math.PI / 2]));
  lantern(lb, lx, ly - 0.62, face + 0.36, 1.35);
  const nearDoor = wallIds.front.find((wid) => {
    const p = parts.find((pp) => pp.id === wid)!;
    return p.origin.x > lx - 0.8 && p.origin.x < lx + 0.8;
  });
  parts.push(lb.finish('porchLamp', 'lantern', 'fixed', nearDoor ? [nearDoor] : [...wallIds.front]));
  lights.push({ part: 'porchLamp', at: new THREE.Vector3(lx, ly - 0.38, face + 0.36), color: '#ffc46e', intensity: 4.5, distance: 7, flicker: 0.07 });

  // Vedstabel: kubber med endeveden ut
  const wb = new PartBuilder();
  const wx = 2.42;
  const wz = face + 0.42;
  const gy = ground(wx, wz);
  const rows = [4, 3, 2];
  rows.forEach((count, r) => {
    for (let i = 0; i < count; i++) {
      const x = wx + (i - (count - 1) / 2) * 0.19 + range(rng, -0.01, 0.01);
      const y = gy + 0.09 + r * 0.16;
      wb.add(cyl(range(rng, 0.08, 0.095), 0.27, [x, y, wz], 'log', [Math.PI / 2, range(rng, -0.08, 0.08), 0], { look: { kind: 'log', seed: s(), a: 3 } }));
    }
  });
  parts.push(wb.finish('yardWood', 'woodpile', 'dynamic'));

  // Eiketønne ved hjørnet
  const tb = new PartBuilder();
  const tx = W / 2 + 0.2;
  const tz = face + 0.72;
  const ty = ground(tx, tz);
  for (const p of barrelPieces()) tb.add({ ...p, pos: [p.pos[0] + tx, p.pos[1] + BARREL.halfHeight + ty + 0.02, p.pos[2] + tz] } as PieceSpec);
  parts.push(tb.finish('yardBarrel', 'barrel', 'dynamic'));
}

function furnishHut(parts: PartPlan[], lights: LightPlan[], d: Dims, rng: Rng, s: () => number, backWall: string[]): void {
  const { W, D, t } = d;
  const inX = W / 2 - t;
  const inZ = D / 2 - t;
  // Smal seng langs venstre vegg
  const bb = new PartBuilder();
  bed(bb, s, -inX + 0.45, -0.2, 1.85, 0.8, true);
  parts.push(bb.finish('bed', 'bed', 'dynamic'));
  // Lite bord og en krakk bak til høyre
  const tb = new PartBuilder();
  table(tb, s, inX - 0.45, -inZ + 0.42, 0.75, 0.6, 0.72);
  parts.push(tb.finish('table', 'table', 'dynamic'));
  const sb = new PartBuilder();
  stool(sb, inX - 1.2, -inZ + 0.8);
  parts.push(sb.finish('stool0', 'stool', 'dynamic'));
  const lb = new PartBuilder();
  lantern(lb, inX - 0.35, 0.725, -inZ + 0.35);
  parts.push(lb.finish('lantern', 'lantern', 'dynamic'));
  lights.push({ part: 'lantern', at: new THREE.Vector3(inX - 0.35, 0.92, -inZ + 0.35), color: '#ffc27a', intensity: 6, distance: 7, flicker: 0.08 });
  // Hylle med krukker og en flaske over bordet
  const sh = new PartBuilder();
  const sz = -inZ + 0.12;
  const shx = -0.45;
  sh.add(box([0.45, 0.022, 0.11], [shx, 1.45, sz], 'beam', [0, 0, 0], { look: { kind: 'plank', seed: s() } }));
  for (const k of [-1, 1]) sh.add(box([0.02, 0.08, 0.1], [shx + k * 0.38, 1.37, sz], 'beam'));
  for (let i = 0; i < 4; i++) {
    const r = range(rng, 0.045, 0.07);
    if (i === 2) flask(sh, shx - 0.3 + i * 0.2, 1.472, sz, 0.05, 'potionGreen');
    else sh.add(cyl(r, r * 1.3, [shx - 0.3 + i * 0.2, 1.472 + r * 1.3, sz], i % 2 ? 'stoneDark' : 'log', [0, 0, 0], i % 2 ? {} : { tint: '#c98a5a' }));
  }
  // Hylla henger på veggen, og faller ned hvis veggen blir borte
  parts.push(sh.finish('shelf', 'shelf', 'fixed', backWall));
}

/** Tilfeldig frø per hus, så hvert hus ser litt forskjellig ut. */
export function buildingSeed(x: number, z: number): number {
  return Math.floor(Math.abs(x * 73.1 + z * 19.7)) + 11;
}
