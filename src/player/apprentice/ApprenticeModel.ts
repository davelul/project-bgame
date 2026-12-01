import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { createRng, range } from '../../core/random';
import { ball, bezier, faceOutward, lathe, LINE, lineMaterial, Sculpt, toon, tube, v3 } from './build';
import { clay, field, sculpt, type Clay } from './sdf';
import { faceTexture, glowTexture, runeTexture, SKIN, torsoTexture, TUNIC, UNDERSHIRT } from './textures';

/**
 * Trollmannslærlingen: en ung mann med vanlige, voksne proporsjoner, bygget
 * i kode etter konseptskissene. Kroppen er «leire» (se sdf.ts): overkropp,
 * skuldre, armer og bein er sammenhengende, myke flater som bøyes med
 * skjelettet, ikke kuler og sylindre som er satt sammen. Ansiktet er tegnet
 * på en formet hodeskalle, håret er buede bånd over en hårbunn, og sekken er
 * en avrundet lærsekk med lokk, reimer og sidelommer.
 *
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
  torso: 0.452,
  shoulderX: 0.168,
  shoulderY: 0.39,
  upperArm: 0.29,
  forearm: 0.255,
  neck: 0.04,
  /** Midten av hodet over hodeleddet. */
  headC: 0.118,
  staffLen: 1.95,
};

/** Noe som henger og dingler (flasker, amuletter, fjær, hårlokker). */
export interface DangleSpec {
  joint: THREE.Object3D;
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
  /** Flasker: radius, så de dulter borti hverandre i stedet for å gå gjennom. */
  radius?: number;
  /** Kollisjonsflate for flasker: 'hip' holder klar av skjørt/lår, 'pack' holder klar av sekken. */
  collider?: 'hip' | 'pack';
  /** Maksimal svingvinkel fra hvilestilling (radianer). */
  maxAngle?: number;
}

export interface Finger {
  base: THREE.Object3D;
  mid: THREE.Object3D;
}

export interface ApprenticeJoints {
  pelvis: THREE.Bone;
  spine: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  shoulderL: THREE.Bone;
  shoulderR: THREE.Bone;
  elbowL: THREE.Bone;
  elbowR: THREE.Bone;
  handL: THREE.Bone;
  handR: THREE.Bone;
  thighL: THREE.Bone;
  thighR: THREE.Bone;
  kneeL: THREE.Bone;
  kneeR: THREE.Bone;
  footL: THREE.Bone;
  footR: THREE.Bone;
  pack: THREE.Group;
  staff: THREE.Group;
}

const TROUSERS = '#3b433d';
const BOOT = '#88502b';
const BOOT_CUFF = '#5f351b';
const LEATHER = '#92582e';
const LEATHER_DARK = '#5b341a';
const PACK = '#a26639';
const PACK_DARK = '#724421';
const BEDROLL = '#dec79e';
const BEDROLL_INNER = '#b69767';
const BRASS = '#e4b74a';
const HAIR = '#4f2f1c';
const HAIR_LIGHT = '#78492b';
const HAIR_DARK = '#341d10';
const WOOD = '#684127';
const WOOD_LIGHT = '#8b5c3a';
const TORSO_Z = 0.66;

function bone(name: string, x = 0, y = 0, z = 0): THREE.Bone {
  const b = new THREE.Bone();
  b.name = name;
  b.position.set(x, y, z);
  return b;
}
function group(name: string, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  return g;
}

/** Går fra `from` i retningen `dir` til vi er ute av leira, og gir punktet på flaten (pluss `off` utenfor). */
function hit(list: Clay[], from: THREE.Vector3, dir: THREE.Vector3, off = 0): { p: THREE.Vector3; n: THREE.Vector3 } {
  let t = 0;
  const q = new THREE.Vector3();
  while (t < 0.5 && field(list, from.x + dir.x * t, from.y + dir.y * t, from.z + dir.z * t) < 0) t += 0.004;
  let lo = Math.max(0, t - 0.004);
  let hi = t;
  for (let i = 0; i < 10; i++) {
    const m = (lo + hi) / 2;
    if (field(list, from.x + dir.x * m, from.y + dir.y * m, from.z + dir.z * m) < 0) lo = m;
    else hi = m;
  }
  q.copy(from).addScaledVector(dir, hi);
  const e = 0.003;
  const n = new THREE.Vector3(
    field(list, q.x + e, q.y, q.z) - field(list, q.x - e, q.y, q.z),
    field(list, q.x, q.y + e, q.z) - field(list, q.x, q.y - e, q.z),
    field(list, q.x, q.y, q.z + e) - field(list, q.x, q.y, q.z - e),
  ).normalize();
  return { p: q.addScaledVector(n, off), n };
}

/** Rektangel med runde hjørner (smalere øverst hvis `taper` < 1), til sekk og lommer. */
function roundedShape(w: number, h: number, r: number, taper = 1): THREE.Shape {
  const s = new THREE.Shape();
  const b = w / 2;
  const t = (w * taper) / 2;
  s.moveTo(-b + r, -h / 2);
  s.lineTo(b - r, -h / 2);
  s.quadraticCurveTo(b, -h / 2, b - (b - t) * (r / h), -h / 2 + r);
  s.lineTo(t + (b - t) * (r / h), h / 2 - r);
  s.quadraticCurveTo(t, h / 2, t - r, h / 2);
  s.lineTo(-t + r, h / 2);
  s.quadraticCurveTo(-t, h / 2, -t - (b - t) * (r / h), h / 2 - r);
  s.lineTo(-b + (b - t) * (r / h), -h / 2 + r);
  s.quadraticCurveTo(-b, -h / 2, -b + r, -h / 2);
  return s;
}

/** Myk, avrundet «pute»: flaten presses ut i dybden med runde kanter og glatte normaler. */
function pillow(w: number, h: number, depth: number, r: number, bevel: number, taper = 1): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(roundedShape(w, h, r, taper), { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const merged = mergeVertices(g, 0.0005);
  merged.computeVertexNormals();
  return merged;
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
  readonly crystalMaterial: THREE.MeshToonMaterial;
  readonly glows: { handL?: THREE.Sprite; handR?: THREE.Sprite; crystal?: THREE.Sprite; staffCrystal?: THREE.Sprite; staff?: THREE.Sprite } = {};
  /** Skjørtet på tunikaen: formes hver bilde så det legger seg over lårene og svaier. */
  readonly skirt: { mesh: THREE.Mesh; rest: Float32Array; rings: number; segs: number };

  constructor() {
    const B = BODY;
    const sc = new Sculpt();
    const skin = toon(SKIN);
    const leather = toon(LEATHER);
    const leatherDark = toon(LEATHER_DARK);
    const brass = toon(BRASS);

    // --- Skjelettet ----------------------------------------------------------
    const pelvis = bone('hips', 0, B.pelvisY, 0);
    const spine = bone('spine', 0, B.spineY, 0);
    const neck = bone('neck', 0, B.torso, 0);
    const head = bone('head', 0, B.neck, -0.004);
    this.root.add(pelvis);
    pelvis.add(spine);
    spine.add(neck);
    neck.add(head);
    const limb = (parent: THREE.Bone, names: [string, string, string], x: number, y: number, l1: number, l2: number) => {
      const a = bone(names[0], x, y, 0);
      const b = bone(names[1], 0, -l1, 0);
      const c = bone(names[2], 0, -l2, 0);
      parent.add(a);
      a.add(b);
      b.add(c);
      return [a, b, c] as const;
    };
    const [shoulderL, elbowL, handL] = limb(spine, ['upperArmL', 'forearmL', 'handL'], -B.shoulderX, B.shoulderY, B.upperArm, B.forearm);
    const [shoulderR, elbowR, handR] = limb(spine, ['upperArmR', 'forearmR', 'handR'], B.shoulderX, B.shoulderY, B.upperArm, B.forearm);
    const [thighL, kneeL, footL] = limb(pelvis, ['thighL', 'shinL', 'footL'], -B.hipX, -B.hipDrop, B.thigh, B.shin);
    const [thighR, kneeR, footR] = limb(pelvis, ['thighR', 'shinR', 'footR'], B.hipX, -B.hipDrop, B.thigh, B.shin);
    const bones = [pelvis, spine, neck, head, shoulderL, elbowL, handL, shoulderR, elbowR, handR, thighL, kneeL, footL, thighR, kneeR, footR];
    const ix = (b: THREE.Bone) => bones.indexOf(b);
    // Grunnstilling mens leira formes: armene og beina litt ut fra kroppen
    shoulderL.rotation.z = -0.8;
    shoulderR.rotation.z = 0.8;
    thighL.rotation.z = -0.1;
    thighR.rotation.z = 0.1;
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    const addSkin = (geo: THREE.BufferGeometry, material: THREE.Material, line: string, thickness = Sculpt.OUTLINE) => {
      const m = new THREE.SkinnedMesh(geo, material);
      m.castShadow = true;
      m.frustumCulled = false;
      this.root.add(m);
      m.bind(skeleton, new THREE.Matrix4());
      if (thickness > 0) {
        const o = new THREE.SkinnedMesh(geo, lineMaterial(line, thickness));
        o.frustumCulled = false;
        o.name = 'outline';
        this.root.add(o);
        o.bind(skeleton, new THREE.Matrix4());
      }
      return m;
    };
    const one = (b: THREE.Bone): [number, number][] => [[ix(b), 1]];

    // --- Tunikaen: overkropp, skuldre og ermer i ett stykke ---------------------
    const sq: [number, number, number] = [1, 1, TORSO_Z];
    const tunicClay: Clay[] = [
      clay(spine, [[ix(pelvis), 0.5], [ix(spine), 0.5]], [0, -0.03, 0], [0, 0.14, 0], 0.127, 0.146, 0.03, sq),
      clay(spine, one(spine), [0, 0.14, 0], [0, 0.3, 0], 0.146, 0.166, 0.03, sq),
      // Bryst og skulderparti
      clay(spine, one(spine), [-0.092, 0.35, 0], [0.092, 0.35, 0], 0.07, 0.07, 0.04, [1, 1, 0.92]),
      clay(spine, one(spine), [0, 0.415, 0], [0, 0.452, 0], 0.057, 0.049, 0.025),
    ];
    for (const [s, upper, fore] of [[-1, shoulderL, elbowL], [1, shoulderR, elbowR]] as const) {
      // Skrånende skulderlinje fra halsen og ut (trapezius), så overarm og erme med brett
      tunicClay.push(
        clay(spine, one(spine), [s * 0.04, 0.44, 0.004], [s * 0.14, 0.394, 0], 0.034, 0.046, 0.035, [1, 1, 0.95]),
        clay(upper, [[ix(upper), 0.6], [ix(spine), 0.4]], [0, 0, 0], [0, -0.07, 0], 0.056, 0.055, 0.04),
        clay(upper, one(upper), [0, -0.05, 0], [0, -B.upperArm, 0], 0.055, 0.05, 0.03),
        clay(fore, one(fore), [0, 0, 0], [0, -0.055, 0], 0.05, 0.052, 0.02),
        clay(fore, one(fore), [0, -0.045, 0], [0, -0.074, 0], 0.058, 0.057, 0.006),
      );
      // Kremfarget lin-mansjett som titter ut under det opprullede ermet (uten klipping i albuen)
      sc.line = LINE.brown;
      sc.add(fore, lathe([[0.042, -0.094], [0.048, -0.086], [0.052, -0.074], [0.047, -0.068]], 1, 1, 18), toon(UNDERSHIRT), 0, 0, 0, 0.002);
      // Smal lærreim ved håndleddet for eventyrer-detalj
      sc.add(fore, lathe([[0.031, -0.244], [0.0345, -0.236], [0.0345, -0.222], [0.031, -0.214]], 0.94, 1, 16), leatherDark, 0, 0, 0, 0.0018);
    }
    const tunicGeo = sculpt(tunicClay, 0.007);
    {
      // Teksturen legges på forfra: V-åpningen med snøring midt på brystet, vev ellers
      const o = spine.getWorldPosition(new THREE.Vector3());
      const p = tunicGeo.getAttribute('position');
      const uv = tunicGeo.getAttribute('uv');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) - o.x;
        const v = (p.getY(i) - o.y + 0.03) / 0.5;
        const front = p.getZ(i) - o.z < 0.01 && Math.abs(x) < 0.16;
        uv.setXY(i, front ? 0.5 + x / 0.45 : 0.03 + Math.abs(x) * 0.12, front ? v : Math.min(v, 0.6));
      }
    }
    const torsoMap = torsoTexture();
    addSkin(tunicGeo, toon(torsoMap ? '#ffffff' : TUNIC, { map: torsoMap }), LINE.green);

    // --- Hud: hals, underarmer og hender -------------------------------------------
    const neckClay = [
      clay(spine, one(spine), [0, 0.415, 0.012], [0, 0.46, 0.012], 0.044, 0.038, 0.02),
      clay(neck, [[ix(neck), 0.5], [ix(head), 0.5]], [0, 0, 0.012], [0, 0.072, 0.014], 0.038, 0.036, 0.02),
    ];
    addSkin(sculpt(neckClay, 0.005), skin, LINE.brown, 0.002);
    const armClay = (s: number, fore: THREE.Bone, hand: THREE.Bone): Clay[] => [
      clay(fore, one(fore), [0, -0.05, 0], [0, -B.forearm, 0], 0.038, 0.029, 0.02, [0.94, 1, 1]),
      clay(fore, one(fore), [0, -0.075, 0.004], [0, -0.15, 0.003], 0.04, 0.035, 0.03, [0.94, 1, 1]),
      clay(hand, one(hand), [0, 0.01, 0], [0, -0.03, 0], 0.026, 0.029, 0.02, [0.86, 1, 1]),
      clay(hand, one(hand), [0, -0.035, 0], [0, -0.082, 0], 0.034, 0.039, 0.02, [0.42, 1, 1]),
      clay(hand, one(hand), [s * -0.004, -0.028, -0.02], [s * -0.006, -0.048, -0.03], 0.015, 0.013, 0.015),
    ];
    const armL = armClay(-1, elbowL, handL);
    const armR = armClay(1, elbowR, handR);
    addSkin(sculpt(armL, 0.004), skin, LINE.brown, 0.0022);
    addSkin(sculpt(armR, 0.004), skin, LINE.brown, 0.0022);

    // --- Bukser og støvler -------------------------------------------------------------
    const legClay: Clay[] = [clay(pelvis, one(pelvis), [-0.055, -0.03, 0], [0.055, -0.03, 0], 0.098, 0.098, 0.04, [1, 1, 0.96])];
    for (const [thigh, knee] of [[thighL, kneeL], [thighR, kneeR]] as const) {
      legClay.push(
        clay(thigh, one(thigh), [0, 0, 0], [0, -B.thigh, 0], 0.088, 0.062, 0.035),
        clay(knee, one(knee), [0, 0, 0], [0, -0.1, 0], 0.061, 0.059, 0.02),
        clay(knee, one(knee), [0, -0.07, 0], [0, -0.095, 0], 0.066, 0.066, 0.01),
      );
    }
    addSkin(sculpt(legClay, 0.007), toon(TROUSERS), LINE.dark);
    for (const [side, knee, foot] of [[-1, kneeL, footL], [1, kneeR, footR]] as const) {
      const boot: Clay[] = [
        // Leggen, ankelen og foten i varmt kastanjelær
        clay(knee, one(knee), [0, -0.145, 0.002], [0, -0.27, 0.004], 0.065, 0.057, 0.02),
        clay(knee, one(knee), [0, -0.27, 0.004], [0, -B.shin, 0], 0.057, 0.047, 0.02),
        clay(foot, one(foot), [0, 0, 0], [0, -0.034, 0.016], 0.048, 0.05, 0.025),
        clay(foot, one(foot), [0, -0.046, 0.03], [0, -0.05, -0.13], 0.045, 0.043, 0.025, [1, 0.86, 1]),
        clay(foot, one(foot), [0, -0.052, -0.12], [0, -0.055, -0.17], 0.042, 0.034, 0.02, [1, 0.8, 1]),
      ];
      addSkin(sculpt(boot, 0.005), toon(BOOT), LINE.brown);
      // Tydelig brettet støvelkant i mørkere lær + ankelreim med messingspenne
      sc.line = LINE.brown;
      sc.add(knee, lathe([[0.064, -0.178], [0.076, -0.17], [0.079, -0.128], [0.074, -0.104], [0.062, -0.102]], 1, 1.03, 20), toon(BOOT_CUFF), 0, 0, 0.002, 0.0024);
      sc.add(knee, lathe([[0.048, -0.378], [0.054, -0.372], [0.054, -0.352], [0.048, -0.346]], 1, 1.05, 18), leatherDark, 0, 0, 0.003, 0.0018);
      sc.add(knee, new THREE.BoxGeometry(0.012, 0.024, 0.022), brass, side * 0.053, -0.362, -0.006, 0.0014);
      sc.line = LINE.dark;
      sc.add(foot, ball(0.05, 0.014, 0.125), toon('#2c1c14'), 0, -0.081, -0.07, 0);
      sc.add(foot, ball(0.045, 0.02, 0.046), toon('#2c1c14'), 0, -0.074, 0.034, 0);
    }
    sc.line = LINE.brown;

    // Belter: ett i livet med messingspenne, og ett som henger lett skjevt og bærer flaskene
    sc.add(pelvis, lathe([[0.139, 0.028], [0.146, 0.036], [0.146, 0.068], [0.139, 0.076]], 1, 0.72, 28), leatherDark);
    const belt2 = lathe([[0.148, -0.012], [0.154, -0.006], [0.154, 0.014], [0.148, 0.02]], 1, 0.74, 28);
    belt2.rotateZ(-0.1);
    sc.add(pelvis, belt2, leather, 0, 0.022, 0);
    sc.add(pelvis, new THREE.BoxGeometry(0.048, 0.052, 0.011), brass, 0, 0.052, -0.105, 0.002);
    sc.add(pelvis, new THREE.BoxGeometry(0.028, 0.032, 0.013), leatherDark, 0, 0.052, -0.106, 0);
    sc.add(pelvis, new THREE.BoxGeometry(0.007, 0.03, 0.017), brass, 0.004, 0.052, -0.107, 0);
    // Belteveske på høyre hofte
    const pouch = pillow(0.07, 0.085, 0.03, 0.02, 0.012);
    pouch.rotateY(-0.9);
    sc.add(pelvis, pouch, leather, 0.156, -0.032, -0.038);
    const pouchLid = pillow(0.078, 0.04, 0.036, 0.016, 0.012);
    pouchLid.rotateY(-0.9);
    sc.add(pelvis, pouchLid, leatherDark, 0.158, -0.005, -0.04);
    sc.add(pelvis, ball(0.0085), brass, 0.175, -0.028, -0.06, 0);

    // --- Skjørtet på tunikaen (formes hver bilde) ---------------------------
    this.skirt = buildSkirt(pelvis, torsoMap);

    // Reimene til sekken: over skuldrene og ned til beltet, med spenner foran
    const so = spine.getWorldPosition(new THREE.Vector3());
    const local = (h: { p: THREE.Vector3; n: THREE.Vector3 }) => ({ p: h.p.sub(so), n: h.n });
    const ring = (a: number, y: number, off: number) => local(hit(tunicClay, v3(0, so.y + y, 0), v3(Math.sin(a), 0, -Math.cos(a)), off));
    const strap = (hits: { p: THREE.Vector3; n: THREE.Vector3 }[], w: number, material: THREE.Material) => {
      const line = new THREE.CatmullRomCurve3(hits.map((h) => h.p));
      const pts = line.getPoints(hits.length * 3);
      const nor = pts.map((_, i) => {
        const f = (i / (pts.length - 1)) * (hits.length - 1);
        const a = Math.min(hits.length - 2, Math.floor(f));
        return hits[a]!.n.clone().lerp(hits[a + 1]!.n, f - a).normalize();
      });
      sc.add(spine, tube(pts, () => w / 2, 6, 0.26, undefined, nor), material, 0, 0, 0, 0.002);
    };
    for (const s of [-1, 1]) {
      const hits: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
      for (const y of [-0.02, 0.07, 0.16, 0.25]) hits.push(ring(s * (0.5 + y * 0.3), y, 0.005));
      for (const b of [1.0, 0.5, 0, -0.5, -1.0]) hits.push(local(hit(tunicClay, v3(s * 0.095, so.y + 0.3, 0), v3(0, Math.cos(b), -Math.sin(b)), 0.005)));
      for (const y of [0.24, 0.14]) hits.push(ring(s * (Math.PI - 0.55), y, 0.005));
      strap(hits, 0.032, leatherDark);
      const bp = ring(s * 0.57, 0.2, 0.009);
      const buckle = new THREE.BoxGeometry(0.034, 0.026, 0.007);
      buckle.lookAt(bp.n);
      sc.add(spine, buckle, brass, bp.p.x, bp.p.y, bp.p.z, 0.002);
    }
    {
      // Skråreima fra høyre skulder til venstre hofte
      const hits: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
      for (let i = 0; i <= 8; i++) hits.push(ring(0.85 - (i / 8) * 2.3, 0.36 - (i / 8) * 0.38, 0.011));
      strap(hits, 0.027, leather);
    }

    // --- Halskjedet: råslipt krystall i en tynn lærsnor ----------------------
    const necklace = group('necklace', 0, 0.445, -0.03);
    spine.add(necklace);
    this.crystalMaterial = new THREE.MeshToonMaterial({ color: '#4fe4ff', emissive: '#0aa8e8', emissiveIntensity: 0.65 });
    {
      const chest = ring(0, 0.3, 0.012).p.sub(necklace.position);
      const end = v3(0, chest.y, chest.z);
      for (const s of [-1, 1]) {
        const side = ring(s * 0.75, 0.415, 0.004).p.sub(necklace.position);
        sc.add(necklace, tube(bezier(side, v3(s * 0.035, end.y + 0.07, end.z + 0.012), end, 10), () => 0.0022, 4), leatherDark, 0, 0, 0, 0);
      }
      const top = new THREE.ConeGeometry(0.011, 0.013, 6);
      top.translate(0, 0.0065, 0);
      const mid = new THREE.CylinderGeometry(0.011, 0.0115, 0.015, 6);
      mid.translate(0, -0.0075, 0);
      const tip = new THREE.ConeGeometry(0.0115, 0.028, 6);
      tip.rotateX(Math.PI);
      tip.translate(0, -0.029, 0);
      for (const g of [top, mid, tip]) sc.add(necklace, g, this.crystalMaterial, end.x, end.y - 0.018, end.z, 0.002);
      sc.add(necklace, lathe([[0.006, -0.004], [0.008, 0], [0.006, 0.006]]), leatherDark, end.x, end.y - 0.004, end.z, 0);
      const glow = this.sprite('#52e4ff', 0.14);
      if (glow) {
        glow.position.set(end.x, end.y - 0.03, end.z - 0.01);
        necklace.add(glow);
        this.glows.crystal = glow;
      }
    }
    this.dangles.push({ joint: necklace, len: 0.16, gravity: 3, stiff: 220, drag: 1.2, light: 0.4 });

    // --- Sekken ------------------------------------------------------------------
    const pack = group('backpack', 0, 0.365, 0.088);
    spine.add(pack);
    this.buildPack(sc, pack);

    // --- Hodet --------------------------------------------------------------------
    const faceMap = faceTexture();
    this.buildHead(sc, head, skin, toon(faceMap ? '#ffffff' : SKIN, { map: faceMap }));

    // --- Runer og fingre -------------------------------------------------------------
    this.runeMaterial = new THREE.MeshBasicMaterial({ color: '#18dcf5', transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const runes = runeTexture();
    if (runes) this.runeMaterial.map = runes;
    else this.runeMaterial.visible = false;

    const finishArm = (s: 1 | -1, fore: THREE.Bone, hand: THREE.Bone, list: Clay[]) => {
      /** Håndflaten vender denne veien (x) når armen henger. */
      const p = -s;
      // Runene ligger som et tynt skall tett på huden rundt underarmen
      fore.updateWorldMatrix(true, false);
      const inv = fore.matrixWorld.clone().invert();
      const rings = 9;
      const segs = 20;
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let k = 0; k < rings; k++) {
        const y = -0.095 - (k / (rings - 1)) * 0.14;
        for (let j = 0; j <= segs; j++) {
          const a = (j / segs) * Math.PI * 2;
          const from = v3(0, y, 0).applyMatrix4(fore.matrixWorld);
          const dir = v3(Math.cos(a), 0, Math.sin(a)).transformDirection(fore.matrixWorld);
          const h = hit(list, from, dir, 0.0012).p.applyMatrix4(inv);
          pos.push(h.x, h.y, h.z);
          uv.push((j / segs) * 0.5, 1 - k / (rings - 1));
          if (k < rings - 1 && j < segs) {
            const i0 = k * (segs + 1) + j;
            idx.push(i0, i0 + 1, i0 + segs + 1, i0 + 1, i0 + segs + 2, i0 + segs + 1);
          }
        }
      }
      const shell = new THREE.BufferGeometry();
      shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      shell.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      shell.setIndex(idx);
      const shellMesh = new THREE.Mesh(shell, this.runeMaterial);
      shellMesh.material.side = THREE.DoubleSide;
      shellMesh.renderOrder = 2;
      fore.add(shellMesh);

      const patch = new THREE.PlaneGeometry(0.062, 0.074, 6, 4);
      {
        // Bøy lappen rundt håndbaken
        const pp = patch.getAttribute('position');
        for (let i = 0; i < pp.count; i++) pp.setZ(i, 0.017 * Math.sqrt(Math.max(0, 1 - (pp.getX(i) / 0.04) ** 2 * 0.85)) + 0.0006);
      }
      patch.rotateY((-p * Math.PI) / 2);
      patch.translate(0, -0.056, 0);
      const puv = patch.getAttribute('uv');
      for (let i = 0; i < puv.count; i++) puv.setX(i, 0.5 + puv.getX(i) * 0.5);
      const patchMesh = new THREE.Mesh(patch, this.runeMaterial);
      patchMesh.renderOrder = 2;
      hand.add(patchMesh);

      const fingers: Finger[] = [];
      const finger = (x: number, y: number, z: number, len: number, r: number) => {
        const base = group('finger', x, y, z);
        const l0 = len * 0.55;
        const l1 = len * 0.45;
        const g0 = new THREE.CapsuleGeometry(r, l0, 4, 10);
        g0.translate(0, -l0 / 2, 0);
        sc.add(base, g0, skin, 0, 0, 0, 0.0018);
        const mid = group('fingerMid', 0, -l0, 0);
        const g1 = new THREE.CapsuleGeometry(r * 0.88, l1, 4, 10);
        g1.translate(0, -l1 / 2, 0);
        sc.add(mid, g1, skin, 0, 0, 0, 0.0018);
        base.add(mid);
        hand.add(base);
        fingers.push({ base, mid });
      };
      // Tommel, så pekefinger (foran) til lillefinger (bak)
      finger(p * 0.008, -0.04, -0.038, 0.07, 0.0098);
      const lens = [0.078, 0.086, 0.08, 0.064];
      for (let f = 0; f < 4; f++) finger(0, f === 0 || f === 3 ? -0.11 : -0.116, -0.028 + f * 0.019, lens[f]!, 0.0082);
      this.fingers[s === 1 ? 'R' : 'L'] = fingers;

      const glow = this.sprite('#52e4ff', 0.28);
      if (glow) {
        glow.position.set(0, -0.07, 0);
        hand.add(glow);
        this.glows[s === 1 ? 'handR' : 'handL'] = glow;
      }
    };
    finishArm(-1, elbowL, handL, armL);
    finishArm(1, elbowR, handR, armR);

    // --- Staven: eget ledd under roten, hendene griper rundt den -----------------
    const staff = group('staffPivot');
    this.root.add(staff);
    this.buildStaff(sc, staff);

    // Flaskene på venstre hoftebelte: dyp ametyst-lilla og smaragdgrønn (som i force-blast.jpg),
    // montert rent langs side-bakre hoftebelte så svingende venstrearm aldri klipper over dem
    for (const [hx, hy, hz] of [[-0.188, 0.022, 0.008], [-0.174, 0.018, 0.098]] as const) {
      sc.add(pelvis, tube([v3(hx + 0.038, hy + 0.01, hz - 0.008), v3(hx, hy, hz)], () => 0.006, 6), leatherDark, 0, 0, 0, 0.0014);
      sc.add(pelvis, ball(0.0075), brass, hx + 0.016, hy + 0.005, hz - 0.004, 0);
    }
    this.flask(sc, pelvis, 'potionMana', -0.188, 0.022, 0.008, 0.028, 0.035, '#8622ff', { collider: 'hip', stiff: 55, maxAngle: 0.42 });
    this.flask(sc, pelvis, 'potionHP', -0.174, 0.018, 0.098, 0.034, 0.037, '#06b858', { collider: 'hip', stiff: 55, maxAngle: 0.42 });

    sc.finish();
    const skirtLine = new THREE.Mesh(this.skirt.mesh.geometry, lineMaterial(LINE.green, Sculpt.OUTLINE));
    skirtLine.frustumCulled = false;
    this.skirt.mesh.add(skirtLine);

    // Ut av grunnstillingen: animasjonen styrer leddene fra nå
    for (const b of [shoulderL, shoulderR, thighL, thighR]) b.rotation.set(0, 0, 0);
    this.joints = { pelvis, spine, neck, head, shoulderL, shoulderR, elbowL, elbowR, handL, handR, thighL, thighR, kneeL, kneeR, footL, footR, pack, staff };
    this.root.name = 'apprentice';
  }

  private sprite(color: string, size: number, opacity = 0): THREE.Sprite | null {
    const map = glowTexture();
    if (!map) return null;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity, toneMapped: false }));
    s.scale.setScalar(size);
    s.userData.size = size;
    s.renderOrder = 3;
    return s;
  }

  /** Rund glassflaske: krystallklart glass utenpå og dyp, lysende edelsteinsfarge inni. */
  private flask(
    sc: Sculpt,
    parent: THREE.Object3D,
    name: string,
    x: number,
    y: number,
    z: number,
    cord: number,
    r: number,
    liquid: string,
    opts: { collider?: 'hip' | 'pack'; stiff?: number; maxAngle?: number } = {},
  ): void {
    const j = group(name, x, y, z);
    parent.add(j);
    const leatherDark = toon(LEATHER_DARK);
    const glass = flaskGlass();
    const cy = -cord - r * 1.48;
    sc.line = LINE.dark;
    sc.add(j, tube([v3(0, 0.008, 0), v3(0, -cord, 0)], () => 0.0036, 5), leatherDark, 0, 0, 0, 0);
    sc.add(j, new THREE.TorusGeometry(0.0075, 0.0022, 5, 10), toon(BRASS), 0, -cord * 0.35, 0, 0);
    // Kork, hals med lærreim rundt, og kula med glødende brygg
    sc.add(j, new THREE.CylinderGeometry(r * 0.32, r * 0.27, r * 0.34, 12), toon('#c69a60'), 0, cy + r * 1.56, 0, 0.0018);
    sc.add(j, lathe([[r * 0.44, r * 0.86], [r * 0.31, r * 1.05], [r * 0.31, r * 1.42], [r * 0.38, r * 1.46]], 1, 1, 16), glass, 0, cy, 0, 0.0018);
    sc.add(j, lathe([[r * 0.34, -r * 0.06], [0.003 + r * 0.38, 0], [r * 0.34, r * 0.06]], 1, 1, 12), leatherDark, 0, cy + r * 1.28, 0, 0);
    sc.add(j, ball(r, r, r, 24), glass, 0, cy, 0, 0.002);
    const liq = toon(liquid, { emissive: liquid, emissiveIntensity: 0.72 });
    const fill = new THREE.SphereGeometry(r * 0.9, 24, 14, 0, Math.PI * 2, Math.PI * 0.28, Math.PI * 0.72);
    sc.add(j, fill, liq, 0, cy, 0, 0);
    const top = new THREE.CircleGeometry(r * 0.9 * Math.sin(Math.PI * 0.28), 24);
    top.rotateX(-Math.PI / 2);
    sc.add(j, top, toon(liquid, { emissive: '#ffffff', emissiveIntensity: 0.22 }), 0, cy + r * 0.9 * Math.cos(Math.PI * 0.28), 0, 0);
    // Klart lysglimt i glasset
    const glint = ball(r * 0.16, r * 0.3, r * 0.06);
    glint.rotateZ(0.5);
    sc.add(j, glint, toon('#ffffff', { emissive: '#ffffff', emissiveIntensity: 1 }), -r * 0.42, cy + r * 0.44, -r * 0.76, 0);
    // Diskret farget glorie rundt brygget (bleker ikke fargen!)
    const aura = this.sprite(liquid, r * 3.1, 0.18);
    if (aura) {
      aura.position.set(0, cy, 0);
      j.add(aura);
    }
    sc.line = LINE.brown;
    this.dangles.push({
      joint: j,
      len: cord + r * 1.48,
      gravity: 9.8,
      stiff: opts.stiff ?? 40,
      drag: 1.1,
      light: 0.08,
      radius: r * 1.12,
      collider: opts.collider,
      maxAngle: opts.maxAngle ?? 0.45,
    });
  }

  /**
   * Hodet: ekte 3D-skulpturert Studio Ghibli-hode med proporsjonal størrelse,
   * definert hake og kjevelinje, tydelig 3D-nese og lepper i profil, markerte
   * øyenbryn/vipper i 3D, skulpturerte ører og vindrufset gutte-hår.
   */
  private buildHead(sc: Sculpt, head: THREE.Object3D, skin: THREE.Material, face: THREE.Material): void {
    const cy = BODY.headC;
    const skull = new THREE.SphereGeometry(1, 96, 72);
    const p = skull.getAttribute('position');
    const uv = skull.getAttribute('uv');
    const gauss = (v: number, c: number, w: number) => Math.exp(-(((v - c) / w) ** 2));
    const smoothstep = (e0: number, e1: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };

    const RX = 0.091;
    const RY = 0.116;
    const RZ = 0.099;

    /** Eksakt profil-dybde foran (-Z) som gir ekte panne, øyehuler, nese, lepper, slank anime-HAKE og ren under-hake! */
    const facePlaneZ = (Y: number, X: number): number => {
      const ax = Math.abs(X);
      const center = Math.exp(-((ax / 0.046) ** 2));
      // Grunnplan for ansiktet: pent vertikalt fra panne ned til lepper og hake, så ren hylle inn mot halsen
      let zBase = -0.094;
      if (Y > 0.026) {
        const u = Math.min(1, (Y - 0.026) / 0.09);
        zBase = -0.094 * Math.sqrt(Math.max(0.02, 1 - u * u * 0.96));
      } else if (Y > -0.098) {
        const u = (0.026 - Y) / 0.124;
        zBase = -0.094 + 0.008 * Math.pow(u, 1.15);
      } else {
        // Under haka: ren, mykt skrånet hylle inn mot halsen
        const u = Math.min(1, (-0.098 - Y) / 0.02);
        zBase = -0.086 + 0.104 * Math.pow(u, 0.78);
      }
      // Naturlig runding ut mot kinn og tinninger
      const sideCurve = 0.026 * Math.pow(Math.min(1.15, ax / 0.072), 1.8);
      let Z = zBase + sideCurve;

      // 1) Øyenbrynsbue og myke øyehuler
      Z -= 0.0042 * gauss(Y, 0.022, 0.011) * Math.exp(-((ax / 0.066) ** 2));
      Z += 0.006 * gauss(Y, 0.0, 0.015) * (gauss(X, -0.036, 0.02) + gauss(X, 0.036, 0.02));
      // 2) Subtile kinnbein
      Z -= 0.0035 * gauss(Y, -0.024, 0.018) * (gauss(X, -0.046, 0.022) + gauss(X, 0.046, 0.022));
      // 3) Ekte 3D anime-nese: skarp rygg fra mellom brynene til spiss, med ren underside
      const noseRamp = smoothstep(0.016, -0.026, Y) * (1 - smoothstep(-0.029, -0.039, Y));
      const noseWidth = 0.0078 + 0.0036 * smoothstep(0.012, -0.028, Y);
      const noseBridge = 0.02 * noseRamp * gauss(X, 0, noseWidth);
      const noseTip = 0.0055 * gauss(Y, -0.028, 0.006) * gauss(X, 0, 0.01);
      Z -= noseBridge + noseTip;
      // 4) Ekte 3D lepper og hakegrop (tydelig i profil, silkemyk forfra!)
      const mouthW = gauss(X, 0, 0.02);
      const philtrum = 0.0026 * gauss(Y, -0.044, 0.006) * gauss(X, 0, 0.013);
      const upperLip = -0.005 * gauss(Y, -0.054, 0.005) * mouthW;
      const mouthCrease = 0.0036 * gauss(Y, -0.061, 0.0035) * gauss(X, 0, 0.022);
      const lowerLip = -0.0042 * gauss(Y, -0.068, 0.005) * gauss(X, 0, 0.017);
      const chinDip = 0.0048 * gauss(Y, -0.078, 0.006) * gauss(X, 0, 0.02);
      // 5) Selvsikker, slank 3D anime-hake (ikke flat firkant!)
      const chinBoss = -0.0082 * gauss(Y, -0.093, 0.009) * gauss(X, 0, 0.02) * center;
      Z += philtrum + upperLip + mouthCrease + lowerLip + chinDip + chinBoss;
      return Z;
    };

    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);

      // Breddeprofil: fyldig panne/kinn, markert men grasiøst smalnende Ghibli-kjevelinje ned til en slank, rundet hakespiss!
      let xScale = 1.0;
      if (y < 0) {
        const t = -y;
        xScale = 1.0 - 0.14 * smoothstep(0.05, 0.46, t) - 0.56 * Math.pow(smoothstep(0.34, 0.98, t), 1.2);
      } else {
        xScale = 1.0 + 0.02 * Math.sin(Math.min(1, y) * Math.PI);
      }

      const X = x * xScale * RX;
      // Naturlig skrå kjevelinje: haka foran er lavest, mens kjeven stiger elegant oppover mot øret og halsen!
      const jawLow = smoothstep(0.32, 0.98, Math.max(0, -y));
      const jawBack = smoothstep(-0.55, 0.42, z);
      const jawSide = smoothstep(0.2, 0.85, Math.abs(x));
      const jawLift = 0.024 * jawLow * Math.min(1, jawBack * 0.85 + jawSide * 0.45);
      const Y = y * RY + jawLift;

      let Z: number;
      if (z < 0) {
        const frontBlend = smoothstep(0.04, 0.54, -z);
        const sphereZ = z * RZ * (y < 0 ? 1 - 0.24 * Math.pow(-y, 1.35) : 1);
        const targetZ = facePlaneZ(Y, X);
        Z = sphereZ * (1 - frontBlend) + targetZ * frontBlend;
      } else {
        // Bakhodet: trekker rent og proporsjonalt inn mot nakken nederst
        const backTuck = y < -0.1 ? 1 - 0.56 * Math.pow((-y - 0.1) / 0.9, 1.1) : 1;
        Z = z * RZ * backTuck;
      }
      // Myk under-hake overgang inn mot halsen (kun helt nederst under haka)
      if (y < -0.88 && z <= 0.12) {
        const u = Math.min(1, (-y - 0.88) / 0.12);
        Z = Z * (1 - u * 0.88) + 0.014 * (u * 0.88);
      }

      p.setXYZ(i, X, Y + cy, Z);
      uv.setXY(i, 0.5 + X / 0.26, 0.5 + Y / 0.26);
    }

    // Ekte 3D-mesh-silhuett + klassisk anime cel-shading normal-utjevning:
    // Holder profilen sylskarp (nese, lepper, hake) samtidig som ansiktet forfra & 3/4 blir 100% flekkfritt!
    skull.computeVertexNormals();
    const nor = skull.getAttribute('normal');
    const nReal = new THREE.Vector3();
    const nSoft = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const X = p.getX(i);
      const Y = p.getY(i) - cy;
      const Z = p.getZ(i);
      nReal.fromBufferAttribute(nor, i);
      nSoft.set(X / RX, (Y + 0.008) / RY, (Z - 0.008) / RZ).normalize();
      if (Z < 0.025) {
        const isUnderChin = Y < -0.094 || nReal.y < -0.58;
        const isNoseUnder = Y > -0.039 && Y < -0.028 && Math.abs(X) < 0.011 && Z < -0.095;
        // Under-hake beholder skarp cel-skygge; ansiktsflate glattes ~88% så lepper/hakegrop ikke gir grå flekker!
        const blendAmt = isUnderChin ? 0.22 : isNoseUnder ? 0.55 : 0.88;
        nReal.lerp(nSoft, blendAmt).normalize();
        nor.setXYZ(i, nReal.x, nReal.y, nReal.z);
      }
    }
    sc.line = LINE.brown;
    sc.add(head, skull, face, 0, 0, 0, 0.0017);

    // --- 3D-ansiktstrekk: ekte skulpturerte øyenbryn, øvre vippekanter og 3D-ører ---
    const browMat = toon('#2f180b');
    const lashMat = toon('#190c06');
    const earInnerMat = toon('#d7946f');
    for (const s of [-1, 1]) {
      // 3D selvsikre Ghibli-øyenbryn langs øyenbrynsbuen
      const bPts = [
        v3(s * 0.015, cy + 0.016, facePlaneZ(0.016, s * 0.015) - 0.0024),
        v3(s * 0.031, cy + 0.022, facePlaneZ(0.022, s * 0.031) - 0.0028),
        v3(s * 0.05, cy + 0.023, facePlaneZ(0.023, s * 0.05) - 0.0024),
        v3(s * 0.061, cy + 0.019, facePlaneZ(0.019, s * 0.061) - 0.0018),
      ];
      const bCurve = new THREE.CatmullRomCurve3(bPts).getPoints(10);
      sc.add(head, tube(bCurve, (t) => 0.0034 * (1 - t * 0.56) + 0.0008, 6, 0.45, v3(0, 0, -1)), browMat, 0, 0, 0, 0);

      // 3D øvre vippekant rett over øyet
      const lPts = [
        v3(s * 0.019, cy - 0.002, facePlaneZ(-0.002, s * 0.019) - 0.0016),
        v3(s * 0.033, cy + 0.0085, facePlaneZ(0.0085, s * 0.033) - 0.0022),
        v3(s * 0.049, cy + 0.007, facePlaneZ(0.007, s * 0.049) - 0.002),
        v3(s * 0.056, cy + 0.0025, facePlaneZ(0.0025, s * 0.056) - 0.0015),
      ];
      const lCurve = new THREE.CatmullRomCurve3(lPts).getPoints(10);
      sc.add(head, tube(lCurve, (t) => 0.0024 * Math.sin(Math.PI * (0.15 + t * 0.78)) + 0.0006, 6, 0.4, v3(0, 0, -1)), lashMat, 0, 0, 0, 0);

      // Ekte skulpturerte ører (plassert pent ved kjevelinjen)
      const earShell = ball(0.0105, 0.026, 0.017, 16);
      earShell.rotateZ(s * -0.14);
      earShell.rotateY(s * -0.22);
      sc.add(head, earShell, skin, s * 0.089, cy - 0.012, 0.01, 0.0015);
      const earHollow = ball(0.0065, 0.016, 0.0095, 12);
      earHollow.rotateZ(s * -0.14);
      earHollow.rotateY(s * -0.22);
      sc.add(head, earHollow, earInnerMat, s * 0.092, cy - 0.012, 0.006, 0);
    }

    // --- Hår: fyldig, levende og vindrufset Studio Ghibli gutte-hår (tett rundt nakke og krone!) ---
    const hair = toon(HAIR);
    const hairLight = toon(HAIR_LIGHT);
    const hairDark = toon(HAIR_DARK);
    const hc = v3(0, cy + 0.017, 0.01);
    const R = v3(0.102, 0.132, 0.114);
    /** Punkt på hårkula: θ rundt hodet (0 = foran, + = høyre), φ = høyde (π/2 = issen). */
    const P = (th: number, ph: number, scale = 1) => v3(Math.sin(th) * Math.cos(ph) * R.x, Math.sin(ph) * R.y, -Math.cos(th) * Math.cos(ph) * R.z).multiplyScalar(scale).add(hc);
    const hairline = (th: number) => {
      const a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th)));
      return a < 0.72 ? 0.56 : a < 1.25 ? 0.56 - ((a - 0.72) / 0.53) * 0.84 : -0.28 - Math.min(1, (a - 1.25) / 0.55) * 0.28;
    };
    {
      const cap = new THREE.SphereGeometry(1, 48, 30);
      const cp = cap.getAttribute('position');
      for (let i = 0; i < cp.count; i++) {
        const x = cp.getX(i);
        const y = cp.getY(i);
        const z = cp.getZ(i);
        const th = Math.atan2(x, -z);
        const ph = Math.max(Math.asin(Math.max(-1, Math.min(1, y))), hairline(th));
        const q = P(th, ph, 1.0);
        cp.setXYZ(i, q.x, q.y, q.z);
      }
      cap.computeVertexNormals();
      sc.add(head, cap, hair, 0, 0, 0, 0.0022);
    }

    const rng = createRng(2030);
    let count = 0;
    const HAIR_LINE = 0.0021;
    const blade = (target: THREE.Object3D, origin: THREE.Vector3, pts: THREE.Vector3[], width: number, mat?: THREE.Material, flat = 0.3, outline = HAIR_LINE) => {
      const hint = pts[0]!.clone().sub(hc).normalize();
      const path = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5).getPoints(14);
      for (const q of path) q.sub(origin);
      const shape = (u: number) => {
        const root = Math.pow(Math.sin(Math.PI * Math.min(1, 0.18 + u * 0.82)), 0.45);
        const tip = 1 - Math.pow(u, 2.0) * 0.94;
        return width * Math.max(0.06, root * tip);
      };
      const m = mat ?? (count++ % 3 === 1 ? hairLight : hair);
      sc.add(target, tube(path, shape, 8, flat, hint), m, 0, 0, 0, outline);
    };
    const lock = (target: THREE.Object3D, origin: THREE.Vector3, th: number, phRoot: number, phTip: number, dTh: number, lift: number, width: number, mat?: THREE.Material, outline = HAIR_LINE) => {
      blade(
        target,
        origin,
        [
          P(th, phRoot, 0.98),
          P(th + dTh * 0.35, phRoot + (phTip - phRoot) * 0.38, 1.06 + lift * 0.3),
          P(th + dTh * 0.72, phRoot + (phTip - phRoot) * 0.74, 1.07 + lift * 0.7),
          P(th + dTh, phTip, 1.04 + lift),
        ],
        width,
        mat,
        0.3,
        outline,
      );
    };
    /** Naturlig buet nakkelokk som faller ned og svinger organisk ut bak (ikke rett pinne!). */
    const sweepBack = (target: THREE.Object3D, origin: THREE.Vector3, th: number, phRoot: number, phMid: number, dTh: number, drop: number, kick: number, width: number, mat?: THREE.Material) => {
      const mid = P(th + dTh * 0.65, phMid, 1.06);
      const outDir = v3(Math.sin(th + dTh) * 0.5, -0.35, Math.max(0.45, -Math.cos(th + dTh))).normalize();
      const low = mid.clone().addScaledVector(outDir, kick * 0.45);
      low.y -= drop * 0.55;
      const tip = mid.clone().addScaledVector(outDir, kick);
      tip.y -= drop * 0.95;
      blade(target, origin, [P(th, phRoot, 0.98), P(th + dTh * 0.3, (phRoot + phMid) * 0.5, 1.07), mid, low, tip], width, mat, 0.34);
    };
    const strand = (name: string, th: number, ph: number, len: number, stiff: number): { j: THREE.Group; o: THREE.Vector3 } => {
      const o = P(th, ph, 1.0);
      const j = group(name, o.x, o.y, o.z);
      head.add(j);
      this.dangles.push({ joint: j, len, gravity: 1.3, stiff, drag: 2.2, light: 0.95, maxAngle: 0.28 });
      return { j, o };
    };
    const zero = v3();

    // 1) Issen: 8 fyldige, sollyste lag over kronen (gir livlig volum i stedet for flat hjelm)
    for (let i = 0; i < 8; i++) {
      const th = (i / 8) * Math.PI * 2 + 0.2;
      const isBack = Math.cos(th) < -0.05;
      lock(head, zero, th, 1.36, isBack ? 0.26 : 0.58, range(rng, -0.22, 0.22), isBack ? 0.14 : 0.08, 0.05, i % 2 === 0 ? hairLight : hair, 0);
    }

    // 2) Luggen (fringe): sveiper levende rett over øyenbrynene med tydelige Ghibli-spisser
    const fringe = strand('hairFringe', 0, 0.92, 0.08, 340);
    const bangs: [number, number, number, number, number][] = [
      [-0.95, 0.06, -0.14, 0.07, 0.036],
      [-0.66, 0.04, -0.12, 0.065, 0.038],
      [-0.42, 0.1, -0.15, 0.07, 0.035],
      [-0.16, 0.03, 0.08, 0.065, 0.031],
      [0.08, 0.08, 0.16, 0.07, 0.036],
      [0.36, 0.03, 0.14, 0.065, 0.038],
      [0.64, 0.08, 0.16, 0.07, 0.037],
      [0.92, 0.06, 0.14, 0.075, 0.035],
      [-0.28, 0.24, -0.24, 0.13, 0.028],
      [0.24, 0.22, 0.26, 0.13, 0.028],
    ];
    for (let i = 0; i < bangs.length; i++) {
      const [th, tip, d, lift, w] = bangs[i]!;
      lock(fringe.j, fringe.o, th, range(rng, 0.94, 1.08), tip, d, lift, w, i % 3 === 1 ? hairLight : hair);
    }

    // 3) Sidene (tinningene): skarpe gutte-kinnskjegg foran øret + dekning bak øret ned mot nakken
    for (const s of [-1, 1]) {
      const side = strand(s === 1 ? 'hairSideR' : 'hairSideL', s * 1.4, 0.5, 0.085, 320);
      lock(side.j, side.o, s * 1.08, 0.78, -0.2, s * 0.06, 0.05, 0.03, hair);
      lock(side.j, side.o, s * 1.48, 0.76, -0.22, s * 0.14, 0.07, 0.036, hairLight);
      sweepBack(side.j, side.o, s * 1.82, 0.68, -0.18, s * 0.1, 0.048, 0.034, 0.038, hair);
      sweepBack(side.j, side.o, s * 2.08, 0.56, -0.28, s * 0.08, 0.054, 0.032, 0.038, hairDark);
    }

    // 4) Bakhodet & nakken: fyldige, mykt buede Ghibli-lag ned mot nakken (som i force-blast.jpg!)
    for (let b = 0; b < 3; b++) {
      const back = strand(`hairBack${b}`, Math.PI + (b - 1) * 0.55, 0.3, 0.12, 280);
      for (let i = 0; i < 3; i++) {
        const th = Math.PI + (b - 1) * 0.58 + (i - 1) * 0.24;
        const isUpper = i === 1;
        sweepBack(
          back.j,
          back.o,
          th,
          isUpper ? 0.86 : 0.56,
          isUpper ? 0.1 : -0.22,
          range(rng, -0.08, 0.08),
          isUpper ? 0.05 : 0.064,
          isUpper ? 0.05 : 0.04,
          isUpper ? 0.04 : 0.042,
          isUpper ? hairLight : i === 0 ? hair : hairDark,
        );
      }
    }

    // 5) Levende vindrufsede kronetopper (gir ikonisk Ghibli-silhuett på toppen og bakhodet!)
    const tufts = strand('hairTufts', 2.5, 1.18, 0.075, 350);
    const tuftSpecs: [number, number, number, number, number][] = [
      [2.35, 0.42, -0.2, 0.24, 0.03],
      [3.12, 0.34, 0.14, 0.26, 0.034],
      [-2.35, 0.42, 0.2, 0.24, 0.03],
      [1.1, 0.58, 0.22, 0.2, 0.028],
      [-1.1, 0.58, -0.22, 0.2, 0.028],
      [0.35, 0.68, 0.24, 0.18, 0.026],
    ];
    for (let i = 0; i < tuftSpecs.length; i++) {
      const [th, tip, d, lift, w] = tuftSpecs[i]!;
      lock(tufts.j, tufts.o, th, 1.24, tip, d, lift, w, i % 2 === 0 ? hairLight : hair);
    }
  }

  /** Kompakt, varm eventyrer-lærsekk med sammenrullet sovepose på toppen og to glødende flasker tett og rent bak. */
  private buildPack(sc: Sculpt, pack: THREE.Group): void {
    const body = toon(PACK);
    const dark = toon(PACK_DARK);
    const strapMat = toon(LEATHER_DARK);
    const brass = toon(BRASS);
    const rollMat = toon(BEDROLL);
    const rollInner = toon(BEDROLL_INNER);
    sc.line = LINE.brown;
    const W = 0.265;
    const H = 0.34;
    const D = 0.11;
    const bev = 0.036;
    const c = v3(0, -0.18, D / 2 + bev + 0.01);

    // Selve sekken: kompakt og avrundet så skuldre og grønn tunika synes godt
    sc.add(pack, pillow(W, H, D, 0.09, bev, 0.85), body, c.x, c.y, c.z);
    // Lokket: mørkere kastanjelær som henger pent over
    const lid = pillow(W * 0.92, 0.13, D + 0.026, 0.055, bev, 0.94);
    lid.rotateX(-0.12);
    sc.add(pack, lid, dark, c.x, c.y + H / 2 - 0.015, c.z + 0.006);
    const out = c.z + D / 2 + bev;
    // Lagre eksakt bakflate av sekken (inkl. frontlommen) for flaskekollisjon uten luftrom!
    pack.userData.packBackZ = out + 0.016;

    // Sammenrullet sandfarget sovepose / teppe stroppet fast på toppen av sekken (som i force-blast.jpg!)
    const rollY = c.y + H / 2 + 0.078;
    const rollZ = c.z - 0.004;
    const rollLen = W + 0.065;
    const rollR = 0.052;
    const rollCyl = new THREE.CylinderGeometry(rollR, rollR, rollLen, 18);
    rollCyl.rotateZ(Math.PI / 2);
    sc.add(pack, rollCyl, rollMat, 0, rollY, rollZ, 0.0026);
    for (const s of [-1, 1]) {
      const capOuter = new THREE.CylinderGeometry(rollR * 0.72, rollR * 0.72, 0.006, 14);
      capOuter.rotateZ(Math.PI / 2);
      sc.add(pack, capOuter, rollInner, s * (rollLen / 2 + 0.001), rollY, rollZ, 0);
      const capCore = new THREE.CylinderGeometry(rollR * 0.36, rollR * 0.36, 0.008, 12);
      capCore.rotateZ(Math.PI / 2);
      sc.add(pack, capCore, dark, s * (rollLen / 2 + 0.002), rollY, rollZ, 0);
      const ringStrap = new THREE.TorusGeometry(rollR + 0.004, 0.006, 6, 18);
      ringStrap.rotateY(Math.PI / 2);
      sc.add(pack, ringStrap, strapMat, s * 0.075, rollY, rollZ, 0.0016);
      sc.add(pack, new THREE.BoxGeometry(0.022, 0.02, 0.008), brass, s * 0.075, rollY + 0.005, rollZ + rollR + 0.006, 0.0014);
    }

    // To lærreimer med gyldne spenner ned over lokket
    for (const s of [-1, 1]) {
      const x = s * 0.068;
      const pts = [v3(x, c.y + H / 2 + 0.04, out - 0.03), v3(x, c.y + H / 2, out + 0.015), v3(x, c.y + 0.08, out + 0.014), v3(x, c.y + 0.01, out + 0.004)];
      const nor = [v3(0, 0.7, 0.7).normalize(), v3(0, 0.2, 1).normalize(), v3(0, 0, 1), v3(0, 0, 1)];
      sc.add(pack, tube(pts, () => 0.013, 6, 0.26, undefined, nor), strapMat, 0, 0, 0, 0.0018);
      sc.add(pack, new THREE.BoxGeometry(0.034, 0.028, 0.009), brass, x, c.y + 0.07, out + 0.018, 0.0018);
      sc.add(pack, new THREE.BoxGeometry(0.018, 0.014, 0.011), strapMat, x, c.y + 0.07, out + 0.019, 0);
    }
    // Lomme foran med klaff og messingknapp
    sc.add(pack, pillow(0.16, 0.1, 0.018, 0.03, 0.015), body, 0, c.y - 0.09, out - 0.004);
    sc.add(pack, pillow(0.168, 0.042, 0.022, 0.018, 0.013), dark, 0, c.y - 0.046, out - 0.001);
    sc.add(pack, ball(0.0085), brass, 0, c.y - 0.06, out + 0.02, 0);
    // To kompakte sidelommer
    for (const s of [-1, 1]) {
      const pocket = pillow(0.072, 0.11, 0.018, 0.026, 0.014);
      pocket.rotateY(s * (Math.PI / 2 - 0.1));
      sc.add(pack, pocket, body, s * (W / 2 + 0.006), c.y - 0.075, c.z - 0.004);
      const flap = pillow(0.08, 0.044, 0.022, 0.018, 0.012);
      flap.rotateY(s * (Math.PI / 2 - 0.1));
      sc.add(pack, flap, dark, s * (W / 2 + 0.008), c.y - 0.028, c.z - 0.004);
      sc.add(pack, ball(0.0075), brass, s * (W / 2 + 0.035), c.y - 0.042, c.z - 0.004, 0);
    }

    // To glødende flasker tett og rent mot bakflaten på sekken (klar cyan + dyp ametyst-lilla, som i menu-background.jpg!)
    const flaskZ = out + 0.054;
    const flaskY = c.y - 0.015;
    for (const fx of [-0.064, 0.064]) {
      sc.add(pack, tube([v3(fx, flaskY + 0.012, out + 0.002), v3(fx, flaskY, flaskZ)], () => 0.005, 6), strapMat, 0, 0, 0, 0.0012);
      sc.add(pack, ball(0.0065), brass, fx, flaskY + 0.007, out + 0.018, 0);
    }
    this.flask(sc, pack, 'packPotionMana', -0.064, flaskY, flaskZ, 0.018, 0.034, '#00b4e6', { collider: 'pack', stiff: 130, maxAngle: 0.2 });
    this.flask(sc, pack, 'packPotionHP', 0.064, flaskY, flaskZ, 0.018, 0.034, '#8822ff', { collider: 'pack', stiff: 130, maxAngle: 0.2 });

    this.dangles.push({ joint: pack, len: 0.36, gravity: 0, stiff: 750, drag: 0.8, light: 0.03, maxAngle: 0.045 });
  }

  /** Krokete eikestav med lær-grep, organisk tregaffel og en stor, fasettslipt glødende krystall på toppen! */
  private buildStaff(sc: Sculpt, staff: THREE.Group): void {
    const L = BODY.staffLen;
    const wood = toon(WOOD);
    const woodLight = toon(WOOD_LIGHT);
    const leather = toon(LEATHER);
    const leatherDark = toon(LEATHER_DARK);
    const brass = toon(BRASS);
    sc.line = LINE.dark;

    // Organisk krokete eikeskaft som ender i en gaffel ved y = 1.72
    const shaftTop = 1.72;
    const ctrl = [
      v3(0, 0, 0),
      v3(0.01, 0.26, -0.008),
      v3(-0.014, 0.56, 0.01),
      v3(0.014, 0.86, -0.004),
      v3(-0.006, 1.12, -0.008),
      v3(0.016, 1.38, 0.006),
      v3(-0.014, 1.56, 0.01),
      v3(0.0, shaftTop, 0.0),
    ];
    const line = new THREE.CatmullRomCurve3(ctrl, false, 'catmullrom', 0.5);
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
    const radius = (t: number) =>
      (0.0155 + 0.0085 * Math.pow(t, 0.85)) *
      (1 + 0.22 * knot(t, 0.3, 0.025) + 0.2 * knot(t, 0.62, 0.022) + 0.26 * knot(t, 0.92, 0.04)) *
      (1 - 0.22 * knot(t, 0, 0.03));
    sc.add(staff, tube(line.getPoints(72), radius, 14), wood);
    sc.add(staff, lathe([[0.012, 0], [0.016, 0.025], [0.018, 0.075], [0.015, 0.08]], 1, 1, 12), brass, 0, 0, 0, 0.0018);
    sc.add(staff, ball(0.011, 0.019, 0.011), woodLight, at(0.68).x + 0.015, 0.68, at(0.68).z, 0);

    // Lær-grep rundt hånden (dekker y = 0.98..1.26, passer både 3. person og Viewmodel GRIP = 1.12)
    const spiral = (y0: number, y1: number, turns: number, mat: THREE.Material) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 44; i++) {
        const t = i / 44;
        const y = y0 + (y1 - y0) * t;
        const c = at(y);
        const r = radius(uOf(y)) + 0.0028;
        const a = t * turns * Math.PI * 2;
        pts.push(v3(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r));
      }
      sc.add(staff, tube(pts, () => 0.0046, 5), mat, 0, 0, 0, 0);
    };
    const ringBand = (y: number, h: number, mat: THREE.Material) => {
      const c = at(y);
      const r = radius(uOf(y)) + 0.0035;
      sc.add(staff, lathe([[r - 0.003, -h / 2], [r, -h / 4], [r, h / 4], [r - 0.003, h / 2]], 1, 1, 16), mat, c.x, y, c.z, 0.0014);
    };
    spiral(0.99, 1.24, 5, leather);
    ringBand(0.985, 0.014, brass);
    ringBand(1.25, 0.014, brass);
    spiral(1.62, 1.71, 3, leatherDark);
    ringBand(1.615, 0.014, brass);

    // Organisk tregaffel / krone som griper rundt krystallen (som i force-blast.jpg og menu-background.jpg!)
    const topBase = at(shaftTop);
    const prongA = new THREE.CatmullRomCurve3([
      topBase.clone().add(v3(0, -0.02, 0)),
      topBase.clone().add(v3(-0.048, 0.055, 0.01)),
      topBase.clone().add(v3(-0.068, 0.145, -0.005)),
      topBase.clone().add(v3(-0.042, 0.215, -0.012)),
    ]).getPoints(18);
    const prongB = new THREE.CatmullRomCurve3([
      topBase.clone().add(v3(0, -0.02, 0)),
      topBase.clone().add(v3(0.05, 0.06, -0.008)),
      topBase.clone().add(v3(0.068, 0.155, 0.006)),
      topBase.clone().add(v3(0.036, 0.23, 0.01)),
    ]).getPoints(18);
    const prongBack = new THREE.CatmullRomCurve3([
      topBase.clone().add(v3(0, -0.01, 0.006)),
      topBase.clone().add(v3(0.006, 0.06, 0.048)),
      topBase.clone().add(v3(-0.004, 0.145, 0.042)),
    ]).getPoints(12);
    sc.add(staff, tube(prongA, (t) => 0.0165 * (1 - t * 0.58), 10), wood);
    sc.add(staff, tube(prongB, (t) => 0.0175 * (1 - t * 0.55), 10), wood);
    sc.add(staff, tube(prongBack, (t) => 0.0125 * (1 - t * 0.62), 8), wood);
    const twig = bezier(topBase.clone().add(v3(0.056, 0.1, 0)), topBase.clone().add(v3(0.088, 0.13, 0.01)), topBase.clone().add(v3(0.095, 0.175, 0.012)), 8);
    sc.add(staff, tube(twig, (t) => 0.0085 * (1 - t * 0.65), 7), wood);

    // Stor, fasettslipt safir-cyan krystall i toppen av staven
    const crystalY = shaftTop + 0.145;
    const crysTop = new THREE.ConeGeometry(0.042, 0.115, 6);
    crysTop.translate(0, 0.095, 0);
    const crysMid = new THREE.CylinderGeometry(0.042, 0.036, 0.075, 6);
    crysMid.translate(0, 0.0, 0);
    const crysBot = new THREE.ConeGeometry(0.036, 0.085, 6);
    crysBot.rotateX(Math.PI);
    crysBot.translate(0, -0.08, 0);
    for (const raw of [crysTop, crysMid, crysBot]) {
      raw.rotateY(0.35);
      const faceted = raw.toNonIndexed();
      faceted.computeVertexNormals();
      sc.add(staff, faceted, this.crystalMaterial, topBase.x, crystalY, topBase.z, 0.0022);
    }
    sc.add(staff, lathe([[0.022, -0.018], [0.034, 0.002], [0.028, 0.022]], 1, 1, 8), brass, topBase.x, shaftTop + 0.035, topBase.z, 0.0014);

    // Myk cyan glorie rundt stavkrystallen (bleker ikke fasettene!)
    const crystalGlow = this.sprite('#2ee4ff', 0.36, 0.34);
    if (crystalGlow) {
      crystalGlow.position.set(topBase.x, crystalY + 0.01, topBase.z);
      staff.add(crystalGlow);
      this.glows.staffCrystal = crystalGlow;
    }

    // Én stilren messing-amulett og lys fjær hengende pent rett under gaffelen
    {
      const c = at(1.62);
      const r = radius(uOf(1.62)) + 0.005;
      const j = group('staffAmulet', c.x + r, 1.62, c.z + 0.008);
      staff.add(j);
      const cordLen = 0.075;
      sc.add(j, tube([v3(0, 0.004, 0), v3(0, -cordLen, 0)], () => 0.0022, 5), leatherDark, 0, 0, 0, 0);
      sc.add(j, ball(0.008), brass, 0, -cordLen + 0.016, 0, 0);
      const coin = new THREE.CylinderGeometry(0.016, 0.016, 0.005, 16);
      coin.rotateX(Math.PI / 2);
      sc.add(j, coin, brass, 0, -cordLen - 0.015, 0, 0.0016);
      const fPts = bezier(v3(0, -cordLen, 0), v3(0.012, -cordLen - 0.06, 0.004), v3(0.02, -cordLen - 0.125, 0), 10);
      sc.add(j, tube(fPts, (t) => 0.014 * Math.sin(Math.PI * Math.pow(t, 0.75)) + 0.002, 8, 0.12, v3(0, 0, 1)), toon('#e6dfd0'), 0, 0, 0, 0.0016);
      sc.add(j, tube(fPts.slice(6), (t) => 0.0135 * Math.sin(Math.PI * Math.pow(0.58 + t * 0.42, 0.75)) + 0.001, 8, 0.14, v3(0, 0, 1)), toon('#3d7f6e'), 0, 0, 0, 0);
      this.dangles.push({ joint: j, len: cordLen + 0.08, gravity: 9.8, stiff: 12, drag: 2.2, light: 0.75, maxAngle: 0.85 });
    }
    sc.line = LINE.brown;

    this.weaponTip.position.set(topBase.x, Math.min(L + 0.04, crystalY + 0.06), topBase.z);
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

let glassMat: THREE.MeshToonMaterial | undefined;
function flaskGlass(): THREE.MeshToonMaterial {
  glassMat ??= toon('#ffffff', { transparent: true, opacity: 0.16, emissive: '#b8f2ff', emissiveIntensity: 0.08 });
  return glassMat;
}

/** Skjørtet: en klokke av ringer fra beltet og ned til midt på låret, med myke folder og ren kant. */
function buildSkirt(pelvis: THREE.Object3D, torsoMap: THREE.Texture | null): ApprenticeModel['skirt'] {
  const rings = 12;
  const segs = 48;
  const pos = new Float32Array(rings * segs * 3);
  const uv = new Float32Array(rings * segs * 2);
  for (let k = 0; k < rings; k++) {
    const t = k / (rings - 1);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const w = Math.pow(t, 0.82);
      const rx = 0.137 + (0.188 - 0.137) * w;
      const rz = 0.094 + (0.146 - 0.094) * w;
      const pleat = 1 + 0.036 * Math.sin(a * 7 + 1) * t + 0.014 * Math.sin(a * 13 + 2) * t;
      let y = 0.052 - 0.325 * t;
      // Myk bølget eventyrer-kant nederst (ikke taggete)
      if (k === rings - 1) y += 0.005 * Math.sin(a * 7 + 1);
      const i = (k * segs + j) * 3;
      pos[i] = Math.sin(a) * rx * pleat;
      pos[i + 1] = y;
      pos[i + 2] = -Math.cos(a) * rz * pleat;
      uv[(k * segs + j) * 2] = 0.04 + (j / segs) * 0.12;
      uv[(k * segs + j) * 2 + 1] = 0.08 + (1 - t) * 0.38;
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
  faceOutward(geo);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, toon(torsoMap ? '#ffffff' : TUNIC, { map: torsoMap, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.name = 'skirt';
  pelvis.add(mesh);
  return { mesh, rest: pos, rings, segs };
}
