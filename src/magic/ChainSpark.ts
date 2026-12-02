/**
 * Chain Spark: lynet som slår ut fra staven og hopper fra monster til monster.
 * Hvert ledd er et kantete lysbånd som tar ny form et par ganger mens det
 * lever, med et tynnere etterslag, små greiner ut fra treffet, et glimt med en
 * tynn lysring, og lysstriper som spruter. Reglene (skade, hopp, rekkevidde)
 * står i chainSparkMath.ts, og hvem som treffes avgjøres i chainSparkCast.ts.
 *
 * Alt er laget én gang: alle lyn tegnes i ett tegnekall og alle glimt i ett,
 * og ingen lys legges til eller fjernes.
 */
import * as THREE from 'three';
import { glowTexture } from '../player/apprentice/textures';
import { CHAIN_SPARK } from './chainSparkMath';
import { Glints } from './paintFx';

/** Flest lysbånd og glimt som kan tegnes samtidig (de eldste byttes ut). */
const BOLT_SLOTS = 128;
const FLARE_SLOTS = 48;
/** Flest kjeder som kan løpe samtidig. */
const CHAINS = 6;
const SEGMENTS = 30;
/** Så lenge lever et ledd i lynet (s). */
const BOLT_LIFE = 0.46;
const FLARE_LIFE = 0.34;

const WHITE = new THREE.Color('#fffdf0');
const GOLD = new THREE.Color('#ffe45c');
const AMBER = new THREE.Color('#ffb52e');
const VIOLET = new THREE.Color('#7a8cff');
const SPARKS = [WHITE, WHITE, GOLD, GOLD, AMBER, VIOLET];

const BOLT_VERT = /* glsl */ `
attribute vec3 aA;
attribute vec3 aB;
attribute vec4 aFx;   // født (s), frø, bredde (m), utslag (m)
attribute vec2 aLife; // levetid (s), lysstyrke
uniform float uTime;
varying vec2 vUv;
varying float vFade;

float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
// Kantet støy: rette streker mellom tilfeldige punkter, som knekkene i et lyn
float jag(float x) {
  float i = floor(x);
  return mix(h1(i), h1(i + 1.0), fract(x)) * 2.0 - 1.0;
}
vec3 path(float t, float seed, float amp, vec3 u, vec3 w) {
  t = clamp(t, 0.0, 1.0);
  // Endene står fast (i staven og i monsteret), midten slår ut
  float env = pow(sin(3.14159 * t), 0.6);
  float o1 = jag(t * 4.0 + seed) * 0.62 + jag(t * 11.0 + seed * 1.7) * 0.3 + jag(t * 27.0 + seed * 2.3) * 0.13;
  float o2 = jag(t * 4.0 + seed + 40.0) * 0.62 + jag(t * 11.0 + seed * 1.7 + 71.0) * 0.3 + jag(t * 27.0 + seed * 2.3 + 13.0) * 0.13;
  return mix(aA, aB, t) + (u * o1 + w * o2) * amp * env;
}

void main() {
  float age = uTime - aFx.x;
  float k = age / max(aLife.x, 0.001);
  vUv = vec2(position.x, position.y);
  if (k < 0.0 || k >= 1.0) {
    vFade = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // Lynet tar ny form et par ganger mens det lever
  float beat = floor(age / 0.06);
  float seed = aFx.y + beat * 19.19;
  vec3 d = aB - aA;
  vec3 dir = d / max(length(d), 0.0001);
  vec3 u = normalize(cross(dir, abs(dir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
  vec3 w = cross(dir, u);
  float t = position.x;
  vec3 p = path(t, seed, aFx.w, u, w);
  vec3 p0 = path(t - 0.012, seed, aFx.w, u, w);
  vec3 p1 = path(t + 0.012, seed, aFx.w, u, w);
  vec3 vp = (viewMatrix * vec4(p, 1.0)).xyz;
  vec3 tv = (viewMatrix * vec4(p1 - p0, 0.0)).xyz;
  // Båndet vender alltid flaten mot kameraet
  vec3 side = normalize(cross(tv, vp) + vec3(0.00001, 0.0, 0.0));
  float taper = 0.5 + 0.5 * sin(3.14159 * clamp(t, 0.0, 1.0));
  vp += side * position.y * aFx.z * 0.5 * taper;
  // Sterkt i slaget, et nytt blaff i hvert formskifte, og så dør det ut
  float flick = 0.7 + 0.3 * h1(beat + aFx.y);
  // Et lyn som går rett forbi kameraet skal ikke fylle hele skjermen
  float near = smoothstep(0.5, 2.6, -vp.z);
  vFade = pow(1.0 - k, 1.15) * flick * aLife.y * near;
  gl_Position = projectionMatrix * vec4(vp, 1.0);
}
`;

const BOLT_FRAG = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uGlow;
uniform vec3 uEdge;
varying vec2 vUv;
varying float vFade;

void main() {
  float v = abs(vUv.y);
  float core = smoothstep(0.2, 0.05, v);
  float glow = pow(1.0 - v, 2.6);
  float halo = pow(1.0 - v, 1.2) * 0.22;
  vec3 col = uCore * core * 1.5 + uGlow * glow * 0.85 + uEdge * halo;
  gl_FragColor = vec4(col * vFade, 1.0);
}
`;

const FLARE_VERT = /* glsl */ `
attribute vec4 aPos; // x, y, z, størrelse (m)
attribute vec2 aFx;  // født (s), frø
uniform float uTime;
varying vec2 vUv;
varying float vK;
varying float vSeed;

void main() {
  float k = (uTime - aFx.x) / ${FLARE_LIFE.toFixed(2)};
  vUv = position.xy * 2.0;
  vK = k;
  vSeed = aFx.y;
  if (k < 0.0 || k >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
  mv.xy += position.xy * aPos.w;
  gl_Position = projectionMatrix * mv;
}
`;

const FLARE_FRAG = /* glsl */ `
uniform vec3 uCore;
uniform vec3 uGlow;
uniform vec3 uEdge;
varying vec2 vUv;
varying float vK;
varying float vSeed;

float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float out1 = 1.0 - (1.0 - vK) * (1.0 - vK);
  float dim = (1.0 - vK) * (1.0 - vK);
  // Hvitt glimt i midten som slokner fort
  float hot = exp(-r * r * 26.0) * dim * 1.6;
  // Korte, ujevne stråler ut fra treffet
  float ang = atan(vUv.y, vUv.x);
  float lane = floor((ang + 3.14159) * 2.2282 + vSeed);
  float inLane = abs(fract((ang + 3.14159) * 2.2282 + vSeed) - 0.5);
  float reach = 0.35 + 0.6 * h1(lane + vSeed * 3.1);
  float ray = smoothstep(0.16, 0.0, inLane) * smoothstep(reach, reach * 0.2, r) * step(0.35, h1(lane * 1.7 + vSeed)) * dim;
  // En tynn lysring som løper utover
  float ringR = 0.16 + 0.78 * out1;
  float ring = smoothstep(0.035, 0.0, abs(r - ringR)) * (1.0 - vK) * 0.75;
  vec3 col = uCore * (hot + ray * 0.7) + uGlow * (hot * 0.6 + ray * 0.6 + ring) + uEdge * ring * 0.5;
  gl_FragColor = vec4(col, 1.0);
}
`;

function boltGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = i / SEGMENTS;
    pos.push(t, -1, 0, t, 1, 0);
    if (i < SEGMENTS) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

function additive(uniforms: Record<string, THREE.IUniform>, vertexShader: string, fragmentShader: string, depthTest = true): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest,
    uniforms: { ...uniforms, uCore: { value: WHITE }, uGlow: { value: GOLD }, uEdge: { value: VIOLET } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    toneMapped: false,
  });
}

/** En kjede som løper: hvem som står for tur, og hvor lynet sist var. */
interface Chain {
  live: boolean;
  n: number;
  next: number;
  wait: number;
  ids: number[];
  refs: unknown[];
  x: number;
  y: number;
  z: number;
}

export class ChainSpark {
  readonly group = new THREE.Group();
  /**
   * Lynet når mål `id` (med `ref`, som den som startet kjeden sendte inn), og
   * kom fra (`fromX`, `fromZ`). Gjør skaden, skriv midten av monsteret og
   * størrelsen (radius) i `at`, og svar false hvis monsteret ikke står der mer.
   */
  onStrike?: (id: number, ref: unknown, fromX: number, fromZ: number, at: THREE.Vector4) => boolean;
  /** Lynet traff her (lyd). `link` er hvilket ledd i kjeden det var (0 er det første). */
  onHit?: (x: number, y: number, z: number, link: number) => void;

  private readonly time = { value: 0 };
  private readonly aA: THREE.InstancedBufferAttribute;
  private readonly aB: THREE.InstancedBufferAttribute;
  private readonly aFx: THREE.InstancedBufferAttribute;
  private readonly aLife: THREE.InstancedBufferAttribute;
  private readonly fPos: THREE.InstancedBufferAttribute;
  private readonly fFx: THREE.InstancedBufferAttribute;
  private readonly bolts: THREE.Mesh;
  private readonly flares: THREE.Mesh;
  private readonly glints = new Glints(260, glowTexture());
  private readonly chains: Chain[] = [];
  private readonly at = new THREE.Vector4();
  private bolt = 0;
  private flare = 0;
  /** Etter dette tidspunktet er alle lyn og glimt sloknet. */
  private quietAt = 0;

  constructor() {
    this.group.name = 'chain-spark';
    const attr = (g: THREE.InstancedBufferGeometry, name: string, slots: number, n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(slots * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    const bg = new THREE.InstancedBufferGeometry();
    const strip = boltGeometry();
    bg.setAttribute('position', strip.getAttribute('position'));
    bg.setIndex(strip.getIndex());
    this.aA = attr(bg, 'aA', BOLT_SLOTS, 3);
    this.aB = attr(bg, 'aB', BOLT_SLOTS, 3);
    this.aFx = attr(bg, 'aFx', BOLT_SLOTS, 4);
    this.aLife = attr(bg, 'aLife', BOLT_SLOTS, 2);
    // Tomme plasser er «født» for lenge siden, så de tegnes ikke
    for (let i = 0; i < BOLT_SLOTS; i++) (this.aFx.array as Float32Array)[i * 4] = -100;
    bg.instanceCount = BOLT_SLOTS;
    this.bolts = new THREE.Mesh(bg, additive({ uTime: this.time }, BOLT_VERT, BOLT_FRAG));

    const fg = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    fg.setAttribute('position', quad.getAttribute('position'));
    fg.setIndex(quad.getIndex());
    this.fPos = attr(fg, 'aPos', FLARE_SLOTS, 4);
    this.fFx = attr(fg, 'aFx', FLARE_SLOTS, 2);
    for (let i = 0; i < FLARE_SLOTS; i++) (this.fFx.array as Float32Array)[i * 2] = -100;
    fg.instanceCount = FLARE_SLOTS;
    // Glimtet tegnes oppå alt, ellers kutter bakken og monsteret ringen i to
    this.flares = new THREE.Mesh(fg, additive({ uTime: this.time }, FLARE_VERT, FLARE_FRAG, false));

    for (const [m, order] of [[this.bolts, 6], [this.flares, 7]] as const) {
      m.frustumCulled = false;
      m.renderOrder = order;
      m.visible = false;
      this.group.add(m);
    }
    this.group.add(this.glints.mesh);
    for (let i = 0; i < CHAINS; i++) this.chains.push({ live: false, n: 0, next: 0, wait: 0, ids: [], refs: [], x: 0, y: 0, z: 0 });
  }

  /**
   * Starter et lyn fra (`x`, `y`, `z`) (tuppen av staven) gjennom de `n` første
   * målene i `ids` (med `refs` ved siden av). Listene kopieres, så de kan
   * brukes om igjen med en gang.
   */
  fire(x: number, y: number, z: number, n: number, ids: readonly number[], refs: readonly unknown[]): void {
    if (n <= 0) return;
    // Ledig kjede, ellers den som har kommet lengst
    let c = this.chains[0]!;
    for (const k of this.chains) {
      if (!k.live) {
        c = k;
        break;
      }
      if (k.n - k.next < c.n - c.next) c = k;
    }
    c.live = true;
    c.n = n;
    c.next = 0;
    c.wait = 0;
    c.ids.length = 0;
    c.refs.length = 0;
    for (let i = 0; i < n; i++) {
      c.ids.push(ids[i]!);
      c.refs.push(refs[i] ?? null);
    }
    c.x = x;
    c.y = y;
    c.z = z;
    this.addFlare(x, y, z, 1.15);
  }

  /** Lar lynene løpe videre og slokne. `dt = 0` (pause) fryser dem. */
  update(dt: number): void {
    this.glints.update(dt);
    if (dt <= 0) return;
    this.time.value += dt;
    for (const c of this.chains) {
      if (!c.live) continue;
      c.wait -= dt;
      while (c.wait <= 0 && c.next < c.n) {
        const k = c.next++;
        const ok = this.onStrike?.(c.ids[k]!, c.refs[k], c.x, c.z, this.at) ?? false;
        // Monsteret er borte (noe annet tok det): lynet går rett videre til neste
        if (!ok) continue;
        this.link(c.x, c.y, c.z, this.at.x, this.at.y, this.at.z, this.at.w, k);
        c.x = this.at.x;
        c.y = this.at.y;
        c.z = this.at.z;
        c.wait += CHAIN_SPARK.hop;
      }
      if (c.next >= c.n) {
        c.live = false;
        c.refs.length = 0;
      }
    }
    const on = this.time.value < this.quietAt;
    this.bolts.visible = on;
    this.flares.visible = on;
  }

  /** Ett ledd: lynet fra forrige punkt til monsteret, etterslaget, greinene, glimtet og gnistene. */
  private link(ax: number, ay: number, az: number, bx: number, by: number, bz: number, size: number, k: number): void {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const amp = Math.min(0.95, 0.18 + len * 0.1);
    this.addBolt(ax, ay, az, bx, by, bz, 0, 0.62, amp, BOLT_LIFE, 1);
    // Etterslaget: et tynnere lyn samme vei, et øyeblikk senere
    this.addBolt(ax, ay, az, bx, by, bz, 0.07, 0.34, amp * 0.8, BOLT_LIFE * 0.75, 0.75);
    // Greiner som slår ut fra treffet og dør i lufta
    const dx = (bx - ax) / (len || 1);
    const dz = (bz - az) / (len || 1);
    for (let f = 0; f < 2; f++) {
      const a = Math.random() * Math.PI * 2;
      const r = size + 0.7 + Math.random() * 1.1;
      const fx = bx + (dx * 0.6 + Math.cos(a)) * r;
      const fy = by + (Math.random() - 0.35) * 1.3;
      const fz = bz + (dz * 0.6 + Math.sin(a)) * r;
      this.addBolt(bx, by, bz, fx, fy, fz, 0.02 + f * 0.05, 0.26, 0.3, 0.2 + Math.random() * 0.08, 0.7);
    }
    this.addFlare(bx, by, bz, 1.7 + size * 1.6);
    const n = 7 + (k === 0 ? 3 : 0);
    for (let s = 0; s < n; s++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 6;
      this.glints.spawn({
        x: bx,
        y: by,
        z: bz,
        vx: (dx * 0.7 + Math.cos(a) * 0.9) * speed,
        vy: (Math.random() - 0.25) * speed,
        vz: (dz * 0.7 + Math.sin(a) * 0.9) * speed,
        drag: 0.84,
        gravity: 5,
        life: 0.14 + Math.random() * 0.22,
        size: 0.09 + Math.random() * 0.09,
        color: SPARKS[Math.floor(Math.random() * SPARKS.length)]!,
        streak: 3 + Math.random() * 3,
      });
    }
    this.onHit?.(bx, by, bz, k);
  }

  private addBolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, delay: number, width: number, amp: number, life: number, bright: number): void {
    const i = this.bolt;
    this.bolt = (i + 1) % BOLT_SLOTS;
    const a = this.aA.array as Float32Array;
    a[i * 3] = ax;
    a[i * 3 + 1] = ay;
    a[i * 3 + 2] = az;
    const b = this.aB.array as Float32Array;
    b[i * 3] = bx;
    b[i * 3 + 1] = by;
    b[i * 3 + 2] = bz;
    const fx = this.aFx.array as Float32Array;
    fx[i * 4] = this.time.value + delay;
    fx[i * 4 + 1] = Math.random() * 90;
    fx[i * 4 + 2] = width;
    fx[i * 4 + 3] = amp;
    const lf = this.aLife.array as Float32Array;
    lf[i * 2] = life;
    lf[i * 2 + 1] = bright;
    this.aA.needsUpdate = true;
    this.aB.needsUpdate = true;
    this.aFx.needsUpdate = true;
    this.aLife.needsUpdate = true;
    this.quietAt = Math.max(this.quietAt, this.time.value + delay + life + 0.05);
  }

  private addFlare(x: number, y: number, z: number, size: number): void {
    const i = this.flare;
    this.flare = (i + 1) % FLARE_SLOTS;
    const p = this.fPos.array as Float32Array;
    p[i * 4] = x;
    p[i * 4 + 1] = y;
    p[i * 4 + 2] = z;
    p[i * 4 + 3] = size;
    const fx = this.fFx.array as Float32Array;
    fx[i * 2] = this.time.value;
    fx[i * 2 + 1] = Math.random() * 50;
    this.fPos.needsUpdate = true;
    this.fFx.needsUpdate = true;
    this.quietAt = Math.max(this.quietAt, this.time.value + FLARE_LIFE + 0.05);
  }

  /** Slokker alt (ny runde, tilbake til menyen). */
  clear(): void {
    for (const c of this.chains) {
      c.live = false;
      c.refs.length = 0;
    }
    const fx = this.aFx.array as Float32Array;
    for (let i = 0; i < BOLT_SLOTS; i++) fx[i * 4] = -100;
    const ff = this.fFx.array as Float32Array;
    for (let i = 0; i < FLARE_SLOTS; i++) ff[i * 2] = -100;
    this.aFx.needsUpdate = true;
    this.fFx.needsUpdate = true;
    this.quietAt = 0;
    this.bolts.visible = false;
    this.flares.visible = false;
    this.glints.clear();
  }
}
