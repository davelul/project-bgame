/**
 * Selve demonskallen: en midlertidig modell bygget i kode, etter tegningen i
 * concept-art/spells/demon-skull-character.png (elfenbenshvit hodeskalle med
 * tunge, forkullede bukkehorn som krøller seg fremover, løs underkjeve, segl i
 * pannen og sprekker som gløder innenfra).
 *
 * Formen beskrives som avstandsfelt (de samme som konseptsiden bruker) og
 * gjøres om til flater én gang, første gang skallen trengs. Skallen og kjeven
 * er to deler, så kjeven kan henge løst under og klapre.
 *
 * Når den ferdige modellen (Meshy) kommer, byttes bare flatene her ut:
 * `SkullModel` er alt resten av formelen kjenner til.
 */
import * as THREE from 'three';
import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Hengslet til kjeven, i skallens egne enheter. */
const HINGE = new THREE.Vector3(0, -0.4, -0.1);
/** Bredden på hodeskallen uten horn, i skallens egne enheter. */
export const SKULL_WIDTH = 1.66;
/** Øyehulene, munnen og seglet i pannen (skallens egne enheter, ansiktet mot +z). */
export const SKULL_EYES: readonly [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(0.33, -0.09, 0.64), new THREE.Vector3(-0.33, -0.09, 0.64)];
export const SKULL_MOUTH = new THREE.Vector3(0, -0.78, 0.5);
export const SKULL_BROW = new THREE.Vector3(0, 0.45, 0.9);
/** Der røykhalen kommer ut (under bakhodet). */
export const SKULL_NECK = new THREE.Vector3(0, -0.72, -0.2);

// --- Avstandsfelt ------------------------------------------------------------

const smin = (a: number, b: number, k: number) => {
  const h = Math.min(1, Math.max(0, 0.5 + (0.5 * (b - a)) / k));
  return b + (a - b) * h - k * h * (1 - h);
};
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
function ell(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  const k0 = Math.hypot(x / rx, y / ry, z / rz);
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
}
function cap(px: number, py: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const h = Math.min(1, Math.max(0, ((px - ax) * bax + (py - ay) * bay + (pz - az) * baz) / (bax * bax + bay * bay + baz * baz)));
  return Math.hypot(px - ax - bax * h, py - ay - bay * h, pz - az - baz * h) - r;
}
/** Avrundet kjegle fra a (radius r1) til b (radius r2). */
function cone(px: number, py: number, pz: number, a: readonly number[], b: readonly number[], r1: number, r2: number): number {
  const bax = b[0]! - a[0]!;
  const bay = b[1]! - a[1]!;
  const baz = b[2]! - a[2]!;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const pax = px - a[0]!;
  const pay = py - a[1]!;
  const paz = pz - a[2]!;
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const xx = pax * l2 - bax * y;
  const xy = pay * l2 - bay * y;
  const xz = paz * l2 - baz * y;
  const x2 = xx * xx + xy * xy + xz * xz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

/** Bukkehornet (høyre side; venstre er speilet): ut og bak fra tinningen, ned, og frem igjen med spissen opp. */
const HORN: readonly [x: number, y: number, z: number, r: number][] = [
  [0.42, 0.62, -0.08, 0.34],
  [0.86, 0.86, -0.42, 0.315],
  [1.16, 0.62, -0.8, 0.275],
  [1.24, 0.12, -0.92, 0.225],
  [1.2, -0.36, -0.66, 0.175],
  [1.16, -0.56, -0.2, 0.125],
  [1.2, -0.42, 0.24, 0.075],
  [1.3, -0.16, 0.5, 0.015],
];

function hornField(qx: number, y: number, z: number): number {
  let d = 1e5;
  for (let i = 0; i + 1 < HORN.length; i++) {
    const a = HORN[i]!;
    const b = HORN[i + 1]!;
    const s = cone(qx, y, z, a, b, a[3], b[3]);
    d = i === 0 ? s : smin(d, s, 0.05);
  }
  // Riller på tvers, som på et ekte horn
  const hl = Math.hypot(qx - HORN[0]![0], y - HORN[0]![1], z - HORN[0]![2]);
  return d + 0.02 * Math.sin(hl * 20) * Math.min(1, Math.max(0, (hl - 0.25) / 0.3));
}

function boneField(x: number, y: number, z: number): number {
  const q = Math.abs(x);
  let d = ell(x, y - 0.16, z + 0.08, 0.83, 0.74, 0.95);
  d = smin(d, ell(x, y + 0.3, z - 0.36, 0.5, 0.52, 0.52), 0.2);
  d = smin(d, ell(q - 0.52, y + 0.22, z - 0.34, 0.24, 0.13, 0.3), 0.12);
  // Pannebrynet, skrått ned mot midten
  d = smin(d, cap(q, y, z, 0.05, -0.01, 0.86, 0.67, 0.34, 0.47, 0.115), 0.1);
  // Øyehulene (skrå), kinnhulene, nesa og tinningene
  const c = Math.cos(0.5);
  const s = Math.sin(0.5);
  const ex = q - 0.33;
  const ey = y + 0.1;
  d = smax(d, -ell(c * ex - s * ey, s * ex + c * ey, z - 0.8, 0.265, 0.18, 0.38), 0.045);
  d = smax(d, -ell(q - 0.4, y + 0.5, z - 0.56, 0.15, 0.15, 0.22), 0.09);
  const nc = Math.cos(-0.28);
  const ns = Math.sin(-0.28);
  const nx = q - 0.07;
  const ny = y + 0.4;
  d = smax(d, -ell(nc * nx - ns * ny, ns * nx + nc * ny, z - 0.88, 0.062, 0.15, 0.2), 0.035);
  d = smax(d, -ell(q - 0.95, y + 0.3, z - 0.28, 0.3, 0.28, 0.44), 0.14);
  // Flat under, og hul inni
  d = smax(d, -(y + 0.66), 0.03);
  d = smax(d, -ell(x, y + 0.72, z + 0.12, 0.42, 0.34, 0.5), 0.1);
  return d;
}

function headField(x: number, y: number, z: number): number {
  return smin(boneField(x, y, z), hornField(Math.abs(x), y, z), 0.07);
}

function jawField(x: number, y: number, z: number): number {
  const q = Math.abs(x);
  let d = ell(x, y + 0.95, z - 0.33, 0.46, 0.2, 0.5);
  d = smax(d, -ell(x, y + 0.83, z - 0.24, 0.33, 0.28, 0.46), 0.04);
  d = smin(d, cone(q, y, z, [0.4, -0.94, 0.06], [0.55, -0.44, -0.24], 0.07, 0.055), 0.1);
  d = smin(d, Math.hypot(q - 0.13, y + 1.08, z - 0.7) - 0.095, 0.12);
  return d;
}

// --- Fra felt til flate ------------------------------------------------------

type Field = (x: number, y: number, z: number) => number;

/** Gjør feltet om til en flate (marching cubes) med myke normaler og skygge i gropene (`aShade`). */
function mesh(field: Field, min: [number, number, number], max: [number, number, number], cell: number, kind: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const nx = Math.ceil((max[0] - min[0]) / cell);
  const ny = Math.ceil((max[1] - min[1]) / cell);
  const nz = Math.ceil((max[2] - min[2]) / cell);
  const sx = nx + 1;
  const sy = ny + 1;
  const values = new Float32Array(sx * sy * (nz + 1));
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) values[i + j * sx + k * sx * sy] = field(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const pos: number[] = [];
  const idx: number[] = [];
  const made = new Map<number, number>();
  const CX = [0, 1, 1, 0, 0, 1, 1, 0];
  const CY = [0, 0, 1, 1, 0, 0, 1, 1];
  const CZ = [0, 0, 0, 0, 1, 1, 1, 1];
  const EA = [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3];
  const EB = [1, 2, 3, 0, 5, 6, 7, 4, 4, 5, 6, 7];
  const vert = new Int32Array(12);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let cube = 0;
        for (let c = 0; c < 8; c++) if (values[i + CX[c]! + (j + CY[c]!) * sx + (k + CZ[c]!) * sx * sy]! < 0) cube |= 1 << c;
        const bits = edgeTable[cube]!;
        if (bits === 0) continue;
        for (let e = 0; e < 12; e++) {
          if (!(bits & (1 << e))) continue;
          const a = EA[e]!;
          const b = EB[e]!;
          const ax = i + CX[a]!;
          const ay = j + CY[a]!;
          const az = k + CZ[a]!;
          const bx = i + CX[b]!;
          const by = j + CY[b]!;
          const bz = k + CZ[b]!;
          const ia = ax + ay * sx + az * sx * sy;
          const ib = bx + by * sx + bz * sx * sy;
          const key = Math.min(ia, ib) * 3 + (ax !== bx ? 0 : ay !== by ? 1 : 2);
          let v = made.get(key);
          if (v === undefined) {
            const da = values[ia]!;
            const db = values[ib]!;
            const t = da / (da - db);
            v = pos.length / 3;
            pos.push(min[0] + (ax + (bx - ax) * t) * cell, min[1] + (ay + (by - ay) * t) * cell, min[2] + (az + (bz - az) * t) * cell);
            made.set(key, v);
          }
          vert[e] = v;
        }
        for (let t = cube * 16; triTable[t]! !== -1; t += 3) idx.push(vert[triTable[t]!]!, vert[triTable[t + 1]!]!, vert[triTable[t + 2]!]!);
      }
    }
  }
  const count = pos.length / 3;
  const normal = new Float32Array(count * 3);
  const shade = new Float32Array(count);
  const part = new Float32Array(count);
  const e = cell * 0.5;
  for (let v = 0; v < count; v++) {
    const x = pos[v * 3]!;
    const y = pos[v * 3 + 1]!;
    const z = pos[v * 3 + 2]!;
    let gx = field(x + e, y, z) - field(x - e, y, z);
    let gy = field(x, y + e, z) - field(x, y - e, z);
    let gz = field(x, y, z + e) - field(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l;
    gy /= l;
    gz /= l;
    normal[v * 3] = gx;
    normal[v * 3 + 1] = gy;
    normal[v * 3 + 2] = gz;
    // Hvor åpent det er utenfor flaten: groper og hull blir mørke
    const near = field(x + gx * 0.1, y + gy * 0.1, z + gz * 0.1) / 0.1;
    const far = field(x + gx * 0.34, y + gy * 0.34, z + gz * 0.34) / 0.34;
    const ao = Math.min(1, Math.max(0, 0.5 * near + 0.5 * far));
    shade[v] = ao * ao * (3 - 2 * ao);
    part[v] = kind(x, y, z);
  }
  // Trekantene skal vende ut (samme vei som normalen)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t]! * 3;
    const b = idx[t + 1]! * 3;
    const c = idx[t + 2]! * 3;
    const ux = pos[b]! - pos[a]!;
    const uy = pos[b + 1]! - pos[a + 1]!;
    const uz = pos[b + 2]! - pos[a + 2]!;
    const vx = pos[c]! - pos[a]!;
    const vy = pos[c + 1]! - pos[a + 1]!;
    const vz = pos[c + 2]! - pos[a + 2]!;
    if ((uy * vz - uz * vy) * normal[a]! + (uz * vx - ux * vz) * normal[a + 1]! + (ux * vy - uy * vx) * normal[a + 2]! < 0) {
      const s = idx[t + 1]!;
      idx[t + 1] = idx[t + 2]!;
      idx[t + 2] = s;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('aShade', new THREE.BufferAttribute(shade, 1));
  g.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}

/** En tannrekke: fem tenner på hver side langs kjevebuen, en av dem en lang hoggtann. */
function teeth(rx: number, rz: number, cz: number, y0: number, dir: number, fang: number, fangLen: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1]) {
    for (let i = 0; i < 5; i++) {
      const a = (i + 0.5) * 0.235;
      const isFang = i === fang;
      const len = isFang ? fangLen : 0.085 + 0.03 * Math.sin(i * 7.3 + dir);
      const r1 = isFang ? 0.062 : 0.054;
      const r2 = isFang ? 0.012 : 0.03;
      // Roten sitter litt inne i beinet
      const g = new THREE.CylinderGeometry(r2, r1, len + 0.05, 7, 1);
      if (dir < 0) g.rotateX(Math.PI);
      g.translate(Math.sin(a) * rx * side, y0 + (dir * (len - 0.05)) / 2, cz + Math.cos(a) * rz);
      const n = g.getAttribute('position').count;
      g.setAttribute('aShade', new THREE.BufferAttribute(new Float32Array(n).fill(0.9), 1));
      g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(3), 1));
      g.deleteAttribute('uv');
      parts.push(g);
    }
  }
  const out = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return out;
}

// --- Materialet --------------------------------------------------------------

const NOISE = /* glsl */ `
  float sHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float sNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(sHash(i), sHash(i + vec3(1, 0, 0)), f.x), mix(sHash(i + vec3(0, 1, 0)), sHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(sHash(i + vec3(0, 0, 1)), sHash(i + vec3(1, 0, 1)), f.x), mix(sHash(i + vec3(0, 1, 1)), sHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float sFbm2(vec3 p) { return 0.62 * sNoise(p) + 0.38 * sNoise(p * 2.1 + 4.0); }
  float sFbm(vec3 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 4; i++) { s += a * sNoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
    return s;
  }
`;

/** Seglet: et loddrett øye inni en trekant med spissen ned. Avstand til strekene, der trekanten er omtrent 1 stor. */
export const SIGIL_GLSL = /* glsl */ `
  float sdTri(vec2 p, float r) {
    const float k = 1.7320508;
    p.x = abs(p.x) - r;
    p.y = p.y + r / k;
    if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
    p.x -= clamp(p.x, -2.0 * r, 0.0);
    return -length(p) * sign(p.y);
  }
  float sigilD(vec2 s) {
    float tri = abs(sdTri(vec2(s.x, -s.y), 0.86)) - 0.035;
    vec2 e = vec2(abs(s.x), s.y - 0.12);
    float slit = length(e - vec2(-0.42, 0.0)) - 0.60;
    float pupil = length(vec2(s.x * 2.6, s.y - 0.12)) - 0.16;
    float eye = min(abs(slit) - 0.03, pupil);
    eye = max(eye, abs(s.y - 0.12) - 0.46);
    float tick = max(abs(s.x) - 0.03, abs(s.y + 0.78) - 0.14);
    return min(min(tri, eye), tick);
  }
`;

/** Fargene i ilden: fra svart via dyp rød og blodrød til hvitglødende. */
export const FIRE_RAMP_GLSL = /* glsl */ `
  vec3 fireRamp(float x) {
    vec3 c = mix(vec3(0.0), vec3(0.42, 0.0, 0.05), smoothstep(0.0, 0.3, x));
    c = mix(c, vec3(0.98, 0.10, 0.14), smoothstep(0.25, 0.6, x));
    c = mix(c, vec3(1.0, 0.86, 0.84), smoothstep(0.6, 1.0, x));
    return c;
  }
`;

const VERT = /* glsl */ `
  attribute float aShade;
  attribute float aPart;
  uniform vec3 uOffset;
  uniform float uLine;
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vView;
  varying float vShade;
  varying float vPart;
  void main() {
    vLocal = position + uOffset;
    vShade = aShade;
    vPart = aPart;
    vec3 p = position + normal * uLine;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uSun;
  uniform float uTime;
  uniform float uCrack;
  uniform float uDissolve;
  uniform float uEye;
  uniform float uInk;
  uniform vec4 uClip;
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vView;
  varying float vShade;
  varying float vPart;
  ${NOISE}
  ${SIGIL_GLSL}
  ${FIRE_RAMP_GLSL}
  float burnField(vec3 lp) { return (1.35 - lp.y) / 2.7 * 0.78 + 0.26 * sFbm2(lp * 2.6); }
  float toon(float x, float wob) {
    x += wob;
    return 0.30 * smoothstep(-0.28, -0.20, x) + 0.34 * smoothstep(0.08, 0.16, x) + 0.36 * smoothstep(0.52, 0.60, x);
  }
  void main() {
    // Skåret av i riften mens den kommer ut
    if (uClip.w > -1e5 && dot(vWorld, uClip.xyz) < uClip.w) discard;
    vec3 lp = vLocal;
    float bf = burnField(lp) - uDissolve * 1.12;
    if (uDissolve > 0.001 && bf < 0.0) discard;
    if (uInk > 0.5) {
      gl_FragColor = vec4(0.03, 0.008, 0.014, 1.0);
      #include <colorspace_fragment>
      return;
    }
    vec3 n = normalize(vN);
    float dif = toon(dot(n, uSun), (sFbm2(lp * 7.0) - 0.5) * 0.14);
    vec3 alb;
    vec3 emi = vec3(0.0);
    if (vPart < 1.5) {
      float stain = sFbm(lp * 2.2 + 7.0);
      alb = mix(vec3(0.95, 0.90, 0.77), vec3(0.74, 0.63, 0.47), smoothstep(0.35, 0.72, stain));
      alb *= mix(0.42, 1.0, vShade);
      // Øyehulene, nesa og undersiden er svarte hull
      vec3 lq = vec3(abs(lp.x), lp.y, lp.z);
      float hollow = smoothstep(0.30, 0.13, length((lq - vec3(0.33, -0.10, 0.58)) * vec3(1.0, 1.25, 0.8)));
      hollow = max(hollow, smoothstep(0.16, 0.07, length((lq - vec3(0.06, -0.40, 0.70)) * vec3(1.0, 0.6, 0.7))));
      alb = mix(alb, vec3(0.07, 0.025, 0.045), hollow);
      // Hårfine sprekker som gløder innenfra, ut fra seglet
      float cn = sNoise(lp * 2.7 + 2.0 * sNoise(lp * 1.2 + 5.0));
      float line = smoothstep(0.03, 0.006, abs(cn - 0.5));
      float cn2 = sNoise(lp * 6.0 + 11.0);
      line = max(line, 0.75 * smoothstep(0.028, 0.006, abs(cn2 - 0.5)) * smoothstep(0.35, 0.55, sNoise(lp * 1.7 + 30.0)));
      float reach = smoothstep(uCrack * 2.9, uCrack * 2.9 - 0.5, length(lp - vec3(0.0, 0.45, 0.8)));
      alb = mix(alb, vec3(0.34, 0.24, 0.22), line * 0.3 * (1.0 - reach));
      emi += fireRamp(0.46 + 0.16 * uCrack) * line * reach * (0.5 + 0.9 * uCrack);
      alb = mix(alb, vec3(0.25, 0.03, 0.05), line * reach * 0.8);
      // Seglet i pannen
      if (lp.z > 0.3) {
        float sd = sigilD((lp.xy - vec2(0.0, 0.45)) / 0.18);
        float core = smoothstep(0.04, -0.02, sd);
        alb = mix(alb, vec3(0.16, 0.04, 0.05), core);
        emi += fireRamp(0.5 + 0.18 * uCrack) * (core * (0.5 + 0.8 * uCrack) + exp(-max(sd, 0.0) * 9.0) * 0.25 * (0.3 + uCrack));
      }
    } else if (vPart < 2.5) {
      float hl = length(vec3(abs(lp.x), lp.y, lp.z) - vec3(0.42, 0.62, -0.08));
      float ridge = 0.5 + 0.5 * sin(hl * 20.0);
      alb = mix(vec3(0.085, 0.07, 0.085), vec3(0.24, 0.19, 0.18), smoothstep(0.5, 1.0, ridge) * 0.7);
      alb *= 0.7 + 0.5 * sFbm2(lp * 9.0);
      float tip = smoothstep(1.2, 2.6, hl);
      float hc = smoothstep(0.035, 0.008, abs(sNoise(lp * 3.4 + 3.0) - 0.5));
      emi += fireRamp(0.48 + 0.14 * uCrack) * (smoothstep(0.30, 0.0, ridge) * (0.03 + 0.5 * tip * tip + 0.35 * uCrack * tip) + hc * (0.25 + 0.9 * uCrack)) * (0.6 + 0.4 * sNoise(lp * 5.0 + uTime));
    } else {
      alb = vec3(0.90, 0.83, 0.64) * mix(0.6, 1.0, vShade);
    }
    vec3 sunCol = vec3(1.0, 0.93, 0.80);
    vec3 col = mix(alb * vec3(0.36, 0.25, 0.36), alb * sunCol, dif) + alb * vec3(0.55, 0.62, 0.70) * 0.3;
    // Lyset fra egen ild: nedenfra og innenfra
    float under = clamp(-n.y * 0.6 + 0.25, 0.0, 1.0);
    col += alb * vec3(0.95, 0.08, 0.12) * under * under * (0.16 + 0.22 * uEye);
    float rim = pow(1.0 - clamp(dot(n, vView), 0.0, 1.0), 3.0);
    col += rim * mix(vec3(0.5, 0.06, 0.10), sunCol * 0.35, smoothstep(-0.3, 0.5, n.y)) * 0.3;
    col += emi;
    // Brenner bort: en glødende kant spiser seg nedover
    float on = step(0.001, uDissolve);
    float edge = smoothstep(0.07, 0.0, bf) * on;
    col = mix(col, vec3(0.05, 0.03, 0.04), smoothstep(0.16, 0.05, bf) * on);
    col += fireRamp(0.42 + 0.26 * edge) * edge * edge * 1.5;
    // Fargene over er valgt slik de skal se ut på skjermen
    gl_FragColor = vec4(pow(max(col, 0.0), vec3(2.2)), 1.0);
    #include <colorspace_fragment>
  }
`;

export interface SkullModel {
  /** Skallen med ansiktet mot +z. Bredden på hodeskallen er `SKULL_WIDTH`. */
  root: THREE.Group;
  /** Kjeven: vris rundt x for å åpnes, og flyttes ned for å henge løst. */
  jaw: THREE.Group;
  /** Hvor mye sprekkene gløder, hvor mye som er brent bort, og ilden i øynene. */
  look(crack: number, dissolve: number, eye: number, time: number): void;
  /** Lyset kommer fra denne retningen (i verden). */
  sun(dir: THREE.Vector3): void;
  /** Skjærer bort alt bak planet gjennom `point` med retningen `normal` (null = av). */
  clip(point: THREE.Vector3 | null, normal?: THREE.Vector3): void;
  dispose(): void;
}

let headGeo: THREE.BufferGeometry | null = null;
let jawGeo: THREE.BufferGeometry | null = null;

function geometries(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  if (!headGeo || !jawGeo) {
    const head = mesh(headField, [-1.72, -0.82, -1.3], [1.72, 1.34, 1.08], 0.042, (x, y, z) => (hornField(Math.abs(x), y, z) < boneField(x, y, z) ? 2 : 1));
    const upper = teeth(0.33, 0.345, 0.36, -0.63, -1, 2, 0.27);
    headGeo = mergeGeometries([head, upper])!;
    head.dispose();
    upper.dispose();
    const jaw = mesh(jawField, [-0.72, -1.28, -0.4], [0.72, -0.3, 0.92], 0.036, () => 1);
    const lower = teeth(0.31, 0.33, 0.33, -0.82, 1, 1, 0.2);
    const merged = mergeGeometries([jaw, lower])!;
    jaw.dispose();
    lower.dispose();
    // Kjeven tegnes rundt hengslet sitt
    merged.translate(-HINGE.x, -HINGE.y, -HINGE.z);
    jawGeo = merged;
  }
  return [headGeo, jawGeo];
}

/** Bygger skallen (flatene lages første gang, og deles av alle skaller). */
export function buildSkull(): SkullModel {
  const [head, jawG] = geometries();
  const shared = {
    uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
    uTime: { value: 0 },
    uCrack: { value: 0.12 },
    uDissolve: { value: 0 },
    uEye: { value: 1 },
    uClip: { value: new THREE.Vector4(0, 0, 0, -1e6) },
  };
  const material = (offset: THREE.Vector3, ink: boolean) =>
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uOffset: { value: offset }, uLine: { value: ink ? 0.026 : 0 }, uInk: { value: ink ? 1 : 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: ink ? THREE.BackSide : THREE.FrontSide,
      toneMapped: false,
    });
  const zero = new THREE.Vector3();
  const mats = [material(zero, false), material(zero, true), material(HINGE, false), material(HINGE, true)];
  const root = new THREE.Group();
  root.name = 'demon-skull';
  const jaw = new THREE.Group();
  jaw.position.copy(HINGE);
  root.add(new THREE.Mesh(head, mats[0]), new THREE.Mesh(head, mats[1]), jaw);
  jaw.add(new THREE.Mesh(jawG, mats[2]), new THREE.Mesh(jawG, mats[3]));
  root.traverse((o) => (o.frustumCulled = false));
  return {
    root,
    jaw,
    look(crack, dissolve, eye, time) {
      shared.uCrack.value = crack;
      shared.uDissolve.value = dissolve;
      shared.uEye.value = eye;
      shared.uTime.value = time;
    },
    sun(dir) {
      shared.uSun.value.copy(dir).normalize();
    },
    clip(point, normal) {
      if (!point || !normal) shared.uClip.value.set(0, 0, 0, -1e6);
      else shared.uClip.value.set(normal.x, normal.y, normal.z, point.dot(normal));
    },
    dispose() {
      for (const m of mats) m.dispose();
    },
  };
}

/** Hengslet til kjeven (der `jaw` står når den er lukket). */
export const SKULL_HINGE = HINGE;
