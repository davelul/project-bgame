/**
 * Exp-kulene: små lysende krystaller som spretter ut av monstrene når de
 * dør, svever over bakken, og flyr mot deg når du kommer nær nok.
 *
 * Alle kulene tegnes med to kall: ett for krystallene (instansiert) og ett
 * for gløden rundt (punkter). Ingen fysikkmotor, bare tall i arrays, så
 * det tåler mange hundre kuler. Blir det for mange, slås den som ligger
 * lengst unna deg sammen med den nye (og blir verdt mer).
 */
import * as THREE from 'three';
import type { Particles } from '../fx/Particles';
import { EXP, HEART, homingStep, ORB_TIERS, tierOf } from './expMath';

export interface OrbWorld {
  /** Føttene til magikeren. */
  player: { x: number; y: number; z: number };
  /** Kan magikeren plukke opp (ikke besvimt)? */
  canCollect: boolean;
  groundAt: (x: number, z: number) => number;
}

const enum State {
  /** Spretter ut fra monsteret. */
  Pop = 0,
  /** Svever over bakken. */
  Rest = 1,
  /** Flyr mot deg. */
  Home = 2,
}

/** Fargetrinnet til livskulene (etter alle exp-trinnene). */
export const HEART_TIER = ORB_TIERS.length;
const TIER_COLORS = [...ORB_TIERS.map((t) => new THREE.Color(t.color)), new THREE.Color(HEART.color)];
const TIER_SIZES = [...ORB_TIERS.map((t) => t.size), HEART.size];

export class ExpOrbs {
  readonly group = new THREE.Group();
  /** Kalles når du tar en kule: verdien (negativ = livskule med så mye liv) og fargetrinnet. */
  onCollect?: (value: number, tier: number, x: number, y: number, z: number) => void;
  /** Kulene innenfor denne avstanden flyr mot deg (kan økes senere). */
  pickupRadius: number = EXP.pickupRadius;

  private readonly cap = EXP.capacity;
  private n = 0;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vel: Float32Array;
  private readonly gy: Float32Array;
  private readonly value: Float32Array;
  private readonly tier: Uint8Array;
  private readonly state: Uint8Array;
  private readonly speed: Float32Array;
  private readonly phase: Float32Array;
  private readonly age: Float32Array;
  private time = 0;

  private readonly gems: THREE.InstancedMesh;
  private readonly glow: THREE.Points;
  private readonly glowPos: Float32Array;
  private readonly glowCol: Float32Array;
  private readonly glowSize: Float32Array;

  constructor(private readonly sparks: Particles) {
    const c = this.cap;
    this.px = new Float32Array(c);
    this.py = new Float32Array(c);
    this.pz = new Float32Array(c);
    this.vel = new Float32Array(c * 3);
    this.gy = new Float32Array(c);
    this.value = new Float32Array(c);
    this.tier = new Uint8Array(c);
    this.state = new Uint8Array(c);
    this.speed = new Float32Array(c);
    this.phase = new Float32Array(c);
    this.age = new Float32Array(c);

    // Krystallen: en litt høy, slipt dobbeltpyramide
    const geo = new THREE.OctahedronGeometry(1, 0);
    geo.scale(0.8, 1.25, 0.8);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1, flatShading: true });
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * 0.75;',
      );
    };
    mat.customProgramCacheKey = () => 'exp-orb';
    this.gems = new THREE.InstancedMesh(geo, mat, c);
    this.gems.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.gems.setColorAt(0, TIER_COLORS[0]!);
    this.gems.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.gems.count = 0;
    this.gems.frustumCulled = false;
    this.gems.castShadow = false;
    this.gems.receiveShadow = false;
    this.gems.name = 'exp-gems';

    // Gløden rundt: myke, additive prikker
    this.glowPos = new Float32Array(c * 3);
    this.glowCol = new Float32Array(c * 3);
    this.glowSize = new Float32Array(c);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.glowPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.glowCol, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.glowSize, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    const glowMat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute float size;
        attribute vec3 color;
        varying vec3 vColor;
        uniform float uScale;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float a = (1.0 - d) * (1.0 - d);
          gl_FragColor = vec4(vColor * a * 0.55, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.glow = new THREE.Points(g, glowMat);
    this.glow.frustumCulled = false;
    this.glow.name = 'exp-glow';
    this.group.add(this.gems, this.glow);
    this.group.name = 'exp-orbs';
  }

  get count(): number {
    return this.n;
  }

  /** Summen av exp som ligger på bakken. */
  get lying(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += Math.max(0, this.value[i]!);
    return s;
  }

  setViewportHeight(px: number, fovDeg: number): void {
    (this.glow.material as THREE.ShaderMaterial).uniforms.uScale!.value = px / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  /**
   * Slipper exp der et monster døde. Store verdier deles i noen få kuler,
   * så det spruter litt. `player` brukes når det er fullt: da slås den
   * kula som ligger lengst unna deg sammen med den nye.
   */
  drop(x: number, y: number, z: number, value: number, player: { x: number; z: number }, rng: () => number = Math.random): void {
    if (!(value > 0)) return;
    this.add(x, y, z, value, player, rng);
  }

  /** Slipper en livskule (gir `HEART.heal` liv). Er det fullt, blir det ingen. */
  dropHeart(x: number, y: number, z: number, rng: () => number = Math.random): void {
    if (this.n >= this.cap) return;
    this.add(x, y, z, -HEART.heal, { x, z }, rng);
  }

  private add(x: number, y: number, z: number, value: number, player: { x: number; z: number }, rng: () => number): void {
    const heart = value < 0;
    const parts = heart ? 1 : value >= 90 ? 5 : value >= 24 ? 3 : 1;
    const each = value / parts;
    for (let p = 0; p < parts; p++) {
      let v = each;
      let i: number;
      if (this.n < this.cap) i = this.n++;
      else {
        // Fullt: ta den lengst unna, og legg verdien dens i den nye
        i = 0;
        let far = -1;
        for (let k = 0; k < this.n; k++) {
          if (this.state[k] === State.Home || this.value[k]! < 0) continue;
          const d = (this.px[k]! - player.x) ** 2 + (this.pz[k]! - player.z) ** 2;
          if (d > far) {
            far = d;
            i = k;
          }
        }
        if (far < 0) return;
        v += this.value[i]!;
      }
      const a = rng() * Math.PI * 2;
      const s = parts > 1 ? 1.6 + rng() * 2.2 : 0.6 + rng() * 1.6;
      this.px[i] = x;
      this.py[i] = y;
      this.pz[i] = z;
      this.vel[i * 3] = Math.cos(a) * s;
      this.vel[i * 3 + 1] = 4.2 + rng() * 2.4;
      this.vel[i * 3 + 2] = Math.sin(a) * s;
      this.value[i] = v;
      this.tier[i] = heart ? HEART_TIER : tierOf(v);
      this.state[i] = State.Pop;
      this.speed[i] = 0;
      this.phase[i] = rng() * Math.PI * 2;
      this.age[i] = 0;
      this.gy[i] = y;
    }
  }

  /** Alle kulene flyr mot deg (f.eks. fra en magnet senere). */
  attractAll(): void {
    for (let i = 0; i < this.n; i++) this.startHoming(i);
  }

  clear(): void {
    this.n = 0;
    this.gems.count = 0;
    this.glow.geometry.setDrawRange(0, 0);
  }

  private startHoming(i: number): void {
    if (this.state[i] === State.Home) return;
    this.state[i] = State.Home;
    // Et lite rykk bort fra deg først, så den «suges» inn
    this.speed[i] = -EXP.recoil;
  }

  private remove(i: number): void {
    const last = --this.n;
    if (i === last) return;
    this.px[i] = this.px[last]!;
    this.py[i] = this.py[last]!;
    this.pz[i] = this.pz[last]!;
    this.vel[i * 3] = this.vel[last * 3]!;
    this.vel[i * 3 + 1] = this.vel[last * 3 + 1]!;
    this.vel[i * 3 + 2] = this.vel[last * 3 + 2]!;
    this.gy[i] = this.gy[last]!;
    this.value[i] = this.value[last]!;
    this.tier[i] = this.tier[last]!;
    this.state[i] = this.state[last]!;
    this.speed[i] = this.speed[last]!;
    this.phase[i] = this.phase[last]!;
    this.age[i] = this.age[last]!;
  }

  update(dt: number, w: OrbWorld): void {
    if (this.n === 0) return;
    this.time += dt;
    const tx = w.player.x;
    const ty = w.player.y + EXP.aimHeight;
    const tz = w.player.z;
    const r2 = this.pickupRadius * this.pickupRadius;
    const c2 = EXP.collectRadius * EXP.collectRadius;
    const vel = this.vel;
    for (let i = 0; i < this.n; i++) {
      this.age[i] = this.age[i]! + dt;
      const st = this.state[i]!;
      const k = i * 3;
      if (st === State.Pop) {
        vel[k + 1] = vel[k + 1]! - EXP.gravity * dt;
        this.px[i] = this.px[i]! + vel[k]! * dt;
        this.py[i] = this.py[i]! + vel[k + 1]! * dt;
        this.pz[i] = this.pz[i]! + vel[k + 2]! * dt;
        const g = w.groundAt(this.px[i]!, this.pz[i]!) + EXP.hover;
        if (this.py[i]! <= g && vel[k + 1]! < 0) {
          this.py[i] = g;
          this.gy[i] = g;
          this.state[i] = State.Rest;
        }
      }
      const dx = tx - this.px[i]!;
      const dy = ty - this.py[i]!;
      const dz = tz - this.pz[i]!;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (!w.canCollect) continue;
      if (this.state[i] !== State.Home) {
        // Kula må ha landet (eller vært ute en stund) før den kan suges inn
        if (d2 < r2 && (this.state[i] === State.Rest || this.age[i]! > 0.35)) this.startHoming(i);
        else continue;
      }
      if (d2 < c2) {
        this.collect(i);
        i--;
        continue;
      }
      // Rykket bakover gjør vi med negativ fart, rett bort fra deg
      if (this.speed[i]! < 0) {
        const d = Math.sqrt(d2) || 1;
        const s = this.speed[i]!;
        vel[k] = (dx / d) * s;
        vel[k + 1] = (dy / d) * s * 0.3 + 1.2;
        vel[k + 2] = (dz / d) * s;
        this.speed[i] = s + EXP.pull * dt * 0.9;
      } else this.speed[i] = homingStep(vel, k, dx, dy, dz, this.speed[i]!, dt);
      this.px[i] = this.px[i]! + vel[k]! * dt;
      this.py[i] = this.py[i]! + vel[k + 1]! * dt;
      this.pz[i] = this.pz[i]! + vel[k + 2]! * dt;
      // Treffer den deg i løpet av steget (rask kule, kort avstand), så tar du den
      const ex = tx - this.px[i]!;
      const ey = ty - this.py[i]!;
      const ez = tz - this.pz[i]!;
      if (ex * dx + ey * dy + ez * dz < 0 && this.speed[i]! > 0) {
        this.collect(i);
        i--;
      }
    }
  }

  private collect(i: number): void {
    const x = this.px[i]!;
    const y = this.py[i]!;
    const z = this.pz[i]!;
    const v = this.value[i]!;
    const t = this.tier[i]!;
    this.remove(i);
    // Et lite glitter der den forsvant
    const col = TIER_COLORS[t]!;
    for (let p = 0; p < 3 + t; p++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 2;
      this.sparks.spawn({
        x,
        y,
        z,
        vx: Math.cos(a) * s,
        vy: 1 + Math.random() * 2,
        vz: Math.sin(a) * s,
        color: col,
        life: 0.25 + Math.random() * 0.2,
        size: 0.1 + t * 0.02,
        drag: 3,
      });
    }
    this.onCollect?.(v, t, x, y, z);
  }

  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  /** Skriver kulene til GPU-en. Kalles hver frame (også i pausen, så de ikke forsvinner). */
  draw(): void {
    const n = this.n;
    this.gems.count = n;
    this.glow.geometry.setDrawRange(0, n);
    if (n === 0) return;
    const t = this.time;
    const arr = this.gems.instanceMatrix.array as Float32Array;
    const colArr = this.gems.instanceColor!.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const tier = this.tier[i]!;
      const ph = this.phase[i]!;
      const bob = this.state[i] === State.Rest ? Math.sin(t * 2.6 + ph) * 0.07 : 0;
      // Vokser ut når den kommer, og krymper litt mens den suges inn
      const grow = Math.min(1, this.age[i]! * 6);
      const shrink = this.state[i] === State.Home ? 0.8 : 1;
      const size = TIER_SIZES[tier]! * grow * shrink;
      this.p.set(this.px[i]!, this.py[i]! + bob, this.pz[i]!);
      this.q.setFromAxisAngle(this.up, t * 1.8 + ph);
      this.s.set(size, size, size);
      this.m.compose(this.p, this.q, this.s);
      this.m.toArray(arr, i * 16);
      const c = TIER_COLORS[tier]!;
      colArr[i * 3] = c.r;
      colArr[i * 3 + 1] = c.g;
      colArr[i * 3 + 2] = c.b;
      // Gløden puster litt
      const k = i * 3;
      this.glowPos[k] = this.p.x;
      this.glowPos[k + 1] = this.p.y;
      this.glowPos[k + 2] = this.p.z;
      this.glowCol[k] = c.r;
      this.glowCol[k + 1] = c.g;
      this.glowCol[k + 2] = c.b;
      this.glowSize[i] = size * (4.2 + Math.sin(t * 4 + ph) * 0.5);
    }
    this.gems.instanceMatrix.clearUpdateRanges();
    this.gems.instanceMatrix.addUpdateRange(0, n * 16);
    this.gems.instanceMatrix.needsUpdate = true;
    this.gems.instanceColor!.clearUpdateRanges();
    this.gems.instanceColor!.addUpdateRange(0, n * 3);
    this.gems.instanceColor!.needsUpdate = true;
    const g = this.glow.geometry;
    for (const name of ['position', 'color'] as const) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 3);
      a.needsUpdate = true;
    }
    const sz = g.getAttribute('size') as THREE.BufferAttribute;
    sz.clearUpdateRanges();
    sz.addUpdateRange(0, n);
    sz.needsUpdate = true;
  }

  /** Én kule av hver farge et øyeblikk, så materialene bygges før spillet starter. */
  warmup(): void {
    for (let i = 0; i < ORB_TIERS.length; i++) this.drop(i * 2, -60, 0, ORB_TIERS[i]!.min + 1, { x: 0, z: 0 });
    for (let i = 0; i < this.n; i++) this.age[i] = 1;
    this.draw();
  }
}
