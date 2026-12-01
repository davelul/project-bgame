/**
 * The Troll, sluttsjefen i skogen: et eldgammelt fjelltroll av stein og
 * mose, så stort som et hus. Ryggen er en fjellside med steiner, mose og små
 * furuer, skjegget er langt og grått, øynene gløder svakt gult, og klubba er
 * en hel furu med røttene på.
 *
 * Han tramper rett mot deg. På avstand:
 * - Kampestein: river en stein opp av bakken og kaster den. Den ruller mot deg.
 * - Tre: river opp en furu og slenger den. Stammen ruller mot deg (hopp!).
 * - Stamp: steinpigger skyter opp i en linje mot deg (sprekker varsler).
 * - Klubbeslag: sjokkbølge langs bakken (hopp!).
 * - Brøl: rister skogen og vekker små troll rundt deg.
 * I nærkamp slår han med furua (rett ned eller feiende til siden), stamper,
 * eller griper deg og kaster deg langt. Du vrir deg løs med bevegelsestastene.
 *
 * Under halve livet blir han en steinkjempe: huden blir grå stein med
 * glødende sprekker, han blir raskere og slår oftere, og hvert skritt sender
 * små jordskjelv bortover bakken.
 *
 * Han er et kinematisk legeme som roterer: smellene dytter ham ikke.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrollBossSounds } from '../audio/TrollBossSounds';
import { GROUP, groups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { curve, tube } from '../player/apprentice/build';
import { addOutline } from '../world/painted/outline';
import { solidPaint } from '../world/painted/paint';
import { DEATH } from './forestTroll/ForestTroll';
import { Monster, type MonsterWorld } from './Monster';
import { plain, tint } from './spiderBoss/shapes';
import { arcGeometry, CHUNK, PUFF, Strokes, sweepMaterial } from './spiderBoss/strokes';
import { MOUNTAIN_PACE, MountainTroll, type BossAct } from './trollBoss/MountainTroll';
import type { TrollHazards } from './TrollHazards';
import { angleTo, pickTrollAttack, pickTrollMelee, spikeLine, swipeHits, TROLL_BOSS, type TrollAttack, type TrollMelee } from './trollBossMath';

const B = TROLL_BOSS;
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const DUST = new THREE.Color('#c9b894');
const DUST_EDGE = new THREE.Color('#6b5a40');
const SOIL = new THREE.Color('#6d5438');
const SOIL_EDGE = new THREE.Color('#2e2118');
const ROCK = new THREE.Color('#8d8b86');
const ROCK_EDGE = new THREE.Color('#33312e');
const EMBER = new THREE.Color('#ffb040');
const EMBER_EDGE = new THREE.Color('#c2410c');

/** Den store tanna på et lærbånd. Troféet fra The Troll. */
export function buildTooth(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'tooth';
  const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Tanna: en krum, gulnet hoggtann med mørk rot og riller langs siden
  const ivory = new THREE.Color('#f3e8c8');
  const stain = new THREE.Color('#b89a62');
  const rootCol = new THREE.Color('#7d6240');
  const tooth = tube(curve([v3(0.05, 0.62, 0), v3(0, 0.25, 0), v3(-0.06, -0.3, 0), v3(0.05, -0.8, 0), v3(0.26, -1.12, 0)], 20), (t) => 0.4 * Math.pow(Math.sin(Math.min(1, 0.22 + t * 0.9) * Math.PI * 0.5), 0.6) * (1 - Math.pow(t, 2.2)) + 0.012, 12);
  tooth.deleteAttribute('uv');
  tooth.computeVertexNormals();
  tint(tooth, (p, _n, out) => {
    const groove = 0.5 + 0.5 * Math.sin(Math.atan2(p.z, p.x) * 7 + p.y * 1.5);
    const up = Math.min(1, Math.max(0, (p.y - 0.15) / 0.5));
    out.copy(ivory).lerp(stain, 0.25 * groove + 0.35 * up).lerp(rootCol, up * up * 0.75);
  });
  const toothMesh = new THREE.Mesh(plain(tooth), solidPaint('#ffffff', { wrap: 0.6, shade: 0.6, gloss: 0.35, rim: 0.2 }, { vertexColors: true, emissive: '#f1d79a', emissiveIntensity: 0.3 }));
  toothMesh.castShadow = true;
  g.add(addOutline(toothMesh, 0.03, '#3d2a1c'));

  // Lærbåndet: surret tre ganger rundt rota, med en løkke opp til å henge den i
  const strap: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const pts: THREE.Vector3[] = [];
    const y = 0.3 + i * 0.1;
    for (let k = 0; k <= 20; k++) {
      const a = (k / 20) * Math.PI * 2 + i * 0.7;
      pts.push(v3(0.02 + Math.cos(a) * 0.4, y + Math.sin(a + i) * 0.035, Math.sin(a) * 0.4));
    }
    strap.push(plain(tube(pts, () => 0.045, 6)));
  }
  strap.push(plain(tube(curve([v3(-0.36, 0.42, 0), v3(-0.52, 0.9, 0.04), v3(-0.2, 1.3, 0), v3(0.24, 1.3, 0), v3(0.56, 0.9, -0.04), v3(0.4, 0.42, 0)], 24), () => 0.04, 6)));
  const knot = new THREE.IcosahedronGeometry(0.1, 1);
  knot.translate(0.02, 0.4, 0.42);
  strap.push(plain(knot));
  const strapGeo = mergeGeometries(strap.map((s) => (s.deleteAttribute('uv'), s)))!;
  const leather = new THREE.Mesh(strapGeo, solidPaint('#7a5232', { wrap: 0.55, shade: 0.55 }));
  leather.castShadow = true;
  g.add(addOutline(leather, 0.022, '#2e1d12'));
  return g;
}

type Act = BossAct;
/** Det forhåndsvisningen kan be ham om: et angrep, eller fase to. */
export type TrollForce = TrollAttack | TrollMelee | 'rage';

export class TrollBoss extends Monster {
  readonly kind = 'trollBoss' as const;
  readonly radius = B.radius;
  /** Statuen knuses etter 2,4 s, og steinhaugen blir liggende en stund. */
  readonly linger = DEATH.shatter + 6.5;
  readonly collider: RAPIER.Collider;
  readonly headCollider: RAPIER.Collider;
  readonly fx = new THREE.Group();
  /** Du vrir deg løs fra grepet med bevegelsestastene. */
  readonly mashToEscape = true;
  /** Vekker et lite troll på (x, z) (settes av Monsters). */
  summon?: (x: number, z: number) => void;
  /** Hvor mange små troll han har vekket som fortsatt lever (settes av Monsters). */
  summonedAlive?: () => number;
  /** Bakken der føttene står (settes av Monsters, for tegningen). */
  groundFn: ((x: number, z: number) => number) | null = null;
  /** Velger han angrep selv? (Forhåndsvisningen skrur dette av og bruker `force`.) */
  auto = true;

  /** Kroppen: modellen, skjelettet og animasjonen. */
  readonly troll = new MountainTroll();
  private readonly pivot = new THREE.Group();
  /** Tegnet støv, jord og steinsprut (ett tegnekall). */
  private readonly strokes = new Strokes(360);
  /** Penselstrøkene etter klubba i feieslaget, og lydringene fra brølet. */
  private readonly sweeps: { m: THREE.Mesh; mat: THREE.ShaderMaterial; t: number }[] = [];
  private readonly rings: { m: THREE.Mesh; t: number }[] = [];
  private readonly ringDir = new THREE.Vector3();
  private readonly ringFrom = new THREE.Vector3();

  private x: number;
  private z: number;
  private ground: number;
  private yaw = 0;
  private speed = 0;
  private act: Act = 'walk';
  private t = 0;
  private time = 0;
  private nextAttack = 2.5;
  private meleeT = 0.6;
  private grabT = 3;
  private roarT = 8;
  private lastAttack: TrollAttack | null = null;
  private lastMelee: TrollMelee | null = null;
  private struck = false;
  private released = false;
  private touchT = 0;
  private rage = false;
  private rageT = 0;
  private struggles = 0;
  private holding = false;
  private walkK = 0;
  private hurtT = 0;
  private deathT = 0;
  private crumbs = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly hitFrom = new THREE.Vector3();
  private readonly yawQ = new THREE.Quaternion();

  constructor(
    physics: PhysicsWorld,
    at: THREE.Vector3,
    hp: number,
    private readonly hazards: TrollHazards,
    private readonly sounds: TrollBossSounds,
    private readonly rng: () => number,
  ) {
    const R = physics.rapier;
    const body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y + B.centreY, at.z));
    super(body, hp, { notice: 200, giveUp: 400, reach: 0 });
    this.collider = physics.world.createCollider(R.ColliderDesc.capsule(1.9, 1.8).setTranslation(0, -0.15, 0).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)), body);
    this.headCollider = physics.world.createCollider(R.ColliderDesc.ball(1.1).setTranslation(0, 1.6, 1.5).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)), body);
    this.x = at.x;
    this.z = at.z;
    this.ground = at.y;

    // Modellen ser mot −Z, mens kroppen i fysikken ser mot +Z
    this.pivot.position.y = -B.centreY;
    this.pivot.rotation.y = Math.PI;
    this.pivot.add(this.troll.group);
    this.root.add(this.pivot);
    this.troll.groundY = at.y;
    this.fx.add(this.troll.debris.group, this.strokes.mesh);
    for (const [radius, thick, core, edge] of [[7.6, 0.2, '#fffbe8', '#d8c9a0'], [6.3, 0.26, '#f3ead0', '#b9a67e']] as const) {
      const mat = sweepMaterial(core, edge, radius);
      const m = new THREE.Mesh(arcGeometry(2.9, thick, 36), mat);
      m.scale.setScalar(radius);
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 4;
      this.fx.add(m);
      this.sweeps.push({ m, mat, t: -1 });
    }
    const ringGeo = new THREE.TorusGeometry(1, 0.028, 6, 56);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#fffbe8', transparent: true, depthWrite: false }));
      m.visible = false;
      m.frustumCulled = false;
      this.fx.add(m);
      this.rings.push({ m, t: -2 });
    }

    this.fx.name = 'troll-boss-fx';
    this.root.name = 'troll-boss';
    physics.link(body, this.root);
  }

  /** Veien han ser (rad), om han er ledig, og om han er i fase to. */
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
  force(a: TrollForce, w: MonsterWorld): void {
    if (this.dead || this.holding) return;
    if (a === 'rage') {
      if (!this.rage) this.hp = Math.min(this.hp, this.maxHp * B.rageAt * 0.98);
      return;
    }
    this.start(a, w);
  }

  /** Andelen av grepet du har vridd deg løs fra (0–1), for skjermen. */
  get struggleProgress(): number {
    return this.holding ? Math.min(1, this.struggles / Math.max(1, B.grabBreak)) : 0;
  }

  /** Et trykk på en bevegelsestast mens han holder deg. */
  struggle(): void {
    if (!this.holding) return;
    this.struggles++;
    this.troll.jolt = 1;
    const h = this.handPos(0);
    this.sounds.struggle(h.x, h.y, h.z);
  }

  protected barHeight(): number {
    return 4.6;
  }

  protected onHurt(): void {
    if (this.hurtT > 0) return;
    this.hurtT = 0.6;
    if (this.rng() < 0.3) {
      const c = this.centre();
      this.sounds.hurt(c.x, c.y + 2, c.z);
    }
  }
  /** Hvor hånda er i verden akkurat nå (0 = venstre, 1 = høyre). */
  private handPos(i: number): THREE.Vector3 {
    const j = this.troll.model.joints;
    const h = i === 0 ? j.fingersL : j.handR;
    h.updateWorldMatrix(true, false);
    return h.getWorldPosition(this.tmp2);
  }

  /** Et punkt foran ham (m), på bakken. */
  private ahead(d: number, out = this.tmp): THREE.Vector3 {
    return out.set(this.x + Math.sin(this.yaw) * d, 0, this.z + Math.cos(this.yaw) * d);
  }

  // --- Oppførsel ------------------------------------------------------------

  protected think(dt: number, w: MonsterWorld): void {
    this.time += dt;
    this.t += dt;
    this.touchT -= dt;
    this.hurtT -= dt;
    this.meleeT -= dt;
    this.grabT -= dt;
    this.roarT -= dt;
    const maxHp = w.playerMaxHp;
    const px = w.player.x;
    const pz = w.player.z;
    const flat = Math.hypot(px - this.x, pz - this.z);
    const angle = angleTo(px - this.x, pz - this.z, this.yaw);

    // Fase to: blir til stein
    if (!this.rage && this.hp < this.maxHp * B.rageAt && this.act !== 'hold' && this.act !== 'throw') {
      this.rage = true;
      this.rageT = 0;
      this.start('transform', w);
    }
    if (this.rage) this.rageT += dt;

    // Snur seg mot deg (sakte når han slår)
    const turnRate = (this.rage ? B.turnRage : B.turn) * (this.act === 'walk' ? 1 : this.act === 'roar' || this.act === 'transform' ? 0.3 : this.t < this.windup() ? 0.55 : 0.1);
    const turn = turnRate * dt;
    if (this.act !== 'hold' && this.act !== 'throw') this.yaw += Math.max(-turn, Math.min(turn, angle));

    let want = 0;
    switch (this.act) {
      case 'walk': {
        // Går mot deg, og stopper når han er nær nok til å slå
        const close = flat <= B.meleeRange;
        if (!close) want = this.rage ? B.walkRage : B.walk;
        else if (flat > B.meleeRange * 0.6) want = this.rage ? 2.2 : 1.5;
        // Snur seg først hvis du er bak ham
        if (Math.abs(angle) > 1.1) want *= 0.35;
        if (this.auto && close && this.meleeT <= 0) {
          const m = pickTrollMelee(this.rng, flat, angle, this.grabT <= 0, this.lastMelee);
          this.lastMelee = m;
          this.start(m, w);
          break;
        }
        if (!this.auto) break;
        this.nextAttack -= close ? dt * 0.3 : dt;
        if (this.nextAttack <= 0) {
          const ready = this.roarT <= 0 && (this.summonedAlive?.() ?? 0) < B.roarMax;
          const a = pickTrollAttack(this.rng, flat, ready, this.lastAttack);
          this.lastAttack = a;
          this.start(a, w);
        }
        break;
      }
      case 'slam': {
        const wind = this.windup();
        if (!this.struck && this.t >= wind) {
          this.struck = true;
          const p = this.ahead(B.slamReach);
          const gy = w.groundAt(p.x, p.z);
          this.sounds.slam(p.x, gy, p.z);
          w.shake(0.8, p.x, p.z);
          // Støvet kommer der rotklumpen faktisk traff
          const tip = this.troll.model.clubHead.getWorldPosition(this.tmp2);
          if (Math.hypot(tip.x - p.x, tip.z - p.z) < 2.5) this.burst(w, tip.x, tip.z, 1);
          else this.burst(w, p.x, p.z, 1);
          this.hazards.wave(p.x, p.z, B.slamRadius * 0.6, B.waveMax, B.waveDamage, 0.45);
          const d = Math.hypot(px - p.x, pz - p.z);
          if (w.playerAlive && d <= B.slamRadius && w.player.y - w.groundAt(px, pz) < 2) {
            w.hurtPlayer(B.slamDamage * maxHp, this.hitFrom.set(p.x, gy + 1, p.z));
            const k = B.slamKnock / Math.max(0.3, d);
            w.knockPlayer((px - p.x) * k, (pz - p.z) * k);
            // Treffet ble tatt: bølgen trenger ikke treffe deg også
          }
        }
        if (this.t >= wind + 0.9) this.toWalk(0.2);
        break;
      }
      case 'swipe': {
        const wind = B.swipeWindup;
        if (!this.struck && this.t >= wind + 0.12) {
          this.struck = true;
          const h = this.handPos(1);
          this.sounds.whoosh(h.x, h.y, h.z);
          this.sweep();
          if (w.playerAlive && swipeHits(px - this.x, pz - this.z, this.yaw) && w.player.y - w.groundAt(px, pz) < 2.5) {
            w.hurtPlayer(B.swipeDamage * maxHp, this.hitFrom.set(this.x, w.player.y + 1, this.z));
            // Slenges til siden (i retningen slaget går: fra hans høyre mot venstre)
            const sx = Math.cos(this.yaw);
            const sz = -Math.sin(this.yaw);
            const fx = (px - this.x) / Math.max(0.5, flat);
            const fz = (pz - this.z) / Math.max(0.5, flat);
            w.knockPlayer((sx * 0.8 + fx * 0.6) * B.swipeKnock, (sz * 0.8 + fz * 0.6) * B.swipeKnock);
            w.shake(0.4, px, pz);
          }
        }
        if (this.t >= wind + 0.8) this.toWalk(0.1);
        break;
      }
      case 'grab': {
        if (!this.struck && this.t >= B.grabWindup) {
          this.struck = true;
          const h = this.handPos(0);
          // Hånda feier over et område rett foran ham
          const f = this.ahead(4.2, this.tmp);
          const gy = w.groundAt(f.x, f.z);
          const d = Math.hypot(px - f.x, pz - f.z);
          if (w.playerAlive && d < 3 && w.player.y - gy < 3) {
            const at = { x: h.x, y: h.y - 1.2, z: h.z };
            if (w.grabPlayer(this as Monster & { struggle(): void }, at)) {
              this.holding = true;
              this.struggles = 0;
              this.sounds.grab(h.x, h.y, h.z);
              this.chain('hold');
              break;
            }
          }
          this.burst(w, h.x, h.z, 0.35);
        }
        if (this.t >= B.grabWindup + 0.8) this.toWalk(0.3);
        break;
      }
      case 'hold': {
        // Holder deg oppe foran ansiktet og klemmer
        const h = this.handPos(0);
        w.holdAt({ x: h.x, y: h.y - 1.3, z: h.z });
        w.hurtHeld(B.holdDps * maxHp * dt);
        if (this.struggles >= B.grabBreak) {
          // Vred deg løs: du faller ned foran ham
          this.holding = false;
          const fx = Math.sin(this.yaw);
          const fz = Math.cos(this.yaw);
          w.releasePlayer({ x: h.x + fx * 0.8, y: w.groundAt(h.x, h.z) + 0.3, z: h.z + fz * 0.8 }, fx * 7, fz * 7);
          this.sounds.grunt(h.x, h.y, h.z);
          this.toWalk(1);
          this.grabT = B.grabEvery;
          break;
        }
        if (this.t >= B.holdTime || !w.playerAlive) {
          this.chain('throw');
          this.released = false;
          this.sounds.grunt(h.x, h.y, h.z);
        }
        break;
      }
      case 'throw': {
        const h = this.handPos(0);
        if (!this.released) w.holdAt({ x: h.x, y: h.y - 1.3, z: h.z });
        if (!this.released && this.t >= 0.42) {
          this.released = true;
          this.holding = false;
          // Kaster deg framover, litt til siden
          const a = this.yaw + (this.rng() - 0.5) * 0.8;
          const fx = Math.sin(a);
          const fz = Math.cos(a);
          this.sounds.throw(h.x, h.y, h.z);
          w.releasePlayer({ x: h.x + fx * 1.5, y: Math.max(h.y - 1.3, w.groundAt(h.x, h.z) + 0.5), z: h.z + fz * 1.5 }, fx * B.throwSpeed, fz * B.throwSpeed, B.throwUp);
          w.hurtPlayer(B.throwDamage * maxHp, this.hitFrom.set(h.x, h.y, h.z));
          this.grabT = B.grabEvery;
        }
        if (this.t >= 1) this.toWalk(0.6);
        break;
      }
      case 'boulder':
      case 'tree': {
        const tree = this.act === 'tree';
        const wind = tree ? B.treeWindup : B.boulderWindup;
        const count = tree ? 1 : this.rage ? B.boulderCountRage : B.boulderCount;
        // River opp: bøyer seg ned, så løfter han det over hodet
        if (!this.struck && this.t >= wind * 0.3) {
          this.struck = true;
          const h = this.handPos(0);
          const gy = w.groundAt(h.x, h.z);
          this.sounds.rip(h.x, gy, h.z, tree);
          this.burst(w, h.x, h.z, 0.6);
          w.shake(0.25, h.x, h.z);
          (tree ? this.troll.model.heldTree : this.troll.model.heldRock).visible = true;
        }
        if (!this.released && this.t >= wind) {
          this.released = true;
          (tree ? this.troll.model.heldTree : this.troll.model.heldRock).visible = false;
          const h = this.handPos(0);
          const from = this.hitFrom.set(h.x, h.y + 1, h.z);
          this.sounds.throw(h.x, h.y, h.z);
          for (let i = 0; i < count; i++) {
            // Lander litt foran deg (mellom dere), så ruller den mot deg
            const off = i === 0 ? 0 : (i % 2 ? 1 : -1) * 4.5;
            const dx = px - this.x;
            const dz = pz - this.z;
            const d = Math.hypot(dx, dz) || 1;
            const back = Math.min(tree ? 7 : 5, d * 0.45);
            const tx = px - (dx / d) * back + (-dz / d) * off;
            const tz = pz - (dz / d) * back + (dx / d) * off;
            if (tree) this.hazards.throwLog(from, tx, tz);
            else this.hazards.throwBoulder(from, tx, tz);
          }
        }
        if (this.t >= wind + 0.7) this.toWalk();
        break;
      }
      case 'stomp': {
        const wind = B.stompWindup;
        if (!this.struck && this.t >= wind) {
          this.struck = true;
          const foot = this.ahead(1.2);
          const gy = w.groundAt(foot.x, foot.z);
          this.sounds.slam(foot.x, gy, foot.z);
          w.shake(0.6, foot.x, foot.z);
          this.burst(w, foot.x, foot.z, 0.8);
          const lines = this.rage ? B.stompLinesRage : B.stompLines;
          const toYou = Math.atan2(px - foot.x, pz - foot.z);
          for (let i = 0; i < lines; i++) {
            const a = toYou + (i - (lines - 1) / 2) * B.stompSpread;
            this.hazards.spikeLine(spikeLine(this.x, this.z, a), w);
          }
          // Stampet treffer også rett rundt foten
          if (w.playerAlive && Math.hypot(px - foot.x, pz - foot.z) < 3.2) {
            w.hurtPlayer(B.spikeDamage * maxHp, this.hitFrom.set(foot.x, gy + 1, foot.z));
            const k = 9 / Math.max(0.5, Math.hypot(px - foot.x, pz - foot.z));
            w.knockPlayer((px - foot.x) * k, (pz - foot.z) * k);
          }
        }
        if (this.t >= wind + 0.8) this.toWalk(0.2);
        break;
      }
      case 'roar': {
        if (!this.struck && this.t >= 0.35) {
          this.struck = true;
          const c = this.centre();
          this.sounds.roar(c.x, c.y + 2, c.z);
          this.bellow();
          w.shake(0.7, px, pz);
        }
        if (!this.released && this.t >= 0.8) {
          this.released = true;
          // Små troll kryper opp av bakken rundt deg
          const n = Math.min(this.rage ? B.roarCountRage : B.roarCount, B.roarMax - (this.summonedAlive?.() ?? 0));
          const start = this.rng() * Math.PI * 2;
          for (let i = 0; i < n; i++) {
            const a = start + (i / Math.max(1, n)) * Math.PI * 2;
            const r = 11 + this.rng() * 4;
            const sx = px + Math.cos(a) * r;
            const sz = pz + Math.sin(a) * r;
            this.burst(w, sx, sz, 0.5);
            this.summon?.(sx, sz);
          }
        }
        if (this.t >= B.roarTime) this.toWalk(0.4);
        break;
      }
      case 'transform': {
        if (!this.struck && this.t >= 0.2) {
          this.struck = true;
          const c = this.centre();
          this.sounds.petrify(c.x, c.y, c.z);
          w.shake(0.9, c.x, c.z);
        }
        if (this.t >= 0.6 && this.t < B.rageBlend - 0.3) {
          // Steinflak og glør drysser av ham mens huden stivner
          this.crumbs += dt * 26;
          while (this.crumbs >= 1) {
            this.crumbs -= 1;
            const a = this.rng() * Math.PI * 2;
            const ember = this.rng() < 0.4;
            this.strokes.spawn({ x: this.x + Math.cos(a) * 2.2, y: this.ground + 2 + this.rng() * 4.5, z: this.z + Math.sin(a) * 2.2, vx: Math.cos(a) * 2.5, vy: 2 + this.rng() * 3, vz: Math.sin(a) * 2.5, gravity: ember ? 5 : 16, life: 0.8 + this.rng() * 0.4, size: ember ? 0.16 + this.rng() * 0.12 : 0.24 + this.rng() * 0.24, color: ember ? EMBER : ROCK, edge: ember ? EMBER_EDGE : ROCK_EDGE, shape: CHUNK, rot: this.rng() * 6, spin: (this.rng() - 0.5) * 12 });
          }
        }
        if (!this.released && this.t >= 1.5) {
          this.released = true;
          this.bellow();
        }
        if (this.t >= B.rageBlend) {
          this.roarT = 0;
          this.toWalk(0.2);
        }
        break;
      }
    }

    // Beveger seg (vannrett), og følger bakken
    this.speed += (want - this.speed) * Math.min(1, dt * 3);
    this.x += Math.sin(this.yaw) * this.speed * dt;
    this.z += Math.cos(this.yaw) * this.speed * dt;
    const g = (w.groundAt(this.x, this.z) * 2 + w.groundAt(this.x + 1.2, this.z) + w.groundAt(this.x - 1.2, this.z) + w.groundAt(this.x, this.z + 1.2) + w.groundAt(this.x, this.z - 1.2)) / 6;
    this.ground += (g - this.ground) * Math.min(1, dt * 5);
    // Gangen: skrittene følger farten, så føttene ikke sklir
    this.walkK = Math.min(1, this.speed / (B.walk * 0.6));
    const before = this.troll.walkT;
    this.troll.walkT += (dt * this.speed) / MOUNTAIN_PACE;
    const step = this.troll.stepped(before);
    if (step !== 0 && this.walkK > 0.2) this.footfall(w, step);
    this.body.setNextKinematicTranslation({ x: this.x, y: this.ground + B.centreY, z: this.z });
    this.yawQ.setFromAxisAngle(UP, this.yaw);
    this.body.setNextKinematicRotation(this.yawQ);

    // Å gå inn i ham gjør vondt
    if (w.playerAlive && flat < B.radius + 0.5 && this.touchT <= 0 && this.act !== 'hold') {
      this.touchT = B.touchEvery;
      w.hurtPlayer(B.touchDamage * maxHp, this.hitFrom.set(this.x, w.player.y + 1, this.z));
      const k = 6 / Math.max(0.5, flat);
      w.knockPlayer((px - this.x) * k, (pz - this.z) * k);
    }
  }

  /** Et skritt: dunk, støv, og i fase to et lite jordskjelv. */
  private footfall(w: MonsterWorld, side: number): void {
    const fx = this.x + Math.cos(this.yaw) * side * 1.15 + Math.sin(this.yaw) * 0.7;
    const fz = this.z - Math.sin(this.yaw) * side * 1.15 + Math.cos(this.yaw) * 0.7;
    const gy = w.groundAt(fx, fz);
    this.sounds.step(fx, gy, fz, this.rage);
    w.shake(this.rage ? 0.25 : 0.12, fx, fz);
    this.burst(w, fx, fz, this.rage ? 0.7 : 0.4);
    if (this.rage) this.hazards.wave(fx, fz, 0.8, B.quakeMax, B.quakeDamage, 0.3, true);
  }

  /** Feieslaget: to brede penselstrøk følger klubba rundt, fra høyre mot venstre. */
  private sweep(): void {
    this.yawQ.setFromAxisAngle(UP, this.yaw);
    this.sweeps.forEach((s, i) => {
      s.t = 0;
      s.m.position.set(this.x, this.ground + 1.5 + i * 0.5, this.z);
      s.m.quaternion.copy(this.yawQ);
      s.mat.uniforms.uSeed!.value = this.rng() * 20;
    });
  }

  /** Brølet: lydringer som vokser ut fra gapet. */
  private bellow(): void {
    const head = this.troll.model.joints.head;
    head.updateWorldMatrix(true, false);
    head.getWorldPosition(this.ringFrom);
    this.ringDir.set(Math.sin(this.yaw), 0.3, Math.cos(this.yaw)).normalize();
    this.rings.forEach((r, i) => (r.t = -i * 0.16 - 1e-3));
  }

  /** Tegnede støvskyer som ruller utover bakken, og jord og stein som sprutes opp. `power` 1 = klubbeslaget. */
  private burst(w: MonsterWorld, x: number, z: number, power: number): void {
    const y = w.groundAt(x, z);
    const r = this.rng;
    const puffs = Math.round(5 + 9 * power);
    const start = r() * Math.PI * 2;
    for (let i = 0; i < puffs; i++) {
      const a = start + (i / puffs) * Math.PI * 2 + (r() - 0.5) * 0.4;
      const sp = (3 + r() * 5) * (0.5 + power);
      this.strokes.spawn({ x: x + Math.cos(a) * 0.5, y: y + 0.4, z: z + Math.sin(a) * 0.5, vx: Math.cos(a) * sp, vy: 0.8 + r() * 2.4 * power, vz: Math.sin(a) * sp, drag: 3, life: 0.7 + r() * 0.5, size: (0.7 + r() * 0.5) * (0.6 + 0.6 * power), grow: 1.2 + r() * 0.8, color: DUST, edge: DUST_EDGE, shape: PUFF, rot: (r() - 0.5) * 1.2, erode: true });
    }
    const chunks = Math.round(3 + 14 * power);
    for (let i = 0; i < chunks; i++) {
      const a = r() * Math.PI * 2;
      const sp = (1.5 + r() * 6) * (0.4 + power * 0.8);
      const stone = r() < 0.4;
      this.strokes.spawn({ x, y: y + 0.2, z, vx: Math.cos(a) * sp, vy: (5 + r() * 8) * (0.5 + power * 0.6), vz: Math.sin(a) * sp, gravity: 22, life: 0.7 + r() * 0.5, size: (0.22 + r() * 0.3) * (0.7 + 0.5 * power), color: stone ? ROCK : SOIL, edge: stone ? ROCK_EDGE : SOIL_EDGE, shape: CHUNK, rot: r() * 6, spin: (r() - 0.5) * 16 });
    }
  }

  /** Hvor lenge oppladingen til angrepet som pågår varer (s). */
  private windup(): number {
    switch (this.act) {
      case 'slam':
        return this.rage ? B.slamWindupRage : B.slamWindup;
      case 'swipe':
        return B.swipeWindup;
      case 'grab':
        return B.grabWindup;
      case 'stomp':
        return B.stompWindup;
      case 'boulder':
        return B.boulderWindup;
      case 'tree':
        return B.treeWindup;
      default:
        return 0;
    }
  }

  private start(a: Act, w: MonsterWorld): void {
    this.act = a;
    this.t = 0;
    this.struck = false;
    this.released = false;
    const model = this.troll.model;
    model.heldRock.visible = model.heldTree.visible = false;
    this.troll.setAct(a, this.windup(), a === 'roar' ? B.roarTime : B.rageBlend);
    const c = this.centre();
    const melee = a === 'slam' || a === 'swipe' || a === 'grab' || a === 'stomp';
    if (melee) this.meleeT = (this.rage ? B.meleeEveryRage : B.meleeEvery) + this.windup();
    if (a === 'grab') this.grabT = B.grabEvery;
    if (a === 'roar') this.roarT = B.roarEvery;
    if (a === 'slam' || a === 'boulder' || a === 'tree' || a === 'stomp' || a === 'grab') this.sounds.grunt(c.x, c.y + 2, c.z);
    void w;
  }

  /** Går rett over i neste del av et angrep (holde, kaste) uten å nullstille resten. */
  private chain(a: Act): void {
    this.act = a;
    this.t = 0;
    this.troll.setAct(a, 0);
  }

  private toWalk(extra = 0): void {
    this.act = 'walk';
    this.t = 0;
    const model = this.troll.model;
    model.heldRock.visible = model.heldTree.visible = false;
    this.troll.setAct('walk');
    this.nextAttack = Math.max(this.nextAttack, (this.rage ? B.attackEveryRage : B.attackEvery) * (0.8 + this.rng() * 0.4) + extra);
  }

  protected dying(dt: number, w: MonsterWorld): void {
    if (this.deathT === 0) {
      const model = this.troll.model;
      model.heldRock.visible = model.heldTree.visible = false;
      this.troll.die();
    }
    const before = this.deathT;
    this.deathT += dt;
    // Statuen sprekker opp, og knuses så i en haug med stein
    if (before < DEATH.crack && this.deathT >= DEATH.crack) this.sounds.crack(this.x, this.ground + 3, this.z);
    if (before < DEATH.shatter && this.deathT >= DEATH.shatter) {
      w.shake(1, this.x, this.z);
      this.sounds.slam(this.x, this.ground, this.z);
      this.burst(w, this.x, this.z, 1.4);
    }
    this.body.setNextKinematicTranslation({ x: this.x, y: this.ground + B.centreY, z: this.z });
  }

  dispose(): void {
    super.dispose();
    this.strokes.dispose();
    for (const s of this.sweeps) {
      s.m.geometry.dispose();
      s.mat.dispose();
    }
    this.rings[0]?.m.geometry.dispose();
    for (const r of this.rings) (r.m.material as THREE.Material).dispose();
    // Modellen og steinhaugen er bygd for akkurat dette trollet
    const seen = new Set<{ dispose(): void }>();
    for (const top of [this.troll.group, this.troll.debris.group]) {
      top.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) seen.add(m.geometry);
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => seen.add(x));
        else if (mat) seen.add(mat);
      });
    }
    for (const x of seen) x.dispose();
  }

  // --- Tegning ----------------------------------------------------------------

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    const troll = this.troll;
    troll.actT = this.t;
    troll.walkK = this.walkK;
    troll.rage = this.rage ? Math.min(1, Math.max(0, (this.rageT - 0.9) / Math.max(0.1, B.rageBlend - 1.3))) : 0;
    troll.groundY = this.ground;
    troll.model.uniforms.flash.value = this.flashT / 0.18;
    this.root.updateWorldMatrix(true, false);
    troll.update(dt);
    this.strokes.update(dt);
    for (const s of this.sweeps) {
      if (s.t < 0) continue;
      s.t += dt / 0.34;
      s.m.visible = s.t < 1;
      s.mat.uniforms.uT!.value = s.t;
      s.mat.uniforms.uAlpha!.value = Math.min(1, (1 - s.t) * 2.5);
      if (s.t >= 1) s.t = -1;
    }
    for (const r of this.rings) {
      // Negativ tid mellom −1 og 0 = venter på tur, −2 = ferdig
      if (r.t <= -1.5) continue;
      r.t += dt / (r.t < 0 ? 1 : 0.75);
      const k = r.t;
      r.m.visible = k >= 0 && k < 1;
      if (k >= 1) r.t = -2;
      if (!r.m.visible) continue;
      const e = 1 - (1 - k) ** 2;
      r.m.position.copy(this.ringFrom).addScaledVector(this.ringDir, 1.5 + e * 7);
      r.m.quaternion.setFromUnitVectors(FWD, this.ringDir);
      r.m.scale.setScalar(1 + e * 7);
      (r.m.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k) ** 1.2;
    }
  }
}
