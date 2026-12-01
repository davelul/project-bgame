/**
 * Tegningene til husene: hvilke deler (veggfelt, gavler, takflater, gulv,
 * mur, pipe, dør og møbler) et hus består av, og hvilke biter hver del er
 * bygget av. Hver del blir en egen ting i spillet som kan knuses for seg.
 *
 * Alt er i husets eget koordinatsystem: origo midt på gulvet, x langs
 * bredden, z langs dybden, og døra i fronten (+z). Ren geometri, så den
 * kan testes.
 */
import * as THREE from 'three';
import { createRng, range, type Rng } from '../../core/random';
import type { DestructibleKind } from '../destruction/damage';
import { barrelPieces, BARREL, type PieceMaterial, type PieceSpec } from '../destruction/pieces';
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
}

interface Style {
  logs: boolean;
  width: number;
  depth: number;
  height: number;
  /** Veggtykkelse (m). */
  thick: number;
  pitch: number;
  roof: [PieceMaterial, PieceMaterial];
  /** Hvor høyt gulvet ligger over det laveste punktet av bakken under huset (m). */
  below: number;
  /** Hvor høyt gulvet er over bakken ved døra (m). */
  step: number;
}

const BOARD = 0.25;
const LOG_R = 0.15;
const LOG_STEP = 0.27;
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
  add(spec: PieceSpec, frame?: { at: THREE.Vector3; yaw: number }): void {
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

const box = (half: [number, number, number], pos: [number, number, number], material: PieceMaterial, rot: [number, number, number] = [0, 0, 0]): PieceSpec => ({
  shape: 'box', half, pos, rot, material,
});

/** En liggende stokk langs x. */
const log = (u0: number, u1: number, y: number, material: PieceMaterial): PieceSpec => ({
  shape: 'cylinder', radius: LOG_R, halfHeight: (u1 - u0) / 2, pos: [(u0 + u1) / 2, y, 0], rot: [0, 0, Math.PI / 2], material,
});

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

/** Bygger ett hus eller én hytte. `below` = hvor langt ned muren må gå. `step` = høyden opp til gulvet ved døra. */
export function planBuilding(type: BuildingType, width: number, depth: number, below: number, step: number, seed = 1): BuildingPlan {
  const rng = createRng(seed);
  const style: Style =
    type === 'hut'
      ? { logs: true, width, depth, height: 2.25, thick: 0.3, pitch: (40 * Math.PI) / 180, roof: ['moss', 'mossDark'], below, step }
      : { logs: false, width, depth, height: 2.5, thick: 0.16, pitch: (35 * Math.PI) / 180, roof: ['roof', 'roofDark'], below, step };
  const W = style.width;
  const D = style.depth;
  const H = style.height;
  const t = style.thick;
  const R = (D / 2) * Math.tan(style.pitch);
  const parts: PartPlan[] = [];
  const doors: DoorPlan[] = [];
  const lights: LightPlan[] = [];
  const fires: THREE.Vector3[] = [];

  // Hvor åpningene er
  const door: Opening = type === 'hut' ? { kind: 'door', u0: -0.5, u1: 0.45, y0: 0, y1: 1.95 } : { kind: 'door', u0: 0.5, u1: 1.45, y0: 0, y1: 2.0 };
  const win = (u0: number, u1: number): Opening => ({ kind: 'window', u0, u1, y0: 0.95, y1: 1.75 });
  const walls: { id: string; at: THREE.Vector3; yaw: number; len: number; openings: Opening[]; side: boolean }[] =
    type === 'hut'
      ? [
          { id: 'front', at: new THREE.Vector3(0, 0, D / 2 - t / 2), yaw: 0, len: W, openings: [door], side: false },
          { id: 'back', at: new THREE.Vector3(0, 0, -(D / 2 - t / 2)), yaw: 0, len: W, openings: [win(0.3, 1.05)], side: false },
          { id: 'right', at: new THREE.Vector3(W / 2 - t / 2, 0, 0), yaw: -Math.PI / 2, len: D, openings: [win(-0.4, 0.4)], side: true },
          { id: 'left', at: new THREE.Vector3(-(W / 2 - t / 2), 0, 0), yaw: -Math.PI / 2, len: D, openings: [], side: true },
        ]
      : [
          { id: 'front', at: new THREE.Vector3(0, 0, D / 2 - t / 2), yaw: 0, len: W, openings: [win(-1.95, -0.95), door], side: false },
          { id: 'back', at: new THREE.Vector3(0, 0, -(D / 2 - t / 2)), yaw: 0, len: W, openings: [win(-1.2, -0.25), win(1.15, 2.1)], side: false },
          { id: 'right', at: new THREE.Vector3(W / 2 - t / 2, 0, 0), yaw: -Math.PI / 2, len: D - 2 * t, openings: [win(-0.5, 0.5)], side: true },
          { id: 'left', at: new THREE.Vector3(-(W / 2 - t / 2), 0, 0), yaw: -Math.PI / 2, len: D - 2 * t, openings: [], side: true },
        ];

  // Mur og gulv
  const base = new PartBuilder();
  const top = -0.1;
  const bottom = -style.below - 0.3;
  // Fyll under gulvet
  base.add(box([W / 2 - 0.12, (top - bottom) / 2, D / 2 - 0.12], [0, (top + bottom) / 2, 0], 'stoneDark'));
  // Steiner rundt kanten, litt ujevne
  for (const [axis, sideLen] of [['x', W], ['z', D]] as const) {
    for (const s of [-1, 1]) {
      const n = Math.max(2, Math.round(sideLen / 0.55));
      for (let i = 0; i < n; i++) {
        const a = -sideLen / 2 + ((i + 0.5) * sideLen) / n;
        const len = sideLen / n / 2 - 0.01;
        const depthOut = range(rng, 0.13, 0.19);
        const h = (top - bottom) / 2 + range(rng, -0.03, 0.02);
        const y = (top + bottom) / 2 + range(rng, -0.02, 0.02);
        const mat: PieceMaterial = rng() < 0.6 ? 'stone' : 'stoneDark';
        if (axis === 'x') base.add(box([len, h, depthOut], [a, y, s * (D / 2 - depthOut + 0.04)], mat));
        else base.add(box([depthOut, h, len], [s * (W / 2 - depthOut + 0.04), y, a], mat));
      }
    }
  }
  // Trappestein foran døra
  const doorMid = (door.u0 + door.u1) / 2;
  if (style.step > 0.12) {
    const stepTop = -style.step / 2;
    base.add(box([0.6, (stepTop - bottom) / 2, 0.28], [doorMid, (stepTop + bottom) / 2, D / 2 + 0.26], 'stone'));
  }
  parts.push(base.finish('foundation', 'foundation', 'fixed'));

  const floor = new PartBuilder();
  // Gulvplankene går inn under veggene, så det ikke blir sprekker langs kanten
  const inD = D - 0.1;
  const boards = Math.ceil(inD / 0.3);
  for (let i = 0; i < boards; i++) {
    const z0 = -inD / 2 + (i * inD) / boards;
    const z1 = -inD / 2 + ((i + 1) * inD) / boards;
    floor.add(box([W / 2 - 0.02, 0.05, (z1 - z0) / 2 - 0.004], [0, -0.05, (z0 + z1) / 2], i % 3 === 1 ? 'woodLight' : 'wood'));
  }
  // Et teppe midt i rommet
  floor.add(box([type === 'hut' ? 0.7 : 1.0, 0.008, type === 'hut' ? 0.5 : 0.7], [type === 'hut' ? 0.2 : -0.3, 0.008, type === 'hut' ? 0.1 : 0.2], 'cloth'));
  floor.add(box([type === 'hut' ? 0.6 : 0.9, 0.01, type === 'hut' ? 0.4 : 0.6], [type === 'hut' ? 0.2 : -0.3, 0.012, type === 'hut' ? 0.1 : 0.2], 'linen'));
  parts.push(floor.finish('floor', 'floor', 'fixed', ['foundation']));

  // Veggene, felt for felt
  const wallIds: Record<string, string[]> = { front: [], back: [], right: [], left: [] };
  for (const w of walls) {
    const frame = { at: w.at, yaw: w.yaw };
    // Tømmerstokkene stikker ut forbi hjørnene, og sidene ligger et halvt lag høyere
    const ext = style.logs ? 0.22 : 0;
    const spans = wallSpans(w.len, w.openings, -w.len / 2 - ext, w.len / 2 + ext);
    spans.forEach((sp, si) => {
      const b = new PartBuilder();
      const rows = style.logs ? Math.ceil(H / LOG_STEP) : Math.ceil(H / BOARD);
      for (let r = 0; r < rows; r++) {
        let y0: number;
        let y1: number;
        if (style.logs) {
          const yc = LOG_R + r * LOG_STEP + (w.side ? LOG_STEP / 2 : 0);
          if (yc > H) continue;
          y0 = yc - LOG_R;
          y1 = yc + LOG_R;
        } else {
          y0 = r * BOARD;
          y1 = Math.min(H, (r + 1) * BOARD);
        }
        const o = sp.opening;
        const pieces: [number, number][] = [];
        if (!o) pieces.push([y0, y1]);
        else {
          if (y0 < o.y0) pieces.push([y0, Math.min(y1, o.y0)]);
          if (y1 > o.y1) pieces.push([Math.max(y0, o.y1), y1]);
        }
        for (const [a, c] of pieces) {
          if (c - a < 0.04) continue;
          const mat: PieceMaterial = style.logs ? (r % 2 ? 'woodDark' : 'wood') : r % 4 === 3 ? 'woodDark' : r % 2 ? 'woodLight' : 'wood';
          if (style.logs && c - a > LOG_R * 1.5) b.add(log(sp.u0, sp.u1, (a + c) / 2, mat), frame);
          else b.add(box([(sp.u1 - sp.u0) / 2 - 0.003, (c - a) / 2 - 0.004, t / 2], [(sp.u0 + sp.u1) / 2, (a + c) / 2, 0], mat), frame);
        }
      }
      const o = sp.opening;
      if (o) {
        // Karm rundt åpningen
        const fw = 0.05;
        const ft = t / 2 + 0.02;
        b.add(box([(o.u1 - o.u0) / 2 + fw, fw, ft], [(o.u0 + o.u1) / 2, o.y1 + fw, 0], 'woodDark'), frame);
        for (const u of [o.u0 + fw, o.u1 - fw]) b.add(box([fw, (o.y1 - o.y0) / 2, ft], [u, (o.y0 + o.y1) / 2, 0], 'woodDark'), frame);
        if (o.kind === 'window') {
          b.add(box([(o.u1 - o.u0) / 2 + fw * 1.5, fw * 0.8, ft + 0.05], [(o.u0 + o.u1) / 2, o.y0 - fw * 0.5, 0.04], 'woodDark'), frame);
          // Glass og sprosser i kryss
          b.add(box([(o.u1 - o.u0) / 2 - fw * 2, (o.y1 - o.y0) / 2, 0.012], [(o.u0 + o.u1) / 2, (o.y0 + o.y1) / 2, 0], 'glass'), frame);
          b.add(box([0.022, (o.y1 - o.y0) / 2, 0.03], [(o.u0 + o.u1) / 2, (o.y0 + o.y1) / 2, 0], 'woodDark'), frame);
          b.add(box([(o.u1 - o.u0) / 2 - fw * 2, 0.022, 0.03], [(o.u0 + o.u1) / 2, (o.y0 + o.y1) / 2, 0], 'woodDark'), frame);
        }
      }
      if (b.empty) return;
      const id = `${w.id}${si}`;
      wallIds[w.id].push(id);
      parts.push(b.finish(id, style.logs ? 'logWall' : 'wall', 'fixed', ['foundation']));
    });
  }

  // Hjørnestolper (huset)
  const posts: string[] = [];
  if (!style.logs) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const b = new PartBuilder();
        b.add(box([0.12, H / 2, 0.12], [sx * (W / 2 - 0.1), H / 2, sz * (D / 2 - 0.1)], 'woodDark'));
        const id = `post${sx}${sz}`;
        posts.push(id);
        parts.push(b.finish(id, 'post', 'fixed', ['foundation']));
      }
    }
  }

  // Gavlene: trekanten over endeveggene
  for (const [id, sx] of [['gableL', -1], ['gableR', 1]] as const) {
    const b = new PartBuilder();
    const frame = { at: new THREE.Vector3(sx * (W / 2 - t / 2), 0, 0), yaw: -Math.PI / 2 };
    const stepY = style.logs ? LOG_STEP : BOARD;
    const startY = style.logs ? H - LOG_R + LOG_STEP / 2 + LOG_R : H;
    for (let r = 0; ; r++) {
      const y0 = startY + r * stepY - (style.logs ? LOG_R : 0);
      const y1 = y0 + stepY;
      const ym = (y0 + y1) / 2;
      const half = (D / 2) * (1 - (ym - H) / R);
      if (half < 0.12 || ym > H + R) break;
      const mat: PieceMaterial = r % 2 ? 'woodDark' : style.logs ? 'wood' : 'woodLight';
      if (style.logs) b.add(log(-half, half, ym, mat), frame);
      else b.add(box([half, stepY / 2 - 0.004, t / 2], [0, ym, 0], mat), frame);
    }
    if (!style.logs) {
      // En liten rund luke under mønet
      b.add({ shape: 'cylinder', radius: 0.16, halfHeight: t / 2 + 0.02, pos: [0, H + R * 0.45, 0], rot: [Math.PI / 2, 0, 0], material: 'woodDark' }, frame);
    }
    const end = sx < 0 ? 'left' : 'right';
    parts.push(b.finish(id, 'gable', 'fixed', [...wallIds[end]]));
  }

  // Taket: to flater, hver delt i to langs mønet
  const oh = style.logs ? 0.45 : 0.38;
  const ohx = style.logs ? 0.45 : 0.32;
  const slope = (D / 2 + oh) / Math.cos(style.pitch);
  const rowLen = 0.44;
  const stepS = 0.36;
  const rows = Math.ceil(slope / stepS);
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
      for (let k = 0; k < rows; k++) {
        const s = Math.min(slope - rowLen / 2, (k + 0.5) * stepS + 0.05);
        const lift = 0.05 + (k % 2) * 0.012;
        const y = H + R + dirY * s + nY * lift;
        const z = dirZ * s + nZ * lift;
        b.add(box([hx, 0.03, rowLen / 2], [cx, y, z], k % 3 === 2 ? style.roof[1] : style.roof[0], [rotX, 0, 0]));
      }
      // Mønet
      if (sz > 0) b.add(box([hx, 0.08, 0.1], [cx, H + R + 0.1, 0], style.roof[1], [Math.PI / 4, 0, 0]));
      const id = `roof${sz > 0 ? 'F' : 'B'}${half > 0 ? 'R' : 'L'}`;
      const wallSide = sz > 0 ? 'front' : 'back';
      // Hviler på veggene under seg, gavlen i sin ende og stolpene
      const under = wallIds[wallSide].filter((wid) => {
        const p = parts.find((pp) => pp.id === wid)!;
        return half < 0 ? p.origin.x < 0.2 : p.origin.x > -0.2;
      });
      parts.push(b.finish(id, 'roof', 'fixed', [...under, half < 0 ? 'gableL' : 'gableR', ...posts.filter((pid) => pid.startsWith(`post${half}`))]));
    }
  }

  // Inventar
  if (type === 'cottage') furnishCottage(parts, lights, fires, { W, D, H, R, t }, rng);
  else furnishHut(parts, lights, { W, D, H, R, t }, rng, wallIds.back);

  // Døra: henger i hengsler på venstre side av åpningen
  const db = new PartBuilder();
  const dw = door.u1 - door.u0 - 0.12;
  const dh = door.y1 - 0.04;
  const hinge = new THREE.Vector3(door.u0 + 0.07, 0.02, D / 2 - t / 2);
  const planks = 5;
  for (let i = 0; i < planks; i++) {
    const w0 = (i * dw) / planks;
    const w1 = ((i + 1) * dw) / planks;
    db.add(box([(w1 - w0) / 2 - 0.003, dh / 2, 0.03], [hinge.x + (w0 + w1) / 2, hinge.y + dh / 2, hinge.z], i % 2 ? 'woodLight' : 'wood'));
  }
  for (const y of [0.35, dh - 0.35]) db.add(box([dw / 2 - 0.04, 0.06, 0.02], [hinge.x + dw / 2, hinge.y + y, hinge.z - 0.05], 'woodDark'));
  db.add(box([dw / 2 - 0.04, 0.06, 0.02], [hinge.x + dw / 2, hinge.y + dh / 2, hinge.z - 0.05], 'woodDark', [0, 0, Math.atan2(dh - 0.7, dw - 0.08)]));
  db.add({ shape: 'cylinder', radius: 0.025, halfHeight: 0.07, pos: [hinge.x + dw - 0.1, hinge.y + 1.0, hinge.z + 0.06], rot: [Math.PI / 2, 0, 0], material: 'brass' });
  // Døra henger i veggfeltet med døråpningen
  const doorWall = wallIds.front.find((wid) => Math.abs(parts.find((p) => p.id === wid)!.origin.x - doorMid) < 0.3);
  parts.push(db.finish('door', 'door', 'kinematic', doorWall ? [doorWall] : [], hinge));
  doors.push({ part: 'door', openAngle: 1.7, centre: new THREE.Vector3(doorMid, 1, D / 2) });

  return { parts, doors, lights, fires, wallHeight: H, ridge: H + R };
}

interface Dims {
  W: number;
  D: number;
  H: number;
  R: number;
  t: number;
}

function table(b: PartBuilder, x: number, z: number, w: number, d: number, h: number, rot = 0): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
  b.add(box([w / 2, 0.03, d / 2], [x, h - 0.03, z], 'wood', [0, rot, 0]));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [px, pz] = at(sx * (w / 2 - 0.07), sz * (d / 2 - 0.07));
      b.add(box([0.035, (h - 0.06) / 2, 0.035], [px, (h - 0.06) / 2, pz], 'woodDark', [0, rot, 0]));
    }
  }
}

function stool(b: PartBuilder, x: number, z: number): void {
  b.add({ shape: 'cylinder', radius: 0.19, halfHeight: 0.03, pos: [x, 0.45, z], rot: [0, 0, 0], material: 'woodLight' });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add(box([0.025, 0.21, 0.025], [x + Math.cos(a) * 0.12, 0.21, z + Math.sin(a) * 0.12], 'woodDark', [Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12]));
  }
}

/** En seng langs x (rot = 0) eller langs z (rot = π/2). */
function bed(b: PartBuilder, x: number, z: number, len: number, wid: number, alongZ: boolean): void {
  const hl = len / 2;
  const hw = wid / 2;
  const half = (a: number, c: number, h: number): [number, number, number] => (alongZ ? [c, h, a] : [a, h, c]);
  const p = (a: number, y: number, c: number): [number, number, number] => (alongZ ? [x + c, y, z + a] : [x + a, y, z + c]);
  // Ramme og bein
  b.add(box(half(hl, hw, 0.08), p(0, 0.3, 0), 'woodDark'));
  for (const a of [-1, 1]) for (const c of [-1, 1]) b.add(box(half(0.04, 0.04, 0.15), p(a * (hl - 0.04), 0.15, c * (hw - 0.04)), 'woodDark'));
  // Hodegavl
  b.add(box(half(0.04, hw, 0.32), p(-hl + 0.04, 0.6, 0), 'wood'));
  // Madrass, dyne og pute
  b.add(box(half(hl - 0.06, hw - 0.04, 0.07), p(0.02, 0.45, 0), 'linen'));
  b.add(box(half(hl * 0.62, hw - 0.01, 0.05), p(hl * 0.3, 0.53, 0), 'cloth'));
  b.add(box(half(0.17, hw * 0.6, 0.06), p(-hl + 0.28, 0.55, 0), 'linen'));
}

function lantern(b: PartBuilder, x: number, y: number, z: number): void {
  b.add(box([0.09, 0.012, 0.09], [x, y, z], 'metal'));
  b.add(box([0.075, 0.1, 0.075], [x, y + 0.11, z], 'glass'));
  b.add(box([0.03, 0.04, 0.03], [x, y + 0.07, z], 'ember'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(box([0.01, 0.1, 0.01], [x + sx * 0.08, y + 0.11, z + sz * 0.08], 'metal'));
  b.add(box([0.1, 0.02, 0.1], [x, y + 0.23, z], 'metal'));
  b.add({ shape: 'ring', radius: 0.035, tube: 0.008, pos: [x, y + 0.28, z], rot: [Math.PI / 2, 0, 0], material: 'metal' });
}

function furnishCottage(parts: PartPlan[], lights: LightPlan[], fires: THREE.Vector3[], d: Dims, rng: Rng): void {
  const { W, D, H, R, t } = d;
  const inX = W / 2 - t;
  const inZ = D / 2 - t;
  // Peis og pipe mot venstre gavl: nederste del med ildsted, øverste del gjennom taket
  const cx = -inX + 0.42;
  const fire = new PartBuilder();
  const chim = new PartBuilder();
  const halfX = 0.42;
  const halfZ = 0.6;
  for (let r = 0; ; r++) {
    const y0 = r * 0.3;
    if (y0 > H + R + 0.55) break;
    const y1 = y0 + 0.3;
    const lower = y0 < H;
    const b = lower ? fire : chim;
    // Toppen smalner av over taket
    const shrink = y0 > 1.15 ? 0.12 : 0;
    const hx = halfX - shrink;
    const hz = halfZ - shrink - (y0 > 1.15 ? 0.08 : 0);
    const mat = (): PieceMaterial => (rng() < 0.55 ? 'stone' : 'stoneDark');
    const yy = (y0 + y1) / 2;
    if (y0 < 0.85) {
      // Ildstedet: åpen mot rommet (+x), med bakvegg og sider
      b.add(box([0.08, 0.145, hz], [cx - hx + 0.08, yy, 0], mat()));
      for (const s of [-1, 1]) b.add(box([hx - 0.08, 0.145, 0.12], [cx + 0.08, yy, s * (hz - 0.12)], mat()));
    } else {
      b.add(box([hx, 0.145, hz], [cx + (y0 > 1.15 ? -0.06 : 0), yy, 0], mat()));
    }
  }
  // Hylle over ildstedet, og et lite gulv av stein foran
  fire.add(box([halfX + 0.08, 0.05, halfZ + 0.08], [cx + 0.04, 0.9, 0], 'woodDark'));
  fire.add(box([0.3, 0.02, halfZ + 0.05], [cx + halfX + 0.25, 0.02, 0], 'stone'));
  // Ved og glør
  fire.add(box([0.22, 0.03, 0.3], [cx + 0.05, 0.05, 0], 'ember'));
  for (const s of [-1, 1]) fire.add({ shape: 'cylinder', radius: 0.06, halfHeight: 0.22, pos: [cx + 0.05, 0.12, s * 0.09], rot: [Math.PI / 2, 0.3 * s, 0], material: 'woodDark' });
  parts.push(fire.finish('hearth', 'chimney', 'fixed', ['foundation']));
  parts.push(chim.finish('chimney', 'chimney', 'fixed', ['hearth']));
  fires.push(new THREE.Vector3(cx + 0.05, 0.18, 0));
  lights.push({ at: new THREE.Vector3(cx + 0.55, 0.5, 0), color: '#ff8a3a', intensity: 7, distance: 7, flicker: 0.35 });

  // Bord med to krakker
  const tb = new PartBuilder();
  table(tb, -0.3, 0.2, 1.15, 0.72, 0.76);
  parts.push(tb.finish('table', 'table', 'dynamic'));
  for (const [i, [x, z]] of [[-1.05, 0.25], [0.45, 0.15], [-0.3, 0.92]].entries()) {
    const sb = new PartBuilder();
    stool(sb, x, z);
    parts.push(sb.finish(`stool${i}`, 'stool', 'dynamic'));
  }
  // Lykt på bordet
  const lb = new PartBuilder();
  lantern(lb, -0.45, 0.77, 0.1);
  parts.push(lb.finish('lantern', 'lantern', 'dynamic'));
  lights.push({ part: 'lantern', at: new THREE.Vector3(-0.45, 0.95, 0.1), color: '#ffc27a', intensity: 6, distance: 8, flicker: 0.08 });

  // Seng i hjørnet bak til høyre
  const bb = new PartBuilder();
  bed(bb, inX - 0.97, -inZ + 0.5, 1.9, 0.95, false);
  parts.push(bb.finish('bed', 'bed', 'dynamic'));

  // Hylle med bøker og flasker mot bakveggen
  const sh = new PartBuilder();
  const sx = 0.36;
  const sz = -inZ + 0.17;
  for (const s of [-1, 1]) sh.add(box([0.025, 0.8, 0.15], [sx + s * 0.5, 0.8, sz], 'woodDark'));
  for (const y of [0.05, 0.6, 1.1, 1.58]) sh.add(box([0.52, 0.02, 0.15], [sx, y, sz], 'wood'));
  sh.add(box([0.52, 0.8, 0.01], [sx, 0.8, sz - 0.145], 'woodDark'));
  const bookMats: PieceMaterial[] = ['cloth', 'blue', 'green', 'roofDark', 'linen'];
  let bx = sx - 0.45;
  while (bx < sx + 0.1) {
    const w = range(rng, 0.035, 0.06);
    const h = range(rng, 0.17, 0.24);
    sh.add(box([w / 2, h / 2, 0.1], [bx + w / 2, 0.62 + h / 2, sz], bookMats[Math.floor(rng() * bookMats.length)], [0, 0, range(rng, -0.04, 0.04)]));
    bx += w + 0.006;
  }
  for (let i = 0; i < 4; i++) {
    const x = sx - 0.35 + i * 0.22;
    sh.add({ shape: 'cylinder', radius: 0.045, halfHeight: 0.08, pos: [x, 1.2, sz], rot: [0, 0, 0], material: i % 2 ? 'potion' : 'green' });
    sh.add({ shape: 'cylinder', radius: 0.015, halfHeight: 0.03, pos: [x, 1.31, sz], rot: [0, 0, 0], material: 'woodLight' });
  }
  for (let i = 0; i < 3; i++) sh.add({ shape: 'cylinder', radius: 0.08, halfHeight: 0.06, pos: [sx - 0.3 + i * 0.25, 1.66, sz], rot: [0, 0, 0], material: i === 1 ? 'brass' : 'stoneDark' });
  parts.push(sh.finish('shelf', 'shelf', 'dynamic'));

  // En tønne ved døra
  const br = new PartBuilder();
  for (const p of barrelPieces()) br.add({ ...p, pos: [p.pos[0] + 2.35, p.pos[1] + BARREL.halfHeight + 0.01, p.pos[2] + 1.55] } as PieceSpec);
  parts.push(br.finish('barrel', 'barrel', 'dynamic'));
}

function furnishHut(parts: PartPlan[], lights: LightPlan[], d: Dims, rng: Rng, backWall: string[]): void {
  const { W, D, t } = d;
  const inX = W / 2 - t;
  const inZ = D / 2 - t;
  // Smal seng langs venstre vegg
  const bb = new PartBuilder();
  bed(bb, -inX + 0.45, -0.25, 1.85, 0.8, true);
  parts.push(bb.finish('bed', 'bed', 'dynamic'));
  // Lite bord og en krakk bak til høyre
  const tb = new PartBuilder();
  table(tb, inX - 0.45, -inZ + 0.42, 0.75, 0.6, 0.72);
  parts.push(tb.finish('table', 'table', 'dynamic'));
  const sb = new PartBuilder();
  stool(sb, inX - 1.2, -inZ + 0.8);
  parts.push(sb.finish('stool0', 'stool', 'dynamic'));
  const lb = new PartBuilder();
  lantern(lb, inX - 0.35, 0.73, -inZ + 0.35);
  parts.push(lb.finish('lantern', 'lantern', 'dynamic'));
  lights.push({ part: 'lantern', at: new THREE.Vector3(inX - 0.35, 0.9, -inZ + 0.35), color: '#ffc27a', intensity: 6, distance: 7, flicker: 0.08 });
  // Hylle med krukker over bordet
  const sh = new PartBuilder();
  const sz = -inZ + 0.12;
  const shx = -0.45;
  sh.add(box([0.45, 0.02, 0.11], [shx, 1.45, sz], 'wood'));
  for (const s of [-1, 1]) sh.add(box([0.02, 0.08, 0.1], [shx + s * 0.38, 1.37, sz], 'woodDark'));
  for (let i = 0; i < 4; i++) {
    const r = range(rng, 0.045, 0.07);
    sh.add({ shape: 'cylinder', radius: r, halfHeight: r * 1.3, pos: [shx - 0.3 + i * 0.2, 1.47 + r * 1.3, sz], rot: [0, 0, 0], material: i === 2 ? 'potion' : i % 2 ? 'stoneDark' : 'green' });
  }
  // Hylla henger på veggen, og faller ned hvis veggen blir borte
  parts.push(sh.finish('shelf', 'shelf', 'fixed', backWall));
}

/** Tilfeldig frø per hus, så hvert hus ser litt forskjellig ut. */
export function buildingSeed(x: number, z: number): number {
  return Math.floor(Math.abs(x * 73.1 + z * 19.7)) + 11;
}
