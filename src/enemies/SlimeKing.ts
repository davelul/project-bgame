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
import { arc, KING, landingHits, pickAttack, ringHits, spitCount } from './kingMath';
import type { Vec3 } from './monsterMath';

const GREEN = new THREE.Color('#5fd35a');
const RED = new THREE.Color('#ff5a3a');
const STEAM = new THREE.Color('#f2e6e0');
const INNER_COLORS = ['#ff8fb1', '#7ad7ff', '#ffd166', '#c59bff'];

const bodyGeo = new THREE.IcosahedronGeometry(1, 2);
const innerGeo = new THREE.IcosahedronGeometry(1, 1);
const eyeGeo = new THREE.SphereGeometry(1, 12, 9);
const eyeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
const pupilMat = new THREE.MeshStandardMaterial({ color: '#1d1726', roughness: 0.2 });
const mouthGeo = new THREE.CircleGeometry(1, 16, 0, Math.PI);
const mouthMat = new THREE.MeshBasicMaterial({ color: '#3a1838', side: THREE.DoubleSide });
const toothGeo = new THREE.ConeGeometry(1, 1, 4);
const toothMat = new THREE.MeshStandardMaterial({ color: '#fff8e0', roughness: 0.4, flatShading: true });
const browGeo = new THREE.BoxGeometry(1, 1, 1);
const browMat = new THREE.MeshStandardMaterial({ color: '#2a1020', roughness: 0.6 });
const flatGeo = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
const ringGeo = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2);

/** Gullkrone med fem tagger og en edelsten under hver. Brukes også som trofé. */
export function buildCrown(): THREE.Group {
  const crown = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: '#ffcf4a', metalness: 0.6, roughness: 0.3, emissive: '#7a4a00', emissiveIntensity: 0.4, flatShading: true });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.45, 10, 1, true), gold);
  gold.side = THREE.DoubleSide;
  band.castShadow = true;
  crown.add(band);
  const gems = ['#ff4f6d', '#4fc3ff', '#9af7d3'];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 4), gold);
    s.position.set(Math.cos(a), 0.45, Math.sin(a));
    s.castShadow = true;
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13),
      new THREE.MeshStandardMaterial({ color: gems[i % 3], emissive: gems[i % 3], emissiveIntensity: 0.5, roughness: 0.2, flatShading: true }),
    );
    gem.position.set(Math.cos(a) * 1.04, 0.04, Math.sin(a) * 1.04);
    crown.add(s, gem);
  }
  return crown;
}

type Act = 'idle' | 'hop' | 'crouch' | 'air' | 'recover' | 'spit' | 'mouth' | 'hold' | 'launch' | 'fix';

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

  private readonly pivot = new THREE.Group();
  private readonly blob: THREE.Mesh;
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly inner: { m: THREE.Mesh; a: number; b: number; s: number; away: number }[] = [];
  private readonly eyes: THREE.Mesh[] = [];
  private readonly pupils: THREE.Mesh[] = [];
  private readonly brows: THREE.Mesh[] = [];
  private readonly mouth: THREE.Mesh;
  private readonly teeth = new THREE.Group();
  private readonly crown: THREE.Group | null = null;
  private readonly shadow: THREE.Mesh;
  private readonly warn: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly puddles: { m: THREE.Mesh; t: number }[] = [];
  private nextPuddle = 0;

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
  // Sjokkbølgen
  private ringR = -1;
  private ringX = 0;
  private ringZ = 0;
  private ringY = 0;
  private ringHit = false;
  // Slukt magiker
  private struggles = 0;
  holding = false;
  // Sint (fase to)
  private rage = false;
  private rageT = 0;
  // Utseende
  private squashV = 0;
  private squash = 0;
  private crownTilt = 0.18;
  private crownY = 0;
  private crownV = 0;
  private blinkT = 2;
  private giggleT = 0;
  private puff = 0;
  private mouthOpen = 0;
  private time = 0;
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
    this.collider = physics.world.createCollider(R.ColliderDesc.ball(r * 0.88).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)), body);
    this.x = at.x;
    this.z = at.z;
    this.ground = at.y;
    this.hopT = 0.5 + rng() * 0.5;
    this.nextAttack = small ? 1.5 + rng() : 2.5;

    // Kroppen: blank, gjennomsiktig og litt selvlysende
    this.mat = new THREE.MeshStandardMaterial({
      color: GREEN,
      roughness: 0.2,
      metalness: 0.05,
      transparent: true,
      opacity: 0.82,
      flatShading: true,
      emissive: GREEN,
      emissiveIntensity: 0.24,
    });
    this.mat.userData.glow = 0.24;
    this.materials.push(this.mat);
    this.blob = new THREE.Mesh(bodyGeo, this.mat);
    this.blob.castShadow = true;
    this.blob.renderOrder = 2;
    this.pivot.add(this.blob);

    // Slimene han har slukt: tette (ikke gjennomsiktige), så de synes inni ham
    const n = small ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const c = INNER_COLORS[i % INNER_COLORS.length]!;
      const m = new THREE.Mesh(innerGeo, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.3, flatShading: true }));
      this.materials.push(m.material as THREE.MeshStandardMaterial);
      (m.material as THREE.MeshStandardMaterial).userData.glow = 0.35;
      this.pivot.add(m);
      this.inner.push({ m, a: (i / n) * Math.PI * 2, b: rng() * 6, s: (small ? 0.22 : 0.2) + rng() * 0.06, away: 0 });
    }

    // Fjeset (mot +z)
    for (let i = 0; i < 2; i++) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      const pupil = new THREE.Mesh(eyeGeo, pupilMat);
      const brow = new THREE.Mesh(browGeo, browMat);
      brow.visible = false;
      this.eyes.push(eye);
      this.pupils.push(pupil);
      this.brows.push(brow);
      this.pivot.add(eye, pupil, brow);
    }
    this.mouth = new THREE.Mesh(mouthGeo, mouthMat);
    this.mouth.rotation.z = Math.PI;
    this.pivot.add(this.mouth);
    for (let i = -2; i <= 2; i++) {
      const tooth = new THREE.Mesh(toothGeo, toothMat);
      tooth.rotation.z = Math.PI;
      tooth.position.x = i * 0.32;
      this.teeth.add(tooth);
    }
    this.teeth.visible = false;
    this.pivot.add(this.teeth);

    if (this.hasCrown) {
      this.crown = buildCrown();
      this.crown.scale.setScalar(r * 0.42);
      this.pivot.add(this.crown);
    }
    if (opts.sulky) this.crownTilt = 0;

    this.root.add(this.pivot);
    this.root.name = small ? 'slime-king-small' : 'slime-king';
    physics.link(body, this.root);

    // Effektene på bakken
    const fxMat = (color: string, opacity: number) =>
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.shadow = new THREE.Mesh(flatGeo, fxMat('#10220c', 0.4));
    this.warn = new THREE.Mesh(ringGeo, fxMat('#ff5a3a', 0.8));
    this.ring = new THREE.Mesh(ringGeo, fxMat('#e8ffd0', 0.85));
    this.shadow.visible = this.warn.visible = this.ring.visible = false;
    this.fx.add(this.shadow, this.warn, this.ring);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(flatGeo, fxMat('#3f9a3a', 0.5));
      m.visible = false;
      this.fx.add(m);
      this.puddles.push({ m, t: 0 });
    }
    this.fx.name = 'slime-king-fx';

    // De små starter rasende (de er de sinte restene av den store)
    if (small) {
      this.rage = true;
      this.rageT = KING.rageBlend;
    }
  }

  /** Den lille kongen blir slengt ut når den store deler seg. */
  launch(toX: number, toZ: number, w: MonsterWorld): void {
    this.fly(toX, toZ, 0.8, 3, w);
    this.act = 'launch';
  }

  /** Magikeren kaster en formel inni ham: han får vondt i magen. */
  struggle(): void {
    if (this.holding) this.struggles++;
  }

  protected barHeight(): number {
    return this.radius * KING.squash + (this.hasCrown ? this.radius * 0.7 : 0.6);
  }

  protected onHurt(): void {
    if (this.rng() < 0.3) {
      const c = this.centre();
      this.sounds.hurt(c.x, c.y, c.z, this.small ? 0.55 : 1);
    }
    this.squashV += this.small ? 2 : 1.2;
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
    }
    if (this.rage) this.rageT += dt;

    // Snu seg mot magikeren (ikke mens han flyr)
    if (this.act !== 'air' && this.act !== 'launch' && this.act !== 'hold') {
      const want = Math.atan2(px - this.x, pz - this.z);
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 4);
    }

    switch (this.act) {
      case 'idle': {
        if (!w.playerAlive) break;
        this.hopT -= dt;
        this.nextAttack -= dt;
        if (this.nextAttack <= 0) {
          this.nextAttack = this.rage ? KING.attackEveryRage : KING.attackEvery;
          this.startAttack(pickAttack(this.rng, dist, this.swallowT <= 0, this.small), w);
        } else if (this.hopT <= 0) {
          this.hopT = this.rage ? KING.hopEveryRage : KING.hopEvery;
          // Litt søtt innimellom, når du er et stykke unna
          if (!this.rage && this.crown && Math.abs(this.crownTilt) > 0.25 && flat > 8 && this.rng() < 0.5) {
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
        if (this.t > 1.1) this.toIdle();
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
          // Skyggen vokser jo nærmere bakken han kommer
          this.shadow.visible = this.warn.visible = true;
          const s = this.radius * (0.5 + 0.6 * k);
          this.shadow.scale.setScalar(s);
          this.shadow.position.set(this.toX, this.toGround + 0.06, this.toZ);
          this.warn.scale.setScalar(this.radius + KING.landReach);
          this.warn.position.set(this.toX, this.toGround + 0.08, this.toZ);
          (this.warn.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.4 * Math.abs(Math.sin(this.time * 12));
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
        this.puff = Math.min(1, this.t / KING.spitWind);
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

    // Sjokkbølgen ruller utover
    if (this.ringR >= 0) {
      this.ringR += KING.ringSpeed * dt;
      const d = Math.hypot(px - this.ringX, pz - this.ringZ);
      const above = w.player.y - w.groundAt(px, pz);
      if (!this.ringHit && w.playerAlive && ringHits(d, this.ringR, above)) {
        this.ringHit = true;
        w.hurtPlayer(KING.ringDamage * maxHp, this.look.set(this.ringX, this.ringY + 0.5, this.ringZ));
        const n = Math.max(0.01, d);
        w.knockPlayer(((px - this.ringX) / n) * 7, ((pz - this.ringZ) / n) * 7);
        this.giggle();
      }
      if (this.ringR > KING.ringMax) this.ringR = -1;
    }

    // Å komme borti ham gjør vondt
    if (this.act !== 'hold' && this.act !== 'mouth' && this.act !== 'air' && this.lift < 0.5 && dist < 0.2 && this.touchT <= 0 && w.playerAlive) {
      this.touchT = KING.touchEvery;
      w.hurtPlayer(KING.touchDamage * maxHp, this.look.set(this.x, this.ground + 1, this.z));
      const n = Math.max(0.01, flat);
      w.knockPlayer(((px - this.x) / n) * 9, ((pz - this.z) / n) * 9);
    }

    // Damp når han er sint
    if (this.rage && this.rng() < dt * (this.small ? 6 : 12)) {
      const a = this.rng() * Math.PI * 2;
      const top = this.ground + this.lift + this.radius * KING.squash * 1.7;
      w.dust.spawn({ x: this.x + Math.cos(a) * this.radius * 0.4, y: top, z: this.z + Math.sin(a) * this.radius * 0.4, vx: 0, vy: 2 + this.rng() * 1.5, vz: 0, color: STEAM, life: 1 + this.rng() * 0.5, size: 0.4 + this.rng() * 0.3, gravity: -0.5, drag: 1 });
    }

    // Flytt legemet dit han er
    this.body.setNextKinematicTranslation({ x: this.x, y: this.ground + this.radius * KING.squash + this.lift, z: this.z });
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
    this.squashV += 3;
  }

  private land(w: MonsterWorld, maxHp: number): void {
    const big = this.act === 'air';
    this.x = this.toX;
    this.z = this.toZ;
    this.ground = this.toGround;
    this.lift = 0;
    this.squashV -= big ? 9 : 5;
    this.crownV += big ? 5 : 2.5;
    this.crownTilt += (this.rng() - 0.5) * (big ? 0.5 : 0.2);
    this.crownTilt = Math.max(-0.6, Math.min(0.6, this.crownTilt));
    const size = this.small ? 0.55 : 1;
    const c = this.centre();
    this.sounds.land(c.x, c.y, c.z, size, big);
    this.splat(w, big ? 26 : 8);
    if (!big) {
      if (this.act === 'launch') this.nextAttack = 1 + this.rng();
      this.toIdle();
      if (this.rng() < 0.25) this.puddle();
      return;
    }
    this.shadow.visible = this.warn.visible = false;
    this.puddle();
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
    this.ringR = this.radius;
    this.ringX = this.x;
    this.ringZ = this.z;
    this.ringY = this.ground;
    this.ringHit = false;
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
    const mouth = { x: this.x + Math.sin(this.yaw) * this.radius * 0.9, y: this.ground + this.radius * 0.6, z: this.z + Math.cos(this.yaw) * this.radius * 0.9 };
    for (let i = 0; i < this.spitN; i++) {
      const a = this.yaw + (i - (this.spitN - 1) / 2) * 0.45 + (this.rng() - 0.5) * 0.2;
      const s = 6 + this.rng() * 3;
      this.spawnMinion?.(mouth, { x: Math.sin(a) * s, y: 5 + this.rng() * 2, z: Math.cos(a) * s });
    }
    // En av slimene inni ham er borte en stund
    const gone = this.inner.find((s) => s.away <= 0);
    if (gone) gone.away = 8;
    this.squashV -= 4;
    void w;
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
    this.squashV -= 5;
    this.giggle();
  }

  private giggle(): void {
    if (this.giggleT > 0) return;
    this.giggleT = 1;
    const c = this.centre();
    this.sounds.giggle(c.x, c.y, c.z, this.small ? 0.55 : 1);
  }

  private splat(w: MonsterWorld, n: number): void {
    const col = this.mat.color;
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2;
      const s = 3 + this.rng() * 5;
      w.goo.spawn({
        x: this.x + Math.cos(a) * this.radius * 0.9,
        y: this.ground + 0.3,
        z: this.z + Math.sin(a) * this.radius * 0.9,
        vx: Math.cos(a) * s,
        vy: 2 + this.rng() * 4,
        vz: Math.sin(a) * s,
        color: col,
        life: 0.5 + this.rng() * 0.5,
        size: 0.15 + this.rng() * 0.2,
        gravity: 14,
      });
    }
  }

  private puddle(): void {
    const p = this.puddles[this.nextPuddle]!;
    this.nextPuddle = (this.nextPuddle + 1) % this.puddles.length;
    p.t = 0;
    p.m.visible = true;
    p.m.position.set(this.x + (this.rng() - 0.5), this.ground + 0.04, this.z + (this.rng() - 0.5));
    p.m.scale.setScalar(this.radius * (0.8 + this.rng() * 0.5));
    (p.m.material as THREE.MeshBasicMaterial).color.copy(this.mat.color).multiplyScalar(0.75);
  }

  protected dying(dt: number, w: MonsterWorld): void {
    if (this.holding) this.release(w);
    this.shadow.visible = this.warn.visible = this.ring.visible = false;
    void dt;
  }

  onRemoved(w: MonsterWorld): void {
    if (this.holding) this.release(w);
  }

  // --- Tegning ----------------------------------------------------------------

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    const r = this.radius;
    const sq = KING.squash;
    // Fjærene (kropp og krone) i små steg, så de holder seg rolige også når bildet hakker
    const steps = Math.min(30, Math.ceil(dt / 0.008));
    const h8 = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.squashV += (-this.squash * 140 - this.squashV * 9) * h8;
      this.squash += this.squashV * h8;
      this.crownV += (-this.crownY * 120 - this.crownV * 10) * h8;
      this.crownY += this.crownV * h8;
    }
    let s = this.squash * 0.08;
    if (this.act === 'crouch') s -= Math.min(1, this.t / (this.rage ? KING.crouchRage : KING.crouch)) * 0.32;
    if ((this.act === 'air' || this.act === 'hop' || this.act === 'launch') && this.flight > 0) {
      const k = this.t / this.flight;
      s += Math.sin(k * Math.PI) * 0.18;
    }
    // Pust og dirring når han står
    s += Math.sin(this.time * 2.6) * 0.025;
    // Fnising: små raske hopp
    if (this.giggleT > 0) {
      this.giggleT = Math.max(0, this.giggleT - dt);
      s += Math.abs(Math.sin(this.giggleT * 22)) * 0.06;
    }
    if (this.dead) s = -Math.min(1, this.deadT / this.linger) * 0.5;
    const sy = 1 + s;
    const sxz = (1 / Math.sqrt(Math.max(0.3, sy))) * (1 + this.puff * 0.12) * (this.dead ? 1 + this.deadT * 1.5 : 1);
    this.blob.scale.set(r * sxz, r * sq * sy, r * sxz);
    this.pivot.rotation.y = this.yaw;
    // Pivoten står i midten av kroppen
    const h = r * sq * sy;
    const top = h;

    // Farge: grønn → rød når han er sint
    const k = this.rage ? Math.min(1, this.rageT / KING.rageBlend) : 0;
    this.mat.color.copy(GREEN).lerp(RED, k);
    this.mat.emissive.copy(this.mat.color);
    if (this.dead) this.mat.opacity = Math.max(0, 0.82 * (1 - this.deadT / this.linger));

    // Slimene inni ham
    for (const it of this.inner) {
      it.a += dt * 0.5;
      it.away -= dt;
      const show = it.away <= 0 && !this.dead;
      it.m.visible = show;
      it.m.scale.setScalar(r * it.s * (this.act === 'hold' ? 0.8 : 1));
      it.m.position.set(Math.cos(it.a) * r * 0.42 * sxz, Math.sin(this.time * 1.3 + it.b) * h * 0.25 - h * 0.1, Math.sin(it.a) * r * 0.42 * sxz - r * 0.1);
    }

    // Øyne: blunker, myser når han fniser, lukket når han retter på kronen
    this.blinkT -= dt;
    if (this.blinkT < -0.12) this.blinkT = 2 + Math.random() * 3;
    let open = this.blinkT < 0 ? 0.15 : 1;
    if (this.giggleT > 0 || this.act === 'fix') open = 0.2;
    const eyeR = r * (this.small ? 0.22 : 0.19);
    const spread = r * 0.32 * sxz;
    const ey = h * 0.55;
    const ez = r * 0.82 * sxz;
    this.look.set(0, 0, 0);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const eye = this.eyes[i]!;
      eye.scale.set(eyeR, eyeR * open, eyeR * 0.7);
      eye.position.set(side * spread, ey, ez);
      const pupil = this.pupils[i]!;
      pupil.visible = open > 0.5;
      pupil.scale.setScalar(eyeR * 0.55);
      pupil.position.set(side * spread, ey - eyeR * 0.1, ez + eyeR * 0.5);
      // Sinte (eller sure) øyenbryn
      const brow = this.brows[i]!;
      const sulky = !this.hasCrown && this.small;
      brow.visible = k > 0.5 || sulky;
      brow.scale.set(eyeR * 2.2, eyeR * 0.28, eyeR * 0.3);
      brow.position.set(side * spread, ey + eyeR * 1.05, ez + eyeR * 0.2);
      brow.rotation.z = side * (sulky ? 0.3 : -0.4);
    }
    // Munnen: glad halvmåne, større når han spytter eller gaper
    const mw = r * (0.24 + this.puff * 0.05 + this.mouthOpen * 0.35);
    this.mouth.scale.set(mw, mw * (0.55 + this.mouthOpen * 0.9), 1);
    this.mouth.position.set(0, h * 0.18 + this.mouthOpen * h * 0.1, r * 0.92 * sxz);
    this.teeth.visible = k > 0.5 && !this.dead;
    this.teeth.scale.setScalar(mw);
    this.teeth.children.forEach((t) => t.scale.set(0.12, 0.28, 0.12));
    this.teeth.position.set(0, h * 0.18 + this.mouthOpen * h * 0.1, r * 0.94 * sxz);

    // Kronen: spretter når han lander, sitter skjevt
    if (this.crown) {
      this.crown.visible = !this.dead;
      this.crown.position.set(r * 0.12, top * 0.93 + Math.max(0, this.crownY) * 0.3, 0);
      this.crown.rotation.set(0, 0.3, this.crownTilt);
    }

    // Sjokkbølgen og pølene
    this.ring.visible = this.ringR >= 0;
    if (this.ring.visible) {
      this.ring.scale.setScalar(this.ringR);
      this.ring.position.set(this.ringX, this.ringY + 0.1, this.ringZ);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - this.ringR / KING.ringMax);
    }
    for (const p of this.puddles) {
      if (!p.m.visible) continue;
      p.t += dt;
      (p.m.material as THREE.MeshBasicMaterial).opacity = 0.5 * Math.max(0, 1 - p.t / 8);
      if (p.t > 8) p.m.visible = false;
    }
  }

  dispose(): void {
    super.dispose();
    this.fx.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) (m.material as THREE.Material).dispose();
    });
    this.crown?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }
}
