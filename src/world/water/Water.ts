/**
 * Dammen i fysikken: ting som havner i vannet får oppdrift og motstand, så
 * tre flyter og guppet, mens stein synker sakte til bunns. Når noe treffer
 * vannet, spruter det, ringer brer seg utover, og det plasker.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { WaterSounds } from '../../audio/WaterSounds';
import type { Particles } from '../../fx/Particles';
import {
  buoyancyAccel,
  crossesSurface,
  dragFactor,
  RELATIVE_DENSITY,
  splashSize,
  submergedFraction,
  WATER,
  waterDepth,
  type FloatMaterial,
  type Pool,
} from './waterMath';

/** Hva vi trenger å vite om en ting i vannet. */
export interface FloatInfo {
  material: FloatMaterial;
  /** Halve høyden (m), omtrent. */
  half: number;
}

const SPRAY = ['#e8f6ff', '#cfeaff', '#ffffff'].map((c) => new THREE.Color(c));
const STEAM = new THREE.Color('#e6e9ec');
const RIPPLES = 14;

interface Ripple {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  size: number;
}

export class Water {
  readonly group = new THREE.Group();
  private readonly ripples: Ripple[] = [];
  private readonly inWater = new Map<number, number>();
  private readonly rippleMat: THREE.MeshBasicMaterial;
  private nextRipple = 0;
  private time = 0;

  constructor(
    readonly pool: Pool,
    private readonly world: RAPIER.World,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly describe: (body: RAPIER.RigidBody) => FloatInfo | null,
    private readonly spray: Particles,
    private readonly sounds: WaterSounds,
  ) {
    const geo = new THREE.RingGeometry(0.82, 1, 28);
    geo.rotateX(-Math.PI / 2);
    this.rippleMat = new THREE.MeshBasicMaterial({ color: '#f2fbff', transparent: true, opacity: 0.6, depthWrite: false });
    for (let i = 0; i < RIPPLES; i++) {
      // Hver ring har sitt eget materiale, så de kan blekne hver for seg
      const mesh = new THREE.Mesh(geo, this.rippleMat.clone());
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.ripples.push({ mesh, age: 0, life: 1, size: 1 });
    }
    this.group.name = 'water-fx';
  }

  /** Hvor dypt vannet er i (x, z) (0 = tørt). */
  depthAt(x: number, z: number): number {
    return waterDepth(this.pool, x, z, this.groundAt(x, z));
  }

  /** Er punktet under vannflaten i dammen? */
  isWet(x: number, y: number, z: number): boolean {
    return y < this.pool.level + 0.05 && this.depthAt(x, z) > 0.05;
  }

  /** Krysser linjen a→b vannflaten? Gir punktet, eller null. */
  crossing(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 | null {
    const p = crossesSurface(this.pool, a, b, this.groundAt);
    return p ? new THREE.Vector3(p.x, p.y, p.z) : null;
  }

  fixedUpdate(dt: number): void {
    this.time += dt;
    const P = this.pool;
    const reach2 = (P.radius + 2) * (P.radius + 2);
    // Samle først, dytt etterpå
    const bodies: RAPIER.RigidBody[] = [];
    this.world.bodies.forEach((b) => {
      if (!b.isDynamic()) return;
      const t = b.translation();
      const dx = t.x - P.x;
      const dz = t.z - P.z;
      if (dx * dx + dz * dz > reach2 || t.y > P.level + 4) return;
      bodies.push(b);
    });
    const seen = new Set<number>();
    for (const b of bodies) {
      const t = b.translation();
      if (this.depthAt(t.x, t.z) <= 0.02) continue;
      const info = this.describe(b);
      if (!info) continue;
      const sub = submergedFraction(t.y, info.half, P.level);
      const was = this.inWater.get(b.handle) ?? 0;
      if (sub <= 0.01) {
        if (was > 0) this.inWater.delete(b.handle);
        continue;
      }
      seen.add(b.handle);
      this.inWater.set(b.handle, sub);
      const v = b.linvel();
      // Treffer vannet: sprut
      if (was <= 0.01) {
        const size = splashSize(-v.y, b.mass());
        if (size > 0) this.splash(t.x, t.z, size);
      }
      // Ligger den i ro og flyter, lar vi den sove
      if (b.isSleeping()) continue;
      const mass = b.mass();
      const up = buoyancyAccel(sub, RELATIVE_DENSITY[info.material], b.gravityScale());
      // Små bølger: flytende ting gynger litt
      const wave = Math.sin(this.time * 1.7 + t.x * 0.9 + t.z * 0.7) * 0.6 * sub;
      // Motstand først, så oppdriften (et dytt endrer farten med en gang)
      const k = dragFactor(sub, dt);
      const kv = dragFactor(sub, dt, WATER.verticalDrag);
      b.setLinvel({ x: v.x * k, y: v.y * kv, z: v.z * k }, true);
      b.applyImpulse({ x: 0, y: mass * (up + wave) * dt, z: 0 }, true);
      const w = b.angvel();
      const ks = dragFactor(sub, dt, WATER.spinDrag);
      b.setAngvel({ x: w.x * ks, y: w.y * ks, z: w.z * ks }, true);
    }
    for (const h of this.inWater.keys()) if (!seen.has(h)) this.inWater.delete(h);
  }

  /** Sprut, ringer og plask der noe treffer vannet. `size` 0–1. */
  splash(x: number, z: number, size: number, sound = true): void {
    const y = this.pool.level + 0.04;
    const n = Math.round(8 + size * 46);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = (0.6 + Math.random() * 1.6) * (0.5 + size);
      const up = (2 + Math.random() * 4.5) * (0.6 + size * 0.9);
      this.spray.spawn({
        x: x + Math.cos(a) * 0.15,
        y,
        z: z + Math.sin(a) * 0.15,
        vx: Math.cos(a) * out,
        vy: up,
        vz: Math.sin(a) * out,
        color: SPRAY[i % SPRAY.length],
        life: 0.5 + Math.random() * 0.5,
        size: 0.07 + Math.random() * 0.08 + size * 0.06,
        gravity: 13,
      });
    }
    this.ripple(x, z, 0.6 + size * 2.4);
    if (size > 0.45) setTimeout(() => this.ripple(x, z, 0.5 + size * 1.6), 180);
    if (sound) this.sounds.splash(x, y, z, size);
  }

  /** Ild som treffer vannet: damp og fresing. */
  steam(x: number, y: number, z: number, size = 1): void {
    for (let i = 0; i < 18 * size + 6; i++) {
      this.spray.spawn({
        x: x + (Math.random() - 0.5) * 0.6 * size,
        y: y + 0.1,
        z: z + (Math.random() - 0.5) * 0.6 * size,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 1 + Math.random() * 1.8,
        vz: (Math.random() - 0.5) * 0.8,
        color: STEAM,
        life: 0.9 + Math.random() * 0.9,
        size: 0.35 + Math.random() * 0.35 * size,
        gravity: -0.6,
        drag: 1.2,
      });
    }
    this.sounds.fizzle(x, y, z, size);
  }

  /** En ring som brer seg utover vannflaten. */
  ripple(x: number, z: number, size: number): void {
    const r = this.ripples[this.nextRipple];
    this.nextRipple = (this.nextRipple + 1) % this.ripples.length;
    r.age = 0;
    r.life = 0.9 + size * 0.35;
    r.size = size;
    r.mesh.position.set(x, this.pool.level + 0.05, z);
    r.mesh.visible = true;
  }

  update(dt: number): void {
    for (const r of this.ripples) {
      if (!r.mesh.visible) continue;
      r.age += dt;
      const k = r.age / r.life;
      if (k >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const s = 0.25 + r.size * (1 - (1 - k) * (1 - k));
      r.mesh.scale.set(s, 1, s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.65 * (1 - k);
    }
  }
}
