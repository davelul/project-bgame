/**
 * Utseendet til bitene i hyttene: tømmerstokker med bark og lys endeved,
 * rader med takstein, mur av avrundede natursteiner, torv og moseflak.
 *
 * Kollideren til en bit er fortsatt den enkle formen (kasse eller sylinder);
 * dette er bare det du ser. Fargene ligger i hjørnene (vertex colors) og
 * ganges med materialets farge, så én tømmerstokk kan ha både mørk bark og
 * lys endeved, og hver takstein sin egen tone.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range, type Rng } from '../../core/random';
import type { PieceLook } from '../destruction/pieces';

/** Samler trekanter med posisjon, normal og farge. */
class Geo {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: readonly number[]): number {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.col.push(c[0]!, c[1]!, c[2]!);
    return this.count - 1;
  }

  /** En firkant med flat normal (a, b, c, d mot klokka sett utenfra). */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, col: readonly number[]): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a));
    if (n.lengthSq() < 1e-12) n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b));
    n.normalize();
    const i = this.vert(a.x, a.y, a.z, n.x, n.y, n.z, col);
    this.vert(b.x, b.y, b.z, n.x, n.y, n.z, col);
    this.vert(c.x, c.y, c.z, n.x, n.y, n.z, col);
    this.vert(d.x, d.y, d.z, n.x, n.y, n.z, col);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** Legger til en ferdig (indeksert) form, flyttet med `m`. */
  append(g: { pos: Float32Array; nor: Float32Array; col: Float32Array; idx: ArrayLike<number> }, m?: THREE.Matrix4): void {
    const base = this.count;
    const v = new THREE.Vector3();
    const nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
    for (let i = 0; i < g.pos.length; i += 3) {
      v.set(g.pos[i]!, g.pos[i + 1]!, g.pos[i + 2]!);
      if (m) v.applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.set(g.nor[i]!, g.nor[i + 1]!, g.nor[i + 2]!);
      if (nm) v.applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.col.push(g.col[i]!, g.col[i + 1]!, g.col[i + 2]!);
    }
    for (let i = 0; i < g.idx.length; i++) this.idx.push(base + g.idx[i]!);
  }

  build(): THREE.BufferGeometry {
    // Snu trekanter som vender feil vei (forsiden skal vende samme vei som normalene)
    const P = this.pos;
    const N = this.nor;
    const I = this.idx;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i]! * 3;
      const b = I[i + 1]! * 3;
      const c = I[i + 2]! * 3;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
      const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const cx = uy * vz - uz * vy;
      const cy = uz * vx - ux * vz;
      const cz = ux * vy - uy * vx;
      const nx = N[a]! + N[b]! + N[c]!;
      const ny = N[a + 1]! + N[b + 1]! + N[c + 1]!;
      const nz = N[a + 2]! + N[b + 2]! + N[c + 2]!;
      if (cx * nx + cy * ny + cz * nz < 0) {
        I[i + 1] = c / 3;
        I[i + 2] = b / 3;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

/** Myke normaler for en indeksert form. */
function smoothNormals(pos: Float32Array, idx: ArrayLike<number>): Float32Array {
  const nor = new Float32Array(pos.length);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    const i0 = idx[i]! * 3;
    const i1 = idx[i + 1]! * 3;
    const i2 = idx[i + 2]! * 3;
    a.set(pos[i1]! - pos[i0]!, pos[i1 + 1]! - pos[i0 + 1]!, pos[i1 + 2]! - pos[i0 + 2]!);
    b.set(pos[i2]! - pos[i0]!, pos[i2 + 1]! - pos[i0 + 1]!, pos[i2 + 2]! - pos[i0 + 2]!);
    c.crossVectors(a, b);
    for (const k of [i0, i1, i2]) {
      nor[k] += c.x;
      nor[k + 1] += c.y;
      nor[k + 2] += c.z;
    }
  }
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i]!, nor[i + 1]!, nor[i + 2]!) || 1;
    nor[i] /= l;
    nor[i + 1] /= l;
    nor[i + 2] /= l;
  }
  return nor;
}

// --- Avrundet stein (mal) ---------------------------------------------------------

interface Template {
  pos: Float32Array;
  idx: Uint16Array | Uint32Array;
}
const templates = new Map<number, Template>();

/** En avrundet terning (−1..1) med delte hjørner, så den kan bøyes og få myke normaler. */
function roundedCube(seg: number): Template {
  let t = templates.get(seg);
  if (t) return t;
  const box = new THREE.BoxGeometry(2, 2, 2, seg, seg, seg);
  box.deleteAttribute('normal');
  box.deleteAttribute('uv');
  const g = mergeVertices(box);
  const p = g.getAttribute('position');
  const pos = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // Superellipsoide: en terning med runde kanter
    const r = Math.pow(Math.abs(x) ** 3 + Math.abs(y) ** 3 + Math.abs(z) ** 3, 1 / 3) || 1;
    pos[i * 3] = x / r;
    pos[i * 3 + 1] = y / r;
    pos[i * 3 + 2] = z / r;
  }
  t = { pos, idx: g.index!.array as Uint16Array };
  templates.set(seg, t);
  box.dispose();
  g.dispose();
  return t;
}

const MOSS = [0.62, 1.05, 0.36];

/**
 * En natursteinsblokk med halve mål `h`, litt skjev og bulkete. `moss` gir
 * grønne topper på noen steiner. Fargene er relative til materialet.
 */
function stone(rng: Rng, h: [number, number, number], tone: number, moss = 0, warm = 0) {
  const big = Math.max(...h) > 0.3;
  const t = roundedCube(big ? 3 : 2);
  const n = t.pos.length / 3;
  const pos = new Float32Array(t.pos.length);
  const k1 = range(rng, 0, 10);
  const k2 = range(rng, 0, 10);
  const bump = range(rng, 0.06, 0.12);
  for (let i = 0; i < n; i++) {
    const x = t.pos[i * 3]!;
    const y = t.pos[i * 3 + 1]!;
    const z = t.pos[i * 3 + 2]!;
    const w = 1 + bump * (Math.sin(x * 2.3 + k1) * Math.sin(z * 2.1 + k2) + 0.5 * Math.sin(y * 3.1 + k1 * 2));
    pos[i * 3] = x * h[0] * w;
    pos[i * 3 + 1] = y * h[1] * (1 + (w - 1) * 0.5);
    pos[i * 3 + 2] = z * h[2] * w;
  }
  const nor = smoothNormals(pos, t.idx);
  const col = new Float32Array(pos.length);
  const base = [tone * (1 + warm * 0.08), tone, tone * (1 - warm * 0.06)];
  const mossy = rng() < moss;
  for (let i = 0; i < n; i++) {
    // Litt mørkere mot bunnen, lysere på toppen (som malt)
    const up = nor[i * 3 + 1]!;
    const s = 0.9 + up * 0.1;
    let c = [base[0]! * s, base[1]! * s, base[2]! * s];
    if (mossy && up > 0.35) {
      const k = Math.min(1, (up - 0.35) * 2.2);
      c = c.map((v, j) => v + (MOSS[j]! * (0.9 + tone * 0.2) - v) * k);
    }
    col.set(c, i * 3);
  }
  return { pos, nor, col, idx: t.idx };
}

// --- Typene -------------------------------------------------------------------------

/** Tømmerstokk langs y: bark som buler litt, og lys endeved med årringer der enden er fri. */
function logGeo(radius: number, half: number, ends: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const g = new Geo();
  const N = 11;
  const rings = Math.max(2, Math.ceil((half * 2) / 0.55)) + 1;
  const k1 = range(rng, 0, 10);
  const k2 = range(rng, 0, 10);
  const tone = range(rng, 0.92, 1.06);
  const bevelLo = ends & 1 ? 0.045 : 0;
  const bevelHi = ends & 2 ? 0.045 : 0;
  // Ringer langs stokken (med en avrunding ytterst der enden er fri)
  const ys: { y: number; s: number }[] = [];
  if (bevelLo) ys.push({ y: -half, s: 0.8 }, { y: -half + bevelLo * 0.45, s: 0.95 });
  for (let i = 0; i < rings; i++) {
    const y = -half + bevelLo + ((half * 2 - bevelLo - bevelHi) * i) / (rings - 1);
    ys.push({ y, s: 1 });
  }
  if (bevelHi) ys.push({ y: half - bevelHi * 0.45, s: 0.95 }, { y: half, s: 0.8 });
  const rAt = (a: number, y: number) => radius * (1 + 0.035 * Math.sin(a * 3 + k1 + y * 1.7) + 0.022 * Math.sin(a * 7 + y * 5.3 + k2));
  const rowStart: number[] = [];
  ys.forEach(({ y, s }, ri) => {
    rowStart.push(g.count);
    for (let j = 0; j <= N; j++) {
      const a = (j / N) * Math.PI * 2;
      const r = rAt(a, y) * s;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Barken: striper på langs, mørkere i sprekkene
      const streak = 0.9 + 0.12 * Math.sin(a * 9 + k1 + Math.sin(y * 2 + k2) * 0.8) + 0.04 * Math.sin(y * 11 + a * 3);
      const edge = s < 1 ? 0.92 : 1;
      const c = tone * streak * edge;
      const ny = s < 1 ? (ri < 2 ? -0.5 : 0.5) : 0;
      g.vert(ca * r, y, sa * r, ca, ny, sa, [c, c * 0.97, c * 0.93]);
    }
  });
  for (let i = 0; i < ys.length - 1; i++) {
    for (let j = 0; j < N; j++) {
      const a = rowStart[i]! + j;
      const b = rowStart[i + 1]! + j;
      g.idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  // Endene
  for (const side of [-1, 1]) {
    const free = side < 0 ? ends & 1 : ends & 2;
    const y = side * half;
    const sc = 0.8 * (free ? 1 : 1.25);
    const rings2 = free ? [1, 0.72, 0.46, 0.22] : [1];
    const cols = free
      ? [
          [1.12, 1.18, 1.5],
          [1.32, 1.34, 1.7],
          [1.14, 1.2, 1.52],
          [1.34, 1.36, 1.72],
        ]
      : [[0.9, 0.88, 0.85]];
    const centre = g.vert(0, y + side * 0.004, 0, 0, side, 0, free ? [1.05, 1.08, 1.38] : [0.9, 0.88, 0.85]);
    const starts: number[] = [];
    rings2.forEach((f, ri) => {
      starts.push(g.count);
      for (let j = 0; j <= N; j++) {
        const a = (j / N) * Math.PI * 2;
        const r = rAt(a, y) * sc * f * (ri === 0 ? 1 : 1 + 0.06 * Math.sin(a * 2 + k2 + ri));
        g.vert(Math.cos(a) * r, y, Math.sin(a) * r, 0, side, 0, cols[ri]!.map((v) => v * tone));
      }
    });
    for (let ri = 0; ri < rings2.length; ri++) {
      for (let j = 0; j < N; j++) {
        const a = starts[ri]! + j;
        if (ri === rings2.length - 1) {
          if (side > 0) g.idx.push(centre, a + 1, a);
          else g.idx.push(centre, a, a + 1);
        } else {
          const b = starts[ri + 1]! + j;
          if (side > 0) g.idx.push(a, b + 1, b, a, a + 1, b + 1);
          else g.idx.push(a, b, b + 1, a, b + 1, a + 1);
        }
      }
    }
  }
  return g.build();
}

/**
 * En rad med takstein langs x. `up` = hvilken vei (±y) som er ut av taket,
 * +z er nedover. Steinene ligger litt skjevt og har hver sin tone.
 */
function shinglesGeo(h: [number, number, number], up: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const g = new Geo();
  const [hx, , hz] = h;
  const thick = 0.026;
  let x = -hx - range(rng, 0, 0.14);
  while (x < hx) {
    const w = range(rng, 0.2, 0.3);
    const x0 = Math.max(-hx, x + 0.008);
    const x1 = Math.min(hx, x + w - 0.008);
    x += w;
    if (x1 - x0 < 0.05) continue;
    // Nederkanten løfter seg litt, så radene ligger som skjell
    const lift = range(rng, 0.012, 0.03);
    const tilt = range(rng, -0.012, 0.012);
    const sag = range(rng, -0.018, 0.012);
    const z0 = -hz;
    const z1 = hz + sag;
    const t = range(rng, 0.82, 1.1);
    const hue = range(rng, -0.06, 0.06);
    const c = [t * (1 + hue), t, t * (1 - hue * 0.5)];
    const cs = c.map((v) => v * 0.7);
    const yAt = (zz: number, xx: number) => up * (((zz - z0) / (z1 - z0)) * lift + tilt * xx * 4);
    // Hjørnene nede er litt avrundet
    const cut = 0.022;
    const P = (xx: number, zz: number, top: boolean) => new THREE.Vector3(xx, yAt(zz, xx) + (top ? up * thick : 0), zz);
    const top = [P(x0, z0, true), P(x1, z0, true), P(x1, z1 - cut, true), P(x1 - cut, z1, true), P(x0 + cut, z1, true), P(x0, z1 - cut, true)];
    const bot = [P(x0, z0, false), P(x1, z0, false), P(x1, z1 - cut, false), P(x1 - cut, z1, false), P(x0 + cut, z1, false), P(x0, z1 - cut, false)];
    // Toppen som vifte (seks hjørner)
    const nTop = new THREE.Vector3(0, up, 0);
    const base = g.count;
    for (const p of top) g.vert(p.x, p.y, p.z, nTop.x, nTop.y, nTop.z, c);
    for (let i = 1; i < 5; i++) {
      if (up > 0) g.idx.push(base, base + i + 1, base + i);
      else g.idx.push(base, base + i, base + i + 1);
    }
    // Kantene rundt
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const a = top[i]!;
      const b = top[j]!;
      const cc = bot[j]!;
      const d = bot[i]!;
      if (up > 0) g.quad(a, d, cc, b, i >= 2 && i <= 4 ? cs : c);
      else g.quad(a, b, cc, d, i >= 2 && i <= 4 ? cs : c);
    }
  }
  return g.build();
}

/**
 * Mur av natursteiner rundt en kjerne av mørk mørtel. `faces`: hvilke
 * sider som får stein (1 = +x, 2 = −x, 4 = +z, 8 = −z, 16 = topp).
 */
function masonryGeo(h: [number, number, number], faces: number, seed: number, scale = 1): THREE.BufferGeometry {
  const rng = createRng(seed);
  const g = new Geo();
  const [hx, hy, hz] = h;
  // Kjernen
  const core = new THREE.BoxGeometry(hx * 2 - 0.06, hy * 2 - 0.02, hz * 2 - 0.06);
  const cp = core.getAttribute('position').array as Float32Array;
  const cn = core.getAttribute('normal').array as Float32Array;
  g.append({ pos: cp, nor: cn, col: new Float32Array(cp.length).fill(0.42), idx: core.index!.array });
  core.dispose();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sides: { mask: number; normal: THREE.Vector3; along: THREE.Vector3; len: number; off: number }[] = [
    { mask: 1, normal: new THREE.Vector3(1, 0, 0), along: new THREE.Vector3(0, 0, 1), len: hz, off: hx },
    { mask: 2, normal: new THREE.Vector3(-1, 0, 0), along: new THREE.Vector3(0, 0, 1), len: hz, off: hx },
    { mask: 4, normal: new THREE.Vector3(0, 0, 1), along: new THREE.Vector3(1, 0, 0), len: hx, off: hz },
    { mask: 8, normal: new THREE.Vector3(0, 0, -1), along: new THREE.Vector3(1, 0, 0), len: hx, off: hz },
  ];
  for (const s of sides) {
    if (!(faces & s.mask)) continue;
    let y = -hy;
    let course = 0;
    while (y < hy - 0.04) {
      const ch = Math.min(hy - y, range(rng, 0.13, 0.2) * scale);
      let u = -s.len - (course % 2 ? range(rng, 0.05, 0.14) : 0);
      while (u < s.len - 0.03) {
        const sl = Math.min(s.len - u, range(rng, 0.17, 0.34) * scale);
        const u0 = Math.max(-s.len, u);
        const ul = s.len - u0 < 0.08 ? s.len - u0 : Math.min(sl, s.len - u0);
        if (ul > 0.04) {
          const depth = range(rng, 0.05, 0.075);
          const st = stone(rng, [ul / 2 - 0.012, ch / 2 - 0.012, depth], range(rng, 0.82, 1.16), 0.12, range(rng, -1, 1));
          const centre = s.along.clone().multiplyScalar(u0 + ul / 2).addScaledVector(s.normal, s.off - depth * 0.35 + range(rng, -0.008, 0.012));
          centre.y = y + ch / 2;
          // Steinen ligger med lengden langs veggen
          const yaw = Math.abs(s.normal.x) > 0.5 ? Math.PI / 2 : 0;
          q.setFromEuler(e.set(range(rng, -0.05, 0.05), yaw + range(rng, -0.04, 0.04), range(rng, -0.05, 0.05)));
          g.append(st, m.compose(centre, q, new THREE.Vector3(1, 1, 1)));
        }
        u += sl;
      }
      y += ch;
      course++;
    }
  }
  if (faces & 16) {
    // Toppen: noen flate heller
    const st = stone(rng, [hx + 0.02, 0.05, hz + 0.02], range(rng, 0.9, 1.05), 0.5);
    g.append(st, m.compose(new THREE.Vector3(0, hy, 0), q.identity(), new THREE.Vector3(1, 1, 1)));
  }
  return g.build();
}

/** Én avrundet stein som fyller kassen. */
function pebbleGeo(h: [number, number, number], moss: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const g = new Geo();
  g.append(stone(rng, [h[0] * 1.02, h[1] * 1.02, h[2] * 1.02], range(rng, 0.84, 1.12), moss, range(rng, -1, 1)));
  return g.build();
}

/**
 * Torv: et tykt, bulkete lag av mose og gress på toppen av kassen, som
 * henger litt over kantene. Lysere på toppene, mørkere i gropene.
 */
function turfGeo(h: [number, number, number], up: number, seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const [hx, hy, hz] = h;
  const nx = Math.max(4, Math.ceil((hx * 2) / 0.16));
  const nz = Math.max(3, Math.ceil((hz * 2) / 0.14));
  const k1 = range(rng, 0, 10);
  const k2 = range(rng, 0, 10);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  // Et rutenett over toppen og ned langs kantene (skjørt)
  const W = nx + 3;
  const H = nz + 3;
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const ii = Math.min(Math.max(i - 1, 0), nx);
      const jj = Math.min(Math.max(j - 1, 0), nz);
      const x = -hx + (ii / nx) * hx * 2;
      const z = -hz + (jj / nz) * hz * 2;
      const n = Math.sin(x * 5.3 + k1) * Math.sin(z * 6.1 + k2) * 0.6 + Math.sin(x * 13 + z * 9 + k1) * 0.4;
      const edge = i === 0 || i === W - 1 || j === 0 || j === H - 1;
      const y = edge ? -hy : hy + n * 0.06 + 0.03;
      const out = edge ? 0.025 : 0;
      pos.push(x + Math.sign(x) * out * (i === 0 || i === W - 1 ? 1 : 0), y * up, z + Math.sign(z) * out * (j === 0 || j === H - 1 ? 1 : 0));
      const t = 0.84 + n * 0.16 + range(rng, -0.04, 0.04);
      const yellow = Math.max(0, n) * 0.18;
      col.push(t * (1 + yellow), t * (1 + yellow * 0.4), t * (1 - yellow * 0.6) * (edge ? 0.7 : 1));
    }
  }
  for (let j = 0; j < H - 1; j++) {
    for (let i = 0; i < W - 1; i++) {
      const a = j * W + i;
      const b = a + 1;
      const c = a + W;
      const d = c + 1;
      if (up > 0) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  }
  const p = new Float32Array(pos);
  const out = new Geo();
  out.append({ pos: p, nor: smoothNormals(p, idx), col: new Float32Array(col), idx });
  return out.build();
}

/** Et mykt, ujevnt flak (mose på taket, en urteklump i blomsterkassa). */
function blobGeo(h: [number, number, number], seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const t = roundedCube(3);
  const n = t.pos.length / 3;
  const pos = new Float32Array(t.pos.length);
  const k1 = range(rng, 0, 10);
  const k2 = range(rng, 0, 10);
  for (let i = 0; i < n; i++) {
    const x = t.pos[i * 3]!;
    const y = t.pos[i * 3 + 1]!;
    const z = t.pos[i * 3 + 2]!;
    // Mer rund enn en stein, og fliket i kanten
    const l = Math.hypot(x, y, z) || 1;
    const w = 1 + 0.22 * Math.sin(Math.atan2(z, x) * 5 + k1) + 0.1 * Math.sin(y * 4 + k2);
    pos[i * 3] = (x / l) * h[0] * w;
    pos[i * 3 + 1] = (y / l) * h[1];
    pos[i * 3 + 2] = (z / l) * h[2] * w;
  }
  const nor = smoothNormals(pos, t.idx);
  const col = new Float32Array(pos.length);
  for (let i = 0; i < n; i++) {
    const up = nor[i * 3 + 1]!;
    const c = 0.8 + up * 0.18 + Math.sin(pos[i * 3]! * 23 + pos[i * 3 + 2]! * 19 + k1) * 0.06;
    col.set([c * (1 + Math.max(0, up) * 0.08), c, c * 0.95], i * 3);
  }
  const g = new Geo();
  g.append({ pos, nor, col, idx: t.idx });
  return g.build();
}

/** Planke: en kasse med årer på langs (x), og litt slitte kanter i fargen. */
function plankGeo(h: [number, number, number], seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const segs = Math.max(2, Math.ceil((h[0] * 2) / 0.18));
  const box = new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2, segs, 1, 1);
  const p = box.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const k1 = range(rng, 0, 10);
  const tone = range(rng, 0.9, 1.08);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const grain = 0.92 + 0.08 * Math.sin(x * 7 + k1 + Math.sin(x * 2.3 + k1) * 2) + 0.05 * Math.sin((y + z) * 40 + k1);
    const c = tone * grain;
    col.set([c, c * 0.97, c * 0.92], i * 3);
  }
  box.setAttribute('color', new THREE.BufferAttribute(col, 3));
  box.deleteAttribute('uv');
  return box;
}

/** Lager geometrien for en bit med eget utseende. */
export function lookGeometry(shape: 'box' | 'cylinder', dims: number[], look: PieceLook): THREE.BufferGeometry {
  const seed = look.seed ?? 1;
  const h: [number, number, number] = shape === 'box' ? [dims[0]!, dims[1]!, dims[2]!] : [dims[0]!, dims[1]!, dims[0]!];
  switch (look.kind) {
    case 'log':
      return logGeo(dims[0]!, dims[1]!, look.a ?? 0, seed);
    case 'shingles':
      return shinglesGeo(h, look.a ?? 1, seed);
    case 'masonry':
      return masonryGeo(h, look.a ?? 15, seed, look.b ?? 1);
    case 'pebble':
      return pebbleGeo(h, look.a ?? 0.4, seed);
    case 'turf':
      return turfGeo(h, look.a ?? 1, seed);
    case 'blob':
      return blobGeo(h, seed);
    case 'plank':
      return plankGeo(h, seed);
  }
}
