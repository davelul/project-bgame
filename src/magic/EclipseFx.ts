import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, valueNoise2D } from '../core/random';
import { glowTexture } from '../player/apprentice/textures';
import { ramp, lineMaterial } from '../player/apprentice/build';
import { boulder } from '../world/painted/boulder';
import { buildPaintedTree, createPaintedTree, PaintedTreeMaterials, PINE_PALETTE, type PaintedTreeGeometry } from '../world/painted/PaintedTree';
import { ECLIPSE, ECLIPSE_T, eclipseAmount, planetFall, planetRadius, waveAt } from './eclipseMath';
import { blazeGeometry, blazeMaterial, Glints } from './paintFx';

/**
 * Det ultimaten Eclipse viser i verden (bildet på skjermen, lysbøyingen og
 * blitsen er i render/PostFx):
 *
 * - Den svarte sola: en kolsvart skive med gull-hvit og fiolett korona,
 *   langt ute på himmelen over der planeten samles.
 * - Den gylne auraen: runeringer som kretser rundt lærlingen mens han svever.
 * - Planeten: trær og kampesteiner rives opp fra bakken, spiraler opp i
 *   lufta med lysstriper etter seg og låses fast i en voksende klode av
 *   jord og stein, mens fiolett-gylne gravitasjonsbånd virvler rundt den.
 * - Fallet: kloden styrter innhyllet i en brennende atmosfære, og skyggen
 *   og varselsringen vokser på bakken under den.
 * - Nedslaget: en blendende kjerne, lysringer, en fiolett arkan-bølge med
 *   elektrisk kant og en tårnhøy, malt støvvegg som ruller ut over dalen.
 */

/** Noe som rives opp: et tre fra skogen eller en stein. */
export interface EclipseSource {
  kind: 'tree' | 'rock';
  x: number;
  y: number;
  z: number;
  /** Treets høyde eller steinens radius (m). */
  size: number;
  /** Nummeret i skogen (trær som rives bort for godt). */
  index?: number;
}

const GOLD = new THREE.Color('#ffd266');
const PALE = new THREE.Color('#fff1b8');
const VIOLET = new THREE.Color('#8c4dff');
const LILAC = new THREE.Color('#c9a6ff');
const EMBER = new THREE.Color('#ff9a3c');
const WHITE = new THREE.Color('#fff8e8');

/** Så mange biter klodens byggesteiner kan ha. */
const MAX_TREES = 24;
const MAX_ROCKS = 70;

const rnd = (r: () => number, a: number, b: number) => a + r() * (b - a);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

// --- Geometri -----------------------------------------------------------------------

function colorize(g: THREE.BufferGeometry, paint: (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Color) => void): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    paint(pos.getX(i), pos.getY(i), pos.getZ(i), nor.getX(i), nor.getY(i), nor.getZ(i), c);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Høyden trærne bygges i (m); de skaleres til treet de er en kopi av. */
export const KIT_HEIGHT = 10;
/** Så høyt et tre kan være når det sitter på planeten (m). */
const PLANET_TREE = 6.5;

/**
 * Malte trær (de samme som i skogen) som kan rives opp: noen få former
 * som deles av alle kopiene, både furuer og løvtrær.
 */
export class TreeKit {
  private readonly geos: PaintedTreeGeometry[] = [];
  private readonly pine = new PaintedTreeMaterials(PINE_PALETTE);
  private readonly leafy = new PaintedTreeMaterials();
  constructor() {
    for (let i = 0; i < 5; i++) this.geos.push(buildPaintedTree({ height: KIT_HEIGHT, trunkRadius: KIT_HEIGHT * (i < 3 ? 0.024 : 0.03), style: i < 3 ? 'pine' : 'dense', seed: 500 + i * 17, detail: 0.7 }));
  }
  /** Et tre (høyde `KIT_HEIGHT`, roten i origo). `i` velger form. */
  make(i: number): THREE.Group {
    const n = ((i % this.geos.length) + this.geos.length) % this.geos.length;
    return createPaintedTree(this.geos[n]!, n < 3 ? this.pine : this.leafy);
  }
}

/** Kampestein (radius 1) med grå sider, varme høylys og mose på toppen. */
export function rockGeometry(seed: number): THREE.BufferGeometry {
  const g = boulder(createRng(seed), 1, 0.8, 3);
  const grey = [new THREE.Color('#5d6170'), new THREE.Color('#8a8c8e'), new THREE.Color('#b9b4a4')];
  const moss = new THREE.Color('#4f8a3a');
  return colorize(g, (x, y, z, nx, ny, nz, c) => {
    const l = nx * 0.4 + ny * 0.5 + nz * 0.2;
    c.copy(l > 0.35 ? grey[2]! : l > -0.15 ? grey[1]! : grey[0]!);
    const m = ny + (valueNoise2D(x * 2 + 5, z * 2 + y, seed) - 0.5) * 0.9;
    if (m > 0.45) c.lerp(moss, 0.85);
  });
}

/** Jordklumpen i kjernen av kloden: brun jord, grå stein og mose, ujevn som en liten måne. */
function coreGeometry(): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 4);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = valueNoise2D(v.x * 1.7 + v.y, v.z * 1.7 - v.y, 3) * 0.6 + valueNoise2D(v.x * 4 + v.z, v.y * 4, 9) * 0.25;
    v.multiplyScalar(0.84 + n * 0.32);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const earth = [new THREE.Color('#3b2a22'), new THREE.Color('#5e4130'), new THREE.Color('#86694c')];
  const stone = new THREE.Color('#7d7f86');
  const moss = new THREE.Color('#467d36');
  return colorize(g, (x, y, z, nx, ny, nz, c) => {
    const l = nx * 0.3 + ny * 0.5 + nz * 0.3;
    c.copy(l > 0.3 ? earth[2]! : l > -0.2 ? earth[1]! : earth[0]!);
    const s = valueNoise2D(x * 3 + 1, z * 3 + y * 2, 21);
    if (s > 0.62) c.lerp(stone, 0.8);
    const m = valueNoise2D(x * 2.3 - y, z * 2.3 + 4, 33);
    if (m > 0.58) c.lerp(moss, 0.75);
  });
}

/** En flat ring (ytterkant 1) i xz-planet: `u` rundt, `v` fra inner- til ytterkant. */
function ringGeometry(inner: number, segments = 128): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    pos.push(c * inner, 0, s * inner, c, 0, s);
    uv.push(i / segments, 0, i / segments, 1);
    if (i < segments) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** En åpen sylinder (radius 1, høyde 1 fra bunnen): `u` rundt, `v` opp. */
function wallGeometry(segments = 96): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, segments, 4, true).translate(0, 0.5, 0);
  return g;
}

// --- Materialer ---------------------------------------------------------------------

const QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const HASH = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }`;

const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false, side: THREE.DoubleSide } as const;
/** Ferdig ganget med alfa: mørke deler dekker, lyse legges til. */
const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false } as const;

/** Den svarte sola: kolsvart skive, en tynn gull-hvit kant, korona-tunger fra gull til fiolett og mørke gravitasjonsbølger. */
function sunMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uGrow: { value: 0 } },
    vertexShader: QUAD_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAmount;
      uniform float uGrow;
      varying vec2 vUv;
      ${HASH}
      void main() {
        vec2 p = (vUv - 0.5) * 8.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float R = max(uGrow, 0.001);
        float disc = smoothstep(R + 0.012, R - 0.012, r);
        float out1 = max(r - R, 0.0);
        // Korona: tunger som slikker ut fra kanten og driver sakte rundt
        float s = vnoise(vec2(a * 5.0 + uTime * 0.15, uTime * 0.35)) * 0.6 + vnoise(vec2(a * 13.0 - uTime * 0.25, 4.0 + uTime * 0.5)) * 0.4;
        float tongues = exp(-out1 / (0.16 + 0.55 * s * s)) * (0.4 + 0.9 * s);
        float rim = exp(-out1 / 0.025) * 2.4 + exp(-out1 / 0.09) * 0.9;
        float haze = exp(-out1 / 1.1) * 0.35;
        vec3 col = vec3(1.0, 0.96, 0.84) * rim + mix(vec3(1.0, 0.82, 0.3), vec3(0.55, 0.3, 1.0), smoothstep(0.0, 0.7, out1)) * tongues + vec3(0.45, 0.25, 0.95) * haze;
        col *= step(R, r) * smoothstep(0.2, 0.9, uGrow);
        // Gravitasjonsbølger: mørke ringer som brer seg utover
        float wav = 0.0;
        for (int i = 0; i < 3; i++) {
          float rr = R * 1.3 + fract(uTime * 0.18 + float(i) / 3.0) * 2.6;
          wav += exp(-pow((r - rr) / 0.05, 2.0)) * (1.0 - fract(uTime * 0.18 + float(i) / 3.0));
        }
        float dark = max(disc, wav * 0.35 * step(R, r));
        // Svakt fiolett skjær inne i skiva, så den ikke er et hull
        vec3 inside = vec3(0.03, 0.015, 0.06) * smoothstep(R * 0.6, R, r);
        float fade = smoothstep(4.0, 2.6, r);
        vec3 rgb = (col * (1.0 - disc) * fade + inside * disc) * uAmount;
        gl_FragColor = vec4(rgb + vec3(0.02, 0.01, 0.04) * dark * uAmount, dark * uAmount);
      }`,
    ...PREMUL,
    depthTest: true,
    fog: false,
  });
}

/** Runeringen: rekker med glødende tegn mellom to tynne gulllinjer. */
function runeMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uPulse: { value: 0 }, uSeed: { value: seed } },
    vertexShader: QUAD_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform float uPulse;
      uniform float uSeed;
      varying vec2 vUv;
      ${HASH}
      void main() {
        float v = vUv.y;
        float edge = exp(-pow((v - 0.08) / 0.035, 2.0)) + exp(-pow((v - 0.92) / 0.035, 2.0));
        float n = 56.0;
        float cell = floor(vUv.x * n);
        vec2 q = vec2(fract(vUv.x * n), (v - 0.22) / 0.56);
        float h = hash(vec2(cell, uSeed));
        float h2 = hash(vec2(cell + 7.0, uSeed));
        float glyph = 0.0;
        if (q.y > 0.0 && q.y < 1.0 && h > 0.15) {
          // Et tegn: en stav, og en eller to greiner eller tverrstreker
          float w = 0.09;
          glyph += smoothstep(w, w * 0.4, abs(q.x - 0.5));
          float yb = 0.25 + 0.5 * h2;
          glyph += smoothstep(w, w * 0.4, abs(q.y - yb)) * step(0.2, q.x) * step(q.x, 0.8) * step(0.45, h);
          float diag = abs((q.y - 0.5) - (q.x - 0.5) * (h2 > 0.5 ? 1.0 : -1.0));
          glyph += smoothstep(w, w * 0.4, diag) * step(h, 0.7) * step(0.3, q.y);
        }
        glyph = min(glyph, 1.0);
        float flick = 0.75 + 0.25 * sin(uTime * 6.0 + cell * 1.7);
        vec3 col = vec3(1.0, 0.82, 0.4) * edge * 0.9 + vec3(1.0, 0.94, 0.72) * glyph * flick;
        col *= 1.0 + uPulse * 1.5;
        gl_FragColor = vec4(col * uAlpha, 0.0);
      }`,
    ...ADD,
  });
}

/** Gravitasjonsbånd: tynne bånd av strømmende fiolett og gull lys. */
function bandMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uSeed: { value: seed } },
    vertexShader: QUAD_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform float uSeed;
      varying vec2 vUv;
      ${HASH}
      void main() {
        float v = abs(vUv.y - 0.5) * 2.0;
        float flow = vnoise(vec2(vUv.x * 24.0 - uTime * 3.0, uSeed)) * 0.65 + vnoise(vec2(vUv.x * 60.0 - uTime * 5.0, uSeed + 3.0)) * 0.35;
        float core = exp(-v * v * 18.0);
        float dash = smoothstep(0.35, 0.75, flow);
        vec3 col = mix(vec3(0.55, 0.3, 1.0), vec3(1.0, 0.86, 0.45), core * dash) * (core * (0.4 + 1.4 * dash) + exp(-v * 3.0) * 0.25);
        gl_FragColor = vec4(col * uAlpha, 0.0);
      }`,
    ...ADD,
  });
}

/** Tynn lysring på bakken (varsel og sjokkbølge): `uWidth` = andel av radiusen, `uJag` = elektrisk, taggete kant. */
function groundRingMaterial(core: THREE.Color, edge: THREE.Color, jag: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uCore: { value: core.clone() }, uEdge: { value: edge.clone() }, uJag: { value: jag } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vW;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uCore;
      uniform vec3 uEdge;
      uniform float uJag;
      varying vec2 vUv;
      varying vec3 vW;
      ${HASH}
      void main() {
        float near = smoothstep(2.0, 10.0, distance(vW, cameraPosition));
        float j = (vnoise(vec2(vUv.x * 180.0, uTime * 14.0)) - 0.5) * uJag + (vnoise(vec2(vUv.x * 40.0, uTime * 3.0)) - 0.5) * uJag * 0.6;
        float v = vUv.y + j;
        float line = exp(-pow((v - 0.75) / 0.06, 2.0));
        float trail = smoothstep(0.0, 0.75, v) * step(v, 0.75) * 0.35;
        float spark = step(0.93, hash(vec2(floor(vUv.x * 300.0), floor(uTime * 20.0)))) * exp(-pow((v - 0.75) / 0.12, 2.0)) * uJag * 3.0;
        vec3 col = uCore * line * 1.6 + uEdge * (trail + line * 0.5) + uCore * spark;
        gl_FragColor = vec4(col * uAlpha * near, 0.0);
      }`,
    ...ADD,
  });
}

/** Skyggen av planeten på bakken: en myk, mørk flekk som vokser når den nærmer seg. */
function shadowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uAlpha: { value: 0 } },
    vertexShader: QUAD_VERT,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.35, r) * uAlpha;
        gl_FragColor = vec4(vec3(0.03, 0.02, 0.08) * a, a);
      }`,
    ...PREMUL,
  });
}

/**
 * Den malte støvveggen: rullende skyer av lysebrunt og grått støv, lys
 * topp mot himmelen og mørkere bunn, som rives opp i toppen og tynnes ut.
 */
function dustWallMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uErode: { value: 0 }, uLight: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vW;
      ${HASH}
      void main() {
        vUv = uv;
        vec3 p = position;
        // Bulker ut i store puffer, mest øverst
        float b = vnoise(vec2(uv.x * 26.0, uv.y * 3.0 - uTime * 0.6)) - 0.5;
        p.xz *= 1.0 + b * 0.05 * uv.y;
        p.y *= 1.0 + (vnoise(vec2(uv.x * 14.0, 7.0)) - 0.5) * 0.5;
        vN = normalize(normalMatrix * vec3(position.x, 0.0, position.z));
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform float uErode;
      uniform float uLight;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vW;
      ${HASH}
      void main() {
        float u = vUv.x * 40.0;
        float n = vnoise(vec2(u, vUv.y * 4.0 - uTime * 0.7)) * 0.55 + vnoise(vec2(u * 2.3, vUv.y * 9.0 - uTime * 1.2)) * 0.3 + vnoise(vec2(u * 5.0, vUv.y * 18.0)) * 0.15;
        // Bølget topp av puffer, og hull som åpner seg når den tynnes ut
        float top = 0.62 + 0.38 * vnoise(vec2(u * 0.7, 2.0 + uTime * 0.2));
        float a = smoothstep(top, top - 0.18, vUv.y) * smoothstep(0.0, 0.05, vUv.y);
        a *= smoothstep(uErode - 0.05, uErode + 0.12, n);
        if (a < 0.02) discard;
        // Malte toner: lys topp, mellomtone og mørk bunn i tydelige trinn
        float l = vUv.y * 0.8 + (n - 0.5) * 0.9 + 0.15;
        vec3 c = l > 0.72 ? vec3(0.86, 0.76, 0.62) : l > 0.48 ? vec3(0.68, 0.58, 0.46) : l > 0.26 ? vec3(0.5, 0.44, 0.4) : vec3(0.34, 0.3, 0.32);
        c *= uLight;
        // Tones ut når veggen ruller forbi kameraet, så bildet ikke blir én flat sky
        float near = smoothstep(3.0, 16.0, distance(vW, cameraPosition));
        float al = a * uAlpha * near;
        gl_FragColor = vec4(c * al, al);
        #include <colorspace_fragment>
      }`,
    ...PREMUL,
    side: THREE.DoubleSide,
  });
}

/**
 * Sprekkene i bakken mens tiden står etter treffet: taggete, glødende årer
 * som skyter ut fra planeten (`uGrow` 0–1), hvit-gull innerst og fiolett ytterst.
 */
function cracksMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGrow: { value: 0 }, uAlpha: { value: 0 } },
    vertexShader: QUAD_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGrow;
      uniform float uAlpha;
      varying vec2 vUv;
      ${HASH}
      float cracks(float r, float a, float n, float seed, float grow) {
        // Årene slingrer mer jo lenger ut de kommer
        float t = a / 6.28318 * n + (vnoise(vec2(r * 13.0, a * 2.0 + seed)) - 0.5) * (0.5 + r * 1.6);
        float cell = floor(t);
        float f = abs(fract(t) - 0.5);
        float len = (0.3 + 0.7 * hash(vec2(cell, seed))) * grow;
        float w = 0.006 / max(r, 0.02) * n * (1.0 - r / max(len, 1e-3) * 0.7);
        return smoothstep(w, w * 0.25, f) * step(r, len) * step(0.25, hash(vec2(cell, seed + 4.0)));
      }
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float c = cracks(r, a, 17.0, 1.0, uGrow) + cracks(r, a, 41.0, 7.0, uGrow * 0.6) * 0.6;
        float glow = exp(-r / (0.05 + 0.1 * uGrow)) * 1.6;
        float flick = 0.8 + 0.2 * vnoise(vec2(a * 9.0, uTime * 22.0));
        vec3 col = mix(vec3(1.0, 0.96, 0.84), vec3(0.62, 0.36, 1.0), smoothstep(0.1, 0.8, r / max(uGrow, 0.05)));
        gl_FragColor = vec4((col * c * flick + vec3(1.0, 0.92, 0.7) * glow) * uAlpha * smoothstep(1.0, 0.85, r), 0.0);
      }`,
    ...ADD,
  });
}

/** Trykkbølgen som en kuppel av lys over nedslaget: lysest langs kanten og nede ved bakken. */
function domeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vW;
      varying vec3 vP;
      void main() {
        vP = position;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      varying vec3 vN;
      varying vec3 vW;
      varying vec3 vP;
      ${HASH}
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vW))), 2.2);
        float a = atan(vP.z, vP.x);
        float rip = vnoise(vec2(a * 7.0, vP.y * 9.0 - uTime * 5.0)) * 0.6 + vnoise(vec2(a * 19.0, vP.y * 22.0 - uTime * 9.0)) * 0.4;
        float low = exp(-vP.y * 7.0);
        vec3 col = mix(vec3(0.5, 0.3, 1.0), vec3(1.0, 0.95, 0.82), clamp(f * 1.2 + low * 0.6, 0.0, 1.0));
        float near = smoothstep(4.0, 25.0, distance(vW, cameraPosition));
        gl_FragColor = vec4(col * (f * f * (0.5 + rip) + low * f * (0.4 + rip * 0.5)) * uAlpha * near, 0.0);
      }`,
    ...ADD,
  });
}

/** Lyssøyla som står rett til værs der planeten traff: hvit kjerne, gull og fiolett som strømmer oppover. */
function pillarMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vW;
      void main() {
        vUv = uv;
        vN = normalize(mat3(modelMatrix) * vec3(position.x, 0.0, position.z));
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vW;
      ${HASH}
      void main() {
        vec3 v = normalize(cameraPosition - vW);
        v.y = 0.0;
        float core = pow(abs(dot(normalize(vN), normalize(v))), 1.6);
        float streak = vnoise(vec2(vUv.x * 60.0, vUv.y * 9.0 - uTime * 7.0)) * 0.6 + vnoise(vec2(vUv.x * 17.0, vUv.y * 3.0 - uTime * 3.0)) * 0.4;
        float top = 1.0 - smoothstep(0.25, 1.0, vUv.y);
        vec3 col = mix(vec3(0.55, 0.32, 1.0), vec3(1.0, 0.85, 0.5), streak) * (0.5 + streak) + vec3(1.0, 0.97, 0.9) * core * core * 1.5;
        gl_FragColor = vec4(col * core * top * uAlpha, 0.0);
      }`,
    ...ADD,
  });
}

/** Lyset i nedslaget sett rett forfra: en blendende kjerne og ringer av hvitt-gull lys og fiolett elektrisitet. */
function gloryMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uK: { value: 0 }, uAlpha: { value: 0 } },
    vertexShader: QUAD_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uK;
      uniform float uAlpha;
      varying vec2 vUv;
      ${HASH}
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float core = exp(-r / (0.06 + 0.06 * (1.0 - uK))) * 2.0 + exp(-r / 0.22) * 0.6;
        float r1 = 0.15 + 0.55 * uK;
        float r2 = 0.1 + 0.85 * uK;
        float ring1 = exp(-pow((r - r1) / 0.012, 2.0)) * 1.3 + exp(-pow((r - r1) / 0.05, 2.0)) * 0.35;
        float jag = (vnoise(vec2(a * 30.0, uTime * 18.0)) - 0.5) * 0.04;
        float ring2 = exp(-pow((r - r2 - jag) / 0.008, 2.0)) * 1.6 + exp(-pow((r - r2) / 0.04, 2.0)) * 0.25;
        vec3 col = vec3(1.0, 0.97, 0.88) * core + vec3(1.0, 0.86, 0.5) * ring1 + vec3(0.62, 0.42, 1.0) * ring2;
        col *= smoothstep(1.0, 0.85, r);
        gl_FragColor = vec4(col * uAlpha, 0.0);
      }`,
    ...ADD,
    depthTest: false,
  });
}

/**
 * Tegnefilm-materiale med fargene i hjørnene og en lysende kant: koronaen
 * og gravitasjonen tenner en gull-fiolett rand rundt alt som samles, så
 * kloden leses mot den mørke himmelen.
 */
function rimToon(rim: { value: number }): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, color: '#ffffff' });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRim = rim;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRim;')
      .replace(
        '#include <opaque_fragment>',
        `float rimK = smoothstep(0.82, 0.97, 1.0 - abs(dot(normalize(normal), normalize(vViewPosition))));
        outgoingLight += vec3(1.0, 0.78, 0.42) * rimK * 0.35 * uRim + diffuseColor.rgb * 0.28 * uRim;
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'eclipse-rim-toon';
  return m;
}

// --- Bitene ---------------------------------------------------------------------------

interface Piece {
  kind: 'tree' | 'rock';
  /** Nummeret blant kopiene av sitt slag. */
  slot: number;
  size: number;
  /** Der den sto, og når den løsner og når den når kloden (s). */
  from: THREE.Vector3;
  start: number;
  arrive: number;
  turns: number;
  /** Der den sitter på kloden: retning ut fra midten, og vridning. */
  dir: THREE.Vector3;
  spin: number;
  qFrom: THREE.Quaternion;
  qTo: THREE.Quaternion;
  tumble: THREE.Vector3;
  source?: EclipseSource;
  ripped: boolean;
  /** Etter nedslaget eller bruddet: fart og spinn mens den faller. */
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Quaternion;
  spinAxis: THREE.Vector3;
  spinRate: number;
  free: boolean;
  scale: number;
  /** Treet (malt, som i skogen). */
  obj?: THREE.Object3D;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

export interface EclipseCallbacks {
  /** Bakken der bitene rives opp: støv og jord (størrelse 0–1). */
  dust?: (x: number, y: number, z: number, size: number) => void;
  /** Et tre eller en stein rives opp (et ekte tre er borte resten av runden). */
  uproot?: (source: EclipseSource) => void;
}

export class EclipseFx {
  readonly group = new THREE.Group();
  /** Det som skal skje i verden når bitene rives opp. */
  cb: EclipseCallbacks = {};
  /** Hvor langt (ekte s) kastet er kommet, og om det er i gang. */
  active = false;
  private t = 0;
  private time = 0;
  /** Brutt (knappen sluppet for tidlig): sekunder siden. */
  private broken = -1;
  private brokenAt = 0;
  private readonly caster = new THREE.Vector3();
  readonly target = new THREE.Vector3();
  readonly centre = new THREE.Vector3();
  /** Der den svarte sola står på himmelen (sett fra der kastet begynte), og radiusen. */
  readonly sunAt = new THREE.Vector3();
  sunRadius = 30;
  private readonly sunDir = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();

  private readonly pieces: Piece[] = [];
  private readonly kit = new TreeKit();
  private readonly treePool: THREE.Object3D[] = [];
  private readonly treeGroup = new THREE.Group();
  private readonly rocks: THREE.InstancedMesh;
  private readonly rockLines: THREE.InstancedMesh;
  private readonly core: THREE.Mesh;
  private readonly coreLine: THREE.Mesh;
  private readonly planet = new THREE.Group();
  private readonly planetQ = new THREE.Quaternion();
  private readonly bands: THREE.Mesh[] = [];
  private readonly runes: THREE.Mesh[] = [];
  private readonly aura: THREE.Group = new THREE.Group();
  private readonly sun: THREE.Mesh;
  private readonly atmo: THREE.Mesh;
  private readonly atmoMat: THREE.ShaderMaterial;
  private readonly warn: THREE.Mesh;
  private readonly shadow: THREE.Mesh;
  private readonly waveGold: THREE.Mesh;
  private readonly waveArc: THREE.Mesh;
  private readonly arcWall: THREE.Mesh;
  private readonly dustWall: THREE.Mesh;
  private readonly dustWall2: THREE.Mesh;
  private readonly glory: THREE.Mesh;
  private readonly cracks: THREE.Mesh;
  private readonly dome: THREE.Mesh;
  private readonly pillar: THREE.Mesh;
  private readonly pillarCore: THREE.Mesh;
  private readonly flare: THREE.Mesh;
  private readonly flareMat: THREE.ShaderMaterial;
  private readonly glints = new Glints(2200, glowTexture());
  private readonly rng = createRng(77);
  /** Planeten har truffet bakken (tiden står). */
  private landed = false;
  /** Smellet har gått: kloden er knust, og sjokkbølgen er på vei ut. */
  private impacted = false;
  /** Hvor lyst støvet er (følger dagslyset: mørkt mens sola er formørket). */
  dustLight = 1;
  /** Hvor sterkt kanten av kloden og bitene lyser. */
  private readonly rim = { value: 0 };

  constructor(private readonly groundAt: (x: number, z: number) => number) {
    this.group.name = 'eclipse';
    // Bitene: furuer og kampesteiner, alle i hver sin kopimengde (to tegnekall + konturer)
    const toonV = () => rimToon(this.rim);
    for (let i = 0; i < MAX_TREES; i++) {
      const tree = this.kit.make(i);
      tree.visible = false;
      this.treePool.push(tree);
      this.treeGroup.add(tree);
    }
    const rock = rockGeometry(5);
    this.rocks = new THREE.InstancedMesh(rock, toonV(), MAX_ROCKS);
    this.rockLines = new THREE.InstancedMesh(rock, lineMaterial('#2c241e', 0.035), MAX_ROCKS);
    for (const m of [this.rocks, this.rockLines]) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    this.rocks.castShadow = true;
    const coreGeo = coreGeometry();
    this.core = new THREE.Mesh(coreGeo, toonV());
    this.core.castShadow = true;
    this.coreLine = new THREE.Mesh(coreGeo, lineMaterial('#24180f', 0.02));
    this.planet.add(this.core, this.coreLine);
    // Gravitasjonsbåndene rundt kloden
    const bandGeo = ringGeometry(0.965);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(bandGeo, bandMaterial(i * 3.1));
      b.renderOrder = 5;
      b.frustumCulled = false;
      this.bands.push(b);
      this.group.add(b);
    }
    // Atmosfæren rundt kloden mens den faller
    this.atmoMat = blazeMaterial(['#fff8e0', '#ffe08a', '#ffad42', '#ff7a2e', '#b04dff', '#4a1d8c'], 2, true);
    // Bare baksiden tegnes: ilden synes rundt kanten og bak kloden, ikke foran den
    this.atmoMat.side = THREE.BackSide;
    this.atmo = new THREE.Mesh(blazeGeometry(4), this.atmoMat);
    this.atmo.renderOrder = 5;
    this.atmo.frustumCulled = false;
    // Auraen: tre runeringer
    const runeGeo = ringGeometry(0.82);
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(runeGeo, runeMaterial(i * 5 + 1));
      r.renderOrder = 6;
      r.frustumCulled = false;
      this.runes.push(r);
      this.aura.add(r);
    }
    this.sun = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sunMaterial());
    this.sun.renderOrder = -0.5;
    this.sun.frustumCulled = false;
    // Bakken: skyggen, varselsringen og sjokkbølgene
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadow = new THREE.Mesh(flat, shadowMaterial());
    this.warn = new THREE.Mesh(ringGeometry(0.9), groundRingMaterial(GOLD, new THREE.Color('#5a3d10'), 0.0));
    this.waveGold = new THREE.Mesh(ringGeometry(0.86), groundRingMaterial(WHITE, GOLD, 0.0));
    this.waveArc = new THREE.Mesh(ringGeometry(0.9), groundRingMaterial(LILAC, VIOLET, 0.18));
    this.arcWall = new THREE.Mesh(wallGeometry(), groundRingMaterial(LILAC, VIOLET, 0.25));
    this.dustWall = new THREE.Mesh(wallGeometry(), dustWallMaterial());
    this.dustWall2 = new THREE.Mesh(wallGeometry(), dustWallMaterial());
    this.glory = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), gloryMaterial());
    this.glory.renderOrder = 8;
    this.flareMat = blazeMaterial(['#ffffff', '#fff6d6', '#ffe08a', '#ffb347', '#a66bff', '#3a1a70'], 5, true);
    this.flare = new THREE.Mesh(blazeGeometry(4), this.flareMat);
    this.flare.renderOrder = 6;
    // Stillstanden og smellet: sprekker i bakken, kuppelen av trykk og lyssøyla
    this.cracks = new THREE.Mesh(flat, cracksMaterial());
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 20, 0, Math.PI * 2, 0, Math.PI / 2), domeMaterial());
    const pillarGeo = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0);
    this.pillar = new THREE.Mesh(pillarGeo, pillarMaterial());
    this.pillarCore = new THREE.Mesh(pillarGeo, pillarMaterial());
    for (const m of [this.dome, this.pillar, this.pillarCore]) m.renderOrder = 7;
    for (const m of [this.shadow, this.warn, this.waveGold, this.waveArc, this.arcWall, this.dustWall, this.dustWall2, this.glory, this.flare, this.cracks, this.dome, this.pillar, this.pillarCore]) {
      m.frustumCulled = false;
      if (m.renderOrder === 0) m.renderOrder = 3;
    }
    // Den indre bølgen stikker i lufta som en lav vegg av lys
    (this.arcWall.material as THREE.ShaderMaterial).uniforms.uJag!.value = 0.25;
    this.group.add(this.planet, this.treeGroup, this.rocks, this.rockLines, this.atmo, this.aura, this.sun, this.shadow, this.warn, this.waveGold, this.waveArc, this.arcWall, this.dustWall, this.dustWall2, this.cracks, this.dome, this.pillar, this.pillarCore, this.glory, this.flare, this.glints.mesh);
    this.hideAll();
  }

  private hideAll(): void {
    for (const o of this.group.children) o.visible = false;
    for (const t of this.treePool) t.visible = false;
    this.glints.mesh.visible = true;
  }

  get busy(): boolean {
    return this.active;
  }

  /** Hvor langt ut sjokkbølgen er kommet (m). */
  get waveRadius(): number {
    return this.impacted ? waveAt(this.t) * ECLIPSE.waveRadius : 0;
  }

  /**
   * Starter kastet. `feet` = der magikeren står, `target` = bakken der
   * planeten skal treffe, `eye` = kameraet, `sources` = trær og steiner
   * som kan rives opp (de nærmeste tas først).
   */
  start(feet: THREE.Vector3, target: THREE.Vector3, eye: THREE.Vector3, sources: EclipseSource[]): void {
    this.reset();
    this.active = true;
    this.t = 0;
    this.caster.copy(feet);
    this.target.copy(target);
    this.eye.copy(eye);
    this.centre.copy(target).setY(target.y + ECLIPSE.height);
    // Sola står litt over planeten sett fra kameraet, så kloden tegnes mot koronaen
    this.sunDir.copy(this.centre).sub(eye).normalize();
    const el = Math.asin(this.sunDir.y) + 0.12;
    const az = Math.atan2(this.sunDir.z, this.sunDir.x);
    this.sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    this.sunRadius = Math.tan(0.115) * 350;
    // Bitene: trærne først, så steiner, ut til så mange det er plass til
    const r = this.rng;
    const T = ECLIPSE_T;
    const span = T.gatherTo - 0.55 - T.gatherFrom;
    let ti = 0;
    let ri = 0;
    const order = [...sources].sort((a, b) => Math.hypot(a.x - feet.x, a.z - feet.z) - Math.hypot(b.x - feet.x, b.z - feet.z));
    const total = Math.min(order.length, MAX_TREES + MAX_ROCKS);
    order.slice(0, total).forEach((s, n) => {
      if (s.kind === 'tree' ? ti >= MAX_TREES : ri >= MAX_ROCKS) return;
      const slot = s.kind === 'tree' ? ti++ : ri++;
      // Løsner i bølger: de nærmeste først, de siste rett før kloden er ferdig
      const k = (n + r() * 2) / (total + 2);
      const startT = T.gatherFrom + Math.pow(k, 0.9) * span;
      const flight = rnd(r, 0.9, 1.5);
      const dir = new THREE.Vector3(rnd(r, -1, 1), rnd(r, -1, 1), rnd(r, -1, 1)).normalize();
      const qTo = new THREE.Quaternion();
      if (s.kind === 'tree') qTo.setFromUnitVectors(UP, dir);
      else qTo.setFromEuler(_e.set(rnd(r, 0, 6), rnd(r, 0, 6), rnd(r, 0, 6)));
      this.pieces.push({
        kind: s.kind,
        slot,
        size: s.size,
        from: new THREE.Vector3(s.x, s.y, s.z),
        start: startT,
        arrive: startT + flight,
        turns: rnd(r, 0.6, 1.3) * (r() < 0.5 ? -1 : 1),
        dir,
        spin: rnd(r, 0, Math.PI * 2),
        qFrom: new THREE.Quaternion().setFromAxisAngle(UP, rnd(r, 0, Math.PI * 2)),
        qTo,
        tumble: new THREE.Vector3(rnd(r, -1, 1), rnd(r, -1, 1), rnd(r, -1, 1)).normalize(),
        source: s,
        ripped: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Quaternion(),
        spinAxis: new THREE.Vector3(),
        spinRate: 0,
        free: false,
        scale: 1,
        obj: s.kind === 'tree' ? this.treePool[slot] : undefined,
      });
    });
    this.rocks.count = ri;
    this.rockLines.count = ri;
    this.planetQ.identity();
    for (const o of [this.planet, this.treeGroup, this.rocks, this.rockLines, this.aura, this.sun]) o.visible = true;
  }

  /** Knappen ble sluppet for tidlig: kloden faller fra hverandre, og alt trekker seg tilbake. */
  breakOff(): void {
    if (!this.active || this.broken >= 0) return;
    this.broken = 0;
    this.brokenAt = this.t;
    const R = planetRadius(this.t);
    for (const p of this.pieces) {
      if (!p.ripped) continue;
      this.placed(p, R, _v, _q);
      p.free = true;
      p.pos.copy(_v);
      p.rot.copy(_q);
      p.vel.copy(_v).sub(this.centre).normalize().multiplyScalar(rnd(this.rng, 1, 4));
      p.spinAxis.copy(p.tumble);
      p.spinRate = rnd(this.rng, 0.5, 2);
    }
  }

  reset(): void {
    this.active = false;
    this.broken = -1;
    this.landed = false;
    this.impacted = false;
    this.pieces.length = 0;
    this.rocks.count = this.rockLines.count = 0;
    this.glints.clear();
    this.hideAll();
  }

  /** Der en bit sitter på kloden nå. */
  private placed(p: Piece, R: number, out: THREE.Vector3, q: THREE.Quaternion): void {
    const sink = p.kind === 'tree' ? 0.78 : 0.95;
    out.copy(p.dir).applyQuaternion(this.planetQ).multiplyScalar(R * sink).add(this.centre);
    q.copy(this.planetQ).multiply(p.qTo);
  }

  /**
   * Trærne krymper mens de suges inn, så kloden ikke blir bare trær: et
   * kjempetre fra skogen (30–40 m) ender som et lite tre på kloden.
   */
  private scaleOf(p: Piece, attached = 1): number {
    if (p.kind !== 'tree') return p.size;
    const onPlanet = Math.min(p.size * 0.55, PLANET_TREE);
    return p.size + (onPlanet - p.size) * attached;
  }

  /**
   * Hver ramme. `t` = ekte sekunder siden kastet begynte, `dt` = hvor fort
   * verden går (bitene faller med verden), `chest` = midt på magikeren.
   */
  update(t: number, dt: number, camera: THREE.Camera, chest: THREE.Vector3): void {
    if (!this.active) {
      this.glints.update(dt);
      return;
    }
    this.t = t;
    this.time += dt;
    const T = ECLIPSE_T;
    const r = this.rng;
    const brokenK = this.broken >= 0 ? clamp01(1 - (this.broken += dt) / 1.4) : 1;
    const amount = (this.broken >= 0 ? eclipseAmount(Math.min(this.brokenAt, T.darkTo)) * brokenK : eclipseAmount(t));
    const fall = this.broken >= 0 ? 0 : planetFall(t);
    this.dustLight = 1 - 0.45 * amount;
    // I stillstanden etter treffet gløder kloden hvitere og hvitere, til den ryker
    const hang = this.landed && !this.impacted ? clamp01((t - T.impact) / (T.burst - T.impact)) : 0;
    this.rim.value = amount * 1.1 + (this.broken < 0 && t > T.release && t < T.impact ? 0.8 : 0) + (this.landed && !this.impacted ? 1.2 + 3 * hang * hang : 0);
    const R = planetRadius(this.broken >= 0 ? this.brokenAt : t);
    // Kloden: svever og roterer tungt, og faller
    const y0 = this.target.y + ECLIPSE.height;
    const yHit = this.target.y + ECLIPSE.endRadius * 0.35;
    this.centre.set(this.target.x, y0 + (yHit - y0) * fall + Math.sin(this.time * 0.9) * 0.25 * (1 - fall), this.target.z);
    _q.setFromAxisAngle(_v.set(0.3, 1, 0.15).normalize(), dt * (0.35 + 0.5 * fall));
    this.planetQ.premultiply(_q);
    const showPlanet = !this.impacted && this.broken < 0 && t >= T.gatherFrom - 0.2;
    this.planet.visible = showPlanet;
    if (showPlanet) {
      this.planet.position.copy(this.centre);
      this.planet.quaternion.copy(this.planetQ);
      this.planet.scale.setScalar(R * 0.82 * smooth((t - T.gatherFrom + 0.2) / 0.4));
    }
    // Gravitasjonsbånd
    const bandA = showPlanet ? smooth((t - T.gatherFrom) / 0.6) * (1 - smooth((t - T.release) / 0.5) * 0.6) : 0;
    this.bands.forEach((b, i) => {
      b.visible = bandA > 0.01;
      if (!b.visible) return;
      const m = b.material as THREE.ShaderMaterial;
      m.uniforms.uTime!.value = this.time * (1 + i * 0.3);
      m.uniforms.uAlpha!.value = bandA;
      b.position.copy(this.centre);
      b.rotation.set(0.35 + i * 0.55, this.time * (0.4 + i * 0.25) * (i % 2 ? -1 : 1), 0.25 - i * 0.4);
      b.scale.setScalar(R * (1.45 + i * 0.22));
    });
    // Bitene
    this.updatePieces(t, dt, R);
    // Atmosfæren mens kloden faller
    const burn = this.broken < 0 && t > T.release && !this.landed ? smooth((t - T.release) / 0.35) : 0;
    this.atmo.visible = burn > 0.01;
    if (this.atmo.visible) {
      this.atmoMat.uniforms.uTime!.value = this.time * 3;
      this.atmoMat.uniforms.uBurn!.value = 0.25;
      this.atmoMat.uniforms.uErode!.value = 0.55 - burn * 0.3;
      this.atmo.position.copy(this.centre).setY(this.centre.y + R * 0.6);
      this.atmo.scale.set(R * 1.3, R * 1.95, R * 1.3);
      // Ildhaler og glør som rives av bakover (oppover)
      const n = Math.floor(dt * 260 + r());
      for (let i = 0; i < n; i++) {
        _v.set(rnd(r, -1, 1), rnd(r, -0.2, 1), rnd(r, -1, 1)).normalize().multiplyScalar(R * 1.05);
        this.glints.spawn({ x: this.centre.x + _v.x, y: this.centre.y + _v.y, z: this.centre.z + _v.z, vx: _v.x * 0.5, vy: rnd(r, 18, 34), vz: _v.z * 0.5, drag: 1.5, life: rnd(r, 0.3, 0.6), size: rnd(r, 0.5, 1.3), color: r() < 0.6 ? EMBER : r() < 0.6 ? GOLD : VIOLET, streak: 5 });
      }
    }
    // Skyggen og varselsringen under
    const warnA = this.broken < 0 && !this.landed ? smooth((t - T.gatherFrom - 0.5) / 1) : 0;
    const gy = this.target.y + 0.25;
    this.shadow.visible = this.warn.visible = warnA > 0.01;
    if (this.shadow.visible) {
      this.shadow.position.set(this.target.x, gy, this.target.z);
      this.shadow.scale.setScalar(R * 2.6 * (0.6 + 0.5 * fall));
      (this.shadow.material as THREE.ShaderMaterial).uniforms.uAlpha!.value = warnA * (0.25 + 0.6 * fall);
      const wm = this.warn.material as THREE.ShaderMaterial;
      wm.uniforms.uTime!.value = this.time;
      wm.uniforms.uAlpha!.value = warnA * (0.35 + 0.25 * Math.sin(this.time * (6 + fall * 14))) * (0.6 + fall);
      this.warn.position.set(this.target.x, gy + 0.05, this.target.z);
      this.warn.scale.setScalar(ECLIPSE.craterRadius * 1.7 * (1 + 0.04 * Math.sin(this.time * 9)));
    }
    if (!this.landed && this.broken < 0 && t >= T.impact) this.land();
    if (!this.impacted && this.broken < 0 && t >= T.burst) this.impact();
    this.updateImpact(t);
    this.updateHang(t);
    // Auraen: runeringene kretser rundt ham mens han svever
    const auraA = (this.broken >= 0 ? brokenK : 1) * smooth(t / 0.5) * (1 - smooth((t - T.landFrom) / (T.end - T.landFrom)));
    this.aura.visible = auraA > 0.01;
    if (this.aura.visible) {
      this.aura.position.copy(chest);
      this.runes.forEach((ring, i) => {
        const m = ring.material as THREE.ShaderMaterial;
        m.uniforms.uTime!.value = this.time;
        m.uniforms.uAlpha!.value = auraA * (0.75 + 0.25 * Math.sin(this.time * 2 + i));
        m.uniforms.uPulse!.value = Math.max(0, Math.sin(this.time * 3.1 + i * 2)) * 0.3;
        ring.position.set(0, (i - 1) * 0.42, 0);
        ring.rotation.set(0.25 * Math.sin(this.time * 0.7 + i * 2), this.time * (0.8 + i * 0.35) * (i % 2 ? -1 : 1), 0.2 * Math.cos(this.time * 0.6 + i));
        ring.scale.setScalar(0.85 + i * 0.12 + 0.03 * Math.sin(this.time * 4 + i));
      });
      // Lysfnugg som stiger rundt ham
      const n = Math.floor(dt * 30 * auraA + r());
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2;
        const d = rnd(r, 0.5, 1.1);
        this.glints.spawn({ x: chest.x + Math.cos(a) * d, y: chest.y - 0.9 + r() * 1.6, z: chest.z + Math.sin(a) * d, vx: 0, vy: rnd(r, 0.6, 1.6), vz: 0, drag: 0.5, life: rnd(r, 0.6, 1.2), size: rnd(r, 0.05, 0.11), color: r() < 0.7 ? PALE : GOLD });
      }
    }
    // Den svarte sola: står langt ute på himmelen, følger kameraet så den aldri kommer nærmere
    this.sun.visible = amount > 0.005;
    if (this.sun.visible) {
      camera.getWorldPosition(_w);
      this.sunAt.copy(_w).addScaledVector(this.sunDir, 350);
      this.sun.position.copy(this.sunAt);
      this.sun.quaternion.copy(camera.quaternion);
      this.sun.scale.setScalar(this.sunRadius * 8);
      const m = this.sun.material as THREE.ShaderMaterial;
      m.uniforms.uTime!.value = this.time;
      m.uniforms.uAmount!.value = Math.min(1, amount * 1.6);
      // Skiva vokser fram over sola, og koronaen tennes når den dekker
      m.uniforms.uGrow!.value = smooth(amount * 1.4);
    } else {
      camera.getWorldPosition(_w);
      this.sunAt.copy(_w).addScaledVector(this.sunDir, 350);
    }
    this.glints.update(dt);
    if (this.broken >= 0 && this.broken > 2.6) this.active = false;
    if (t >= T.end + 1.5) this.active = false;
    if (!this.active) this.hideAll();
  }

  private updatePieces(t: number, dt: number, R: number): void {
    const r = this.rng;
    for (const p of this.pieces) {
      const sc = this.scaleOf(p, p.free || t >= p.arrive ? 1 : clamp01((t - p.start) / (p.arrive - p.start)));
      if (p.free) {
        // Løs: faller med tyngden, triller og synker ned i bakken
        p.vel.y -= 22 * dt;
        p.pos.addScaledVector(p.vel, dt);
        const g = this.groundAt(p.pos.x, p.pos.z);
        if (p.pos.y < g) {
          p.pos.y = g;
          p.vel.multiplyScalar(0.4);
          p.vel.y = Math.abs(p.vel.y) * 0.2;
          p.scale = Math.max(0, p.scale - dt * 0.7);
        }
        p.scale = Math.max(0, p.scale - dt * 0.12);
        _q.setFromAxisAngle(p.spinAxis, p.spinRate * dt);
        p.rot.premultiply(_q);
        this.write(p, p.pos, p.rot, sc * p.scale);
        continue;
      }
      if (t < p.start || this.broken >= 0) {
        // Står fortsatt (kopien vises ikke før den rives opp)
        this.write(p, p.from, p.qFrom, 0);
        continue;
      }
      if (!p.ripped) {
        p.ripped = true;
        if (p.source) this.cb.uproot?.(p.source);
        this.cb.dust?.(p.from.x, p.from.y, p.from.z, p.kind === 'tree' ? 1 : Math.min(1, p.size));
        for (let i = 0; i < 10; i++) {
          const a = r() * Math.PI * 2;
          this.glints.spawn({ x: p.from.x + Math.cos(a) * 0.6, y: p.from.y + 0.2, z: p.from.z + Math.sin(a) * 0.6, vx: Math.cos(a) * 2, vy: rnd(r, 3, 7), vz: Math.sin(a) * 2, gravity: 6, drag: 1, life: rnd(r, 0.5, 1), size: rnd(r, 0.12, 0.25), color: r() < 0.5 ? GOLD : LILAC });
        }
      }
      if (t >= p.arrive) {
        this.placed(p, R, _v, _q);
        this.write(p, _v, _q, sc);
        if (t - dt < p.arrive) this.thud(_v);
        continue;
      }
      // På vei: løftes sakte og dirrende, og spiraler så opp mot kloden med økende fart
      const k = (t - p.start) / (p.arrive - p.start);
      const liftK = smooth(k / 0.3);
      const go = Math.pow(clamp01((k - 0.2) / 0.8), 2.1);
      this.placed(p, R, _w, _q2);
      // Sylinderkoordinater rundt kloden: radius, vinkel og høyde blandes, vinkelen får ekstra runder
      const fx = p.from.x - this.centre.x;
      const fz = p.from.z - this.centre.z;
      const fy = p.from.y + liftK * (p.kind === 'tree' ? 2.2 : 1.4) - this.centre.y;
      const tx = _w.x - this.centre.x;
      const tz = _w.z - this.centre.z;
      const ty = _w.y - this.centre.y;
      const r0 = Math.hypot(fx, fz);
      const r1 = Math.hypot(tx, tz);
      const a0 = Math.atan2(fz, fx);
      let a1 = Math.atan2(tz, tx);
      while (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
      while (a1 - a0 < -Math.PI) a1 += Math.PI * 2;
      const rr = r0 + (r1 - r0) * go;
      const aa = a0 + (a1 - a0 + p.turns * Math.PI * 2) * go;
      const yy = fy + (ty - fy) * Math.pow(go, 0.8);
      const shake = (1 - go) * liftK * 0.08;
      _v.set(this.centre.x + Math.cos(aa) * rr + Math.sin(this.time * 41 + p.spin) * shake, this.centre.y + yy, this.centre.z + Math.sin(aa) * rr + Math.cos(this.time * 37 + p.spin) * shake);
      // Vender seg mot plassen sin, og velter rundt underveis
      _q.copy(p.qFrom).slerp(_q2, smooth(go));
      _q2.setFromAxisAngle(p.tumble, Math.sin(go * Math.PI) * (p.kind === 'tree' ? 1.2 : 2.5));
      _q.multiply(_q2);
      this.write(p, _v, _q, sc);
      // Lysstriper etter bitene
      if (go > 0.02 && r() < dt * 40) {
        const speed = 6 + go * 30;
        this.glints.spawn({ x: _v.x + rnd(r, -0.5, 0.5), y: _v.y, z: _v.z + rnd(r, -0.5, 0.5), vx: (this.centre.x - _v.x) * 0.02 * speed * 0.1, vy: speed * 0.4, vz: (this.centre.z - _v.z) * 0.02 * speed * 0.1, drag: 3, life: rnd(r, 0.3, 0.6), size: rnd(r, 0.25, 0.5), color: r() < 0.5 ? GOLD : VIOLET, streak: 4 });
      }
    }
    for (const m of [this.rocks, this.rockLines]) m.instanceMatrix.needsUpdate = true;
  }

  private write(p: Piece, at: THREE.Vector3, q: THREE.Quaternion, scale: number): void {
    if (p.obj) {
      p.obj.visible = scale > 1e-3;
      p.obj.position.copy(at);
      p.obj.quaternion.copy(q);
      p.obj.scale.setScalar(Math.max(scale, 1e-4) / KIT_HEIGHT);
      return;
    }
    _m.compose(at, q, _s.setScalar(Math.max(scale, 1e-4)));
    {
      this.rocks.setMatrixAt(p.slot, _m);
      this.rockLines.setMatrixAt(p.slot, _m);
    }
  }

  /** En bit smeller inn i kloden: et lite drønn av støv og lys. */
  private thud(at: THREE.Vector3): void {
    const r = this.rng;
    for (let i = 0; i < 6; i++) {
      _w.copy(at).sub(this.centre).normalize();
      this.glints.spawn({ x: at.x, y: at.y, z: at.z, vx: _w.x * 4 + rnd(r, -2, 2), vy: _w.y * 4 + rnd(r, -2, 2), vz: _w.z * 4 + rnd(r, -2, 2), drag: 2, life: rnd(r, 0.25, 0.5), size: rnd(r, 0.3, 0.6), color: r() < 0.5 ? PALE : LILAC });
    }
    this.onThud?.(at);
  }

  /** Monstre som fordamper i bølgen: gylne og fiolette gnister. */
  vapor(points: readonly { x: number; y: number; z: number }[]): void {
    const r = this.rng;
    for (const p of points) {
      for (let i = 0; i < 7; i++) {
        _w.set(p.x - this.target.x, 0, p.z - this.target.z).normalize();
        this.glints.spawn({ x: p.x + rnd(r, -0.4, 0.4), y: p.y + rnd(r, -0.3, 0.5), z: p.z + rnd(r, -0.4, 0.4), vx: _w.x * rnd(r, 3, 9), vy: rnd(r, 2, 7), vz: _w.z * rnd(r, 3, 9), drag: 2.2, life: rnd(r, 0.4, 0.9), size: rnd(r, 0.15, 0.35), color: r() < 0.55 ? GOLD : VIOLET, streak: r() < 0.5 ? 3 : 0 });
      }
    }
  }

  /** Kalles når en bit smeller inn i kloden (til lyden). */
  onThud?: (at: THREE.Vector3) => void;

  /** Treffet: kloden borer seg ned i bakken, og jord og glør spruter opp og blir hengende mens tiden står. */
  private land(): void {
    this.landed = true;
    const r = this.rng;
    const R = ECLIPSE.endRadius;
    for (let i = 0; i < 240; i++) {
      const a = r() * Math.PI * 2;
      const up = rnd(r, 0.25, 1);
      const s = rnd(r, 40, 150);
      this.glints.spawn({ x: this.target.x + Math.cos(a) * R * 0.9, y: this.target.y + 0.6, z: this.target.z + Math.sin(a) * R * 0.9, vx: Math.cos(a) * s * (1 - up * 0.6), vy: up * s * 0.7, vz: Math.sin(a) * s * (1 - up * 0.6), gravity: 9, drag: 1.4, life: rnd(r, 0.9, 2), size: rnd(r, 0.35, 1.1), color: r() < 0.45 ? WHITE : r() < 0.6 ? GOLD : EMBER, streak: r() < 0.7 ? 5 : 0 });
    }
  }

  /** Stillstanden: sprekkene skyter ut over bakken mens verden står, og blekner etter smellet. */
  private updateHang(t: number): void {
    const T = ECLIPSE_T;
    const s = t - T.impact;
    const after = t - T.burst;
    this.cracks.visible = this.landed && after < 1.6;
    if (!this.cracks.visible) return;
    const m = this.cracks.material as THREE.ShaderMaterial;
    const k = clamp01(s / (T.burst - T.impact));
    m.uniforms.uTime!.value = t;
    m.uniforms.uGrow!.value = 1 - Math.pow(1 - k, 2.2);
    m.uniforms.uAlpha!.value = (1 + 2.4 * k) * (after > 0 ? 1 - smooth(after / 1.6) : 1);
    this.cracks.position.set(this.target.x, this.target.y + 0.45, this.target.z);
    this.cracks.scale.setScalar(ECLIPSE.craterRadius * 7);
    if (after >= 0) return;
    // Lyset presser seg ut av bakken: en voksende, blendende kjerne og en tynn stråle rett til værs
    this.glory.visible = this.pillarCore.visible = true;
    this.glory.position.set(this.target.x, this.target.y + 2, this.target.z);
    this.glory.quaternion.copy(this.sun.quaternion);
    this.glory.scale.setScalar(14 + 50 * k * k);
    const gu = (this.glory.material as THREE.ShaderMaterial).uniforms;
    gu.uK!.value = 0.1 + 0.25 * k;
    gu.uTime!.value = t * 2;
    gu.uAlpha!.value = 0.35 + 0.65 * k;
    const pu = (this.pillarCore.material as THREE.ShaderMaterial).uniforms;
    pu.uTime!.value = t * 2;
    pu.uAlpha!.value = 0.3 + 1.2 * k * k;
    const w = 0.35 + 1.4 * k * k;
    this.pillarCore.position.set(this.target.x, this.target.y, this.target.z);
    this.pillarCore.scale.set(w, 320, w);
  }

  /** Smellet: kloden knuses, og bitene kastes ut over dalen. */
  private impact(): void {
    this.impacted = true;
    const r = this.rng;
    const R = ECLIPSE.endRadius;
    this.planet.visible = false;
    for (const p of this.pieces) {
      if (!p.ripped) continue;
      this.placed(p, R, _v, _q);
      p.free = true;
      p.pos.copy(_v);
      p.pos.y = Math.max(p.pos.y, this.target.y + 0.5);
      p.rot.copy(_q);
      _w.copy(_v).sub(this.target).setY(0).normalize();
      const s = rnd(r, 14, 42);
      p.vel.set(_w.x * s, rnd(r, 16, 36), _w.z * s);
      p.spinAxis.copy(p.tumble);
      p.spinRate = rnd(r, 3, 9);
    }
    // Glør og lys som spruter ut
    for (let i = 0; i < 700; i++) {
      const a = r() * Math.PI * 2;
      const up = rnd(r, 0.05, 1);
      const s = rnd(r, 20, 120);
      this.glints.spawn({ x: this.target.x, y: this.target.y + 1.5, z: this.target.z, vx: Math.cos(a) * s * (1 - up * 0.5), vy: up * s * 0.8, vz: Math.sin(a) * s * (1 - up * 0.5), gravity: 9, drag: 1.1, life: rnd(r, 0.8, 2.4), size: rnd(r, 0.4, 1.5), color: r() < 0.4 ? WHITE : r() < 0.6 ? GOLD : r() < 0.5 ? EMBER : VIOLET, streak: r() < 0.6 ? 6 : 0 });
    }
  }

  private updateImpact(t: number): void {
    const T = ECLIPSE_T;
    const on = this.impacted;
    const s = t - T.burst;
    for (const m of [this.waveGold, this.waveArc, this.arcWall, this.dustWall, this.dustWall2, this.glory, this.flare, this.dome, this.pillar, this.pillarCore]) m.visible = on;
    if (!on) return;
    const k = waveAt(t);
    const rad = Math.max(0.5, k * ECLIPSE.waveRadius);
    const gy = this.target.y + 0.4;
    const fadeOut = 1 - smooth((s - 1.6) / 1.5);
    // 1. Den indre, blendende hvit-gull ringen (raskest)
    const kg = 1 - Math.pow(1 - clamp01(s / 1.7), 3);
    this.waveGold.position.set(this.target.x, gy, this.target.z);
    this.waveGold.scale.setScalar(Math.max(0.5, kg * ECLIPSE.waveRadius * 1.05));
    const gm = this.waveGold.material as THREE.ShaderMaterial;
    gm.uniforms.uAlpha!.value = (1 - smooth((s - 0.7) / 1.0)) * 1.6;
    gm.uniforms.uTime!.value = this.time;
    // 2. Den fiolette arkan-bølgen med elektrisk kant
    this.waveArc.position.set(this.target.x, gy + 0.1, this.target.z);
    this.waveArc.scale.setScalar(rad);
    const am = this.waveArc.material as THREE.ShaderMaterial;
    am.uniforms.uAlpha!.value = fadeOut * 1.2;
    am.uniforms.uTime!.value = this.time;
    this.arcWall.position.set(this.target.x, gy - 0.4, this.target.z);
    this.arcWall.scale.set(rad, 2.5 + 6 * (1 - k), rad);
    const wm = this.arcWall.material as THREE.ShaderMaterial;
    wm.uniforms.uAlpha!.value = fadeOut * 0.4;
    wm.uniforms.uTime!.value = this.time;
    // 3. Støvveggen: tårnhøy og rullende, litt etter lyset, og tynnes ut
    for (const [i, wall] of [this.dustWall, this.dustWall2].entries()) {
      const lag = 0.86 - i * 0.12;
      const dm = wall.material as THREE.ShaderMaterial;
      dm.uniforms.uTime!.value = this.time + i * 7;
      dm.uniforms.uAlpha!.value = smooth(s / 0.15) * (i === 0 ? 0.85 : 0.6);
      dm.uniforms.uErode!.value = smooth((s - 0.6) / 2.6) * 1.05;
      wall.position.set(this.target.x, this.target.y - 1, this.target.z);
      const h = (30 - i * 11) * (0.5 + 0.5 * smooth(s / 0.5)) * (1 - 0.35 * k);
      dm.uniforms.uLight!.value = this.dustLight;
      wall.scale.set(Math.max(0.5, rad * lag), h, Math.max(0.5, rad * lag));
      wall.rotation.y = i * 1.3 + s * 0.05;
    }
    // Kjernen: en blendende sol der kloden traff, sett rett forfra
    this.glory.position.set(this.target.x, this.target.y + 3, this.target.z);
    this.glory.quaternion.copy(this.sun.quaternion);
    const gk = clamp01(s / 0.9);
    this.glory.scale.setScalar(60 + 150 * gk);
    const glm = this.glory.material as THREE.ShaderMaterial;
    glm.uniforms.uK!.value = 1 - Math.pow(1 - gk, 2);
    glm.uniforms.uTime!.value = this.time;
    glm.uniforms.uAlpha!.value = 0.9 * (1 - smooth((s - 0.12) / 0.55));
    this.flare.position.set(this.target.x, this.target.y + 2, this.target.z);
    const fk = clamp01(s / 0.35);
    this.flare.scale.setScalar(4 + 9 * Math.sqrt(fk));
    this.flareMat.uniforms.uTime!.value = this.time * 2;
    this.flareMat.uniforms.uBurn!.value = smooth(s / 1.2) * 0.9;
    this.flareMat.uniforms.uErode!.value = smooth((s - 0.12) / 0.6);
    if (s > 0.8) this.flare.visible = this.glory.visible = false;
    // Kuppelen av trykk: vokser med bølgen til den er høyere enn skogen, og løses opp
    const dk = 1 - Math.pow(1 - clamp01(s / 1.5), 2.4);
    const dm2 = this.dome.material as THREE.ShaderMaterial;
    dm2.uniforms.uTime!.value = this.time;
    dm2.uniforms.uAlpha!.value = smooth(s / 0.06) * (1 - smooth((s - 0.2) / 1.1)) * 0.5;
    this.dome.position.set(this.target.x, this.target.y - 1, this.target.z);
    this.dome.scale.set(8 + 190 * dk, 6 + 120 * dk, 8 + 190 * dk);
    this.dome.visible = s < 1.6;
    // Lyssøyla: smeller til værs og smalner bort
    const pa = smooth(s / 0.05) * (1 - smooth((s - 0.5) / 1.7));
    this.pillar.visible = this.pillarCore.visible = pa > 0.005;
    for (const [i, pm] of [this.pillar, this.pillarCore].entries()) {
      const u = (pm.material as THREE.ShaderMaterial).uniforms;
      u.uTime!.value = this.time + i * 3;
      u.uAlpha!.value = pa * (i ? 1.3 : 0.75);
      const w = (i ? 3.2 : 9) * (0.5 + 0.5 * smooth(s / 0.12)) * (1 - 0.6 * smooth((s - 0.4) / 1.8));
      pm.position.set(this.target.x, this.target.y - 2, this.target.z);
      pm.scale.set(w, 320, w);
    }
  }
}
