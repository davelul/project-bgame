/**
 * Arcane Orbs: kuler av levende energi som går i bane rundt magikeren og
 * slår til alt de streifer. Hver kule er en kjerne som strømmer, en tynn
 * lysring og et skinn rundt, og en hale av lys som ligger igjen i banen.
 * Reglene (antall, skade, bane) står i arcaneOrbsMath.ts.
 *
 * Alt er laget én gang: kulene tegnes samlet (ett tegnekall for kjernene, ett
 * for skinnet og ett for halene), og ingen lys legges til eller fjernes.
 */
import * as THREE from 'three';
import { glowTexture } from '../player/apprentice/textures';
import { angleStep, ARCANE_ORBS, orbAngle, orbSpin } from './arcaneOrbsMath';
import { Glints } from './paintFx';

/** Flest kuler som kan tegnes (taket i reglene kan ikke settes høyere enn dette). */
export const ORB_SLOTS = 8;

const ICE = new THREE.Color('#f0feff');
const CYAN = new THREE.Color('#7ad8ff');
const LAVENDER = new THREE.Color('#b8a6ff');
const DEEP = new THREE.Color('#6f5cf0');
const SPARKS = [ICE, ICE, CYAN, CYAN, LAVENDER];
/** Hvor lang halen er langs banen (m). */
const TAIL = 2.3;
const TAIL_SEGMENTS = 18;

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
}`;

/** Kjernen: energi i tydelige fargetrinn som strømmer over kula, hvit i midten og lavendel ytterst. */
function coreMaterial(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uIce: { value: ICE.clone() }, uCyan: { value: CYAN.clone() }, uLav: { value: LAVENDER.clone() } },
    vertexShader: /* glsl */ `
      attribute vec4 aOrb; // hvor kula er, og hvor stor
      attribute vec4 aFx; // vinkel, baneradius, takt, treff-blink
      uniform float uTime;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      varying vec2 vFx;
      varying float vNear;
      void main() {
        vP = position;
        vFx = aFx.zw;
        // Kula puster, og blusser opp et øyeblikk når den treffer
        float s = aOrb.w * (1.0 + 0.07 * sin(uTime * 7.0 + aFx.z) + 0.4 * aFx.w);
        vec4 mv = viewMatrix * vec4(aOrb.xyz + position * s, 1.0);
        vN = normalize(mat3(viewMatrix) * normal);
        vV = normalize(-mv.xyz);
        // En kule som passerer rett foran kameraet blir gjennomsiktig, så den ikke dekker bildet
        vNear = smoothstep(1.1, 3.2, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uIce;
      uniform vec3 uCyan;
      uniform vec3 uLav;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      varying vec2 vFx;
      varying float vNear;
      ${NOISE}
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        // Energien virvler rundt kula
        float n = noise3(vP * 2.4 + vec3(vFx.x, uTime * 1.9, -uTime * 1.3)) * 0.65 + noise3(vP * 5.2 - vec3(uTime * 2.6, vFx.x, 0.0)) * 0.35;
        // Hvitglødende i midten, og fargene rives opp der de møtes
        float q = 1.0 - (1.0 - f) * (1.0 - f);
        float g = q + (n - 0.5) * 0.5 - vFx.y * 0.4;
        vec3 col = g < 0.3 ? uIce : g < 0.62 ? uCyan : uLav;
        gl_FragColor = vec4(col, mix(0.22, 1.0, vNear));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    toneMapped: false,
  });
}

/** Skinnet rundt kula: mykt lys og en tynn ring som blafrer. Vender alltid mot kameraet. */
function haloMaterial(time: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uCyan: { value: CYAN.clone() }, uLav: { value: LAVENDER.clone() } },
    vertexShader: /* glsl */ `
      attribute vec4 aOrb;
      attribute vec4 aFx;
      uniform float uTime;
      varying vec2 vUv;
      varying vec2 vFx;
      varying float vNear;
      void main() {
        vUv = position.xy * 2.0;
        vFx = aFx.zw;
        vec4 mv = viewMatrix * vec4(aOrb.xyz, 1.0);
        vNear = smoothstep(1.1, 3.2, -mv.z);
        mv.xy += position.xy * aOrb.w * (4.4 + 2.0 * aFx.w);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uCyan;
      uniform vec3 uLav;
      varying vec2 vUv;
      varying vec2 vFx;
      varying float vNear;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float glow = pow(1.0 - r, 3.0) * 0.4;
        // En tynn ring som brytes opp og vandrer rundt kula
        float a = atan(vUv.y, vUv.x);
        float ringR = 0.66 + 0.03 * sin(uTime * 5.0 + vFx.x);
        float arc = smoothstep(0.15, 0.6, sin(a * 2.0 + uTime * 3.4 + vFx.x) * 0.5 + 0.5);
        float ring = smoothstep(0.03, 0.0, abs(r - ringR)) * arc * 0.75;
        float k = (glow + ring) * (1.0 + vFx.y * 1.6) * mix(0.15, 1.0, vNear);
        gl_FragColor = vec4(mix(uLav, uCyan, clamp(glow * 2.2 + ring, 0.0, 1.0)) * k, k);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    toneMapped: false,
  });
}

/** Halen: striper av lys som ligger igjen i banen bak kula og tynnes ut. */
function tailMaterial(time: { value: number }, centre: { value: THREE.Vector3 }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uCentre: centre, uLength: { value: TAIL }, uIce: { value: ICE.clone() }, uCyan: { value: CYAN.clone() }, uLav: { value: DEEP.clone() } },
    vertexShader: /* glsl */ `
      attribute vec4 aOrb;
      attribute vec4 aFx;
      uniform vec3 uCentre;
      uniform float uLength;
      uniform float uTime;
      varying vec2 vUv;
      varying vec2 vFx;
      varying float vNear;
      void main() {
        float u = position.x; // 0 ved kula, 1 i enden av halen
        float side = position.y; // -1 til 1 på tvers
        vUv = vec2(u, side);
        vFx = aFx.zw;
        float radius = max(aFx.y, 0.05);
        // Halen følger banen bakover fra kula
        float ang = aFx.x - u * uLength / radius;
        vec3 out2 = vec3(cos(ang), 0.0, sin(ang));
        float w = aOrb.w * 0.62 * pow(1.0 - u, 1.25) * (1.0 + 0.5 * aFx.w);
        // To blad i kryss, så halen synes både fra siden og ovenfra
        vec3 across = position.z < 0.5 ? vec3(0.0, 1.0, 0.0) : out2;
        float wave = sin(u * 9.0 - uTime * 7.0 + aFx.z) * 0.05 * u;
        vec3 p = vec3(uCentre.x, aOrb.y, uCentre.z) + out2 * (radius + wave) + across * side * w;
        p.y += wave * 0.6;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vNear = smoothstep(1.1, 3.2, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uIce;
      uniform vec3 uCyan;
      uniform vec3 uLav;
      varying vec2 vUv;
      varying vec2 vFx;
      varying float vNear;
      ${NOISE}
      void main() {
        float u = vUv.x;
        float s = abs(vUv.y);
        // Lysstriper som strømmer bakover
        float n = noise3(vec3(u * 7.0 + uTime * 5.5, vUv.y * 2.6 + vFx.x, uTime * 0.7));
        float streak = smoothstep(0.32, 0.7, n);
        float a = pow(1.0 - u, 1.7) * (1.0 - s * s) * (0.3 + 0.7 * streak);
        vec3 col = mix(uIce, uCyan, smoothstep(0.0, 0.28, u + s * 0.3));
        col = mix(col, uLav, smoothstep(0.3, 0.95, u));
        a *= 0.85 * mix(0.15, 1.0, vNear);
        gl_FragColor = vec4(col * a, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    toneMapped: false,
  });
}

function tailGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (let blade = 0; blade < 2; blade++) {
    const base = pos.length / 3;
    for (let i = 0; i <= TAIL_SEGMENTS; i++) {
      const u = i / TAIL_SEGMENTS;
      pos.push(u, -1, blade, u, 1, blade);
    }
    for (let i = 0; i < TAIL_SEGMENTS; i++) {
      const a = base + i * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

export class ArcaneOrbs {
  readonly group = new THREE.Group();
  /** Hvor mange kuler som går i bane (0 = formelen er ikke lært). */
  count = 0;
  /** Radius på banen (m), og hvor stor hver kule er (m). */
  orbit: number = ARCANE_ORBS.orbit;
  size: number = ARCANE_ORBS.size;
  /**
   * En kule er ved (`x`, `y`, `z`) og beveger seg i retningen (`dirX`, `dirZ`):
   * skad det den streifer, og svar med hvor mange som ble truffet.
   */
  onTouch?: (x: number, y: number, z: number, dirX: number, dirZ: number) => number;
  /** En kule traff noe her (lyd). */
  onHit?: (x: number, y: number, z: number) => void;

  private readonly time = { value: 0 };
  private readonly centre = { value: new THREE.Vector3() };
  private readonly aOrb: THREE.InstancedBufferAttribute;
  private readonly aFx: THREE.InstancedBufferAttribute;
  private readonly meshes: THREE.Mesh[] = [];
  private readonly geos: THREE.InstancedBufferGeometry[] = [];
  private readonly glints = new Glints(220, glowTexture());
  private turn = Math.random() * Math.PI * 2;
  /** Hver kule: plass i banen akkurat nå (vinkel i forhold til banen), hvor mye den har vokst frem, og treff-blinket. */
  private readonly offset = new Float32Array(ORB_SLOTS);
  private readonly grow = new Float32Array(ORB_SLOTS);
  private readonly flash = new Float32Array(ORB_SLOTS);
  private shown = 0;

  constructor() {
    this.group.name = 'arcane-orbs';
    this.aOrb = new THREE.InstancedBufferAttribute(new Float32Array(ORB_SLOTS * 4), 4);
    this.aFx = new THREE.InstancedBufferAttribute(new Float32Array(ORB_SLOTS * 4), 4);
    this.aOrb.setUsage(THREE.DynamicDrawUsage);
    this.aFx.setUsage(THREE.DynamicDrawUsage);
    const fx = this.aFx.array as Float32Array;
    for (let i = 0; i < ORB_SLOTS; i++) fx[i * 4 + 2] = Math.random() * 40;

    const add = (src: THREE.BufferGeometry, mat: THREE.ShaderMaterial, order: number) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', src.getAttribute('position'));
      const n = src.getAttribute('normal');
      if (n) g.setAttribute('normal', n);
      g.setIndex(src.getIndex());
      g.setAttribute('aOrb', this.aOrb);
      g.setAttribute('aFx', this.aFx);
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.visible = false;
      this.geos.push(g);
      this.meshes.push(mesh);
      this.group.add(mesh);
    };
    add(tailGeometry(), tailMaterial(this.time, this.centre), 5);
    add(new THREE.PlaneGeometry(1, 1), haloMaterial(this.time), 6);
    add(new THREE.SphereGeometry(1, 20, 14), coreMaterial(this.time), 7);
    this.group.add(this.glints.mesh);
  }

  /**
   * Flytter kulene rundt (`x`, `y`, `z`) (magikerens føtter), og lar dem slå til
   * det de streifer. `dt = 0` (pause) fryser dem. `active = false` skjuler dem
   * (magikeren er slått ut).
   */
  update(dt: number, x: number, y: number, z: number, active = true): void {
    const want = active ? Math.min(ORB_SLOTS, Math.max(0, Math.floor(this.count))) : 0;
    this.glints.update(dt);
    if (want <= 0 && this.shown <= 0) {
      if (this.meshes[0]!.visible) for (const m of this.meshes) m.visible = false;
      return;
    }
    this.time.value += dt;
    this.turn += orbSpin() * dt;
    const cy = y + ARCANE_ORBS.height;
    this.centre.value.set(x, cy, z);
    const orb = this.aOrb.array as Float32Array;
    const fx = this.aFx.array as Float32Array;
    const slots = Math.max(want, this.shown);
    let last = 0;
    for (let i = 0; i < slots; i++) {
      const on = i < want;
      // Nye kuler vokser frem, og alle fordeler seg jevnt på nytt
      this.grow[i] = Math.min(1, Math.max(0, this.grow[i]! + (on ? dt * 2.6 : -dt * 4)));
      if (on) {
        const target = orbAngle(i, want, 0);
        this.offset[i] = this.grow[i]! <= dt * 2.6 ? target : this.offset[i]! + angleStep(this.offset[i]!, target) * Math.min(1, dt * 3.5);
      }
      this.flash[i] = Math.max(0, this.flash[i]! - dt * 5);
      const g = this.grow[i]!;
      if (g > 0) last = i + 1;
      const ang = this.turn + this.offset[i]!;
      const ease = g * g * (3 - 2 * g);
      // Banen puster inn og ut, annenhver kule i mottakt, så kulene dekker et bredere belte
      const weave = 1 + ARCANE_ORBS.weave * Math.sin(this.time.value * 1.4 + i * Math.PI);
      const radius = this.orbit * (0.35 + 0.65 * ease) * weave;
      const ox = x + Math.cos(ang) * radius;
      const oz = z + Math.sin(ang) * radius;
      const oy = cy + Math.sin(this.time.value * 2.1 + fx[i * 4 + 2]!) * 0.1;
      orb[i * 4] = ox;
      orb[i * 4 + 1] = oy;
      orb[i * 4 + 2] = oz;
      orb[i * 4 + 3] = this.size * 0.5 * ease;
      fx[i * 4] = ang;
      fx[i * 4 + 1] = radius;
      fx[i * 4 + 3] = this.flash[i]!;
      if (!on || g < 0.6 || dt <= 0) continue;
      // Kula beveger seg langs banen (tangenten)
      const dirX = -Math.sin(ang);
      const dirZ = Math.cos(ang);
      const hits = this.onTouch?.(ox, oy, oz, dirX, dirZ) ?? 0;
      if (hits > 0) {
        this.flash[i] = 1;
        this.spark(ox, oy, oz, dirX, dirZ, Math.min(3, hits));
        this.onHit?.(ox, oy, oz);
      }
    }
    this.shown = last;
    this.aOrb.needsUpdate = true;
    this.aFx.needsUpdate = true;
    for (const g of this.geos) g.instanceCount = last;
    for (const m of this.meshes) m.visible = last > 0;
  }

  /** Lysstriper som spruter i fartsretningen når en kule treffer. */
  private spark(x: number, y: number, z: number, dirX: number, dirZ: number, hits: number): void {
    const n = 4 + hits * 2;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const up = (Math.random() - 0.3) * 1.2;
      const speed = 2.5 + Math.random() * 4.5;
      const sx = dirX * 0.9 + Math.cos(a) * 0.8;
      const sz = dirZ * 0.9 + Math.sin(a) * 0.8;
      this.glints.spawn({
        x,
        y,
        z,
        vx: sx * speed,
        vy: up * speed,
        vz: sz * speed,
        drag: 0.86,
        gravity: 2,
        life: 0.16 + Math.random() * 0.2,
        size: 0.1 + Math.random() * 0.1,
        color: SPARKS[Math.floor(Math.random() * SPARKS.length)]!,
        streak: 2.6 + Math.random() * 2.4,
      });
    }
  }

  /** Fjerner kulene (ny runde, tilbake til menyen). */
  clear(): void {
    this.count = 0;
    this.shown = 0;
    this.grow.fill(0);
    this.flash.fill(0);
    this.glints.clear();
    for (const g of this.geos) g.instanceCount = 0;
    for (const m of this.meshes) m.visible = false;
  }
}
