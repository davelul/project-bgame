/**
 * Edderkopp: en lodden, rund liten krabat med åtte bein og en klynge
 * blanke øyne. Den løper fort i små rykk, klatrer opp vegger, steiner og
 * trær, og kan sitte på lur oppe i en stamme med hodet ned. Ser den deg,
 * dukker den seg og hopper på deg fra flere meters hold, også rett fra
 * veggen den klatrer på.
 *
 * Kroppen er en fysikk-kule uten rotasjon. Når den klatrer, slås
 * tyngdekraften av og vi gir kula fart oppover langs veggen.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SpiderSounds } from '../audio/SpiderSounds';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { GROUP, groups } from '../physics/groups';
import { ForestSpider, SPIDER_VARIANTS, type SpiderVariant } from './forestSpider/ForestSpider';
import { Monster, type MonsterWorld } from './Monster';
import { MONSTERS, pounceVelocity, SPIDER, SPIDER_SENSES, turnToward } from './monsterMath';
import { PUFF, type Strokes } from './spiderBoss/strokes';

/** Fargene på hvert slag: pels, lysende flekker og øyne. */
export type SpiderColors = [fur: string, spot: string, eye?: string];
export const SPIDER_COLORS: SpiderColors[] = SPIDER_VARIANTS.map((v) => [v.fur, v.spot, v.eye]);

type State = 'ground' | 'crouch' | 'air' | 'wall' | 'perch';

const R = SPIDER.radius;
const UP = new THREE.Vector3(0, 1, 0);
// Kun faste ting (trær, steiner, hus, bakken) kan klatres på
const STATIC_ONLY = groups(GROUP.MONSTER, 0xffff & ~(GROUP.PLAYER | GROUP.DEBRIS | GROUP.MONSTER | GROUP.RAGDOLL));

/** Tiden den spenner seg på lurestedet før den hopper (s): øynene glimter. */
const ALERT = 0.15;
const DUST = new THREE.Color('#cdbfa0');
const DUST_EDGE = new THREE.Color('#6b5a40');

export class Spider extends Monster {
  readonly kind = 'spider' as const;
  readonly radius = R;
  readonly linger = SPIDER.linger;
  readonly collider: RAPIER.Collider;
  private readonly ray: RAPIER.Ray;
  private readonly pivot = new THREE.Group();
  /** Kroppen, beina og animasjonen. */
  private readonly model: ForestSpider;
  private state: State = 'ground';
  private yaw: number;
  private wallN = new THREE.Vector3();
  private climbFrom = 0;
  private perchAt = Infinity;
  private perchT = 0;
  private crouchT = 0;
  private pounceT = 0;
  private hissT = 0;
  private hurtT = 0;
  private dashT = 0;
  private restT = 0;
  private prevMode = this.mode;
  private wanderTo = new THREE.Vector3();
  private groundN = new THREE.Vector3(0, 1, 0);
  private gravityOn = true;
  private speed = 0;
  private alertT = 0;
  private puffed = false;
  private skitterT = 0;
  private shrink = 1;
  private readonly size: number;
  private diedSound = false;
  private readonly targetQ = new THREE.Quaternion();
  private readonly basis = new THREE.Matrix4();
  private readonly up = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly from = new THREE.Vector3();

  constructor(
    physics: PhysicsWorld,
    readonly colors: SpiderColors,
    at: THREE.Vector3,
    private readonly sounds: SpiderSounds,
    rng: () => number,
    /** Tegnet støv (deles av alle, eies av Monsters). */
    private readonly strokes: Strokes | null = null,
  ) {
    const Ra = physics.rapier;
    const body = physics.world.createRigidBody(
      Ra.RigidBodyDesc.dynamic()
        .setTranslation(at.x, at.y + R + 0.05, at.z)
        .lockRotations()
        .setLinearDamping(0.2)
        .setGravityScale(SPIDER.gravityScale)
        .setCcdEnabled(true),
    );
    super(body, SPIDER.hp, SPIDER_SENSES);
    this.collider = physics.world.createCollider(
      Ra.ColliderDesc.ball(R).setDensity(18).setFriction(0.4).setRestitution(0.05).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)),
      body,
    );
    this.ray = new Ra.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.yaw = rng() * Math.PI * 2;
    this.wanderTo.copy(at);
    // Noen er små og kvikke å se på, noen store og tunge
    this.size = 0.82 + rng() * 0.5;
    const variant: SpiderVariant = { fur: colors[0], spot: colors[1], eye: colors[2] ?? SPIDER_VARIANTS.find((v) => v.fur === colors[0])?.eye ?? '#b86b1e' };
    this.model = new ForestSpider(variant, this.size, rng());
    this.model.walkSpeed = SPIDER.walk;
    this.materials.push(...this.model.materials);
    this.root.add(this.pivot);
    this.pivot.add(this.model.group);
    this.root.name = 'spider';
    physics.link(body, this.root);
  }

  protected barHeight(): number {
    return R + 0.5;
  }

  private setGravity(on: boolean): void {
    if (on === this.gravityOn) return;
    this.gravityOn = on;
    this.body.setGravityScale(on ? SPIDER.gravityScale : 0, true);
  }

  private cast(w: MonsterWorld, dx: number, dy: number, dz: number, len: number): RAPIER.RayColliderIntersection | null {
    const c = this.body.translation();
    this.ray.origin = { x: c.x, y: c.y, z: c.z };
    this.ray.dir = { x: dx, y: dy, z: dz };
    return w.physics.world.castRayAndGetNormal(this.ray, len, true, w.physics.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, STATIC_ONLY, this.collider, this.body);
  }

  /** Hopp mot magikeren, fra bakken eller fra en vegg. */
  private leap(w: MonsterWorld): void {
    const c = this.body.translation();
    const g = -w.physics.world.gravity.y * SPIDER.gravityScale;
    const target = { x: w.player.x, y: w.player.y + 0.7, z: w.player.z };
    this.setGravity(true);
    this.body.setLinvel(pounceVelocity(c, target, g, SPIDER.pounceSpeed), true);
    this.yaw = Math.atan2(-(target.x - c.x), -(target.z - c.z));
    this.state = 'air';
    this.pounceT = SPIDER.pounceEvery;
    this.sounds.pounce(c.x, c.y, c.z);
  }

  /** Slipper veggen og faller ned. */
  private letGo(push = 1.5): void {
    this.setGravity(true);
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x + this.wallN.x * push, y: Math.max(v.y, 0.5), z: v.z + this.wallN.z * push }, true);
    this.state = 'air';
  }

  protected think(dt: number, w: MonsterWorld): void {
    const b = this.body;
    const c = b.translation();
    const v = b.linvel();
    this.pounceT -= dt;
    this.hissT -= dt;
    this.hurtT -= dt;
    // Har sett deg: hveser
    if (this.prevMode === 'wander' && this.mode !== 'wander' && this.hissT <= 0) {
      this.sounds.hiss(c.x, c.y, c.z);
      this.hissT = 7;
    }
    this.prevMode = this.mode;
    const dx = w.player.x - c.x;
    const dz = w.player.z - c.z;
    const flat = Math.hypot(dx, dz);
    const toPlayer = Math.atan2(-dx, -dz);

    // Biter når den er nær nok, også midt i et hopp
    if (this.mode === 'attack' && this.attackT <= 0 && this.state !== 'wall' && this.state !== 'perch') {
      this.attackT = SPIDER.biteEvery;
      w.hurtPlayer(SPIDER.bite, this.from.set(c.x, c.y, c.z));
      const d = flat || 1;
      w.knockPlayer((dx / d) * MONSTERS.knock * 0.45, (dz / d) * MONSTERS.knock * 0.45);
      this.setGravity(true);
      b.setLinvel({ x: (-dx / d) * 3.5, y: 3, z: (-dz / d) * 3.5 }, true);
      this.state = 'air';
      this.sounds.bite(c.x, c.y, c.z);
      return;
    }

    const down = this.cast(w, 0, -1, 0, R + 0.25);
    const grounded = !!down;
    if (down) this.groundN.set(down.normal.x, down.normal.y, down.normal.z);
    else this.groundN.copy(UP);
    this.speed = 0;

    switch (this.state) {
      case 'air': {
        this.setGravity(true);
        if (grounded && v.y <= 0.5) {
          this.state = 'ground';
          this.sounds.land(c.x, c.y, c.z);
        }
        return;
      }
      case 'crouch': {
        // Dukker seg og sikter
        this.yaw = turnToward(this.yaw, toPlayer, 10 * dt);
        b.setLinvel({ x: v.x * 0.5, y: v.y, z: v.z * 0.5 }, true);
        this.crouchT -= dt;
        if (this.crouchT <= 0) this.leap(w);
        return;
      }
      case 'wall':
      case 'perch': {
        const hit = this.cast(w, -this.wallN.x, -this.wallN.y, -this.wallN.z, R + 0.6);
        // Dyttet bort fra veggen (et smell)? Da faller den.
        const away = v.x * this.wallN.x + v.z * this.wallN.z;
        if (away > 2.5) {
          this.letGo(0);
          return;
        }
        if (!hit) {
          if (this.state === 'perch') {
            // Treet er borte (kuttet eller sprengt)
            this.letGo(0);
            return;
          }
          // Over kanten: et lite hopp innover på toppen
          this.setGravity(true);
          b.setLinvel({ x: -this.wallN.x * 2.6, y: 3.6, z: -this.wallN.z * 2.6 }, true);
          this.state = 'air';
          return;
        }
        const n = hit.normal;
        if (n.y > 0.7) {
          // Oppå: går videre på toppen
          this.setGravity(true);
          this.state = 'ground';
          return;
        }
        this.wallN.set(n.x, 0, n.z).normalize();
        const h = c.y - this.climbFrom;
        if (this.mode !== 'wander' && this.pounceT <= 0 && h > 1 && flat < SPIDER.pounceMax + 4) {
          // Har sett deg: øynene glimter og den spenner seg et øyeblikk før spranget
          this.alertT += dt;
          b.setLinvel({ x: -this.wallN.x * 0.3, y: 0, z: -this.wallN.z * 0.3 }, true);
          if (this.alertT >= ALERT) {
            this.alertT = 0;
            this.leap(w);
          }
          return;
        }
        this.alertT = 0;
        if (this.state === 'perch') {
          // Sitter på lur med hodet ned
          this.perchT += dt;
          b.setLinvel({ x: -this.wallN.x * 0.3, y: 0, z: -this.wallN.z * 0.3 }, true);
          if (this.perchT > 25) this.letGo();
          return;
        }
        if (h > SPIDER.maxClimb) {
          this.letGo(3);
          return;
        }
        if (h >= this.perchAt) {
          this.state = 'perch';
          this.perchT = 0;
          b.setLinvel({ x: 0, y: 0, z: 0 }, true);
          return;
        }
        this.setGravity(false);
        b.setLinvel({ x: -this.wallN.x * 0.8, y: SPIDER.climb, z: -this.wallN.z * 0.8 }, true);
        this.speed = SPIDER.climb;
        return;
      }
    }

    // På bakken
    if (!grounded) {
      this.state = 'air';
      return;
    }
    this.setGravity(true);
    let want = this.yaw;
    let speed = 0;
    if (this.mode === 'chase') {
      want = toPlayer;
      speed = SPIDER.run;
      if (this.pounceT <= 0 && flat >= SPIDER.pounceMin && flat <= SPIDER.pounceMax && Math.abs(w.player.y - (c.y - R)) < 3) {
        this.state = 'crouch';
        this.crouchT = SPIDER.crouch;
        return;
      }
    } else if (this.mode === 'attack') {
      want = toPlayer;
      speed = 2;
    } else {
      // Små rykk: løper et stykke, stopper og lytter
      const wx = this.wanderTo.x - c.x;
      const wz = this.wanderTo.z - c.z;
      if (Math.hypot(wx, wz) < 1) {
        const a = w.rng() * Math.PI * 2;
        const r = 4 + w.rng() * 8;
        this.wanderTo.set(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r);
      }
      want = Math.atan2(-wx, -wz);
      this.dashT -= dt;
      this.restT -= dt;
      if (this.restT > 0) speed = 0;
      else {
        speed = SPIDER.walk;
        if (this.dashT <= 0) {
          this.dashT = 0.5 + w.rng() * 1.2;
          this.restT = this.dashT + 0.4 + w.rng() * 1.6;
          speed = 0;
        }
      }
    }
    this.yaw = turnToward(this.yaw, want, 9 * dt);
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    // Noe i veien? Opp med den!
    if (speed > 0) {
      const wall = this.cast(w, fx, 0, fz, R + 0.4);
      const hx = c.x + fx * (wall?.timeOfImpact ?? 0);
      const hz = c.z + fz * (wall?.timeOfImpact ?? 0);
      // Bare en bakke som går oppover teller ikke som vegg
      if (wall && wall.normal.y < 0.6 && c.y - w.groundAt(hx, hz) > 0.3) {
        this.wallN.set(wall.normal.x, 0, wall.normal.z).normalize();
        this.climbFrom = c.y;
        // Vandrer den, setter den seg ofte på lur et stykke opp
        this.perchAt = this.mode === 'wander' && w.rng() < 0.55 ? 1.8 + w.rng() * 2.4 : Infinity;
        this.state = 'wall';
        this.setGravity(false);
        return;
      }
    }
    const k = Math.min(1, dt * 12);
    b.setLinvel({ x: v.x + (fx * speed - v.x) * k, y: v.y, z: v.z + (fz * speed - v.z) * k }, true);
    this.speed = Math.hypot(v.x, v.z);
  }

  protected onHurt(): void {
    // Truffet på veggen: slipper taket
    if (this.state === 'wall' || this.state === 'perch') this.letGo(1);
    this.alertT = 0;
    this.model.jolt(0.7);
    if (this.mode === 'wander') this.mode = 'chase';
    if (this.hurtT > 0) return;
    this.hurtT = 0.25;
    const c = this.body.translation();
    this.sounds.hurt(c.x, c.y, c.z);
  }

  /** Gravity Crush: slipper taket i veggen og spreller i lufta, og lander som etter et hopp. */
  protected onWeightless(on: boolean): void {
    this.state = 'air';
    this.pounceT = 0;
    this.crouchT = 0;
    if (!on) this.setGravity(true);
  }

  protected dying(dt: number): void {
    if (!this.diedSound) {
      this.diedSound = true;
      const c = this.body.translation();
      this.sounds.die(c.x, c.y, c.z);
      this.setGravity(true);
    }
    const v = this.body.linvel();
    this.body.setLinvel({ x: v.x * Math.exp(-dt * 3), y: v.y, z: v.z * Math.exp(-dt * 3) }, true);
  }

  onRemoved(w: MonsterWorld): void {
    const c = this.body.translation();
    const col = new THREE.Color(this.colors[0]);
    const pale = new THREE.Color('#bfb4c8');
    for (let i = 0; i < 16; i++) {
      const a = w.rng() * Math.PI * 2;
      w.dust.spawn({
        x: c.x,
        y: c.y,
        z: c.z,
        vx: Math.cos(a) * (0.5 + w.rng()),
        vy: 0.5 + w.rng(),
        vz: Math.sin(a) * (0.5 + w.rng()),
        color: col.clone().lerp(pale, 0.5),
        life: 0.7 + w.rng() * 0.4,
        size: 0.25 + w.rng() * 0.2,
        gravity: 0,
        drag: 0.9,
      });
    }
  }

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    // Hvilken vei er opp og fram for kroppen akkurat nå?
    const { up, fwd, back, right } = this;
    const v = this.body.linvel();
    fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    if (this.dead) {
      up.set(0, -1, 0);
    } else if (this.state === 'wall') {
      up.copy(this.wallN);
      fwd.copy(UP);
    } else if (this.state === 'perch') {
      up.copy(this.wallN);
      fwd.set(0, -1, 0);
    } else if (this.state === 'air') {
      up.copy(UP);
      // Nesa følger hoppet
      fwd.y += THREE.MathUtils.clamp(v.y * 0.06, -0.6, 0.6);
    } else up.copy(this.groundN);
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    if (fwd.lengthSq() < 0.5) fwd.set(0, 0, -1);
    back.copy(fwd).negate();
    right.crossVectors(up, back);
    this.basis.makeBasis(right, up, back);
    this.targetQ.setFromRotationMatrix(this.basis);
    this.pivot.quaternion.slerp(this.targetQ, 1 - Math.exp(-dt * 14));

    // Kroppen og beina
    const m = this.model;
    m.state = this.state;
    m.speed = this.speed;
    m.rise = v.y;
    m.dead = this.dead;
    m.alert = this.state === 'perch' ? Math.min(1, this.alertT / ALERT) : 0;
    m.update(dt);

    // Små klikk fra beina
    this.skitterT -= dt;
    if (!this.dead && this.speed > 0.8 && this.skitterT <= 0) {
      this.skitterT = 0.22 - Math.min(0.1, this.speed * 0.015);
      const c = this.body.translation();
      this.sounds.skitter(c.x, c.y, c.z, Math.min(1, this.speed / SPIDER.run));
    }
    if (this.dead) {
      // En liten støvsky idet den velter over på ryggen
      if (!this.puffed && this.deadT > 0.12 && this.strokes) {
        this.puffed = true;
        const c = this.body.translation();
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + c.x;
          this.strokes.spawn({ x: c.x + Math.cos(a) * 0.3, y: c.y - R + 0.15, z: c.z + Math.sin(a) * 0.3, vx: Math.cos(a) * 1.6, vy: 0.5, vz: Math.sin(a) * 1.6, drag: 3, life: 0.55, size: 0.26 * this.size, grow: 0.9, color: DUST, edge: DUST_EDGE, shape: PUFF, erode: true });
        }
      }
      // Til slutt krymper den bort
      const left = this.linger - this.deadT;
      this.shrink = THREE.MathUtils.clamp(left / 0.4, 0.01, 1);
      m.group.scale.setScalar(this.shrink * this.size);
    }
  }

  dispose(): void {
    super.dispose();
    this.model.dispose();
  }
}
