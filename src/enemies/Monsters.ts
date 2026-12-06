/**
 * Alle monstrene i skogen: dukker opp et stykke unna deg, lever, tar skade
 * fra magien og dør (slim sprekker i mindre slim). Alle smell i spillet
 * når hit gjennom `blast`, kuttet gjennom `cut`, og det svarte hullet kan
 * spise dem med `eatNear`.
 */
import type { DamageElement } from '../fx/damageMath';
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SlimeSounds } from '../audio/SlimeSounds';
import type { KingSounds } from '../audio/KingSounds';
import type { SpiderSounds } from '../audio/SpiderSounds';
import type { TrollSounds } from '../audio/TrollSounds';
import type { Explosion } from '../magic/blast';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Monster, MonsterWorld } from './Monster';
import { strokeDistance } from '../magic/cutMath';
import { inZone } from '../magic/gravityMath';
import { nearRay } from '../magic/demonSkullMath';
import { segmentPointDistanceSq } from '../magic/solarBeamMath';
import { Cleaved } from './Cleaved';
import { blastDamage, inStroke, MONSTERS, pickSpawn, roomFor, splitInto, threatOf, type SlimeSize, type Vec3 } from './monsterMath';
import { Slime, SLIME_COLORS } from './Slime';
import { Spider, SPIDER_COLORS, type SpiderColors } from './Spider';
import { Strokes } from './spiderBoss/strokes';
import { Troll, TROLL_SKINS } from './Troll';
import { KING } from './kingMath';
import { Glutton } from './Glutton';
import type { GluttonAsset } from './glutton/GluttonModel';
import { Leshy } from './Leshy';
import type { LeshyAsset } from './leshy/LeshyModel';
import { SlimeKing } from './SlimeKing';
import { KingPuddles } from './KingPuddles';
import type { SpiderBossSounds } from '../audio/SpiderBossSounds';
import { EggSac } from './EggSac';
import { SpiderBoss } from './SpiderBoss';
import { SpiderWebs } from './SpiderWebs';
import { SPIDER_BOSS } from './spiderBossMath';
import type { TrollBossSounds } from '../audio/TrollBossSounds';
import { TrollBoss } from './TrollBoss';
import { TrollHazards } from './TrollHazards';

export class Monsters {
  readonly group = new THREE.Group();
  readonly list: Monster[] = [];
  /** Monstre på eller av (innstillingene). */
  enabled = true;
  /** Dukker det opp nye monstre av seg selv? (Av i overlevelses-modus, der bølgene styrer.) */
  autoSpawn = true;
  /** Hvor mange monstre du har beseiret. */
  defeated = 0;
  /** Kalles når et monster dør (ikke når det svarte hullet spiser det). */
  onDeath?: (m: Monster, x: number, y: number, z: number) => void;
  /** Slimpølene fra Slimkongen (blir liggende til sjefen er slått). */
  readonly puddles = new KingPuddles();
  /** Nettet fra The Spider (på bakken og veggene, til hun er slått). */
  readonly webs: SpiderWebs;
  /** Kampesteiner, stammer, pigger og bølger fra The Troll. */
  readonly hazards: TrollHazards;
  /** Tegnet støv og jord fra trollenes slag (ett tegnekall for alle). */
  /** Tegnet støv fra troll som slår og edderkopper som velter. */
  private readonly dust = new Strokes(400);
  /** Monstre som er kløyvd i to av Dimensjonskuttet. */
  readonly cleaved = new Cleaved();
  /** Verden slik den var i forrige steg (kuttet kommer utenom stegene). */
  private world: MonsterWorld | null = null;
  /** De små trollene The Troll har vekket. */
  private readonly summoned = new Set<Monster>();
  /** En eggsekk klekkes: lag `n` små edderkopper her (settes av main, svermen). */
  onBrood?: (x: number, y: number, z: number, n: number) => void;
  private spawnT = 3;
  private readonly byCollider = new Map<number, Monster>();

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly slimeSounds: SlimeSounds,
    private readonly trollSounds: TrollSounds,
    private readonly spiderSounds: SpiderSounds,
    private readonly kingSounds: KingSounds,
    private readonly spiderBossSounds: SpiderBossSounds,
    private readonly trollBossSounds: TrollBossSounds,
    /** Er (x, z) et lovlig sted å dukke opp (ikke i vann eller hus)? */
    private readonly spawnOk: (x: number, z: number) => boolean,
  ) {
    this.group.name = 'monsters';
    this.group.add(this.cleaved.group);
    this.group.add(this.puddles.mesh);
    this.webs = new SpiderWebs(physics);
    this.webs.onLand = (x, y, z) => this.spiderBossSounds.splat(x, y, z);
    this.webs.onBreak = (x, y, z) => this.spiderBossSounds.tear(x, y, z);
    this.webs.onStuck = (x, y, z) => this.spiderBossSounds.stuck(x, y, z);
    this.webs.onStruggle = (x, y, z) => this.spiderBossSounds.struggle(x, y, z);
    this.group.add(this.webs.group);
    this.hazards = new TrollHazards(trollBossSounds);
    this.group.add(this.hazards.group, this.dust.mesh);
  }

  /** Monsteret med denne collideren, om noen. */
  byHandle(collider: number): Monster | undefined {
    return this.byCollider.get(collider);
  }

  spawnSlime(size: SlimeSize, color: string, at: THREE.Vector3, rng: () => number, vel?: Vec3): Slime {
    const s = new Slime(this.physics, size, color, at, this.slimeSounds, rng);
    if (vel) s.body.setLinvel(vel, true);
    this.list.push(s);
    this.byCollider.set(s.collider.handle, s);
    this.group.add(s.root);
    return s;
  }

  spawnTroll(skin: string, at: THREE.Vector3, rng: () => number): Troll {
    const t = new Troll(this.physics, skin, at, this.trollSounds, rng, this.dust);
    this.list.push(t);
    this.byCollider.set(t.collider.handle, t);
    this.group.add(t.root, t.fx);
    return t;
  }

  /** Leshy, skogvokteren (foreløpig bare fra testpanelet i sandkassen: han har ingen angrep ennå). */
  spawnLeshy(asset: LeshyAsset, w: MonsterWorld, at: { x: number; z: number }): Leshy {
    const { x, z } = this.freeSpot(at);
    const l = new Leshy(this.physics, asset, new THREE.Vector3(x, w.groundAt(x, z) + 0.1, z), this.trollSounds, w.rng, this.dust);
    l.mode = 'chase';
    this.list.push(l);
    this.byCollider.set(l.collider.handle, l);
    this.group.add(l.root);
    return l;
  }

  /** Storeteren (foreløpig bare fra testpanelet i sandkassen: den har ingen angrep ennå). */
  spawnGlutton(asset: GluttonAsset, w: MonsterWorld, at: { x: number; z: number }): Glutton {
    const { x, z } = this.freeSpot(at);
    const g = new Glutton(this.physics, asset, new THREE.Vector3(x, w.groundAt(x, z) + 0.1, z), this.trollSounds, w.rng, this.dust);
    g.mode = 'chase';
    this.list.push(g);
    this.byCollider.set(g.collider.handle, g);
    this.group.add(g.root);
    return g;
  }

  /** Står det noe på `at` (hus, tre, vann), gis nærmeste ledige sted rundt. */
  private freeSpot(at: { x: number; z: number }): { x: number; z: number } {
    for (const r of [0, 3, 6, 9]) {
      for (let i = 0; i < (r ? 8 : 1); i++) {
        const a = (i / 8) * Math.PI * 2;
        const x = at.x + Math.cos(a) * r;
        const z = at.z + Math.sin(a) * r;
        if (this.spawnOk(x, z)) return { x, z };
      }
    }
    // Ingen ledig plass: ytterst i den siste ringen, som før
    const a = (7 / 8) * Math.PI * 2;
    return { x: at.x + Math.cos(a) * 9, z: at.z + Math.sin(a) * 9 };
  }

  spawnSpider(colors: SpiderColors, at: THREE.Vector3, rng: () => number): Spider {
    const s = new Spider(this.physics, colors, at, this.spiderSounds, rng, this.dust);
    this.list.push(s);
    this.byCollider.set(s.collider.handle, s);
    this.group.add(s.root);
    return s;
  }

  /** Slimkongen (eller en av de små han deler seg i). */
  spawnSlimeKing(at: THREE.Vector3, hp: number, rng: () => number, opts: ConstructorParameters<typeof SlimeKing>[5] = {}): SlimeKing {
    const k = new SlimeKing(this.physics, at, hp, this.kingSounds, rng, opts);
    k.boss = true;
    k.mode = 'chase';
    k.spawnPuddle = (x, z, r, color, w) => this.puddles.add(x, z, r, color, w);
    k.spawnMinion = (p, vel) => {
      const color = ['#ff8fb1', '#7ad7ff', '#ffd166', '#c59bff'][Math.floor(rng() * 4)]!;
      const size: SlimeSize = k.small ? 0 : rng() < 0.35 ? 1 : 0;
      this.spawnSlime(size, color, new THREE.Vector3(p.x, p.y, p.z), rng, vel).mode = 'chase';
    };
    this.list.push(k);
    this.byCollider.set(k.collider.handle, k);
    this.group.add(k.root, k.fx);
    return k;
  }

  /** The Spider, med nett, egg og alt. */
  spawnSpiderBoss(w: MonsterWorld, at: { x: number; z: number }, hp: number): SpiderBoss {
    const s = new SpiderBoss(this.physics, new THREE.Vector3(at.x, w.groundAt(at.x, at.z), at.z), hp, this.webs, this.spiderBossSounds, w.rng);
    s.boss = true;
    s.mode = 'chase';
    s.groundFn = (x, z) => w.groundAt(x, z);
    s.eggsAlive = () => this.list.reduce((n, m) => n + (m instanceof EggSac && !m.dead ? 1 : 0), 0);
    s.spawnEgg = (from, to, flight, ground) => {
      const e = new EggSac(this.physics, from, to, flight, ground, w.rng);
      e.mode = 'chase';
      e.onHatch = (x, y, z) => {
        this.spiderBossSounds.hatch(x, y, z);
        this.onBrood?.(x, y, z, SPIDER_BOSS.eggBrood);
      };
      this.list.push(e);
      this.byCollider.set(e.collider.handle, e);
      this.group.add(e.root);
    };
    this.list.push(s);
    this.byCollider.set(s.collider.handle, s);
    this.byCollider.set(s.abdomenCollider.handle, s);
    this.group.add(s.root, s.fx);
    return s;
  }

  /** The Troll, med kampesteiner, trær, pigger og små troll. */
  spawnTrollBoss(w: MonsterWorld, at: { x: number; z: number }, hp: number): TrollBoss {
    const t = new TrollBoss(this.physics, new THREE.Vector3(at.x, w.groundAt(at.x, at.z), at.z), hp, this.hazards, this.trollBossSounds, w.rng);
    t.boss = true;
    t.mode = 'chase';
    t.groundFn = (x, z) => w.groundAt(x, z);
    t.summonedAlive = () => {
      for (const m of this.summoned) if (m.dead || !this.list.includes(m)) this.summoned.delete(m);
      return this.summoned.size;
    };
    t.summon = (x, z) => {
      const skin = TROLL_SKINS[Math.floor(w.rng() * TROLL_SKINS.length)]!;
      const troll = this.spawnTroll(skin, new THREE.Vector3(x, w.groundAt(x, z) + 0.1, z), w.rng);
      troll.mode = 'chase';
      this.summoned.add(troll);
    };
    this.list.push(t);
    this.byCollider.set(t.collider.handle, t);
    this.byCollider.set(t.headCollider.handle, t);
    this.group.add(t.root, t.fx);
    return t;
  }

  /** Sjefen er slått (eller borte): slim, nett, egg og steiner forsvinner. */
  clearBossLeftovers(): void {
    this.puddles.clear();
    this.webs.clear();
    this.hazards.clear();
    this.summoned.clear();
    for (const m of [...this.list]) if (m instanceof EggSac) this.remove(m);
  }

  /** Hvor mye av et smell monsteret med dette legemet tar imot (trollet er tungt). */
  pushResist(body: RAPIER.RigidBody): number {
    if (body.numColliders() === 0) return 1;
    return this.byCollider.get(body.collider(0).handle)?.pushResist ?? 1;
  }

  /** Hvor mange «store slim» som er ute (to middels = ett stort). */
  private slimeLoad(): number {
    let n = 0;
    for (const m of this.list) if (m instanceof Slime) n += m.size === 2 ? 1 : m.size === 1 ? 0.5 : 0.25;
    return n;
  }

  /** Hvor mye trussel som er ute nå (levende monstre, se `threatOf`). */
  threat(): number {
    let n = 0;
    for (const m of this.list) {
      if (m.dead) continue;
      // Leshy og storeteren settes bare ut for hånd (testpanelet), og teller ikke
      if (m.boss || m instanceof EggSac || m instanceof Leshy || m instanceof Glutton) continue;
      n += m instanceof Troll ? threatOf('troll') : m instanceof Spider ? threatOf('spider') : threatOf('slime', (m as Slime).size);
    }
    return n;
  }

  fixedUpdate(dt: number, w: MonsterWorld): void {
    this.world = w;
    if (!this.enabled) {
      if (this.list.length) this.clear();
      return;
    }
    this.puddles.step(dt, w);
    this.webs.step(dt, w);
    this.hazards.step(dt, w);
    // Nye monstre dukker opp et stykke unna
    if (this.autoSpawn) this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = MONSTERS.spawnEvery * (0.7 + w.rng() * 0.6);
      const trolls = this.list.filter((m) => m instanceof Troll && !m.dead).length;
      const spiders = this.list.filter((m) => m instanceof Spider && !m.dead).length;
      const roll = w.rng();
      const threat = this.threat();
      if (spiders < MONSTERS.maxSpiders - 1 && roll < MONSTERS.spiderChance && roomFor(threat, threatOf('spider'))) {
        // Edderkopper kommer gjerne to sammen
        const p = pickSpawn(w.rng, w.player, this.spawnOk);
        if (p) {
          const colors = SPIDER_COLORS[Math.floor(w.rng() * SPIDER_COLORS.length)];
          const n = w.rng() < 0.6 && roomFor(threat, threatOf('spider') * 2) ? 2 : 1;
          for (let i = 0; i < n; i++) {
            const x = p.x + i * 1.6;
            this.spawnSpider(colors, new THREE.Vector3(x, w.groundAt(x, p.z) + 0.1, p.z), w.rng);
          }
        }
      } else if (trolls < MONSTERS.maxTrolls && roll < MONSTERS.spiderChance + MONSTERS.trollChance && roomFor(threat, threatOf('troll'))) {
        const p = pickSpawn(w.rng, w.player, this.spawnOk);
        if (p) {
          const skin = TROLL_SKINS[Math.floor(w.rng() * TROLL_SKINS.length)];
          this.spawnTroll(skin, new THREE.Vector3(p.x, w.groundAt(p.x, p.z) + 0.1, p.z), w.rng);
        }
      } else if (this.slimeLoad() < MONSTERS.maxSlimes && roomFor(threat, threatOf('slime', 1))) {
        const p = pickSpawn(w.rng, w.player, this.spawnOk);
        if (p) {
          const size: SlimeSize = w.rng() < 0.65 && roomFor(threat, threatOf('slime', 2)) ? 2 : 1;
          const color = SLIME_COLORS[Math.floor(w.rng() * SLIME_COLORS.length)];
          this.spawnSlime(size, color, new THREE.Vector3(p.x, w.groundAt(p.x, p.z) + 0.2, p.z), w.rng);
        }
      }
    }
    for (const m of this.list) m.fixedUpdate(dt, w);
    // Monstre du har gått langt fra (og som ikke jager deg) går bort, så de ikke hoper seg opp i den store skogen
    for (const m of [...this.list]) {
      if (m.dead || m.mode !== 'wander') continue;
      const c = m.centre();
      if (Math.hypot(c.x - w.player.x, c.z - w.player.z) > MONSTERS.despawnDistance) this.remove(m);
    }
    // Falt ut av verden?
    for (const m of this.list) if (!m.dead && m.centre().y < -30) m.damage(1e6);
    // De som døde i dette steget, og de som har ligget døde lenge nok
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i];
      if (!m.dead) continue;
      if (!m.handled) this.die(m, w, true);
      if (m.deadT >= m.linger) {
        m.onRemoved(w);
        this.remove(m);
      }
    }
  }

  /** Et sjefsmonster et sted på ringen rundt deg (overlevelses-modus). Gir false hvis det er fullt eller ingen plass. */
  spawnElite(kind: 'troll' | 'spider', w: MonsterWorld, at: { x: number; z: number }, hpScale = 1): boolean {
    const alive = (c: typeof Troll | typeof Spider) => this.list.filter((m) => m instanceof c && !m.dead).length;
    if (kind === 'troll') {
      if (alive(Troll) >= MONSTERS.maxTrolls) return false;
      const skin = TROLL_SKINS[Math.floor(w.rng() * TROLL_SKINS.length)]!;
      const t = this.spawnTroll(skin, new THREE.Vector3(at.x, w.groundAt(at.x, at.z) + 0.1, at.z), w.rng);
      t.mode = 'chase';
      t.elite = true;
      t.maxHp = Math.round(t.maxHp * hpScale);
      t.hp = t.maxHp;
      return true;
    }
    if (alive(Spider) >= MONSTERS.maxSpiders) return false;
    const colors = SPIDER_COLORS[Math.floor(w.rng() * SPIDER_COLORS.length)]!;
    const s = this.spawnSpider(colors, new THREE.Vector3(at.x, w.groundAt(at.x, at.z) + 0.1, at.z), w.rng);
    s.mode = 'chase';
    s.elite = true;
    s.maxHp = Math.round(s.maxHp * hpScale);
    s.hp = s.maxHp;
    return true;
  }

  /**
   * Et sjefsmonster: større, med mye mer liv, og jager deg med en gang.
   * Bryr seg ikke om taket på antall monstre.
   */
  spawnBoss(kind: 'troll' | 'spider', w: MonsterWorld, at: { x: number; z: number }, hp: number, scale: number, look?: string | [string, string]): Monster {
    if (kind === 'spider') return this.spawnSpiderBoss(w, at, hp);
    if (kind === 'troll' && scale === 1 && !look) return this.spawnTrollBoss(w, at, hp);
    const pos = new THREE.Vector3(at.x, w.groundAt(at.x, at.z) + 0.1, at.z);
    const m =
      kind === 'troll'
        ? this.spawnTroll((look as string | undefined) ?? TROLL_SKINS[0]!, pos, w.rng)
        : this.spawnSpider((look as SpiderColors | undefined) ?? SPIDER_COLORS[0]!, pos, w.rng);
    m.boss = true;
    m.maxHp = hp;
    m.hp = hp;
    m.mode = 'chase';
    m.root.scale.setScalar(scale);
    return m;
  }

  /** Et smell: skader monstrene etter avstand (dyttet tar fysikken seg av). */
  blast(point: THREE.Vector3, e: Explosion, mods?: { critChance?: number; critMul?: number; bossDamageMul?: number }): void {
    const critChance = mods?.critChance ?? 0;
    const critMul = mods?.critMul ?? 1.75;
    const bossMul = mods?.bossDamageMul ?? 1;
    for (const m of this.list) {
      if (m.dead) continue;
      const c = m.centre();
      const d = Math.hypot(c.x - point.x, c.y - point.y, c.z - point.z);
      let dmg = blastDamage(d, e.radius, e.damage, m.radius);
      if (dmg <= 0) continue;
      if (m.boss || m instanceof Troll || m instanceof Spider) dmg *= bossMul;
      const isCrit = critChance > 0 && Math.random() < critChance;
      if (isCrit) dmg *= critMul;
      m.damage(dmg, isCrit ? 'crit' : e.element);
      // Satt etter skaden, så smellet selv ikke får bonusen
      if (e.stagger) {
        m.staggerT = Math.max(m.staggerT, e.stagger.seconds);
        m.staggerMul = 1 + e.stagger.bonus;
      }
    }
    this.webs.blast(point, e);
  }

  /**
   * Noe lite som streifer monstrene (en kule i bane): alle innenfor `radius`
   * tar `damage`, og kan ikke streifes igjen før det har gått `gap` sekunder.
   * Store monstre dyttes ikke. Returnerer hvor mange som ble truffet.
   */
  touch(x: number, y: number, z: number, radius: number, damage: number, gap: number, element: DamageElement, mods?: { critChance?: number; critMul?: number; bossDamageMul?: number }): number {
    const critChance = mods?.critChance ?? 0;
    const critMul = mods?.critMul ?? 1.75;
    const bossMul = mods?.bossDamageMul ?? 1;
    let n = 0;
    for (const m of this.list) {
      if (m.dead || m.orbT > 0) continue;
      const c = m.centre();
      const reach = radius + m.radius;
      const dx = c.x - x;
      const dz = c.z - z;
      if (dx * dx + dz * dz > reach * reach || Math.abs(c.y - y) > reach + 0.6) continue;
      let dmg = damage;
      if (m.boss || m instanceof Troll || m instanceof Spider) dmg *= bossMul;
      const isCrit = critChance > 0 && Math.random() < critChance;
      if (isCrit) dmg *= critMul;
      m.damage(dmg, isCrit ? 'crit' : element);
      m.orbT = gap;
      n++;
    }
    return n;
  }

  /**
   * Røtter som bryter opp (Root Spikes): alle innenfor `radius` meter fra
   * (`x`, `z`) tar `damage` og holdes fast i `root` sekunder. Sjefer tar
   * skaden, men holdes ikke fast. Svarer med hvor mange som ble truffet.
   */
  spikes(x: number, z: number, radius: number, damage: number, root: number, element: DamageElement, mods?: { critChance?: number; critMul?: number; bossDamageMul?: number }): number {
    const critChance = mods?.critChance ?? 0;
    const critMul = mods?.critMul ?? 1.75;
    const bossMul = mods?.bossDamageMul ?? 1;
    let n = 0;
    for (const m of [...this.list]) {
      if (m.dead) continue;
      const c = m.centre();
      const reach = radius + m.radius;
      const dx = c.x - x;
      const dz = c.z - z;
      if (dx * dx + dz * dz > reach * reach) continue;
      let dmg = damage;
      if (m.boss || m instanceof Troll || m instanceof Spider) dmg *= bossMul;
      const isCrit = critChance > 0 && Math.random() < critChance;
      if (isCrit) dmg *= critMul;
      m.damage(dmg, isCrit ? 'crit' : element);
      if (!m.boss) m.rootT = Math.max(m.rootT, root);
      n++;
    }
    return n;
  }

  /** Ett enkelt treff (et lyn) på monsteret `m`. Svarer false hvis det allerede er slått. */
  strike(m: Monster, damage: number, element: DamageElement, mods?: { critChance?: number; critMul?: number; bossDamageMul?: number }): boolean {
    if (m.dead || !this.list.includes(m)) return false;
    let dmg = damage;
    if (m.boss || m instanceof Troll || m instanceof Spider) dmg *= mods?.bossDamageMul ?? 1;
    const isCrit = (mods?.critChance ?? 0) > 0 && Math.random() < mods!.critChance!;
    if (isCrit) dmg *= mods?.critMul ?? 1.75;
    m.damage(dmg, isCrit ? 'crit' : element);
    return true;
  }

  /**
   * Demon Skull peker ut et offer: monsteret som ligger nærmest siktelinja fra
   * `pos` langs `dir` (høyst `max` meter ut, og høyst `slack` meter fra linja,
   * målt til kanten av monsteret). Sjefer og eggsekker kan ikke ofres, og
   * elites bare når `elites` er sann. `out.along` og `out.off` er hvor langt
   * ut og hvor langt til siden det ligger.
   */
  pick(pos: Vec3, dir: Vec3, max: number, slack: number, elites: boolean, out: { along: number; off: number }): Monster | null {
    let best: Monster | null = null;
    let bestScore = Infinity;
    const near = { along: 0, off: 0 };
    for (const m of this.list) {
      if (m.dead || m.boss || m instanceof EggSac || m.weightless !== 0 || (m.elite && !elites)) continue;
      const c = m.centre();
      if (!nearRay(pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, max, c.x, c.y, c.z, near)) continue;
      const off = Math.max(0, near.off - m.radius);
      if (off > slack) continue;
      const score = near.along + off * 8;
      if (score >= bestScore) continue;
      best = m;
      bestScore = score;
      out.along = near.along;
      out.off = off;
    }
    return best;
  }

  /**
   * Demon Skull ofrer monsteret `m`: det brenner opp uten å legge igjen noe
   * (asken tegnes av formelen, og et slim deler seg ikke). Teller som slått,
   * og gir erfaring som ellers. False om det ikke kan ofres.
   */
  sacrifice(m: Monster): boolean {
    if (m.dead || m.boss || !this.list.includes(m)) return false;
    const c = m.centre();
    m.dead = true;
    m.handled = true;
    this.defeated++;
    this.onDeath?.(m, c.x, c.y, c.z);
    if (this.world) m.onRemoved(this.world);
    this.remove(m);
    return true;
  }

  /** Solstråle: skader alle monstre (inkludert elites og sjefer) som strålen skjærer gjennom. */
  beam(from: THREE.Vector3, to: THREE.Vector3, radius: number, damage: number, push: number, mods?: { critChance?: number; critMul?: number; bossDamageMul?: number }): number {
    const critChance = mods?.critChance ?? 0;
    const critMul = mods?.critMul ?? 1.75;
    const bossMul = mods?.bossDamageMul ?? 1;
    const dxB = to.x - from.x;
    const dzB = to.z - from.z;
    const hLen = Math.hypot(dxB, dzB) || 1;
    const dirX = dxB / hLen;
    const dirZ = dzB / hLen;
    let struck = 0;
    for (const m of [...this.list]) {
      if (m.dead) continue;
      const c = m.centre();
      const reach = radius + m.radius;
      const seg = segmentPointDistanceSq(c.x, c.y, c.z, from.x, from.y, from.z, to.x, to.y, to.z);
      if (seg.distSq > reach * reach) continue;
      let dmg = damage;
      if (m.boss || m instanceof Troll || m instanceof Spider) dmg *= bossMul;
      const isCrit = dmg > 0 && critChance > 0 && Math.random() < critChance;
      if (isCrit) dmg *= critMul;
      m.damage(dmg, isCrit ? 'crit' : 'solar');
      if (!m.boss && push > 0 && m.body.isDynamic()) {
        const imp = m.body.mass() * m.pushResist * push * 0.22;
        m.body.applyImpulse({ x: dirX * imp, y: 0, z: dirZ * imp }, true);
      }
      struck++;
    }
    return struck;
  }

  /** Kuttet: alt det treffer, deles. Gir hvor mange som ble truffet. */
  cut(eye: Vec3, a: Vec3, b: Vec3, reach: number): Vec3[] {
    const hit: Vec3[] = [];
    for (const m of this.list) {
      if (m.dead) continue;
      const c = m.centre();
      if (inStroke(eye, a, b, reach, c, m.radius)) {
        m.damage(m.boss ? Math.min(m.cutDamage, m.maxHp * 0.05) : m.cutDamage);
        hit.push({ ...c });
      }
    }
    return hit;
  }

  /**
   * Dimensjonskuttet: vanlige monstre innenfor `aoe` meter fra kuttflaten
   * kløyves i to (planet går en tilfeldig vei gjennom hvert av dem), og en
   * sjef mister en del av livet. Gir hvor de som ble truffet var.
   */
  cleave(eye: Vec3, a: Vec3, b: Vec3, reach: number, core: number, aoe: number, bossShare: number, push = 5): Vec3[] {
    const hit: Vec3[] = [];
    const d = { dist: 0, side: 1 };
    const n = new THREE.Vector3(a.x, a.y, a.z).cross(new THREE.Vector3(b.x, b.y, b.z)).normalize();
    const w = this.world;
    for (const m of [...this.list]) {
      if (m.dead) continue;
      const c = m.centre();
      strokeDistance(eye, a, b, reach, c, d);
      const gap = d.dist - m.radius;
      if (gap > aoe) continue;
      hit.push({ ...c });
      if (m.boss) {
        m.damage(m.maxHp * bossShare * (gap <= core ? 1 : 0.5));
        continue;
      }
      m.damage(Math.max(m.cutDamage, m.maxHp * 2));
      if (!m.dead || !w) continue;
      // Død med en gang, uten å dele seg eller bli liggende: halvdelene tar over
      if (!m.handled) this.die(m, w, false);
      m.prepareCleave();
      this.cleaved.groundAt = (x, z) => w.groundAt(x, z);
      const at = new THREE.Vector3(c.x, c.y, c.z);
      // Trykket fra kuttet kaster halvdelene ut til sin side av flaten
      this.cleaved.split(m.root, at, m.radius, m.gore, new THREE.Color(m.goreColor), n.clone().multiplyScalar(d.side * push * (0.6 + Math.random() * 0.8)));
      m.onRemoved(w);
      this.remove(m);
    }
    return hit;
  }

  /**
   * Eclipse: sjokkbølgen har nådd `r` meter ut fra (`x`, `z`). Vanlige
   * monstre innenfor dør med en gang (uten å dele seg), og en sjef mister
   * `bossShare` av livet én gang per kast (`hitBosses` husker hvem).
   * `r` = Infinity tar alle på kartet. Gir hvor de som døde var.
   */
  eclipse(x: number, z: number, r: number, bossShare: number, hitBosses: Set<Monster>): Vec3[] {
    const out: Vec3[] = [];
    const w = this.world;
    for (const m of [...this.list]) {
      if (m.dead) continue;
      const c = m.centre();
      if (Math.hypot(c.x - x, c.z - z) - m.radius > r) continue;
      if (m.boss) {
        if (hitBosses.has(m)) continue;
        hitBosses.add(m);
        m.damage(m.maxHp * bossShare);
        continue;
      }
      out.push({ ...c });
      m.damage(Math.max(m.maxHp * 4, 1e5));
      if (m.dead && !m.handled && w) this.die(m, w, false);
    // Et troll som knuses blir liggende flatt i krateret (og forsteines der)
    if (m.dead && m instanceof Troll) m.flatten();
    }
    return out;
  }

  /** Gravity Crush: et monster ble smelt i bakken på (x, y, z). `died` = det ble knust. */
  onCrushed?: (m: Monster, x: number, y: number, z: number, died: boolean) => void;
  private crushDamage = 0;
  private crushMods: { critChance?: number; critMul?: number; bossDamageMul?: number } | undefined;

  /**
   * Gravity Crush: alle vanlige monstre innenfor `radius` fra (`x`, `z`)
   * mister vekten og stiger `height` m til værs. Sjefer og eggsekker er for
   * tunge og blir stående. Kan kalles hvert steg mens søyla står, så de som
   * går inn i den også løftes. Gir hvor mange som ble løftet nå.
   */
  levitate(x: number, z: number, radius: number, height: number, seedOf: (m: Monster) => number = Math.random): number {
    const w = this.world;
    let n = 0;
    for (const m of this.list) {
      if (m.dead || m.boss || m.weightless !== 0 || m instanceof EggSac) continue;
      const c = m.centre();
      if (!inZone(c.x - x, c.z - z, radius, m.radius)) continue;
      const ground = w ? w.groundAt(c.x, c.z) : c.y - m.radius;
      m.levitate(height, x, z, radius, ground, seedOf(m));
      m.onSlammed = this.slammed;
      n++;
    }
    return n;
  }

  /**
   * Tyngdekraften smeller tilbake: alle som svever, styrter rett ned og er
   * nede etter `fall` sekunder. Skaden (`damage`) tas idet de treffer bakken.
   */
  slam(fall: number, damage: number, mods?: { critChance?: number; critMul?: number; bossDamageMul?: number }): void {
    const w = this.world;
    this.crushDamage = damage;
    this.crushMods = mods;
    for (const m of this.list) {
      if (m.weightless !== 1) continue;
      const c = m.centre();
      const up = c.y - m.radius - (w ? w.groundAt(c.x, c.z) : 0);
      m.plummet(Math.max(18, up / Math.max(fall, 0.02)));
    }
  }

  private readonly slammed = (m: Monster): void => {
    const w = this.world;
    const c = m.centre();
    let dmg = this.crushDamage;
    const mods = this.crushMods;
    if (m instanceof Troll || m instanceof Spider) dmg *= mods?.bossDamageMul ?? 1;
    const crit = !!mods?.critChance && Math.random() < mods.critChance;
    if (crit) dmg *= mods?.critMul ?? 1.75;
    m.damage(dmg, crit ? 'crit' : 'void');
    // Knust: slim sprekker uten å dele seg
    if (m.dead && !m.handled && w) this.die(m, w, false);
    // Et troll som knuses blir liggende flatt i krateret (og forsteines der)
    if (m.dead && m instanceof Troll) m.flatten();
    this.onCrushed?.(m, c.x, c.y, c.z, m.dead);
  };

  /**
   * Smellet i bakken: sjefer (og andre som var for tunge til å løftes) i
   * sonen tar `share` av skaden fra trykket.
   */
  crush(x: number, z: number, radius: number, damage: number, share: number, mods?: { bossDamageMul?: number }): void {
    for (const m of this.list) {
      if (m.dead || m.weightless !== 0 || !(m.boss || m instanceof EggSac)) continue;
      const c = m.centre();
      if (!inZone(c.x - x, c.z - z, radius, m.radius)) continue;
      m.damage(damage * share * (mods?.bossDamageMul ?? 1), 'void');
    }
  }

  /** Det svarte hullet spiser et monster: borte, ingen deling. */
  eat(body: RAPIER.RigidBody): boolean {
    const m = this.list.find((x) => x.body === body);
    if (!m || m.boss) return false;
    if (!m.handled) this.defeated++;
    m.dead = true;
    m.handled = true;
    this.remove(m);
    return true;
  }

  /** Døden: slim sprekker (og deler seg), andre blir liggende en stund. */
  private die(m: Monster, w: MonsterWorld, split: boolean): void {
    m.handled = true;
    this.defeated++;
    const c = m.centre();
    const at = new THREE.Vector3(c.x, c.y, c.z);
    if (m instanceof SlimeKing) {
      // Den store revner i to små konger (før onDeath, så sjefen vet om dem)
      this.goo(at, '#5fd35a', 2, w);
      this.goo(at, '#ff5a3a', 2, w);
      if (!m.small) {
        this.kingSounds.split(c.x, c.y, c.z);
        w.shake(0.6, c.x, c.z);
        const ground = w.groundAt(c.x, c.z);
        for (const side of [-1, 1]) {
          const kid = this.spawnSlimeKing(new THREE.Vector3(c.x, ground, c.z), m.maxHp * KING.splitShare, w.rng, { small: true, crown: side < 0, sulky: side > 0 });
          const a = Math.atan2(w.player.x - c.x, w.player.z - c.z) + side * Math.PI * 0.5;
          kid.launch(c.x + Math.sin(a) * 5, c.z + Math.cos(a) * 5, w);
          m.kids.push(kid);
        }
      } else this.kingSounds.land(c.x, c.y, c.z, 0.55, true);
    }
    if (m instanceof SpiderBoss) {
      this.spiderBossSounds.die(c.x, c.y, c.z);
      w.shake(0.5, c.x, c.z);
      this.goo(at, '#9dff4a', 2, w);
    } else if (m instanceof TrollBoss) {
      this.trollBossSounds.die(c.x, c.y, c.z);
      w.shake(0.8, c.x, c.z);
    } else if (m instanceof EggSac) {
      this.spiderBossSounds.hatch(c.x, c.y, c.z);
      this.goo(at, '#efe9f7', 1, w);
    }
    this.onDeath?.(m, c.x, c.y, c.z);
    if (m instanceof Slime) {
      this.goo(at, m.color, m.size, w);
      this.slimeSounds.pop(c.x, c.y, c.z, m.size);
      if (split) {
        const kids = splitInto(m.size);
        kids.forEach((size, i) => {
          const a = w.rng() * Math.PI * 2 + i * Math.PI;
          const out = 3 + w.rng() * 1.5;
          const off = new THREE.Vector3(Math.cos(a) * m.radius * 0.5, 0.1, Math.sin(a) * m.radius * 0.5);
          const kid = this.spawnSlime(size, m.color, at.clone().add(off).setY(at.y - 0.3), w.rng, { x: Math.cos(a) * out, y: 4.5, z: Math.sin(a) * out });
          kid.mode = 'chase';
        });
      }
    }
  }

  /** Slimsprut i slimets farge. */
  private goo(at: THREE.Vector3, color: string, size: SlimeSize, w: MonsterWorld): void {
    const col = new THREE.Color(color);
    const n = 14 + size * 14;
    for (let i = 0; i < n; i++) {
      const a = w.rng() * Math.PI * 2;
      const s = 2 + w.rng() * 4;
      w.goo.spawn({
        x: at.x,
        y: at.y,
        z: at.z,
        vx: Math.cos(a) * s,
        vy: 2 + w.rng() * 5,
        vz: Math.sin(a) * s,
        color: col.clone().multiplyScalar(0.8 + w.rng() * 0.4),
        life: 0.6 + w.rng() * 0.6,
        size: 0.12 + w.rng() * 0.14 + size * 0.04,
        gravity: 14,
      });
    }
  }

  /** Fjerner et monster uten at det dør (testpanelet). */
  despawn(m: Monster): void {
    if (this.list.includes(m)) this.remove(m);
  }

  private remove(m: Monster): void {
    const i = this.list.indexOf(m);
    if (i >= 0) this.list.splice(i, 1);
    for (const [h, x] of this.byCollider) if (x === m) this.byCollider.delete(h);
    this.group.remove(m.root);
    if (m.fx) this.group.remove(m.fx);
    this.physics.unlink(m.body);
    if (this.physics.alive(m.body)) this.physics.world.removeRigidBody(m.body);
    m.dispose();
  }

  /** Fjerner alle monstrene (monstre slått av, eller ny verden). */
  clear(): void {
    for (const m of [...this.list]) this.remove(m);
    this.cleaved.clear();
    this.puddles.clear();
    this.webs.clear();
    this.hazards.clear();
    this.summoned.clear();
    this.spawnT = 3;
  }

  update(dt: number, camera: THREE.Camera): void {
    for (const m of this.list) m.update(dt, camera);
    this.cleaved.update(dt);
    this.dust.update(dt);
  }
}
