/**
 * Den brennende bakken etter en Fireball: en seng av glør som lever og
 * strømmer, med flammetunger som slikker opp av den og glør som stiger.
 * Flammene blusser opp fra midten og utover, brenner jevnt, og dør ut til
 * svidd bakke. Reglene (skade, varighet) står i fireGroundMath.ts.
 *
 * Alt er laget én gang og gjenbrukes: en glo-seng per flekk som formes etter
 * bakken der den tennes, og flammene tegnes samlet (ett kall per flammelag),
 * så mange flekker koster nesten ingenting.
 */
import * as THREE from 'three';
import type { Particles } from '../fx/Particles';
import { burnAt, FIRE_GROUND, patchAlive, patchChar, patchGlow, pickSlot, type FirePatch } from './fireGroundMath';
import { FIRE_COLORS } from './paintFx';

export interface FireGroundWorld {
  groundAt(x: number, z: number): number;
  /** Vann her? Da brenner det ikke. */
  wetAt?(x: number, z: number): boolean;
}

const C = FIRE_COLORS;
const EMBERS = [C.core, C.yellow, C.yellow, C.orange, C.orange, C.red];
/** Glo-senga: ringer og kakestykker i nettet som legges over bakken. */
const RINGS = 10;
const SEGMENTS = 48;
/** Flest flammetunger per flekk. */
const TUFTS = 34;
/** Bakkeareal (m²) per flammetunge. */
const AREA_PER_TUFT = 3.4;
/** Flammelagene: farge, kant, størrelse og høyde (rødt ytterst, hvitgult innerst). */
const LAYERS: [color: THREE.Color, edge: THREE.Color, size: number, tall: number][] = [
  [C.red, C.crimson, 1, 1],
  [C.orange, C.red, 0.8, 0.86],
  [C.yellow, C.orange, 0.58, 0.7],
  [C.core, C.yellow, 0.36, 0.45],
];

const NOISE = /* glsl */ `
float hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  return noise3(p) * 0.55 + noise3(p * 2.1 + 3.7) * 0.3 + noise3(p * 4.3 + 9.1) * 0.15;
}`;

/** Glo-senga: glør i tydelige fargetrinn som strømmer, med en revet kant som brenner sterkest. */
function bedMaterial(time: { value: number }, seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: time,
      uSeed: { value: seed },
      /** Hvor kraftig det brenner (0–1), og hvor langt ut flammene har nådd (0–1). */
      uGlow: { value: 0 },
      uSpread: { value: 0 },
      /** Hvor svidd bakken er (0–1): det svarte ligger igjen en stund etter flammene. */
      uChar: { value: 0 },
      uRamp: { value: [C.yellow, C.orange, C.red, C.crimson, C.dark].map((c) => c.clone()) },
    },
    vertexShader: /* glsl */ `
      attribute float aRing;
      varying float vRing;
      varying vec3 vW;
      void main() {
        vRing = aRing;
        vW = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      uniform float uGlow;
      uniform float uSpread;
      uniform float uChar;
      uniform vec3 uRamp[5];
      varying float vRing;
      varying vec3 vW;
      ${NOISE}
      void main() {
        // Store, rolige flak som driver, og små glør som blafrer
        float n = fbm(vec3(vW.xz * 0.5, uTime * 0.45 + uSeed));
        float fine = noise3(vec3(vW.xz * 2.4 + uSeed, uTime * 1.7));
        // Kanten er revet opp, og flytter litt på seg
        float torn = noise3(vec3(vW.xz * 1.7 + uSeed * 3.1, uTime * 0.8));
        float reach = uSpread * (0.8 + 0.3 * (n - 0.35) + 0.14 * (torn - 0.5));
        if (vRing > reach) discard;
        float inside = 1.0 - vRing / max(0.001, reach);
        // En tynn flammefront ytterst brenner alltid sterkt; innenfor er bakken svidd, med årer av glør
        float front = smoothstep(0.1, 0.0, inside);
        float heat = (n * 0.95 + fine * 0.4 - 0.34 + front * 0.6) * uGlow;
        vec3 col = heat > 0.74 ? uRamp[0] : heat > 0.58 ? uRamp[1] : heat > 0.44 ? uRamp[2] : heat > 0.31 ? uRamp[3] : uRamp[4];
        // Svidd bakke mellom glørne slipper gjennom litt av bakken under
        float a = heat > 0.31 ? 0.96 : 0.62;
        // Når flammene er borte ligger det svidde igjen, og blekner mens gresset vokser opp
        a *= max(smoothstep(0.0, 0.2, uGlow), uChar * 0.8) * smoothstep(0.0, 0.06, inside);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    toneMapped: false,
  });
}

/** Flammetungene, tegnet samlet: hver tunge har sin egen takt (`aSeed`) og størrelse akkurat nå (`aGrow`). */
function tuftMaterial(time: { value: number }, color: THREE.Color, edge: THREE.Color, size: number, tall: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uSize: { value: size }, uTall: { value: tall }, uColor: { value: color.clone() }, uEdge: { value: edge.clone() } },
    vertexShader: /* glsl */ `
      attribute float aGrow;
      attribute float aSeed;
      uniform float uTime;
      uniform float uSize;
      uniform float uTall;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      varying float vSeed;
      void main() {
        vec3 p = position;
        vP = position;
        vSeed = aSeed;
        float up = max(0.0, p.y);
        float a = atan(p.z, p.x);
        // Tunger: noen retninger rundt toppen strekker seg høyere, og de vandrer
        float tongue = (0.55 + 0.45 * sin(a * 3.0 + uTime * 6.0 + aSeed)) * (0.6 + 0.4 * sin(a * 5.0 - uTime * 9.5 + aSeed * 1.7));
        p.y += up * up * (0.9 + 1.5 * tongue) * uTall;
        p.xz *= 1.0 - 0.5 * up * up;
        // Flakker fra side til side, mest øverst
        p.x += 0.2 * up * sin(uTime * 8.3 + p.y * 3.5 + aSeed);
        p.z += 0.2 * up * cos(uTime * 7.1 + p.y * 3.1 + aSeed * 2.1);
        p *= uSize * aGrow;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uEdge;
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      varying float vSeed;
      ${NOISE}
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        // Ilden lever: flak av farge strømmer oppover, og kanten er revet opp
        float n = fbm(vP * 2.6 + vec3(vSeed, -uTime * 3.8, vSeed * 0.7));
        float g = f + (n - 0.5) * 0.9;
        if (g > 0.92) discard;
        gl_FragColor = vec4(mix(uColor, uEdge, step(0.6, g)), 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

interface Slot {
  bed: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  /** Flammetungene i bruk, og for hver: avstand fra midten (0–1) og takt. */
  tufts: number;
  far: Float32Array;
  phase: Float32Array;
  emberDebt: number;
}

export class FireGround {
  readonly group = new THREE.Group();
  /** Alle plassene (de som brenner har `age < life`). */
  readonly patches: FirePatch[] = [];
  /** Hvor mange flekker som brenner nå. */
  active = 0;

  private readonly time = { value: 0 };
  private readonly slots: Slot[] = [];
  private readonly layers: THREE.InstancedMesh[] = [];
  private readonly grow: THREE.InstancedBufferAttribute;
  private readonly matrices: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(
    private readonly embers: Particles,
    private readonly world: FireGroundWorld,
    max: number = FIRE_GROUND.max,
  ) {
    this.group.name = 'fire-ground';
    const n = Math.max(1, Math.floor(max));
    // Glo-sengene: samme nett for alle, men hver får sine egne hjørner (formes etter bakken)
    const ring = new Float32Array((RINGS + 1) * SEGMENTS);
    const index: number[] = [];
    for (let r = 0; r <= RINGS; r++) for (let a = 0; a < SEGMENTS; a++) ring[r * SEGMENTS + a] = r / RINGS;
    for (let r = 0; r < RINGS; r++) {
      for (let a = 0; a < SEGMENTS; a++) {
        const b = (a + 1) % SEGMENTS;
        const i0 = r * SEGMENTS + a;
        const i1 = r * SEGMENTS + b;
        const i2 = (r + 1) * SEGMENTS + a;
        const i3 = (r + 1) * SEGMENTS + b;
        index.push(i0, i2, i1, i1, i2, i3);
      }
    }
    for (let i = 0; i < n; i++) {
      this.patches.push({ x: 0, y: 0, z: 0, radius: 0, dps: 0, life: 0, age: Infinity });
      const geo = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SEGMENTS * 3), 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', pos);
      geo.setAttribute('aRing', new THREE.BufferAttribute(ring, 1));
      geo.setIndex(index);
      const mat = bedMaterial(this.time, i * 7.3 + 1.1);
      const bed = new THREE.Mesh(geo, mat);
      bed.frustumCulled = false;
      bed.visible = false;
      bed.renderOrder = 2;
      this.group.add(bed);
      this.slots.push({ bed, mat, tufts: 0, far: new Float32Array(TUFTS), phase: new Float32Array(TUFTS), emberDebt: 0 });
    }
    // Flammetungene: alle flekker deler de samme fire lagene
    const total = n * TUFTS;
    const sphere = new THREE.SphereGeometry(1, 14, 10);
    this.grow = new THREE.InstancedBufferAttribute(new Float32Array(total), 1);
    this.grow.setUsage(THREE.DynamicDrawUsage);
    const seeds = new Float32Array(total);
    for (let i = 0; i < total; i++) seeds[i] = Math.random() * 40;
    const seed = new THREE.InstancedBufferAttribute(seeds, 1);
    this.matrices = new THREE.InstancedBufferAttribute(new Float32Array(total * 16), 16);
    this.matrices.setUsage(THREE.DynamicDrawUsage);
    LAYERS.forEach(([color, edge, size, tall], li) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', sphere.getAttribute('position'));
      geo.setAttribute('normal', sphere.getAttribute('normal'));
      geo.setIndex(sphere.getIndex());
      geo.setAttribute('aGrow', this.grow);
      geo.setAttribute('aSeed', seed);
      const mesh = new THREE.InstancedMesh(geo, tuftMaterial(this.time, color, edge, size, tall), total);
      // Alle lagene står på samme sted: de deler plasseringene
      mesh.instanceMatrix = this.matrices;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 6 + li;
      this.layers.push(mesh);
      this.group.add(mesh);
    });
  }

  /**
   * Tenner bakken rundt (`x`, `z`). Returnerer false hvis det ikke kan brenne
   * her (vann).
   */
  ignite(x: number, z: number, radius: number, dps: number, life: number): boolean {
    if (radius <= 0 || life <= 0 || this.world.wetAt?.(x, z)) return false;
    const i = pickSlot(this.patches);
    const p = this.patches[i]!;
    const slot = this.slots[i]!;
    p.x = x;
    p.z = z;
    p.y = this.world.groundAt(x, z);
    p.radius = radius;
    p.dps = dps;
    p.life = life;
    p.age = 0;

    // Glo-senga legges over bakken: hvert hjørne får høyden der det står
    const pos = slot.bed.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let r = 0; r <= RINGS; r++) {
      const d = (r / RINGS) * radius;
      for (let a = 0; a < SEGMENTS; a++) {
        const ang = (a / SEGMENTS) * Math.PI * 2;
        const vx = x + Math.cos(ang) * d;
        const vz = z + Math.sin(ang) * d;
        const o = (r * SEGMENTS + a) * 3;
        arr[o] = vx;
        arr[o + 1] = this.world.groundAt(vx, vz) + 0.07;
        arr[o + 2] = vz;
      }
    }
    pos.needsUpdate = true;
    slot.mat.uniforms.uGlow!.value = 0;
    slot.mat.uniforms.uSpread!.value = 0;
    slot.mat.uniforms.uChar!.value = 0;
    slot.bed.visible = true;

    // Flammetungene: jevnt spredt utover (solsikke-mønster) med litt slark, ingen i vann
    const want = Math.min(TUFTS, Math.max(8, Math.round((Math.PI * radius * radius) / AREA_PER_TUFT)));
    const big = Math.sqrt(Math.min(1.5, Math.max(0.7, radius / FIRE_GROUND.radius)));
    const turn = Math.random() * Math.PI * 2;
    const mats = this.matrices.array as Float32Array;
    let n = 0;
    for (let k = 0; k < want; k++) {
      const far = Math.sqrt((k + 0.5) / want) * 0.9;
      const ang = k * 2.39996 + turn + (Math.random() - 0.5) * 0.5;
      const d = far * radius + (Math.random() - 0.5) * 0.5;
      const tx = x + Math.cos(ang) * d;
      const tz = z + Math.sin(ang) * d;
      if (this.world.wetAt?.(tx, tz)) continue;
      const size = (0.3 + Math.random() * 0.26) * (1.12 - 0.38 * far) * big;
      this.v.set(tx, this.world.groundAt(tx, tz) + size * 0.3, tz);
      this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.random() * Math.PI * 2);
      // Litt ulik bredde og høyde, så ingen to tunger er like
      this.s.set(size * (0.85 + Math.random() * 0.4), size * (0.85 + Math.random() * 0.5), size * (0.85 + Math.random() * 0.4));
      this.m.compose(this.v, this.q, this.s);
      this.m.toArray(mats, (i * TUFTS + n) * 16);
      slot.far[n] = far;
      slot.phase[n] = Math.random() * 20;
      n++;
    }
    slot.tufts = n;
    const g = this.grow.array as Float32Array;
    for (let k = 0; k < TUFTS; k++) g[i * TUFTS + k] = 0;
    this.matrices.needsUpdate = true;
    this.grow.needsUpdate = true;
    this.count();
    return true;
  }

  /** Skade per sekund ved (`x`, `z`), 0 der det ikke brenner. */
  burnAt(x: number, z: number): number {
    return this.active > 0 ? burnAt(this.patches, x, z) : 0;
  }

  /**
   * Flekken som høres best fra (`x`, `z`): hvor kraftig (0–1) og hvor. Gir
   * styrke 0 når ingenting brenner.
   */
  loudest(x: number, z: number, out: { k: number; x: number; y: number; z: number }): void {
    out.k = 0;
    let best = 0;
    for (const p of this.patches) {
      if (!patchAlive(p)) continue;
      const glow = patchGlow(p);
      const score = glow / (4 + Math.hypot(p.x - x, p.z - z));
      if (score <= best) continue;
      best = score;
      out.k = glow;
      out.x = p.x;
      out.y = p.y + 0.5;
      out.z = p.z;
    }
  }

  /** Brannen eldes i takt med spillet (samme klokke som skaden), så flammer og skade alltid stemmer. */
  fixedUpdate(dt: number): void {
    // Slukkede flekker teller videre til gresset har vokst opp igjen
    for (const p of this.patches) if (p.age < p.life + FIRE_GROUND.regrow) p.age += dt;
    if (this.active > 0) this.count();
  }

  /**
   * Hvor bakken er svidd, til gresset: (x, z, radius, hvor svidd 0–1) for hver
   * flekk. Returnerer hvor mange plasser i `out` som er i bruk.
   */
  scorch(out: THREE.Vector4[]): number {
    let n = 0;
    for (let i = 0; i < out.length; i++) {
      const p = this.patches[i];
      const k = p ? patchChar(p) : 0;
      out[i]!.set(p?.x ?? 0, p?.z ?? 0, p?.radius ?? 0, k);
      if (k > 0) n = i + 1;
    }
    return n;
  }

  /** Tegner flammene slik flekkene står nå. */
  update(dt: number): void {
    if (!this.layers[0]!.visible) return;
    this.time.value += dt;
    const g = this.grow.array as Float32Array;
    for (let i = 0; i < this.patches.length; i++) {
      const p = this.patches[i]!;
      const slot = this.slots[i]!;
      if (!slot.bed.visible) continue;
      const glow = patchGlow(p);
      const char = patchChar(p);
      slot.mat.uniforms.uGlow!.value = glow;
      slot.mat.uniforms.uChar!.value = char;
      // Flammene brer seg fra midten og ut på et øyeblikk
      const spread = 1 - Math.pow(1 - Math.min(1, p.age / 0.35), 3);
      slot.mat.uniforms.uSpread!.value = spread;
      if (!patchAlive(p)) {
        // Flammene er borte; det svidde ligger igjen til gresset har vokst opp
        if (char <= 0) slot.bed.visible = false;
        if (slot.tufts > 0) {
          for (let k = 0; k < slot.tufts; k++) g[i * TUFTS + k] = 0;
          slot.tufts = 0;
        }
        continue;
      }
      // Hver tunge tennes når fronten når den, puster i sin egen takt, og dør ut med flekken
      for (let k = 0; k < slot.tufts; k++) {
        const lit = Math.min(1, Math.max(0, (p.age - slot.far[k]! * 0.3) / 0.22));
        const breathe = 0.86 + 0.14 * Math.sin(this.time.value * 3.1 + slot.phase[k]!);
        g[i * TUFTS + k] = lit * glow * breathe;
      }
      // Glør som stiger
      slot.emberDebt += dt * glow * Math.min(70, p.radius * p.radius * 1.3);
      while (slot.emberDebt >= 1) {
        slot.emberDebt -= 1;
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * p.radius * 0.92;
        const ex = p.x + Math.cos(a) * d;
        const ez = p.z + Math.sin(a) * d;
        this.embers.spawn({
          x: ex,
          y: this.world.groundAt(ex, ez) + 0.15 + Math.random() * 0.5,
          z: ez,
          vx: (Math.random() - 0.5) * 1.2,
          vy: 1.4 + Math.random() * 2.6,
          vz: (Math.random() - 0.5) * 1.2,
          color: EMBERS[Math.floor(Math.random() * EMBERS.length)]!,
          life: 0.6 + Math.random() * 0.9,
          size: 0.06 + Math.random() * 0.07,
          gravity: -1.6,
          drag: 0.9,
        });
      }
    }
    this.grow.needsUpdate = true;
    this.show();
  }

  /** Slukker alt (ny runde, tilbake til menyen). */
  clear(): void {
    for (let i = 0; i < this.patches.length; i++) {
      this.patches[i]!.age = Infinity;
      this.slots[i]!.bed.visible = false;
      this.slots[i]!.tufts = 0;
    }
    (this.grow.array as Float32Array).fill(0);
    this.grow.needsUpdate = true;
    this.count();
    this.show();
  }

  private count(): void {
    let n = 0;
    for (const p of this.patches) if (patchAlive(p)) n++;
    this.active = n;
    if (n > 0) this.show();
  }

  /** Flammelagene tegnes så lenge en flekk er synlig (den siste slukkes av `update`). */
  private show(): void {
    let any = false;
    for (const s of this.slots) if (s.bed.visible) any = true;
    for (const l of this.layers) l.visible = any;
  }
}
