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
import { addOutline } from '../world/painted/outline';
import { solidPaint } from '../world/painted/paint';
import { Monster, type MonsterWorld } from './Monster';
import { MONSTERS, pounceVelocity, SPIDER, SPIDER_SENSES, turnToward } from './monsterMath';

/** Kroppsfarge og fargen på flekkene. */
export const SPIDER_COLORS: [string, string][] = [
  ['#4d3f66', '#ff9f43'],
  ['#5c4836', '#7be0c3'],
  ['#3a4a62', '#f7d046'],
  ['#6a3f4f', '#ffd1e0'],
  ['#2f5a4a', '#ffe066'],
  ['#3b3b44', '#ff5a5a'],
];

type State = 'ground' | 'crouch' | 'air' | 'wall' | 'perch';

const R = SPIDER.radius;
const UP = new THREE.Vector3(0, 1, 0);
// Kun faste ting (trær, steiner, hus, bakken) kan klatres på
const STATIC_ONLY = groups(GROUP.MONSTER, 0xffff & ~(GROUP.PLAYER | GROUP.DEBRIS | GROUP.MONSTER | GROUP.RAGDOLL));

const ball = new THREE.SphereGeometry(1, 18, 12);
const eyeGeo = new THREE.SphereGeometry(1, 10, 8);
const fangGeo = new THREE.ConeGeometry(0.035, 0.14, 7);
const tuftGeo = new THREE.ConeGeometry(0.05, 0.16, 5);
const jointGeo = new THREE.SphereGeometry(1, 8, 6);
const thighGeo = new THREE.CylinderGeometry(0.036, 0.055, 1, 8, 1, true);
const shinGeo = new THREE.CylinderGeometry(0.008, 0.036, 1, 8, 1, true);
const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const THIGH = 0.5;
const SHIN = 0.8;
const THIGH_UP = 0.7;
const KNEE = -2.0;

interface Leg {
  hip: THREE.Group;
  thigh: THREE.Group;
  knee: THREE.Group;
  base: number;
  phase: number;
}

export class Spider extends Monster {
  readonly kind = 'spider' as const;
  readonly radius = R;
  readonly linger = SPIDER.linger;
  readonly collider: RAPIER.Collider;
  private readonly ray: RAPIER.Ray;
  private readonly pivot = new THREE.Group();
  private readonly model = new THREE.Group();
  private readonly legs: Leg[] = [];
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
  private gait = 0;
  private speed = 0;
  private skitterT = 0;
  private shrink = 1;
  private readonly size: number;
  private diedSound = false;
  private readonly targetQ = new THREE.Quaternion();
  private readonly basis = new THREE.Matrix4();

  constructor(
    physics: PhysicsWorld,
    readonly colors: [string, string],
    at: THREE.Vector3,
    private readonly sounds: SpiderSounds,
    rng: () => number,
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
    this.build(colors);
    this.model.scale.setScalar(this.size);
    this.root.name = 'spider';
    physics.link(body, this.root);
  }

  private mat(color: string, look: { gloss?: number } = {}, glow = 0): THREE.MeshLambertMaterial {
    const m = solidPaint(color, { rim: 0.4, wrap: 0.5, shade: 0.5, gloss: look.gloss ?? 0.15 }, { emissive: color, emissiveIntensity: glow });
    m.userData.glow = glow;
    this.materials.push(m);
    return m;
  }

  private part(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, outline = false): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    // Konturen er like tykk uansett hvor mye delen er strukket
    if (outline) addOutline(m, 0.022 / Math.min(sx, sy, sz));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  /** Bygger edderkoppen rundt midten av kula. Fram er -z, opp er +y. */
  private build([bodyCol, spotCol]: [string, string]): void {
    const body = this.mat(bodyCol);
    const dark = this.mat(new THREE.Color(bodyCol).multiplyScalar(0.6).getStyle());
    const spot = this.mat(spotCol, {}, 0.25);
    const eye = this.mat('#120d18', { gloss: 1 });
    const fang = this.mat('#e9dcc8', { gloss: 0.5 });

    this.root.add(this.pivot);
    this.pivot.add(this.model);
    this.model.position.y = 0.02;
    // Forkroppen og den store, runde bakkroppen
    this.part(ball, body, this.model, 0, 0, -0.1, 0.25, 0.21, 0.27, true);
    const abd = this.part(ball, body, this.model, 0, 0.12, 0.36, 0.36, 0.3, 0.42, true);
    abd.rotation.x = 0.25;
    // Lodden: små hårdotter som stritter bakover på bakkroppen og over øynene
    for (const [x, y, z, tilt] of [[0, 0.43, 0.5, 0.9], [-0.2, 0.34, 0.5, 1.0], [0.2, 0.34, 0.5, 1.0], [-0.12, 0.3, 0.72, 1.3], [0.12, 0.3, 0.72, 1.3], [0, 0.16, 0.8, 1.6], [-0.09, 0.2, -0.2, -0.5], [0.09, 0.2, -0.2, -0.5]] as const) {
      const tuft = this.part(tuftGeo, dark, this.model, x, y, z, 1);
      tuft.rotation.x = tilt;
      tuft.rotation.z = -x * 2;
    }
    // Flekker på ryggen
    this.part(ball, spot, this.model, 0, 0.41, 0.3, 0.09, 0.04, 0.09);
    for (const side of [-1, 1]) {
      this.part(ball, spot, this.model, side * 0.15, 0.36, 0.46, 0.06, 0.03, 0.06);
      this.part(ball, spot, this.model, side * 0.1, 0.3, 0.64, 0.05, 0.03, 0.05);
    }
    // Lodne dotter
    this.part(ball, dark, this.model, 0, 0.18, -0.12, 0.13, 0.08, 0.13);
    // Øynene: to store og fire små, med et lite lysglimt i hver
    for (const side of [-1, 1]) {
      this.part(eyeGeo, eye, this.model, side * 0.075, 0.08, -0.34, 0.06);
      this.part(eyeGeo, shine, this.model, side * 0.075 + 0.02, 0.11, -0.39, 0.016);
      this.part(eyeGeo, eye, this.model, side * 0.15, 0.12, -0.28, 0.035);
      this.part(eyeGeo, shine, this.model, side * 0.15 + 0.012, 0.135, -0.31, 0.009);
      this.part(eyeGeo, eye, this.model, side * 0.04, 0.16, -0.3, 0.03);
      this.part(eyeGeo, eye, this.model, side * 0.2, 0.06, -0.2, 0.025);
      const f = this.part(fangGeo, fang, this.model, side * 0.05, -0.08, -0.34, 1);
      f.rotation.x = Math.PI + 0.3;
    }
    // Åtte bein: fire på hver side, fra fram til bak
    const bases = [0.85, 0.3, -0.25, -0.8];
    for (const side of [-1, 1]) {
      const sideGroup = new THREE.Group();
      sideGroup.scale.x = side;
      this.model.add(sideGroup);
      bases.forEach((base, i) => {
        const hip = new THREE.Group();
        hip.position.set(0.16, -0.02, -0.12 + (i - 1.5) * 0.06);
        hip.rotation.y = base;
        const thigh = new THREE.Group();
        thigh.rotation.z = THIGH_UP;
        const t = this.part(thighGeo, dark, thigh, THIGH / 2, 0, 0, 1, THIGH, 1);
        addOutline(t, 0.018);
        t.rotation.z = -Math.PI / 2;
        this.part(jointGeo, dark, thigh, 0, 0, 0, 0.058);
        this.part(jointGeo, body, thigh, THIGH, 0, 0, 0.05);
        const knee = new THREE.Group();
        knee.position.x = THIGH;
        knee.rotation.z = KNEE;
        const s = this.part(shinGeo, dark, knee, SHIN / 2, 0, 0, 1, SHIN, 1);
        addOutline(s, 0.014);
        s.rotation.z = -Math.PI / 2;
        thigh.add(knee);
        hip.add(thigh);
        sideGroup.add(hip);
        // To grupper som går annenhver gang
        this.legs.push({ hip, thigh, knee, base, phase: ((i + (side > 0 ? 0 : 1)) % 2) * Math.PI });
      });
    }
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
      w.hurtPlayer(SPIDER.bite, new THREE.Vector3(c.x, c.y, c.z));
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
          this.leap(w);
          return;
        }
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
    if (this.mode === 'wander') this.mode = 'chase';
    if (this.hurtT > 0) return;
    this.hurtT = 0.25;
    const c = this.body.translation();
    this.sounds.hurt(c.x, c.y, c.z);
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
    for (let i = 0; i < 16; i++) {
      const a = w.rng() * Math.PI * 2;
      w.dust.spawn({
        x: c.x,
        y: c.y,
        z: c.z,
        vx: Math.cos(a) * (0.5 + w.rng()),
        vy: 0.5 + w.rng(),
        vz: Math.sin(a) * (0.5 + w.rng()),
        color: col.clone().lerp(new THREE.Color('#bfb4c8'), 0.5),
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
    const up = new THREE.Vector3();
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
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
      const v = this.body.linvel();
      // Nesa følger hoppet
      fwd.add(new THREE.Vector3(0, THREE.MathUtils.clamp(v.y * 0.06, -0.6, 0.6), 0));
    } else up.copy(this.groundN);
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    if (fwd.lengthSq() < 0.5) fwd.set(0, 0, -1);
    const back = fwd.clone().negate();
    const right = new THREE.Vector3().crossVectors(up, back);
    this.basis.makeBasis(right, up, back);
    this.targetQ.setFromRotationMatrix(this.basis);
    this.pivot.quaternion.slerp(this.targetQ, 1 - Math.exp(-dt * 14));

    // Beina: annenhver gruppe løfter seg og svinger fram
    const moving = Math.min(1, this.speed / SPIDER.walk);
    this.gait += dt * (6 + this.speed * 3.2);
    const crouch = this.state === 'crouch' ? 1 : 0;
    const curl = this.dead ? Math.min(1, this.deadT / 0.3) : 0;
    const air = this.state === 'air' && !this.dead ? 1 : 0;
    for (const l of this.legs) {
      const p = this.gait + l.phase;
      const swing = Math.sin(p) * 0.3 * moving;
      const lift = Math.max(0, Math.cos(p)) * 0.4 * moving;
      l.hip.rotation.y = l.base + swing;
      // Dukker seg: knærne opp; hopper: beina strekkes fram; død: krøllet sammen
      l.thigh.rotation.z = THIGH_UP + lift + crouch * 0.35 - air * 0.3 + curl * 0.6;
      l.knee.rotation.z = KNEE + crouch * -0.25 + air * 0.5 - curl * 0.7;
    }
    this.model.position.y = 0.02 - crouch * 0.12 + Math.abs(Math.sin(this.gait)) * 0.03 * moving + (this.size - 1) * 0.1;
    // Kroppen vugger litt fra side til side i takt med beina, og bakkroppen dupper
    this.model.rotation.z = Math.sin(this.gait) * 0.07 * moving;
    this.model.rotation.x = Math.sin(this.gait * 2) * 0.03 * moving - crouch * 0.18;

    // Små klikk fra beina
    this.skitterT -= dt;
    if (!this.dead && this.speed > 0.8 && this.skitterT <= 0) {
      this.skitterT = 0.22 - Math.min(0.1, this.speed * 0.015);
      const c = this.body.translation();
      this.sounds.skitter(c.x, c.y, c.z, Math.min(1, this.speed / SPIDER.run));
    }
    // Til slutt krymper den bort
    if (this.dead) {
      const left = this.linger - this.deadT;
      this.shrink = THREE.MathUtils.clamp(left / 0.4, 0.01, 1);
      this.model.scale.setScalar(this.shrink * this.size);
    }
  }
}
