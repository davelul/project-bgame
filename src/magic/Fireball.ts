import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { FireSounds } from '../audio/FireSounds';
import type { Particles } from '../fx/Particles';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { FIRE, FIRE_EXPLOSION, type Explosion } from './blast';
import { pushBodies } from './push';
import type { Deflector } from './shieldMath';

/**
 * Ildkula: en flammende kule med røykhale som flyr dit siktet peker og
 * eksploderer i en ildsky. Dytter ting langt, knuser det meste i nærheten
 * og etterlater et svidd merke i bakken.
 */
interface Projectile {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  dir: THREE.Vector3;
  traveled: number;
  mesh: THREE.Group;
}

interface Blast {
  ball: THREE.Mesh;
  ring: THREE.Mesh;
  age: number;
}

interface Scorch {
  mesh: THREE.Mesh;
  age: number;
}

const FLAME = ['#fff3b0', '#ffd25a', '#ff9a2e', '#ff6a1a', '#e8401c'].map((c) => new THREE.Color(c));
const EMBER = ['#ffcf5a', '#ff8a2a'].map((c) => new THREE.Color(c));
const SMOKE = ['#3d3a3a', '#545050', '#6b6663'].map((c) => new THREE.Color(c));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

const SCORCH = { life: 28, max: 12 } as const;

export class Fireball {
  /** Smellet (kan gjøres større og sterkere med oppgraderinger). */
  explosion: Explosion = { ...FIRE_EXPLOSION };
  readonly group = new THREE.Group();
  /** Kalles når kula smeller (skade på ting og på magikeren). */
  onImpact?: (point: THREE.Vector3) => void;
  private projectiles: Projectile[] = [];
  private blasts: Blast[] = [];
  private scorches: Scorch[] = [];
  private readonly flashLight = new THREE.PointLight('#ff9a3c', 0, 22, 1.5);
  private readonly orbLight = new THREE.PointLight('#ff8a2a', 0, 9, 1.6);
  /** Skjold som prosjektilene preller av. */
  deflector?: Deflector;
  /** Monstre uten egen fysikk (svermen) som prosjektilene kan treffe. */
  targets?: { hitDistance(pos: THREE.Vector3, dir: THREE.Vector3, max: number): number | null };
  /** Vann ildkula kan slukkes i: gir punktet der linjen a→b går gjennom vannflaten. */
  water?: { crossing(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 | null };
  /** Ildkula ble slukket i vannet. */
  onFizzle?: (point: THREE.Vector3) => void;
  /** Vinden (m/s²) som bøyer av ildkulene. Settes fra været. */
  readonly wind = new THREE.Vector3();
  private readonly next = new THREE.Vector3();
  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  private readonly coreGeo = new THREE.IcosahedronGeometry(0.16, 1);
  private readonly shellGeo = new THREE.IcosahedronGeometry(0.32, 1);
  private readonly ballGeo = new THREE.IcosahedronGeometry(1, 2);
  private readonly ringGeo = new THREE.RingGeometry(0.85, 1, 48);
  private readonly scorchGeo: THREE.BufferGeometry;
  private readonly coreMat = new THREE.MeshBasicMaterial({ color: '#fff1b8' });
  private readonly shellMat = new THREE.MeshBasicMaterial({ color: '#ff7a1f', transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
  private time = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly flames: Particles,
    private readonly smoke: Particles,
    private readonly sounds: FireSounds,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.group.name = 'fireball';
    this.group.add(this.flashLight, this.orbLight);
    // Svidd merke: ujevn, mørk flekk som er mørkest i midten
    const g = new THREE.CircleGeometry(1, 14, 0, Math.PI * 2);
    const pos = g.getAttribute('position');
    const colors: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      if (r > 0.01) {
        const k = 0.75 + Math.random() * 0.4;
        pos.setXY(i, pos.getX(i) * k, pos.getY(i) * k);
      }
      const d = r > 0.01 ? 0.25 : 0.06; // grå ytterst, nesten svart i midten
      colors.push(d, d * 0.9, d * 0.8);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    this.scorchGeo = g;
  }

  /** Skyter fra `from` mot `to`. */
  fire(from: THREE.Vector3, to: THREE.Vector3): void {
    const dir = to.clone().sub(from);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(this.coreGeo, this.coreMat), new THREE.Mesh(this.shellGeo, this.shellMat));
    mesh.position.copy(from);
    this.group.add(mesh);
    this.projectiles.push({ pos: from.clone(), prev: from.clone(), dir, traveled: 0, mesh });
    this.sounds.cast();
    for (let i = 0; i < 14; i++) this.flame(from, 1.6, 0.35);
  }

  fixedUpdate(dt: number): void {
    const world = this.physics.world;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.prev.copy(p.pos);
      const step = FIRE.speed * dt;
      this.ray.origin = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      this.ray.dir = { x: p.dir.x, y: p.dir.y, z: p.dir.z };
      const hit = world.castRayAndGetNormal(this.ray, step, true, undefined, undefined, this.exclude);
      // Preller av kraftskjoldet?
      const shieldT = this.deflector?.hitDistance(p.pos, p.dir, step) ?? null;
      if (shieldT !== null && (!hit || shieldT < hit.timeOfImpact)) {
        this.deflector!.deflect(p.pos, p.dir, shieldT, 1);
        p.traveled += shieldT;
        continue;
      }
      // Går den i vannet før den treffer noe? Da slukkes den.
      const wet = this.water?.crossing(p.pos, this.next.copy(p.pos).addScaledVector(p.dir, step));
      if (wet && (!hit || wet.distanceTo(p.pos) <= hit.timeOfImpact + 0.05)) {
        for (let k = 0; k < 8; k++) this.puff(wet, 0.8, 1.2);
        this.onFizzle?.(wet);
        this.remove(i);
        continue;
      }
      // Treffer et monster i svermen før noe annet?
      const swarmT = this.targets?.hitDistance(p.pos, p.dir, hit ? hit.timeOfImpact : step) ?? null;
      if (swarmT !== null) {
        const point = p.pos.clone().addScaledVector(p.dir, swarmT);
        this.explode(point, p.dir.clone().negate(), true);
        this.remove(i);
        continue;
      }
      if (hit) {
        const point = p.pos.clone().addScaledVector(p.dir, hit.timeOfImpact);
        const n = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z);
        this.explode(point, n, hit.collider.parent()?.isFixed() ?? true);
        this.remove(i);
        continue;
      }
      p.pos.addScaledVector(p.dir, step);
      p.traveled += step;
      // Vinden tar tak i ildkula, så den bøyer av
      if (this.wind.lengthSq() > 0) p.dir.multiplyScalar(FIRE.speed).addScaledVector(this.wind, dt).normalize();
      if (p.traveled > FIRE.range) {
        // Brenner ut i lufta
        for (let k = 0; k < 20; k++) this.flame(p.pos, 2, 0.5);
        for (let k = 0; k < 8; k++) this.puff(p.pos, 0.8, 1.6);
        this.remove(i);
      }
    }
  }

  private remove(i: number): void {
    this.group.remove(this.projectiles[i].mesh);
    this.projectiles.splice(i, 1);
  }

  private explode(point: THREE.Vector3, normal: THREE.Vector3, onGround: boolean): void {
    pushBodies(this.physics, point, this.explosion);
    this.sounds.explode(point.x, point.y, point.z);
    this.onImpact?.(point);

    this.flashLight.position.copy(point).addScaledVector(normal, 0.8);
    this.flashLight.intensity = 140;

    const ball = new THREE.Mesh(this.ballGeo, new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.85, depthWrite: false }));
    ball.position.copy(point).addScaledVector(normal, 0.4);
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: '#ff8a3c', transparent: true, opacity: 0.7, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.position.copy(point).addScaledVector(normal, 0.06);
    ring.lookAt(point.clone().add(normal));
    this.group.add(ball, ring);
    this.blasts.push({ ball, ring, age: 0 });

    // Ildsky som velter opp, glør som spruter, og tykk røyk
    const up = normal.clone();
    if (up.y < 0.3) up.y = 0.3;
    up.normalize();
    for (let i = 0; i < 110; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      if (v.dot(up) < 0) v.reflect(up);
      const s = 2 + Math.random() * 6;
      this.flames.spawn({
        x: point.x + v.x * 0.3, y: point.y + v.y * 0.3, z: point.z + v.z * 0.3,
        vx: v.x * s, vy: v.y * s + 1.5, vz: v.z * s,
        color: pick(FLAME), life: 0.35 + Math.random() * 0.55, size: 0.35 + Math.random() * 0.6, gravity: -3, drag: 3,
      });
    }
    for (let i = 0; i < 45; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(4 + Math.random() * 7);
      this.flames.spawn({
        x: point.x, y: point.y + 0.2, z: point.z, vx: v.x, vy: v.y, vz: v.z,
        color: pick(EMBER), life: 0.8 + Math.random() * 1.2, size: 0.06 + Math.random() * 0.06, gravity: 9, drag: 0.6,
      });
    }
    for (let i = 0; i < 34; i++) this.puff(point, 1.6, 2.6);

    if (onGround && normal.y > 0.5) this.addScorch(point, normal);
    else {
      // Traff noe løst (en kasse): svi bakken rett under i stedet
      this.ray.origin = { x: point.x, y: point.y + 0.2, z: point.z };
      this.ray.dir = { x: 0, y: -1, z: 0 };
      const down = this.physics.world.castRayAndGetNormal(this.ray, 2.5, true, this.R.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, this.exclude);
      if (down && down.normal.y > 0.5) {
        const p = new THREE.Vector3(point.x, point.y + 0.2 - down.timeOfImpact, point.z);
        this.addScorch(p, new THREE.Vector3(down.normal.x, down.normal.y, down.normal.z));
      }
    }
  }

  private addScorch(point: THREE.Vector3, normal: THREE.Vector3): void {
    if (this.scorches.length >= SCORCH.max) {
      const old = this.scorches.shift()!;
      this.group.remove(old.mesh);
      (old.mesh.material as THREE.Material).dispose();
    }
    const mesh = new THREE.Mesh(
      this.scorchGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    mesh.position.copy(point).addScaledVector(normal, 0.03);
    mesh.lookAt(point.clone().add(normal));
    mesh.rotateZ(Math.random() * Math.PI * 2);
    mesh.scale.setScalar(1.6 + Math.random() * 0.5);
    mesh.renderOrder = 1;
    this.group.add(mesh);
    this.scorches.push({ mesh, age: 0 });
  }

  private flame(at: THREE.Vector3, speed: number, life: number): void {
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * Math.random());
    this.flames.spawn({
      x: at.x, y: at.y, z: at.z, vx: v.x, vy: v.y + 0.8, vz: v.z,
      color: pick(FLAME), life: life * (0.5 + Math.random()), size: 0.18 + Math.random() * 0.2, gravity: -2, drag: 2,
    });
  }

  private puff(at: THREE.Vector3, speed: number, life: number): void {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random());
    this.smoke.spawn({
      x: at.x + (Math.random() - 0.5) * 0.8, y: at.y + 0.3 + Math.random() * 0.6, z: at.z + (Math.random() - 0.5) * 0.8,
      vx: Math.cos(a) * s, vy: 1 + Math.random() * 1.8, vz: Math.sin(a) * s,
      color: pick(SMOKE), life: life * (0.6 + Math.random() * 0.6), size: 0.8 + Math.random() * 1.1, gravity: -0.6, drag: 1.4,
    });
  }

  update(dt: number, alpha: number): void {
    this.time += dt;
    let newest: THREE.Vector3 | null = null;
    for (const p of this.projectiles) {
      p.mesh.position.lerpVectors(p.prev, p.pos, alpha);
      p.mesh.rotation.y += dt * 6;
      p.mesh.rotation.x += dt * 4;
      const s = 1 + Math.sin(this.time * 31) * 0.08;
      p.mesh.scale.setScalar(s);
      newest = p.mesh.position;
      // Flammehale og litt røyk
      for (let k = 0; k < 5; k++) {
        this.flames.spawn({
          x: p.mesh.position.x + (Math.random() - 0.5) * 0.2,
          y: p.mesh.position.y + (Math.random() - 0.5) * 0.2,
          z: p.mesh.position.z + (Math.random() - 0.5) * 0.2,
          vx: -p.dir.x * 2 + (Math.random() - 0.5), vy: -p.dir.y * 2 + Math.random() * 1.2, vz: -p.dir.z * 2 + (Math.random() - 0.5),
          color: pick(FLAME), life: 0.25 + Math.random() * 0.25, size: 0.25 + Math.random() * 0.2, gravity: -2, drag: 2.5,
        });
      }
      if (Math.random() < dt * 25) this.puff(p.mesh.position, 0.2, 1);
    }
    if (newest) {
      this.orbLight.position.copy(newest);
      this.orbLight.intensity = 14 + Math.sin(this.time * 40) * 3 + Math.random() * 3;
    } else this.orbLight.intensity = 0;

    this.flashLight.intensity *= Math.exp(-dt * 5);
    if (this.flashLight.intensity < 0.05) this.flashLight.intensity = 0;

    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.age += dt;
      const t = b.age / 0.7;
      const ballMat = b.ball.material as THREE.MeshBasicMaterial;
      const ringMat = b.ring.material as THREE.MeshBasicMaterial;
      const grow = 1 - Math.pow(1 - Math.min(1, t * 2.2), 3);
      b.ball.scale.setScalar(0.3 + grow * this.explosion.radius * 0.45);
      ballMat.opacity = 0.8 * Math.max(0, 1 - t);
      // Fra gul-oransje til dyp rød mens den sluknes
      ballMat.color.setRGB(1, Math.max(0.12, 0.55 - t * 0.45), Math.max(0, 0.15 - t * 0.15));
      b.ring.scale.setScalar(Math.max(0.01, this.explosion.radius * (1 - Math.pow(1 - Math.min(1, t * 1.6), 3))));
      ringMat.opacity = 0.7 * Math.max(0, 1 - t * 1.6);
      if (t >= 1) {
        this.group.remove(b.ball, b.ring);
        ballMat.dispose();
        ringMat.dispose();
        this.blasts.splice(i, 1);
      }
    }

    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const s = this.scorches[i];
      s.age += dt;
      const fade = Math.min(1, Math.max(0, (SCORCH.life - s.age) / 6));
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
      if (s.age >= SCORCH.life) {
        this.group.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.scorches.splice(i, 1);
      }
    }
  }

  get activeProjectiles(): number {
    return this.projectiles.length;
  }
}
