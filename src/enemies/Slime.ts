/**
 * Slim: en blank, gjennomsiktig klump med store øyne som hopper rundt.
 * Det vandrer i småhopp, men når det ser deg, hopper det etter deg og
 * biter. Treffer du det hardt nok, sprekker det i to mindre slim.
 *
 * Kroppen er en fysikk-kule (uten rotasjon), så all magi som dytter ting
 * også dytter slimet. Hoppene er bare en fart vi gir kula.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SlimeSounds } from '../audio/SlimeSounds';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { GROUP, groups } from '../physics/groups';
import { Monster, type MonsterWorld } from './Monster';
import { MONSTERS, SLIME, SLIME_SENSES, type SlimeSize } from './monsterMath';

export const SLIME_COLORS = ['#6fd36a', '#5fb8f0', '#f08bd0', '#f5c84a'];

const bodyGeo = new THREE.IcosahedronGeometry(1, 1);
const eyeGeo = new THREE.SphereGeometry(1, 8, 6);
const eyeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
const pupilMat = new THREE.MeshStandardMaterial({ color: '#1d1726', roughness: 0.2 });
const mouthGeo = new THREE.CircleGeometry(1, 10);
const mouthMat = new THREE.MeshBasicMaterial({ color: '#2a1d2c' });

export class Slime extends Monster {
  readonly kind = 'slime' as const;
  readonly radius: number;
  readonly collider: RAPIER.Collider;
  private readonly spec: (typeof SLIME)[SlimeSize];
  private readonly pivot = new THREE.Group();
  private readonly blob: THREE.Mesh;
  private hopT: number;
  private squash = 0;
  private squashV = 0;
  private airborne = false;
  private wanderTo = new THREE.Vector3();
  private yaw = 0;
  private readonly ray: RAPIER.Ray;

  constructor(
    physics: PhysicsWorld,
    readonly size: SlimeSize,
    readonly color: string,
    at: THREE.Vector3,
    private readonly sounds: SlimeSounds,
    rng: () => number,
  ) {
    const R = physics.rapier;
    const spec = SLIME[size];
    const body = physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(at.x, at.y + spec.radius, at.z)
        .lockRotations()
        .setLinearDamping(0.25)
        .setGravityScale(1.6)
        .setCcdEnabled(true),
    );
    super(body, spec.hp, SLIME_SENSES);
    this.spec = spec;
    this.radius = spec.radius;
    this.collider = physics.world.createCollider(
      R.ColliderDesc.ball(spec.radius).setDensity(26).setFriction(1.2).setRestitution(0.15).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)),
      body,
    );
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.hopT = 0.3 + rng() * 1.5;
    this.yaw = rng() * Math.PI * 2;
    this.wanderTo.copy(at);

    // Kroppen: blank og litt gjennomsiktig, med et svakt indre lys
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.25,
      metalness: 0.05,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
      emissive: color,
      emissiveIntensity: 0.18,
    });
    mat.userData.glow = 0.18;
    this.materials.push(mat);
    const r = spec.radius;
    this.blob = new THREE.Mesh(bodyGeo, mat);
    this.blob.scale.set(r, r * 0.85, r);
    this.blob.position.y = -r * 0.12;
    this.blob.castShadow = true;
    this.pivot.add(this.blob);
    // Store, søte øyne og en liten munn
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.scale.setScalar(r * 0.22);
      eye.position.set(side * r * 0.33, r * 0.2, -r * 0.78);
      const pupil = new THREE.Mesh(eyeGeo, pupilMat);
      pupil.scale.setScalar(r * 0.12);
      pupil.position.set(side * r * 0.33, r * 0.19, -r * 0.92);
      this.pivot.add(eye, pupil);
    }
    const mouth = new THREE.Mesh(mouthGeo, mouthMat);
    mouth.scale.set(r * 0.16, r * 0.09, 1);
    mouth.position.set(0, -r * 0.12, -r * 0.86);
    mouth.rotation.x = 0.2;
    mouth.rotation.y = Math.PI;
    this.pivot.add(mouth);
    this.root.add(this.pivot);
    this.root.name = 'slime';
    physics.link(body, this.root);
  }

  private grounded(w: MonsterWorld): boolean {
    const c = this.body.translation();
    this.ray.origin = { x: c.x, y: c.y, z: c.z };
    const hit = w.physics.world.castRay(this.ray, this.radius + 0.15, true, undefined, undefined, this.collider, this.body);
    return !!hit;
  }

  protected think(dt: number, w: MonsterWorld): void {
    const b = this.body;
    const c = b.translation();
    const v = b.linvel();
    const ground = this.grounded(w);
    // Landet: klask og mos
    if (this.airborne && ground && v.y <= 0.5) {
      this.airborne = false;
      this.squashV -= 6;
      this.sounds.land(c.x, c.y, c.z, this.size);
    }
    if (!ground) this.airborne = true;

    // Angrep: hopper på deg og biter
    if (this.mode === 'attack' && this.attackT <= 0) {
      this.attackT = MONSTERS.attackCooldown;
      const from = new THREE.Vector3(c.x, c.y, c.z);
      w.hurtPlayer(this.spec.bite, from);
      const dx = w.player.x - c.x;
      const dz = w.player.z - c.z;
      const d = Math.hypot(dx, dz) || 1;
      w.knockPlayer((dx / d) * MONSTERS.knock * (0.5 + this.size * 0.25), (dz / d) * MONSTERS.knock * (0.5 + this.size * 0.25));
      // Spretter tilbake etter bittet
      b.setLinvel({ x: (-dx / d) * 3, y: 3.5, z: (-dz / d) * 3 }, true);
      this.squashV += 8;
      this.sounds.bite(c.x, c.y, c.z, this.size);
      return;
    }

    // Har det nettopp sett deg, venter det ikke lenge før det hopper
    if (this.mode !== 'wander' && this.hopT > this.spec.hopEvery) this.hopT = this.spec.hopEvery * 0.4;
    this.hopT -= dt;
    if (!ground || this.hopT > 0) return;
    // Hopp! Mot deg når det jager, ellers et lite stykke hit og dit
    let tx: number;
    let tz: number;
    let speed: number;
    let up = this.spec.hop;
    if (this.mode !== 'wander') {
      tx = w.player.x;
      tz = w.player.z;
      speed = 4.2 + (2 - this.size) * 0.5;
      this.hopT = this.spec.hopEvery * (0.85 + w.rng() * 0.3);
    } else {
      if (this.wanderTo.distanceTo(new THREE.Vector3(c.x, this.wanderTo.y, c.z)) < 1.2 || w.rng() < 0.2) {
        const a = w.rng() * Math.PI * 2;
        this.wanderTo.set(c.x + Math.cos(a) * 5, 0, c.z + Math.sin(a) * 5);
      }
      tx = this.wanderTo.x;
      tz = this.wanderTo.z;
      speed = 1.8;
      up *= 0.7;
      this.hopT = 1.4 + w.rng() * 2.2;
    }
    const dx = tx - c.x;
    const dz = tz - c.z;
    const d = Math.hypot(dx, dz) || 1;
    const k = Math.min(1, d / 2);
    b.setLinvel({ x: (dx / d) * speed * k, y: up, z: (dz / d) * speed * k }, true);
    this.yaw = Math.atan2(-dx, -dz);
    this.squashV += 9;
    this.airborne = true;
    this.sounds.hop(c.x, c.y, c.z, this.size);
  }

  private hurtAt = 0;

  protected onHurt(): void {
    // I flammene tar det skade hvert steg: pip bare av og til
    const now = performance.now();
    if (now - this.hurtAt < 250) return;
    this.hurtAt = now;
    const c = this.body.translation();
    this.squashV -= 10;
    this.sounds.hurt(c.x, c.y, c.z, this.size);
  }

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    // Fjær som gir mos og strekk: klemmes ved landing, strekkes i hopp
    const v = this.body.linvel();
    const target = Math.max(-0.25, Math.min(0.3, v.y * 0.035));
    this.squashV += (target - this.squash) * 160 * dt;
    this.squashV *= Math.exp(-9 * dt);
    this.squash += this.squashV * dt;
    this.squash = Math.max(-0.4, Math.min(0.45, this.squash));
    const r = this.radius;
    // Pust: litt skvulping hele tiden
    const t = performance.now() / 1000;
    const wob = Math.sin(t * 5 + this.body.handle) * 0.03;
    const sy = 0.85 * (1 + this.squash + wob);
    const sxz = 1 / Math.sqrt(Math.max(0.3, 1 + this.squash + wob));
    this.blob.scale.set(r * sxz, r * sy, r * sxz);
    // Snur seg mot dit det hopper
    let dy = this.yaw - this.pivot.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.pivot.rotation.y += dy * Math.min(1, dt * 8);
  }
}
