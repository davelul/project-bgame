/**
 * Slimkongen, den første sjefen i skogen: en enorm, blank og grønn slim med
 * gullkrone og noen slukte slimer svevende inni seg. Søt, men farlig.
 *
 * Han hopper etter deg hele tiden. Mellom hoppene gjør han et angrep:
 * - Stort hopp: synker sammen, flyr høyt, og en skygge viser hvor han lander.
 *   Landingen gjør stor skade, og en sjokkbølge-ring ruller utover (hopp over den!).
 * - Spytt: blåser opp kinnene og spytter ut små slimer som jager deg.
 * - Sluk: står du for nær, sluker han deg. Kast formler for å komme deg ut.
 *
 * Under halve livet blir han rød og sint (fase to): oftere, og tre store hopp
 * på rad. Når han dør, revner han i to små konger. Kronen havner på den ene.
 *
 * Han er et kinematisk legeme: smellene dytter ham ikke, han flytter seg selv.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { KingSounds } from '../audio/KingSounds';
import { GROUP, groups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { Monster, type MonsterWorld } from './Monster';
import { arc, KING, landingHits, pickAttack, spitCount } from './kingMath';
import { KingRings } from './KingRings';
import { buildCrown } from './slimeKing/crown';
import { KingModel, restPose } from './slimeKing/KingModel';
import { restFace, type FaceState } from './slimeKing/KingFace';
import type { Vec3 } from './monsterMath';

const STEAM = new THREE.Color('#f6efe9');
const BURP = new THREE.Color('#c9f58a');
const DROOL = new THREE.Color('#d8ffbe');

export { buildCrown };

/** Hvor mye bredere han blir når han klemmes sammen (0.5 = samme mengde gelé). */
const BULGE = 0.53;
/** Så lenge strekkes den store før han revner i to (s). */
const SPLIT_AT = 0.3;

/** En myk, mørk skygge som viser hvor han lander. */
function shadowDisc(): THREE.Mesh {
  const N = 40;
  const pos: number[] = [0, 0, 0];
  const col: number[] = [0.03, 0.09, 0.04, 0.55];
  for (const [r, a] of [[0.72, 0.5], [1, 0]] as const) {
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2;
      pos.push(Math.sin(t) * r, 0, Math.cos(t) * r);
      col.push(0.03, 0.09, 0.04, a);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < N; i++) {
    const n = (i + 1) % N;
    index.push(0, 1 + i, 1 + n, 1 + i, 1 + N + i, 1 + n, 1 + n, 1 + N + i, 1 + N + n);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(index);
  return new THREE.Mesh(g, flatMat());
}

/** Varselringen: to røde penselstrøk i ring, tykkest på midten, med et svakt rødt skjær innenfor. */
function warnRing(): THREE.Mesh {
  const N = 96;
  const pos: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    // To strøk rundt, som smalner mot endene
    const k = Math.pow(Math.abs(Math.sin(t + 0.4)), 0.5);
    const w = 0.02 + 0.09 * k;
    for (const [r, a, red] of [[0.5, 0, 0], [1 - w * 2.2, 0.22, 0], [1 - w, 0.4, 0], [1 - w * 0.5, 0.95, 1], [1, 0.95, 1], [1 + w * 0.35, 0, 1]] as const) {
      pos.push(Math.sin(t) * r, 0, Math.cos(t) * r);
      col.push(1, red ? 0.1 : 0.05, red ? 0.04 : 0.02, a);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < N; i++) {
    const n = (i + 1) % N;
    for (let j = 0; j < 5; j++) index.push(i * 6 + j, i * 6 + j + 1, n * 6 + j, n * 6 + j, i * 6 + j + 1, n * 6 + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(index);
  return new THREE.Mesh(g, flatMat());
}

function flatMat(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

type Act = 'idle' | 'hop' | 'crouch' | 'air' | 'recover' | 'spit' | 'mouth' | 'hold' | 'launch' | 'fix' | 'hatch';
/** Det testpanelet og forhåndsvisningen kan be ham gjøre med en gang. */
export type KingForce = 'hop' | 'jump' | 'spit' | 'swallow' | 'fix' | 'rage';

export interface KingOptions {
  small?: boolean;
  crown?: boolean;
  /** Den lille uten krone: sur. */
  sulky?: boolean;
}

export class SlimeKing extends Monster {
  readonly kind = 'king' as const;
  readonly radius: number;
  readonly collider: RAPIER.Collider;
  readonly linger = 0.45;
  readonly small: boolean;
  readonly hasCrown: boolean;
  /** Kongene han delte seg i (fylles inn når han dør). */
  kids: SlimeKing[] = [];
  /** Verdens-effektene: skyggen, ringene og pølene (legges i scenen av Monsters). */
  readonly fx = new THREE.Group();
  /** Lager en liten slim (settes av Monsters). */
  spawnMinion?: (at: Vec3, vel: Vec3) => void;
  /** Legger en slimpøl som blir liggende til sjefen er slått (settes av Monsters). */
  spawnPuddle?: (x: number, z: number, r: number, color: THREE.Color, w: MonsterWorld) => void;
  /** Hopper og angriper han av seg selv? (Av i forhåndsvisningen.) */
  auto = true;

  private readonly pivot = new THREE.Group();
  private readonly model: KingModel;
  private readonly pose = restPose();
  private readonly want: FaceState = restFace();
  private readonly sulky: boolean;
  private readonly shadow: THREE.Mesh;
  private readonly warn: THREE.Mesh;
  private readonly rings = new KingRings();

  // Hvor han står og hvor høyt han er over bakken
  private x: number;
  private z: number;
  private ground: number;
  private lift = 0;
  private yaw = 0;
  // Det han gjør nå
  private act: Act = 'idle';
  private t = 0;
  private fromX = 0;
  private fromZ = 0;
  private toX = 0;
  private toZ = 0;
  private toGround = 0;
  private flight = 0;
  private peak = 0;
  private hopT: number;
  private nextAttack: number;
  private swallowT = 4;
  private jumpsLeft = 0;
  private spitN = 0;
  private touchT = 0;
  private forced: KingForce | null = null;
  // Slukt magiker
  private struggles = 0;
  holding = false;
  // Sint (fase to)
  private rage = false;
  private rageT = 0;
  private steamT = 1;
  private steamN = 0;
  private steamGap = 0;
  private steamSide = 1;
  // Utseende: strekk (fjær), helling (fjær), toppen som henger etter (fjær) og krona (kastes opp og faller ned)
  private q = 0;
  private qV = 0;
  private poseS = 0;
  private leanS = 0;
  private leanV = 0;
  private swayX = 0;
  private swayZ = 0;
  private swayVX = 0;
  private swayVZ = 0;
  private tailS = 0;
  private lastX: number;
  private lastZ: number;
  private crownTilt = 0.18;
  private crownY = 0;
  private crownV = 0;
  private crownSpin = 0;
  private crownSpinV = 0;
  private crownNextTilt = 0.18;
  /** Krona flyr over fra den store kongen mens den lille slynges ut. */
  private crownFlies = false;
  private blinkT = 2;
  private giggleT = 0;
  private happyT = 0;
  private ohT = 0;
  private flash = 0;
  private puff = 0;
  private mouthOpen = 0;
  private time = 0;
  private wobPhase = 0;
  private torn = false;
  private readonly look = new THREE.Vector3();

  constructor(
    physics: PhysicsWorld,
    at: THREE.Vector3,
    hp: number,
    private readonly sounds: KingSounds,
    private readonly rng: () => number,
    opts: KingOptions = {},
  ) {
    const R = physics.rapier;
    const small = !!opts.small;
    const r = small ? KING.smallRadius : KING.radius;
    const body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y + r * KING.squash, at.z));
    super(body, hp, { notice: 60, giveUp: 200, reach: 0.3 });
    this.small = small;
    this.radius = r;
    this.hasCrown = opts.crown ?? !small;
    this.sulky = !!opts.sulky;
    this.collider = physics.world.createCollider(R.ColliderDesc.ball(r * 0.88).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)), body);
    this.x = this.lastX = at.x;
    this.z = this.lastZ = at.z;
    this.ground = at.y;
    this.hopT = 0.5 + rng() * 0.5;
    this.nextAttack = small ? 1.5 + rng() : 2.5;

    // Kroppen står på bakken: roten er midt i kroppen (der fysikk-kula er), så modellen flyttes ned til foten
    this.model = new KingModel({ small, crown: this.hasCrown, rng });
    this.model.group.scale.setScalar(r);
    this.model.group.position.y = -r * KING.squash;
    this.materials.push(...this.model.materials);
    this.pivot.add(this.model.group);
    if (this.sulky) this.crownTilt = 0;
    this.pose.crownScale = small ? 0.5 : 0.42;

    this.root.add(this.pivot);
    this.root.name = small ? 'slime-king-small' : 'slime-king';
    physics.link(body, this.root);

    // Effektene på bakken
    this.shadow = shadowDisc();
    this.warn = warnRing();
    this.shadow.visible = this.warn.visible = false;
    this.fx.add(this.shadow, this.warn, this.rings.group);
    this.fx.name = 'slime-king-fx';

    // De små starter rasende (de er de sinte restene av den store)
    if (small) {
      this.rage = true;
      this.rageT = KING.rageBlend;
    }
    this.update(0, null);
  }

  /** Den lille kongen blir slengt ut når den store deler seg (etter at den store har revnet). */
  launch(toX: number, toZ: number, w: MonsterWorld): void {
    this.act = 'hatch';
    this.t = 0;
    this.toX = toX;
    this.toZ = toZ;
    this.yaw = Math.atan2(w.player.x - this.x, w.player.z - this.z);
    this.root.visible = false;
    this.crownFlies = this.hasCrown;
  }

  /** Magikeren kaster en formel inni ham: han får vondt i magen. */
  struggle(): void {
    if (!this.holding) return;
    this.struggles++;
    // Et rykk i geléen, et lysglimt og bobler, så du kjenner at det virker
    this.qV += 3.2;
    this.flash = 1;
    this.model.fizz();
  }

  /** Testpanelet og forhåndsvisningen: gjør dette med en gang han er ledig. */
  force(kind: KingForce): void {
    if (kind === 'rage') {
      if (!this.rage) this.hp = Math.min(this.hp, this.maxHp * KING.rageAt * 0.98);
      return;
    }
    this.forced = kind;
  }

  /** Er han ledig (står og venter på neste hopp)? */
  get idle(): boolean {
    return this.act === 'idle' && !this.forced;
  }

  /** Retningen han ser (radianer rundt y). */
  get facing(): number {
    return this.yaw;
  }

  get raging(): boolean {
    return this.rage;
  }

  protected barHeight(): number {
    return this.radius * KING.squash + (this.hasCrown ? this.radius * 0.7 : 0.6);
  }

  protected onHurt(): void {
    if (this.rng() < 0.3) {
      const c = this.centre();
      this.sounds.hurt(c.x, c.y, c.z, this.small ? 0.55 : 1);
    }
    this.qV += this.small ? 0.9 : 0.6;
  }

  // --- Oppførsel ------------------------------------------------------------

  protected think(dt: number, w: MonsterWorld, dist: number): void {
    this.time += dt;
    this.t += dt;
    this.touchT -= dt;
    this.swallowT -= dt;
    const size = this.small ? 0.55 : 1;
    const maxHp = w.playerMaxHp;
    const px = w.player.x;
    const pz = w.player.z;
    const flat = Math.hypot(px - this.x, pz - this.z);

    // Fase to
    if (!this.rage && this.hp < this.maxHp * KING.rageAt) {
      this.rage = true;
      this.rageT = 0;
      const c = this.centre();
      this.sounds.rage(c.x, c.y, c.z);
      w.shake(0.35, c.x, c.z);
      // Det koker over: en sky av damp fra toppen, og et rykk i hele kroppen
      this.qV += 4;
      for (let i = 0; i < 16; i++) this.steam(w, this.rng() < 0.5 ? -1 : 1, 1.6);
    }
    if (this.rage) this.rageT += dt;

    // Snu seg mot magikeren (ikke mens han flyr)
    if (this.act !== 'air' && this.act !== 'launch' && this.act !== 'hold' && this.act !== 'hatch') {
      const want = Math.atan2(px - this.x, pz - this.z);
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 4);
    }

    switch (this.act) {
      case 'idle': {
        if (!w.playerAlive) break;
        const forced = this.forced;
        this.forced = null;
        if (this.auto) {
          this.hopT -= dt;
          this.nextAttack -= dt;
        }
        if (forced === 'jump' || forced === 'spit' || forced === 'swallow') {
          this.startAttack(forced, w);
        } else if (forced === 'fix') {
          this.act = 'fix';
          this.t = 0;
        } else if (this.auto && this.nextAttack <= 0) {
          this.nextAttack = this.rage ? KING.attackEveryRage : KING.attackEvery;
          this.startAttack(pickAttack(this.rng, dist, this.swallowT <= 0, this.small), w);
        } else if (forced === 'hop' || (this.auto && this.hopT <= 0)) {
          this.hopT = this.rage ? KING.hopEveryRage : KING.hopEvery;
          // Litt søtt innimellom, når du er et stykke unna
          if (!forced && !this.rage && this.hasCrown && Math.abs(this.crownTilt) > 0.25 && flat > 8 && this.rng() < 0.5) {
            this.act = 'fix';
            this.t = 0;
            break;
          }
          const step = Math.min(KING.hopDist * (this.rage ? 1.2 : 1), Math.max(0, flat - this.radius * 0.6));
          const k = flat > 0.01 ? step / flat : 0;
          this.fly(this.x + (px - this.x) * k, this.z + (pz - this.z) * k, KING.hopTime, KING.hopHeight * (this.small ? 0.7 : 1), w);
          this.act = 'hop';
          const c = this.centre();
          this.sounds.hop(c.x, c.y, c.z, size);
        }
        break;
      }
      case 'fix':
        // Retter på kronen, med øynene lukket
        this.crownTilt += (0.04 - this.crownTilt) * Math.min(1, dt * 3);
        this.crownNextTilt = this.crownTilt;
        if (this.t > 1.1) this.toIdle();
        break;
      case 'hatch':
        // Venter inni den store til han revner
        if (this.t >= SPLIT_AT) {
          this.root.visible = true;
          this.fly(this.toX, this.toZ, 0.8, 3, w);
          this.act = 'launch';
          this.qV += 5;
        }
        break;
      case 'hop':
      case 'air':
      case 'launch': {
        const k = Math.min(1, this.t / this.flight);
        this.x = this.fromX + (this.toX - this.fromX) * k;
        this.z = this.fromZ + (this.toZ - this.fromZ) * k;
        this.ground = this.ground + (this.toGround - this.ground) * Math.min(1, dt * 8);
        this.lift = arc(this.t, this.flight, this.peak);
        if (this.act === 'air') {
          // Skyggen vokser jo nærmere bakken han kommer, og en rød ring viser hvor langt landingen når
          this.shadow.visible = this.warn.visible = true;
          const s = this.radius * (0.45 + 0.65 * k);
          this.shadow.scale.setScalar(s);
          this.shadow.position.set(this.toX, this.toGround + 0.06, this.toZ);
          const pulse = Math.abs(Math.sin(this.time * 9));
          this.warn.scale.setScalar((this.radius + KING.landReach) * (1 + 0.03 * pulse));
          this.warn.position.set(this.toX, this.toGround + 0.08, this.toZ);
          this.warn.rotation.y += dt * 1.6;
          (this.warn.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.45 * pulse;
        }
        if (this.t >= this.flight) this.land(w, maxHp);
        break;
      }
      case 'crouch': {
        // Synker sammen før det store hoppet
        const dur = this.rage ? KING.crouchRage : KING.crouch;
        if (this.t >= dur) {
          // Lås målet: der magikeren er nå (ikke for langt)
          const reach = 16;
          const k = flat > reach ? reach / flat : 1;
          this.fly(this.x + (px - this.x) * k, this.z + (pz - this.z) * k, KING.airTime * (this.small ? 0.8 : 1), KING.jumpHeight * (this.small ? 0.7 : 1), w);
          this.act = 'air';
          const c = this.centre();
          this.sounds.hop(c.x, c.y, c.z, size * 0.8);
        }
        break;
      }
      case 'recover':
        if (this.t >= KING.recover) this.toIdle();
        break;
      case 'spit': {
        this.puff = Math.min(1, this.t / (KING.spitWind * 0.93));
        if (this.t >= KING.spitWind) {
          this.spit(w);
          this.puff = 0;
          this.act = 'recover';
          this.t = KING.recover * 0.4;
        }
        break;
      }
      case 'mouth': {
        // Gaper og kaster seg fram mot deg
        this.mouthOpen = Math.min(1, this.t / KING.swallowWind);
        if (flat > this.radius * 0.5) {
          const lunge = Math.min(flat - this.radius * 0.5, dt * 5);
          this.x += ((px - this.x) / flat) * lunge;
          this.z += ((pz - this.z) / flat) * lunge;
        }
        if (this.t >= KING.swallowWind) {
          const near = this.edgeDistance(w) <= KING.swallowRange + 0.5;
          const c = this.centre();
          const hold = { x: this.x, y: this.ground + this.radius * 0.25, z: this.z };
          if (near && w.playerAlive && w.grabPlayer(this, hold)) {
            this.act = 'hold';
            this.t = 0;
            this.holding = true;
            this.struggles = 0;
            this.collider.setEnabled(false);
            this.sounds.gulp(c.x, c.y, c.z);
            this.qV += 3;
          } else {
            this.act = 'recover';
            this.t = 0;
          }
          this.swallowT = KING.swallowCooldown;
        }
        break;
      }
      case 'hold': {
        // Fordøyer deg: du mister liv til du har kjempet deg ut
        this.mouthOpen = Math.max(0, this.mouthOpen - dt * 4);
        w.hurtHeld(KING.holdDps * maxHp * dt);
        if (this.t >= KING.holdMax || this.struggles >= KING.struggleNeed || !w.playerAlive) this.release(w);
        break;
      }
    }
    if (this.act !== 'mouth' && this.act !== 'hold') this.mouthOpen = Math.max(0, this.mouthOpen - dt * 5);

    // Sjokkbølgene ruller utover langs bakken
    this.rings.step(dt, w, (rx, rz, d) => {
      w.hurtPlayer(KING.ringDamage * maxHp, this.look.set(rx, w.player.y + 0.5, rz));
      const n = Math.max(0.01, d);
      w.knockPlayer(((px - rx) / n) * 7, ((pz - rz) / n) * 7);
      this.giggle();
    });

    // Å komme borti ham gjør vondt
    if (this.act !== 'hold' && this.act !== 'mouth' && this.act !== 'air' && this.act !== 'hatch' && this.lift < 0.5 && dist < 0.2 && this.touchT <= 0 && w.playerAlive) {
      this.touchT = KING.touchEvery;
      w.hurtPlayer(KING.touchDamage * maxHp, this.look.set(this.x, this.ground + 1, this.z));
      const n = Math.max(0.01, flat);
      w.knockPlayer(((px - this.x) / n) * 9, ((pz - this.z) / n) * 9);
    }

    // Damp når han er sint: korte støt av runde skyer fra tinningene, annenhver side
    if (this.rage && this.act !== 'hatch') {
      this.steamT -= dt;
      this.steamGap -= dt;
      if (this.steamT <= 0) {
        this.steamT = (this.small ? 1.5 : 1) + this.rng() * 0.6;
        this.steamN = 3;
        this.steamSide = -this.steamSide;
      }
      if (this.steamN > 0 && this.steamGap <= 0) {
        this.steamN--;
        this.steamGap = 0.09;
        this.steam(w, this.steamSide, 1);
      }
    }

    // Flytt legemet dit han er
    this.body.setNextKinematicTranslation({ x: this.x, y: this.ground + this.radius * KING.squash + this.lift, z: this.z });
  }

  /** En rund dampsky fra tinningen (side = −1 eller 1). */
  private steam(w: MonsterWorld, side: number, power: number): void {
    const r = this.radius;
    const lx = side * r * (0.45 + this.rng() * 0.2);
    const lz = r * 0.15;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const out = side * (0.8 + this.rng() * 0.8) * power;
    w.dust.spawn({
      x: this.x + lx * c + lz * s,
      y: this.ground + this.lift + r * KING.squash * 1.75 * this.pose.sy,
      z: this.z - lx * s + lz * c,
      vx: out * c,
      vy: (2.2 + this.rng() * 1.4) * power,
      vz: -out * s,
      color: STEAM,
      life: 0.8 + this.rng() * 0.5,
      size: (0.55 + this.rng() * 0.4) * (this.small ? 0.7 : 1),
      gravity: -0.6,
      drag: 1.6,
    });
  }

  private edgeDistance(w: MonsterWorld): number {
    return Math.max(0, Math.hypot(w.player.x - this.x, w.player.z - this.z) - this.radius - 0.4);
  }

  private toIdle(): void {
    this.act = 'idle';
    this.t = 0;
    this.lift = 0;
  }

  private startAttack(kind: 'jump' | 'spit' | 'swallow', w: MonsterWorld): void {
    this.t = 0;
    const c = this.centre();
    if (kind === 'jump') {
      this.jumpsLeft = this.rage && !this.small ? KING.rageJumps - 1 : 0;
      this.act = 'crouch';
      this.sounds.charge(c.x, c.y, c.z, this.rage ? KING.crouchRage : KING.crouch, this.small ? 0.55 : 1);
    } else if (kind === 'spit') {
      this.act = 'spit';
      this.spitN = spitCount(this.rng, this.small);
    } else {
      this.act = 'mouth';
      this.sounds.gulp(c.x, c.y, c.z);
    }
    void w;
  }

  /** Et hopp eller en flytur fra der han er, til (x, z). */
  private fly(toX: number, toZ: number, time: number, peak: number, w: MonsterWorld): void {
    this.fromX = this.x;
    this.fromZ = this.z;
    this.toX = toX;
    this.toZ = toZ;
    this.toGround = w.groundAt(toX, toZ);
    this.flight = time;
    this.peak = peak;
    this.t = 0;
    this.qV += 2;
  }

  private land(w: MonsterWorld, maxHp: number): void {
    const big = this.act === 'air';
    this.x = this.toX;
    this.z = this.toZ;
    this.ground = this.toGround;
    this.lift = 0;
    // Pannekake-klask, og krona kastes rett opp og lander skjevt litt etter kroppen
    this.qV = big ? -14.5 : -6.5;
    this.crownV = big ? 6.7 : 2.8;
    this.crownSpinV = (this.rng() - 0.5) * (big ? 5 : 2);
    this.crownNextTilt = Math.max(-0.6, Math.min(0.6, this.crownTilt + (this.rng() - 0.5) * (big ? 0.5 : 0.2)));
    this.crownFlies = false;
    if (big) this.happyT = 0.45;
    const size = this.small ? 0.55 : 1;
    const c = this.centre();
    this.sounds.land(c.x, c.y, c.z, size, big);
    this.splat(w, big ? 30 : 8);
    if (!big) {
      if (this.act === 'launch') this.nextAttack = 1 + this.rng();
      this.toIdle();
      if (this.rng() < 0.25) this.puddle(w);
      return;
    }
    this.shadow.visible = this.warn.visible = false;
    this.puddle(w);
    w.shake(this.small ? 0.35 : 0.7, this.x, this.z);
    // Landingen: stor skade hvis du er under ham
    const d = Math.hypot(w.player.x - this.x, w.player.z - this.z);
    const above = w.player.y - this.ground;
    if (w.playerAlive && above < this.radius && landingHits(d, this.radius)) {
      w.hurtPlayer(KING.landDamage * maxHp, this.look.set(this.x, this.ground + 0.5, this.z));
      const n = Math.max(0.01, d);
      w.knockPlayer(((w.player.x - this.x) / n) * 12, ((w.player.z - this.z) / n) * 12);
      this.giggle();
    }
    // Sjokkbølgen starter ved kanten av ham
    this.rings.start(this.x, this.z, this.radius, this.model.tint);
    if (this.jumpsLeft > 0) {
      this.jumpsLeft--;
      this.act = 'crouch';
      this.t = KING.crouchRage * 0.3;
    } else {
      this.act = 'recover';
      this.t = 0;
    }
  }

  private spit(w: MonsterWorld): void {
    const c = this.centre();
    this.sounds.spit(c.x, c.y, c.z, this.small ? 0.55 : 1);
    const sx = Math.sin(this.yaw);
    const cz = Math.cos(this.yaw);
    const mouth = { x: this.x + sx * this.radius * 0.9, y: this.ground + this.radius * 0.6, z: this.z + cz * this.radius * 0.9 };
    for (let i = 0; i < this.spitN; i++) {
      const a = this.yaw + (i - (this.spitN - 1) / 2) * 0.45 + (this.rng() - 0.5) * 0.2;
      const s = 6 + this.rng() * 3;
      this.spawnMinion?.(mouth, { x: Math.sin(a) * s, y: 5 + this.rng() * 2, z: Math.cos(a) * s });
    }
    // En sprut av slimdråper sammen med slimene
    for (let i = 0; i < 16; i++) {
      const a = this.yaw + (this.rng() - 0.5) * 1.3;
      const s = 4 + this.rng() * 8;
      w.goo.spawn({ x: mouth.x, y: mouth.y + (this.rng() - 0.5) * 0.4, z: mouth.z, vx: Math.sin(a) * s, vy: 1 + this.rng() * 4, vz: Math.cos(a) * s, color: i % 3 ? this.model.tint : DROOL, life: 0.35 + this.rng() * 0.4, size: 0.12 + this.rng() * 0.2, gravity: 12 });
    }
    // En av slimene inni ham er borte en stund
    const gone = this.model.inner.find((s) => s.away <= 0);
    if (gone) gone.away = 8;
    // Rekyl framover, «O»-munn, og så puster han ut
    this.leanV += 5.5;
    this.qV -= 3.5;
    this.ohT = 0.32;
  }

  /** Spytter magikeren ut igjen (med et rap). */
  private release(w: MonsterWorld): void {
    this.holding = false;
    this.collider.setEnabled(true);
    const out = this.radius + 1.2;
    const a = this.yaw;
    const at = { x: this.x + Math.sin(a) * out, y: w.groundAt(this.x + Math.sin(a) * out, this.z + Math.cos(a) * out) + 0.2, z: this.z + Math.cos(a) * out };
    w.releasePlayer(at, Math.sin(a) * 10, Math.cos(a) * 10);
    const c = this.centre();
    this.sounds.burp(c.x, c.y, c.z);
    this.act = 'recover';
    this.t = 0;
    this.qV -= 4.5;
    this.leanV += 3;
    this.ohT = 0.3;
    this.happyT = 1;
    // En rund sky av lysegrønn rap-tåke
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    for (let i = 0; i < 11; i++) {
      const s = 1.5 + this.rng() * 3;
      const side = (this.rng() - 0.5) * 1.6;
      w.dust.spawn({ x: this.x + sx * this.radius, y: this.ground + this.radius * 0.6 + (this.rng() - 0.5) * 0.5, z: this.z + cz * this.radius, vx: sx * s + cz * side, vy: 0.3 + this.rng() * 0.9, vz: cz * s - sx * side, color: BURP, life: 1 + this.rng() * 0.6, size: 0.7 + this.rng() * 0.6, gravity: -0.3, drag: 1.8 });
    }
    this.giggle();
  }

  private giggle(): void {
    if (this.giggleT > 0) return;
    this.giggleT = 1;
    const c = this.centre();
    this.sounds.giggle(c.x, c.y, c.z, this.small ? 0.55 : 1);
  }

  private splat(w: MonsterWorld, n: number): void {
    const col = this.model.tint;
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2;
      const s = 3 + this.rng() * 5;
      w.goo.spawn({
        x: this.x + Math.cos(a) * this.radius * 0.9,
        y: this.ground + 0.3,
        z: this.z + Math.sin(a) * this.radius * 0.9,
        vx: Math.cos(a) * s,
        vy: 2.5 + this.rng() * 4.5,
        vz: Math.sin(a) * s,
        color: i % 4 ? col : DROOL,
        life: 0.5 + this.rng() * 0.5,
        size: 0.15 + this.rng() * 0.22,
        gravity: 14,
      });
    }
  }

  private puddle(w: MonsterWorld): void {
    this.spawnPuddle?.(this.x + (this.rng() - 0.5), this.z + (this.rng() - 0.5), this.radius * (0.8 + this.rng() * 0.5), this.model.tint, w);
  }

  protected dying(dt: number, w: MonsterWorld): void {
    if (this.holding) this.release(w);
    this.shadow.visible = this.warn.visible = false;
    this.rings.clear();
    // Den store revner: en stor sprut til begge sider, og seige tråder imellom
    if (!this.small && !this.torn && this.deadT >= SPLIT_AT) {
      this.torn = true;
      const c = Math.cos(this.yaw);
      const s = Math.sin(this.yaw);
      for (let i = 0; i < 46; i++) {
        const side = i % 2 ? 1 : -1;
        const along = side * (1 + this.rng() * 7);
        const across = (this.rng() - 0.5) * 4;
        const k = this.rng();
        w.goo.spawn({
          x: this.x + side * c * this.radius * k * 0.8,
          y: this.ground + this.radius * (0.3 + this.rng() * 0.7),
          z: this.z - side * s * this.radius * k * 0.8,
          vx: along * c + across * s,
          vy: 1 + this.rng() * 6,
          vz: -along * s + across * c,
          color: i % 5 ? this.model.tint : DROOL,
          life: 0.5 + this.rng() * 0.6,
          size: 0.18 + this.rng() * 0.3,
          gravity: 13,
        });
      }
    }
    void dt;
  }

  onRemoved(w: MonsterWorld): void {
    if (this.holding) this.release(w);
  }

  // --- Tegning ----------------------------------------------------------------

  update(dt: number, camera: THREE.Camera | null): void {
    if (camera) super.update(dt, camera);
    const r = this.radius;
    const p = this.pose;
    const rk = this.rage ? Math.min(1, this.rageT / KING.rageBlend) : 0;
    const crouchDur = this.rage ? KING.crouchRage : KING.crouch;
    const flying = this.act === 'air' || this.act === 'hop' || this.act === 'launch';
    const fk = flying && this.flight > 0 ? Math.min(1, this.t / this.flight) : 0;

    // Hva kroppen vil akkurat nå: strekk (0 = vanlig, minus = flat), helling, kinn og skjelving
    let pose = Math.sin(this.time * 2.6) * 0.025;
    let lean = 0;
    let shake = rk * 0.004;
    let puff = this.puff;
    let tail = 0;
    let crownPress = 0;
    if (this.act === 'crouch') {
      const k = Math.min(1, this.t / crouchDur);
      const e = 1 - (1 - k) * (1 - k);
      pose = -0.65 * e;
      puff = Math.max(puff, 0.25 * e);
      crownPress = 0.07 * e;
      // Dirrer mer og mer rett før satsen
      const left = crouchDur - this.t;
      if (left < 0.25) shake += 0.02 * (1 - left / 0.25);
    } else if (this.act === 'air') {
      pose = 0.33 * Math.exp(-this.t / 0.32) + 0.1 * Math.sin(fk * Math.PI) + 0.12 * Math.max(0, fk - 0.8) * 5;
      tail = 1;
      lean = 0.1 * (1 - fk * 2);
    } else if (this.act === 'hop' || this.act === 'launch') {
      pose = 0.22 * Math.exp(-this.t / 0.16) + 0.08 * Math.sin(fk * Math.PI);
      tail = 0.55 * Math.sin(Math.min(1, fk * 1.25) * Math.PI);
      lean = 0.08 * (1 - fk * 2);
    } else if (this.act === 'spit') {
      const k = Math.min(1, this.t / KING.spitWind);
      lean = -0.2 * (1 - (1 - k) * (1 - k));
      pose = 0.07 * k;
    } else if (this.act === 'mouth') {
      lean = 0.22 * this.mouthOpen;
      pose = 0.12 * this.mouthOpen;
    } else if (this.act === 'hold') {
      puff = 0.22;
      pose = -0.06 + Math.sin(this.time * 7) * 0.03;
    } else if (this.act === 'fix') {
      pose = 0.07 * Math.sin(Math.min(1, this.t / 1.1) * Math.PI);
    }
    // Fnising: små raske hopp
    if (this.giggleT > 0) {
      this.giggleT = Math.max(0, this.giggleT - dt);
      pose += Math.abs(Math.sin(this.giggleT * 22)) * 0.07;
    }
    this.happyT = Math.max(0, this.happyT - dt);
    this.ohT = Math.max(0, this.ohT - dt);
    this.flash = Math.max(0, this.flash - dt * 4);

    // Farten hans (i hans egen retning), så toppen kan henge etter
    let vx = 0;
    let vz = 0;
    if (dt > 0) {
      const wx = (this.root.position.x - this.lastX) / dt;
      const wz = (this.root.position.z - this.lastZ) / dt;
      const c = Math.cos(this.yaw);
      const s = Math.sin(this.yaw);
      vx = Math.max(-9, Math.min(9, wx * c - wz * s));
      vz = Math.max(-9, Math.min(9, wx * s + wz * c));
    }
    this.lastX = this.root.position.x;
    this.lastZ = this.root.position.z;

    // Fjærene i små steg, så de holder seg rolige også når bildet hakker
    const steps = Math.min(30, Math.ceil(dt / 0.008));
    const h8 = steps > 0 ? dt / steps : 0;
    for (let i = 0; i < steps; i++) {
      this.qV += (-this.q * 156 - this.qV * 7) * h8;
      this.q += this.qV * h8;
      this.leanV += ((lean - this.leanS) * 256 - this.leanV * 15) * h8;
      this.leanS += this.leanV * h8;
      this.swayVX += ((-vx * 0.034 - this.swayX) * 100 - this.swayVX * 6) * h8;
      this.swayX += this.swayVX * h8;
      this.swayVZ += ((-vz * 0.034 - this.swayZ) * 100 - this.swayVZ * 6) * h8;
      this.swayZ += this.swayVZ * h8;
      // Krona: kastes opp, faller ned igjen og spretter litt
      if (this.crownY > 0 || this.crownV > 0) {
        this.crownV -= 30 * h8;
        this.crownY += this.crownV * h8;
        this.crownSpin += this.crownSpinV * h8;
        if (this.crownY <= 0) {
          this.crownY = 0;
          this.crownTilt = this.crownNextTilt;
          this.crownV = this.crownV < -2 ? -this.crownV * 0.28 : 0;
          this.crownSpinV *= 0.3;
        }
      }
    }
    this.poseS += (pose - this.poseS) * Math.min(1, dt * 22);
    this.tailS += (tail - this.tailS) * Math.min(1, dt * (tail > this.tailS ? 12 : 26));
    this.wobPhase += dt * 13;

    let e = Math.max(-1.1, Math.min(0.6, this.poseS + this.q));
    p.split = 0;
    p.alpha = 1;
    if (this.dead) {
      if (this.small) {
        // De små smelter sammen til en pøl
        const k = Math.min(1, this.deadT / this.linger);
        e = -1.7 * (1 - (1 - k) * (1 - k));
        p.alpha = 1 - k * k;
      } else {
        // Den store dras ut til sidene, skjelver, og revner
        const k = Math.min(1, this.deadT / SPLIT_AT);
        p.split = k * k * (3 - 2 * k);
        shake += 0.035 * k;
        if (this.deadT >= SPLIT_AT) p.alpha = 0;
      }
    }
    p.sy = Math.exp(e);
    p.sxz = Math.exp(-e * BULGE);
    p.splay = Math.max(0, Math.min(0.5, -e * 0.9));
    p.tail = this.tailS;
    p.lean = this.leanS;
    p.swayX = this.swayX;
    p.swayZ = this.swayZ;
    p.puff = puff;
    p.wobble = Math.min(0.06, Math.abs(this.qV) * 0.006);
    p.wobblePhase = this.wobPhase;
    p.shake = shake;
    p.rage = rk;
    p.flash = this.flash * 0.7;
    p.time = this.time;
    p.innerPush = this.act === 'spit' ? puff : 0;
    p.innerAside = this.act === 'hold' ? 1 : 0;

    // Krona
    p.crownShow = !this.dead || (!this.small && this.deadT < SPLIT_AT);
    p.crownLift = this.crownY / r - crownPress;
    p.crownTilt = this.crownTilt;
    p.crownSpin = this.crownSpin;
    p.crownOff.set(0, 0, 0);
    p.crownScale = this.small ? 0.5 : 0.42;
    if (this.crownFlies && this.act === 'launch') {
      // Krona flyr i en bue fra den store kongen og lander på hodet til den lille
      const k = fk;
      const dx = this.fromX - this.root.position.x;
      const dz = this.fromZ - this.root.position.z;
      const c = Math.cos(this.yaw);
      const s = Math.sin(this.yaw);
      p.crownOff.set(((dx * c - dz * s) * (1 - k)) / r, ((KING.radius * 1.1 - r * 1.5 - this.lift) * (1 - k) + 2.2 * Math.sin(k * Math.PI)) / r, ((dx * s + dz * c) * (1 - k)) / r);
      p.crownSpin = this.crownSpin + (1 - k) * 5;
      p.crownScale = (0.42 * KING.radius) / r + (0.5 - (0.42 * KING.radius) / r) * k;
    }

    this.express(dt, rk);
    this.pivot.rotation.y = this.yaw;
    this.model.jelly.emissive.copy(this.model.tint);
    this.model.update(dt, p);
  }

  /** Velger uttrykk ut fra hva han gjør, og glir mykt over til det. */
  private express(dt: number, rk: number): void {
    const f = this.want;
    const angry = rk > 0.5;
    // Grunnuttrykket: blid og kongelig, rasende med tenner, eller sur (den lille uten krone)
    f.eyeOpen = 1;
    f.happy = f.squint = f.strings = 0;
    f.angry = this.sulky ? 0 : rk;
    f.sulk = this.sulky ? 1 : 0;
    f.teeth = this.sulky ? 0 : rk;
    if (this.sulky) { f.mouthW = 0.2; f.mouthUp = 0.004; f.mouthDown = 0.022; f.mouthCurve = -0.1; }
    else if (angry) { f.mouthW = 0.42; f.mouthUp = 0.06; f.mouthDown = 0.15; f.mouthCurve = 0.1; }
    else { f.mouthW = 0.34; f.mouthUp = 0.004; f.mouthDown = 0.024; f.mouthCurve = 0.13; }

    if (this.dead) {
      { f.eyeOpen = 1.4; f.mouthW = 0.14; f.mouthUp = 0.13; f.mouthDown = 0.14; f.mouthCurve = 0; f.teeth = 0; }
    } else if (this.act === 'crouch') {
      f.squint = 0.5;
      if (!angry) { f.mouthW = 0.2; f.mouthUp = 0.004; f.mouthDown = 0.022; f.mouthCurve = 0.03; }
    } else if (this.act === 'air') {
      f.eyeOpen = 1.35;
      if (angry) { f.mouthUp = 0.1; f.mouthDown = 0.2; }
      else { f.mouthW = 0.1; f.mouthUp = 0.1; f.mouthDown = 0.11; f.mouthCurve = 0; }
    } else if (this.act === 'hop' || this.act === 'launch') {
      f.eyeOpen = 1.12;
    } else if (this.act === 'spit') {
      f.squint = 0.75 * this.puff;
      { f.mouthW = 0.085; f.mouthUp = 0.03; f.mouthDown = 0.035; f.mouthCurve = 0; f.teeth = 0; }
    } else if (this.act === 'mouth') {
      const o = this.mouthOpen;
      f.mouthW = 0.3 + 0.2 * o;
      f.mouthUp = 0.04 + 0.15 * o;
      f.mouthDown = 0.06 + 0.34 * o;
      f.mouthCurve = 0.03;
      f.strings = Math.min(1, o * 2.5) * (1.15 - o * 0.6);
      f.teeth = rk;
      f.eyeOpen = 1.1;
    } else if (this.act === 'hold') {
      f.eyeOpen = 0.6;
      { f.mouthW = 0.17; f.mouthUp = 0.004; f.mouthDown = 0.022; f.mouthCurve = 0.06; f.teeth = 0; }
      if (this.flash > 0.2) { f.eyeOpen = 1.4; f.mouthW = 0.08; f.mouthUp = 0.06; f.mouthDown = 0.07; f.mouthCurve = 0; }
    } else if (this.act === 'fix') {
      f.happy = 1;
    }
    if (!this.dead && this.ohT > 0) {
      // Rett etter spyttet (og rapet): en stor «O»
      { f.mouthW = 0.17; f.mouthUp = 0.16; f.mouthDown = 0.18; f.mouthCurve = 0; f.teeth = 0; f.squint = 0; }
      f.eyeOpen = 1.2;
    } else if (!this.dead && (this.giggleT > 0 || this.happyT > 0) && this.act !== 'air' && this.act !== 'crouch') {
      // Fniser: lukkede, glade øyne og åpen latter
      f.happy = 1;
      if (!angry && !this.sulky) { f.mouthW = 0.3; f.mouthUp = 0.02; f.mouthDown = 0.14; f.mouthCurve = 0.1; }
    }

    const now = this.pose.face;
    const k = Math.min(1, dt * 16);
    for (const key of ['happy', 'angry', 'sulk', 'squint', 'mouthW', 'mouthUp', 'mouthDown', 'mouthCurve', 'teeth', 'strings'] as const) now[key] += (f[key] - now[key]) * k;
    // Blunker innimellom
    this.blinkT -= dt;
    if (this.blinkT < -0.12) this.blinkT = 2 + this.rng() * 3;
    const open = this.blinkT < 0 && f.eyeOpen <= 1.05 ? 0.05 : f.eyeOpen;
    now.eyeOpen += (open - now.eyeOpen) * Math.min(1, dt * 30);
  }

  dispose(): void {
    super.dispose();
    this.rings.dispose();
    this.model.dispose();
    for (const m of [this.shadow, this.warn]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
