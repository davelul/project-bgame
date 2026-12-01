/**
 * Geléen til Slimkongen: en myk klokkeform med et bølgete skjørt av drypp
 * rundt foten, og et malt, halvgjennomsiktig materiale.
 *
 * Kroppen formes om i tegneprogrammet (shaderen) hver frame: den klemmes og
 * strekkes, lener seg, dirrer, blåser opp kinnene og revner i to. Den samme
 * formelen finnes her i vanlig kode (`deformPoint`), så krona, fjeset og
 * slimene inni kan sitte fast på geléen mens den beveger seg.
 *
 * Alt er i «kongemål»: foten står i y = 0, kroppen er 1 bred (radius) og
 * `BODY_H` høy. Den som bruker dette, skalerer opp til riktig størrelse.
 */
import * as THREE from 'three';
import { paintedMaterial, type PaintPalette } from '../../world/painted/paint';

/** Høyden på kroppen når radien er 1. */
export const BODY_H = 1.6;
/** Der kroppen er bredest. */
const WIDE_Y = 0.5;
/** Opp hit går skjørtet. */
const SKIRT_Y = 0.32;

export const JELLY_GREEN: PaintPalette = { shadow: '#1f6e3a', mid: '#44b856', light: '#8be67c', highlight: '#d8ffbe' };
export const JELLY_RED: PaintPalette = { shadow: '#7d1d1c', mid: '#d93b32', light: '#ff7a66', highlight: '#ffd0c2' };
export const LINE_GREEN = '#1a3d24';
export const LINE_RED = '#4a1518';

/** Radien på selve klokka (uten skjørt og drypp) i høyden `y`. */
export function bellRadius(y: number): number {
  if (y >= WIDE_Y) {
    const k = Math.min(1, (y - WIDE_Y) / (BODY_H - WIDE_Y));
    return Math.sqrt(Math.max(0, 1 - Math.pow(k, 2.25)));
  }
  const k = (WIDE_Y - y) / WIDE_Y;
  return 1 - 0.07 * k * k;
}

/** Tungene i skjørtet: hvor de er rundt kroppen, hvor lange og hvor brede. */
const LOBES: [number, number, number][] = [
  [0.25, 0.75, 0.24], [0.95, 1.0, 0.2], [1.62, 0.6, 0.26], [2.3, 0.95, 0.19], [3.0, 0.7, 0.25],
  [3.72, 1.0, 0.21], [4.4, 0.65, 0.24], [5.05, 0.9, 0.2], [5.7, 0.8, 0.23],
];
/** Drypp som renner nedover sidene: vinkel, topp, bunn og størrelse. Ingen midt i fjeset. */
const DRIPS: [number, number, number, number][] = [
  [1.25, 0.74, 0.3, 1], [1.75, 0.6, 0.24, 0.8], [2.55, 0.8, 0.34, 1.1], [3.3, 0.66, 0.26, 0.9],
  [4.0, 0.78, 0.3, 1], [4.75, 0.58, 0.25, 0.85], [5.2, 0.72, 0.36, 0.9], [0.95, 0.5, 0.25, 0.7], [5.5, 0.48, 0.24, 0.7],
];

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function lobeAt(ang: number): number {
  let v = 0;
  for (const [a, len, w] of LOBES) {
    // Butte, runde tunger (flatere på toppen enn en vanlig klokkekurve)
    const d = wrap(ang - a) / (w * 1.2);
    v = Math.max(v, len * Math.exp(-d * d * d * d));
  }
  return v;
}

function dripAt(ang: number, y: number): number {
  let v = 0;
  for (const [a, top, bottom, size] of DRIPS) {
    const d = wrap(ang - a) / (0.062 * size);
    if (Math.abs(d) > 3) continue;
    const run = THREE.MathUtils.smoothstep(y, bottom - 0.03, bottom + 0.05) * (1 - THREE.MathUtils.smoothstep(y, top - 0.18, top));
    const bulb = Math.exp(-Math.pow((y - (bottom + 0.075)) / 0.085, 2));
    v += Math.exp(-d * d) * run * (0.3 + 0.7 * bulb) * 0.06 * size;
  }
  return v;
}

let bodyGeo: THREE.BufferGeometry | null = null;

/**
 * Kroppen. `aK` forteller shaderen hvor mye hvert punkt hører til skjørtet,
 * hvor langt ute på en tunge det er, og om det er på undersiden.
 */
export function jellyGeometry(): THREE.BufferGeometry {
  if (bodyGeo) return bodyGeo;
  const SEG = 132;
  // Radene: undersiden (fra midten og ut), skjørtet (fra kanten og opp), så klokka til topps
  const rows: { y: number; kind: 0 | 1 | 2; f: number }[] = [];
  for (const f of [0, 0.45, 0.8, 0.95]) rows.push({ y: 0, kind: 0, f });
  const SK = 15;
  for (let i = 0; i <= SK; i++) rows.push({ y: SKIRT_Y * Math.pow(i / SK, 1.7), kind: 1, f: i / SK });
  const UP = 44;
  for (let i = 1; i <= UP; i++) rows.push({ y: SKIRT_Y + (BODY_H - SKIRT_Y) * Math.sin((i / UP) * Math.PI * 0.5), kind: 2, f: i / UP });

  const pos: number[] = [];
  const kk: number[] = [];
  for (const row of rows) {
    for (let s = 0; s < SEG; s++) {
      const ang = (s / SEG) * Math.PI * 2;
      const lobe = lobeAt(ang);
      const flare = 0.11 + lobe * 0.2;
      let r: number;
      let y = row.y;
      let skirt = 0;
      let bottom = 0;
      if (row.kind === 0) {
        r = (bellRadius(0) + flare - 0.07) * row.f;
        skirt = 1;
        bottom = 1;
      } else {
        const sk = Math.max(0, 1 - y / SKIRT_Y);
        r = bellRadius(y) + flare * Math.pow(sk, 2.3) + dripAt(ang, y);
        // Avrundet kant ytterst på skjørtet
        const lip = 0.085;
        if (y < lip) r -= 0.07 * (1 - Math.sqrt(1 - Math.pow(1 - y / lip, 2)));
        skirt = 1 - THREE.MathUtils.smoothstep(y, 0.05, SKIRT_Y + 0.04);
      }
      if (row.kind === 2 && row.f === 1) r = 0;
      void y;
      pos.push(Math.sin(ang) * r, row.y, Math.cos(ang) * r);
      kk.push(skirt, Math.min(1, lobe), bottom);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < rows.length - 1; j++) {
    for (let s = 0; s < SEG; s++) {
      const n = (s + 1) % SEG;
      const a = j * SEG + s;
      const b = j * SEG + n;
      const c = (j + 1) * SEG + s;
      const d = (j + 1) * SEG + n;
      index.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aK', new THREE.Float32BufferAttribute(kk, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Midten av undersiden og toppen er mange punkter på samme sted: gi dem rett normal
  const nrm = g.getAttribute('normal');
  for (let s = 0; s < SEG; s++) {
    nrm.setXYZ(s, 0, -1, 0);
    nrm.setXYZ((rows.length - 1) * SEG + s, 0, 1, 0);
  }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 4);
  bodyGeo = g;
  return g;
}

/** Det som styrer formen akkurat nå. Deles av kroppen, fjeset og skyggen til én konge. */
export interface JellyUniforms {
  /** Bredde, høyde, hvor mye skjørtet flyter utover, og hvor mye det henger ned (i lufta). */
  uKA: { value: THREE.Vector4 };
  /** Lener seg (x, z per meter høyde), og toppen som henger etter (x, z). */
  uKB: { value: THREE.Vector4 };
  /** Kinnene, dirring (styrke og fase), og hvor langt han har revnet. */
  uKC: { value: THREE.Vector4 };
  /** Skjelving, klokka. */
  uKD: { value: THREE.Vector4 };
  /** Fargen på konturen. */
  uKLine: { value: THREE.Color };
  /** Hvor tett geléen er midt på og ytterst, og alt samlet (1 = vanlig, 0 = borte). */
  uKAlpha: { value: THREE.Vector4 };
  [name: string]: THREE.IUniform;
}

export function jellyUniforms(): JellyUniforms {
  return {
    uKA: { value: new THREE.Vector4(1, 1, 0, 0) },
    uKB: { value: new THREE.Vector4(0, 0, 0, 0) },
    uKC: { value: new THREE.Vector4(0, 0, 0, 0) },
    uKD: { value: new THREE.Vector4(0, 0, 0, 0) },
    uKLine: { value: new THREE.Color(LINE_GREEN) },
    uKAlpha: { value: new THREE.Vector4(0.6, 0.95, 1, 0) },
  };
}

const DEFORM = /* glsl */ `
  uniform vec4 uKA;
  uniform vec4 uKB;
  uniform vec4 uKC;
  uniform vec4 uKD;
  #ifdef KING_BODY
    attribute vec3 aK;
  #endif
  vec3 kingDeform(vec3 p, vec3 k) {
    // Kinnene blåses opp som på en kulefisk
    float puff = uKC.x;
    if (puff > 0.001) {
      vec3 q = vec3(abs(p.x), p.y, p.z);
      float d = distance(q, vec3(0.5, 0.58, 0.8));
      vec3 dir = normalize(q - vec3(0.12, 0.55, 0.15));
      dir.x *= p.x < 0.0 ? -1.0 : 1.0;
      p += dir * puff * 0.34 * exp(-d * d / 0.11);
    }
    // Skjørtet flyter utover når han lander, og henger ned som drypp i lufta
    float splay = uKA.z;
    float tail = uKA.w;
    p.xz *= 1.0 + k.x * (splay * (0.16 + k.y * 0.3) - tail * (0.1 + 0.2 * k.y));
    p.y -= tail * (k.x * (0.08 + k.y * 0.5) * (1.0 - k.z) + k.z * 0.24 * (1.0 - min(1.0, dot(p.xz, p.xz))));
    // Dirring som vandrer oppover kroppen
    float h = clamp(p.y / ${BODY_H.toFixed(2)}, 0.0, 1.0);
    p.xz *= 1.0 + sin(p.y * 4.5 - uKC.z) * uKC.y * (0.25 + h * 0.75);
    // Klem og strekk
    p.xz *= uKA.x;
    // Skjørtet beholder tykkelsen når resten klemmes flat
    p.y *= uKA.y < 1.0 ? mix(uKA.y, 1.0, k.x * 0.7) : uKA.y;
    // Revner i to: dras ut til sidene og snøres inn på midten
    float s = uKC.w;
    if (s > 0.0) {
      float pinch = 1.0 - s * 0.7 * exp(-p.x * p.x / 0.16);
      p.x *= 1.0 + s * 0.8;
      p.y *= mix(1.0, 0.65, s) * pinch;
      p.z *= pinch;
    }
    float hy = p.y / ${BODY_H.toFixed(2)};
    p.xz += uKB.xy * p.y + uKB.zw * hy * hy;
    p.x += sin(uKD.y * 61.0 + p.y * 7.0) * uKD.x * (0.3 + hy);
    p.z += cos(uKD.y * 53.0 + p.y * 6.0) * uKD.x * (0.3 + hy);
    return p;
  }
  vec3 kingNormal(vec3 p, vec3 n, vec3 k) {
    vec3 t = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 b = cross(n, t);
    vec3 d0 = kingDeform(p, k);
    vec3 dt = kingDeform(p + t * 0.02, k) - d0;
    vec3 db = kingDeform(p + b * 0.02, k) - d0;
    return normalize(cross(dt, db));
  }
`;

/** Den samme formelen som i shaderen, for ting som sitter på eller i kroppen (ikke i skjørtet). */
export function deformPoint(u: JellyUniforms, p: THREE.Vector3): THREE.Vector3 {
  const A = u.uKA.value;
  const B = u.uKB.value;
  const C = u.uKC.value;
  const D = u.uKD.value;
  if (C.x > 0.001) {
    const qx = Math.abs(p.x);
    const d2 = (qx - 0.5) ** 2 + (p.y - 0.58) ** 2 + (p.z - 0.8) ** 2;
    let dx = qx - 0.12;
    let dy = p.y - 0.55;
    let dz = p.z - 0.15;
    const n = Math.hypot(dx, dy, dz) || 1;
    dx = (dx / n) * (p.x < 0 ? -1 : 1);
    dy /= n;
    dz /= n;
    const a = C.x * 0.34 * Math.exp(-d2 / 0.11);
    p.x += dx * a;
    p.y += dy * a;
    p.z += dz * a;
  }
  const h = Math.min(1, Math.max(0, p.y / BODY_H));
  const wob = 1 + Math.sin(p.y * 4.5 - C.z) * C.y * (0.25 + h * 0.75);
  p.x *= wob * A.x;
  p.z *= wob * A.x;
  p.y *= A.y;
  if (C.w > 0) {
    const pinch = 1 - C.w * 0.7 * Math.exp((-p.x * p.x) / 0.16);
    p.x *= 1 + C.w * 0.8;
    p.y *= (1 - 0.35 * C.w) * pinch;
    p.z *= pinch;
  }
  const hy = p.y / BODY_H;
  const y = p.y;
  p.x += B.x * y + B.z * hy * hy + Math.sin(D.y * 61 + y * 7) * D.x * (0.3 + hy);
  p.z += B.y * y + B.w * hy * hy + Math.cos(D.y * 53 + y * 6) * D.x * (0.3 + hy);
  return p;
}

/** Legger formingen inn i et materiale. `body` = selve kroppen (med skjørt og egne normaler). */
export function deformable<T extends THREE.Material>(mat: T, u: JellyUniforms, key: string, body = false): T {
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    Object.assign(shader.uniforms, u);
    const k = body ? 'aK' : 'vec3(0.0)';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${body ? '#define KING_BODY\n' : ''}${DEFORM}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${body ? `objectNormal = kingNormal(position, objectNormal, ${k});` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed = kingDeform(transformed, ${k});`);
  };
  const baseKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => `${baseKey()}-king-${key}`;
  return mat;
}

const FRAG_PARS = /* glsl */ `
  uniform vec3 uKLine;
  uniform vec4 uKAlpha;
`;

/** Lysere kjerne, malte glansflekker, kontur i kanten og tettere gelé ytterst. */
const FRAG_JELLY = /* glsl */ `
  {
    float kf = 1.0 - max(dot(paintNormal, paintView), 0.0);
    outgoingLight += uPaintHigh * tint * pow(1.0 - kf, 2.5) * 0.06;
    // Glansflekker som står stille mot kameraet, som strøk av hvit maling
    vec2 vn = paintNormal.xy;
    float rho = length(vn);
    float ang = atan(vn.y, -vn.x);
    float band = smoothstep(0.56, 0.61, rho) * (1.0 - smoothstep(0.7, 0.75, rho));
    float kidney = band * smoothstep(0.42, 0.52, ang) * (1.0 - smoothstep(1.02, 1.12, ang));
    float spot = 1.0 - smoothstep(0.035, 0.05, distance(vn, vec2(-0.2, 0.66)));
    float side = smoothstep(0.76, 0.79, rho) * (1.0 - smoothstep(0.84, 0.87, rho)) * smoothstep(2.3, 2.5, ang) * (1.0 - smoothstep(3.25, 3.5, ang));
    float gleam = max(max(kidney, spot) * 0.9, side * 0.35) * step(0.0, paintNormal.z);
    outgoingLight = mix(outgoingLight, mix(uPaintHigh, vec3(1.0), 0.7) * max(tint, vec3(0.85)), gleam);
    float edge = smoothstep(0.68, 0.82, kf);
    outgoingLight = mix(outgoingLight, uKLine * mix(ambTint, tint, 0.5), edge);
    outgoingLight += vec3(1.0, 0.95, 0.6) * uKAlpha.w * (1.0 - kf);
    diffuseColor.a = mix(mix(uKAlpha.x, uKAlpha.y, kf * kf), 1.0, max(edge, gleam)) * uKAlpha.z;
  }
`;

/** Selve geléen: malt, blank og halvgjennomsiktig, med konturen tegnet i kanten. */
export function jellyMaterial(u: JellyUniforms): THREE.MeshLambertMaterial {
  const mat = paintedMaterial(
    { palette: JELLY_GREEN, local: true, wrap: 0.75, soft: 0.07, shade: 0.62, toneScale: 0.84, translucency: 0.35, gloss: 1, rim: 0.22 },
    { transparent: true, depthWrite: false, emissive: '#ffffff', emissiveIntensity: 0 },
  );
  deformable(mat, u, 'body', true);
  const before = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <opaque_fragment>', `${FRAG_JELLY}\n#include <opaque_fragment>`);
  };
  return mat;
}

/** Skyggen kroppen kaster, i samme form som det du ser. */
export function jellyDepthMaterial(u: JellyUniforms): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  return deformable(mat, u, 'depth', true);
}

/** Setter fargene: 0 = grønn og blid, 1 = rød og rasende. */
const a = new THREE.Color();
const b = new THREE.Color();
export function tintJelly(mat: THREE.MeshLambertMaterial, u: JellyUniforms, rage: number): void {
  const p = mat.userData.paint as Record<string, { value: THREE.Color }>;
  const mix = (to: THREE.Color, g: string, r: string) => to.copy(a.set(g)).lerp(b.set(r), rage);
  mix(p.uPaintShadow!.value, JELLY_GREEN.shadow, JELLY_RED.shadow);
  mix(p.uPaintMid!.value, JELLY_GREEN.mid, JELLY_RED.mid);
  mix(p.uPaintLight!.value, JELLY_GREEN.light, JELLY_RED.light);
  mix(p.uPaintHigh!.value, JELLY_GREEN.highlight, JELLY_RED.highlight);
  mix(u.uKLine.value, LINE_GREEN, LINE_RED);
}
