import * as THREE from 'three';

import { createRng, range } from '../../core/random';
import { addOutline } from '../../world/painted/outline';
import { solidPaint } from '../../world/painted/paint';
import { joint, mat } from '../wizard/parts';
import { ball, bezier, curve, faceOutward, lathe, Sculpt, tube, v3 } from './build';
import { faceTexture, glowTexture, runeTexture, SKIN, torsoTexture, TUNIC } from './textures';

/**
 * Trollmannslærlingen: en ung mann med vanlige, voksne proporsjoner, bygget
 * i kode etter konseptskissene. Mørkt, rufsete hår, grønn tunika med snøring
 * og oppbrettede ermer, mørke bukser, slitte skinnstøvler, stor rund sekk med
 * flasker som dingler, krystall om halsen, runer på hender og underarmer, og
 * en lang, krokete vandrestav med tråder, amuletter og en fjær.
 *
 * Figuren er et hierarki av ledd som animasjonen styrer (se Apprentice.ts).
 * Fronten er -Z, høyre hånd er +X, og føttene står på y = 0.
 */
export const BODY = {
  /** Høyden på bekkenleddet når han står rett. */
  pelvisY: 0.95,
  hipX: 0.085,
  hipDrop: 0.02,
  thigh: 0.44,
  shin: 0.4,
  /** Ankelens høyde over bakken når foten står flatt. */
  ankle: 0.09,
  spineY: 0.04,
  torso: 0.46,
  shoulderX: 0.185,
  shoulderY: 0.4,
  upperArm: 0.29,
  forearm: 0.255,
  neck: 0.058,
  /** Midten av hodet over hodeleddet. */
  headC: 0.105,
  staffLen: 1.95,
};

/** Noe som henger og dingler (flasker, amuletter, fjær, hårlokker). */
export interface DangleSpec {
  joint: THREE.Group;
  /** Lengden på «pendelen» i meter. */
  len: number;
  /** Hvor tungt den henger (9.8 = fritt hengende). */
  gravity: number;
  /** Fjæring tilbake mot hvilestillingen (hår og stive ting). */
  stiff: number;
  /** Hvor mye lufta drar i den (fart og oppdrift). */
  drag: number;
  /** 0–1: hvor lett den løftes av oppdrift når han svever. */
  light: number;
}

export interface Finger {
  base: THREE.Group;
  mid: THREE.Group;
}

export interface ApprenticeJoints {
  pelvis: THREE.Group;
  spine: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  handL: THREE.Group;
  handR: THREE.Group;
  thighL: THREE.Group;
  thighR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  footL: THREE.Group;
  footR: THREE.Group;
  pack: THREE.Group;
  staff: THREE.Group;
}

const TROUSERS = '#45433a';
const BOOT = '#6d4b30';
const BOOT_DARK = '#4e3522';
const LEATHER = '#7c5433';
const LEATHER_DARK = '#583a24';
const PACK = '#7a5a3b';
const PACK_DARK = '#5e4229';
const BRASS = '#9f8444';
const HAIR = '#3f2a1e';
const HAIR_LIGHT = '#54392a';
const WOOD = '#4b3525';
const WOOD_LIGHT = '#5e4530';

/** Overkroppens form: [radius, høyde over livet]. Sett ovenfra er den oval. */
const TORSO: [number, number][] = [
  [0.118, -0.03], [0.132, 0.02], [0.146, 0.14], [0.164, 0.26], [0.17, 0.33], [0.16, 0.388], [0.118, 0.428], [0.066, 0.452], [0.044, 0.47],
];
const TORSO_Z = 0.66;

function torsoR(y: number): number {
  for (let i = 1; i < TORSO.length; i++) {
    const a = TORSO[i - 1]!;
    const b = TORSO[i]!;
    if (y <= b[1]) return a[0] + (b[0] - a[0]) * Math.max(0, (y - a[1]) / (b[1] - a[1]));
  }
  return TORSO[TORSO.length - 1]![0];
}
/** Et punkt på overkroppen: `a` = vinkel rundt (0 = foran, + = høyre side), `y` = høyde, `off` = ut fra flaten. */
function onTorso(a: number, y: number, off = 0): THREE.Vector3 {
  const r = torsoR(y) + off;
  return v3(Math.sin(a) * r, y, -Math.cos(a) * r * TORSO_Z);
}
function torsoN(a: number): THREE.Vector3 {
  return v3(Math.sin(a), 0, -Math.cos(a) / TORSO_Z).normalize();
}

export class ApprenticeModel {
  readonly root = new THREE.Group();
  readonly joints: ApprenticeJoints;
  /** Fingrene per hånd: tommel først, så pekefinger til lillefinger. */
  readonly fingers: { L: Finger[]; R: Finger[] } = { L: [], R: [] };
  readonly dangles: DangleSpec[] = [];
  /** Toppen av staven (der magien kommer ut), og midten (der hendene lyser). */
  readonly weaponTip = new THREE.Object3D();
  readonly staffMid = new THREE.Object3D();
  /** Runene: lyser opp når han tryller. */
  readonly runeMaterial: THREE.MeshBasicMaterial;
  readonly crystalMaterial: THREE.MeshLambertMaterial;
  readonly glows: { handL?: THREE.Sprite; handR?: THREE.Sprite; crystal?: THREE.Sprite; staff?: THREE.Sprite } = {};
  /** Skjørtet på tunikaen: formes hver bilde så det legger seg over lårene og svaier. */
  readonly skirt: { mesh: THREE.Mesh; rest: Float32Array; rings: number; segs: number };

  constructor() {
    const B = BODY;
    const sc = new Sculpt();
    const skinOpts = { emissive: '#5a2a1a', emissiveIntensity: 0.32 };
    const skin = mat(SKIN, skinOpts);
    const tunic = mat(TUNIC);
    const tunicDark = mat('#3f552f');
    const trousers = mat(TROUSERS);
    const boot = mat(BOOT);
    const bootDark = mat(BOOT_DARK);
    const sole = mat('#2c1f17');
    const leather = mat(LEATHER);
    const leatherDark = mat(LEATHER_DARK);
    const brass = mat(BRASS);
    const textured = (map: THREE.Texture | null, fallback: string, extra: THREE.MeshLambertMaterialParameters = {}) =>
      solidPaint(map ? '#ffffff' : fallback, { wrap: 0.55, soft: 0.05, shade: 0.5, rim: 0.35 }, map ? { map, ...extra } : extra);

    // --- Bekken og bein ----------------------------------------------------
    const pelvis = joint('pelvis', 0, B.pelvisY, 0);
    this.root.add(pelvis);
    sc.add(pelvis, ball(0.148, 0.105, 0.104, 16), trousers, 0, -0.03, 0);

    const makeLeg = (s: 1 | -1) => {
      const n = s === 1 ? 'R' : 'L';
      const thigh = joint(`thigh${n}`, s * B.hipX, -B.hipDrop, 0);
      sc.add(thigh, lathe([[0.061, -B.thigh], [0.066, -0.36], [0.079, -0.2], [0.088, -0.07], [0.086, 0]], 1, 1.04), trousers);
      sc.add(thigh, ball(0.086), trousers);
      const knee = joint(`knee${n}`, 0, -B.thigh, 0);
      sc.add(knee, ball(0.062), trousers);
      // Buksa poser seg litt over støvelkanten
      sc.add(knee, lathe([[0.06, 0], [0.059, -0.05], [0.066, -0.085], [0.06, -0.11]]), trousers);
      // Støvel med brettet kant øverst
      sc.add(knee, lathe([[0.063, -0.09], [0.075, -0.1], [0.078, -0.135], [0.075, -0.168], [0.064, -0.172]]), boot);
      sc.add(knee, lathe([[0.064, -0.13], [0.065, -0.2], [0.059, -0.28], [0.05, -0.36], [0.047, -B.shin]], 1, 1.06), bootDark);
      const foot = joint(`foot${n}`, 0, -B.shin, 0);
      sc.add(foot, ball(0.05, 0.05, 0.054), bootDark);
      sc.add(foot, ball(0.049, 0.041, 0.118, 14), bootDark, 0, -0.046, -0.072);
      sc.add(foot, ball(0.047, 0.046, 0.05), bootDark, 0, -0.044, 0.03);
      // Såle og hæl
      sc.add(foot, ball(0.052, 0.015, 0.128), sole, 0, -0.078, -0.068, 0);
      sc.add(foot, ball(0.046, 0.022, 0.046), sole, 0, -0.072, 0.036, 0);
      // Reim rundt ankelen
      sc.add(foot, lathe([[0.053, -0.008], [0.056, 0], [0.053, 0.012]], 1, 1.06), leatherDark, 0, 0, 0, 0);
      knee.add(foot);
      thigh.add(knee);
      pelvis.add(thigh);
      return { thigh, knee, foot };
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);

    // Belter: ett i livet med spenne, og ett som henger litt skjevt og holder flaskene
    sc.add(pelvis, lathe([[0.141, 0.028], [0.147, 0.036], [0.147, 0.066], [0.141, 0.074]], 1, 0.7, 20), leatherDark);
    const belt2 = lathe([[0.146, -0.012], [0.151, -0.006], [0.151, 0.012], [0.146, 0.018]], 1, 0.72, 20);
    belt2.rotateZ(-0.13);
    sc.add(pelvis, belt2, leather, 0, 0.024, 0);
    sc.add(pelvis, new THREE.BoxGeometry(0.05, 0.054, 0.012), brass, 0, 0.051, -0.106, 0.004);
    sc.add(pelvis, new THREE.BoxGeometry(0.03, 0.034, 0.014), leatherDark, 0, 0.051, -0.107, 0);
    sc.add(pelvis, new THREE.BoxGeometry(0.008, 0.03, 0.018), brass, 0.004, 0.051, -0.108, 0);
    // Belteveske på høyre hofte
    sc.add(pelvis, ball(0.05, 0.062, 0.034), leather, 0.15, -0.035, -0.035);
    sc.add(pelvis, ball(0.053, 0.036, 0.037), leatherDark, 0.151, -0.004, -0.036);
    sc.add(pelvis, ball(0.01), brass, 0.158, -0.03, -0.07, 0);
    sc.add(pelvis, new THREE.BoxGeometry(0.022, 0.05, 0.012), leatherDark, 0.146, 0.03, -0.03, 0);

    // --- Skjørtet på tunikaen (formes hver bilde) ---------------------------
    this.skirt = buildSkirt(pelvis);

    // --- Overkropp ------------------------------------------------------------
    const spine = joint('spine', 0, B.spineY, 0);
    pelvis.add(spine);
    const torso = lathe(TORSO, 1, TORSO_Z, 24);
    {
      const p = torso.getAttribute('position');
      const uv = torso.getAttribute('uv');
      const y0 = TORSO[0]![1];
      const y1 = TORSO[TORSO.length - 1]![1];
      for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) - y0) / (y1 - y0));
    }
    sc.add(spine, torso, textured(torsoTexture(), TUNIC));

    // Reimene til sekken: over skuldrene og ned til beltet, med spenner foran
    const strap = (pts: THREE.Vector3[], nor: THREE.Vector3[], w: number, material: THREE.Material) => sc.add(spine, tube(pts, () => w / 2, 6, 0.3, undefined, nor), material, 0, 0, 0, 0.005);
    for (const s of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      const nor: THREE.Vector3[] = [];
      for (const y of [-0.02, 0.08, 0.18, 0.28, 0.35]) {
        const a = s * (0.52 + y * 0.35);
        pts.push(onTorso(a, y, 0.006));
        nor.push(torsoN(a));
      }
      pts.push(v3(s * 0.112, 0.405, -0.058), v3(s * 0.118, 0.436, -0.01), v3(s * 0.114, 0.425, 0.045));
      nor.push(v3(0, 0.5, -1).normalize(), v3(0, 1, 0), v3(0, 0.6, 1).normalize());
      for (const y of [0.36, 0.26, 0.16]) {
        const a = s * (Math.PI - 0.6);
        pts.push(onTorso(a, y, 0.006));
        nor.push(torsoN(a));
      }
      strap(curve(pts, 26), curveNormals(nor, 26), 0.034, leatherDark);
      const bp = onTorso(s * 0.6, 0.235, 0.012);
      const buckle = new THREE.BoxGeometry(0.036, 0.028, 0.008);
      buckle.rotateY(-s * 0.55);
      sc.add(spine, buckle, brass, bp.x, bp.y, bp.z, 0.004);
    }
    // Skråreima fra høyre skulder til venstre hofte
    {
      const pts: THREE.Vector3[] = [];
      const nor: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const a = 0.95 - t * 2.45;
        const y = 0.385 - t * 0.4;
        pts.push(onTorso(a, y, 0.012));
        nor.push(torsoN(a));
      }
      strap(curve(pts, 20), curveNormals(nor, 20), 0.028, leather);
      const bp = onTorso(0.2, 0.26, 0.019);
      const buckle = new THREE.BoxGeometry(0.03, 0.024, 0.008);
      buckle.rotateZ(0.6);
      sc.add(spine, buckle, brass, bp.x, bp.y, bp.z, 0.004);
    }

    // --- Halskjedet: råslipt krystall i en tynn lærsnor ----------------------
    const necklace = joint('necklace', 0, 0.44, -0.035);
    spine.add(necklace);
    this.crystalMaterial = solidPaint('#8cecf4', { wrap: 0.6, shade: 0.7, gloss: 0.9, rim: 0.5 }, { emissive: '#2fc6e0', emissiveIntensity: 0.9, flatShading: true });
    {
      const end = v3(0, -0.145, -0.088);
      for (const s of [-1, 1]) sc.add(necklace, tube(bezier(v3(s * 0.05, 0, 0), v3(s * 0.045, -0.07, -0.07), end, 8), () => 0.0028, 4), leatherDark, 0, 0, 0, 0);
      const top = new THREE.ConeGeometry(0.012, 0.014, 6);
      top.translate(0, 0.007, 0);
      const mid = new THREE.CylinderGeometry(0.012, 0.0125, 0.016, 6);
      mid.translate(0, -0.008, 0);
      const tip = new THREE.ConeGeometry(0.0125, 0.03, 6);
      tip.rotateX(Math.PI);
      tip.translate(0, -0.031, 0);
      for (const g of [top, mid, tip]) sc.add(necklace, g, this.crystalMaterial, end.x, end.y - 0.02, end.z, 0.004);
      sc.add(necklace, lathe([[0.007, -0.004], [0.009, 0], [0.007, 0.006]]), leatherDark, end.x, end.y - 0.004, end.z, 0);
      const glow = this.sprite('#7fe9ff', 0.16);
      if (glow) {
        glow.position.set(end.x, end.y - 0.03, end.z - 0.01);
        necklace.add(glow);
        this.glows.crystal = glow;
      }
    }
    this.dangles.push({ joint: necklace, len: 0.16, gravity: 3, stiff: 160, drag: 1.2, light: 0.5 });

    // --- Sekken ------------------------------------------------------------------
    const pack = joint('pack', 0, 0.36, 0.1);
    spine.add(pack);
    this.buildPack(sc, pack);

    // --- Hals og hode --------------------------------------------------------------
    const neck = joint('neck', 0, B.torso, 0);
    spine.add(neck);
    sc.add(neck, lathe([[0.047, -0.03], [0.041, 0.02], [0.041, 0.06], [0.044, 0.09]], 1, 1, 12), skin, 0, 0, 0.004);
    const head = joint('head', 0, B.neck, -0.006);
    head.scale.setScalar(1.05);
    neck.add(head);
    this.buildHead(sc, head, skin, textured(faceTexture(), SKIN, skinOpts));

    // --- Armer ------------------------------------------------------------------------
    this.runeMaterial = new THREE.MeshBasicMaterial({ color: '#f1ecdf', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const runes = runeTexture();
    if (runes) this.runeMaterial.map = runes;
    else this.runeMaterial.visible = false;

    const makeArm = (s: 1 | -1) => {
      const n = s === 1 ? 'R' : 'L';
      /** Håndflaten vender denne veien (x) når armen henger. */
      const p = -s;
      const shoulder = joint(`shoulder${n}`, s * B.shoulderX, B.shoulderY, 0);
      // Erme: løst over overarmen, brettet opp rett under albuen
      sc.add(shoulder, ball(0.058, 0.056, 0.058), tunic, -s * 0.008, -0.004, 0);
      sc.add(shoulder, lathe([[0.05, -B.upperArm], [0.052, -0.2], [0.055, -0.07], [0.054, 0]]), tunic);
      const elbow = joint(`elbow${n}`, 0, -B.upperArm, 0);
      sc.add(elbow, ball(0.051), tunic);
      sc.add(elbow, lathe([[0.05, -0.085], [0.063, -0.078], [0.067, -0.05], [0.064, -0.024], [0.052, -0.012]]), tunicDark);
      sc.add(elbow, lathe([[0.058, -0.052], [0.069, -0.047], [0.069, -0.036], [0.058, -0.03]]), tunic, 0, 0, 0, 0);
      // Underarm og håndledd
      const fore: [number, number][] = [[0.03, -B.forearm], [0.033, -0.22], [0.041, -0.13], [0.044, -0.08], [0.042, -0.03]];
      sc.add(elbow, lathe(fore, 0.92, 1), skin);
      sc.add(elbow, ball(0.0285, 0.03, 0.031), skin, 0, -B.forearm, 0, 0);
      // Runene ligger som et tynt skall utenpå huden
      const shell = lathe(fore.map(([r, y]) => [r + 0.0012, y] as [number, number]).filter(([, y]) => y <= -0.075), 0.92, 1, 16);
      halfU(shell, 0);
      const shellMesh = new THREE.Mesh(shell, this.runeMaterial);
      shellMesh.renderOrder = 2;
      elbow.add(shellMesh);

      const hand = joint(`hand${n}`, 0, -B.forearm, 0);
      sc.add(hand, ball(0.0155, 0.05, 0.043, 12), skin, 0, -0.05, 0);
      sc.add(hand, ball(0.016, 0.022, 0.03), skin, p * 0.006, -0.03, -0.022, 0);
      const patch = new THREE.PlaneGeometry(0.074, 0.088, 6, 4);
      {
        // Bøy lappen rundt håndbaken
        const pp = patch.getAttribute('position');
        for (let i = 0; i < pp.count; i++) pp.setZ(i, 0.0162 * Math.sqrt(Math.max(0, 1 - (pp.getX(i) / 0.043) ** 2 * 0.8)) + 0.0006);
      }
      patch.rotateY((-p * Math.PI) / 2);
      patch.translate(0, -0.052, 0);
      halfU(patch, 0.5);
      const patchMesh = new THREE.Mesh(patch, this.runeMaterial);
      patchMesh.renderOrder = 2;
      hand.add(patchMesh);

      const fingers: Finger[] = [];
      const finger = (x: number, y: number, z: number, len: number, r: number) => {
        const base = joint('finger', x, y, z);
        const l0 = len * 0.55;
        const l1 = len * 0.45;
        const g0 = new THREE.CapsuleGeometry(r, l0, 3, 8);
        g0.translate(0, -l0 / 2, 0);
        sc.add(base, g0, skin, 0, 0, 0, 0.004);
        const mid = joint('fingerMid', 0, -l0, 0);
        const g1 = new THREE.CapsuleGeometry(r * 0.88, l1, 3, 8);
        g1.translate(0, -l1 / 2, 0);
        sc.add(mid, g1, skin, 0, 0, 0, 0.004);
        base.add(mid);
        hand.add(base);
        fingers.push({ base, mid });
      };
      // Tommel, så pekefinger (foran) til lillefinger (bak)
      finger(p * 0.008, -0.026, -0.036, 0.074, 0.0105);
      const lens = [0.082, 0.09, 0.084, 0.066];
      for (let f = 0; f < 4; f++) finger(0, f === 0 || f === 3 ? -0.089 : -0.095, -0.031 + f * 0.0205, lens[f]!, 0.0088);
      this.fingers[n] = fingers;

      const glow = this.sprite('#7fe9ff', 0.3);
      if (glow) {
        glow.position.set(0, -0.06, 0);
        hand.add(glow);
        this.glows[s === 1 ? 'handR' : 'handL'] = glow;
      }
      elbow.add(hand);
      shoulder.add(elbow);
      spine.add(shoulder);
      return { shoulder, elbow, hand };
    };
    const armL = makeArm(-1);
    const armR = makeArm(1);

    // --- Staven: eget ledd under roten, hendene griper rundt den -----------------
    const staff = joint('staff');
    this.root.add(staff);
    this.buildStaff(sc, staff);

    // Flaskene på hofta: to røde og en blå, i lærreimer med metallklips
    this.flask(sc, pelvis, -0.118, 0.018, -0.082, 0.07, 0.033, '#d9262a');
    this.flask(sc, pelvis, -0.152, 0.012, -0.03, 0.115, 0.039, '#d9262a');
    this.flask(sc, pelvis, -0.158, 0.008, 0.03, 0.06, 0.046, '#2a6fe0');

    sc.finish();
    addOutline(this.skirt.mesh, Sculpt.OUTLINE, '#2a1c1a');

    this.joints = {
      pelvis, spine, neck, head,
      shoulderL: armL.shoulder, shoulderR: armR.shoulder,
      elbowL: armL.elbow, elbowR: armR.elbow,
      handL: armL.hand, handR: armR.hand,
      thighL: legL.thigh, thighR: legR.thigh,
      kneeL: legL.knee, kneeR: legR.knee,
      footL: legL.foot, footR: legR.foot,
      pack, staff,
    };
    this.root.name = 'apprentice';
  }

  private sprite(color: string, size: number): THREE.Sprite | null {
    const map = glowTexture();
    if (!map) return null;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }));
    s.scale.setScalar(size);
    s.userData.size = size;
    s.renderOrder = 3;
    return s;
  }

  /** Rund glassflaske med brygg som lyser svakt, hengende i en lærreim. */
  private flask(sc: Sculpt, parent: THREE.Object3D, x: number, y: number, z: number, cord: number, r: number, liquid: string): void {
    const j = joint('flask', x, y, z);
    parent.add(j);
    const leatherDark = mat(LEATHER_DARK);
    const glass = flaskGlass();
    const cy = -cord - r * 1.5;
    sc.add(j, tube([v3(0, 0.01, 0), v3(0, -cord, 0)], () => 0.0032, 4), leatherDark, 0, 0, 0, 0);
    sc.add(j, new THREE.TorusGeometry(0.008, 0.0022, 4, 8), mat(BRASS), 0, -cord * 0.35, 0, 0);
    // Kork, hals med lærreim rundt, og kula med brygg
    sc.add(j, new THREE.CylinderGeometry(r * 0.3, r * 0.26, r * 0.32, 8), mat('#b08a58'), 0, cy + r * 1.56, 0, 0.004);
    sc.add(j, new THREE.CylinderGeometry(r * 0.3, r * 0.36, r * 0.55, 10, 1, true), glass, 0, cy + r * 1.18, 0);
    sc.add(j, lathe([[r * 0.33, -r * 0.07], [r * 0.4, 0], [r * 0.33, r * 0.07]]), leatherDark, 0, cy + r * 1.36, 0, 0);
    sc.add(j, ball(r, r, r, 16), glass, 0, cy, 0);
    const liq = mat(liquid, { emissive: liquid, emissiveIntensity: 0.55 });
    const fill = new THREE.SphereGeometry(r * 0.9, 16, 10, 0, Math.PI * 2, Math.PI * 0.36, Math.PI * 0.64);
    sc.add(j, fill, liq, 0, cy, 0, 0);
    const top = new THREE.CircleGeometry(r * 0.9 * Math.sin(Math.PI * 0.36), 16);
    top.rotateX(-Math.PI / 2);
    sc.add(j, top, liq, 0, cy + r * 0.9 * Math.cos(Math.PI * 0.36), 0, 0);
    sc.add(j, ball(r * 0.2, r * 0.3, r * 0.12), mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.7 }), -r * 0.42, cy + r * 0.42, -r * 0.72, 0);
    this.dangles.push({ joint: j, len: cord + r * 1.6, gravity: 9.8, stiff: 0, drag: 0.75, light: 0.12 });
  }

  /** Hodet: formet skalle med hake og nese, tegnet ansikt, og rufsete hår i mange lokker. */
  private buildHead(sc: Sculpt, head: THREE.Group, skin: THREE.Material, face: THREE.Material): void {
    const cy = BODY.headC;
    const skull = new THREE.SphereGeometry(1, 26, 20);
    const p = skull.getAttribute('position');
    const uv = skull.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      const y = p.getY(i);
      let z = p.getZ(i);
      if (y < 0) {
        const t = -y;
        // Kjeven smalner mot haka, og bakhodet går inn mot nakken
        x *= 1 - 0.5 * Math.pow(t, 1.5);
        z *= z > 0 ? 1 - 0.42 * t : 1 - 0.1 * t * t;
      }
      if (z < 0) z *= 0.93;
      const X = x * 0.08;
      const Y = y * 0.113;
      p.setXYZ(i, X, Y + cy, z * 0.094);
      uv.setXY(i, 0.5 + X / 0.2, 0.5 + Y / 0.25);
    }
    skull.computeVertexNormals();
    sc.add(head, skull, face);
    // Nese og ører
    const nose = ball(0.0105, 0.024, 0.016);
    nose.rotateX(-0.32);
    sc.add(head, nose, skin, 0, cy - 0.028, -0.089, 0);
    sc.add(head, ball(0.0115, 0.0095, 0.012), skin, 0, cy - 0.044, -0.0935, 0);
    for (const s of [-1, 1]) sc.add(head, ball(0.01, 0.026, 0.017), skin, s * 0.077, cy - 0.012, 0.008, 0.004);

    // --- Hår -------------------------------------------------------------------
    const hair = mat(HAIR);
    const hairLight = mat(HAIR_LIGHT);
    const hc = v3(0, cy + 0.013, 0.012);
    const R = v3(0.091, 0.129, 0.107);
    /** Punkt på «hårkula»: θ rundt hodet (0 = foran, + = høyre), φ = høyde (π/2 = issen). */
    const P = (th: number, ph: number, scale = 1) => v3(Math.sin(th) * Math.cos(ph) * R.x, Math.sin(ph) * R.y, -Math.cos(th) * Math.cos(ph) * R.z).multiplyScalar(scale).add(hc);
    const cap = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    cap.scale(R.x * 0.97, R.y * 0.97, R.z * 0.97);
    cap.rotateX(0.62);
    sc.add(head, cap, hair, hc.x, hc.y, hc.z, 0);

    const rng = createRng(4711);
    let count = 0;
    const HAIR_LINE = 0.0045;
    const shape = (width: number) => (u: number) => width * (0.55 + 0.45 * Math.sin(Math.PI * Math.pow(u, 0.6))) * (1 - Math.pow(u, 2.6));
    const put = (target: THREE.Object3D, origin: THREE.Vector3, pts: THREE.Vector3[], root: THREE.Vector3, width: number) => {
      const hint = root.clone().sub(hc).normalize();
      for (const q of pts) q.sub(origin);
      sc.add(target, tube(pts, shape(width), 6, 0.4, hint), count++ % 3 === 1 ? hairLight : hair, 0, 0, 0, HAIR_LINE);
    };
    /** Lokk som ligger over hodet, med tuppen løftet `out` meter ut fra håret. */
    const lock = (target: THREE.Object3D, origin: THREE.Vector3, th: number, phRoot: number, phTip: number, dTh: number, out: number, width: number, lift = 0.08) => {
      const a = P(th, phRoot, 0.99);
      const m = P(th + dTh * 0.5, (phRoot + phTip) / 2, 1.07 + lift);
      const t = P(th + dTh, phTip, 1.03 + out / 0.1);
      put(target, origin, bezier(a, m, t, 7), a, width);
    };
    /** Lokk som henger fritt ned fra hodet og spriker ut i tuppen. */
    const hang = (target: THREE.Object3D, origin: THREE.Vector3, th: number, phRoot: number, phBase: number, dTh: number, drop: number, flick: number, width: number) => {
      const a = P(th, phRoot, 0.99);
      const c1 = P(th + dTh * 0.3, (phRoot + phBase) / 2, 1.16);
      const c2 = P(th + dTh, phBase, 1.08);
      c2.y -= drop * 0.8;
      const rad = v3(Math.sin(th + dTh), 0, -Math.cos(th + dTh));
      const t = c2.clone().addScaledVector(rad, flick);
      t.y += flick * 0.3 - drop * 0.2;
      put(target, origin, new THREE.CubicBezierCurve3(a, c1, c2, t).getPoints(8), a, width);
    };
    const group = (name: string, th: number, ph: number, len: number, stiff: number): { j: THREE.Group; o: THREE.Vector3 } => {
      const o = P(th, ph, 1.0);
      const j = joint(name, o.x, o.y, o.z);
      head.add(j);
      this.dangles.push({ joint: j, len, gravity: 1.5, stiff, drag: 2.4, light: 1 });
      return { j, o };
    };
    const zero = v3();

    // Issen: rufsete lokker som stråler ut fra virvelen, med tupper som løfter seg
    for (let i = 0; i < 15; i++) {
      const th = (i / 15) * Math.PI * 2 + range(rng, -0.2, 0.2);
      const front = Math.abs(Math.atan2(Math.sin(th), Math.cos(th))) < 1.1;
      lock(head, zero, th, range(rng, 1.1, 1.42), front ? range(rng, 0.6, 0.78) : range(rng, 0.15, 0.5), range(rng, -0.45, 0.45), range(rng, 0.008, 0.03), range(rng, 0.034, 0.044));
    }
    // Bakhodet og sidene, øvre lag
    for (let i = 0; i < 11; i++) {
      const th = Math.PI + (i - 5) * 0.42 + range(rng, -0.1, 0.1);
      lock(head, zero, th, range(rng, 0.8, 1.1), range(rng, -0.1, 0.2), range(rng, -0.25, 0.25), range(rng, 0.012, 0.035), range(rng, 0.038, 0.046));
    }
    // Luggen: faller ned i panna i spisse lokker, delt litt til siden
    const fringe = group('hairFringe', -0.05, 0.95, 0.09, 260);
    const fr: [number, number, number][] = [
      [-1.0, 0.3, -0.25], [-0.72, 0.12, -0.3], [-0.42, 0.2, -0.32], [-0.18, 0.02, -0.2], [0.05, 0.12, 0.28], [0.3, -0.02, 0.22],
      [0.55, 0.16, 0.3], [0.85, 0.08, 0.3], [1.05, 0.3, 0.2], [-0.3, 0.3, 0.35], [0.15, 0.28, -0.3],
    ];
    for (const [th, tip, d] of fr) lock(fringe.j, fringe.o, th, range(rng, 0.95, 1.12), tip + 0.035, d, range(rng, 0.004, 0.012), range(rng, 0.03, 0.04), 0.09);
    // Sidene: dekker ørene, rammer inn ansiktet og spriker ut ved kjeven
    for (const s of [-1, 1]) {
      const side = group(s === 1 ? 'hairSideR' : 'hairSideL', s * 1.45, 0.6, 0.11, 220);
      const ths = [0.95, 1.15, 1.38, 1.62, 1.86, 2.1];
      ths.forEach((th, i) => hang(side.j, side.o, s * th, range(rng, 0.7, 1.0), -0.12, s * range(rng, -0.1, 0.1), i === 0 ? 0.055 : range(rng, 0.025, 0.065), i === 0 ? 0.012 : range(rng, 0.022, 0.05), range(rng, 0.034, 0.042)));
    }
    // Nakken: de lengste lokkene, ned mot halsen, med tupper som spriker
    for (let b = 0; b < 3; b++) {
      const back = group(`hairBack${b}`, Math.PI + (b - 1) * 0.62, 0.35, 0.13, 180);
      for (let i = 0; i < 4; i++) {
        const th = Math.PI + (b - 1) * 0.62 + (i - 1.5) * 0.17 + range(rng, -0.05, 0.05);
        hang(back.j, back.o, th, range(rng, 0.45, 0.85), -0.28, range(rng, -0.12, 0.12), range(rng, 0.085, 0.145), range(rng, 0.03, 0.065), range(rng, 0.038, 0.048));
      }
    }
    // Noen tjafser som stikker rett opp og ut
    const tufts = group('hairTufts', 2.6, 1.2, 0.07, 300);
    for (let i = 0; i < 7; i++) lock(tufts.j, tufts.o, (i / 7) * Math.PI * 2 + range(rng, -0.3, 0.3), range(rng, 1.05, 1.35), range(rng, 0.7, 0.95), range(rng, -0.6, 0.6), range(rng, 0.018, 0.034), range(rng, 0.022, 0.03), 0.1);
  }

  /** Stor, rund sekk i lær og lerret, med klaff, spenner, sidelommer og tre flasker. */
  private buildPack(sc: Sculpt, pack: THREE.Group): void {
    const body = mat(PACK);
    const dark = mat(PACK_DARK);
    const brass = mat(BRASS);
    const c = v3(0, -0.2, 0.175);
    const R = v3(0.225, 0.25, 0.18);
    sc.add(pack, ball(R.x, R.y, R.z, 20), body, c.x, c.y, c.z);
    // Klaffen henger over toppen og ned på utsiden
    const flap = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.38);
    flap.scale(R.x * 1.04, R.y * 1.04, R.z * 1.06);
    flap.rotateX(0.5);
    sc.add(pack, flap, dark, c.x, c.y + 0.004, c.z);
    // Snurpet åpning og bærehank
    sc.add(pack, ball(0.07, 0.035, 0.06), body, 0, c.y + R.y * 0.93, c.z - 0.045);
    const handle = new THREE.TorusGeometry(0.034, 0.008, 5, 12, Math.PI);
    handle.rotateY(Math.PI / 2);
    sc.add(pack, handle, dark, 0, c.y + R.y * 0.96, c.z - 0.05, 0.004);
    // Reima midt på klaffen, med spenne
    const E = (ph: number, th: number, off: number) => v3(Math.sin(th) * Math.cos(ph) * (R.x + off), Math.sin(ph) * (R.y + off), Math.cos(th) * Math.cos(ph) * (R.z + off)).add(c);
    {
      const pts: THREE.Vector3[] = [];
      const nor: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const ph = 1.0 - i * 0.2;
        pts.push(E(ph, 0, 0.016));
        nor.push(E(ph, 0, 0.1).sub(E(ph, 0, 0)).normalize());
      }
      sc.add(pack, tube(pts, () => 0.017, 6, 0.3, undefined, nor), mat(LEATHER_DARK), 0, 0, 0, 0.004);
      const b = E(-0.02, 0, 0.022);
      sc.add(pack, new THREE.BoxGeometry(0.05, 0.042, 0.012), brass, b.x, b.y, b.z, 0.004);
      sc.add(pack, new THREE.BoxGeometry(0.03, 0.022, 0.014), mat(LEATHER_DARK), b.x, b.y, b.z + 0.001, 0);
    }
    // Lomme på utsiden, og en lomme på hver side
    sc.add(pack, ball(0.1, 0.075, 0.05), body, 0, c.y - 0.095, c.z + R.z * 0.86);
    sc.add(pack, ball(0.105, 0.045, 0.054), dark, 0, c.y - 0.05, c.z + R.z * 0.87);
    sc.add(pack, new THREE.BoxGeometry(0.026, 0.07, 0.012), mat(LEATHER_DARK), 0, c.y - 0.085, c.z + R.z * 0.86 + 0.05, 0);
    sc.add(pack, new THREE.BoxGeometry(0.036, 0.03, 0.014), brass, 0, c.y - 0.098, c.z + R.z * 0.86 + 0.052, 0.004);
    for (const s of [-1, 1]) {
      sc.add(pack, ball(0.058, 0.082, 0.075), body, s * (R.x - 0.012), c.y - 0.075, c.z - 0.005);
      sc.add(pack, ball(0.062, 0.045, 0.08), dark, s * (R.x - 0.01), c.y - 0.022, c.z - 0.005);
      sc.add(pack, ball(0.011), brass, s * (R.x + 0.044), c.y - 0.04, c.z - 0.005, 0);
    }
    // Flaskene: rød til venstre, blå til høyre, og en liten rød under klaffen
    this.flask(sc, pack, -(R.x + 0.03), c.y + 0.02, c.z + 0.07, 0.06, 0.047, '#d9262a');
    this.flask(sc, pack, R.x + 0.03, c.y + 0.02, c.z + 0.07, 0.07, 0.044, '#2a6fe0');
    this.flask(sc, pack, 0.075, c.y - 0.03, c.z + R.z + 0.012, 0.05, 0.027, '#d9262a');
    this.dangles.push({ joint: pack, len: 0.4, gravity: 0, stiff: 420, drag: 0.5, light: 0.05 });
  }

  /** Lang, krokete stav av mørkt tre. Ingen stein på toppen: bare tråder, reimer, amuletter og en fjær. */
  private buildStaff(sc: Sculpt, staff: THREE.Group): void {
    const L = BODY.staffLen;
    const wood = mat(WOOD);
    const ctrl = [
      v3(0, 0, 0), v3(0.012, 0.25, -0.01), v3(-0.015, 0.5, 0.012), v3(0.018, 0.8, 0), v3(-0.012, 1.1, -0.016),
      v3(0.022, 1.35, 0.008), v3(-0.02, 1.55, 0.02), v3(0.028, 1.75, -0.012), v3(-0.004, 1.88, 0.012), v3(-0.03, L, 0.02),
    ];
    const line = new THREE.CatmullRomCurve3(ctrl, false, 'catmullrom', 0.5);
    /** Hvor langt opp i buen (0–1) staven er i høyden `y`. */
    const uOf = (y: number) => {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 18; i++) {
        const mid = (lo + hi) / 2;
        if (line.getPoint(mid).y < y) lo = mid;
        else hi = mid;
      }
      return (lo + hi) / 2;
    };
    const at = (y: number) => line.getPoint(uOf(y));
    const knot = (t: number, c: number, w: number) => Math.exp(-(((t - c) / w) ** 2));
    const radius = (t: number) => (0.0165 + 0.0085 * Math.pow(t, 0.8)) * (1 + 0.3 * knot(t, 0.33, 0.025) + 0.26 * knot(t, 0.63, 0.02) + 0.3 * knot(t, 0.83, 0.022) + 0.22 * knot(t, 0.97, 0.03)) * (1 - 0.25 * knot(t, 0, 0.03));
    sc.add(staff, tube(line.getPoints(56), radius, 8), wood);
    // Kvistfester og en avbrukket grein
    sc.add(staff, tube(bezier(at(1.62), at(1.66).add(v3(0.04, 0.03, 0.01)), at(1.7).add(v3(0.06, 0.07, 0.015)), 5), (t) => 0.012 * (1 - t * 0.5), 6), wood, 0, 0, 0);
    sc.add(staff, ball(0.012, 0.02, 0.012), mat(WOOD_LIGHT), at(0.64).x + 0.016, 0.64, at(0.64).z, 0);

    // Fargede tråder surret rundt: rød, grønn og oker
    const band = (y: number, h: number, color: string) => {
      const c = at(y);
      const r = radius(uOf(y)) + 0.0018;
      sc.add(staff, lathe([[r - 0.003, -h / 2], [r, -h / 4], [r, h / 4], [r - 0.003, h / 2]], 1, 1, 10), mat(color), c.x, y, c.z, 0);
    };
    band(1.535, 0.016, '#9c342c');
    band(1.513, 0.014, '#4f7a40');
    band(1.492, 0.016, '#b88a34');
    band(1.468, 0.018, '#9c342c');
    band(1.3, 0.014, '#4f7a40');
    band(1.282, 0.012, '#b88a34');
    // Lærreimer i spiral
    const spiral = (y0: number, y1: number, turns: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        const y = y0 + (y1 - y0) * t;
        const c = at(y);
        const r = radius(uOf(y)) + 0.0025;
        const a = t * turns * Math.PI * 2;
        pts.push(v3(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r));
      }
      sc.add(staff, tube(pts, () => 0.0045, 4), mat(LEATHER), 0, 0, 0, 0);
    };
    spiral(1.33, 1.44, 3);
    spiral(1.55, 1.63, 2);
    spiral(1.04, 1.2, 3.5);

    // Det som dingler: amuletter, perler og fjær i tynne snorer
    const cordMat = mat(LEATHER_DARK);
    const hang = (y: number, ang: number, len: number, build: (j: THREE.Group, end: number) => void, light = 0.35) => {
      const c = at(y);
      const r = radius(uOf(y)) + 0.004;
      const j = joint('amulet', c.x + Math.cos(ang) * r, y, c.z + Math.sin(ang) * r);
      staff.add(j);
      sc.add(j, tube([v3(0, 0.004, 0), v3(0, -len, 0)], () => 0.0022, 4), cordMat, 0, 0, 0, 0);
      build(j, -len);
      this.dangles.push({ joint: j, len: len + 0.04, gravity: 9.8, stiff: 0, drag: light > 0.6 ? 3.2 : 1.1, light });
    };
    const feather = (j: THREE.Group, y: number, len: number, tilt: number) => {
      const pts = bezier(v3(0, y, 0), v3(tilt * 0.4, y - len * 0.5, 0.004), v3(tilt, y - len, 0), 7);
      sc.add(j, tube(pts, (t) => 0.019 * Math.sin(Math.PI * Math.pow(t, 0.75)) + 0.002, 6, 0.1, v3(0, 0, 1)), mat('#b9b4aa'), 0, 0, 0, 0.004);
      const tip = pts.slice(4);
      sc.add(j, tube(tip, (t) => 0.0185 * Math.sin(Math.PI * Math.pow(0.57 + t * 0.43, 0.75)) + 0.001, 6, 0.13, v3(0, 0, 1)), mat('#4c4640'), 0, 0, 0, 0);
      sc.add(j, tube(pts, () => 0.0018, 4), mat('#ece6d8'), 0, 0, 0.002, 0);
    };
    const bead = (j: THREE.Group, y: number, r: number, color: string) => sc.add(j, ball(r), mat(color), 0, y, 0, 0);
    hang(1.5, 0.3, 0.1, (j, e) => {
      bead(j, e + 0.03, 0.009, '#9c342c');
      bead(j, e + 0.012, 0.008, '#b88a34');
      feather(j, e, 0.17, 0.02);
    }, 0.9);
    hang(1.47, 2.2, 0.05, (j, e) => {
      bead(j, e + 0.01, 0.008, '#4f7a40');
      feather(j, e, 0.13, -0.015);
    }, 0.9);
    hang(1.46, 4.1, 0.2, (j, e) => {
      bead(j, e + 0.04, 0.0085, '#b88a34');
      // Rund bronseamulett med et preget tegn
      const coin = new THREE.CylinderGeometry(0.023, 0.023, 0.006, 12);
      coin.rotateX(Math.PI / 2);
      sc.add(j, coin, mat('#a8742f', { emissive: '#3a2206', emissiveIntensity: 0.3 }), 0, e - 0.022, 0, 0.004);
      const mark = new THREE.TorusGeometry(0.011, 0.0025, 4, 10);
      sc.add(j, mark, mat('#e0b25a'), 0, e - 0.022, -0.004, 0);
    });
    hang(1.52, 5.4, 0.3, (j, e) => {
      bead(j, e + 0.06, 0.008, '#9c342c');
      bead(j, e + 0.04, 0.007, '#4f7a40');
      // Avlang treamulett
      sc.add(j, ball(0.014, 0.022, 0.007), mat('#8a5a2c'), 0, e - 0.02, 0, 0.004);
    });
    hang(1.3, 1.2, 0.08, (j, e) => {
      bead(j, e, 0.011, '#b88a34');
      bead(j, e - 0.018, 0.008, '#9c342c');
    });

    this.weaponTip.position.copy(at(L));
    this.staffMid.position.set(0, L / 2, 0);
    staff.add(this.weaponTip, this.staffMid);
    const glow = this.sprite('#ffe9a8', 0.5);
    if (glow) {
      this.staffMid.add(glow);
      this.glows.staff = glow;
    }
  }

  dispose(): void {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}

let glassMat: THREE.MeshLambertMaterial | undefined;
function flaskGlass(): THREE.MeshLambertMaterial {
  glassMat ??= solidPaint('#e4f6f4', { wrap: 0.7, shade: 0.8, gloss: 1, rim: 0.9 }, { transparent: true, opacity: 0.3, depthWrite: false });
  return glassMat;
}

/** Legger teksturkoordinatene i venstre (0) eller høyre (0.5) halvdel av runebildet. */
function halfU(g: THREE.BufferGeometry, offset: number): void {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, offset + uv.getX(i) * 0.5);
}

/** Normaler langs en bue: glir jevnt mellom de oppgitte. */
function curveNormals(nor: THREE.Vector3[], samples: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const f = (i / samples) * (nor.length - 1);
    const a = Math.min(nor.length - 2, Math.floor(f));
    out.push(nor[a]!.clone().lerp(nor[a + 1]!, f - a).normalize());
  }
  return out;
}

/** Skjørtet: en klokke av ringer fra beltet og ned til midt på låret, med folder og frynsete kant. */
function buildSkirt(pelvis: THREE.Group): ApprenticeModel['skirt'] {
  const rings = 9;
  const segs = 30;
  const pos = new Float32Array(rings * segs * 3);
  const uv = new Float32Array(rings * segs * 2);
  const rng = createRng(31);
  for (let k = 0; k < rings; k++) {
    const t = k / (rings - 1);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const w = Math.pow(t, 0.8);
      const rx = 0.141 + (0.192 - 0.141) * w;
      const rz = 0.097 + (0.152 - 0.097) * w;
      const pleat = 1 + 0.045 * Math.sin(a * 7 + 1) * t + 0.02 * Math.sin(a * 13 + 2) * t;
      let y = 0.052 - 0.335 * t;
      // Slitt og frynsete nederst
      if (k === rings - 1) y += (rng() - 0.6) * 0.03;
      const i = (k * segs + j) * 3;
      pos[i] = Math.sin(a) * rx * pleat;
      pos[i + 1] = y;
      pos[i + 2] = -Math.cos(a) * rz * pleat;
      uv[(k * segs + j) * 2] = j / segs;
      uv[(k * segs + j) * 2 + 1] = 1 - t;
    }
  }
  const idx: number[] = [];
  for (let k = 0; k < rings - 1; k++) {
    for (let j = 0; j < segs; j++) {
      const a = k * segs + j;
      const b = k * segs + ((j + 1) % segs);
      idx.push(a, b, a + segs, b, b + segs, a + segs);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  // Åpen form: finn retningen ved å lukke den i tankene (ringen øverst er minst)
  faceOutward(geo);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat(TUNIC, { side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.name = 'skirt';
  pelvis.add(mesh);
  return { mesh, rest: pos, rings, segs };
}
