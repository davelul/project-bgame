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
import type { SpiderWebs } from './SpiderWebs';

const B = SPIDER_BOSS;
const UP = new THREE.Vector3(0, 1, 0);
const VENOM = new THREE.Color('#9dff4a');
const MOSS = ['#4f6b3a', '#5d7d3f', '#3e5a33'];
const CAPS = ['#5ff2d6', '#7fe8ff', '#5ff2d6', '#ffb347', '#a8ff6a'];
const RAGE_CAP = new THREE.Color('#ff4a3a');

const ball = new THREE.IcosahedronGeometry(1, 2);
const lump = new THREE.IcosahedronGeometry(1, 1);
const eyeGeo = new THREE.SphereGeometry(1, 10, 8);
const capGeo = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const stemGeo = new THREE.CylinderGeometry(0.6, 1, 1, 6).translate(0, 0.5, 0);
const tuftGeo = new THREE.ConeGeometry(1, 1, 4).translate(0, 0.5, 0);
const fangGeo = new THREE.ConeGeometry(1, 1, 5).translate(0, -0.5, 0);
const thighGeo = new THREE.CylinderGeometry(0.11, 0.17, 1, 6).translate(0, 0.5, 0);
const shinGeo = new THREE.CylinderGeometry(0.035, 0.11, 1, 6).translate(0, 0.5, 0);
const jointGeo = new THREE.IcosahedronGeometry(0.17, 0);
const shineMat = new THREE.MeshBasicMaterial({ color: '#ffe6e6' });

/** Lengden på lår og legg (m). */
const THIGH = 2.7;
const SHIN = 3.1;

/** Et nøste av glødende edderkoppsilke med en liten sopp på toppen. Troféet fra The Spider. */
export function buildSilk(): THREE.Group {
  const g = new THREE.Group();
  const silk = new THREE.MeshStandardMaterial({ color: '#f4f0ff', emissive: '#c9bdf0', emissiveIntensity: 0.5, roughness: 0.5, flatShading: true });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 2), silk);
  core.scale.set(1, 0.8, 1);
  core.castShadow = true;
  g.add(core);
  for (let i = 0; i < 5; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.05, 4, 24), silk);
    t.rotation.set(Math.PI / 2 + (i - 2) * 0.35, i * 0.7, (i - 2) * 0.2);
    t.scale.set(1, 1, 0.8);
    g.add(t);
  }
  const cap = new THREE.Mesh(capGeo, new THREE.MeshStandardMaterial({ color: '#5ff2d6', emissive: '#5ff2d6', emissiveIntensity: 1, roughness: 0.3, flatShading: true }));
  cap.scale.set(0.32, 0.2, 0.32);
  cap.position.set(0.15, 0.78, 0);
  const stem = new THREE.Mesh(stemGeo, new THREE.MeshStandardMaterial({ color: '#efe6d6', flatShading: true }));
  stem.scale.set(0.07, 0.2, 0.07);
  stem.position.set(0.15, 0.6, 0);
  g.add(cap, stem);
  return g;
}

type Act = 'walk' | 'bite' | 'stab' | 'volley' | 'eggs' | 'venom' | 'rear';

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
  thigh: THREE.Mesh;
  shin: THREE.Mesh;
  knee: THREE.Mesh;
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

  private readonly pivot = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly abdomen = new THREE.Group();
  private readonly legs: Leg[] = [];
  private readonly fangs: THREE.Group[] = [];
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private readonly capMats: { m: THREE.MeshStandardMaterial; base: THREE.Color; phase: number }[] = [];
  private readonly spinMat: THREE.MeshStandardMaterial;
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly cone: THREE.Mesh;
  private readonly coneMat: THREE.MeshBasicMaterial;
  /** Den røde ringen der beinet skal stikke. */
  private readonly ring: THREE.Group;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly ringFillMat: THREE.MeshBasicMaterial;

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
  private breathe = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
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

    const mat = (color: string, glow = 0, opts: THREE.MeshStandardMaterialParameters = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, emissive: color, emissiveIntensity: glow, ...opts });
      m.userData.glow = glow;
      this.materials.push(m);
      return m;
    };
    this.bodyMat = mat('#2a2233');
    const dark = mat('#1b1622');
    const fur = mat('#3a3046');
    const fangMat = mat('#e8dcc4', 0, { roughness: 0.4 });
    this.eyeMat = mat('#ff2f45', 1.3, { roughness: 0.2 });
    this.spinMat = mat('#d9d0ee', 0.1);

    const part = (geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, sx: number, sy = sx, sz = sx) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    this.root.add(this.pivot);
    this.pivot.add(this.torso);
    // Forkroppen (med hodet foran)
    part(ball, this.bodyMat, this.torso, 0, 0, 0.5, 0.95, 0.68, 1.08);
    part(lump, fur, this.torso, 0, 0.42, 0.4, 0.62, 0.3, 0.75);
    // Øynene: to store, to middels og fire små, alle røde og glødende
    const eyes: [number, number, number, number][] = [
      [0.24, 0.3, 1.42, 0.17],
      [0.48, 0.38, 1.24, 0.11],
      [0.12, 0.52, 1.3, 0.075],
      [0.36, 0.58, 1.12, 0.07],
    ];
    for (const side of [-1, 1]) {
      for (const [ex, ey, ez, er] of eyes) {
        part(eyeGeo, this.eyeMat, this.torso, side * ex, ey, ez, er);
        if (er > 0.1) part(eyeGeo, shineMat, this.torso, side * ex + side * 0.05, ey + er * 0.45, ez + er * 0.7, er * 0.25);
      }
      // Kjevene med hoggtenner som åpner seg
      const jaw = new THREE.Group();
      jaw.position.set(side * 0.2, -0.12, 1.42);
      part(lump, dark, jaw, 0, 0, 0, 0.2, 0.28, 0.2);
      const fang = part(fangGeo, fangMat, jaw, side * -0.03, -0.22, 0.08, 0.07, 0.34, 0.07);
      fang.rotation.z = side * 0.35;
      this.torso.add(jaw);
      this.fangs.push(jaw);
      // Små følere foran
      const palp = part(thighGeo, dark, this.torso, side * 0.42, -0.05, 1.3, 0.45, 0.65, 0.45);
      palp.rotation.set(1.2, 0, side * -0.3);
    }

    // Bakkroppen: stor og rund, med mose og en hage av lysende sopper
    this.abdomen.position.set(0, 0.35, -0.45);
    this.torso.add(this.abdomen);
    const ax = 1.45;
    const ay = 1.2;
    const az = 1.75;
    const acz = -1.3;
    const acy = 0.2;
    part(ball, this.bodyMat, this.abdomen, 0, acy, acz, ax, ay, az);
    // Et punkt på overflaten av bakkroppen, og normalen der
    const surf = (u: number, v: number, out: THREE.Vector3, n: THREE.Vector3) => {
      // u: rundt (0 = rett opp), v: fram/bak (-1..1)
      const sx = Math.sin(u) * Math.sqrt(1 - v * v);
      const sy = Math.cos(u) * Math.sqrt(1 - v * v);
      const sz = v;
      out.set(sx * ax, acy + sy * ay, acz + sz * az);
      n.set(sx / ax, sy / ay, sz / az).normalize();
    };
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    // Mosedotter på toppen
    for (let i = 0; i < 9; i++) {
      surf((rng() - 0.5) * 1.6, (rng() - 0.5) * 1.3, p, n);
      const m = part(lump, mat(MOSS[i % MOSS.length]!), this.abdomen, p.x, p.y - n.y * 0.05, p.z, 0.32 + rng() * 0.22, 0.12, 0.32 + rng() * 0.25);
      m.quaternion.setFromUnitVectors(UP, n);
    }
    // Lodne dotter rundt kroppen
    for (let i = 0; i < 34; i++) {
      surf((rng() * 2 - 1) * 2.4, (rng() * 2 - 1) * 0.95, p, n);
      const m = part(tuftGeo, fur, this.abdomen, p.x, p.y, p.z, 0.08, 0.22 + rng() * 0.12, 0.08);
      m.quaternion.setFromUnitVectors(UP, n);
    }
    // Soppene: stilk og en glødende hatt, i klynger
    const spots: [number, number, number][] = [
      [0, -0.1, 1.2],
      [-0.45, 0.25, 0.8],
      [0.5, 0.2, 0.9],
      [-0.2, -0.55, 0.7],
      [0.3, -0.45, 0.6],
      [0.75, -0.15, 0.55],
      [-0.75, -0.2, 0.6],
      [0.05, 0.5, 0.65],
      [-0.4, -0.05, 0.45],
    ];
    const stem = mat('#efe6d6', 0.05);
    spots.forEach(([u, v, size], i) => {
      surf(u, v, p, n);
      const g = new THREE.Group();
      g.position.copy(p);
      g.quaternion.setFromUnitVectors(UP, n.clone().lerp(UP, 0.5).normalize());
      g.rotateZ((rng() - 0.5) * 0.4);
      const h = 0.35 * size + 0.1;
      part(stemGeo, stem, g, 0, -0.05, 0, 0.07 * size + 0.03, h, 0.07 * size + 0.03);
      const col = CAPS[i % CAPS.length]!;
      const cm = mat(col, 0.9, { roughness: 0.35 });
      this.capMats.push({ m: cm, base: new THREE.Color(col), phase: rng() * 6 });
      part(capGeo, cm, g, 0, h - 0.06, 0, 0.32 * size + 0.08, (0.32 * size + 0.08) * 0.55, 0.32 * size + 0.08);
      // Små prikker på hatten
      part(lump, stem, g, 0.12 * size, h + 0.08 * size, 0.05, 0.04 * size + 0.015);
      this.abdomen.add(g);
    });
    // Spinnvortene bakerst
    for (const side of [-1, 1]) {
      const s = part(tuftGeo, this.spinMat, this.abdomen, side * 0.13, acy - 0.3, acz - az + 0.08, 0.12, 0.3, 0.12);
      s.rotation.x = -Math.PI / 2 - 0.4;
    }

    // Beina (i verdens rom, så føttene kan stå stille på bakken)
    for (const side of [-1, 1] as const) {
      [0.55, 1.15, 1.85, 2.45].forEach((ang, i) => {
        const hip = new THREE.Vector3(side * 0.62, -0.05, 0.85 - i * 0.32);
        const reach = B.legReach * (i === 0 || i === 3 ? 1.02 : 0.92);
        const rest = new THREE.Vector3(side * Math.sin(ang) * reach, 0, Math.cos(ang) * reach + 0.3);
        const thigh = new THREE.Mesh(thighGeo, dark);
        const shin = new THREE.Mesh(shinGeo, dark);
        const knee = new THREE.Mesh(jointGeo, fur);
        thigh.castShadow = shin.castShadow = true;
        this.fx.add(thigh, shin, knee);
        const foot = new THREE.Vector3();
        this.legs.push({ hip, rest, foot, from: new THREE.Vector3(), to: new THREE.Vector3(), stepT: -1, group: ((i + (side > 0 ? 0 : 1)) % 2) as 0 | 1, thigh, shin, knee });
      });
    }
    this.placeFeet();

    // Giftkjeglen på bakken (varsel)
    this.coneMat = new THREE.MeshBasicMaterial({ color: VENOM, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.cone = new THREE.Mesh(new THREE.CircleGeometry(1, 24, -Math.PI / 2 - B.venomAngle, B.venomAngle * 2).rotateX(-Math.PI / 2), this.coneMat);
    this.cone.visible = false;
    this.cone.renderOrder = 3;
    // En kant ytterst i samme farge (to lag oppå hverandre blir sterkere), så rekkevidden synes
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 24, 1, -Math.PI / 2 - B.venomAngle, B.venomAngle * 2).rotateX(-Math.PI / 2), this.coneMat);
    rim.renderOrder = 4;
    this.cone.add(rim);
    this.fx.add(this.cone);
    // Ringen for beinstikket
    this.ringMat = new THREE.MeshBasicMaterial({ color: '#ff4a3a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.ringFillMat = this.ringMat.clone();
    this.ring = new THREE.Group();
    const ringEdge = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2), this.ringMat);
    const ringFill = new THREE.Mesh(new THREE.CircleGeometry(0.82, 32).rotateX(-Math.PI / 2), this.ringFillMat);
    ringEdge.renderOrder = 4;
    ringFill.renderOrder = 3;
    this.ring.add(ringFill, ringEdge);
    this.ring.visible = false;
    this.fx.add(this.ring);
    this.fx.name = 'spider-boss-fx';
    this.root.name = 'spider-boss';
    physics.link(body, this.root);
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
        if (flat <= B.biteRange && front && this.biteT <= 0) {
          this.start('bite', w);
          break;
        }
        if (close && this.stabT <= 0 && (!front || this.biteT > 0.4)) {
          this.start('stab', w);
          break;
        }
        // Står du inntil henne, kommer angrepene på avstand sjeldnere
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
            const ahead = (px - this.x) * fwdX + (pz - this.z) * fwdZ;
            if (w.playerAlive && ahead > 0 && Math.hypot(px - m.x, pz - m.z) <= B.biteReach) {
              w.hurtPlayer(B.biteDamage * maxHp, new THREE.Vector3(m.x, w.player.y + 1, m.z));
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
        this.ring.visible = this.t < wind + 0.05;
        if (this.ring.visible) {
          const k = Math.min(1, this.t / wind);
          this.ring.position.set(this.stabAt.x, this.stabAt.y + 0.3, this.stabAt.z);
          this.ring.scale.setScalar((B.stabRadius + 0.2) * (1.25 - 0.25 * k));
          this.ringMat.opacity = 0.35 + 0.45 * k + Math.sin(this.t * 34) * 0.1;
          this.ringFillMat.opacity = 0.08 + 0.17 * k;
        }
        if (!this.stabbed && this.t >= wind + 0.07) {
          this.stabbed = true;
          const a = this.stabAt;
          this.sounds.stab(a.x, a.y, a.z);
          w.shake(0.22, a.x, a.z);
          for (let i = 0; i < 12; i++) {
            const ang = this.rng() * Math.PI * 2;
            const s = 1.5 + this.rng() * 2.5;
            w.dust.spawn({ x: a.x, y: a.y + 0.1, z: a.z, vx: Math.cos(ang) * s, vy: 1.5 + this.rng() * 2.5, vz: Math.sin(ang) * s, color: new THREE.Color('#7a6a55'), life: 0.6, size: 0.2, gravity: 9 });
          }
          const dx = px - a.x;
          const dz = pz - a.z;
          const dd = Math.hypot(dx, dz);
          if (w.playerAlive && dd <= B.stabRadius + 0.4) {
            w.hurtPlayer(B.stabDamage * maxHp, new THREE.Vector3(a.x, w.player.y + 1, a.z));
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
          const from = this.spinneret.clone();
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
        this.cone.visible = true;
        this.cone.position.set(this.x + Math.sin(this.yaw) * 1.3, this.ground + 0.35, this.z + Math.cos(this.yaw) * 1.3);
        this.cone.rotation.y = this.yaw;
        if (this.t < wind) {
          // Varselet vokser fram
          const k = this.t / wind;
          this.cone.scale.setScalar(B.venomRange * (0.3 + 0.7 * k));
          this.coneMat.opacity = 0.22 + 0.3 * k + Math.sin(this.t * 30) * 0.06;
        } else {
          if (!this.sprayed) {
            this.sprayed = true;
            const m = this.mouth;
            this.sounds.spray(m.x, m.y, m.z, B.venomSpray);
          }
          this.cone.scale.setScalar(B.venomRange);
          this.coneMat.opacity = 0.55;
          // Sprut: grønne dråper i kjeglen
          const m = this.mouth;
          const n = Math.ceil(dt * 160);
          for (let i = 0; i < n; i++) {
            const a = this.yaw + (this.rng() * 2 - 1) * B.venomAngle;
            const s = 7 + this.rng() * 8;
            w.goo.spawn({ x: m.x, y: m.y, z: m.z, vx: Math.sin(a) * s, vy: 1 + this.rng() * 2.5, vz: Math.cos(a) * s, color: VENOM.clone().multiplyScalar(0.7 + this.rng() * 0.5), life: 0.55 + this.rng() * 0.3, size: 0.13 + this.rng() * 0.12, gravity: 9, drag: 0.6 });
          }
          if (w.playerAlive && inVenomCone(px - this.cone.position.x, pz - this.cone.position.z, this.yaw)) {
            if (this.poisonT <= 0) this.poisonTick = 0;
            this.poisonT = B.venomTime;
          }
          if (this.t >= wind + B.venomSpray) {
            this.cone.visible = false;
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
            // Tråder som skytes ut til veggen
            const from = this.spinneret;
            for (let k = 0; k < 6; k++) {
              const f = k / 5;
              const tx = ax + (bx - ax) * f;
              const tz = az + (bz - az) * f;
              const s = 0.12 + this.rng() * 0.1;
              w.dust.spawn({ x: from.x, y: from.y, z: from.z, vx: (tx - from.x) * 2.2 * s * 4, vy: 3, vz: (tz - from.z) * 2.2 * s * 4, color: new THREE.Color('#f3efff'), life: 0.5, size: 0.12, gravity: 6 });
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
        w.hurtPlayer(B.venomDps * maxHp * this.poisonTick, new THREE.Vector3(w.player.x, w.player.y + 1, w.player.z));
        this.poisonTick = 0;
      }
      if (this.rng() < dt * 16) {
        w.goo.spawn({ x: w.player.x + (this.rng() - 0.5) * 0.7, y: w.player.y + 0.4 + this.rng() * 1.2, z: w.player.z + (this.rng() - 0.5) * 0.7, vx: 0, vy: 0.8, vz: 0, color: VENOM, life: 0.6, size: 0.1, gravity: -0.5 });
      }
    }

    // Å komme borti henne gjør litt vondt
    if (w.playerAlive && edge < 0.15 && this.touchT <= 0) {
      this.touchT = B.touchEvery;
      w.hurtPlayer(B.touchDamage * maxHp, new THREE.Vector3(this.x, w.player.y + 1, this.z));
    }
  }

  private start(a: SpiderAttack | 'bite' | 'stab' | 'rear', w: MonsterWorld): void {
    this.act = a;
    this.t = 0;
    this.cone.visible = false;
    this.rear = 0;
    const c = this.centre();
    this.ring.visible = false;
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
    this.ring.visible = false;
    this.stabLeg = null;
    this.nextAttack = (this.rage ? B.attackEveryRage : B.attackEvery) * (0.8 + this.rng() * 0.4) + extra;
    this.cone.visible = false;
  }

  protected dying(): void {
    this.cone.visible = false;
    this.ring.visible = false;
    this.stabLeg = null;
    this.poisonT = 0;
  }

  // --- Tegning ----------------------------------------------------------------

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    this.breathe += dt;
    const dead = this.dead ? Math.min(1, this.deadT / 1.2) : 0;
    const r = this.rage ? Math.min(1, this.rageT / B.rageBlend) : 0;
    // Kroppen: puster, reiser seg, bakkroppen vippes
    this.torso.rotation.x = -this.rear * 0.55 + dead * 0.15 + this.dip * 0.28;
    if (this.act !== 'bite' || this.t > B.biteWindup + 0.16) this.dip *= Math.max(0, 1 - dt * 5);
    this.torso.position.y = -dead * 1.2 + Math.sin(this.breathe * 2.2) * 0.03;
    const abdTarget = this.dead ? -0.2 : this.abdTilt;
    this.abdomen.rotation.x += (-abdTarget * 0.6 - this.abdomen.rotation.x) * Math.min(1, dt * 8);
    if (this.act !== 'volley' && this.act !== 'eggs') this.abdTilt *= Math.max(0, 1 - dt * 4);
    for (const [i, jaw] of this.fangs.entries()) jaw.rotation.z = (i === 0 ? 1 : -1) * this.fangOpen * 0.45;
    if (this.act !== 'bite' && this.act !== 'venom') this.fangOpen *= Math.max(0, 1 - dt * 6);
    // Øynene og soppene gløder (rødt når hun er sint)
    this.eyeMat.userData.glow = 1.2 + r * 0.8 + (this.act !== 'walk' ? 0.4 : 0);
    for (const c of this.capMats) {
      c.m.color.copy(c.base).lerp(RAGE_CAP, r * 0.8);
      c.m.emissive.copy(c.m.color);
      c.m.userData.glow = (0.7 + Math.sin(this.breathe * (1.6 + r * 3) + c.phase) * 0.3) * (1 - dead * 0.9) + r * 0.3;
    }
    this.spinMat.userData.glow = this.act === 'volley' ? 0.9 : 0.1;
    // Et svakt rødt skjær i kroppen når hun er sint (soppene og øynene gjør resten)
    this.bodyMat.emissive.setRGB(0.5, 0.04, 0.05);
    this.bodyMat.userData.glow = r * 0.12;

    // Beina: føttene står, og flyttes i to grupper når de kommer for langt fra der de vil stå
    const root = this.root.position;
    const yaw = this.yaw;
    const sn = Math.sin(yaw);
    const cs = Math.cos(yaw);
    const speed = Math.hypot(this.vx, this.vz);
    const stepTime = Math.max(0.16, 0.32 - speed * 0.035);
    const groupBusy = [0, 0];
    for (const l of this.legs) if (l.stepT >= 0) groupBusy[l.group]++;
    for (const l of this.legs) {
      // Hofta i verden (forkroppen kan reise seg)
      const hip = this.tmp.set(l.hip.x, l.hip.y + this.torso.position.y + (l.hip.z > 0.3 ? this.rear * 0.9 : 0), l.hip.z);
      const hx = root.x + hip.x * cs + hip.z * sn;
      const hz = root.z - hip.x * sn + hip.z * cs;
      const hy = root.y + hip.y;
      if (this.dead) {
        // Beina krøller seg sammen under henne
        const ix = root.x + l.rest.x * 0.25 * cs + l.rest.z * 0.25 * sn;
        const iz = root.z - l.rest.x * 0.25 * sn + l.rest.z * 0.25 * cs;
        l.foot.lerp(this.tmp2.set(ix, hy - 0.4, iz), Math.min(1, dt * 3));
      } else {
        // Der foten vil stå: litt foran når hun går
        const wx = root.x + l.rest.x * cs + l.rest.z * sn + this.vx * 0.32;
        const wz = root.z - l.rest.x * sn + l.rest.z * cs + this.vz * 0.32;
        const wantFront = l.hip.z > 0.3 && this.rear > 0.2;
        if (l === this.stabLeg) {
          // Beinstikket: løftes høyt over deg, så rett ned
          l.stepT = -1;
          const wind = B.stabWindup;
          const tx = this.stabAt.x - hx;
          const tz = this.stabAt.z - hz;
          const tl = Math.hypot(tx, tz) || 1;
          const reach = Math.min(tl * 0.7, 3.4);
          const up = this.tmp2.set(hx + (tx / tl) * reach, hy + 2.6, hz + (tz / tl) * reach);
          if (this.t < wind) l.foot.lerp(up, Math.min(1, dt * 9));
          else if (this.t < wind + 0.07) l.foot.lerpVectors(up, this.stabAt, (this.t - wind) / 0.07);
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
          // Frambeina i lufta mens hun reiser seg
          l.foot.lerp(this.tmp2.set(hx + Math.sin(yaw) * 1.6, hy + 1.2, hz + Math.cos(yaw) * 1.6), Math.min(1, dt * 6));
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
      // Kneet: opp og litt ut
      const out = this.tmp2.set(l.foot.x - hx, 0, l.foot.z - hz).normalize().multiplyScalar(0.25);
      out.y = 1;
      const knee = kneeAt({ x: hx, y: hy, z: hz }, l.foot, THIGH, SHIN, out);
      this.bone(l.thigh, hx, hy, hz, knee.x, knee.y, knee.z);
      this.bone(l.shin, knee.x, knee.y, knee.z, l.foot.x, l.foot.y, l.foot.z);
      l.knee.position.set(knee.x, knee.y, knee.z);
    }
    this.stepSoundT -= dt;
  }

  /** Bakkehøyden der en fot skal stå (vi har ikke verden her, så den hentes fra fotens nabo). */
  private groundAtCache(x: number, z: number, rootY: number): number {
    return this.groundFn ? this.groundFn(x, z) : rootY - B.height;
  }

  /** Settes av Monsters, så beina kan finne bakken mellom fysikk-stegene. */
  groundFn: ((x: number, z: number) => number) | null = null;

  /** Legger et bein-ledd fra a til b. */
  private bone(m: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz) || 1e-3;
    m.position.set(ax, ay, az);
    this.q.setFromUnitVectors(UP, this.tmp2.set(dx / len, dy / len, dz / len));
    m.quaternion.copy(this.q);
    m.scale.set(1, len, 1);
  }

  dispose(): void {
    super.dispose();
    this.coneMat.dispose();
    this.cone.geometry.dispose();
    this.ringMat.dispose();
    this.ringFillMat.dispose();
    for (const c of this.ring.children) (c as THREE.Mesh).geometry.dispose();
    (this.cone.children[0] as THREE.Mesh).geometry.dispose();
  }
}
