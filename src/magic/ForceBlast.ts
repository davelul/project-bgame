import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { MagicSounds } from '../audio/MagicSounds';
import type { Particles } from '../fx/Particles';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { BLAST, Cooldown, FORCE_EXPLOSION, type Explosion } from './blast';
import { SPELLS } from './spells';
import { pushBodies } from './push';
import type { Deflector } from './shieldMath';

/**
 * Kraftstøtet: en glødende kule som flyr fra staven dit siktet peker og
 * smeller med en trykkbølge som blåser løse ting unna.
 */
interface Projectile {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  dir: THREE.Vector3;
  traveled: number;
  mesh: THREE.Group;
}

interface Shockwave {
  ring: THREE.Mesh;
  flash: THREE.Mesh;
  age: number;
}

const ORB_CORE = new THREE.MeshBasicMaterial({ color: '#eafdff' });
const ORB_GLOW = new THREE.MeshBasicMaterial({ color: '#7ad8ff', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
const SPARK_COLORS = ['#bff6ff', '#7ad8ff', '#c9a6ff', '#ffffff'].map((c) => new THREE.Color(c));
const DUST_COLOR = new THREE.Color('#b9a58a');

export class ForceBlast {
  readonly group = new THREE.Group();
  readonly cooldown = new Cooldown(SPELLS[0]!.cooldown);
  /** Smellet (kan gjøres større og sterkere med oppgraderinger). */
  explosion: Explosion = { ...FORCE_EXPLOSION };
  /** Kalles når kraftstøtet smeller (for f.eks. knusing senere). */
  onImpact?: (point: THREE.Vector3) => void;
  private projectiles: Projectile[] = [];
  private waves: Shockwave[] = [];
  private readonly flashLight = new THREE.PointLight('#9be7ff', 0, 14, 1.6);
  private readonly orbLight = new THREE.PointLight('#8fdcff', 0, 6, 1.8);
  /** Skjold som prosjektilene preller av. */
  deflector?: Deflector;
  /** Monstre uten egen fysikk (svermen) som prosjektilene kan treffe. */
  targets?: { hitDistance(pos: THREE.Vector3, dir: THREE.Vector3, max: number): number | null };
  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  private readonly ringGeo = new THREE.RingGeometry(0.85, 1, 40);
  private readonly flashGeo = new THREE.IcosahedronGeometry(1, 2);
  private readonly orbCoreGeo = new THREE.IcosahedronGeometry(0.11, 1);
  private readonly orbGlowGeo = new THREE.IcosahedronGeometry(0.26, 1);

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sparks: Particles,
    private readonly dust: Particles,
    private readonly sounds: MagicSounds,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.group.name = 'force-blast';
    this.group.add(this.flashLight, this.orbLight);
  }

  /** Skyter fra `from` mot `to`. Returnerer false hvis den ikke er klar. `free` = ikke sjekk ventetiden (styres utenfra). */
  fire(from: THREE.Vector3, to: THREE.Vector3, free = false): boolean {
    if (!free && !this.cooldown.trigger()) return false;
    const dir = to.clone().sub(from);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(this.orbCoreGeo, ORB_CORE), new THREE.Mesh(this.orbGlowGeo, ORB_GLOW));
    mesh.position.copy(from);
    this.group.add(mesh);
    this.projectiles.push({ pos: from.clone(), prev: from.clone(), dir, traveled: 0, mesh });
    this.sounds.cast();
    // Liten gnistsky ved staven
    for (let i = 0; i < 10; i++) this.spark(from, 1.5, 0.35);
    return true;
  }

  /** Fysikk-steg: flytt kulene og se om de treffer noe. */
  fixedUpdate(dt: number): void {
    this.cooldown.update(dt);
    const world = this.physics.world;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.prev.copy(p.pos);
      const step = BLAST.speed * dt;
      this.ray.origin = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      this.ray.dir = { x: p.dir.x, y: p.dir.y, z: p.dir.z };
      const hit = world.castRayAndGetNormal(this.ray, step, true, undefined, undefined, this.exclude);
      // Preller av kraftskjoldet?
      const shieldT = this.deflector?.hitDistance(p.pos, p.dir, step) ?? null;
      if (shieldT !== null && (!hit || shieldT < hit.timeOfImpact)) {
        this.deflector!.deflect(p.pos, p.dir, shieldT, 0.5);
        p.traveled += shieldT;
        continue;
      }
      // Treffer et monster i svermen før noe annet?
      const swarmT = this.targets?.hitDistance(p.pos, p.dir, hit ? hit.timeOfImpact : step) ?? null;
      if (swarmT !== null) {
        this.explode(p.pos.clone().addScaledVector(p.dir, swarmT), p.dir.clone().negate());
        this.remove(i);
        continue;
      }
      if (hit) {
        const point = p.pos.clone().addScaledVector(p.dir, hit.timeOfImpact);
        const n = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z);
        // Ekstra dytt i fartsretningen på det som ble truffet direkte
        const body = hit.collider.parent();
        if (body && body.isDynamic()) {
          const m = body.mass();
          body.applyImpulseAtPoint({ x: p.dir.x * m * 3, y: p.dir.y * m * 3, z: p.dir.z * m * 3 }, point, true);
        }
        this.explode(point, n);
        this.remove(i);
        continue;
      }
      p.pos.addScaledVector(p.dir, step);
      p.traveled += step;
      if (p.traveled > BLAST.range) {
        // Løser seg opp i glitter
        for (let k = 0; k < 16; k++) this.spark(p.pos, 2, 0.5);
        this.remove(i);
      }
    }
  }

  private remove(i: number): void {
    const p = this.projectiles[i];
    this.group.remove(p.mesh);
    this.projectiles.splice(i, 1);
  }

  private explode(point: THREE.Vector3, normal: THREE.Vector3): void {
    pushBodies(this.physics, point, this.explosion);

    this.sounds.impact(point.x, point.y, point.z);
    this.onImpact?.(point);

    // Lysglimt, trykkbølge-ring, gnister og støv
    this.flashLight.position.copy(point).addScaledVector(normal, 0.4);
    this.flashLight.intensity = 60;
    const ring = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({ color: '#bdf3ff', transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    ring.position.copy(point).addScaledVector(normal, 0.05);
    ring.lookAt(point.clone().add(normal));
    const flash = new THREE.Mesh(
      this.flashGeo,
      new THREE.MeshBasicMaterial({ color: '#e8fbff', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    flash.position.copy(point);
    this.group.add(ring, flash);
    this.waves.push({ ring, flash, age: 0 });

    for (let i = 0; i < 70; i++) this.spark(point, 7, 0.7, normal);
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 2.5;
      this.dust.spawn({
        x: point.x, y: point.y + 0.1, z: point.z,
        vx: Math.cos(a) * s, vy: 0.5 + Math.random() * 1.2, vz: Math.sin(a) * s,
        color: DUST_COLOR, life: 0.9 + Math.random() * 0.8, size: 0.5 + Math.random() * 0.5, gravity: -0.2, drag: 2.2,
      });
    }
  }

  private spark(at: THREE.Vector3, speed: number, life: number, normal?: THREE.Vector3): void {
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    if (normal && v.dot(normal) < 0) v.reflect(normal);
    v.multiplyScalar(speed * (0.3 + Math.random() * 0.7));
    this.sparks.spawn({
      x: at.x, y: at.y, z: at.z, vx: v.x, vy: v.y, vz: v.z,
      color: SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)],
      life: life * (0.5 + Math.random()), size: 0.06 + Math.random() * 0.08, gravity: 5, drag: 1.5,
    });
  }

  /** Tegne-steg: myk bevegelse av kulene, glødende hale, ringer som vokser. */
  update(dt: number, alpha: number): void {
    let newest: THREE.Vector3 | null = null;
    for (const p of this.projectiles) {
      p.mesh.position.lerpVectors(p.prev, p.pos, alpha);
      p.mesh.rotation.y += dt * 8;
      newest = p.mesh.position;
      // Hale av glitter
      for (let k = 0; k < 3; k++) {
        this.sparks.spawn({
          x: p.mesh.position.x + (Math.random() - 0.5) * 0.1,
          y: p.mesh.position.y + (Math.random() - 0.5) * 0.1,
          z: p.mesh.position.z + (Math.random() - 0.5) * 0.1,
          vx: (Math.random() - 0.5) * 0.6, vy: (Math.random() - 0.5) * 0.6, vz: (Math.random() - 0.5) * 0.6,
          color: SPARK_COLORS[k % SPARK_COLORS.length], life: 0.35, size: 0.09, drag: 2,
        });
      }
    }
    if (newest) {
      this.orbLight.position.copy(newest);
      this.orbLight.intensity = 8;
    } else this.orbLight.intensity = 0;

    this.flashLight.intensity *= Math.exp(-dt * 12);
    if (this.flashLight.intensity < 0.05) this.flashLight.intensity = 0;

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      const t = w.age / 0.4;
      const ringMat = w.ring.material as THREE.MeshBasicMaterial;
      const flashMat = w.flash.material as THREE.MeshBasicMaterial;
      const r = this.explosion.radius * (1 - Math.pow(1 - Math.min(1, t), 3));
      w.ring.scale.setScalar(Math.max(0.01, r));
      ringMat.opacity = 0.9 * (1 - t);
      w.flash.scale.setScalar(0.3 + Math.min(1, t * 3) * 0.9);
      flashMat.opacity = 0.8 * Math.max(0, 1 - t * 3);
      if (t >= 1) {
        this.group.remove(w.ring, w.flash);
        ringMat.dispose();
        flashMat.dispose();
        this.waves.splice(i, 1);
      }
    }
  }

  get activeProjectiles(): number {
    return this.projectiles.length;
  }
}
