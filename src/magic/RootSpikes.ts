/**
 * Root Spikes: røtter som bryter opp av bakken under en flokk. Først lyser
 * bakken opp i sprekker, så skyter røttene opp (de skyves opp av jorda, så
 * tuppen kommer først), står og holder monstrene fast, og synker ned igjen.
 * Reglene (skade, radius, fastlåsing) står i rootSpikesMath.ts, og hvor det
 * skjer avgjøres i rootSpikesCast.ts.
 *
 * Alt er laget én gang: alle røtter tegnes i ett tegnekall og lyset på bakken
 * i ett, bevegelsen regnes ut på skjermkortet, og ingen lys legges til eller
 * fjernes.
 */
import * as THREE from 'three';
import type { Particles } from '../fx/Particles';
import { glowTexture } from '../player/apprentice/textures';
import { Glints } from './paintFx';
import { ROOT_SPIKES, spikeCount } from './rootSpikesMath';

/** Flest røtter og lysende felt som kan tegnes samtidig (de eldste byttes ut). */
const SPIKE_SLOTS = 160;
const GROUND_SLOTS = 6;
/** Flest utbrudd som kan være på vei samtidig. */
const BURSTS = 4;
const RINGS = 10;
const SIDES = 7;
/** Så lang tid bruker en rot på å skyte opp og på å synke ned igjen (s). */
const RISE = 0.15;
const SINK = 0.55;
/** Så lenge lyser bakken etter at røttene har brutt opp (s). */
const AFTERGLOW = 0.9;

const BARK_DARK = new THREE.Color('#573c27');
const BARK_MID = new THREE.Color('#84603a');
const BARK_LIGHT = new THREE.Color('#cfa96c');
const SAP = new THREE.Color('#b9ff62');
const GOLD = new THREE.Color('#ffe9a0');
const SPARKS = [SAP, SAP, GOLD, new THREE.Color('#e8ffd0')];
const SOIL = [new THREE.Color('#3a2a1c'), new THREE.Color('#4d3824'), new THREE.Color('#2a1f15')];

const SPIKE_VERT = /* glsl */ `
attribute vec4 aBase; // x, y, z (der rota bryter opp), høyde (m)
attribute vec4 aLean; // retning den lener seg (x, z), hvor mye den bøyer, tykkelse (m)
attribute vec3 aTime; // født (s), hvor lenge den står oppe (s), frø
uniform float uTime;
varying vec3 vNormal;
varying vec3 vView;
varying float vHgt;
varying float vAng;
varying float vSeed;
varying float vAge;

void main() {
  float age = uTime - aTime.x;
  float hold = aTime.y;
  float seed = aTime.z;
  vHgt = position.y;
  vAng = atan(position.z, position.x);
  vSeed = seed;
  vAge = age;
  if (age < 0.0 || age > hold + ${(RISE + SINK).toFixed(2)}) {
    vNormal = vec3(0.0, 1.0, 0.0);
    vView = vec3(0.0, 0.0, 1.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // Skyter opp med et lite overslag, står, og synker rolig ned igjen
  float k = clamp(age / ${RISE.toFixed(2)}, 0.0, 1.0) - 1.0;
  float up = 1.0 + 2.2 * k * k * k + 1.2 * k * k;
  float down = smoothstep(hold + ${RISE.toFixed(2)}, hold + ${(RISE + SINK).toFixed(2)}, age);
  float grow = up * (1.0 - down * down);
  float H = aBase.w;
  float h = position.y;
  // Tykk og knudrete ved bakken, spiss i toppen
  float knot = 1.0 + 0.2 * sin(h * 13.0 + seed * 6.0) + 0.12 * sin(h * 29.0 + vAng * 2.0 + seed);
  float rad = aLean.w * pow(1.0 - h, 0.72) * knot;
  // Overslaget strekker rota litt i stedet for å løfte den fra bakken
  vec3 p = vec3(position.x * rad, h * H * max(grow, 1.0), position.z * rad);
  // Bøyer seg utover og vrir seg litt, som en rot og ikke en påle
  p.xz += aLean.xy * (h * h * aLean.z * H);
  float sway = H * h * (1.0 - 0.45 * h);
  p.x += sin(h * 6.0 + seed) * 0.1 * sway;
  p.z += cos(h * 5.1 + seed * 1.3) * 0.1 * sway;
  // Rota skyves opp av jorda: det som ikke har kommet opp ennå, ligger under bakken
  p.y -= (1.0 - min(grow, 1.0)) * H * 1.06;
  vec3 world = aBase.xyz + p;
  vNormal = normalize(vec3(position.x, 0.32, position.z));
  vView = normalize(cameraPosition - world);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const SPIKE_FRAG = /* glsl */ `
uniform vec3 uDark;
uniform vec3 uMid;
uniform vec3 uLight;
uniform vec3 uSap;
uniform vec3 uSun;
varying vec3 vNormal;
varying vec3 vView;
varying float vHgt;
varying float vAng;
varying float vSeed;
varying float vAge;

void main() {
  vec3 n = normalize(vNormal);
  // Malt lys i tre trinn, som resten av skogen
  float ndl = dot(n, normalize(uSun)) * 0.5 + 0.5;
  float lit = smoothstep(0.36, 0.43, ndl);
  float sunny = smoothstep(0.7, 0.77, ndl);
  vec3 col = mix(uDark, uMid, lit);
  col = mix(col, uLight, sunny * 0.75);
  // Lysere mot tuppen, der veden er ung
  col = mix(col, uLight, 0.3 * vHgt * vHgt * lit);
  // Furer i barken som vrir seg oppover
  float lane = fract(vAng * 0.7958 + vHgt * 1.3 + sin(vHgt * 8.0 + vSeed) * 0.12 + vSeed);
  col *= 1.0 - 0.22 * smoothstep(0.12, 0.0, abs(lane - 0.5));
  // Sevje som lyser i furene: sterkt idet rota bryter opp, så bare en glød
  float vein = smoothstep(0.1, 0.0, abs(fract(vAng * 0.3183 + vHgt * 0.9 + vSeed * 0.37) - 0.5));
  float glow = (1.3 * exp(-vAge * 3.2) + 0.22) * (0.35 + 0.65 * (1.0 - vHgt));
  col += uSap * vein * glow;
  // Mørk kant mot lufta, så røttene står tydelig mot gresset
  float rim = 1.0 - max(dot(n, normalize(vView)), 0.0);
  col *= 1.0 - 0.4 * smoothstep(0.78, 0.98, rim);
  gl_FragColor = vec4(col, 1.0);
}
`;

const GROUND_VERT = /* glsl */ `
attribute vec4 aPos;  // x, y, z, radius (m)
attribute vec3 aTime; // født (s), varsel (s), frø
varying vec2 vUv;
varying float vAge;
varying float vWarn;
varying float vSeed;
uniform float uTime;

void main() {
  vAge = uTime - aTime.x;
  vWarn = aTime.y;
  vSeed = aTime.z;
  vUv = position.xz * 2.0;
  if (vAge < 0.0 || vAge > aTime.y + ${AFTERGLOW.toFixed(2)}) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 world = aPos.xyz + vec3(position.x, 0.0, position.z) * aPos.w * 3.6;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const GROUND_FRAG = /* glsl */ `
uniform vec3 uSap;
uniform vec3 uGold;
varying vec2 vUv;
varying float vAge;
varying float vWarn;
varying float vSeed;

float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float jag(float x) {
  float i = floor(x);
  return mix(h1(i), h1(i + 1.0), fract(x)) * 2.0 - 1.0;
}

void main() {
  // r = 1 er kanten av området
  float r = length(vUv) * 1.8;
  if (r > 1.8) discard;
  float ang = atan(vUv.y, vUv.x);
  float pre = clamp(vAge / max(vWarn, 0.001), 0.0, 1.0);
  float post = max(0.0, vAge - vWarn);
  float burst = step(0.0001, post);
  // Sprekker som løper ut fra midten mens bakken varsler
  float a = (ang + 3.14159) * 1.7507 + vSeed;
  // 11 felt rundt hele sirkelen (1.7507 = 11 / 2π), så sømmen bak ikke synes
  float lane = mod(floor(a), 11.0);
  float wob = jag(r * 6.0 + lane * 7.3 + vSeed) * 0.2;
  // Langt unna og i flat vinkel blir strekene tynnere enn en piksel: da gjøres de bredere, så de ikke blir prikkete
  float px = fwidth(r);
  float lineW = max(0.05 + 0.05 * r, px * 2.6 / max(r, 0.08));
  float line = smoothstep(lineW, 0.0, abs(fract(a + wob) - 0.5));
  float reach = pre * (0.55 + 0.5 * h1(lane + vSeed));
  float cracks = line * smoothstep(reach, reach - 0.2, r) * smoothstep(0.04, 0.12, r);
  float crackGlow = cracks * (0.7 + 1.1 * pre) * exp(-post * 3.0);
  // Kanten av området lyser opp, og når røttene bryter opp løper en tynn ring utover
  float ringW = max(0.035, px * 1.4);
  float rim = smoothstep(ringW, 0.0, abs(r - 1.0)) * pre * pre * exp(-post * 6.0);
  float wave = smoothstep(ringW * 1.3, 0.0, abs(r - (1.0 + post * 1.5))) * burst * exp(-post * 4.2);
  float heart = exp(-r * r * 3.5) * (0.4 * pre * exp(-post * 4.0) + 0.7 * burst * exp(-post * 8.0));
  vec3 col = uSap * (crackGlow + rim * 0.8 + wave * 0.9) + uGold * (heart + crackGlow * 0.45 + wave * 0.3);
  gl_FragColor = vec4(col, 1.0);
}
`;

/** En kjegle som står rett opp: ringer oppover, og skjermkortet former den til en rot. */
function spikeGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= RINGS; r++) {
    const h = r / RINGS;
    for (let s = 0; s < SIDES; s++) {
      const a = (s / SIDES) * Math.PI * 2;
      pos.push(Math.cos(a), h, Math.sin(a));
    }
  }
  for (let r = 0; r < RINGS; r++) {
    for (let s = 0; s < SIDES; s++) {
      const a = r * SIDES + s;
      const b = r * SIDES + ((s + 1) % SIDES);
      const c = a + SIDES;
      const d = b + SIDES;
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

/** Et utbrudd som er varslet: hvor, hvor stort, og hvor lenge til røttene bryter opp. */
interface Burst {
  live: boolean;
  wait: number;
  x: number;
  z: number;
  radius: number;
  hold: number;
}

export class RootSpikes {
  readonly group = new THREE.Group();
  /** Hvor sola står (retning mot sola), så røttene får samme lys som skogen. */
  readonly sun = new THREE.Vector3(0.45, 0.8, 0.4);
  /** Høyden på bakken i (`x`, `z`). */
  groundAt: (x: number, z: number) => number = () => 0;
  /** Bakken begynner å lyse her (lyd). */
  onWarn?: (x: number, y: number, z: number) => void;
  /** Røttene bryter opp i en sirkel med `radius` rundt (`x`, `z`): gjør skaden og hold monstrene fast. */
  onErupt?: (x: number, y: number, z: number, radius: number) => void;

  private readonly time = { value: 0 };
  private readonly aBase: THREE.InstancedBufferAttribute;
  private readonly aLean: THREE.InstancedBufferAttribute;
  private readonly aTime: THREE.InstancedBufferAttribute;
  private readonly gPos: THREE.InstancedBufferAttribute;
  private readonly gTime: THREE.InstancedBufferAttribute;
  private readonly spikes: THREE.Mesh;
  private readonly ground: THREE.Mesh;
  private readonly glints = new Glints(200, glowTexture());
  private readonly bursts: Burst[] = [];
  private spike = 0;
  private patch = 0;
  /** Etter dette tidspunktet er alle røtter nede og alt lys sloknet. */
  private quietAt = 0;

  /** `dirt` er partiklene jordklumpene kastes opp med (ikke-lysende), hvis det finnes noen. */
  constructor(private readonly dirt: Particles | null = null) {
    this.group.name = 'root-spikes';
    const attr = (g: THREE.InstancedBufferGeometry, name: string, slots: number, n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(slots * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    const sg = new THREE.InstancedBufferGeometry();
    const cone = spikeGeometry();
    sg.setAttribute('position', cone.getAttribute('position'));
    sg.setIndex(cone.getIndex());
    this.aBase = attr(sg, 'aBase', SPIKE_SLOTS, 4);
    this.aLean = attr(sg, 'aLean', SPIKE_SLOTS, 4);
    this.aTime = attr(sg, 'aTime', SPIKE_SLOTS, 3);
    // Tomme plasser er «født» for lenge siden, så de tegnes ikke
    for (let i = 0; i < SPIKE_SLOTS; i++) (this.aTime.array as Float32Array)[i * 3] = -100;
    sg.instanceCount = SPIKE_SLOTS;
    this.spikes = new THREE.Mesh(
      sg,
      new THREE.ShaderMaterial({
        uniforms: { uTime: this.time, uDark: { value: BARK_DARK }, uMid: { value: BARK_MID }, uLight: { value: BARK_LIGHT }, uSap: { value: SAP }, uSun: { value: this.sun } },
        vertexShader: SPIKE_VERT,
        fragmentShader: SPIKE_FRAG,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );

    const gg = new THREE.InstancedBufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5], 3));
    gg.setIndex([0, 2, 1, 1, 2, 3]);
    this.gPos = attr(gg, 'aPos', GROUND_SLOTS, 4);
    this.gTime = attr(gg, 'aTime', GROUND_SLOTS, 3);
    for (let i = 0; i < GROUND_SLOTS; i++) (this.gTime.array as Float32Array)[i * 3] = -100;
    gg.instanceCount = GROUND_SLOTS;
    this.ground = new THREE.Mesh(
      gg,
      new THREE.ShaderMaterial({
        uniforms: { uTime: this.time, uSap: { value: SAP }, uGold: { value: GOLD } },
        vertexShader: GROUND_VERT,
        fragmentShader: GROUND_FRAG,
        transparent: true,
        depthWrite: false,
        // Lyset tegnes oppå gresset, ellers skjuler det høye gresset hele varselet
        depthTest: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        toneMapped: false,
      }),
    );
    this.ground.renderOrder = 5;
    for (const m of [this.spikes, this.ground]) {
      m.frustumCulled = false;
      m.visible = false;
      this.group.add(m);
    }
    this.group.add(this.glints.mesh);
    for (let i = 0; i < BURSTS; i++) this.bursts.push({ live: false, wait: 0, x: 0, z: 0, radius: 0, hold: 0 });
  }

  /**
   * Varsler et utbrudd i (`x`, `z`) med denne radiusen: bakken lyser opp, og
   * etter varselet bryter røttene opp og blir stående i `hold` sekunder.
   */
  burst(x: number, z: number, radius: number, hold: number): void {
    // Ledig plass, ellers den som er nærmest ved å bryte opp
    let b = this.bursts[0]!;
    for (const k of this.bursts) {
      if (!k.live) {
        b = k;
        break;
      }
      if (k.wait < b.wait) b = k;
    }
    b.live = true;
    b.wait = ROOT_SPIKES.warn;
    b.x = x;
    b.z = z;
    b.radius = radius;
    b.hold = hold;
    const y = this.groundAt(x, z);
    const i = this.patch;
    this.patch = (i + 1) % GROUND_SLOTS;
    const p = this.gPos.array as Float32Array;
    p[i * 4] = x;
    p[i * 4 + 1] = y + 0.12;
    p[i * 4 + 2] = z;
    p[i * 4 + 3] = radius;
    const t = this.gTime.array as Float32Array;
    t[i * 3] = this.time.value;
    t[i * 3 + 1] = ROOT_SPIKES.warn;
    t[i * 3 + 2] = Math.random() * 40;
    this.gPos.needsUpdate = true;
    this.gTime.needsUpdate = true;
    this.quietAt = Math.max(this.quietAt, this.time.value + ROOT_SPIKES.warn + hold + RISE + SINK + 0.3);
    this.onWarn?.(x, y, z);
  }

  /** Lar varslene telle ned og røttene bryte opp. `dt = 0` (pause) fryser alt. */
  update(dt: number): void {
    this.glints.update(dt);
    if (dt <= 0) return;
    this.time.value += dt;
    for (const b of this.bursts) {
      if (!b.live) continue;
      b.wait -= dt;
      if (b.wait > 0) continue;
      b.live = false;
      this.erupt(b);
    }
    const on = this.time.value < this.quietAt;
    this.spikes.visible = on;
    this.ground.visible = on;
  }

  private erupt(b: Burst): void {
    const y = this.groundAt(b.x, b.z);
    const n = Math.min(40, spikeCount(b.radius));
    const turn = Math.random() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      // Én stor i midten, resten spredt jevnt utover (gyllen vinkel), lavere og mer på skrå mot kanten
      const u = k === 0 ? 0 : Math.sqrt((k + 0.3 * Math.random()) / n) * 0.92;
      const a = turn + k * 2.39996 + (Math.random() - 0.5) * 0.5;
      const x = b.x + Math.cos(a) * u * b.radius;
      const z = b.z + Math.sin(a) * u * b.radius;
      const height = ROOT_SPIKES.height * (k === 0 ? 1.12 : (0.5 + Math.random() * 0.5) * (1 - 0.3 * u));
      const leanA = k === 0 ? Math.random() * Math.PI * 2 : a + (Math.random() - 0.5) * 1.1;
      this.addSpike(x, z, height, leanA, k === 0 ? 0.1 : 0.14 + Math.random() * 0.26 + u * 0.12, height * (0.115 + Math.random() * 0.04), u * 0.07 + Math.random() * 0.04, b.hold);
      // En liten torn ved siden av hver stor, så det ser ut som et kratt og ikke en rekke påler
      const ta = a + 1.3 + Math.random() * 2;
      const td = 0.25 + Math.random() * 0.45;
      this.addSpike(x + Math.cos(ta) * td, z + Math.sin(ta) * td, 0.45 + Math.random() * 0.55, ta, 0.3 + Math.random() * 0.35, 0.05 + Math.random() * 0.03, u * 0.07 + 0.03 + Math.random() * 0.06, b.hold);
      this.fling(x, y, z, a);
    }
    this.onErupt?.(b.x, y, b.z, b.radius);
  }

  private addSpike(x: number, z: number, height: number, leanA: number, bend: number, thick: number, delay: number, hold: number): void {
    const i = this.spike;
    this.spike = (i + 1) % SPIKE_SLOTS;
    const base = this.aBase.array as Float32Array;
    base[i * 4] = x;
    // Litt ned i bakken, så rota ikke svever i en skråning
    base[i * 4 + 1] = this.groundAt(x, z) - 0.08;
    base[i * 4 + 2] = z;
    base[i * 4 + 3] = height;
    const lean = this.aLean.array as Float32Array;
    lean[i * 4] = Math.cos(leanA);
    lean[i * 4 + 1] = Math.sin(leanA);
    lean[i * 4 + 2] = bend;
    lean[i * 4 + 3] = thick;
    const t = this.aTime.array as Float32Array;
    t[i * 3] = this.time.value + delay;
    t[i * 3 + 1] = hold;
    t[i * 3 + 2] = Math.random() * 60;
    this.aBase.needsUpdate = true;
    this.aLean.needsUpdate = true;
    this.aTime.needsUpdate = true;
  }

  /** Jord og lysstriper som kastes opp der en rot bryter gjennom. */
  private fling(x: number, y: number, z: number, a: number): void {
    for (let s = 0; s < 3; s++) {
      const sa = a + (Math.random() - 0.5) * 2.4;
      const out = 0.6 + Math.random() * 1.8;
      this.glints.spawn({
        x,
        y: y + 0.2,
        z,
        vx: Math.cos(sa) * out,
        vy: 4 + Math.random() * 5,
        vz: Math.sin(sa) * out,
        drag: 0.9,
        gravity: 9,
        life: 0.25 + Math.random() * 0.3,
        size: 0.08 + Math.random() * 0.08,
        color: SPARKS[Math.floor(Math.random() * SPARKS.length)]!,
        streak: 2.5 + Math.random() * 2.5,
      });
    }
    if (!this.dirt) return;
    for (let s = 0; s < 4; s++) {
      const sa = a + (Math.random() - 0.5) * 3;
      const out = 0.8 + Math.random() * 2.6;
      this.dirt.spawn({
        x: x + Math.cos(sa) * 0.15,
        y: y + 0.15,
        z: z + Math.sin(sa) * 0.15,
        vx: Math.cos(sa) * out,
        vy: 3 + Math.random() * 4.5,
        vz: Math.sin(sa) * out,
        color: SOIL[Math.floor(Math.random() * SOIL.length)]!,
        life: 0.5 + Math.random() * 0.4,
        size: 0.07 + Math.random() * 0.1,
        gravity: 16,
      });
    }
  }

  /** Fjerner alt (ny runde, tilbake til menyen). */
  clear(): void {
    for (const b of this.bursts) b.live = false;
    const t = this.aTime.array as Float32Array;
    for (let i = 0; i < SPIKE_SLOTS; i++) t[i * 3] = -100;
    const g = this.gTime.array as Float32Array;
    for (let i = 0; i < GROUND_SLOTS; i++) g[i * 3] = -100;
    this.aTime.needsUpdate = true;
    this.gTime.needsUpdate = true;
    this.quietAt = 0;
    this.spikes.visible = false;
    this.ground.visible = false;
    this.glints.clear();
  }
}
