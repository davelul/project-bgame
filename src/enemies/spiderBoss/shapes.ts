/**
 * Former til The Spider: myke, ujevne klumper (kropp og mose), lodne
 * pelstuster som følger overflaten, og små hjelpere for å male farger i
 * hjørnene. Ingen materialer her.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { valueNoise2D } from '../../core/random';

/** En lukket form beskrevet fra midten og utover: gir punktet på overflaten i en retning. */
export interface Surface {
  /** Punktet på overflaten i retningen `dir` (enhetsvektor). */
  at(dir: THREE.Vector3, out: THREE.Vector3): THREE.Vector3;
  /** Normalen der. */
  normal(dir: THREE.Vector3, out: THREE.Vector3): THREE.Vector3;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _t1 = new THREE.Vector3();
const _t2 = new THREE.Vector3();

/**
 * En avrundet klump: en ellipsoide rundt `centre` som `shape` kan klemme og
 * dra i (retning inn, faktor på radien ut), pluss litt ujevnhet.
 */
export function surface(centre: THREE.Vector3, radii: THREE.Vector3, shape: (d: THREE.Vector3) => number, bumps = 0.05, seed = 1): Surface {
  const at = (dir: THREE.Vector3, out: THREE.Vector3) => {
    const n = valueNoise2D(dir.x * 2.3 + dir.y * 1.1 + 5, dir.z * 2.3 - dir.y * 0.9 + 5, seed) - 0.5 + (valueNoise2D(dir.x * 5.1 - dir.z + 9, dir.y * 5.1 + dir.z + 9, seed + 3) - 0.5) * 0.4;
    const k = shape(dir) * (1 + n * 2 * bumps);
    return out.set(centre.x + dir.x * radii.x * k, centre.y + dir.y * radii.y * k, centre.z + dir.z * radii.z * k);
  };
  return {
    at,
    normal(dir, out) {
      // To retninger på tvers av `dir`, og flaten mellom tre punkter like ved
      _t1.set(dir.y, dir.z, dir.x).addScaledVector(dir, -(dir.y * dir.x + dir.z * dir.y + dir.x * dir.z)).normalize();
      _t2.crossVectors(dir, _t1);
      const e = 0.03;
      at(dir, _a);
      at(_b.copy(dir).addScaledVector(_t1, e).normalize(), _b);
      at(_c.copy(dir).addScaledVector(_t2, e).normalize(), _c);
      out.crossVectors(_b.sub(_a), _c.sub(_a)).normalize();
      if (out.dot(dir) < 0) out.negate();
      return out;
    },
  };
}

/** Nett av en overflate (myke normaler). `detail` 4 gir ca. 2500 trekanter. */
export function surfaceGeometry(s: Surface, detail = 4): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    s.at(v, v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Gir hele formen én farge i hjørnene (eller en farge per hjørne). */
export function tint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation | ((p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => void)): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const arr = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  if (typeof color !== 'function') c.set(color);
  for (let i = 0; i < pos.count; i++) {
    if (typeof color === 'function') color(p.fromBufferAttribute(pos, i), nor ? n.fromBufferAttribute(nor, i) : n.set(0, 1, 0), c);
    c.toArray(arr, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** Gjør formen klar til å slås sammen med andre: uten uv og uten indeks. */
export function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}

export interface TuftSpec {
  /** Der tusten gror, og normalen der. */
  p: THREE.Vector3;
  n: THREE.Vector3;
  /** Veien pelsen ligger (langs flaten). */
  flow: THREE.Vector3;
  len: number;
  width: number;
  /** Hvor mye den stritter ut fra flaten (0 = ligger flatt, 1 = rett ut). */
  lift: number;
  base: THREE.Color;
  tip: THREE.Color;
}

/**
 * Pelstuster: hver tust er noen få flate, spisse, lett buede hårstrå som gror
 * ut av flaten i en liten vifte og legger seg i `flow`-retningen. Alle slås
 * sammen til én form. Lyset regnes fra flaten under (ikke fra hvert strå),
 * så pelsen ser myk ut.
 */
export function tufts(specs: TuftSpec[], strands = 3): THREE.BufferGeometry {
  const total = specs.length * strands;
  const pos = new Float32Array(total * 9 * 3);
  const nor = new Float32Array(total * 9 * 3);
  const col = new Float32Array(total * 9 * 3);
  const d = new THREE.Vector3();
  const w = new THREE.Vector3();
  const f = new THREE.Vector3();
  const f0 = new THREE.Vector3();
  const c0 = new THREE.Vector3();
  const c1 = new THREE.Vector3();
  const c2 = new THREE.Vector3();
  const mid = new THREE.Color();
  let o = 0;
  const put = (v: THREE.Vector3, side: number, n: THREE.Vector3, c: THREE.Color) => {
    pos[o] = v.x + w.x * side;
    pos[o + 1] = v.y + w.y * side;
    pos[o + 2] = v.z + w.z * side;
    // Normalen vippes litt ut til sidene, så strået får en rund fasong i lyset
    nor[o] = n.x + w.x * side * 3;
    nor[o + 1] = n.y + w.y * side * 3;
    nor[o + 2] = n.z + w.z * side * 3;
    col[o] = c.r;
    col[o + 1] = c.g;
    col[o + 2] = c.b;
    o += 3;
  };
  let seed = 1;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (const s of specs) {
    f0.copy(s.flow).addScaledVector(s.n, -s.flow.dot(s.n));
    if (f0.lengthSq() < 1e-6) f0.set(s.n.y, s.n.z, s.n.x).addScaledVector(s.n, -(s.n.y * s.n.x + s.n.z * s.n.y + s.n.x * s.n.z));
    f0.normalize();
    for (let k = 0; k < strands; k++) {
      // Stråene i tusten spriker litt fra hverandre og er litt ulike lange
      const fan = strands > 1 ? (k / (strands - 1) - 0.5) * 0.9 + (rnd() - 0.5) * 0.3 : 0;
      const len = s.len * (strands > 1 ? 0.7 + rnd() * 0.45 : 1);
      const lift = s.lift * (0.8 + rnd() * 0.4);
      f.copy(f0).applyAxisAngle(s.n, fan);
      w.crossVectors(f, s.n).multiplyScalar(s.width);
      d.copy(f).multiplyScalar(1 - lift * 0.6).addScaledVector(s.n, lift).normalize();
      c0.copy(s.p).addScaledVector(s.n, -0.04 * len).addScaledVector(w, fan * 1.2);
      c1.copy(c0).addScaledVector(d, len * 0.55);
      // Tuppen bøyer seg tilbake mot flaten
      d.addScaledVector(f, 0.5).addScaledVector(s.n, -0.35 * lift).normalize();
      c2.copy(c1).addScaledVector(d, len * 0.5);
      mid.copy(s.base).lerp(s.tip, 0.5);
      // Trekantene vender ut fra flaten (w = f × n)
      put(c0, -1, s.n, s.base);
      put(c0, 1, s.n, s.base);
      w.multiplyScalar(0.72);
      put(c1, 1, s.n, mid);
      put(c0, -1 / 0.72, s.n, s.base);
      put(c1, 1, s.n, mid);
      put(c1, -1, s.n, mid);
      put(c1, -1, s.n, mid);
      put(c1, 1, s.n, mid);
      put(c2, 0, s.n, s.tip);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.normalizeNormals();
  return g;
}

/** Jevnt fordelte retninger rundt en kule. */
export function sphereDirs(count: number, rng: () => number, jitter = 0.5): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * golden + (rng() - 0.5) * jitter;
    out.push(new THREE.Vector3(Math.cos(a) * r, y + ((rng() - 0.5) * jitter) / Math.sqrt(count), Math.sin(a) * r).normalize());
  }
  return out;
}
