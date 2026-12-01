/**
 * The Spider, den andre sjefen i skogen: en stor, lodden edderkopp, mørk
 * som skogbunnen om natta, med åtte røde, glødende øyne og en hage av
 * lysende sopper og mose på ryggen.
 *
 * Hun går rolig etter deg på åtte lange bein (føttene står på bakken og
 * flytter seg i takt), og holder seg helst et stykke unna. Mellom
 * angrepene:
 * - Nettvolley: løfter bakkroppen og skyter mange nettklumper som lander
 *   rundt deg. Lander en rett på deg, sitter du fast. Nettene blir liggende.
 * - Eggsekker: kaster egg som klekkes til små edderkopper om du ikke
 *   skyter dem i stykker.
 * - Giftsprut: en grønn kjegle foran henne. Står du der, blir du forgiftet.
 * - Nærkamp: står du foran henne, reiser hun seg og kaster seg fram med
 *   et bitt. Står du ved siden av eller bak, løfter hun et bein og
 *   stikker det ned der du står (en rød ring varsler).
 *
 * Under halve livet (fase to) blir hun raskere, soppene gløder rødt, og hun
 * spinner nettvegger i en ring rundt deg med noen få åpninger.
 *
 * Hun er et kinematisk legeme som roterer: smellene dytter henne ikke.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SpiderBossSounds } from '../audio/SpiderBossSounds';
import { GROUP, groups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { Monster, type MonsterWorld } from './Monster';
import type { Vec3 } from './monsterMath';
import { inVenomCone, kneeAt, pickSpiderAttack, SPIDER_BOSS, volleyTargets, wallRing, type SpiderAttack } from './spiderBossMath';
import { SpiderFx } from './spiderBoss/SpiderFx';
import { SHIN, SpiderModel, THIGH, type SpiderLook } from './spiderBoss/SpiderModel';
import type { SpiderWebs } from './SpiderWebs';

const B = SPIDER_BOSS;
const UP = new THREE.Vector3(0, 1, 0);
const VENOM = new THREE.Color('#9dff4a');
const SILK = new THREE.Color('#f3efff');
const EARTH = new THREE.Color('#7a6a55');
const EARTH_LIGHT = new THREE.Color('#c9b48c');
const _col = new THREE.Color();

export { buildSilk } from './spiderBoss/trophy';

type Act = 'walk' | 'bite' | 'stab' | 'volley' | 'eggs' | 'venom' | 'rear';
/** Angrepene forhåndsvisningen kan be om. */
export type SpiderForce = Exclude<Act, 'walk'> | 'rage';

interface Leg {
  /** Hofta i kroppens rom (fram er +z). */
  hip: THREE.Vector3;
  /** Hvor foten helst står, i kroppens rom (vannrett). */
  rest: THREE.Vector3;
  foot: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  stepT: number;
  group: 0 | 1;
  /** Beinpar forfra (0–3) og side (−1 venstre, 1 høyre). */
  pair: number;
  side: number;
}

export class SpiderBoss extends Monster {
  readonly kind = 'spiderBoss' as const;
  readonly radius = B.radius;
  readonly linger = 3.2;
  readonly collider: RAPIER.Collider;
  /** Kula rundt bakkroppen (treff fra kuler). */
  readonly abdomenCollider: RAPIER.Collider;
  readonly fx = new THREE.Group();
  /** Kaster en eggsekk (settes av Monsters). */
  spawnEgg?: (from: THREE.Vector3, to: { x: number; z: number }, flight: number, ground: number) => void;
  /** Hvor mange eggsekker som ligger ute nå (settes av Monsters). */
  eggsAlive?: () => number;

  /** Utseendet (kropp, bein, sopper) og de malte varslene. */
  readonly model = new SpiderModel();
  private readonly sfx = new SpiderFx();
  private readonly legs: Leg[] = [];
  /** Går til angrep av seg selv. Forhåndsvisningen slår det av og bruker `force`. */
  auto = true;

  private x: number;
  private z: number;
  private ground: number;
  private yaw = 0;
  private vx = 0;
  private vz = 0;
  private act: Act = 'walk';
  private t = 0;
  private time = 0;
  private nextAttack = 2.2;
  private lastAttack: SpiderAttack | null = null;
  private biteT = 0;
  private bitten = false;
  /** Hodet dukker ned i bittet (0–1). */
  private dip = 0;
  private stabT = 1;
  private stabLeg: Leg | null = null;
  private readonly stabAt = new THREE.Vector3();
  private stabbed = false;
  private touchT = 0;
  private shots: { x: number; z: number }[] = [];
  private shotI = 0;
  private eggsLeft = 0;
  private eggT = 0;
  private sprayed = false;
  private poisonT = 0;
  private poisonTick = 0;
  private rage = false;
  private rageT = 0;
  private wallT = 0;
  private strafe = 1;
  private strafeT = 0;
  private stepSoundT = 0;
  // Utseende
  private lift = 0;
  private abdTilt = 0;
  private rear = 0;
  private fangOpen = 0;
  /** Hodet feier til siden under giftspruten (rad). */
  private sweep = 0;
  /** Bakkroppen rykker til når hun skyter (0–1). */
  private kick = 0;
  /** Soppene blusser opp (0–1). */
  private flare = 0;
  /** Forkroppen senkes mot bakken før giftspruten (0–1). */
  private crouch = 0;
  private sporeT = 0;
  private dripT = 0;
  private readonly look: SpiderLook = { rear: 0, dip: 0, abdTilt: 0, fangOpen: 0, rage: 0, dead: -1, eyeGlow: 1.2, spinGlow: 0.1, sweep: 0, kick: 0, flare: 0, speed: 0 };
  private readonly hitFrom = new THREE.Vector3();
  private readonly tmp3 = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly yawQ = new THREE.Quaternion();

  constructor(
    physics: PhysicsWorld,
    at: THREE.Vector3,
    hp: number,
    private readonly webs: SpiderWebs,
    private readonly sounds: SpiderBossSounds,
    private readonly rng: () => number,
  ) {
    const R = physics.rapier;
    const body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y + B.height, at.z));
    super(body, hp, { notice: 80, giveUp: 300, reach: 0 });
    this.collider = physics.world.createCollider(R.ColliderDesc.ball(1.25).setTranslation(0, 0, 0.45).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)), body);
    this.abdomenCollider = physics.world.createCollider(R.ColliderDesc.ball(1.5).setTranslation(0, 0.55, -1.75).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)), body);
    this.x = at.x;
    this.z = at.z;
    this.ground = at.y;

    this.root.add(this.model.body);
    this.materials.push(...this.model.materials);
    this.fx.add(this.model.legs, this.sfx.group);
    // Beina (i verdens rom, så føttene kan stå stille på bakken)
    for (const side of [-1, 1] as const) {
      [0.55, 1.15, 1.85, 2.45].forEach((ang, i) => {
        const hip = new THREE.Vector3(side * 0.62, -0.05, 0.85 - i * 0.32);
        const reach = B.legReach * (i === 0 || i === 3 ? 1.02 : 0.92);
        const rest = new THREE.Vector3(side * Math.sin(ang) * reach, 0, Math.cos(ang) * reach + 0.3);
        this.legs.push({ hip, rest, foot: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), stepT: -1, group: ((i + (side > 0 ? 0 : 1)) % 2) as 0 | 1, pair: i, side });
      });
    }
    this.placeFeet();
    this.fx.name = 'spider-boss-fx';
    this.root.name = 'spider-boss';
    physics.link(body, this.root);
  }

  /** Veien hun ser (rad), om hun er ledig, og om hun er i fase to. */
  get facing(): number {
    return this.yaw;
  }

  get idle(): boolean {
    return this.act === 'walk' && !this.dead;
  }

  get raging(): boolean {
    return this.rage;
  }

  /** Forhåndsvisningen: start et angrep nå (eller gå til fase to). */
  force(a: SpiderForce, w: MonsterWorld): void {
    if (this.dead) return;
    if (a === 'rage') {
      if (!this.rage) this.hp = Math.min(this.hp, this.maxHp * B.rageAt * 0.98);
      else this.start('rear', w);
      return;
    }
    if (a === 'rear' && !this.rage) {
      this.rage = true;
      this.rageT = B.rageBlend;
    }
    if (a === 'rear') this.wallT = 0;
    if (a === 'volley' || a === 'eggs' || a === 'venom') this.lastAttack = a;
    this.start(a, w);
  }

  /** Midten av henne: mellom forkroppen og bakkroppen. */
  centre(): Vec3 {
    const c = this.body.translation();
    return { x: c.x - Math.sin(this.yaw) * 0.6, y: c.y + 0.2, z: c.z - Math.cos(this.yaw) * 0.6 };
  }

  private placeFeet(): void {
    for (const l of this.legs) {
      this.toWorld(l.rest, l.foot);
      l.foot.y = this.ground;
    }
  }

  /** Fra kroppens rom (uten høyde) til verden. */
  private toWorld(local: THREE.Vector3, out: THREE.Vector3, x = this.x, z = this.z): THREE.Vector3 {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return out.set(x + local.x * c + local.z * s, local.y, z - local.x * s + local.z * c);
  }

  protected barHeight(): number {
    return 2.6;
  }

  protected onHurt(): void {
    if (this.rng() < 0.12) {
      const c = this.centre();
      this.sounds.hurt(c.x, c.y, c.z);
    }
  }

  private get mouth(): THREE.Vector3 {
    return this.tmp.set(this.x + Math.sin(this.yaw) * 1.6, this.ground + B.height - 0.2 + this.lift, this.z + Math.cos(this.yaw) * 1.6);
  }

  private get spinneret(): THREE.Vector3 {
    const back = 3.6 - this.abdTilt * 0.8;
    return this.tmp2.set(this.x - Math.sin(this.yaw) * back, this.ground + B.height + 0.6 + this.abdTilt * 1.6 + this.lift, this.z - Math.cos(this.yaw) * back);
  }

  // --- Oppførsel ------------------------------------------------------------

  protected think(dt: number, w: MonsterWorld): void {
    this.time += dt;
    this.t += dt;
    this.touchT -= dt;
    this.biteT -= dt;
    this.stabT -= dt;
    const maxHp = w.playerMaxHp;
    const px = w.player.x;
    const pz = w.player.z;
    const flat = Math.hypot(px - this.x, pz - this.z);
    const edge = Math.max(0, flat - 1.4);

    // Fase to
    if (!this.rage && this.hp < this.maxHp * B.rageAt) {
      this.rage = true;
      this.rageT = 0;
      this.wallT = 0;
      this.start('rear', w);
    }
    if (this.rage) {
      this.rageT += dt;
      this.wallT += dt;
    }

    // Snu seg mot magikeren
    const want = Math.atan2(px - this.x, pz - this.z);
    let d = want - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const turn = B.turn * (this.act === 'stab' ? 0 : this.act === 'venom' && this.t > B.venomWindup ? 0.25 : this.act === 'walk' ? 1 : 0.6) * dt;
    this.yaw += Math.max(-turn, Math.min(turn, d));

    let speed = 0;
    let dirX = 0;
    let dirZ = 0;
    switch (this.act) {
      case 'walk': {
        speed = this.rage ? B.walkRage : B.walk;
        const keep = B.keepAway;
        this.strafeT -= dt;
        if (this.strafeT <= 0) {
          this.strafeT = 2 + this.rng() * 2;
          this.strafe = this.rng() < 0.5 ? -1 : 1;
        }
        const close = flat <= B.stabRange;
        if (close) {
          // Du er inntil henne: hun står og snur seg mot deg, klar til å slå
          dirX = 0;
          dirZ = 0;
        } else if (flat > keep + 1) {
          dirX = Math.sin(this.yaw);
          dirZ = Math.cos(this.yaw);
        } else {
          // Sirkler rundt deg (og går litt nærmere når hun er sint)
          const a = want + this.strafe * Math.PI * 0.5;
          const inward = this.rage ? 0.35 : flat < keep - 2 ? -0.3 : 0;
          dirX = Math.sin(a) + Math.sin(want) * inward;
          dirZ = Math.cos(a) + Math.cos(want) * inward;
          speed *= 0.6;
        }
        // Nærkamp: bitt foran, beinstikk ved siden av og bak
        const front = Math.abs(d) < 0.75;
        if (this.auto && flat <= B.biteRange && front && this.biteT <= 0) {
          this.start('bite', w);
          break;
        }
        if (this.auto && close && this.stabT <= 0 && (!front || this.biteT > 0.4)) {
          this.start('stab', w);
          break;
        }
        // Står du inntil henne, kommer angrepene på avstand sjeldnere
        if (!this.auto) break;
        this.nextAttack -= close ? dt * 0.4 : dt;
        if (this.rage && this.wallT >= B.wallEvery) {
          this.start('rear', w);
          break;
        }
        if (this.nextAttack <= 0) {
          const a = pickSpiderAttack(this.rng, flat, this.eggsAlive?.() ?? 0, this.lastAttack);
          this.lastAttack = a;
          this.start(a, w);
        }
        break;
      }
      case 'bite': {
        // Reiser seg og trekker seg litt tilbake, kaster seg fram og smeller kjevene sammen
        const wind = B.biteWindup;
        const fwdX = Math.sin(this.yaw);
        const fwdZ = Math.cos(this.yaw);
        if (this.t < wind) {
          const k = this.t / wind;
          this.fangOpen = k;
          this.rear = 0.5 * Math.sin((k * Math.PI) / 2);
          dirX = -fwdX;
          dirZ = -fwdZ;
          speed = 1.2;
        } else if (this.t < wind + 0.16) {
          // Utfallet
          if (this.dip === 0) {
            this.vx = fwdX * B.biteLunge;
            this.vz = fwdZ * B.biteLunge;
          }
          this.dip = 1;
          this.rear = Math.max(0, 0.5 - (this.t - wind) * 5);
          this.fangOpen = 1;
          dirX = fwdX;
          dirZ = fwdZ;
          speed = B.biteLunge;
          if (!this.bitten && this.t >= wind + 0.1) {
            this.bitten = true;
            this.fangOpen = 0;
            const m = this.mouth;
            this.sounds.bite(m.x, m.y, m.z);
            // Bitt-buen foran kjevene viser hvor hun traff
            this.sfx.slash(m.x + fwdX * 0.9, m.y - 0.35, m.z + fwdZ * 0.9, this.yaw);
            const ahead = (px - this.x) * fwdX + (pz - this.z) * fwdZ;
            if (w.playerAlive && ahead > 0 && Math.hypot(px - m.x, pz - m.z) <= B.biteReach) {
              w.hurtPlayer(B.biteDamage * maxHp, this.hitFrom.set(m.x, w.player.y + 1, m.z));
              const k = B.biteKnock / Math.max(0.1, flat);
              w.knockPlayer((px - this.x) * k, (pz - this.z) * k);
              w.shake(0.3, px, pz);
            }
          }
        } else {
          this.rear = 0;
          speed = 0;
        }
        if (this.t >= wind + 0.6) this.toWalk(0.4);
        break;
      }
      case 'stab': {
        // Løfter et bein høyt og stikker det ned der du står
        const wind = B.stabWindup;
        if (this.t < wind * 0.65) this.stabAt.set(px, w.groundAt(px, pz), pz);
        if (this.t < wind + 0.05) this.sfx.showRing(this.stabAt.x, this.stabAt.y, this.stabAt.z, Math.min(1, this.t / wind), this.t);
        else this.sfx.hideRing();
        if (!this.stabbed && this.t >= wind + 0.07) {
          this.stabbed = true;
          const a = this.stabAt;
          this.sounds.stab(a.x, a.y, a.z);
          w.shake(0.22, a.x, a.z);
          // Støv og jord spruter opp, og en fartsstripe står igjen etter beinet
          this.sfx.impact(a.x, a.y, a.z);
          for (let i = 0; i < 22; i++) {
            const ang = this.rng() * Math.PI * 2;
            const s = 1.5 + this.rng() * 3.5;
            w.dust.spawn({ x: a.x, y: a.y + 0.1, z: a.z, vx: Math.cos(ang) * s, vy: 1.5 + this.rng() * 3.5, vz: Math.sin(ang) * s, color: i % 3 ? EARTH : EARTH_LIGHT, life: 0.5 + this.rng() * 0.3, size: 0.16 + this.rng() * 0.14, gravity: 9 });
          }
          const dx = px - a.x;
          const dz = pz - a.z;
          const dd = Math.hypot(dx, dz);
          if (w.playerAlive && dd <= B.stabRadius + 0.4) {
            w.hurtPlayer(B.stabDamage * maxHp, this.hitFrom.set(a.x, w.player.y + 1, a.z));
            // Bort fra stikket (eller bort fra henne hvis det traff midt på)
            const ox = dd > 0.2 ? dx / dd : (px - this.x) / Math.max(0.1, flat);
            const oz = dd > 0.2 ? dz / dd : (pz - this.z) / Math.max(0.1, flat);
            w.knockPlayer(ox * B.stabKnock, oz * B.stabKnock);
          }
        }
        if (this.t >= wind + 0.5) {
          this.stabLeg = null;
          this.toWalk(0.3);
        }
        break;
      }
      case 'volley': {
        // Løfter bakkroppen, så skytes nettene ett og ett
        this.abdTilt = Math.min(1, this.t / (B.volleyWindup * 0.7));
        if (this.t >= B.volleyWindup) {
          const every = 0.07;
          while (this.shotI < this.shots.length && this.t >= B.volleyWindup + this.shotI * every) {
            const s = this.shots[this.shotI++]!;
            const from = this.spinneret;
            this.webs.shoot(from.x, from.y, from.z, s.x, s.z, B.volleyFlight + this.rng() * 0.3, w);
            // Et lite rekyl for hver klump
            this.kick = 1;
            if (this.shotI % 2 === 1) this.sounds.shoot(from.x, from.y, from.z);
          }
        }
        if (this.shotI >= this.shots.length && this.t >= B.volleyWindup + this.shots.length * 0.07 + 0.4) this.toWalk();
        break;
      }
      case 'eggs': {
        // Senker bakkroppen og kaster egg bakover/til siden
        this.abdTilt = -Math.min(1, this.t / 0.5) * 0.6;
        this.eggT -= dt;
        if (this.t > 0.6 && this.eggsLeft > 0 && this.eggT <= 0) {
          this.eggT = 0.32;
          this.eggsLeft--;
          const from = this.tmp3.copy(this.spinneret);
          this.kick = 1;
          const a = this.yaw + Math.PI + (this.rng() - 0.5) * 2.6;
          const r = B.eggThrowMin + this.rng() * (B.eggThrowMax - B.eggThrowMin);
          const to = { x: this.x + Math.sin(a) * r, z: this.z + Math.cos(a) * r };
          this.spawnEgg?.(from, to, 0.7 + this.rng() * 0.2, w.groundAt(to.x, to.z));
          this.sounds.lay(from.x, from.y, from.z);
        }
        if (this.eggsLeft <= 0 && this.eggT <= -0.3) this.toWalk();
        break;
      }
      case 'venom': {
        const wind = B.venomWindup;
        this.fangOpen = Math.min(1, this.t / wind);
        const cx = this.x + Math.sin(this.yaw) * 1.3;
        const cz = this.z + Math.cos(this.yaw) * 1.3;
        if (this.t < wind) {
          // Varselet vokser fram, og giften drypper fra kjevene
          this.sfx.showCone(cx, this.ground + 0.35, cz, this.yaw, this.t / wind, false, this.t);
          this.dripT -= dt;
          if (this.dripT <= 0) {
            this.dripT = 0.07;
            const m = this.mouth;
            w.goo.spawn({ x: m.x + (this.rng() - 0.5) * 0.5, y: m.y - 0.3, z: m.z + (this.rng() - 0.5) * 0.5, vx: 0, vy: -0.5, vz: 0, color: VENOM, life: 0.5, size: 0.1 + this.rng() * 0.06, gravity: 9 });
          }
        } else {
          if (!this.sprayed) {
            this.sprayed = true;
            const m = this.mouth;
            this.sounds.spray(m.x, m.y, m.z, B.venomSpray);
          }
          this.sfx.showCone(cx, this.ground + 0.35, cz, this.yaw, 1, true, this.t);
          // Hodet feier fra side til side mens hun spruter
          this.sweep = Math.sin((this.t - wind) * Math.PI * 2 * 1.1) * 0.24 * Math.min(1, (this.t - wind) * 6) * Math.min(1, (wind + B.venomSpray - this.t) * 6);
          // Sprut: grønne dråper i kjeglen
          const m = this.mouth;
          const n = Math.ceil(dt * 160);
          for (let i = 0; i < n; i++) {
            const a = this.yaw + (this.rng() * 2 - 1) * B.venomAngle;
            const s = 7 + this.rng() * 8;
            w.goo.spawn({ x: m.x, y: m.y, z: m.z, vx: Math.sin(a) * s, vy: 1 + this.rng() * 2.5, vz: Math.cos(a) * s, color: _col.copy(VENOM).multiplyScalar(0.7 + this.rng() * 0.5), life: 0.55 + this.rng() * 0.3, size: 0.13 + this.rng() * 0.12, gravity: 9, drag: 0.6 });
          }
          if (w.playerAlive && inVenomCone(px - cx, pz - cz, this.yaw)) {
            if (this.poisonT <= 0) this.poisonTick = 0;
            this.poisonT = B.venomTime;
          }
          if (this.t >= wind + B.venomSpray) {
            this.sfx.hideCone();
            this.toWalk();
          }
        }
        break;
      }
      case 'rear': {
        // Reiser seg på bakbeina og spinner nettvegger rundt deg
        this.rear = Math.min(1, this.t / 0.5) * (this.t < 1.4 ? 1 : Math.max(0, 1 - (this.t - 1.4) / 0.4));
        if (this.t >= 0.9 && this.wallT >= 0) {
          this.wallT = -1e9;
          const rings = wallRing(this.rng);
          for (const r of rings) {
            const ax = px + Math.cos(r.a0) * B.wallRadius;
            const az = pz + Math.sin(r.a0) * B.wallRadius;
            const bx = px + Math.cos(r.a1) * B.wallRadius;
            const bz = pz + Math.sin(r.a1) * B.wallRadius;
            this.webs.addWall(ax, az, bx, bz, w);
            // Stramme silkelinjer skytes ut til toppen av hver vegg, med små dotter som følger etter
            const from = this.tmp3.copy(this.spinneret);
            this.sfx.silk(from, this.hitFrom.set(ax, w.groundAt(ax, az) + B.wallHeight, az));
            for (let k = 0; k < 4; k++) {
              const f = (k + 0.5) / 4;
              const tx = ax + (bx - ax) * f;
              const tz = az + (bz - az) * f;
              const s = 0.12 + this.rng() * 0.1;
              w.dust.spawn({ x: from.x, y: from.y, z: from.z, vx: (tx - from.x) * 2.2 * s * 4, vy: 3, vz: (tz - from.z) * 2.2 * s * 4, color: SILK, life: 0.5, size: 0.12, gravity: 6 });
            }
          }
        }
        if (this.t >= 1.8) {
          this.wallT = 0;
          this.rear = 0;
          this.toWalk(0.8);
        }
        break;
      }
    }

    // Beveger seg (vannrett), og følger bakken
    const len = Math.hypot(dirX, dirZ);
    const tvx = len > 0 ? (dirX / len) * speed : 0;
    const tvz = len > 0 ? (dirZ / len) * speed : 0;
    const k = Math.min(1, dt * 4);
    this.vx += (tvx - this.vx) * k;
    this.vz += (tvz - this.vz) * k;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    // Bakken under kroppen: snitt av noen punkter, så hun ikke rykker over steiner
    const g = (w.groundAt(this.x, this.z) * 2 + w.groundAt(this.x + 1.5, this.z) + w.groundAt(this.x - 1.5, this.z) + w.groundAt(this.x, this.z + 1.5) + w.groundAt(this.x, this.z - 1.5)) / 6;
    this.ground += (g - this.ground) * Math.min(1, dt * 6);
    this.lift = this.rear * 0.9 + Math.sin(this.time * 2) * 0.05;
    this.body.setNextKinematicTranslation({ x: this.x, y: this.ground + B.height + this.lift, z: this.z });
    this.yawQ.setFromAxisAngle(UP, this.yaw);
    this.body.setNextKinematicRotation(this.yawQ);

    // Gift som virker
    if (this.poisonT > 0) {
      this.poisonT -= dt;
      this.poisonTick += dt;
      if (this.poisonTick >= 0.25) {
        w.hurtPlayer(B.venomDps * maxHp * this.poisonTick, this.hitFrom.set(w.player.x, w.player.y + 1, w.player.z));
        this.poisonTick = 0;
      }
      if (this.rng() < dt * 16) {
        w.goo.spawn({ x: w.player.x + (this.rng() - 0.5) * 0.7, y: w.player.y + 0.4 + this.rng() * 1.2, z: w.player.z + (this.rng() - 0.5) * 0.7, vx: 0, vy: 0.8, vz: 0, color: VENOM, life: 0.6, size: 0.1, gravity: -0.5 });
      }
    }

    // Å komme borti henne gjør litt vondt
    if (w.playerAlive && edge < 0.15 && this.touchT <= 0) {
      this.touchT = B.touchEvery;
      w.hurtPlayer(B.touchDamage * maxHp, this.hitFrom.set(this.x, w.player.y + 1, this.z));
    }

    // Små, lysende sporer driver opp fra soppene på ryggen
    this.sporeT -= dt;
    if (this.sporeT <= 0) {
      this.sporeT = 0.3 + this.rng() * 0.15;
      this.spore(w, 0.6);
    }
  }

  /** En spore fra en tilfeldig sopp (i soppens farge). */
  private spore(w: MonsterWorld, drift: number): void {
    const color = this.model.capWorld(Math.floor(this.rng() * this.model.capCount), this.tmp3);
    if (color.r + color.g + color.b < 0.15) return;
    w.goo.spawn({ x: this.tmp3.x + (this.rng() - 0.5) * 0.2, y: this.tmp3.y, z: this.tmp3.z + (this.rng() - 0.5) * 0.2, vx: (this.rng() - 0.5) * drift, vy: 0.35 + this.rng() * 0.5, vz: (this.rng() - 0.5) * drift, color, life: 1.6 + this.rng() * 1.2, size: 0.07 + this.rng() * 0.05, gravity: -0.25, drag: 0.8 });
  }

  private start(a: SpiderAttack | 'bite' | 'stab' | 'rear', w: MonsterWorld): void {
    this.act = a;
    this.t = 0;
    this.sfx.hideCone();
    this.rear = 0;
    this.sweep = 0;
    const c = this.centre();
    this.sfx.hideRing();
    this.stabLeg = null;
    const melee = this.rage ? B.meleeRage : 1;
    if (a === 'bite') {
      this.bitten = false;
      this.dip = 0;
      this.biteT = B.biteEvery * melee;
      this.sounds.hiss(c.x, c.y, c.z, 0.4);
      return;
    }
    if (a === 'stab') {
      this.stabbed = false;
      this.stabT = B.stabEvery * melee;
      this.stabAt.set(w.player.x, w.groundAt(w.player.x, w.player.z), w.player.z);
      // Beinet som står nærmest der du er
      let best = Infinity;
      for (const l of this.legs) {
        const f = this.toWorld(l.rest, this.tmp2);
        const dd = Math.hypot(f.x - w.player.x, f.z - w.player.z);
        if (dd < best) {
          best = dd;
          this.stabLeg = l;
        }
      }
      this.sounds.hiss(c.x, c.y, c.z, 0.35);
      return;
    }
    if (a === 'rear') {
      this.sounds.screech(c.x, c.y, c.z);
      w.shake(0.4, c.x, c.z);
      return;
    }
    this.sounds.hiss(c.x, c.y, c.z, a === 'venom' ? B.venomWindup : 0.6);
    if (a === 'volley') {
      this.shots = volleyTargets(this.rng, w.player.x, w.player.z, this.rage ? B.volleyCountRage : B.volleyCount);
      this.shotI = 0;
    } else if (a === 'eggs') {
      this.eggsLeft = Math.min(this.rage ? B.eggCountRage : B.eggCount, B.eggMax - (this.eggsAlive?.() ?? 0));
      this.eggT = 0;
    } else if (a === 'venom') {
      this.sprayed = false;
    }
  }

  private toWalk(extra = 0): void {
    this.act = 'walk';
    this.t = 0;
    this.sfx.hideRing();
    this.stabLeg = null;
    this.sweep = 0;
    this.nextAttack = (this.rage ? B.attackEveryRage : B.attackEvery) * (0.8 + this.rng() * 0.4) + extra;
    this.sfx.hideCone();
  }

  protected dying(dt: number, w: MonsterWorld): void {
    this.sfx.clear();
    this.stabLeg = null;
    this.poisonT = 0;
    this.sweep = 0;
    // En sky av lysende sporer stiger opp mens soppene slukner og hun synker sammen
    this.sporeT -= dt;
    if (this.deadT < 2.4 && this.sporeT <= 0) {
      this.sporeT = this.deadT < 0.8 ? 0.06 : 0.035;
      this.spore(w, 1.4);
      this.spore(w, 1.4);
    }
    // Til slutt synker hun ned i mosen i en sky av støv
    if (this.deadT > 2.2 && this.rng() < dt * 40) {
      const a = this.rng() * Math.PI * 2;
      const r = 1 + this.rng() * 3;
      const cx = this.x - Math.sin(this.yaw) * 0.8;
      const cz = this.z - Math.cos(this.yaw) * 0.8;
      w.dust.spawn({ x: cx + Math.cos(a) * r, y: this.ground + 0.2 + this.rng() * 0.6, z: cz + Math.sin(a) * r, vx: Math.cos(a) * 1.2, vy: 0.6 + this.rng() * 1.2, vz: Math.sin(a) * 1.2, color: this.rng() < 0.5 ? EARTH_LIGHT : EARTH, life: 0.9 + this.rng() * 0.5, size: 0.3 + this.rng() * 0.25, gravity: 0.6, drag: 1 });
    }
  }

  // --- Tegning ----------------------------------------------------------------

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    const r = this.rage ? Math.min(1, this.rageT / B.rageBlend) : 0;
    const dead = this.dead;
    // Til slutt synker hun ned i mosen (se dying)
    const under = dead ? Math.min(1, Math.max(0, (this.deadT - 2.2) / 1)) : 0;
    const underE = under * under * (3 - 2 * under);

    // Det som faller til ro av seg selv
    if (this.act !== 'bite' || this.t > B.biteWindup + 0.16) this.dip *= Math.max(0, 1 - dt * 5);
    if (this.act !== 'volley' && this.act !== 'eggs') this.abdTilt *= Math.max(0, 1 - dt * 4);
    if (this.act !== 'bite' && this.act !== 'venom') this.fangOpen *= Math.max(0, 1 - dt * 6);
    this.kick = Math.max(0, this.kick - dt * 7);
    const venom = this.act === 'venom' && !dead;
    this.crouch += ((venom ? 1 : 0) - this.crouch) * Math.min(1, dt * 5);
    const flare = this.act === 'rear' && this.t < 1.4 && !dead ? 1 : 0;
    this.flare += (flare - this.flare) * Math.min(1, dt * (flare ? 7 : 2.5));
    if (!venom) this.sweep *= Math.max(0, 1 - dt * 8);

    const s = this.look;
    s.rear = this.rear;
    s.dip = this.dip + this.crouch * 0.55;
    s.abdTilt = this.abdTilt;
    s.fangOpen = this.fangOpen;
    s.rage = r;
    s.dead = dead ? this.deadT : -1;
    // Øynene blusser opp når hun går til angrep, mest rett før bittet
    const biteWind = this.act === 'bite' && this.t < B.biteWindup ? this.t / B.biteWindup : 0;
    s.eyeGlow = 1.2 + r * 0.8 + (this.act !== 'walk' ? 0.4 : 0) + biteWind * 0.9;
    s.spinGlow = this.act === 'volley' ? 0.25 + 1.5 * Math.min(1, this.t / (B.volleyWindup * 0.8)) : this.act === 'eggs' ? 0.5 : 0.1;
    s.sweep = this.sweep;
    s.kick = this.kick;
    s.flare = this.flare;
    s.speed = Math.hypot(this.vx, this.vz);
    this.model.body.position.y = -underE * 1.5;
    this.model.body.scale.setScalar(1 - underE * 0.3);
    this.model.update(dt, s);

    // Glimt: på hoggtennene rett før bittet, og på kloa mens beinet holdes oppe
    if (biteWind > 0) {
      const m = this.model.mouth.getWorldPosition(this.tmp3);
      this.sfx.glint(0, m.x, m.y - 0.25, m.z, Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (biteWind - 0.45) / 0.5)))));
    } else this.sfx.glint(0, 0, 0, 0, 0);

    // Beina: føttene står, og flyttes i to grupper når de kommer for langt fra der de vil stå
    const root = this.root.position;
    const yaw = this.yaw;
    const sn = Math.sin(yaw);
    const cs = Math.cos(yaw);
    const speed = s.speed;
    const stepTime = Math.max(0.16, 0.32 - speed * 0.035);
    const torsoY = this.model.torso.position.y - underE * 1.5;
    const groupBusy = [0, 0];
    let claw = 0;
    let curlE = 0;
    for (const l of this.legs) if (l.stepT >= 0) groupBusy[l.group]++;
    for (let i = 0; i < this.legs.length; i++) {
      const l = this.legs[i]!;
      // Hofta i verden (forkroppen kan reise seg)
      const front = l.hip.z > 0.3;
      const hip = this.tmp.set(l.hip.x, l.hip.y + torsoY + (front ? this.rear * 0.9 : 0), l.hip.z);
      const hx = root.x + hip.x * cs + hip.z * sn;
      const hz = root.z - hip.x * sn + hip.z * cs;
      const hy = root.y + hip.y;
      if (dead) {
        // Det siste rykket: beina spriker stivt ut. Så gir de etter, legger seg slapt på mosen og trekker seg litt inn mot kroppen.
        const curl = Math.min(1, Math.max(0, (this.deadT - 0.8) / 1.4));
        curlE = curl * curl * (3 - 2 * curl);
        const k = 1.12 - 0.34 * curlE;
        const ix = root.x + l.rest.x * k * cs + l.rest.z * k * sn;
        const iz = root.z - l.rest.x * k * sn + l.rest.z * k * cs;
        const shake = this.deadT < 0.8 ? Math.sin(this.deadT * 46 + i * 2.4) * 0.12 * (1 - this.deadT / 0.8) : Math.sin(this.deadT * 31 + i * 1.9) * 0.05 * (1 - curl);
        const floor = this.groundAtCache(ix, iz, root.y);
        l.foot.lerp(this.tmp2.set(ix, floor + 0.12 + shake + (this.deadT < 0.4 ? 0.5 * (1 - this.deadT / 0.4) : 0) - underE * 0.8, iz), Math.min(1, dt * (this.deadT < 0.8 ? 12 : 4)));
      } else {
        // Der foten vil stå: litt foran når hun går
        const wx = root.x + l.rest.x * cs + l.rest.z * sn + this.vx * 0.32;
        const wz = root.z - l.rest.x * sn + l.rest.z * cs + this.vz * 0.32;
        const wantFront = front && this.rear > 0.2;
        if (l === this.stabLeg) {
          // Beinstikket: løftes høyt og trekkes tilbake som et spyd med kneet rett opp, så rett ned
          l.stepT = -1;
          const wind = B.stabWindup;
          const tx = this.stabAt.x - hx;
          const tz = this.stabAt.z - hz;
          const tl = Math.hypot(tx, tz) || 1;
          const reach = Math.min(tl * 0.5, 2.6);
          const quiver = Math.sin(this.t * 38) * 0.05 * Math.min(1, this.t / wind);
          const up = this.tmp2.set(hx + (tx / tl) * reach, hy + 3.1 + quiver, hz + (tz / tl) * reach);
          if (this.t < wind) {
            l.foot.lerp(up, Math.min(1, dt * 9));
            claw = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (this.t / wind - 0.35) / 0.6))));
            this.sfx.glint(1, l.foot.x, l.foot.y, l.foot.z, claw);
          } else if (this.t < wind + 0.07) l.foot.lerpVectors(up, this.stabAt, (this.t - wind) / 0.07);
          else l.foot.copy(this.stabAt);
        } else if (l.stepT >= 0) {
          l.stepT += dt / stepTime;
          const k = Math.min(1, l.stepT);
          l.foot.lerpVectors(l.from, l.to, k);
          l.foot.y += Math.sin(k * Math.PI) * 0.7;
          if (k >= 1) {
            l.stepT = -1;
            groupBusy[l.group]--;
            if (this.stepSoundT <= 0) {
              this.sounds.step(l.foot.x, l.foot.y, l.foot.z);
              this.stepSoundT = 0.12;
            }
          }
        } else if (wantFront) {
          // Frambeina i lufta mens hun reiser seg: truende foran bittet, sprikende bredt når hun spinner nettvegger
          const wide = this.act === 'rear';
          const first = l.pair === 0;
          const fwd = wide ? (first ? 1.3 : 1.9) : first ? 1.9 : 1.3;
          const up = wide ? (first ? 3.5 : 1.5) : first ? 1.7 : 0.8;
          const out = l.side * (wide ? (first ? 2.1 : 2.9) : first ? 0.7 : 1.5);
          const wave = Math.sin(this.time * 7 + i * 1.7) * (wide ? 0.22 : 0.1);
          l.foot.lerp(this.tmp2.set(hx + sn * fwd + cs * out, hy + up + wave, hz + cs * fwd - sn * out), Math.min(1, dt * 7));
        } else {
          const far = Math.hypot(l.foot.x - wx, l.foot.z - wz);
          const other = l.group === 0 ? 1 : 0;
          if ((far > 0.8 && groupBusy[other] === 0) || far > 2.4) {
            l.stepT = 0;
            l.from.copy(l.foot);
            l.to.set(wx, 0, wz);
            l.to.y = this.groundAtCache(wx, wz, root.y);
            groupBusy[l.group]++;
          } else if (l.foot.y > root.y - 0.5) {
            // Var foten i lufta (etter å ha reist seg)? Sett den ned.
            l.stepT = 0;
            l.from.copy(l.foot);
            l.to.set(wx, this.groundAtCache(wx, wz, root.y), wz);
          }
        }
      }
      // Kneet: opp og litt ut. Når hun er død faller knærne ned til siden, så beina blir liggende flatt.
      const out = this.tmp2.set(l.foot.x - hx, 0, l.foot.z - hz).normalize();
      const ox = out.x;
      const oz = out.z;
      const flop = l.pair < 2 ? 1 : -1;
      out.set(ox * 0.25 * (1 - curlE) - oz * l.side * flop * curlE, 1 - curlE * 0.72, oz * 0.25 * (1 - curlE) + ox * l.side * flop * curlE);
      const knee = kneeAt({ x: hx, y: hy, z: hz }, l.foot, THIGH, SHIN, out);
      this.model.setLeg(i, hx, hy, hz, knee.x, knee.y, knee.z, l.foot.x, l.foot.y, l.foot.z);
    }
    if (claw <= 0) this.sfx.glint(1, 0, 0, 0, 0);
    this.stepSoundT -= dt;
    this.sfx.update(dt, camera);
  }

  /** Bakkehøyden der en fot skal stå (vi har ikke verden her, så den hentes fra fotens nabo). */
  private groundAtCache(x: number, z: number, rootY: number): number {
    return this.groundFn ? this.groundFn(x, z) : rootY - B.height;
  }

  /** Settes av Monsters, så beina kan finne bakken mellom fysikk-stegene. */
  groundFn: ((x: number, z: number) => number) | null = null;

  dispose(): void {
    super.dispose();
    this.model.dispose();
    this.sfx.dispose();
  }
}
