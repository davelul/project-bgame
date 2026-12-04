/**
 * Skogtrollet: et stort, mosegrodd og litt dumt troll med rotskjegg og never
 * som kampesteiner. Det tusler rundt i skogen, men ser det deg, brøler det og
 * tramper etter deg. Når det er nært nok, løfter det begge nevene høyt (da
 * har du litt tid til å hoppe unna) og slår dem i bakken.
 *
 * Det er tregt og seigt, og et dytt flytter det bare litt. Dør det, blir
 * det til stein, slik troll gjør: det stivner fra hender og føtter og opp,
 * sprekker, og knuses til en steinhaug.
 *
 * Kroppen er en fysikk-kapsel uten rotasjon. Gange er en fart vi gir den.
 * Utseendet og bevegelsene er skogstrollet i forestTroll/ (alle troll deler
 * den samme formen, se `forestTrollModel`).
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { TrollSounds } from '../audio/TrollSounds';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { GROUP, groups } from '../physics/groups';
import { DrivenTroll } from './forestTroll/DrivenTroll';
import { DEATH } from './forestTroll/ForestTroll';
import { forestTrollModel } from './forestTroll/TrollModel';
import { Monster, type MonsterWorld } from './Monster';
import { slamHits, steer, TROLL, TROLL_SENSES, turnToward } from './monsterMath';
import { CHUNK, PUFF, type Strokes } from './spiderBoss/strokes';

/** Hudtoner: mosegrønn, gråblå og jordbrun. */
export const TROLL_SKINS = ['#7f9a5a', '#7d8f8c', '#9a8660'];

/** Fra midten av kapselen ned til føttene. */
const FEET = TROLL.halfHeight + TROLL.radius;
const DUST = new THREE.Color('#c9b894');
const DUST_EDGE = new THREE.Color('#6b5a40');
const SOIL = new THREE.Color('#6d5438');
const SOIL_EDGE = new THREE.Color('#2e2118');
const WHITE = new THREE.Color('#ffffff');

/** Trollet finnes i to størrelser: et litt mindre og et stort og tungt. */
export type TrollLook = 'thin' | 'big';
/** Hvor mye større enn modellen trollet er i verden. */
const SIZE: Record<TrollLook, number> = { thin: 1.95, big: 2.25 };

const _flatQ = new THREE.Quaternion();
const _flatAxis = new THREE.Vector3();

export class Troll extends Monster {
  readonly kind = 'troll' as const;
  readonly radius = TROLL.radius;
  /** Statuen knuses etter 2,4 s, og steinhaugen blir liggende til den har sunket ned i jorda. */
  readonly linger = DEATH.end - 0.4;
  readonly gore = 'stone';
  readonly cutDamage = TROLL.cutDamage;
  readonly pushResist = TROLL.pushResist;
  readonly collider: RAPIER.Collider;
  /** Steinhaugen når det knuses (i verdens rom). */
  readonly fx: THREE.Group;
  private readonly ray: RAPIER.Ray;
  private readonly pivot = new THREE.Group();
  /** Kroppen: modellen, skjelettet og animasjonen. */
  readonly troll: DrivenTroll;
  /** Hvilket slag troll dette er. */
  readonly look: TrollLook;
  private yaw: number;
  private heading: number;
  private side: 1 | -1 = 1;
  private probeT = 0;
  private wanderTo = new THREE.Vector3();
  private idleT = 0;
  private phase: 'none' | 'windup' | 'recover' = 'none';
  private phaseT = 0;
  private prevMode = this.mode;
  private roarT = 0;
  private hurtT = 0;
  private walk = 0;
  private petrified = false;
  private broken = false;
  /** Knust flatt mot bakken av Gravity Crush: ligger på magen når det forsteines. */
  private prone = false;
  private readonly hitFrom = new THREE.Vector3();

  constructor(
    physics: PhysicsWorld,
    readonly skin: string,
    at: THREE.Vector3,
    private readonly sounds: TrollSounds,
    rng: () => number,
    /** Tegnet støv og jord (deles av alle troll, eies av Monsters). */
    private readonly strokes: Strokes | null = null,
  ) {
    const R = physics.rapier;
    const body = physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(at.x, at.y + FEET + 0.05, at.z)
        .lockRotations()
        .setLinearDamping(0.6)
        .setGravityScale(1.4)
        .setCcdEnabled(true),
    );
    super(body, TROLL.hp, TROLL_SENSES);
    this.collider = physics.world.createCollider(
      R.ColliderDesc.capsule(TROLL.halfHeight, TROLL.radius).setDensity(60).setFriction(0.5).setRestitution(0).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)),
      body,
    );
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.yaw = rng() * Math.PI * 2;
    this.heading = this.yaw;
    this.wanderTo.copy(at);
    this.idleT = rng() * 2;
    this.look = rng() < 0.5 ? 'thin' : 'big';

    const model = forestTrollModel();
    // Hudtonen ganges forsiktig inn, så trollene ikke er helt like
    const tone = new THREE.Color(skin);
    tone.multiplyScalar(1 / Math.max(tone.r, tone.g, tone.b)).lerp(WHITE, 0.45);
    model.bodyMaterial.color.copy(tone);
    this.troll = new DrivenTroll(model, SIZE[this.look]);
    this.troll.walkT = rng() * 4;
    this.fx = this.troll.debris.group;
    this.pivot.position.y = -FEET;
    this.pivot.rotation.y = this.yaw;
    this.pivot.add(this.troll.group);
    this.root.add(this.pivot);
    this.root.name = 'troll';
    physics.link(body, this.root);
  }

  protected barHeight(): number {
    return this.look === 'thin' ? 2.0 : 2.4;
  }

  private grounded(w: MonsterWorld): boolean {
    const c = this.body.translation();
    this.ray.origin = { x: c.x, y: c.y, z: c.z };
    this.ray.dir = { x: 0, y: -1, z: 0 };
    return !!w.physics.world.castRay(this.ray, FEET + 0.25, true, undefined, undefined, this.collider, this.body);
  }

  /** Står det noe i veien (tre, stein, hus) i retning `a`? */
  private blocked(w: MonsterWorld, a: number): boolean {
    const c = this.body.translation();
    const dx = -Math.sin(a);
    const dz = -Math.cos(a);
    const y = c.y - FEET + 0.9;
    this.ray.origin = { x: c.x, y, z: c.z };
    this.ray.dir = { x: dx, y: 0, z: dz };
    const filter = groups(GROUP.MONSTER, 0xffff & ~(GROUP.PLAYER | GROUP.DEBRIS | GROUP.MONSTER | GROUP.RAGDOLL));
    // Løse ting (tønner, kasser) dytter det bare bort
    const hit = w.physics.world.castRay(this.ray, TROLL.radius + 1.6, true, w.physics.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, filter, this.collider, this.body);
    if (!hit) return false;
    // Bare bakken som går oppover? Det går fint.
    const hx = c.x + dx * hit.timeOfImpact;
    const hz = c.z + dz * hit.timeOfImpact;
    return y - w.groundAt(hx, hz) > 0.45;
  }

  protected think(dt: number, w: MonsterWorld): void {
    const b = this.body;
    const c = b.translation();
    const v = b.linvel();
    this.roarT -= dt;
    this.hurtT -= dt;
    // Har nettopp sett deg: brøler
    if (this.prevMode === 'wander' && this.mode !== 'wander' && this.roarT <= 0) {
      this.sounds.roar(c.x, c.y + 1, c.z);
      this.roarT = 9;
    }
    this.prevMode = this.mode;

    const dx = w.player.x - c.x;
    const dz = w.player.z - c.z;
    const toPlayer = Math.atan2(-dx, -dz);
    let speed = 0;

    if (this.phase === 'windup') {
      // Klubba er oppe: sikter sakte mot deg, og slår når tiden er ute
      this.yaw = turnToward(this.yaw, toPlayer, TROLL.aimTurn * dt);
      this.phaseT -= dt;
      if (this.phaseT <= 0) {
        this.slam(w);
        this.phase = 'recover';
        this.phaseT = TROLL.recover;
      }
    } else if (this.phase === 'recover') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) this.phase = 'none';
    } else if (this.mode === 'attack' && this.attackT <= 0) {
      this.phase = 'windup';
      this.phaseT = TROLL.windup;
      this.attackT = TROLL.cooldown + TROLL.windup;
      this.sounds.windup(c.x, c.y + 1, c.z);
    } else if (this.mode === 'attack') {
      // For nær til å gå, men klubba er ikke klar: snur seg mot deg
      this.yaw = turnToward(this.yaw, toPlayer, TROLL.turn * dt);
    } else {
      let want: number;
      if (this.mode === 'chase') {
        want = toPlayer;
        speed = TROLL.run;
      } else {
        // Tusler hit og dit, og står og glor innimellom
        const wx = this.wanderTo.x - c.x;
        const wz = this.wanderTo.z - c.z;
        if (Math.hypot(wx, wz) < 1.5) {
          this.idleT = 1.5 + w.rng() * 3;
          const a = w.rng() * Math.PI * 2;
          this.wanderTo.set(c.x + Math.cos(a) * 9, 0, c.z + Math.sin(a) * 9);
        }
        want = Math.atan2(-wx, -wz);
        this.idleT -= dt;
        speed = this.idleT > 0 ? 0 : TROLL.walk;
      }
      // Rundt trær og steiner
      this.probeT -= dt;
      if (speed > 0 && this.probeT <= 0) {
        this.probeT = 0.25;
        const h = steer(want, this.side, (a) => this.blocked(w, a));
        if (h === null) {
          this.heading = want + Math.PI * 0.5 * this.side;
          this.side = -this.side as 1 | -1;
          if (this.mode === 'wander') this.wanderTo.set(c.x, 0, c.z);
        } else {
          if (h !== want) this.side = Math.sign(Math.sin(h - want)) >= 0 ? 1 : -1;
          this.heading = h;
        }
      }
      if (speed > 0) this.yaw = turnToward(this.yaw, this.heading, TROLL.turn * dt);
      // Går bare dit det ser
      const ahead = Math.cos(this.heading - this.yaw);
      speed *= Math.max(0, ahead);
    }

    // Gange: farten glir mot målet, så dytt fra magi får virke en stund
    const fx = -Math.sin(this.yaw) * speed;
    const fz = -Math.cos(this.yaw) * speed;
    if (this.grounded(w)) {
      const k = Math.min(1, dt * 5);
      b.setLinvel({ x: v.x + (fx - v.x) * k, y: v.y, z: v.z + (fz - v.z) * k }, true);
    }
    this.walk = Math.hypot(v.x, v.z);
  }

  /** Nevene i bakken: skader deg hvis du står foran, og virvler opp støv. */
  private slam(w: MonsterWorld): void {
    const c = this.body.translation();
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const px = c.x + fx * 2;
    const pz = c.z + fz * 2;
    const py = w.groundAt(px, pz);
    this.sounds.slam(px, py, pz);
    w.shake(0.55, px, pz);
    // Tegnede støvskyer i en ring, og jordklumper som sprutes opp
    const s = this.strokes;
    if (s) {
      const r = w.rng;
      const start = r() * Math.PI * 2;
      for (let i = 0; i < 11; i++) {
        const a = start + (i / 11) * Math.PI * 2 + (r() - 0.5) * 0.4;
        const sp = 4 + r() * 4;
        s.spawn({ x: px + Math.cos(a) * 0.4, y: py + 0.35, z: pz + Math.sin(a) * 0.4, vx: Math.cos(a) * sp, vy: 0.8 + r() * 2, vz: Math.sin(a) * sp, drag: 3.2, life: 0.6 + r() * 0.4, size: 0.55 + r() * 0.35, grow: 1.1 + r() * 0.7, color: DUST, edge: DUST_EDGE, shape: PUFF, rot: (r() - 0.5) * 1.2, erode: true });
      }
      for (let i = 0; i < 12; i++) {
        const a = r() * Math.PI * 2;
        const sp = 1.5 + r() * 4.5;
        s.spawn({ x: px, y: py + 0.2, z: pz, vx: Math.cos(a) * sp, vy: 4.5 + r() * 6, vz: Math.sin(a) * sp, gravity: 22, life: 0.6 + r() * 0.4, size: 0.18 + r() * 0.22, color: SOIL, edge: SOIL_EDGE, shape: CHUNK, rot: r() * 6, spin: (r() - 0.5) * 16 });
      }
    }
    // Treffer det deg?
    const dx = w.player.x - c.x;
    const dz = w.player.z - c.z;
    const d = Math.hypot(dx, dz) || 1;
    const facing = (dx * fx + dz * fz) / d;
    if (w.playerAlive && slamHits(this.distanceToPlayer(w), facing)) {
      w.hurtPlayer(TROLL.smash, this.hitFrom.set(c.x, c.y, c.z));
      w.knockPlayer((dx / d) * TROLL.knock, (dz / d) * TROLL.knock);
    }
  }

  protected onHurt(): void {
    if (this.hurtT > 0) return;
    this.hurtT = 0.35;
    const c = this.body.translation();
    this.sounds.hurt(c.x, c.y + 1, c.z);
    // Den som slår, blir lagt merke til
    if (this.mode === 'wander') this.mode = 'chase';
  }

  /** Kløyves det, er det som stein: forsteinet i samme øyeblikk, så halvdelene er to steinblokker. */
  prepareCleave(): void {
    super.prepareCleave();
    const u = this.troll.model.uniforms;
    u.petrify.value = 1;
    u.crack.value = 0.6;
    u.flash.value = 0;
  }

  /** Gravity Crush smalt det i bakken: det blir liggende på magen der det landet. */
  flatten(): void {
    if (this.prone) return;
    this.prone = true;
    const yaw = this.pivot.rotation.y;
    // Vipper kroppen fram, om aksen på tvers av dit det ser
    _flatQ.setFromAxisAngle(_flatAxis.set(Math.cos(yaw), 0, -Math.sin(yaw)), Math.PI / 2);
    this.body.setRotation({ x: _flatQ.x, y: _flatQ.y, z: _flatQ.z, w: _flatQ.w }, true);
    const c = this.body.translation();
    this.body.setTranslation({ x: c.x, y: c.y - FEET + TROLL.radius + 0.05, z: c.z }, true);
  }

  protected dying(dt: number, w: MonsterWorld): void {
    const c = this.body.translation();
    if (!this.petrified) {
      this.petrified = true;
      this.troll.die();
      this.sounds.petrify(c.x, c.y + 1, c.z);
    }
    // Statuen er knust: steinhaugen stopper ingen
    if (!this.broken && this.troll.broken) {
      this.broken = true;
      this.sounds.crumble(c.x, c.y, c.z);
      w.shake(0.3, c.x, c.z);
      this.collider.setEnabled(false);
      this.body.setGravityScale(0, false);
      this.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      return;
    }
    if (this.broken) return;
    // Står stille som en statue
    const v = this.body.linvel();
    if (this.grounded(w)) this.body.setLinvel({ x: v.x * Math.exp(-dt * 6), y: v.y, z: v.z * Math.exp(-dt * 6) }, true);
  }

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    const troll = this.troll;
    const c = this.body.translation();
    if (!this.dead) {
      // Gangen: skrittene følger farten, så føttene ikke sklir
      troll.walkK = Math.min(1, this.walk / (TROLL.walk * 0.8));
      // Når det jager, tar det lengre steg i tillegg til raskere
      const hurry = Math.min(1, Math.max(0, (this.walk - TROLL.walk) / (TROLL.run - TROLL.walk)));
      troll.hurry += (hurry - troll.hurry) * Math.min(1, dt * 4);
      const before = troll.walkT;
      troll.walkT += (dt * this.walk) / troll.pace;
      if (troll.stepped(before) !== 0 && this.walk > 0.5 && this.phase === 'none') this.sounds.step(c.x, c.y - FEET, c.z);
      troll.setPhase(this.phase);
      troll.phaseK = this.phase === 'windup' ? 1 - this.phaseT / TROLL.windup : this.phase === 'recover' ? 1 - this.phaseT / TROLL.recover : 0;
      // Snur seg
      let dy = this.yaw - this.pivot.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.pivot.rotation.y += dy * Math.min(1, dt * 10);
    }
    troll.groundY = c.y - (this.prone ? TROLL.radius : FEET);
    troll.model.uniforms.flash.value = this.flashT / 0.18;
    this.root.updateWorldMatrix(true, false);
    troll.update(dt);
  }

  dispose(): void {
    super.dispose();
    this.troll.model.disposeMaterials();
    this.troll.debris.dispose();
  }
}
