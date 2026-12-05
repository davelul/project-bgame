/**
 * Det alle monstre har felles: liv, et fysikklegeme magien kan dytte, en
 * livsmåler som vises når de blir truffet, et rødt blink når de tar skade,
 * og valget mellom å vandre, jage og angripe.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Rng } from '../core/random';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Particles } from '../fx/Particles';
import type { DamageElement } from '../fx/damageMath';
import { FIRE_GROUND } from '../magic/fireGroundMath';
import { floatHeight } from '../magic/gravityMath';
import { decideMode, MONSTERS, type MonsterMode, type Senses, type Vec3 } from './monsterMath';

export type MonsterKind = 'slime' | 'troll' | 'spider' | 'king' | 'spiderBoss' | 'egg' | 'trollBoss' | 'leshy' | 'glutton';

/** Det et monster trenger fra resten av spillet hvert steg. */
export interface MonsterWorld {
  physics: PhysicsWorld;
  rng: Rng;
  /** Føttene til magikeren. */
  player: THREE.Vector3;
  playerAlive: boolean;
  groundAt(x: number, z: number): number;
  /** Brenner det i gresset her? */
  burningAt(x: number, z: number): boolean;
  /** Brennende bakke etter en Fireball: skade per sekund ved (x, z), 0 der det ikke brenner. */
  fireAt?(x: number, z: number): number;
  /** Gjør skade på magikeren fra `from`. */
  hurtPlayer(amount: number, from: THREE.Vector3): void;
  /** Magikeren går tregere akkurat nå (andel av vanlig fart, f.eks. i slim). */
  slowPlayer(factor: number): void;
  /** Dytter magikeren bort (m/s). */
  knockPlayer(x: number, z: number): void;
  /** Magikerens maks liv (sjefene gjør skade som en andel av det). */
  readonly playerMaxHp: number;
  /** Et monster sluker magikeren og holder ham på `at`. Gir false hvis det ikke går (skjold, besvimt). */
  grabPlayer(by: Monster & { struggle(): void }, at: Vec3): boolean;
  /** Skade fra monsteret som holder magikeren (andre monstre når ham ikke da). */
  hurtHeld(amount: number): void;
  /** Flytter magikeren som holdes fast (hånda til trollet beveger seg). */
  holdAt(at: Vec3): void;
  /** Spytter (eller kaster) magikeren ut på `at`, med et dytt bortover og eventuelt opp (m/s). */
  releasePlayer(at: Vec3, knockX: number, knockZ: number, up?: number): void;
  goo: Particles;
  /** Støv og grus (trollets slag og skritt). */
  dust: Particles;
  /** Rister kameraet (0–1), f.eks. når trollet slår i bakken nær deg. */
  shake(amount: number, x: number, z: number): void;
}

const BAR_W = 1.1;

export abstract class Monster {
  abstract readonly kind: MonsterKind;
  /** Ytterste del av kroppen (m), for treff og smell. */
  abstract readonly radius: number;
  readonly root = new THREE.Group();
  hp: number;
  dead = false;
  /** En elite i overlevelses-modus (slipper alltid en livskule når den dør). */
  elite = false;
  /** Tid siden det døde (s). */
  deadT = 0;
  /** Så lenge det blir liggende etter døden før det fjernes (s). */
  readonly linger: number = 0;
  /** Skaden kuttet gjør (et slim deles alltid). */
  readonly cutDamage: number = 1e6;
  /** Ting i verden som hører til monsteret (skygger, ringer), legges rett i scenen. */
  readonly fx: THREE.Object3D | null = null;
  /** Hvor mye av dyttet fra smell det tar imot (1 = alt). */
  readonly pushResist: number = 1;
  /** Hva som spruter når det kløyves av Dimensjonskuttet: slim, blod eller stein. */
  readonly gore: 'slime' | 'blood' | 'stone' = 'blood';
  /** Fargen på det som spruter (slim). */
  get goreColor(): string {
    return '#8a1420';
  }
  /** Rett før det kløyves: det som ikke skal følge med halvdelene, tas bort. */
  prepareCleave(): void {
    this.bar.visible = false;
  }
  /** Er døden alt telt og tatt hånd om? */
  handled = false;
  mode: MonsterMode = 'wander';
  /** Vrir du deg løs fra dette monsterets grep med bevegelsestastene (i stedet for med formler)? */
  readonly mashToEscape: boolean = false;
  /** Hvor langt du har kommet med å vri deg løs (0–1), for skjermen. */
  get struggleProgress(): number {
    return 0;
  }
  /** Et sjefsmonster: tåler mye, kan ikke spises av det svarte hullet, og kuttet tar bare en bit. */
  boss = false;
  /** Stagger: tar `staggerMul` ganger så mye skade fra alt så lenge (s). */
  staggerT = 0;
  /** Truffet av en kule i bane (Arcane Orbs): kan ikke treffes igjen av dem før denne er 0 (s). */
  orbT = 0;
  /** Holdt fast av røtter (Root Spikes): står stille og gjør ingenting så lenge (s). Sjefer holdes ikke fast. */
  rootT = 0;
  staggerMul = 1;
  /** Brenner videre så lenge (s), med så mye skade per sekund. */
  burnT = 0;
  burnDps = 0;
  /** Gravity Crush: 0 = står på bakken, 1 = svever vektløst, 2 = smelles i bakken. */
  weightless: 0 | 1 | 2 = 0;
  private floatT = 0;
  private floatSeed = 0;
  private floatGround = 0;
  private floatBase = 0;
  private floatHeight = 0;
  private floatCx = 0;
  private floatCz = 0;
  private floatR = 1;
  private floatGravity = 1;
  private slamSpeed = 0;
  protected attackT = 0;
  protected flashT = 0;
  protected barT = 0;
  protected readonly materials: (THREE.MeshStandardMaterial | THREE.MeshLambertMaterial)[] = [];
  private readonly bar = new THREE.Group();
  private readonly barFill: THREE.Mesh;
  private barStaggered = false;

  constructor(
    readonly body: RAPIER.RigidBody,
    public maxHp: number,
    protected readonly senses: Senses,
  ) {
    this.hp = maxHp;
    // Livsmåleren over hodet
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(BAR_W + 0.1, 0.22), new THREE.MeshBasicMaterial({ color: '#2a1f2e', transparent: true, opacity: 0.75, depthWrite: false }));
    this.barFill = new THREE.Mesh(new THREE.PlaneGeometry(BAR_W, 0.13), new THREE.MeshBasicMaterial({ color: '#ff5f6d', transparent: true, depthWrite: false }));
    this.barFill.position.z = 0.005;
    // Bakgrunnen først, så fyllet oppå
    bg.renderOrder = 8;
    this.barFill.renderOrder = 9;
    this.bar.add(bg, this.barFill);
    this.bar.visible = false;
    this.bar.renderOrder = 8;
    this.root.add(this.bar);
  }

  /** Midten av kroppen i verden. */
  centre(): Vec3 {
    return this.body.translation();
  }

  /**
   * Hver gang et monster tar skade (for skadetallene): hvor mye det faktisk
   * mistet, elementet, og om det er jevn skade (brann) som skal samles opp.
   */
  static onDamaged?: (m: Monster, lost: number, element: DamageElement, dot: boolean) => void;

  /** Tar skade. Gir true hvis det døde av det. */
  damage(amount: number, element: DamageElement = 'physical', dot = false): boolean {
    if (this.dead || amount <= 0) return false;
    // Stagger: alt gjør mer skade en liten stund etter et Force Blast
    if (this.staggerT > 0) amount *= this.staggerMul;
    Monster.onDamaged?.(this, Math.min(amount, Math.max(0, this.hp)), element, dot);
    this.hp -= amount;
    this.flashT = 0.18;
    this.barT = 3;
    this.onHurt(amount);
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      return true;
    }
    return false;
  }

  /**
   * Gravity Crush: monsteret mister vekten og stiger til værs i søyla rundt
   * (`cx`, `cz`), der det blir hengende og tumle til `plummet` kalles.
   */
  levitate(height: number, cx: number, cz: number, radius: number, ground: number, seed: number): void {
    if (this.dead || this.weightless !== 0) return;
    this.weightless = 1;
    this.floatT = 0;
    this.floatSeed = seed;
    this.floatGround = ground;
    // Det svever fra der det sto: store monstre har midten sin høyere enn radiusen
    this.floatBase = Math.max(this.radius, this.body.translation().y - ground);
    this.floatHeight = height;
    this.floatCx = cx;
    this.floatCz = cz;
    this.floatR = radius;
    const b = this.body;
    this.floatGravity = b.gravityScale();
    b.setGravityScale(0, true);
    // Kroppen får tumle fritt mens den svever
    b.lockRotations(false, true);
    const a = seed * 39.7;
    // De store og tunge velter seg sakte rundt, småkrypene tumler
    const spin = ((0.5 + seed * 1.1) / Math.max(0.6, this.radius)) * (this.radius > 0.75 ? 0.4 : 1);
    b.setAngvel({ x: Math.cos(a) * spin, y: (seed - 0.5) * 1.2, z: Math.sin(a) * spin }, true);
    this.barT = 0;
    this.onWeightless(true);
  }

  /** Tyngdekraften smeller tilbake: rett ned i `speed` m/s. */
  plummet(speed: number): void {
    if (this.weightless !== 1) return;
    this.weightless = 2;
    this.floatT = 0;
    this.slamSpeed = speed;
  }

  /**
   * Svevingen og fallet, steg for steg. Gir true i det steget monsteret
   * treffer bakken (da står det oppreist igjen og har vekten sin tilbake).
   */
  private drift(dt: number, w: MonsterWorld): boolean {
    const b = this.body;
    const c = b.translation();
    this.floatT += dt;
    if (this.weightless === 1) {
      // Stiger mot høyden sin, og driver sakte rundt i søyla uten å forlate den
      const want = this.floatGround + this.floatBase + floatHeight(this.floatT, this.floatHeight, this.floatSeed);
      const dx = c.x - this.floatCx;
      const dz = c.z - this.floatCz;
      const d = Math.hypot(dx, dz) || 1e-4;
      const turn = (this.floatSeed < 0.5 ? -1 : 1) * 0.45;
      const inward = Math.max(0, d - (this.floatR - this.radius - 0.4)) * 2.5;
      b.setLinvel({ x: (-dz / d) * turn - (dx / d) * inward, y: (want - c.y) * 5, z: (dx / d) * turn - (dz / d) * inward }, true);
      return false;
    }
    b.setLinvel({ x: 0, y: -this.slamSpeed, z: 0 }, true);
    const floor = w.groundAt(c.x, c.z);
    if (c.y - this.radius > floor + 0.25 && this.floatT < 0.6) return false;
    // Nede
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.settle();
    return true;
  }

  /** Oppreist igjen, med vekten tilbake (nede etter smellet, eller drept mens det svevde). */
  private settle(): void {
    if (this.weightless === 0) return;
    this.weightless = 0;
    const b = this.body;
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    b.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    b.lockRotations(true, true);
    b.setGravityScale(this.floatGravity, true);
    this.onWeightless(false);
  }

  /** Kalles når monsteret mister vekten (true) og når det er nede igjen (false). */
  protected onWeightless(_on: boolean): void {}
  /** Satt av `Monsters`: monsteret traff bakken i smellet. */
  onSlammed?: (m: Monster) => void;

  /** Avstand fra kanten av monsteret til magikerens kropp. */
  protected distanceToPlayer(w: MonsterWorld): number {
    const c = this.centre();
    const p = w.player;
    // Magikerens kropp er en kapsel fra føttene og 1.8 m opp
    const py = Math.min(Math.max(c.y, p.y + 0.4), p.y + 1.4);
    return Math.max(0, Math.hypot(c.x - p.x, c.y - py, c.z - p.z) - this.radius - 0.4);
  }

  fixedUpdate(dt: number, w: MonsterWorld): void {
    if (this.dead) {
      this.settle();
      this.deadT += dt;
      this.dying(dt, w);
      return;
    }
    // Vektløs: verken tenker, går eller angriper
    if (this.weightless !== 0) {
      this.staggerT = Math.max(0, this.staggerT - dt);
      if (this.drift(dt, w)) this.onSlammed?.(this);
      return;
    }
    const c = this.centre();
    const dist = this.distanceToPlayer(w);
    this.mode = decideMode(this.mode, dist, this.senses, w.playerAlive);
    this.attackT -= dt;
    this.staggerT = Math.max(0, this.staggerT - dt);
    this.orbT = Math.max(0, this.orbT - dt);
    const low = c.y - w.groundAt(c.x, c.z) < this.radius * 2 + 0.3;
    if (low && w.burningAt(c.x, c.z)) this.damage(MONSTERS.burn * dt, 'fire', true);
    // Brennende bakke: tar fyr, og brenner litt videre etter at det har kommet seg ut
    const fire = low && w.fireAt ? w.fireAt(c.x, c.z) : 0;
    if (fire > 0) {
      this.burnT = FIRE_GROUND.linger;
      this.burnDps = fire;
    }
    if (this.burnT > 0) {
      this.burnT = Math.max(0, this.burnT - dt);
      if (this.damage(this.burnDps * dt, 'fire', true)) return;
    }
    // Holdt fast av røtter: kommer seg ikke av flekken (men faller som vanlig hvis det er i lufta)
    if (this.rootT > 0) {
      this.rootT = Math.max(0, this.rootT - dt);
      if (this.body.isDynamic()) {
        const v = this.body.linvel();
        this.body.setLinvel({ x: 0, y: Math.min(v.y, 0), z: 0 }, true);
        return;
      }
    }
    this.think(dt, w, dist);
  }

  /** Oppførselen til hver type monster. */
  protected abstract think(dt: number, w: MonsterWorld, dist: number): void;
  protected abstract onHurt(amount: number): void;
  /** Hvor høyt over midten livsmåleren henger. */
  protected barHeight(): number {
    return this.radius + 0.45;
  }
  /** Hva som skjer mens det ligger dødt (før det fjernes). */
  protected dying(_dt: number, _w: MonsterWorld): void {}
  /** Rett før det fjernes fra verden (ikke når det svarte hullet spiser det). */
  onRemoved(_w: MonsterWorld): void {}

  update(dt: number, camera: THREE.Camera): void {
    this.flashT = Math.max(0, this.flashT - dt);
    const f = this.flashT / 0.18;
    for (const m of this.materials) m.emissiveIntensity = (m.userData.glow ?? 0) + f * 0.9;
    // Stagger vises på livsmåleren: den blir lilla så lenge monsteret tar ekstra skade
    const staggered = this.staggerT > 0;
    if (staggered !== this.barStaggered) {
      this.barStaggered = staggered;
      (this.barFill.material as THREE.MeshBasicMaterial).color.set(staggered ? '#b9a2ff' : '#ff5f6d');
    }
    if (staggered) this.barT = Math.max(this.barT, 0.2);
    // Livsmåleren vender mot kameraet
    this.barT -= dt;
    this.bar.visible = this.barT > 0 && !this.dead;
    if (this.bar.visible) {
      this.bar.position.set(0, this.barHeight(), 0);
      camera.getWorldQuaternion(this.bar.quaternion);
      // Røttene roterer ikke (låst rotasjon), men pass på likevel
      this.bar.quaternion.premultiply(this.root.quaternion.clone().invert());
      const k = Math.max(0, this.hp / this.maxHp);
      this.barFill.scale.x = Math.max(0.001, k);
      this.barFill.position.x = -(BAR_W * (1 - k)) / 2;
    }
  }

  dispose(): void {
    for (const m of this.materials) m.dispose();
    this.bar.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    });
  }
}
