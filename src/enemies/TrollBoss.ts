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
import type { TrollBossSounds } from '../audio/TrollBossSounds';
import { GROUP, groups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { Monster, type MonsterWorld } from './Monster';
import type { TrollHazards } from './TrollHazards';
import { angleTo, pickTrollAttack, pickTrollMelee, spikeLine, swipeHits, TROLL_BOSS, type TrollAttack, type TrollMelee } from './trollBossMath';

const B = TROLL_BOSS;
const UP = new THREE.Vector3(0, 1, 0);
const SKIN = new THREE.Color('#6f7a5c');
const STONE = new THREE.Color('#77736b');
const CRACK = new THREE.Color('#ff8a2a');

const ico = new THREE.IcosahedronGeometry(1, 1);
const ico0 = new THREE.IcosahedronGeometry(1, 0);
const dodeca = new THREE.DodecahedronGeometry(1, 0);
const sphere = new THREE.SphereGeometry(1, 10, 8);
const limbGeo = new THREE.CylinderGeometry(1, 0.85, 1, 8).translate(0, -0.5, 0);
const coneGeo = new THREE.ConeGeometry(1, 1, 7);
const beardGeo = new THREE.ConeGeometry(1, 1, 5).rotateX(Math.PI).translate(0, -0.5, 0);
const trunkGeo = new THREE.CylinderGeometry(1, 1, 1, 7).translate(0, -0.5, 0);
const crackGeo = new THREE.BoxGeometry(1, 1, 1);

/** Den store tanna på et lærbånd. Troféet fra The Troll. */
export function buildTooth(): THREE.Group {
  const g = new THREE.Group();
  const bone = new THREE.MeshStandardMaterial({ color: '#f1e6cc', emissive: '#f1d79a', emissiveIntensity: 0.25, roughness: 0.45, flatShading: true });
  const leather = new THREE.MeshStandardMaterial({ color: '#7a5232', roughness: 0.8, flatShading: true });
  const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.5, 6), bone);
  tooth.rotation.z = 0.15;
  tooth.position.y = -0.2;
  tooth.rotation.x = Math.PI;
  tooth.castShadow = true;
  const root = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), bone);
  root.scale.set(1, 0.6, 0.85);
  root.position.y = 0.55;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 5, 24), leather);
  band.position.y = 0.55;
  band.rotation.x = 0.2;
  const knot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), leather);
  knot.position.set(0, 0.7, 0.1);
  g.add(tooth, root, band, knot);
  return g;
}

type Act = 'walk' | 'slam' | 'swipe' | 'grab' | 'hold' | 'throw' | 'boulder' | 'tree' | 'stomp' | 'roar' | 'transform';

/** Et ledd i armen eller beinet som glir mot en vinkel. */
interface Limb {
  root: THREE.Group;
  mid: THREE.Group;
  end: THREE.Group;
}

export class TrollBoss extends Monster {
  readonly kind = 'trollBoss' as const;
  readonly radius = B.radius;
  readonly linger = 5;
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

  private readonly pivot = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly jaw = new THREE.Group();
  private readonly legs: Limb[] = [];
  private readonly arms: Limb[] = [];
  private readonly club = new THREE.Group();
  private readonly heldRock = new THREE.Group();
  private readonly heldTree = new THREE.Group();
  private readonly skinMats: THREE.MeshStandardMaterial[] = [];
  private readonly crackMat: THREE.MeshStandardMaterial;
  private readonly cracks: THREE.Mesh[] = [];
  private readonly eyeMat: THREE.MeshStandardMaterial;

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
  /** Gangen: hvor langt i skrittet han er (radianer), og forrige skritt. */
  private stride = 0;
  private lastStep = 0;
  private walkK = 0;
  private hurtT = 0;
  private deathT = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly yawQ = new THREE.Quaternion();
  /** Posituren glir mot disse vinklene (se `pose`). */
  private readonly cur = new Map<string, number>();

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
    this.headCollider = physics.world.createCollider(R.ColliderDesc.ball(1.1).setTranslation(0, 2.4, 1.2).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)), body);
    this.x = at.x;
    this.z = at.z;
    this.ground = at.y;

    const mat = (color: THREE.ColorRepresentation, glow = 0, opts: THREE.MeshStandardMaterialParameters = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true, emissive: color, emissiveIntensity: glow, ...opts });
      m.userData.glow = glow;
      this.materials.push(m);
      return m;
    };
    const skin = mat(SKIN);
    const skinDark = mat(SKIN.clone().multiplyScalar(0.72));
    const nose = mat(SKIN.clone().lerp(new THREE.Color('#b8866a'), 0.35));
    this.skinMats.push(skin, skinDark, nose);
    const rock = mat('#8a857c');
    const rockDark = mat('#6a665e');
    const moss = mat('#4f7a34');
    const moss2 = mat('#5f8c3c');
    const beard = mat('#b9b5aa');
    const bark = mat('#6b4a2e');
    const needles = mat('#2f6b3d');
    const bone = mat('#efe6cf', 0, { roughness: 0.5 });
    this.eyeMat = mat('#ffd76a', 1.1, { roughness: 0.3 });
    this.crackMat = mat('#3a2418', 0);
    this.crackMat.emissive.copy(CRACK);

    const part = (geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, sx: number, sy = sx, sz = sx): THREE.Mesh => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const crack = (parent: THREE.Object3D, x: number, y: number, z: number, len: number, rx: number, ry: number, rz: number) => {
      const c = part(crackGeo, this.crackMat, parent, x, y, z, 0.09, len, 0.09);
      c.rotation.set(rx, ry, rz);
      c.castShadow = false;
      c.visible = false;
      this.cracks.push(c);
    };
    /** En liten furu (på skuldrene og ryggen). */
    const pine = (parent: THREE.Object3D, x: number, y: number, z: number, s: number, lean = 0) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.z = lean;
      g.scale.setScalar(s);
      part(trunkGeo, bark, g, 0, 0.5, 0, 0.12, 0.5, 0.12);
      part(coneGeo, needles, g, 0, 0.95, 0, 0.55, 0.9, 0.55);
      part(coneGeo, needles, g, 0, 1.45, 0, 0.42, 0.75, 0.42);
      part(coneGeo, needles, g, 0, 1.85, 0, 0.28, 0.55, 0.28);
      parent.add(g);
    };

    this.pivot.position.y = -B.centreY;
    this.root.add(this.pivot);

    // Beina: korte, tjukke søyler med store steinføtter
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 1.05, 2.6, -0.1);
      part(limbGeo, skin, hip, 0, 0, 0, 0.66, 1.35, 0.7);
      const knee = new THREE.Group();
      knee.position.y = -1.3;
      hip.add(knee);
      part(limbGeo, skinDark, knee, 0, 0, 0, 0.6, 1.15, 0.62);
      const ankle = new THREE.Group();
      ankle.position.y = -1.15;
      knee.add(ankle);
      part(dodeca, rockDark, ankle, 0, -0.08, 0.35, 0.7, 0.32, 0.95);
      for (let t = 0; t < 3; t++) part(ico0, rock, ankle, (t - 1) * 0.32, -0.1, 1.15, 0.2, 0.17, 0.22);
      crack(hip, side * 0.3, -0.7, 0.55, 0.9, 0.2, 0, side * 0.3);
      crack(knee, -side * 0.2, -0.5, 0.5, 0.7, -0.2, 0, -side * 0.4);
      this.pivot.add(hip);
      this.legs.push({ root: hip, mid: knee, end: ankle });
    }

    // Kroppen: en tung, framoverbøyd klump med en fjellrygg av stein og mose
    this.torso.position.set(0, 2.75, 0);
    this.pivot.add(this.torso);
    part(ico, skin, this.torso, 0, 0.55, 0.15, 1.6, 1.25, 1.35);
    const chest = part(ico, skin, this.torso, 0, 1.9, 0.15, 2.05, 1.65, 1.6);
    chest.rotation.x = 0.25;
    part(ico, nose, this.torso, 0, 1.05, 1.15, 1.05, 0.85, 0.55);
    // Ryggen: steiner, mose og små furuer
    const backRocks: [number, number, number, number][] = [
      [0, 3.05, -0.75, 0.95],
      [-0.9, 2.8, -0.6, 0.75],
      [0.95, 2.75, -0.55, 0.7],
      [-0.4, 2.35, -1.35, 0.8],
      [0.5, 2.2, -1.45, 0.7],
      [0, 1.4, -1.45, 0.75],
      [-1.3, 2.1, -0.95, 0.5],
      [1.35, 2.0, -0.9, 0.55],
    ];
    backRocks.forEach(([x, y, z, s], i) => {
      const r = part(dodeca, i % 2 ? rock : rockDark, this.torso, x, y, z, s * (0.9 + rng() * 0.3), s * (0.7 + rng() * 0.3), s * (0.9 + rng() * 0.3));
      r.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    });
    for (let i = 0; i < 9; i++) {
      const a = rng() * Math.PI * 2;
      const m = part(ico0, i % 2 ? moss : moss2, this.torso, Math.cos(a) * 1.2, 2.6 + rng() * 0.8, -0.5 + Math.sin(a) * 0.6 - 0.4, 0.55 + rng() * 0.3, 0.2, 0.5 + rng() * 0.3);
      m.rotation.y = rng() * 3;
    }
    pine(this.torso, -1.45, 3.15, -0.25, 0.85, 0.2);
    pine(this.torso, -0.55, 3.55, -0.85, 1.05, 0.05);
    pine(this.torso, 1.2, 3.2, -0.7, 0.7, -0.25);
    crack(this.torso, 0.5, 1.9, 1.62, 1.4, 0.3, 0, 0.5);
    crack(this.torso, -0.7, 2.2, 1.45, 1.1, 0.2, 0, -0.7);
    crack(this.torso, 0.2, 0.7, 1.4, 0.9, 0.5, 0, -0.2);
    crack(this.torso, -1.75, 1.6, 0.6, 1.2, 0, 0, 0.3);
    crack(this.torso, 1.8, 1.5, 0.5, 1.1, 0, 0, -0.4);

    // Hodet: lavt og framskutt, med tung panne, stor nese og et langt skjegg
    this.head.position.set(0, 2.75, 1.45);
    this.torso.add(this.head);
    part(ico, skin, this.head, 0, 0.1, 0, 0.95, 0.85, 0.95);
    const brow = part(dodeca, skinDark, this.head, 0, 0.42, 0.62, 0.85, 0.28, 0.4);
    brow.rotation.x = -0.2;
    part(ico, nose, this.head, 0, -0.05, 1.0, 0.36, 0.42, 0.5);
    part(ico, nose, this.head, 0, -0.32, 1.12, 0.28, 0.22, 0.3);
    for (const side of [-1, 1]) {
      part(sphere, this.eyeMat, this.head, side * 0.36, 0.2, 0.8, 0.12);
      const ear = part(coneGeo, skin, this.head, side * 0.95, 0.15, -0.05, 0.22, 0.65, 0.22);
      ear.rotation.z = -side * (Math.PI / 2 + 0.35);
      // Små steiner og mose på hodet
      part(dodeca, rock, this.head, side * 0.45, 0.85, -0.2, 0.3);
    }
    part(ico0, moss, this.head, 0, 0.92, 0.05, 0.55, 0.22, 0.5);
    crack(this.head, 0.3, 0.55, 0.8, 0.5, 0.4, 0, 0.6);
    // Kjeven med hoggtenner og skjegget
    this.jaw.position.set(0, -0.35, 0.55);
    this.head.add(this.jaw);
    part(ico, skinDark, this.jaw, 0, -0.1, 0.2, 0.75, 0.35, 0.6);
    for (const side of [-1, 1]) {
      const tusk = part(coneGeo, bone, this.jaw, side * 0.35, 0.25, 0.65, 0.09, 0.4, 0.09);
      tusk.rotation.x = -0.2;
    }
    const strands: [number, number, number, number][] = [
      [0, 2.4, 0.55, 0.32],
      [-0.32, 2.0, 0.45, 0.26],
      [0.32, 2.1, 0.45, 0.26],
      [-0.6, 1.5, 0.25, 0.22],
      [0.6, 1.55, 0.25, 0.22],
      [-0.15, 1.8, 0.62, 0.2],
      [0.18, 1.7, 0.62, 0.2],
    ];
    for (const [x, len, z, w] of strands) {
      const s = part(beardGeo, beard, this.jaw, x, -0.15, z, w, len, w * 0.8);
      s.rotation.x = 0.12;
      s.rotation.z = -x * 0.15;
    }

    // Armene: lange, og henger nesten ned til bakken
    for (const side of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(side * 2.0, 2.35, 0.3);
      this.torso.add(sh);
      part(dodeca, rock, sh, side * 0.15, 0.45, -0.2, 0.75, 0.55, 0.7);
      part(ico0, moss, sh, side * 0.1, 0.85, -0.2, 0.55, 0.2, 0.5);
      part(limbGeo, skin, sh, 0, 0, 0, 0.6, 1.9, 0.62);
      const el = new THREE.Group();
      el.position.y = -1.85;
      sh.add(el);
      part(limbGeo, skinDark, el, 0, 0, 0, 0.62, 1.75, 0.62);
      const hand = new THREE.Group();
      hand.position.y = -1.85;
      el.add(hand);
      part(ico, skinDark, hand, 0, -0.2, 0, 0.72, 0.62, 0.68);
      for (let f = 0; f < 3; f++) part(ico0, skinDark, hand, (f - 1) * 0.32, -0.62, 0.35, 0.2, 0.32, 0.2);
      crack(sh, side * 0.2, -1.1, 0.5, 0.9, 0.3, 0, side * 0.4);
      crack(el, 0, -0.9, 0.55, 0.8, -0.3, 0, -side * 0.3);
      this.arms.push({ root: sh, mid: el, end: hand });
    }

    // Klubba: en hel furu med røttene, holdt i toppen (høyre hånd)
    this.club.position.set(0, -0.35, 0.1);
    this.arms[1]!.end.add(this.club);
    part(trunkGeo, bark, this.club, 0, 0.4, 0, 0.26, 4.9, 0.26);
    part(trunkGeo, bark, this.club, 0, -1.8, 0, 0.42, 2.7, 0.42);
    // Røttene og en jordklump nederst (det som treffer)
    part(dodeca, rockDark, this.club, 0, -4.5, 0, 0.75, 0.6, 0.75);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const r = part(coneGeo, bark, this.club, Math.cos(a) * 0.45, -4.3, Math.sin(a) * 0.45, 0.16, 1.2, 0.16);
      r.rotation.set(Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
    }
    // Bar som stikker opp over hånda
    part(coneGeo, needles, this.club, 0, 1.1, 0, 0.65, 1.2, 0.65);
    part(coneGeo, needles, this.club, 0, 1.75, 0, 0.45, 0.9, 0.45);
    part(coneGeo, needles, this.club, 0.25, -1.2, 0.1, 0.35, 0.6, 0.35).rotation.z = -1.2;

    // Det han holder i venstre hånd før han kaster: en kampestein eller en furu
    part(ico, rock, this.heldRock, 0, -0.9, 0.4, B.boulderRadius * 0.95);
    part(ico0, moss, this.heldRock, 0.2, -0.25, 0.5, 0.6, 0.25, 0.55);
    this.heldRock.visible = false;
    this.arms[0]!.end.add(this.heldRock);
    const tg = new THREE.Group();
    tg.rotation.x = Math.PI / 2;
    tg.position.set(0, -0.4, -2);
    part(trunkGeo, bark, tg, 0, 4.5, 0, B.treeRadius, B.treeLength, B.treeRadius);
    part(coneGeo, needles, tg, 0, 3.0, 0, 1.3, 2, 1.3);
    part(coneGeo, needles, tg, 0, 3.9, 0, 1.0, 1.6, 1.0);
    part(coneGeo, needles, tg, 0, 4.6, 0, 0.7, 1.2, 0.7);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const r = part(coneGeo, bark, tg, Math.cos(a) * 0.3, -4.5, Math.sin(a) * 0.3, 0.14, 1, 0.14);
      r.rotation.set(Math.sin(a) * 2.4, 0, -Math.cos(a) * 2.4);
    }
    this.heldTree.add(tg);
    this.heldTree.visible = false;
    this.arms[0]!.end.add(this.heldTree);

    this.fx.name = 'troll-boss-fx';
    this.root.name = 'troll-boss';
    physics.link(body, this.root);
  }

  /** Andelen av grepet du har vridd deg løs fra (0–1), for skjermen. */
  get struggleProgress(): number {
    return this.holding ? Math.min(1, this.struggles / Math.max(1, B.grabBreak)) : 0;
  }

  /** Et trykk på en bevegelsestast mens han holder deg. */
  struggle(): void {
    if (!this.holding) return;
    this.struggles++;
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
    const h = this.arms[i]!.end;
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
        if (close && this.meleeT <= 0) {
          const m = pickTrollMelee(this.rng, flat, angle, this.grabT <= 0, this.lastMelee);
          this.lastMelee = m;
          this.start(m, w);
          break;
        }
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
          this.burst(w, p.x, p.z, 40, 6, '#8f7a58');
          this.hazards.wave(p.x, p.z, B.slamRadius * 0.6, B.waveMax, B.waveDamage, 0.45);
          const d = Math.hypot(px - p.x, pz - p.z);
          if (w.playerAlive && d <= B.slamRadius && w.player.y - w.groundAt(px, pz) < 2) {
            w.hurtPlayer(B.slamDamage * maxHp, new THREE.Vector3(p.x, gy + 1, p.z));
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
          if (w.playerAlive && swipeHits(px - this.x, pz - this.z, this.yaw) && w.player.y - w.groundAt(px, pz) < 2.5) {
            w.hurtPlayer(B.swipeDamage * maxHp, new THREE.Vector3(this.x, w.player.y + 1, this.z));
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
              this.act = 'hold';
              this.t = 0;
              break;
            }
          }
          this.burst(w, h.x, h.z, 10, 2.5, '#8f7a58');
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
          this.act = 'throw';
          this.t = 0;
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
          w.hurtPlayer(B.throwDamage * maxHp, new THREE.Vector3(h.x, h.y, h.z));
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
          this.burst(w, h.x, h.z, 22, 3.5, '#7a6448');
          w.shake(0.25, h.x, h.z);
          (tree ? this.heldTree : this.heldRock).visible = true;
        }
        if (!this.released && this.t >= wind) {
          this.released = true;
          (tree ? this.heldTree : this.heldRock).visible = false;
          const h = this.handPos(0);
          const from = new THREE.Vector3(h.x, h.y + 1, h.z);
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
          this.burst(w, foot.x, foot.z, 24, 4, '#8f7a58');
          const lines = this.rage ? B.stompLinesRage : B.stompLines;
          const toYou = Math.atan2(px - foot.x, pz - foot.z);
          for (let i = 0; i < lines; i++) {
            const a = toYou + (i - (lines - 1) / 2) * B.stompSpread;
            this.hazards.spikeLine(spikeLine(this.x, this.z, a), w);
          }
          // Stampet treffer også rett rundt foten
          if (w.playerAlive && Math.hypot(px - foot.x, pz - foot.z) < 3.2) {
            w.hurtPlayer(B.spikeDamage * maxHp, new THREE.Vector3(foot.x, gy + 1, foot.z));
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
            this.burst(w, sx, sz, 20, 3, '#6d5a40');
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
          for (const cr of this.cracks) cr.visible = true;
        }
        if (this.t >= 0.6 && this.t < 2) {
          // Steinbiter og gnister drysser av ham
          if (this.rng() < dt * 30) {
            const a = this.rng() * Math.PI * 2;
            w.dust.spawn({ x: this.x + Math.cos(a) * 2, y: this.ground + 2 + this.rng() * 4, z: this.z + Math.sin(a) * 2, vx: Math.cos(a) * 2, vy: 2 + this.rng() * 2, vz: Math.sin(a) * 2, color: this.rng() < 0.4 ? CRACK.clone() : STONE.clone(), life: 0.9, size: 0.2 + this.rng() * 0.2, gravity: 12 });
          }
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
    // Gangen: et skritt for hver halve runde
    this.walkK = Math.min(1, this.speed / B.walk);
    this.stride += this.speed * dt * 1.15;
    const step = Math.floor(this.stride / Math.PI);
    if (step !== this.lastStep) {
      this.lastStep = step;
      if (this.walkK > 0.2) this.footfall(w, step % 2 === 0 ? -1 : 1);
    }
    const bob = Math.abs(Math.cos(this.stride)) * 0.12 * this.walkK;
    this.body.setNextKinematicTranslation({ x: this.x, y: this.ground + B.centreY + bob, z: this.z });
    this.yawQ.setFromAxisAngle(UP, this.yaw);
    this.body.setNextKinematicRotation(this.yawQ);

    // Å gå inn i ham gjør vondt
    if (w.playerAlive && flat < B.radius + 0.5 && this.touchT <= 0 && this.act !== 'hold') {
      this.touchT = B.touchEvery;
      w.hurtPlayer(B.touchDamage * maxHp, new THREE.Vector3(this.x, w.player.y + 1, this.z));
      const k = 6 / Math.max(0.5, flat);
      w.knockPlayer((px - this.x) * k, (pz - this.z) * k);
    }
  }

  /** Et skritt: dunk, støv, og i fase to et lite jordskjelv. */
  private footfall(w: MonsterWorld, side: number): void {
    const fx = this.x + Math.cos(this.yaw) * side * 1.05 + Math.sin(this.yaw) * 0.6;
    const fz = this.z - Math.sin(this.yaw) * side * 1.05 + Math.cos(this.yaw) * 0.6;
    const gy = w.groundAt(fx, fz);
    this.sounds.step(fx, gy, fz, this.rage);
    w.shake(this.rage ? 0.25 : 0.12, fx, fz);
    this.burst(w, fx, fz, this.rage ? 10 : 5, this.rage ? 3 : 1.8, '#8f7a58');
    if (this.rage) this.hazards.wave(fx, fz, 0.8, B.quakeMax, B.quakeDamage, 0.3);
  }

  /** Støv og grus. */
  private burst(w: MonsterWorld, x: number, z: number, n: number, speed: number, color: string): void {
    const y = w.groundAt(x, z);
    const col = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2;
      const s = speed * (0.4 + this.rng() * 0.8);
      w.dust.spawn({ x, y: y + 0.2, z, vx: Math.cos(a) * s, vy: 0.8 + this.rng() * 2.5, vz: Math.sin(a) * s, color: col.clone().multiplyScalar(0.8 + this.rng() * 0.4), life: 0.6 + this.rng() * 0.6, size: 0.3 + this.rng() * 0.35, gravity: 3, drag: 0.9 });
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
    this.heldRock.visible = this.heldTree.visible = false;
    const c = this.centre();
    const melee = a === 'slam' || a === 'swipe' || a === 'grab' || a === 'stomp';
    if (melee) this.meleeT = (this.rage ? B.meleeEveryRage : B.meleeEvery) + this.windup();
    if (a === 'grab') this.grabT = B.grabEvery;
    if (a === 'roar') this.roarT = B.roarEvery;
    if (a === 'slam' || a === 'boulder' || a === 'tree' || a === 'stomp' || a === 'grab') this.sounds.grunt(c.x, c.y + 2, c.z);
    void w;
  }

  private toWalk(extra = 0): void {
    this.act = 'walk';
    this.t = 0;
    this.heldRock.visible = this.heldTree.visible = false;
    this.nextAttack = Math.max(this.nextAttack, (this.rage ? B.attackEveryRage : B.attackEvery) * (0.8 + this.rng() * 0.4) + extra);
  }

  protected dying(dt: number, w: MonsterWorld): void {
    if (this.deathT === 0) {
      this.heldRock.visible = this.heldTree.visible = false;
      for (const cr of this.cracks) cr.visible = true;
    }
    this.deathT += dt;
    // Faller på kne og blir stående som en stein
    if (this.deathT > 1.4 && this.deathT - dt <= 1.4) {
      w.shake(0.9, this.x, this.z);
      this.burst(w, this.x, this.z, 40, 6, '#8f7a58');
    }
    this.body.setNextKinematicTranslation({ x: this.x, y: this.ground + B.centreY - Math.min(1, this.deathT / 1.4) * 1.6, z: this.z });
  }

  onRemoved(w: MonsterWorld): void {
    // Smuldrer opp til grus og støv
    w.shake(0.6, this.x, this.z);
    for (let i = 0; i < 90; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = this.rng() * 2.2;
      const big = i < 30;
      w.dust.spawn({
        x: this.x + Math.cos(a) * r,
        y: this.ground + this.rng() * 6,
        z: this.z + Math.sin(a) * r,
        vx: Math.cos(a) * (0.5 + this.rng() * 3),
        vy: big ? 1 + this.rng() * 3 : 0.3 + this.rng(),
        vz: Math.sin(a) * (0.5 + this.rng() * 3),
        color: STONE.clone().multiplyScalar(0.7 + this.rng() * 0.4),
        life: big ? 1.2 + this.rng() * 0.5 : 1.5 + this.rng() * 1,
        size: big ? 0.3 + this.rng() * 0.3 : 0.7 + this.rng() * 0.6,
        gravity: big ? 16 : 0.6,
        drag: big ? 0 : 0.8,
      });
    }
  }

  // --- Tegning ----------------------------------------------------------------

  /** Glir en vinkel mot målet. */
  private ease(key: string, target: number, rate: number, dt: number): number {
    const v = this.cur.get(key) ?? target;
    const n = v + (target - v) * (1 - Math.exp(-rate * dt));
    this.cur.set(key, n);
    return n;
  }

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    const t = this.t;
    const wind = this.windup();
    const s = Math.sin(this.stride);
    const swing = 0.42 * this.walkK;

    // Mål for posituren: [skulder x, skulder z, albue x] for hver arm, kropp, hode, kjeve, klubbe, bein
    let rArmX = -0.35 + s * swing * 0.5;
    let rArmZ = 0.15;
    let rElbow = -0.25;
    let lArmX = -0.15 - s * swing * 0.6;
    let lArmZ = -0.15;
    let lElbow = -0.2;
    let clubX = -1.15;
    let lean = 0.18 + this.walkK * 0.06;
    let twist = 0;
    let headX = 0;
    let jaw = 0;
    let legLift = 0;
    let rate = 8;

    switch (this.act) {
      case 'slam': {
        if (t < wind) {
          const k = t / wind;
          rArmX = -2.9 * Math.min(1, k * 1.6);
          lArmX = -2.6 * Math.min(1, k * 1.6);
          rArmZ = 0.1;
          lArmZ = -0.1;
          clubX = -0.1;
          lean = -0.25;
          headX = -0.2;
          rate = 6;
        } else {
          rArmX = -1.05;
          lArmX = -1.0;
          clubX = -0.45;
          lean = 0.55;
          headX = 0.15;
          rate = t < wind + 0.12 ? 30 : 6;
        }
        rElbow = -0.1;
        lElbow = -0.1;
        break;
      }
      case 'swipe': {
        if (t < wind) {
          twist = -0.9 * Math.min(1, t / (wind * 0.7));
          rArmX = -1.45;
          rArmZ = 1.0;
          clubX = -0.6;
          lean = 0.1;
          rate = 7;
        } else {
          twist = 1.0;
          rArmX = -1.5;
          rArmZ = -0.4;
          clubX = -0.9;
          lean = 0.3;
          rate = t < wind + 0.25 ? 22 : 5;
        }
        break;
      }
      case 'grab': {
        // Rekker ut, og så ned mot deg med hånda
        const reach = t < B.grabWindup * 0.55;
        lArmX = reach ? -1.4 : t < B.grabWindup + 0.2 ? -0.25 : -0.6;
        lArmZ = reach ? 0.3 : 0.55;
        lElbow = reach ? -0.4 : -0.1;
        lean = reach ? 0.3 : 0.6;
        headX = 0.2;
        jaw = 0.3;
        rate = reach ? 8 : 14;
        break;
      }
      case 'hold': {
        lArmX = -1.95;
        lArmZ = 0.35;
        lElbow = -0.9;
        lean = 0.05;
        headX = -0.1;
        jaw = 0.35 + Math.sin(this.time * 8) * 0.1;
        rate = 5;
        break;
      }
      case 'throw': {
        if (t < 0.42) {
          lArmX = -2.8;
          lArmZ = 0.2;
          lElbow = -0.4;
          lean = -0.2;
          twist = 0.3;
          rate = 10;
        } else {
          lArmX = -0.9;
          lArmZ = 0;
          lElbow = 0;
          lean = 0.4;
          twist = -0.3;
          rate = 18;
        }
        break;
      }
      case 'boulder':
      case 'tree': {
        const w2 = this.act === 'tree' ? B.treeWindup : B.boulderWindup;
        if (t < w2 * 0.35) {
          // Bøyer seg ned og griper
          lArmX = -0.55;
          lArmZ = 0.1;
          lean = 0.75;
          rate = 7;
        } else if (t < w2) {
          lArmX = -2.9;
          lArmZ = 0.15;
          lElbow = -0.3;
          lean = -0.2;
          twist = 0.25;
          rate = 5;
        } else {
          lArmX = -0.8;
          lArmZ = 0;
          lElbow = 0;
          lean = 0.4;
          twist = -0.25;
          rate = 16;
        }
        break;
      }
      case 'stomp': {
        legLift = t < B.stompWindup ? Math.min(1, t / (B.stompWindup * 0.7)) : 0;
        lean = t < B.stompWindup ? -0.1 : 0.35;
        rArmZ = 0.5;
        lArmZ = -0.5;
        rate = t < B.stompWindup ? 8 : 25;
        break;
      }
      case 'roar':
      case 'transform': {
        const k = Math.min(1, t / 0.35);
        lean = -0.35 * k;
        headX = -0.55 * k;
        jaw = 0.7 * k;
        rArmX = -1.3;
        lArmX = -1.3;
        rArmZ = 1.0;
        lArmZ = -1.0;
        rElbow = -0.7;
        lElbow = -0.7;
        clubX = -0.4;
        rate = 5;
        break;
      }
    }
    if (this.dead) {
      // Faller på kne og blir til stein
      lean = 0.6;
      headX = 0.4;
      rArmX = -0.4;
      lArmX = -0.3;
      jaw = 0.2;
      rate = 2;
    }

    const [la, ra] = this.arms as [Limb, Limb];
    ra.root.rotation.x = this.ease('rax', rArmX, rate, dt);
    ra.root.rotation.z = this.ease('raz', rArmZ, rate, dt);
    ra.mid.rotation.x = this.ease('rel', rElbow, rate, dt);
    la.root.rotation.x = this.ease('lax', lArmX, rate, dt);
    la.root.rotation.z = this.ease('laz', lArmZ, rate, dt);
    la.mid.rotation.x = this.ease('lel', lElbow, rate, dt);
    this.club.rotation.x = this.ease('club', clubX, rate, dt);
    this.torso.rotation.x = this.ease('lean', lean, rate, dt);
    this.torso.rotation.y = this.ease('twist', twist, rate, dt);
    this.torso.rotation.z = s * swing * 0.05;
    this.head.rotation.x = this.ease('head', headX + Math.sin(this.time * 1.3) * 0.03, rate, dt);
    this.jaw.rotation.x = this.ease('jaw', jaw, 10, dt);
    // Beina: tunge skritt, eller høyre fot løftet til stamp
    const lift = this.ease('lift', legLift, this.act === 'stomp' && t >= B.stompWindup ? 30 : 8, dt);
    const [ll, rl] = this.legs as [Limb, Limb];
    ll.root.rotation.x = s * swing;
    ll.mid.rotation.x = Math.max(0, -Math.cos(this.stride)) * swing * 0.8;
    rl.root.rotation.x = -s * swing - lift * 1.1;
    rl.mid.rotation.x = Math.max(0, Math.cos(this.stride)) * swing * 0.8 + lift * 1.2;
    // Kneet bøyer seg når han faller
    const kneel = this.dead ? Math.min(1, this.deathT / 1.4) : 0;
    if (kneel > 0) {
      ll.root.rotation.x = -1.2 * kneel;
      ll.mid.rotation.x = 2.1 * kneel;
      rl.root.rotation.x = -0.3 * kneel;
      rl.mid.rotation.x = 1.4 * kneel;
    }
    this.torso.position.y = 2.75 + Math.abs(Math.cos(this.stride)) * 0.08 * this.walkK;

    // Fase to: huden blir til stein, og sprekkene gløder
    const r = this.rage ? Math.min(1, Math.max(0, (this.rageT - 0.2) / B.rageBlend)) : 0;
    const stoneK = this.dead ? Math.max(r, Math.min(1, this.deathT / 1.2)) : r;
    this.skinMats.forEach((m, i) => {
      const base = i === 0 ? SKIN : i === 1 ? SKIN.clone().multiplyScalar(0.72) : SKIN.clone().lerp(new THREE.Color('#b8866a'), 0.35);
      m.color.copy(base).lerp(i === 1 ? STONE.clone().multiplyScalar(0.8) : STONE, stoneK);
      m.emissive.copy(m.color);
    });
    const deadFade = this.dead ? Math.max(0, 1 - this.deathT / 2) : 1;
    const pulse = 0.75 + Math.sin(this.time * 3) * 0.25;
    this.crackMat.userData.glow = (r > 0 || this.dead ? 1.6 * Math.max(r, this.dead ? 1 : 0) * pulse : 0) * deadFade;
    this.eyeMat.userData.glow = (1.1 + r * 1.4 + (this.act !== 'walk' ? 0.5 : 0)) * deadFade;
    if (this.rage) this.eyeMat.color.set('#ffb347');
    this.pivot.scale.setScalar(1 + r * 0.08);
  }

}
