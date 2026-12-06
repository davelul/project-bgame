/**
 * Det du ser av Demon Skull (se concept-art/spells/demon-skull-*.png):
 *
 *   MARK        seglet (et loddrett øye i en trekant) lyser over monsteret du sikter på
 *   SACRIFICE   seglet brennes inn i offeret, en ring brenner seg inn i bakken, offeret
 *               blir til aske, og sjelen (blek blågrønn) rives opp av det
 *   SUMMON      sjelen skjærer en rift i lufta, skallen presser seg ut med hornene først
 *               og brøler
 *   HOVER       skallen svever ved skulderen din med ild i øynene, løs kjeve som klaprer,
 *               og en hale av svart røyk med glør og sjeler i stedet for hals
 *   GAZE        en tynn, blodrød strek fra øynene til målet, seglet over det, og en ring
 *               på bakken som viser hvor stort smellet blir
 *   DETONATION  ild som lever (støy, ikke tegneserie-skyer), svart røyk, gnister i
 *               stråler, en tynn ring langs bakken, og seglet som blinker i gresset
 *   HARVEST     sjelene til de som døde flyr inn i kjeften på skallen
 *   DESPAWN     skallen brenner bort fra hornene og ned, og seglet henger igjen et øyeblikk
 *
 * Fargene: blodrødt, svart og bein for demonen, blek blågrønn for sjelene.
 * Rødt lys lagt rett oppå en lys himmel blir hvitt, så alt lys her mørkner
 * det som ligger bak før det legger på fargen.
 */
import * as THREE from 'three';
import { glowTexture } from '../player/apprentice/textures';
import type { DemonSkull } from './DemonSkull';
import { DEMON_SKULL, SKULL_T, type SkullPose } from './demonSkullMath';
import { buildSkull, loadSkull, FIRE_RAMP_GLSL, SIGIL_GLSL, SKULL_BROW, SKULL_EYES, SKULL_HINGE, SKULL_MOUTH, SKULL_NECK, SKULL_WIDTH, type SkullModel } from './demonSkullModel';
import { Glints } from './paintFx';

const C = {
  white: new THREE.Color('#fff0ea'),
  pale: new THREE.Color('#ffb4a8'),
  crimson: new THREE.Color('#ff2a3c'),
  blood: new THREE.Color('#b00a22'),
  ember: new THREE.Color('#ff5a2a'),
  soul: new THREE.Color('#7cf0da'),
  soulPale: new THREE.Color('#dcfff6'),
  soulDeep: new THREE.Color('#3fb8a8'),
  smoke: new THREE.Color('#0c070b'),
  ash: new THREE.Color('#3a3336'),
};
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const cl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

const premultiplied = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false } as const;

const NOISE2 = /* glsl */ `
  float dHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float dNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(dHash(i), dHash(i + vec2(1.0, 0.0)), f.x), mix(dHash(i + vec2(0.0, 1.0)), dHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float dFbm(vec2 p) { return dNoise(p) * 0.55 + dNoise(p * 2.13 + 5.1) * 0.3 + dNoise(p * 4.37 + 11.7) * 0.15; }
`;

/** Fargene i skyggeleggerne er valgt slik de skal se ut på skjermen. */
const OUT = /* glsl */ `
  vec4 screenColor(vec3 col, float a) { return vec4(pow(max(col, 0.0), vec3(2.2)), a); }
`;

// --- Røyk, aske og sjeler: myke dotter som rives opp av støy ----------------------------

interface Wisp {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Trekkes så mye oppover (m/s²), og bremses så mye. */
  rise?: number;
  drag?: number;
  life: number;
  /** Størrelsen fra den oppstår til den er borte (m). */
  size: number;
  grow?: number;
  color: THREE.Color;
  /** Hvor mye den dekker det som ligger bak (0 = bare lys, 1 = tett røyk). */
  cover: number;
  /** Hvor mye den lyser selv (0 = røyk, 1 = sjel). */
  glow?: number;
}
interface LiveWisp extends Required<Wisp> {
  age: number;
  seed: number;
}

class Wisps {
  readonly mesh: THREE.Mesh;
  private readonly live: LiveWisp[] = [];
  private readonly spare: LiveWisp[] = [];
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aCol: THREE.InstancedBufferAttribute;
  private readonly aLook: THREE.InstancedBufferAttribute;
  private readonly mat: THREE.ShaderMaterial;

  constructor(private readonly max: number) {
    const g = this.geo;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const attr = (name: string, n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.aPos = attr('aPos', 4);
    this.aCol = attr('aCol', 4);
    this.aLook = attr('aLook', 4);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aPos;
        attribute vec4 aCol;
        attribute vec4 aLook;
        varying vec2 vUv;
        varying vec4 vCol;
        varying vec4 vLook;
        void main() {
          vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
          float c = cos(aLook.x * 6.28);
          float s = sin(aLook.x * 6.28);
          vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
          mv.xy += q * aPos.w;
          gl_Position = projectionMatrix * mv;
          vUv = uv;
          vCol = aCol;
          vLook = aLook;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec4 vCol;
        varying vec4 vLook;
        ${NOISE2}
        ${OUT}
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          // Kanten rives opp av støy som driver, så dotten ser ut som røyk og ikke en ball
          float n = dFbm(p * 1.7 + vLook.x * 37.0 + vec2(0.0, -uTime * 0.5));
          float fine = dNoise(p * 5.0 + vLook.x * 91.0 + vec2(uTime * 0.3, 0.0));
          float body = 1.0 - r - (n - 0.42) * 0.95 - (fine - 0.5) * 0.25;
          // Mot slutten spises den opp innenfra og ut i hull
          float a = smoothstep(0.0, 0.45, body - vLook.y * 0.75);
          if (a < 0.004) discard;
          float fade = vLook.z;
          float lit = vCol.a;
          vec3 col = vCol.rgb * (0.75 + 0.5 * n);
          // Røyk dekker det som ligger bak; lys legges oppå, men mørkner også litt under seg
          float cover = a * fade * mix(vLook.w, vLook.w * 0.35, lit);
          vec4 o = screenColor(col, 1.0);
          gl_FragColor = vec4(o.rgb * a * fade * mix(vLook.w, 1.0, lit), cover);
          #include <colorspace_fragment>
        }`,
      ...premultiplied,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'demon-wisps';
  }

  spawn(s: Wisp): void {
    if (this.live.length >= this.max) return;
    const p = this.spare.pop() ?? ({ color: new THREE.Color() } as LiveWisp);
    const color = p.color;
    Object.assign(p, s);
    p.color = color.copy(s.color);
    p.rise = s.rise ?? 0;
    p.drag = s.drag ?? 0;
    p.grow = s.grow ?? s.size;
    p.glow = s.glow ?? 0;
    p.age = 0;
    p.seed = Math.random();
    this.live.push(p);
  }

  clear(): void {
    while (this.live.length) this.spare.push(this.live.pop()!);
    this.geo.instanceCount = 0;
  }

  update(dt: number, time: number): void {
    this.mat.uniforms.uTime!.value = time;
    const pos = this.aPos.array as Float32Array;
    const col = this.aCol.array as Float32Array;
    const look = this.aLook.array as Float32Array;
    let n = 0;
    for (let i = 0; i < this.live.length; i++) {
      const p = this.live[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        this.spare.push(p);
        this.live[i] = this.live[this.live.length - 1]!;
        this.live.pop();
        i--;
        continue;
      }
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.rise * dt;
      p.vz *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = p.age / p.life;
      const o = n * 4;
      pos[o] = p.x;
      pos[o + 1] = p.y;
      pos[o + 2] = p.z;
      pos[o + 3] = p.size + (p.grow - p.size) * (1 - (1 - k) * (1 - k));
      col[o] = p.color.r;
      col[o + 1] = p.color.g;
      col[o + 2] = p.color.b;
      col[o + 3] = p.glow;
      look[o] = p.seed;
      look[o + 1] = k * k;
      look[o + 2] = Math.min(1, p.age / 0.08) * (1 - k * k * k);
      look[o + 3] = p.cover;
      n++;
    }
    this.geo.instanceCount = n;
    if (n > 0) {
      for (const a of [this.aPos, this.aCol, this.aLook]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

// --- Flater på bakken ---------------------------------------------------------

/** Hvor langt ut flaten på bakken rekker, i radier. */
const REACH = 1.75;
const GRID = 14;

/**
 * En flate som ligger på bakken: tynne ringer, seglet og et svidd merke. Den
 * følger terrenget, og trekkes mot kameraet så gresset ikke skjuler den.
 */
class GroundMark {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  radius = 1;

  constructor() {
    const pos = new Float32Array((GRID + 1) * (GRID + 1) * 3);
    const p = new Float32Array((GRID + 1) * (GRID + 1) * 2);
    const idx: number[] = [];
    for (let j = 0; j <= GRID; j++) {
      for (let i = 0; i <= GRID; i++) {
        const v = j * (GRID + 1) + i;
        p[v * 2] = ((i / GRID) * 2 - 1) * REACH;
        p[v * 2 + 1] = ((j / GRID) * 2 - 1) * REACH;
        // Mot klokka sett ovenfra, så forsiden vender opp
        if (i < GRID && j < GRID) idx.push(v, v + GRID + 1, v + 1, v + 1, v + GRID + 1, v + GRID + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aP', new THREE.BufferAttribute(p, 2));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPull: { value: 0.4 },
        /** [ring 1 radius, styrke, ring 2 radius, styrke] */
        uRings: { value: new THREE.Vector4() },
        /** [seglet styrke, seglets størrelse, svidd merke, hvor mye som er tegnet] */
        uSigil: { value: new THREE.Vector4(0, 0.6, 0, 1) },
        /** [blaff, runebånd, -, -] */
        uMore: { value: new THREE.Vector4() },
      },
      vertexShader: /* glsl */ `
        attribute vec2 aP;
        uniform float uPull;
        varying vec2 vP;
        void main() {
          vP = aP;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          float len = length(mv.xyz);
          float steep = max(abs(dot(mv.xyz / len, up)), 0.05);
          mv.xyz *= 1.0 - min(uPull / steep, len * 0.6) / len;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec4 uRings;
        uniform vec4 uSigil;
        uniform vec4 uMore;
        varying vec2 vP;
        ${NOISE2}
        ${SIGIL_GLSL}
        ${FIRE_RAMP_GLSL}
        ${OUT}
        void main() {
          float r = length(vP);
          if (r > ${REACH.toFixed(2)}) discard;
          float a = atan(vP.y, vP.x);
          float turn = a / 6.2831853 + 0.5;
          float px = fwidth(r) * 1.3;
          // Strekene brenner seg inn rundt ringen (uSigil.w går fra 0 til 1)
          float drawn = smoothstep(0.0, 0.06, uSigil.w * 1.08 - turn);
          float flick = 0.75 + 0.25 * dNoise(vec2(a * 9.0, uTime * 5.0));
          float l1 = smoothstep(0.016 + px, 0.0, abs(r - uRings.x)) * uRings.y;
          float l1b = smoothstep(0.007 + px, 0.0, abs(r - uRings.x * 0.9)) * uRings.y * 0.6;
          float l2 = smoothstep(0.012 + px, 0.0, abs(r - uRings.z)) * uRings.w;
          float halo = exp(-pow((r - uRings.x) / 0.06, 2.0)) * uRings.y * 0.35 + exp(-pow((r - uRings.z) / 0.05, 2.0)) * uRings.w * 0.3;
          // Korte merker i båndet mellom de to ytterste ringene
          float cells = 36.0;
          float ca = fract(turn + uTime * 0.01) * cells;
          float id = floor(ca);
          float band = step(uRings.x * 0.915, r) * step(r, uRings.x * 0.985);
          float tick = smoothstep(0.2, 0.08, abs(fract(ca) - 0.5)) * band * step(0.45, dHash(vec2(id, 3.0))) * uMore.y * uRings.y;
          // Seglet midt i ringen
          float sd = sigilD(vec2(vP.x, -vP.y) / max(uSigil.y, 0.01));
          float core = smoothstep(0.035, -0.015, sd) * uSigil.x;
          float sglow = exp(-max(sd, 0.0) * 6.0) * 0.3 * uSigil.x;
          float lines = (l1 + l1b + tick) * drawn * flick + l2 + core * drawn;
          float glow = halo * drawn + sglow * drawn;
          // Blaffet i smellet: bakken lyser rødt innenfor ringen
          float flash = uMore.x * exp(-r * r * 1.4);
          // Det svidde merket som blir liggende
          float scorch = uSigil.z * smoothstep(1.05, 0.2, r + (dFbm(vP * 3.0) - 0.5) * 0.5) * 0.55;
          float heat = clamp(0.5 + 0.35 * lines + 0.3 * flash, 0.0, 1.0);
          vec3 col = fireRamp(heat) * (lines + glow) + fireRamp(0.62) * flash;
          float alpha = clamp(lines * 0.85 + glow * 0.35 + flash * 0.25 + scorch, 0.0, 0.95);
          if (alpha < 0.003 && lines + glow + flash < 0.003) discard;
          vec4 o = screenColor(col, 1.0);
          gl_FragColor = vec4(o.rgb, alpha);
          #include <colorspace_fragment>
        }`,
      ...premultiplied,
      depthTest: true,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  /** Legger flaten på bakken rundt (`x`, `z`) med ringen `radius` meter ut. */
  place(x: number, z: number, radius: number, groundAt: (x: number, z: number) => number): void {
    this.radius = radius;
    const pos = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p = this.mesh.geometry.getAttribute('aP') as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const wx = x + p.getX(v) * radius;
      const wz = z + p.getY(v) * radius;
      pos.setXYZ(v, wx, groundAt(wx, wz) + 0.04, wz);
    }
    pos.needsUpdate = true;
  }

  get rings(): THREE.Vector4 {
    return this.mat.uniforms.uRings!.value as THREE.Vector4;
  }
  get sigil(): THREE.Vector4 {
    return this.mat.uniforms.uSigil!.value as THREE.Vector4;
  }
  get more(): THREE.Vector4 {
    return this.mat.uniforms.uMore!.value as THREE.Vector4;
  }
}

// --- Seglet i lufta, riften, blikket, ilden i øynene og brølet ---------------------------

const QUAD = new THREE.PlaneGeometry(1, 1);

const FLAT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** Seglet som en lysende strek-tegning i lufta (snus mot kameraet av den som eier det). */
function sigilMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uK: { value: 0 }, uHot: { value: 0 }, uTime: { value: 0 } },
    vertexShader: FLAT_VERT,
    fragmentShader: /* glsl */ `
      uniform float uK;
      uniform float uHot;
      uniform float uTime;
      varying vec2 vUv;
      ${NOISE2}
      ${SIGIL_GLSL}
      ${FIRE_RAMP_GLSL}
      ${OUT}
      void main() {
        vec2 s = (vUv - 0.5) * 2.5;
        float sd = sigilD(s);
        float flick = 0.8 + 0.2 * dNoise(vec2(s.y * 6.0, uTime * 7.0));
        float core = smoothstep(0.03, -0.02, sd);
        float glow = exp(-max(sd, 0.0) * 7.0);
        float k = uK * flick;
        vec3 col = fireRamp(0.52 + 0.4 * uHot) * (core + glow * 0.4) * k;
        float a = clamp((core * 0.8 + glow * 0.3) * k, 0.0, 0.9);
        if (a < 0.004) discard;
        vec4 o = screenColor(col, 1.0);
        gl_FragColor = vec4(o.rgb, a);
        #include <colorspace_fragment>
      }`,
    ...premultiplied,
    depthTest: false,
  });
}

/** Riften: en loddrett flenge med taggete kanter, svart inni, og en blodrød, glødende kant. */
function riftMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uOpen: { value: 0 }, uTime: { value: 0 } },
    vertexShader: FLAT_VERT,
    fragmentShader: /* glsl */ `
      uniform float uOpen;
      uniform float uTime;
      varying vec2 vUv;
      ${NOISE2}
      ${FIRE_RAMP_GLSL}
      ${OUT}
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float lens = pow(max(0.0, 1.0 - p.y * p.y), 0.7);
        float wide = uOpen * 0.7 * lens;
        // Kanten er revet: store hakk som lever sakte, små tagger som står stille
        float jag = (dFbm(vec2(p.y * 3.2, uTime * 0.8)) - 0.5) * 0.3 + (dNoise(vec2(p.y * 13.0, uTime * 1.7)) - 0.5) * 0.1;
        float torn = (dFbm(vec2(p.y * 9.0 + sign(p.x) * 7.0, uTime * 0.35)) - 0.5) * 0.3
          + (dNoise(vec2(p.y * 34.0, 3.0 + sign(p.x) * 5.0)) - 0.5) * 0.1;
        float d = abs(p.x + jag * (0.25 + 0.5 * uOpen) * lens) - wide - torn * uOpen * lens;
        float there = step(0.0005, uOpen) * step(abs(p.y), 0.995);
        float inside = smoothstep(0.012, -0.012, d) * there;
        float edge = smoothstep(0.035, 0.0, abs(d)) * there;
        float glow = exp(-max(d, 0.0) * 14.0) * (1.0 - inside) * there * (0.35 + 0.65 * uOpen);
        // Inni: nesten svart, med tynne årer av glør som driver oppover og lyser mest inn mot kanten
        vec2 q = p * vec2(3.4, 1.7) + vec2(uTime * 0.2, -uTime * 0.55);
        float vein = abs(dFbm(q) - 0.5) * 2.0;
        float veins = smoothstep(0.05, 0.0, vein) * smoothstep(0.3, 0.75, dNoise(q * 0.7 + 4.0));
        float rim = smoothstep(-0.3, 0.0, d);
        vec3 deep = vec3(0.01, 0.0, 0.005) + fireRamp(0.3 + 0.2 * rim) * veins * (0.2 + 0.6 * rim) + fireRamp(0.36) * rim * rim * 0.55;
        vec3 col = deep * inside + fireRamp(0.55 + 0.4 * edge) * (edge * 1.1 + glow * 0.4);
        float a = clamp(inside + edge * 0.6 + glow * 0.25, 0.0, 1.0);
        if (a < 0.004) discard;
        vec4 o = screenColor(col, 1.0);
        gl_FragColor = vec4(o.rgb, a);
        #include <colorspace_fragment>
      }`,
    ...premultiplied,
    side: THREE.DoubleSide,
  });
}

/** Blikket: en tynn strek som trekkes fra øynene til målet. `uv.x` går langs streken. */
function gazeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uDraw: { value: 0 }, uK: { value: 0 }, uTime: { value: 0 } },
    vertexShader: FLAT_VERT,
    fragmentShader: /* glsl */ `
      uniform float uDraw;
      uniform float uK;
      uniform float uTime;
      varying vec2 vUv;
      ${NOISE2}
      ${FIRE_RAMP_GLSL}
      ${OUT}
      void main() {
        float v = abs(vUv.y - 0.5) * 2.0;
        float there = step(vUv.x, uDraw) * smoothstep(0.0, 0.03, vUv.x);
        float pulse = 0.7 + 0.3 * dNoise(vec2(vUv.x * 26.0 - uTime * 9.0, 1.0));
        float core = smoothstep(0.16, 0.03, v);
        float glow = exp(-v * v * 7.0);
        // Spissen av streken er hvitglødende mens den trekkes
        float tip = exp(-pow((vUv.x - uDraw) / 0.03, 2.0));
        float k = uK * there * pulse;
        vec3 col = fireRamp(0.56 + 0.3 * core + 0.3 * tip) * (core + glow * 0.35) * k;
        float a = clamp((core * 0.8 + glow * 0.25) * k, 0.0, 0.9);
        if (a < 0.004) discard;
        vec4 o = screenColor(col, 1.0);
        gl_FragColor = vec4(o.rgb, a);
        #include <colorspace_fragment>
      }`,
    ...premultiplied,
    side: THREE.DoubleSide,
  });
}

/** Ilden i et øye: en flamme som slikker oppover, med en hvitglødende pupill. */
function eyeMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uK: { value: 1 }, uTime: { value: 0 }, uSeed: { value: seed }, uLean: { value: new THREE.Vector2() } },
    vertexShader: FLAT_VERT,
    fragmentShader: /* glsl */ `
      uniform float uK;
      uniform float uTime;
      uniform float uSeed;
      uniform vec2 uLean;
      varying vec2 vUv;
      ${NOISE2}
      ${FIRE_RAMP_GLSL}
      ${OUT}
      void main() {
        vec2 p = (vUv - vec2(0.5, 0.3)) * 2.0;
        float up = max(p.y, 0.0);
        // Flammen legger seg etter farten
        p.x -= uLean.x * up * up;
        float n = dFbm(vec2(p.x * 2.6 + uSeed, p.y * 1.9 - uTime * 3.2 + uSeed * 3.0));
        float w = 0.42 * (1.0 - smoothstep(0.0, 1.25, up)) + 0.05;
        float body = 1.0 - length(vec2(p.x / w, min(p.y, 0.0) * 2.4)) - up * 0.62 - (n - 0.5) * (0.5 + 1.3 * up);
        float heat = clamp(body * 1.25 * min(uK, 1.6), 0.0, 1.0);
        float pupil = smoothstep(0.2, 0.02, length(p * vec2(2.4, 1.15))) * min(uK, 1.5);
        vec3 col = fireRamp(clamp(0.2 + heat * 0.62 + pupil * 0.4, 0.0, 1.0)) * smoothstep(0.0, 0.2, heat) + vec3(1.0, 0.9, 0.86) * pupil * 0.6;
        float a = clamp(smoothstep(0.02, 0.35, heat) * 0.75 + pupil, 0.0, 1.0) * step(0.004, uK);
        if (a < 0.004) discard;
        vec4 o = screenColor(col, 1.0);
        gl_FragColor = vec4(o.rgb * a, a * 0.8);
        #include <colorspace_fragment>
      }`,
    ...premultiplied,
  });
}

/** Brølet: tynne ringer av trykk som farer ut fra kjeften. */
function roarMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uR: { value: 0 }, uK: { value: 0 }, uTime: { value: 0 } },
    vertexShader: FLAT_VERT,
    fragmentShader: /* glsl */ `
      uniform float uR;
      uniform float uK;
      uniform float uTime;
      varying vec2 vUv;
      ${NOISE2}
      ${FIRE_RAMP_GLSL}
      ${OUT}
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float wob = (dNoise(vec2(a * 5.0, uTime * 4.0)) - 0.5) * 0.05;
        float l1 = smoothstep(0.012, 0.0, abs(r - uR * 0.96 - wob));
        float l2 = smoothstep(0.008, 0.0, abs(r - uR * 0.7 - wob * 0.6)) * 0.55;
        float l3 = smoothstep(0.006, 0.0, abs(r - uR * 0.45)) * 0.3;
        float k = (l1 + l2 + l3) * uK;
        if (k < 0.004) discard;
        vec4 o = screenColor(fireRamp(0.5 + 0.2 * l1) * k, 1.0);
        gl_FragColor = vec4(o.rgb, clamp(k * 0.5, 0.0, 0.8));
        #include <colorspace_fragment>
      }`,
    ...premultiplied,
    depthTest: false,
  });
}

/**
 * Ilden i smellet: en flate mot kameraet der ilden skyter ut fra midten i
 * stråler og tunger av støy, hvitglødende innerst og svart ytterst, og rives
 * opp i hull mens den dør. `uT` er sekunder siden smellet.
 */
function burstMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uSeed: { value: 0 }, uLife: { value: 0.6 } },
    vertexShader: FLAT_VERT,
    fragmentShader: /* glsl */ `
      uniform float uT;
      uniform float uSeed;
      uniform float uLife;
      varying vec2 vUv;
      ${NOISE2}
      ${FIRE_RAMP_GLSL}
      ${OUT}
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        // Støyen må henge sammen rundt hele sirkelen: bruk retningen, ikke vinkelen
        vec2 d = p / max(r, 1e-4);
        float k = uT / uLife;
        float grow = 1.0 - exp(-uT * 11.0);
        // Tunger: fronten når lenger ut i noen retninger enn andre, og de vandrer
        float tongue = dFbm(d * 1.7 + uSeed + vec2(0.0, uT * 0.9));
        float fine = dFbm(d * 5.5 + uSeed * 2.0 - vec2(uT * 1.6, 0.0));
        float front = grow * (0.42 + 0.5 * tongue + 0.16 * fine);
        // Stråler: striper som strømmer utover fra midten
        float rays = dFbm(vec2(dot(d, vec2(7.0, 3.0)) + uSeed, r * 2.2 - uT * 5.0)) * 0.6 + dFbm(vec2(dot(d, vec2(-4.0, 9.0)), r * 5.0 - uT * 9.0)) * 0.4;
        float body = 1.0 - smoothstep(front * 0.35, front, r + (rays - 0.5) * 0.22);
        float heat = body * (1.2 - 0.85 * r / max(front, 1e-3)) * (0.5 + 1.0 * rays);
        // Brenner ut: de svake stripene slukner først, så det blir hull og filler
        heat -= k * k * (0.5 + 1.4 * (1.0 - rays));
        heat = clamp(heat, 0.0, 1.0);
        float core = exp(-r * r / (0.012 + 0.1 * grow)) * exp(-uT * 9.0) * 1.4;
        float h = clamp(heat * 0.92 + core, 0.0, 1.0);
        // Farger i tydelige trinn, som resten av de malte effektene
        float stepped = floor(h * 6.0 + 0.5) / 6.0;
        h = mix(h, stepped, 0.6);
        float alpha = smoothstep(0.04, 0.22, heat + core);
        if (alpha < 0.004) discard;
        vec4 o = screenColor(fireRamp(h) * (0.6 + 0.6 * h), 1.0);
        gl_FragColor = vec4(o.rgb * alpha, alpha * (0.55 + 0.45 * smoothstep(0.0, 0.5, 1.0 - h)));
        #include <colorspace_fragment>
      }`,
    ...premultiplied,
    side: THREE.DoubleSide,
  });
}

// --- Smellet ------------------------------------------------------------------

class Blast {
  readonly group = new THREE.Group();
  /** Ilden mot kameraet, og et lag som ligger flatt og slikker utover bakken. */
  private readonly fire = new THREE.Mesh(QUAD, burstMaterial());
  private readonly low = new THREE.Mesh(QUAD, burstMaterial());
  readonly ground = new GroundMark();
  t = -1;
  radius = 4;
  readonly at = new THREE.Vector3();

  constructor() {
    this.fire.renderOrder = 4;
    this.low.renderOrder = 3;
    this.low.rotation.x = -Math.PI / 2;
    for (const m of [this.fire, this.low]) {
      m.frustumCulled = false;
      m.visible = false;
    }
    (this.low.material as THREE.ShaderMaterial).depthTest = false;
    this.group.add(this.ground.mesh, this.low, this.fire);
    this.group.visible = false;
  }

  /** Sekunder til alt er borte (det svidde merket ligger lengst). */
  static readonly LIFE = 3.2;
  /** Så lenge brenner ilden (s). */
  static readonly FIRE = 0.62;

  start(x: number, y: number, z: number, radius: number, groundAt: (x: number, z: number) => number): void {
    this.t = 0;
    this.radius = radius;
    this.at.set(x, y, z);
    this.ground.place(x, z, radius, groundAt);
    this.ground.mesh.visible = true;
    this.group.visible = true;
    const gy = groundAt(x, z);
    this.low.position.set(x, gy + 0.25, z);
    this.low.scale.setScalar(radius * 2.5);
    for (const m of [this.fire, this.low]) {
      const u = (m.material as THREE.ShaderMaterial).uniforms;
      u.uSeed!.value = Math.random() * 20;
      u.uLife!.value = Blast.FIRE;
    }
  }

  /** Ringen på bakken som viser hvor smellet kommer (før smellet). */
  warn(x: number, z: number, radius: number, k: number, time: number, groundAt: (x: number, z: number) => number): void {
    if (this.t >= 0 && this.t < 0.9) return;
    if (this.ground.radius !== radius || this.at.x !== x || this.at.z !== z || this.t >= 0) {
      this.t = -1;
      this.at.set(x, this.at.y, z);
      this.ground.place(x, z, radius, groundAt);
    }
    this.group.visible = true;
    this.fire.visible = this.low.visible = false;
    this.ground.mesh.visible = k > 0.01;
    const g = this.ground;
    g.mat.uniforms.uTime!.value = time;
    // En ytre ring trekker seg inn mot kanten av smellet
    g.rings.set(1, 0.3 + 0.6 * k, 1 + 0.55 * (1 - k), 0.7 * k * (1 - k) * 4);
    g.sigil.set(0.2 + 0.7 * k, 0.42, 0, 1);
    g.more.set(0, k, 0, 0);
  }

  hide(): void {
    if (this.t < 0) this.group.visible = false;
  }

  stop(): void {
    this.t = -1;
    this.group.visible = false;
  }

  update(dt: number, time: number, camera: THREE.Camera): void {
    if (this.t < 0) return;
    this.t += dt;
    const t = this.t;
    if (t > Blast.LIFE) {
      this.stop();
      return;
    }
    const R = this.radius;
    const burning = t < Blast.FIRE;
    this.fire.visible = this.low.visible = burning;
    if (burning) {
      // Ilden står som en halvkule over bakken, og stiger litt mens den dør
      this.fire.position.set(this.at.x, this.at.y + R * (0.12 + 0.3 * cl(t / Blast.FIRE)), this.at.z);
      this.fire.quaternion.copy(camera.quaternion);
      this.fire.scale.setScalar(R * 2.3);
      (this.fire.material as THREE.ShaderMaterial).uniforms.uT!.value = t;
      (this.low.material as THREE.ShaderMaterial).uniforms.uT!.value = t * 1.15;
    }
    const g = this.ground;
    g.mat.uniforms.uTime!.value = time;
    // En tynn ring farer ut langs bakken, seglet blinker, og gresset er svidd en stund
    const wave = 1 - Math.pow(1 - cl(t / 0.5), 2);
    g.rings.set(1, Math.exp(-t * 5), 0.25 + 1.3 * wave, (1 - cl(t / 0.5)) * 1.2);
    g.sigil.set(Math.exp(-t * 3.2) * 1.4, 0.42 + 0.06 * cl(t / 0.3), cl(t / 0.1) * (1 - cl((t - 1.6) / 1.6)), 1);
    g.more.set(Math.exp(-t * 9) * 1.2, Math.exp(-t * 5), 0, 0);
  }

  dispose(): void {
    (this.fire.material as THREE.Material).dispose();
    (this.low.material as THREE.Material).dispose();
    this.ground.mat.dispose();
    this.ground.mesh.geometry.dispose();
  }
}

// --- Sjelene ------------------------------------------------------------------

interface Soul {
  from: THREE.Vector3;
  /** Der den svinger innom på veien. */
  via: THREE.Vector3;
  /** Flyr til kjeften på skallen (null), eller til et fast sted. */
  to: THREE.Vector3 | null;
  t: number;
  life: number;
  size: number;
  seed: number;
}

/** Slik ser skjermen ut akkurat nå (settes inn i render/PostFx `demon` av den som eier formelen). */
export interface DemonScreen {
  /** Fargene tappes ut av verden (0–1). Blodrødt og blågrønt beholdes. */
  drain: number;
  /** Bildet mørkner et øyeblikk (0–1). */
  dark: number;
  /** Et blodrødt blaff (0–1). */
  flash: number;
}

export class DemonSkullFx {
  readonly group = new THREE.Group();
  /** Lyset på skallen kommer herfra (retning i verden). */
  readonly sun = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
  /** Kjeften og øynene til skallen i verden (oppdateres hver ramme). */
  readonly mouth = new THREE.Vector3();
  readonly eyes = new THREE.Vector3();
  /** Skallens størrelse akkurat nå (m per enhet i modellen). */
  scale = 0.4;
  readonly screen: DemonScreen = { drain: 0, dark: 0, flash: 0 };
  /** Hver gang en sjel når kjeften. */
  onGulp?: () => void;

  private model: SkullModel | null = null;
  private readonly rig = new THREE.Group();
  private readonly eyeFires: THREE.Mesh[] = [];
  private readonly wisps = new Wisps(520);
  private readonly glints = new Glints(700, glowTexture());
  private readonly circle = new GroundMark();
  private readonly blasts = [new Blast(), new Blast()];
  private readonly markSigil = new THREE.Mesh(QUAD, sigilMaterial());
  private readonly brandSigil = new THREE.Mesh(QUAD, sigilMaterial());
  private readonly gazeSigil = new THREE.Mesh(QUAD, sigilMaterial());
  private readonly ghostSigil = new THREE.Mesh(QUAD, sigilMaterial());
  private readonly rift = new THREE.Mesh(QUAD, riftMaterial());
  private readonly roarRing = new THREE.Mesh(QUAD, roarMaterial());
  private readonly gaze: THREE.Mesh;
  private readonly gazePos: THREE.BufferAttribute;
  private readonly souls: Soul[] = [];
  private time = 0;
  private smokeT = 0;
  private emberT = 0;
  private soulT = 0;
  private gulp = 0;
  private readonly last = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private hadSkull = false;
  /** Offeret: midten av det, hvor stort det er, og hvor lenge seglet har brent (−1 = ikke noe offer). */
  private readonly victim = new THREE.Vector3();
  private victimR = 0.5;
  private brandT = -1;
  private circleT = -1;
  private markOn = false;
  private readonly markAt = new THREE.Vector3();
  private markR = 0.5;
  private markK = 0;
  private readonly riftAt = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly side = new THREE.Vector3();

  constructor(private readonly groundAt: (x: number, z: number) => number) {
    this.group.name = 'demon-skull-fx';
    // Modellen hentes med en gang, så den er klar lenge før første ofring
    void loadSkull().catch((e: unknown) => console.warn('Demon Skull: fikk ikke hentet modellen', e));
    this.rig.visible = false;
    this.group.add(this.rig);
    for (const s of [this.markSigil, this.brandSigil, this.gazeSigil, this.ghostSigil, this.roarRing, this.rift]) {
      s.visible = false;
      s.frustumCulled = false;
      s.renderOrder = 5;
      this.group.add(s);
    }
    this.rift.renderOrder = 1;
    // Blikket: en strimmel som snus mot kameraet hver ramme
    const g = new THREE.BufferGeometry();
    this.gazePos = new THREE.BufferAttribute(new Float32Array(12), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.gazePos);
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    this.gaze = new THREE.Mesh(g, gazeMaterial());
    this.gaze.frustumCulled = false;
    this.gaze.visible = false;
    this.gaze.renderOrder = 5;
    this.group.add(this.gaze, this.circle.mesh, this.wisps.mesh, this.glints.mesh);
    for (const b of this.blasts) this.group.add(b.group);
  }

  /** Skallen settes sammen første gang den trengs (modellen hentes så snart formelen finnes). */
  warmup(): void {
    if (this.model) return;
    this.model = buildSkull();
    if (!this.model) return;
    this.rig.add(this.model.root);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(QUAD, eyeMaterial(i * 3.7 + 1));
      m.frustumCulled = false;
      m.renderOrder = 4;
      m.visible = false;
      this.eyeFires.push(m);
      this.group.add(m);
    }
  }

  /** Seglet over monsteret du sikter på (`r` er størrelsen på det). `null` = ingenting å ofre der. */
  mark(at: { x: number; y: number; z: number } | null, r = 0.5): void {
    this.markOn = !!at;
    if (at) {
      this.markAt.set(at.x, at.y, at.z);
      this.markR = r;
    }
  }

  /** Ofringen begynner: seglet brennes inn i monsteret, og ringen brenner seg inn i bakken under det. */
  begin(x: number, y: number, z: number, r: number): void {
    this.warmup();
    this.victim.set(x, y, z);
    this.victimR = r;
    this.brandT = 0;
    this.circleT = 0;
    this.circle.place(x, z, Math.max(1.5, r * 2.2), this.groundAt);
    this.circle.mesh.visible = true;
    this.markK = 0;
  }

  /** Offeret brenner opp: aske, glør, og sjelen som rives opp til der riften skal åpne seg. */
  consume(x: number, y: number, z: number, r: number): void {
    this.brandT = -1;
    this.screen.flash = Math.max(this.screen.flash, 0.5);
    const n = Math.round(14 + r * 14);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const d = r * (0.2 + 0.8 * Math.random());
      // Asken står igjen i formen til monsteret et øyeblikk, og faller sammen
      this.wisps.spawn({ x: x + Math.cos(a) * d, y: y + (up - 0.5) * r * 1.6, z: z + Math.sin(a) * d, vx: Math.cos(a) * rnd(0.2, 1.4), vy: rnd(-0.2, 1.2), vz: Math.sin(a) * rnd(0.2, 1.4), rise: -2.4, drag: 1.8, life: rnd(0.7, 1.4), size: r * rnd(0.5, 0.9), grow: r * rnd(0.9, 1.5), color: Math.random() < 0.5 ? C.ash : C.smoke, cover: 0.85 });
    }
    for (let i = 0; i < n * 2; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rnd(1, 5);
      this.glints.spawn({ x: x + Math.cos(a) * r * 0.5, y: y + rnd(-0.4, 0.6) * r, z: z + Math.sin(a) * r * 0.5, vx: Math.cos(a) * s, vy: rnd(1, 6), vz: Math.sin(a) * s, gravity: 5, drag: 1.2, life: rnd(0.5, 1.2), size: rnd(0.05, 0.12), color: pick([C.crimson, C.ember, C.pale]) });
    }
    // Sjelen: stiger rett opp, og skjærer riften idet den er fremme
    this.riftAt.set(this.victim.x, this.groundAt(this.victim.x, this.victim.z) + DEMON_SKULL.riftUp, this.victim.z);
    this.souls.push({ from: new THREE.Vector3(x, y, z), via: new THREE.Vector3(x + rnd(-0.5, 0.5), y + 0.4, z + rnd(-0.5, 0.5)), to: this.riftAt.clone(), t: 0, life: SKULL_T.tear - SKULL_T.consume, size: 0.5 + r * 0.35, seed: Math.random() * 9 });
  }

  /** Smellet rundt (`x`, `y`, `z`): ild, røyk, gnister og ringen langs bakken. */
  blast(x: number, y: number, z: number, radius: number): void {
    const b = this.blasts.find((q) => q.t < 0 && q.at.x === x && q.at.z === z) ?? this.blasts.find((q) => q.t < 0) ?? this.blasts[0]!;
    b.start(x, y, z, radius, this.groundAt);
    this.screen.dark = 1;
    this.screen.flash = Math.max(this.screen.flash, 0.7);
    // Gnister i stråler, rett ut fra midten
    for (let i = 0; i < 34; i++) {
      const a = Math.random() * Math.PI * 2;
      const el = rnd(-0.1, 1.2);
      const s = rnd(9, 22) * (0.6 + radius / 10);
      this.glints.spawn({ x, y, z, vx: Math.cos(a) * Math.cos(el) * s, vy: Math.sin(el) * s, vz: Math.sin(a) * Math.cos(el) * s, drag: 3.2, life: rnd(0.22, 0.5), size: rnd(0.1, 0.2), color: pick([C.crimson, C.pale, C.white, C.blood]), streak: rnd(4, 8) });
    }
    // Glør som regner ned etterpå
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rnd(2, 7);
      this.glints.spawn({ x, y, z, vx: Math.cos(a) * s, vy: rnd(3, 9), vz: Math.sin(a) * s, gravity: 9, drag: 0.8, life: rnd(0.7, 1.5), size: rnd(0.05, 0.11), color: pick([C.crimson, C.ember, C.blood]) });
    }
    // Svart røyk som velter opp der ilden var
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = radius * 0.3 * Math.sqrt(Math.random());
      this.wisps.spawn({ x: x + Math.cos(a) * d, y: y + rnd(0, 0.6), z: z + Math.sin(a) * d, vx: Math.cos(a) * rnd(0.5, 2.5), vy: rnd(1.5, 4.5), vz: Math.sin(a) * rnd(0.5, 2.5), rise: 0.8, drag: 1.6, life: rnd(1.1, 2.1), size: radius * rnd(0.12, 0.2), grow: radius * rnd(0.3, 0.5), color: C.smoke, cover: 0.8 });
    }
  }

  /** En sjel flyr fra (`x`, `y`, `z`) og inn i kjeften på skallen. */
  harvest(x: number, y: number, z: number): void {
    if (this.souls.length >= 18) return;
    const from = new THREE.Vector3(x, y, z);
    const a = Math.random() * Math.PI * 2;
    this.souls.push({ from, via: new THREE.Vector3(x + Math.cos(a) * 1.6, y + rnd(1.8, 3.4), z + Math.sin(a) * 1.6), to: null, t: -rnd(0.05, 0.35), life: rnd(0.55, 0.85), size: 0.3, seed: Math.random() * 9 });
  }

  /** Brølet idet skallen er ute: glør og røyk blåses ut av kjeften. */
  roar(): void {
    this.screen.flash = Math.max(this.screen.flash, 0.45);
    const s = this.scale;
    for (let i = 0; i < 22; i++) {
      this.tmp.copy(this.fwd).multiplyScalar(rnd(5, 12));
      this.tmp.x += rnd(-2.2, 2.2);
      this.tmp.y += rnd(-1.6, 1.6);
      this.tmp.z += rnd(-2.2, 2.2);
      this.glints.spawn({ x: this.mouth.x, y: this.mouth.y, z: this.mouth.z, vx: this.tmp.x, vy: this.tmp.y, vz: this.tmp.z, drag: 2.6, gravity: 2, life: rnd(0.3, 0.7), size: rnd(0.035, 0.07) * (0.6 + s), color: pick([C.crimson, C.blood, C.pale]), streak: rnd(3, 6) });
    }
  }

  /** Er det noe igjen å tegne? */
  get busy(): boolean {
    return this.hadSkull || this.souls.length > 0 || this.blasts.some((b) => b.t >= 0) || this.brandT >= 0 || this.circleT >= 0;
  }

  /**
   * Hver ramme. `dt` er verdens tid (0 når spillet står stille), `skull` er
   * klokka og reglene, og `pose` stillingen den gir akkurat nå.
   */
  update(dt: number, skull: DemonSkull, pose: SkullPose, camera: THREE.Camera): void {
    this.time += dt;
    const time = this.time;
    const scr = this.screen;
    scr.drain = skull.drain;
    scr.dark = Math.max(0, scr.dark - dt * 9);
    scr.flash = Math.max(0, scr.flash - dt * 3.5);
    this.gulp = Math.max(0, this.gulp - dt * 4);

    // --- Skallen ---
    const show = pose.on > 0.5 && skull.active;
    if (show) this.warmup();
    this.rig.visible = show;
    const size = DEMON_SKULL[skull.tier].skullSize / SKULL_WIDTH;
    this.scale = size;
    const yaw = skull.yaw;
    this.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
    if (this.model) {
      const m = this.model;
      const h = skull.home;
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      this.rig.position.set(h.x + (pose.dx * cos + pose.dz * sin) * size, h.y + pose.dy * size, h.z + (-pose.dx * sin + pose.dz * cos) * size);
      this.rig.rotation.set(pose.pitch, yaw + pose.yaw, pose.roll, 'YXZ');
      this.rig.scale.setScalar(size);
      m.jaw.rotation.x = pose.jaw + this.gulp * 0.25;
      m.jaw.position.set(SKULL_HINGE.x, SKULL_HINGE.y - pose.drop, SKULL_HINGE.z);
      m.look(cl(pose.crack + this.gulp * 0.3), pose.dissolve, pose.eye, time);
      m.sun(this.sun);
      if (pose.clip > 0.5) m.clip(this.tmp.set(h.x, h.y, h.z), this.fwd);
      else m.clip(null);
      this.rig.updateMatrixWorld(true);
      this.mouth.copy(SKULL_MOUTH).applyMatrix4(this.rig.matrixWorld);
      this.eyes.set(0, SKULL_EYES[0].y, SKULL_EYES[0].z + 0.2).applyMatrix4(this.rig.matrixWorld);
      if (dt > 0) this.vel.copy(this.rig.position).sub(this.last).divideScalar(dt);
      this.last.copy(this.rig.position);
      // Ilden i øynene: bare når du ser ansiktet
      camera.getWorldDirection(this.tmp);
      this.tmp2.set(0, 0, 1).transformDirection(this.rig.matrixWorld);
      const facing = -this.tmp.dot(this.tmp2);
      const eyeK = show && pose.dissolve < 0.5 ? (pose.eye + this.gulp * 0.6) * cl((facing + 0.25) / 0.4) : 0;
      this.side.set(1, 0, 0).transformDirection(camera.matrixWorld);
      const lean = cl(-this.vel.dot(this.side) * 0.06, -0.6, 0.6);
      this.eyeFires.forEach((e, i) => {
        e.visible = eyeK > 0.02;
        if (!e.visible) return;
        e.position.copy(SKULL_EYES[i]!).applyMatrix4(this.rig.matrixWorld);
        // Litt mot kameraet, så flammen slikker over brynet
        e.position.addScaledVector(this.tmp, -0.16 * size);
        e.quaternion.copy(camera.quaternion);
        const s = size * (0.46 + 0.16 * Math.min(eyeK, 2));
        e.scale.set(s, s * 1.5, 1);
        // Pupillen står under midten av flammen: løft flammen så pupillen sitter i øyehulen
        e.position.addScaledVector(this.tmp2.set(0, 1, 0).transformDirection(camera.matrixWorld), s * 0.3);
        const u = (e.material as THREE.ShaderMaterial).uniforms;
        u.uK!.value = eyeK;
        u.uTime!.value = time;
        (u.uLean!.value as THREE.Vector2).set(lean, 0);
      });
    }

    // --- Røykhalen: svart røyk med glør og sjeler i stedet for hals ---
    const tail = show && pose.dissolve < 0.6 && pose.clip < 0.5;
    if (tail && dt > 0) {
      this.tmp.copy(SKULL_NECK).applyMatrix4(this.rig.matrixWorld);
      this.smokeT -= dt;
      while (this.smokeT <= 0) {
        this.smokeT += 0.036;
        this.wisps.spawn({ x: this.tmp.x + rnd(-0.22, 0.22) * size, y: this.tmp.y + rnd(-0.1, 0.1) * size, z: this.tmp.z + rnd(-0.22, 0.22) * size, vx: -this.fwd.x * 0.5 + this.vel.x * 0.3 + rnd(-0.2, 0.2), vy: -rnd(1.5, 2.4) * (0.45 + size), vz: -this.fwd.z * 0.5 + this.vel.z * 0.3 + rnd(-0.2, 0.2), drag: 1.0, life: rnd(1.2, 2.0), size: size * rnd(0.85, 1.15), grow: size * rnd(0.2, 0.4), color: C.smoke, cover: 0.88 });
      }
      this.emberT -= dt;
      while (this.emberT <= 0) {
        this.emberT += 0.13;
        this.glints.spawn({ x: this.tmp.x + rnd(-0.3, 0.3) * size, y: this.tmp.y - rnd(0, 0.5) * size, z: this.tmp.z + rnd(-0.3, 0.3) * size, vx: rnd(-0.3, 0.3), vy: -rnd(0.3, 1.2), vz: rnd(-0.3, 0.3), drag: 0.6, life: rnd(0.6, 1.3), size: rnd(0.04, 0.08) * (0.6 + size), color: pick([C.crimson, C.ember, C.blood]) });
      }
      this.soulT -= dt;
      if (this.soulT <= 0) {
        this.soulT = rnd(0.35, 0.8);
        // En fanget sjel som siver ut i røyken
        this.wisps.spawn({ x: this.tmp.x + rnd(-0.25, 0.25) * size, y: this.tmp.y - 0.2 * size, z: this.tmp.z + rnd(-0.25, 0.25) * size, vx: -this.fwd.x * 0.3 + rnd(-0.3, 0.3), vy: -rnd(0.6, 1.0) * (0.5 + size), vz: -this.fwd.z * 0.3 + rnd(-0.3, 0.3), drag: 0.8, life: rnd(1.0, 1.6), size: size * rnd(0.3, 0.45), grow: size * 0.12, color: pick([C.soul, C.soulDeep]), cover: 0.5, glow: 1 });
      }
    }
    // Brenner bort: glør som slipper fra kanten
    if (show && pose.dissolve > 0.02 && pose.dissolve < 0.98 && dt > 0) {
      for (let i = 0; i < 3; i++) {
        this.tmp.set(rnd(-1.6, 1.6), 1.3 - pose.dissolve * 2.6 + rnd(-0.2, 0.2), rnd(-0.8, 0.8)).applyMatrix4(this.rig.matrixWorld);
        this.glints.spawn({ x: this.tmp.x, y: this.tmp.y, z: this.tmp.z, vx: rnd(-0.5, 0.5), vy: rnd(0.5, 2.2), vz: rnd(-0.5, 0.5), drag: 0.8, life: rnd(0.5, 1.1), size: rnd(0.05, 0.1) * (0.6 + size), color: pick([C.crimson, C.ember, C.pale]) });
      }
    }
    this.hadSkull = show;

    // --- Seglet over det du sikter på ---
    this.markK += ((this.markOn ? 1 : 0) - this.markK) * Math.min(1, dt * 12 + (dt === 0 ? 0.2 : 0));
    this.showSigil(this.markSigil, this.markK > 0.02 ? this.markAt : null, 0, this.markR * 1.1 + 0.55, (0.55 + 0.15 * Math.sin(time * 5)) * this.markK, 0.1, camera, this.markR * 1.25 + 0.4);

    // --- Offeret: seglet brenner seg inn, ringen brenner seg inn i bakken ---
    if (this.brandT >= 0) {
      if (dt > 0) this.brandT += dt;
      const k = cl(this.brandT / SKULL_T.consume);
      this.showSigil(this.brandSigil, this.victim, 0, this.victimR * (1.3 + 0.9 * k) + 0.5, 0.5 + 0.9 * k, k, camera, 0);
      if (dt > 0 && Math.random() < 0.9) {
        const a = Math.random() * Math.PI * 2;
        this.glints.spawn({ x: this.victim.x + Math.cos(a) * this.victimR, y: this.victim.y + rnd(-0.6, 0.4) * this.victimR, z: this.victim.z + Math.sin(a) * this.victimR, vx: 0, vy: rnd(1.5, 4) * (0.4 + k), vz: 0, drag: 0.4, life: rnd(0.3, 0.7), size: rnd(0.05, 0.1), color: pick([C.crimson, C.ember]), streak: 2.5 });
      }
    } else this.brandSigil.visible = false;
    if (this.circleT >= 0) {
      if (dt > 0) this.circleT += dt;
      const t = this.circleT;
      const fade = 1 - cl((t - SKULL_T.tear - 1.2) / 1.2);
      const c = this.circle;
      c.mat.uniforms.uTime!.value = time;
      c.rings.set(1, fade * (0.6 + 0.6 * Math.exp(-Math.pow((t - SKULL_T.consume) / 0.2, 2))), 0.62, fade * 0.5 * cl(t / 0.4));
      c.sigil.set(fade * (0.8 + 0.8 * Math.exp(-Math.pow((t - SKULL_T.consume) / 0.25, 2))), 0.5, cl((t - SKULL_T.consume) / 0.2) * fade * 0.8, cl(t / (SKULL_T.consume * 0.85)));
      c.more.set(Math.exp(-Math.pow((t - SKULL_T.consume) / 0.14, 2)) * 0.9, 1, 0, 0);
      if (fade <= 0) {
        this.circleT = -1;
        c.mesh.visible = false;
      }
    }

    // --- Riften ---
    const riftOn = pose.rift > 0.001 && skull.phase === 'ritual';
    this.rift.visible = riftOn;
    if (riftOn) {
      const h = skull.home;
      const tall = size * 6.2;
      this.rift.position.set(h.x, h.y, h.z);
      this.rift.rotation.set(0, yaw, 0);
      this.rift.scale.set(tall * 0.9, tall, 1);
      const u = (this.rift.material as THREE.ShaderMaterial).uniforms;
      u.uOpen!.value = pose.rift;
      u.uTime!.value = time;
      if (dt > 0 && Math.random() < 0.6) {
        const y = rnd(-0.45, 0.45) * tall;
        this.glints.spawn({ x: h.x, y: h.y + y, z: h.z, vx: this.fwd.x * rnd(0.5, 3) + rnd(-1, 1), vy: rnd(-1, 1.5), vz: this.fwd.z * rnd(0.5, 3) + rnd(-1, 1), drag: 1.5, life: rnd(0.3, 0.7), size: rnd(0.05, 0.1), color: pick([C.crimson, C.pale, C.blood]), streak: 2 });
      }
    }

    // --- Brølet ---
    const roarOn = show && pose.roar > 0.002 && pose.roar < 1;
    this.roarRing.visible = roarOn;
    if (roarOn) {
      this.roarRing.position.copy(this.mouth);
      this.roarRing.quaternion.copy(camera.quaternion);
      this.roarRing.scale.setScalar(size * 9);
      const u = (this.roarRing.material as THREE.ShaderMaterial).uniforms;
      u.uR!.value = 0.15 + 0.85 * (1 - Math.pow(1 - pose.roar, 2));
      u.uK!.value = (1 - pose.roar) * 0.9;
      u.uTime!.value = time;
    }

    // --- Blikket: streken fra øynene, seglet over målet, og ringen som viser smellet ---
    const gz = skull.phase === 'attack' && skull.sinceBlast < 0 ? skull.gaze : 0;
    const warn = this.blasts[0]!;
    if (gz > 0) {
      const t = skull.target;
      this.tmp.set(t.x, t.y, t.z);
      this.ribbon(this.eyes, this.tmp, size * 0.34, camera);
      this.gaze.visible = true;
      const u = (this.gaze.material as THREE.ShaderMaterial).uniforms;
      u.uDraw!.value = cl(gz / 0.45);
      u.uK!.value = 0.5 + 0.7 * gz;
      u.uTime!.value = time;
      this.showSigil(this.gazeSigil, this.tmp, 0, 1.0 + 0.9 * gz, cl((gz - 0.3) / 0.25) * (0.7 + 0.5 * gz), gz, camera, 1.3);
      warn.warn(t.x, t.z, skull.radius, cl((gz - 0.2) / 0.8), time, this.groundAt);
    } else {
      this.gaze.visible = false;
      this.gazeSigil.visible = false;
      warn.hide();
    }

    // --- Etterbildet av seglet når skallen er brent bort ---
    if (pose.ghost > 0.01 && skull.active) {
      this.tmp.copy(SKULL_BROW).applyMatrix4(this.rig.matrixWorld);
      this.showSigil(this.ghostSigil, this.tmp, 0, size * 1.5, pose.ghost * 0.9, 0.2, camera, 0);
    } else this.ghostSigil.visible = false;

    // --- Sjelene ---
    for (let i = this.souls.length - 1; i >= 0; i--) {
      const s = this.souls[i]!;
      if (dt > 0) s.t += dt;
      if (s.t < 0) continue;
      const to = s.to ?? this.mouth;
      // Uten skalle har ikke sjelen noe sted å dra
      if (!s.to && !skull.out) {
        this.souls.splice(i, 1);
        continue;
      }
      const k = cl(s.t / s.life);
      const e = k * k * (3 - 2 * k);
      const a = (1 - e) * (1 - e);
      const b = 2 * e * (1 - e);
      const c = e * e;
      const wob = Math.sin(s.seed + s.t * 14) * 0.18 * (1 - e);
      const x = s.from.x * a + s.via.x * b + to.x * c + wob;
      const y = s.from.y * a + s.via.y * b + to.y * c;
      const z = s.from.z * a + s.via.z * b + to.z * c + Math.cos(s.seed * 2 + s.t * 11) * 0.18 * (1 - e);
      if (dt > 0) {
        // Hodet lyser blekt, og halen blir hengende igjen som blågrønn røyk
        this.wisps.spawn({ x, y, z, vx: rnd(-0.2, 0.2), vy: rnd(-0.1, 0.4), vz: rnd(-0.2, 0.2), drag: 1, life: 0.34, size: s.size * 0.9, grow: s.size * 0.25, color: C.soul, cover: 0.45, glow: 1 });
        this.wisps.spawn({ x, y, z, vx: 0, vy: 0, vz: 0, drag: 1, life: 0.16, size: s.size * 0.4, grow: 0, color: C.soulPale, cover: 0.3, glow: 1 });
        this.wisps.spawn({ x: x + rnd(-0.08, 0.08), y: y + rnd(-0.08, 0.08), z: z + rnd(-0.08, 0.08), vx: rnd(-0.3, 0.3), vy: rnd(0, 0.5), vz: rnd(-0.3, 0.3), drag: 1, life: rnd(0.4, 0.75), size: s.size * 0.7, grow: s.size * 0.2, color: Math.random() < 0.3 ? C.soul : C.soulDeep, cover: 0.5, glow: 1 });
        if (Math.random() < 0.5) this.glints.spawn({ x, y, z, vx: rnd(-0.6, 0.6), vy: rnd(-0.3, 0.8), vz: rnd(-0.6, 0.6), drag: 1.5, life: rnd(0.25, 0.5), size: rnd(0.04, 0.09), color: pick([C.soul, C.soulPale]) });
      }
      if (k >= 1) {
        this.souls.splice(i, 1);
        if (!s.to) {
          this.gulp = 1;
          this.onGulp?.();
        } else {
          // Sjelen skjærer flengen: gnister langs den
          for (let j = 0; j < 16; j++) this.glints.spawn({ x: to.x, y: to.y + rnd(-1, 1), z: to.z, vx: rnd(-3, 3), vy: rnd(-4, 4), vz: rnd(-3, 3), drag: 2, life: rnd(0.25, 0.55), size: rnd(0.06, 0.12), color: pick([C.soulPale, C.soul, C.crimson]), streak: 3 });
        }
      }
    }

    for (const b of this.blasts) b.update(dt, time, camera);
    this.wisps.update(dt, time);
    this.glints.update(dt);
  }

  /** Viser seglet `mesh` over `at` (løftet `lift` m), `size` m stort, snudd mot kameraet. */
  private showSigil(mesh: THREE.Mesh, at: THREE.Vector3 | null, _pad: number, size: number, k: number, hot: number, camera: THREE.Camera, lift: number): void {
    mesh.visible = !!at && k > 0.01;
    if (!mesh.visible || !at) return;
    mesh.position.set(at.x, at.y + lift, at.z);
    mesh.quaternion.copy(camera.quaternion);
    mesh.scale.setScalar(size);
    const u = (mesh.material as THREE.ShaderMaterial).uniforms;
    u.uK!.value = k;
    u.uHot!.value = hot;
    u.uTime!.value = this.time;
  }

  /** Legger strimmelen til blikket fra `a` til `b`, `width` m bred, vendt mot kameraet. */
  private ribbon(a: THREE.Vector3, b: THREE.Vector3, width: number, camera: THREE.Camera): void {
    const dir = this.side.copy(b).sub(a);
    const view = this.tmp2.copy(camera.position).sub(a);
    dir.cross(view).normalize().multiplyScalar(width * 0.5);
    const p = this.gazePos;
    p.setXYZ(0, a.x - dir.x, a.y - dir.y, a.z - dir.z);
    p.setXYZ(1, a.x + dir.x, a.y + dir.y, a.z + dir.z);
    p.setXYZ(2, b.x - dir.x, b.y - dir.y, b.z - dir.z);
    p.setXYZ(3, b.x + dir.x, b.y + dir.y, b.z + dir.z);
    p.needsUpdate = true;
  }

  /** Rydder bort alt (ny runde). */
  reset(): void {
    this.rig.visible = false;
    for (const e of this.eyeFires) e.visible = false;
    for (const s of [this.markSigil, this.brandSigil, this.gazeSigil, this.ghostSigil, this.roarRing, this.rift, this.gaze, this.circle.mesh]) s.visible = false;
    for (const b of this.blasts) b.stop();
    this.wisps.clear();
    this.glints.clear();
    this.souls.length = 0;
    this.brandT = -1;
    this.circleT = -1;
    this.markOn = false;
    this.markK = 0;
    this.hadSkull = false;
    this.screen.drain = this.screen.dark = this.screen.flash = 0;
  }

  dispose(): void {
    this.model?.dispose();
    this.wisps.dispose();
    this.glints.dispose();
    for (const b of this.blasts) b.dispose();
  }
}
