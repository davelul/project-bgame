/**
 * Malte biter til kasser, tønner og knusbare steiner (se concept-art/props).
 *
 * Alle bitene tegnes med ett og samme tegnefilm-materiale: fargen ligger i
 * hjørnene (vertex colors), og treverket får årer tegnet i shaderen langs
 * planken. Da kan alle props tegnes samlet (se PropBatch.ts), og bitene som
 * flyr når noe knuses ser nøyaktig ut som de gjorde på den hele tingen.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ramp } from '../../player/apprentice/build';
import { outlineMaterial } from '../painted/outline';
import { pieceGeometry } from '../destruction/build';
import type { PieceMaterial, PieceSpec } from '../destruction/pieces';

interface Look {
  color: string;
  /** Hvor tydelige treårene er (0 = ingen). */
  grain: number;
  /** Hvor mye fargen varierer fra bit til bit og flate til flate. */
  jitter: number;
  /** Lyser av seg selv (krystaller). */
  glow?: number;
  /** Stein: mose på flatene som vender opp. */
  mossy?: boolean;
}

const LOOKS: Partial<Record<PieceMaterial, Look>> = {
  oak: { color: '#bd833e', grain: 1, jitter: 0.07 },
  oakDark: { color: '#7d5232', grain: 1, jitter: 0.07 },
  oakLight: { color: '#cf9653', grain: 0.9, jitter: 0.06 },
  hoopIron: { color: '#585c66', grain: 0, jitter: 0.1 },
  granite: { color: '#8f8e88', grain: 0, jitter: 0.1, mossy: true },
  slate: { color: '#878981', grain: 0.25, jitter: 0.08, mossy: true },
  crackCoal: { color: '#1c1a1d', grain: 0, jitter: 0.02 },
  mossProp: { color: '#669138', grain: 0, jitter: 0.14 },
  crystal: { color: '#4fd3ea', grain: 0, jitter: 0.12, glow: 0.55 },
  mushroom: { color: '#d9783a', grain: 0, jitter: 0.08 },
  stem: { color: '#efe1c4', grain: 0, jitter: 0.04 },
  burnt: { color: '#3b2717', grain: 0, jitter: 0.05 },
};

const MOSS = new THREE.Color('#669138');
const MOSS_LIGHT = new THREE.Color('#8db14e');
/** Konturen rundt props: tynn, varm mørkebrun (som resten av den malte skogen). */
export const PROP_LINE = { thickness: 0.012, color: '#2b1e16' } as const;

/** Er dette en malt prop-bit (tegnes med prop-materialet)? */
export function isPainted(m: PieceMaterial): boolean {
  return m in LOOKS;
}

/** Fargefrø per bit, så en bit beholder fargene sine når den flyttes (skadet) eller flyr. */
const seeds = new WeakMap<PieceSpec, number>();
export function setSeed(p: PieceSpec, seed: number): PieceSpec {
  seeds.set(p, seed);
  return p;
}
export function seedOf(p: PieceSpec): number {
  return seeds.get(p) ?? Math.abs(Math.round((p.pos[0] * 73.1 + p.pos[1] * 19.7 + p.pos[2] * 41.3) * 1000)) % 9973;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Enkel glatt støy i 3D (0–1), til mose og fargeflekker. */
function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const h = (a: number, b: number, c: number) => hash((xi + a) * 157 + (yi + b) * 113 + (zi + c) * 71);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v),
    l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v),
    w,
  );
}

/**
 * Akser for treårene i bitens eget rom: årene går langs den lengste siden.
 * Gir [u-akse, v-akse] (0 = x, 1 = y, 2 = z), eller null for bit uten årer.
 */
function grainAxes(p: PieceSpec): [number, number] | null {
  if (p.shape === 'box') {
    const order = [0, 1, 2].sort((a, b) => p.half[b]! - p.half[a]!);
    return [order[0]!, order[1]!];
  }
  if (p.shape === 'stave') return [1, 0];
  if (p.shape === 'cylinder') return [0, 2];
  if (p.shape === 'hull') return [0, 1];
  return null;
}

const painted = new WeakMap<PieceSpec, THREE.BufferGeometry>();
const outlined = new WeakMap<PieceSpec, THREE.BufferGeometry>();

/**
 * Geometrien til en malt bit, i bitens eget rom, med farger og årer.
 * Fargene regnes ut med biten på plass i tingen (mose på det som vender opp).
 */
export function paintedGeometry(p: PieceSpec): THREE.BufferGeometry {
  let g = painted.get(p);
  if (g) return g;
  const look = LOOKS[p.material] ?? { color: '#ff00ff', grain: 0, jitter: 0 };
  const src = pieceGeometry(p);
  const flat = src.index ? src.toNonIndexed() : src.clone();
  g = new THREE.BufferGeometry();
  g.setAttribute('position', flat.getAttribute('position'));
  flat.dispose();
  if (p.shape === 'hull') src.dispose();
  g.computeVertexNormals();
  // Steinklumper (og mose, sopp): myke normaler, så de ser avrundede ut og ikke
  // som store flate fasetter. Sprekkene mellom klumpene gir den kantete formen.
  if (p.shape === 'hull' || p.shape === 'band') smoothNormals(g);

  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const vn = new THREE.Vector3(), vp = new THREE.Vector3();
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const paint = new Float32Array(count * 4);
  const seed = seedOf(p);
  const base = new THREE.Color(look.color);
  // Hver bit har sin egen tone (planker er aldri helt like)
  const pieceTone = 1 + (hash(seed) - 0.5) * 2 * look.jitter;
  const warm = (hash(seed + 7) - 0.5) * look.jitter * 0.6;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rot));
  const at = new THREE.Vector3(...p.pos);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const n = new THREE.Vector3(), mid = new THREE.Vector3();
  const col = new THREE.Color();
  const axes = look.grain > 0 ? grainAxes(p) : null;
  for (let i = 0; i < count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize().applyQuaternion(q);
    mid.copy(a).add(b).add(c).multiplyScalar(1 / 3).applyQuaternion(q).add(at);
    col.copy(base);
    // Flatene får hver sin lille tone, som penselstrøk
    const faceTone = pieceTone * (1 + (noise3(mid.x * 9 + seed, mid.y * 9, mid.z * 9) - 0.5) * look.jitter * 1.4);
    col.multiplyScalar(faceTone);
    col.r *= 1 + warm;
    col.b *= 1 - warm;
    // Undersiden ligger i skygge
    if (n.y < -0.4) col.multiplyScalar(0.82);
    for (let k = 0; k < 3; k++) {
      const v = i + k;
      let r = col.r, gg = col.g, bb = col.b;
      if (look.mossy) {
        // Mose der steinen vender opp, i myke flekker (per hjørne, så kantene blir myke)
        vn.fromBufferAttribute(nrm, v).applyQuaternion(q);
        vp.fromBufferAttribute(pos, v).applyQuaternion(q).add(at);
        if (vn.y > 0.2) {
          const m = noise3(vp.x * 6 + seed * 0.13, vp.y * 5, vp.z * 6);
          const amount = THREE.MathUtils.smoothstep(vn.y, 0.2, 0.65) * THREE.MathUtils.smoothstep(m, 0.32, 0.55);
          if (amount > 0) {
            const mc = MOSS.clone().lerp(MOSS_LIGHT, noise3(vp.x * 15, vp.y * 15, vp.z * 15));
            r += (mc.r - r) * amount;
            gg += (mc.g - gg) * amount;
            bb += (mc.b - bb) * amount;
          }
        }
      }
      colors[v * 3] = r;
      colors[v * 3 + 1] = gg;
      colors[v * 3 + 2] = bb;
      if (axes) {
        const lp = [pos.getX(v), pos.getY(v), pos.getZ(v)];
        paint[v * 4] = lp[axes[0]]! + seed * 0.37;
        paint[v * 4 + 1] = lp[axes[1]]! + seed * 0.11;
        paint[v * 4 + 2] = look.grain;
      }
      paint[v * 4 + 3] = look.glow ?? 0;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aPaint', new THREE.BufferAttribute(paint, 4));
  g.userData.shared = true;
  painted.set(p, g);
  return g;
}

/** Myke normaler på en geometri uten indeks: hjørner på samme sted deler normal. */
function smoothNormals(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const sum = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    // Vektet etter areal (krysset er ikke normalisert)
    const n = c.clone().sub(b).cross(a.clone().sub(b));
    for (let k = 0; k < 3; k++) {
      const kk = key(i + k);
      const s = sum.get(kk);
      if (s) s.add(n);
      else sum.set(kk, n.clone());
    }
  }
  for (let i = 0; i < pos.count; i++) {
    const n = sum.get(key(i))!.clone().normalize();
    nrm.setXYZ(i, n.x, n.y, n.z);
  }
  nrm.needsUpdate = true;
}

/**
 * Formen til konturen: samme bit med myke normaler, så den vrengte kopien
 * blir hel rundt hjørnene.
 */
export function outlineGeometry(p: PieceSpec): THREE.BufferGeometry {
  let g = outlined.get(p);
  if (g) return g;
  const src = pieceGeometry(p);
  const only = new THREE.BufferGeometry();
  only.setAttribute('position', (src.index ? src.toNonIndexed() : src).getAttribute('position').clone());
  if (p.shape === 'hull') src.dispose();
  g = mergeVertices(only, 1e-4);
  only.dispose();
  g.computeVertexNormals();
  g.userData.shared = true;
  outlined.set(p, g);
  return g;
}

/** Store nok til å få kontur (nagler og små runestreker slipper). */
export function hasOutline(p: PieceSpec): boolean {
  if (p.shape === 'box') return Math.min(p.half[0], p.half[1], p.half[2]) > 0.004 && Math.max(...p.half) > 0.03;
  if (p.shape === 'hull') {
    let m = 0;
    for (let i = 0; i < p.points.length; i += 3) m = Math.max(m, Math.hypot(p.points[i]!, p.points[i + 1]!, p.points[i + 2]!));
    return m > 0.035;
  }
  if (p.shape === 'cylinder') return p.radius > 0.05;
  return true;
}

/**
 * Prop-materialet: tegnefilmlys i tre trinn (som magikeren og bossene),
 * fargen fra hjørnene, treårer tegnet langs plankene og lys i krystallene.
 */
export const propMaterial = (() => {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPaint;\nvarying vec4 vPaint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaint = aPaint;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vPaint;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vPaint.z > 0.0) {
          // Årer: tynne mørke linjer langs planken som bukter seg litt, og lange lyse/mørke drag
          float w = vPaint.y * 95.0 + sin(vPaint.x * 6.0 + vPaint.y * 21.0) * 1.4 + sin(vPaint.x * 1.7 + vPaint.y * 5.0) * 2.2;
          float line = smoothstep(0.78, 0.97, abs(sin(w)));
          float streak = sin(vPaint.y * 31.0 + sin(vPaint.x * 2.3) * 1.5) * 0.5 + 0.5;
          float knot = smoothstep(0.93, 0.99, sin(vPaint.x * 9.0 + vPaint.y * 4.0) * sin(vPaint.y * 13.0 - vPaint.x * 3.0));
          diffuseColor.rgb *= 1.0 - vPaint.z * (0.26 * line + 0.1 * streak + 0.25 * knot);
        }`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n// Litt egenlys, så skyggesiden blir malt og ikke svart (som resten av skogen)\ntotalEmissiveRadiance += diffuseColor.rgb * (vPaint.w * 0.85 + 0.09);');
  };
  m.customProgramCacheKey = () => 'prop-paint-v1';
  return m;
})();

export const propOutlineMaterial = outlineMaterial(PROP_LINE.thickness, PROP_LINE.color);

/**
 * En løs bit (når tingen er knust): malt bit med kontur hvis den er malt,
 * ellers null (da lager Destruction en vanlig bit).
 */
export function paintedDebrisMesh(p: PieceSpec, outline = true): THREE.Mesh | null {
  if (!isPainted(p.material)) return null;
  const m = new THREE.Mesh(paintedGeometry(p), propMaterial);
  m.position.set(...p.pos);
  m.rotation.set(...p.rot);
  m.castShadow = true;
  m.receiveShadow = true;
  if (outline) paintedOutline(m, p);
  return m;
}

/** Gir en løs malt bit kontur (når den tegnes for seg selv). */
export function paintedOutline(m: THREE.Mesh, p: PieceSpec): void {
  if (!hasOutline(p)) return;
  const o = new THREE.Mesh(outlineGeometry(p), propOutlineMaterial);
  o.raycast = () => {};
  m.add(o);
}
