/**
 * Skogtrollet: et stort, lodent og litt dumt troll med nese som en potet og
 * en klubbe av en trestamme. Det tusler rundt i skogen, men ser det deg,
 * brøler det og tramper etter deg. Når det er nært nok, løfter det klubba
 * høyt (da har du litt tid til å hoppe unna) og slår den i bakken.
 *
 * Det er tregt og seigt, og et dytt flytter det bare litt. Dør det, blir
 * det til stein, slik troll gjør, og smuldrer opp etter en stund.
 *
 * Kroppen er en fysikk-kapsel uten rotasjon. Gange er en fart vi gir den.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { TrollSounds } from '../audio/TrollSounds';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { GROUP, groups } from '../physics/groups';
import { addOutline } from '../world/painted/outline';
import { solidPaint } from '../world/painted/paint';
import { Monster, type MonsterWorld } from './Monster';
import { slamHits, steer, TROLL, TROLL_SENSES, turnToward } from './monsterMath';

/** Hudfarger: mosegrønn, gråblå og jordbrun. */
export const TROLL_SKINS = ['#7f9a5a', '#7d8f8c', '#9a8660'];

const STONE = new THREE.Color('#8f8d86');
/** Fra midten av kapselen ned til føttene. */
const FEET = TROLL.halfHeight + TROLL.radius;

// Delt form (geometri), egne materialer per troll (de blir til stein hver for seg)
const ball = new THREE.SphereGeometry(1, 16, 12);
const smallBall = new THREE.SphereGeometry(1, 8, 6);
const thighGeo = new THREE.CylinderGeometry(0.24, 0.21, 0.4, 10, 1, true).translate(0, -0.2, 0);
const shinGeo = new THREE.CylinderGeometry(0.2, 0.24, 0.38, 10, 1, true).translate(0, -0.19, 0);
const upperArmGeo = new THREE.CylinderGeometry(0.19, 0.17, 0.62, 10, 1, true);
const foreArmGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.6, 10, 1, true);
const clothGeo = (() => {
  const g = new THREE.CylinderGeometry(0.66, 0.84, 0.5, 14, 2, true);
  const p = g.getAttribute('position');
  // Fillete kant nederst
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.2) p.setY(i, p.getY(i) + Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 7) * 0.07);
  g.computeVertexNormals();
  return g;
})();
const clubGeo = (() => {
  const g = new THREE.CylinderGeometry(0.24, 0.1, 1.4, 10, 6);
  const p = g.getAttribute('position');
  // Knortete: stammen bulker ut her og der
  for (let i = 0; i < p.count; i++) {
    const k = 1 + Math.sin(p.getY(i) * 9 + Math.atan2(p.getZ(i), p.getX(i)) * 2) * 0.1;
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
})();
const coneGeo = new THREE.ConeGeometry(1, 1, 8);

/** Trollet finnes i to slag: langt og tynt med lang nese, eller stort og bredt med kort nese. */
export type TrollLook = 'thin' | 'big';

type Phase = 'none' | 'windup' | 'recover';

export class Troll extends Monster {
  readonly kind = 'troll' as const;
  readonly radius = TROLL.radius;
  readonly linger = TROLL.linger;
  readonly cutDamage = TROLL.cutDamage;
  readonly pushResist = TROLL.pushResist;
  readonly collider: RAPIER.Collider;
  private readonly ray: RAPIER.Ray;
  private readonly pivot = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly knees: THREE.Group[] = [];
  private readonly tail = new THREE.Group();
  private belly!: THREE.Mesh;
  /** Hvilket slag troll dette er. */
  readonly look: TrollLook;
  private readonly arms: THREE.Group[] = [];
  private readonly club = new THREE.Group();
  /** Fargen hvert materiale hadde før det ble til stein. */
  private readonly colors: THREE.Color[] = [];
  private yaw: number;
  private heading: number;
  private side: 1 | -1 = 1;
  private probeT = 0;
  private wanderTo = new THREE.Vector3();
  private idleT = 0;
  private phase: Phase = 'none';
  private phaseT = 0;
  private prevMode = this.mode;
  private roarT = 0;
  private hurtT = 0;
  private walk = 0;
  private stride = 0;
  private lastStep = 0;
  /** Armene og klubba glir mot disse vinklene. */
  private aimR = 0.15;
  private aimL = 0.1;
  private clubTilt = 1.1;
  private lean = 0;
  private stoneK = 0;
  private petrified = false;

  constructor(
    physics: PhysicsWorld,
    readonly skin: string,
    at: THREE.Vector3,
    private readonly sounds: TrollSounds,
    rng: () => number,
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
    this.build(new THREE.Color(skin));
    this.root.name = 'troll';
    physics.link(body, this.root);
  }

  private mat(color: THREE.ColorRepresentation, look: { gloss?: number; side?: THREE.Side } = {}, glow = 0): THREE.MeshLambertMaterial {
    const m = solidPaint(color, { rim: 0.3, wrap: 0.5, shade: 0.48, gloss: look.gloss ?? 0 }, { emissive: color, emissiveIntensity: glow, side: look.side ?? THREE.FrontSide });
    m.userData.glow = glow;
    this.materials.push(m);
    this.colors.push(m.color.clone());
    return m;
  }

  private part(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, outline = false): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    // Konturen er like tykk uansett hvor mye delen er strukket
    if (outline) addOutline(m, 0.035 / Math.min(sx, sy, sz));
    parent.add(m);
    return m;
  }

  /** Bygger trollet. Føttene er i y = 0 i `pivot`, og fram er -z. */
  private build(skinCol: THREE.Color): void {
    const thin = this.look === 'thin';
    const skin = this.mat(skinCol);
    const belly = this.mat(skinCol.clone().lerp(new THREE.Color('#e8d9a8'), 0.35));
    const dark = this.mat(skinCol.clone().multiplyScalar(0.7));
    const nose = this.mat(skinCol.clone().lerp(new THREE.Color('#c47a5a'), 0.5));
    const moss = this.mat('#5f8f3c');
    const cloth = this.mat('#7a5232', { side: THREE.DoubleSide });
    const wood = this.mat('#7a5433');
    const bone = this.mat('#efe6cf', { gloss: 0.4 });
    const eye = this.mat('#ffd76a', { gloss: 0.8 }, 0.55);
    const pupil = this.mat('#1d1510');
    const hair = this.mat('#4a4038');
    const cap = this.mat('#d9543f');

    this.pivot.position.y = -FEET;
    // Det tynne trollet er høyt og smalt, det store er bredt og tungt
    this.pivot.scale.set(thin ? 0.84 : 1.1, thin ? 1.12 : 0.98, thin ? 0.84 : 1.1);
    this.root.add(this.pivot);

    // Bein: korte og tjukke, med kne som bøyer seg og store, flate føtter med tær
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.38, 0.86, 0.05);
      this.part(ball, skin, hip, 0, 0, 0, 0.26);
      this.part(thighGeo, skin, hip, 0, 0, 0, 1, 1, 1, true);
      const knee = new THREE.Group();
      knee.position.y = -0.4;
      this.part(ball, skin, knee, 0, 0, 0, 0.225);
      this.part(shinGeo, skin, knee, 0, 0, 0, 1, 1, 1, true);
      this.part(ball, dark, knee, 0, -0.38, -0.1, 0.27, 0.15, 0.38, true);
      for (const t of [-1, 0, 1]) this.part(smallBall, dark, knee, t * 0.15, -0.41, -0.43, 0.085, 0.07, 0.1);
      hip.add(knee);
      this.pivot.add(hip);
      this.legs.push(hip);
      this.knees.push(knee);
    }

    // Kroppen lener seg framover, med magen ut
    this.torso.position.y = 0.95;
    this.pivot.add(this.torso);
    const cloth1 = this.part(clothGeo, cloth, this.torso, 0, 0.0, 0, 1);
    cloth1.castShadow = false;
    const chest = this.part(ball, skin, this.torso, 0, 0.68, 0, 0.84, 0.8, 0.7, true);
    chest.rotation.x = -0.3;
    this.belly = this.part(ball, belly, this.torso, 0, 0.44, -0.3, thin ? 0.5 : 0.66, thin ? 0.46 : 0.58, thin ? 0.4 : 0.52, true);
    this.part(smallBall, dark, this.torso, 0, 0.36, thin ? -0.69 : -0.8, 0.04);
    // Pukkelrygg med mose, og et par små sopper som har slått rot
    this.part(ball, skin, this.torso, 0, 1.08, 0.2, 0.74, 0.42, 0.5, true);
    this.part(ball, moss, this.torso, -0.42, 1.36, 0.25, 0.3, 0.13, 0.26);
    this.part(ball, moss, this.torso, 0.3, 1.4, 0.38, 0.24, 0.11, 0.22);
    this.part(ball, moss, this.torso, 0, 1.0, 0.62, 0.34, 0.3, 0.12);
    for (const [x, y, z, k] of [[-0.5, 1.5, 0.2, 1], [0.36, 1.52, 0.4, 0.75]] as const) {
      this.part(smallBall, bone, this.torso, x, y, z, 0.03 * k, 0.07 * k, 0.03 * k);
      this.part(smallBall, cap, this.torso, x, y + 0.07 * k, z, 0.075 * k, 0.045 * k, 0.075 * k);
    }

    // Halen: en lang, tynn hale med dusk, som alle troll har
    this.tail.position.set(0, 0.12, 0.56);
    this.torso.add(this.tail);
    let link: THREE.Object3D = this.tail;
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 0 : -0.02, i === 0 ? 0 : 0.17);
      seg.rotation.x = i === 0 ? 0.5 : -0.28;
      this.part(ball, skin, seg, 0, 0, 0.08, 0.06 - i * 0.006, 0.06 - i * 0.006, 0.11);
      link.add(seg);
      link = seg;
    }
    this.part(ball, hair, link, 0, 0, 0.24, 0.1, 0.1, 0.16);

    // Hodet: lavt og framskutt, med underbitt, små gule øyne og store ører
    this.head.position.set(0, 1.42, -0.48);
    this.torso.add(this.head);
    this.part(ball, skin, this.head, 0, 0, 0, 0.42, thin ? 0.46 : 0.4, 0.42, true);
    this.part(ball, skin, this.head, 0, -0.2, -0.1, thin ? 0.3 : 0.38, 0.2, 0.34, true);
    if (thin) {
      // Lang, kroket nese med en vorte på tuppen
      const n = this.part(coneGeo, nose, this.head, 0, -0.1, -0.62, 0.13, 0.62, 0.13, true);
      n.rotation.x = -Math.PI / 2 - 0.28;
      this.part(ball, nose, this.head, 0, 0.0, -0.4, 0.14, 0.13, 0.16);
      this.part(smallBall, nose, this.head, 0.03, -0.17, -0.86, 0.045);
    } else {
      // Kort potetnese
      const n = this.part(ball, nose, this.head, 0, -0.04, -0.44, 0.2, 0.18, 0.24, true);
      n.rotation.x = -0.35;
      this.part(smallBall, nose, this.head, 0.1, 0.0, -0.6, 0.04);
    }
    const brow = this.part(ball, dark, this.head, 0, 0.18, -0.3, 0.36, 0.085, 0.16);
    brow.rotation.x = -0.25;
    for (const side of [-1, 1]) {
      this.part(ball, eye, this.head, side * 0.15, 0.09, -0.35, 0.07);
      this.part(smallBall, pupil, this.head, side * 0.15, 0.09, -0.405, 0.034);
      this.part(smallBall, bone, this.head, side * 0.15 - 0.02, 0.115, -0.42, 0.012);
      // Det store trollet har to hoggtenner, det tynne én skjev tann
      if (!thin || side > 0) {
        const tusk = this.part(coneGeo, bone, this.head, side * 0.16, -0.14, -0.36, 0.045, thin ? 0.12 : 0.2, 0.045);
        tusk.rotation.x = -0.2;
        tusk.rotation.z = side * -0.15;
      }
      const ear = this.part(coneGeo, skin, this.head, side * (thin ? 0.52 : 0.46), 0.08, 0.04, thin ? 0.13 : 0.11, thin ? 0.5 : 0.34, 0.05, true);
      ear.rotation.z = -side * (Math.PI / 2 + 0.25);
      ear.rotation.y = side * 0.3;
    }
    // Mose og bustete hår på toppen
    this.part(ball, moss, this.head, 0, 0.36, 0.06, 0.26, 0.14, 0.26);
    for (const [x, z, tilt] of [[-0.14, 0.12, -0.5], [0.1, 0.16, 0.4], [0, 0.22, 0], [0.2, 0.05, 0.8], [-0.22, 0.02, -0.9]] as const) {
      const tuft = this.part(coneGeo, hair, this.head, x, thin ? 0.52 : 0.44, z, 0.05, thin ? 0.34 : 0.2, 0.05);
      tuft.rotation.z = -tilt * 0.6;
      tuft.rotation.x = 0.5;
    }

    // Lange armer som henger nesten ned til knærne, med svære never
    for (const side of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(side * 0.86, 1.0, -0.12);
      this.torso.add(sh);
      this.part(ball, skin, sh, 0, 0, 0, 0.27, 0.27, 0.27, true);
      this.part(upperArmGeo, skin, sh, 0, -0.36, 0, 1, 1, 1, true);
      this.part(ball, skin, sh, 0, -0.67, 0, 0.19);
      this.part(foreArmGeo, skin, sh, 0, -0.97, 0, 1, 1, 1, true);
      this.part(ball, dark, sh, 0, -1.32, 0, 0.27, 0.25, 0.27, true);
      for (const t of [-1, 0, 1]) this.part(smallBall, dark, sh, t * 0.13, -1.42, -0.16, 0.08);
      this.arms.push(sh);
    }
    // Klubba i høyre hånd: en knortete trestamme med kvister og mose
    this.club.position.set(0, -1.3, 0);
    this.part(clubGeo, wood, this.club, 0, -0.6, 0, 1, 1, 1, true);
    this.part(ball, wood, this.club, 0.19, -0.85, 0.02, 0.1);
    this.part(ball, wood, this.club, -0.15, -1.05, 0.1, 0.12);
    this.part(ball, wood, this.club, 0.03, -1.15, -0.2, 0.1);
    this.part(ball, wood, this.club, 0, -1.3, 0, 0.245, 0.1, 0.245);
    this.part(ball, moss, this.club, 0.05, -1.33, 0.05, 0.17, 0.08, 0.17);
    this.arms[1].add(this.club);
  }

  protected barHeight(): number {
    return this.look === 'thin' ? 2.1 : 1.9;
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

  /** Klubba i bakken: skader deg hvis du står foran, og virvler opp støv. */
  private slam(w: MonsterWorld): void {
    const c = this.body.translation();
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const px = c.x + fx * 2;
    const pz = c.z + fz * 2;
    const py = w.groundAt(px, pz);
    this.sounds.slam(px, py, pz);
    w.shake(0.55, px, pz);
    // Støvring og grus
    const col = new THREE.Color('#9b8a6a');
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + w.rng() * 0.2;
      const s = 3 + w.rng() * 3;
      w.dust.spawn({
        x: px,
        y: py + 0.15,
        z: pz,
        vx: Math.cos(a) * s,
        vy: 0.6 + w.rng() * 1.6,
        vz: Math.sin(a) * s,
        color: col.clone().multiplyScalar(0.8 + w.rng() * 0.4),
        life: 0.6 + w.rng() * 0.6,
        size: 0.35 + w.rng() * 0.35,
        gravity: 2,
        drag: 0.9,
      });
    }
    for (let i = 0; i < 12; i++) {
      const a = w.rng() * Math.PI * 2;
      w.dust.spawn({
        x: px,
        y: py + 0.1,
        z: pz,
        vx: Math.cos(a) * (1 + w.rng() * 2),
        vy: 4 + w.rng() * 3,
        vz: Math.sin(a) * (1 + w.rng() * 2),
        color: new THREE.Color('#5d4a34'),
        life: 0.8,
        size: 0.12 + w.rng() * 0.08,
        gravity: 18,
      });
    }
    // Treffer det deg?
    const dx = w.player.x - c.x;
    const dz = w.player.z - c.z;
    const d = Math.hypot(dx, dz) || 1;
    const facing = (dx * fx + dz * fz) / d;
    if (w.playerAlive && slamHits(this.distanceToPlayer(w), facing)) {
      w.hurtPlayer(TROLL.smash, new THREE.Vector3(c.x, c.y, c.z));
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

  protected dying(dt: number, w: MonsterWorld): void {
    if (!this.petrified) {
      this.petrified = true;
      const c = this.body.translation();
      this.sounds.petrify(c.x, c.y + 1, c.z);
    }
    // Står stille som en statue
    const v = this.body.linvel();
    if (this.grounded(w)) this.body.setLinvel({ x: v.x * Math.exp(-dt * 6), y: v.y, z: v.z * Math.exp(-dt * 6) }, true);
  }

  onRemoved(w: MonsterWorld): void {
    // Steinen smuldrer opp til grus og støv
    const c = this.body.translation();
    this.sounds.crumble(c.x, c.y, c.z);
    w.shake(0.2, c.x, c.z);
    for (let i = 0; i < 60; i++) {
      const h = w.rng() * FEET * 1.8;
      const a = w.rng() * Math.PI * 2;
      const r = w.rng() * 0.8;
      const big = i < 18;
      w.dust.spawn({
        x: c.x + Math.cos(a) * r,
        y: c.y - FEET + h,
        z: c.z + Math.sin(a) * r,
        vx: Math.cos(a) * (0.5 + w.rng() * 2),
        vy: big ? 1 + w.rng() * 2 : 0.3 + w.rng(),
        vz: Math.sin(a) * (0.5 + w.rng() * 2),
        color: STONE.clone().multiplyScalar(0.7 + w.rng() * 0.4),
        life: big ? 1 + w.rng() * 0.5 : 1.2 + w.rng() * 1,
        size: big ? 0.2 + w.rng() * 0.15 : 0.45 + w.rng() * 0.4,
        gravity: big ? 16 : 0.6,
        drag: big ? 0 : 0.8,
      });
    }
  }

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    const k = 1 - Math.exp(-dt * 10);
    if (this.dead) {
      // Blir til stein: fargen gråner, og de gule øynene slukner
      this.stoneK = Math.min(1, this.stoneK + dt / 1.2);
      this.materials.forEach((m, i) => {
        m.color.copy(this.colors[i]).lerp(STONE, this.stoneK);
        m.emissive.copy(m.color);
        m.emissiveIntensity = (m.userData.glow ?? 0) * (1 - this.stoneK);
      });
      // Synker litt sammen før det stivner
      this.torso.rotation.x += (-0.2 - this.torso.rotation.x) * k * (1 - this.stoneK);
      return;
    }
    // Armene og klubba: hengende, løftet, eller slått ned
    let tr = 0.15;
    let tl = 0.1;
    let tc = 1.1;
    let tLean = 0;
    let fast = 10;
    if (this.phase === 'windup') {
      tr = 3.05;
      tl = 2.3;
      tc = 0.55;
      tLean = 0.2;
      fast = 7;
    } else if (this.phase === 'recover' && this.phaseT > TROLL.recover * 0.4) {
      tr = 1.05;
      tl = 0.95;
      tc = -0.55;
      tLean = -0.4;
      fast = 30;
    }
    const kk = 1 - Math.exp(-dt * fast);
    this.aimR += (tr - this.aimR) * kk;
    this.aimL += (tl - this.aimL) * kk;
    this.clubTilt += (tc - this.clubTilt) * kk;
    this.lean += (tLean - this.lean) * kk;

    // Gangen: tunge skritt. Foten løftes med bøyd kne og settes ned med et dunk,
    // kroppen velter vekten over på det beinet som står, og armene henger etter.
    const sp = Math.min(1, this.walk / TROLL.run);
    this.stride += this.walk * dt * 2.1;
    const s = Math.sin(this.stride);
    const c = Math.cos(this.stride);
    const swing = sp > 0.05 ? 0.6 * Math.min(1, sp * 1.6) : 0;
    // Beinet henger litt i ytterstillingene, så skrittet ser tungt ut
    const heavy = Math.sign(s) * Math.pow(Math.abs(s), 0.7);
    this.legs[0].rotation.x = heavy * swing;
    this.legs[1].rotation.x = -heavy * swing;
    this.knees[0].rotation.x = -Math.max(0, c) * swing * 1.5;
    this.knees[1].rotation.x = -Math.max(0, -c) * swing * 1.5;
    const attacking = this.phase !== 'none';
    const lag = Math.sin(this.stride - 0.5);
    this.arms[0].rotation.x = this.aimL + (attacking ? 0 : -lag * swing * 0.6);
    this.arms[1].rotation.x = this.aimR + (attacking ? 0 : lag * swing * 0.4);
    this.arms[0].rotation.z = -0.12 - Math.abs(lag) * swing * 0.08;
    this.arms[1].rotation.z = 0.12 + Math.abs(lag) * swing * 0.08;
    this.club.rotation.x = this.clubTilt;
    this.torso.rotation.x = this.lean - sp * 0.1;
    this.torso.rotation.z = s * swing * 0.14;
    this.torso.rotation.y = s * swing * 0.12;
    // Dunket når foten treffer bakken: kroppen synker og magen disser
    const plant = Math.pow(Math.abs(s), 6) * Math.min(1, sp * 2);
    this.torso.position.y = 0.95 + Math.abs(c) * 0.05 * Math.min(1, sp * 2) - plant * 0.09;
    const thin = this.look === 'thin';
    const t = performance.now() / 1000;
    const breath = Math.sin(t * 1.6 + this.body.handle) * 0.02;
    this.belly.scale.set((thin ? 0.5 : 0.66) * (1 + plant * 0.07), (thin ? 0.46 : 0.58) * (1 - plant * 0.1 + breath), (thin ? 0.4 : 0.52) * (1 + plant * 0.07 + breath));
    this.head.rotation.z = -s * swing * 0.1;
    this.tail.rotation.y = Math.sin(this.stride - 1) * swing * 0.6 + Math.sin(t * 0.9 + this.body.handle) * 0.15;
    this.tail.rotation.x = Math.sin(t * 1.3 + this.body.handle) * 0.08 + plant * 0.2;
    // Pust når det står stille
    this.head.rotation.x = Math.sin(t * 1.6 + this.body.handle) * 0.05 + plant * 0.08;
    // Et dunk for hvert skritt
    const step = Math.floor(this.stride / Math.PI);
    if (step !== this.lastStep) {
      this.lastStep = step;
      if (sp > 0.15) {
        const c = this.body.translation();
        this.sounds.step(c.x, c.y - FEET, c.z);
      }
    }
    // Snur seg
    let dy = this.yaw - this.pivot.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.pivot.rotation.y += dy * Math.min(1, dt * 10);
  }
}
