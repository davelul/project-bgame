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
import { addOutline } from '../world/painted/outline';
import { solidPaint } from '../world/painted/paint';
import { Monster, type MonsterWorld } from './Monster';
import { gumdrop } from './Swarm';
import { MONSTERS, SLIME, SLIME_SENSES, type SlimeSize } from './monsterMath';

export const SLIME_COLORS = ['#6fd36a', '#5fb8f0', '#f08bd0', '#f5c84a'];

/** Kroppen: en dråpe som står på bakken (bunnen i y = 0), én meter i radius. */
const bodyGeo = gumdrop(1).scale(1, 1.25, 1);
const dripGeo = new THREE.SphereGeometry(1, 8, 6);
const eyeGeo = new THREE.SphereGeometry(1, 10, 8);
const eyeMat = solidPaint('#221a2c', { gloss: 0.6 });
const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const cheekMat = solidPaint('#ff9aa8');
const smileGeo = new THREE.TorusGeometry(1, 0.2, 5, 12, Math.PI);
const mouthMat = new THREE.MeshBasicMaterial({ color: '#3a1d2a' });

export class Slime extends Monster {
  readonly kind = 'slime' as const;
  readonly radius: number;
  readonly collider: RAPIER.Collider;
  private readonly spec: (typeof SLIME)[SlimeSize];
  private readonly pivot = new THREE.Group();
  private readonly blob: THREE.Mesh;
  /** Fjeset følger med når kroppen klemmes og strekkes. */
  private readonly face = new THREE.Group();
  /** Blir liggende som en dam et øyeblikk etter at det sprekker. */
  readonly linger = 0.55;
  readonly gore = 'slime';
  get goreColor(): string {
    return this.color;
  }
  private hopT: number;
  private squash = 0;
  private afloat = false;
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

    // Kroppen: en blank, malt dråpe med mørk kontur og et svakt indre lys
    const mat = solidPaint(color, { gloss: 1, rim: 0.55, wrap: 0.75, translucency: 0.5, shade: 0.6 }, { emissive: color, emissiveIntensity: 0.1 });
    mat.userData.glow = 0.1;
    this.materials.push(mat);
    const r = spec.radius;
    this.blob = addOutline(new THREE.Mesh(bodyGeo, mat), 0.03);
    this.blob.scale.set(r, r * 0.85, r);
    this.blob.position.y = -r;
    this.blob.castShadow = true;
    // Små drypp langs kanten og et lyst gjenskinn øverst
    for (const [a, k] of [[2.2, 1], [3.6, 0.8], [4.7, 1.1], [0.8, 0.75]] as const) {
      const drip = new THREE.Mesh(dripGeo, mat);
      drip.scale.set(0.2 * k, 0.16 * k, 0.2 * k);
      drip.position.set(Math.sin(a) * 1.03, 0.12, -Math.cos(a) * 1.03);
      this.blob.add(drip);
    }
    const shine = new THREE.Mesh(eyeGeo, solidPaint(new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.75)));
    shine.scale.set(0.24, 0.13, 0.11);
    shine.position.set(-0.36, 1.32, -0.42);
    shine.rotation.set(0.5, 0.5, 0.4);
    this.blob.add(shine);
    this.pivot.add(this.blob);
    // Et enkelt, blidt fjes: mørke øyne med glimt, røde kinn og et smil
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.scale.set(r * 0.13, r * 0.19, r * 0.07);
      eye.position.set(side * r * 0.3, r * 0.05, -r * 0.68);
      const glint = new THREE.Mesh(eyeGeo, glintMat);
      glint.scale.setScalar(r * 0.04);
      glint.position.set(side * r * 0.3 - r * 0.04, r * 0.13, -r * 0.74);
      const cheek = new THREE.Mesh(eyeGeo, cheekMat);
      cheek.scale.set(r * 0.11, r * 0.07, r * 0.04);
      cheek.position.set(side * r * 0.5, r * -0.15, -r * 0.71);
      this.face.add(eye, glint, cheek);
    }
    const mouth = new THREE.Mesh(smileGeo, mouthMat);
    mouth.scale.setScalar(r * 0.14);
    mouth.position.set(0, -r * 0.15, -r * 0.87);
    mouth.rotation.set(0.2, 0, Math.PI);
    this.face.add(mouth);
    this.pivot.add(this.face);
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

  protected dying(): void {
    // Dammen står stille og er ikke i veien for noe
    if (this.collider.isEnabled()) {
      this.collider.setEnabled(false);
      this.body.setGravityScale(0, false);
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
    }
  }

  protected onWeightless(on: boolean): void {
    this.afloat = on;
  }

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    if (this.dead) {
      // Klask: flat som en pannekake, så synker dammen bort
      const t = this.deadT / this.linger;
      const splat = Math.min(1, t * 4);
      const fade = 1 - Math.max(0, (t - 0.55) / 0.45);
      const r = this.radius;
      this.blob.scale.set(r * (1 + splat * 0.9) * (0.5 + fade * 0.5), r * 0.85 * (1 - splat * 0.88) * fade, r * (1 + splat * 0.9) * (0.5 + fade * 0.5));
      this.face.visible = false;
      return;
    }
    // Fjær som gir mos og strekk: klemmes ved landing, strekkes i hopp
    const v = this.body.linvel();
    // Vektløs (Gravity Crush): strekkes til en dråpe mens det svever
    const target = this.afloat ? 0.62 : Math.max(-0.25, Math.min(0.3, v.y * 0.035));
    this.squashV += (target - this.squash) * 160 * dt;
    this.squashV *= Math.exp(-9 * dt);
    this.squash += this.squashV * dt;
    this.squash = Math.max(-0.4, Math.min(this.afloat ? 0.75 : 0.45, this.squash));
    const r = this.radius;
    // Pust: litt skvulping hele tiden
    const t = performance.now() / 1000;
    const wob = Math.sin(t * 5 + this.body.handle) * 0.03;
    const sy = 0.85 * (1 + this.squash + wob);
    const sxz = 1 / Math.sqrt(Math.max(0.3, 1 + this.squash + wob));
    this.blob.scale.set(r * sxz, r * sy, r * sxz);
    // Fjeset sitter på kroppen: det flytter seg opp og ned med den
    this.face.position.y = (sy / 0.85 - 1) * r * 1.1;
    this.face.scale.set(sxz, sy / 0.85, sxz);
    // Snur seg mot dit det hopper
    let dy = this.yaw - this.pivot.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.pivot.rotation.y += dy * Math.min(1, dt * 8);
  }
}
