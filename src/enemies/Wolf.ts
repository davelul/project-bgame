/**
 * Ulven: en stor gråsvart ulv med runehalsbånd og et sverd i kjeften. Langt
 * unna traver den etter deg. Når den nærmer seg, senker den seg i jaktstilling
 * og lister seg det siste stykket, lavt og sakte, med blikket låst på deg.
 *
 * Angrepene er ikke bestemt ennå. Foreløpig blir den stående et par meter
 * unna i jaktstilling og stirre (og knurre innimellom), og den finnes bare i
 * sandkassen (testpanelet, F9). Den tåler magi som andre monstre: tar skade,
 * kan kløyves av Dimensjonskuttet og brenner i ild. Dør den, løses den opp
 * (en foreløpig død, til den også er bestemt).
 *
 * Kroppen er en fysikk-kapsel uten rotasjon. Gange er en fart vi gir den, og
 * skrittene følger farten den faktisk har (se WolfFigure).
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { GROUP, groups } from '../physics/groups';
import { WolfFigure } from './wolf/WolfFigure';
import { WOLF_FAR, type WolfAsset } from './wolf/WolfModel';
import { gaitSpeed, WALK, type LegName } from './wolf/wolfMath';
import { stepDust } from './leshy/stepDust';
import { Monster, type MonsterWorld } from './Monster';
import { steer, turnToward, WOLF, WOLF_SENSES } from './monsterMath';
import type { Strokes } from './spiderBoss/strokes';

/** Fra midten av kapselen ned til føttene. */
const FEET = WOLF.halfHeight + WOLF.radius;
/** Så lenge bruker den på å løses opp når den dør (s). */
const FADE = 1.5;
/** Farten når den rusler rundt uten å ha sett deg (m/s). */
const STROLL = gaitSpeed(WALK) * WOLF.size * 0.9;

/**
 * Hvor den ser etter hindringer: [høyde over føttene, hvor høyt over bakken
 * treffet må være for å telle som en hindring og ikke bare en bakke] (m).
 */
const PROBES: readonly [number, number][] = [
  [0.7, 0.4],
  [0.3, 0.2],
];

const _foot = new THREE.Vector3();
const _at = new THREE.Vector3();
const _eye = new THREE.Vector3();

export class Wolf extends Monster {
  readonly kind = 'wolf' as const;
  readonly radius = WOLF.radius;
  readonly linger = FADE;
  readonly gore = 'blood';
  readonly pushResist = WOLF.pushResist;
  readonly collider: RAPIER.Collider;
  /** Kroppen: modellen, skjelettet og animasjonen. */
  readonly figure: WolfFigure;
  private readonly ray: RAPIER.Ray;
  private readonly pivot = new THREE.Group();
  private yaw: number;
  private heading: number;
  private side: 1 | -1 = 1;
  private probeT = 0;
  private wanderTo = new THREE.Vector3();
  private idleT = 0;
  /** Traver den (langt unna), eller lister den seg på jakt? */
  private trotting = true;
  /** Hvor lenge til neste knurr (s). */
  private snarlT = 3;
  private speed = 0;
  /** Hvor lenge den har stått og stanget i noe, og hvor lenge den går til siden for å komme rundt (s). */
  private stuckT = 0;
  private dodgeT = 0;
  /** Farten den vil ha akkurat nå (x, z i verden). */
  private readonly drive = new THREE.Vector2();
  private braked = false;
  /** Stegene siden sist (de høres og støver i neste fysikksteg, der verden er kjent). */
  private readonly steps: { leg: LegName; weight: number }[] = [];

  constructor(
    private readonly physics: PhysicsWorld,
    asset: WolfAsset,
    at: THREE.Vector3,
    rng: () => number,
    /** Tegnet støv (deles av alle monstre, eies av Monsters). */
    private readonly strokes: Strokes | null = null,
  ) {
    const R = physics.rapier;
    const body = physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(at.x, at.y + FEET + 0.05, at.z)
        .lockRotations()
        .setGravityScale(1.4)
        .setCcdEnabled(true),
    );
    super(body, WOLF.hp, WOLF_SENSES);
    this.collider = physics.world.createCollider(
      // Uten friksjon mens den går (se `brake`)
      R.ColliderDesc.capsule(WOLF.halfHeight, WOLF.radius).setDensity(60).setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(0).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)),
      body,
    );
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.yaw = rng() * Math.PI * 2;
    this.heading = this.yaw;
    this.wanderTo.copy(at);
    this.idleT = 1 + rng() * 2;

    this.figure = new WolfFigure(asset, WOLF.size);
    this.figure.stride = rng() * 4;
    this.figure.time = rng() * 20;
    this.figure.settle();
    this.figure.onStep = (leg, weight) => this.steps.push({ leg, weight });
    this.pivot.position.y = -FEET;
    this.pivot.rotation.y = this.yaw;
    this.pivot.add(this.figure.group);
    this.root.add(this.pivot);
    this.root.name = 'wolf';
    physics.link(body, this.root);
  }

  protected barHeight(): number {
    return 1.15;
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
    const filter = groups(GROUP.MONSTER, 0xffff & ~(GROUP.PLAYER | GROUP.DEBRIS | GROUP.MONSTER | GROUP.RAGDOLL));
    // Ser i brysthøyde (trær, vegger) og i knehøyde (steiner og stubber den ellers går rett på)
    for (const [height, clear] of PROBES) {
      const y = c.y - FEET + height;
      this.ray.origin = { x: c.x, y, z: c.z };
      this.ray.dir = { x: dx, y: 0, z: dz };
      // Løse ting (tønner, kasser) dytter den bare bort
      const hit = w.physics.world.castRay(this.ray, WOLF.radius + 1.6, true, w.physics.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, filter, this.collider, this.body);
      if (!hit) continue;
      // Bare bakken som går oppover? Det går fint.
      const hx = c.x + dx * hit.timeOfImpact;
      const hz = c.z + dz * hit.timeOfImpact;
      if (y - w.groundAt(hx, hz) > clear) return true;
    }
    return false;
  }

  protected think(dt: number, w: MonsterWorld, dist: number): void {
    const b = this.body;
    const c = b.translation();
    const v = b.linvel();
    this.footfalls(w);

    const dx = w.player.x - c.x;
    const dz = w.player.z - c.z;
    const toPlayer = Math.atan2(-dx, -dz);
    let speed = 0;

    if (this.mode === 'attack') {
      // Ingen angrep ennå: den blir stående lavt, snur seg etter deg og knurrer innimellom
      this.trotting = false;
      this.yaw = turnToward(this.yaw, toPlayer, WOLF.turn * dt);
      this.snarlT -= dt;
      if (this.snarlT <= 0) {
        this.snarlT = 4 + w.rng() * 5;
        this.figure.snarl();
      }
    } else {
      let want: number;
      if (this.mode === 'chase') {
        // Langt unna traver den, og den lister seg når den nærmer seg
        if (dist > WOLF.trotFrom) this.trotting = true;
        else if (dist < WOLF.stalkAt) this.trotting = false;
        want = toPlayer;
        speed = this.trotting ? WOLF.trot : WOLF.stalk;
      } else {
        // Rusler rundt i skogen, og står og lytter innimellom
        this.trotting = false;
        const wx = this.wanderTo.x - c.x;
        const wz = this.wanderTo.z - c.z;
        if (Math.hypot(wx, wz) < 1.5) {
          this.idleT = 2.5 + w.rng() * 4;
          const a = w.rng() * Math.PI * 2;
          this.wanderTo.set(c.x + Math.cos(a) * 8, 0, c.z + Math.sin(a) * 8);
        }
        want = Math.atan2(-wx, -wz);
        this.idleT -= dt;
        speed = this.idleT > 0 ? 0 : STROLL;
      }
      // Rundt trær og steiner
      this.probeT -= dt;
      this.dodgeT -= dt;
      if (this.dodgeT > 0) {
        // Sto fast i noe den ikke så: går til siden en liten stund
        this.heading = want + 1.4 * this.side;
      } else if (speed > 0 && this.probeT <= 0) {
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
      if (speed > 0) this.yaw = turnToward(this.yaw, this.heading, WOLF.turn * dt);
      // Går bare dit den ser
      speed *= Math.max(0, Math.cos(this.heading - this.yaw));
      // Vil fram, men kommer ingen vei?
      this.stuckT = speed > 0.2 && this.speed < 0.08 ? this.stuckT + dt : 0;
      if (this.stuckT > 0.8) {
        this.stuckT = 0;
        this.dodgeT = 1.6;
        this.side = -this.side as 1 | -1;
      }
    }

    // På jakt: lav og listende. Ellers oppreist.
    this.figure.hunting = this.mode !== 'wander' && !this.trotting ? 1 : 0;
    // Blikket er låst på deg (omtrent i brysthøyde)
    this.figure.lookAt(this.mode === 'wander' ? null : _eye.set(w.player.x, w.player.y + 1.2, w.player.z));

    // Farten den vil ha, glir mot målet (kvikkere enn de tunge monstrene)
    const k = Math.min(1, dt * 3.5);
    this.drive.x += (-Math.sin(this.yaw) * speed - this.drive.x) * k;
    this.drive.y += (-Math.cos(this.yaw) * speed - this.drive.y) * k;
    this.brake(this.drive.lengthSq() < 0.05 * 0.05);
    if (this.grounded(w)) {
      // Kroppen følger den farten tett, så bakker og dytt ikke tar den ut av takten
      const hold = Math.min(1, dt * 10);
      b.setLinvel({ x: v.x + (this.drive.x - v.x) * hold, y: v.y, z: v.z + (this.drive.y - v.z) * hold }, true);
    }
    this.speed = Math.hypot(v.x, v.z);
  }

  /**
   * Når den går, har kapselen ingen friksjon (farten styres helt herfra, så
   * den holder nøyaktig gang- og løpsfarten). Når den står, får den friksjon,
   * så den ikke sklir nedover bakker.
   */
  private brake(on: boolean): void {
    if (on === this.braked) return;
    this.braked = on;
    const rule = this.physics.rapier.CoefficientCombineRule;
    this.collider.setFriction(on ? 1.2 : 0);
    this.collider.setFrictionCombineRule(on ? rule.Max : rule.Min);
  }

  /** Stegene siden sist: når den traver, støver det litt rundt potene. Når den lister seg, høres og synes ingenting. */
  private footfalls(w: MonsterWorld): void {
    if (!this.steps.length) return;
    const ground = this.body.translation().y - FEET;
    for (const s of this.steps) {
      if (s.weight < 0.7 || !this.strokes) continue;
      stepDust(this.strokes, this.figure.pawWorld(s.leg, _foot), ground, 0.25, 0.5 * this.figure.scale, w.rng);
    }
    this.steps.length = 0;
  }

  protected onHurt(): void {
    // Den som slår, blir lagt merke til
    if (this.mode === 'wander') this.mode = 'chase';
  }

  protected dying(dt: number, w: MonsterWorld): void {
    // Står stille mens den løses opp
    this.brake(true);
    const v = this.body.linvel();
    if (this.grounded(w)) this.body.setLinvel({ x: v.x * Math.exp(-dt * 6), y: v.y, z: v.z * Math.exp(-dt * 6) }, true);
  }

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    const fig = this.figure;
    const u = fig.body.uniforms;
    if (this.dead) {
      // Løses opp
      u.fade.value = Math.min(1, this.deadT / (FADE - 0.1));
      fig.body.contour = false;
      fig.body.pupilsShown = false;
    } else {
      // Snur seg
      let dy = this.yaw - this.pivot.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.pivot.rotation.y += dy * Math.min(1, dt * 8);
    }
    this.root.updateWorldMatrix(true, false);
    const far = camera.getWorldPosition(_at).distanceTo(this.root.position) > WOLF_FAR;
    // Langt unna tegnes den uten kontur, og hale og lenke står stille
    fig.jiggle = !far;
    fig.update(dt, this.dead ? 0 : this.speed);
    u.flash.value = this.flashT / 0.18;
    fig.body.distant = far;
  }

  dispose(): void {
    super.dispose();
    this.figure.dispose();
  }
}
