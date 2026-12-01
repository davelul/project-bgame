import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { createRng, range } from '../../core/random';
import { ball, bezier, faceOutward, lathe, LINE, lineMaterial, Sculpt, toon, tube, v3 } from './build';
import { clay, field, sculpt, type Clay } from './sdf';
import { faceTexture, glowTexture, runeTexture, SKIN, torsoTexture, TUNIC } from './textures';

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
  torso: 0.46,
  shoulderX: 0.168,
  shoulderY: 0.39,
  upperArm: 0.29,
  forearm: 0.255,
  neck: 0.046,
  /** Midten av hodet over hodeleddet. */
  headC: 0.105,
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

const TROUSERS = '#4a473d';
const BOOT = '#6a472d';
const LEATHER = '#7c5433';
const LEATHER_DARK = '#5a3b24';
const PACK = '#80603f';
const PACK_DARK = '#63462c';
const BRASS = '#a88c4a';
const HAIR = '#432c1f';
const HAIR_LIGHT = '#57392a';
const WOOD = '#4d3626';
const WOOD_LIGHT = '#5e4530';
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
  readonly glows: { handL?: THREE.Sprite; handR?: THREE.Sprite; crystal?: THREE.Sprite; staff?: THREE.Sprite } = {};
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
        clay(fore, one(fore), [0, 0, 0], [0, -0.06, 0], 0.05, 0.052, 0.02),
        clay(fore, one(fore), [0, -0.05, 0], [0, -0.08, 0], 0.06, 0.059, 0.006),
        clay(fore, one(fore), [0, -0.066, 0], [0, -0.084, 0], 0.062, 0.06, 0.004),
      );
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
      clay(spine, one(spine), [0, 0.42, 0.002], [0, 0.47, 0], 0.047, 0.042, 0.02),
      clay(neck, [[ix(neck), 0.5], [ix(head), 0.5]], [0, 0, 0], [0, 0.07, -0.004], 0.042, 0.04, 0.02),
    ];
    addSkin(sculpt(neckClay, 0.005), skin, LINE.brown, 0.002);
    const armClay = (s: number, fore: THREE.Bone, hand: THREE.Bone): Clay[] => [
      clay(fore, one(fore), [0, -0.05, 0], [0, -B.forearm, 0], 0.041, 0.031, 0.02, [0.94, 1, 1]),
      clay(fore, one(fore), [0, -0.075, 0.004], [0, -0.15, 0.003], 0.043, 0.038, 0.03, [0.94, 1, 1]),
      clay(hand, one(hand), [0, 0.01, 0], [0, -0.03, 0], 0.027, 0.03, 0.02, [0.86, 1, 1]),
      clay(hand, one(hand), [0, -0.035, 0], [0, -0.084, 0], 0.036, 0.041, 0.02, [0.4, 1, 1]),
      clay(hand, one(hand), [s * -0.004, -0.028, -0.02], [s * -0.006, -0.05, -0.032], 0.016, 0.014, 0.015),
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
    for (const [knee, foot] of [[kneeL, footL], [kneeR, footR]] as const) {
      const boot: Clay[] = [
        // Brettet kant øverst, leggen, ankelen og foten
        clay(knee, one(knee), [0, -0.105, 0], [0, -0.16, 0], 0.073, 0.076, 0.006),
        clay(knee, one(knee), [0, -0.13, 0.002], [0, -0.27, 0.004], 0.066, 0.058, 0.02),
        clay(knee, one(knee), [0, -0.27, 0.004], [0, -B.shin, 0], 0.058, 0.047, 0.02),
        clay(foot, one(foot), [0, 0, 0], [0, -0.034, 0.016], 0.048, 0.05, 0.025),
        clay(foot, one(foot), [0, -0.046, 0.03], [0, -0.05, -0.13], 0.045, 0.043, 0.025, [1, 0.86, 1]),
        clay(foot, one(foot), [0, -0.052, -0.12], [0, -0.055, -0.17], 0.042, 0.034, 0.02, [1, 0.8, 1]),
      ];
      addSkin(sculpt(boot, 0.005), toon(BOOT), LINE.brown);
      sc.line = LINE.dark;
      sc.add(foot, ball(0.05, 0.014, 0.125), toon('#2e2018'), 0, -0.081, -0.07, 0);
      sc.add(foot, ball(0.045, 0.02, 0.046), toon('#2e2018'), 0, -0.074, 0.034, 0);
    }
    sc.line = LINE.brown;

    // Belter: ett i livet med spenne, og ett som henger litt skjevt og holder flaskene
    sc.add(pelvis, lathe([[0.139, 0.028], [0.145, 0.036], [0.145, 0.066], [0.139, 0.074]], 1, 0.7, 28), leatherDark);
    const belt2 = lathe([[0.146, -0.012], [0.151, -0.006], [0.151, 0.012], [0.146, 0.018]], 1, 0.72, 28);
    belt2.rotateZ(-0.13);
    sc.add(pelvis, belt2, leather, 0, 0.024, 0);
    sc.add(pelvis, new THREE.BoxGeometry(0.046, 0.05, 0.01), brass, 0, 0.051, -0.103, 0.002);
    sc.add(pelvis, new THREE.BoxGeometry(0.028, 0.032, 0.012), leatherDark, 0, 0.051, -0.104, 0);
    sc.add(pelvis, new THREE.BoxGeometry(0.007, 0.03, 0.016), brass, 0.004, 0.051, -0.105, 0);
    // Belteveske på høyre hofte
    const pouch = pillow(0.07, 0.085, 0.03, 0.02, 0.012);
    pouch.rotateY(-0.9);
    sc.add(pelvis, pouch, leather, 0.153, -0.035, -0.04);
    const pouchLid = pillow(0.078, 0.04, 0.036, 0.016, 0.012);
    pouchLid.rotateY(-0.9);
    sc.add(pelvis, pouchLid, leatherDark, 0.155, -0.008, -0.042);
    sc.add(pelvis, ball(0.008), brass, 0.172, -0.03, -0.062, 0);

    // --- Skjørtet på tunikaen (formes hver bilde) ---------------------------
    this.skirt = buildSkirt(pelvis);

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
    this.crystalMaterial = new THREE.MeshToonMaterial({ color: '#9aeef5', emissive: '#2fc6e0', emissiveIntensity: 0.6 });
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
      const glow = this.sprite('#7fe9ff', 0.15);
      if (glow) {
        glow.position.set(end.x, end.y - 0.03, end.z - 0.01);
        necklace.add(glow);
        this.glows.crystal = glow;
      }
    }
    this.dangles.push({ joint: necklace, len: 0.16, gravity: 3, stiff: 200, drag: 1.2, light: 0.4 });

    // --- Sekken ------------------------------------------------------------------
    const pack = group('backpack', 0, 0.37, 0.085);
    spine.add(pack);
    this.buildPack(sc, pack);

    // --- Hodet --------------------------------------------------------------------
    const faceMap = faceTexture();
    this.buildHead(sc, head, skin, toon(faceMap ? '#ffffff' : SKIN, { map: faceMap }));

    // --- Runer og fingre -------------------------------------------------------------
    this.runeMaterial = new THREE.MeshBasicMaterial({ color: '#f1ecdf', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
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
        const y = -0.095 - (k / (rings - 1)) * 0.15;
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

      const patch = new THREE.PlaneGeometry(0.066, 0.078, 6, 4);
      {
        // Bøy lappen rundt håndbaken
        const pp = patch.getAttribute('position');
        for (let i = 0; i < pp.count; i++) pp.setZ(i, 0.0172 * Math.sqrt(Math.max(0, 1 - (pp.getX(i) / 0.042) ** 2 * 0.85)) + 0.0006);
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
      finger(p * 0.008, -0.04, -0.038, 0.07, 0.0102);
      const lens = [0.08, 0.088, 0.082, 0.066];
      for (let f = 0; f < 4; f++) finger(0, f === 0 || f === 3 ? -0.112 : -0.118, -0.03 + f * 0.02, lens[f]!, 0.0086);
      this.fingers[s === 1 ? 'R' : 'L'] = fingers;

      const glow = this.sprite('#7fe9ff', 0.3);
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

    // Flaskene på hofta: to røde og en blå, i lærreimer med metallklips
    this.flask(sc, pelvis, 'potionHP', -0.105, 0.018, -0.1, 0.07, 0.033, '#d9262a');
    this.flask(sc, pelvis, 'potionHP2', -0.156, 0.012, -0.035, 0.115, 0.039, '#d9262a');
    this.flask(sc, pelvis, 'potionMana', -0.15, 0.008, 0.045, 0.06, 0.046, '#2a6fe0');

    sc.finish();
    const skirtLine = new THREE.Mesh(this.skirt.mesh.geometry, lineMaterial(LINE.green, Sculpt.OUTLINE));
    skirtLine.frustumCulled = false;
    this.skirt.mesh.add(skirtLine);

    // Ut av grunnstillingen: animasjonen styrer leddene fra nå
    for (const b of [shoulderL, shoulderR, thighL, thighR]) b.rotation.set(0, 0, 0);
    this.joints = { pelvis, spine, neck, head, shoulderL, shoulderR, elbowL, elbowR, handL, handR, thighL, thighR, kneeL, kneeR, footL, footR, pack, staff };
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

  /** Rund glassflaske: gjennomsiktig glass utenpå, og brygg som lyser svakt inni. Henger i en lærreim. */
  private flask(sc: Sculpt, parent: THREE.Object3D, name: string, x: number, y: number, z: number, cord: number, r: number, liquid: string): void {
    const j = group(name, x, y, z);
    parent.add(j);
    const leatherDark = toon(LEATHER_DARK);
    const glass = flaskGlass();
    const cy = -cord - r * 1.5;
    sc.line = LINE.dark;
    sc.add(j, tube([v3(0, 0.01, 0), v3(0, -cord, 0)], () => 0.003, 5), leatherDark, 0, 0, 0, 0);
    sc.add(j, new THREE.TorusGeometry(0.007, 0.002, 5, 10), toon(BRASS), 0, -cord * 0.35, 0, 0);
    // Kork, hals med lærreim rundt, og kula med brygg
    sc.add(j, new THREE.CylinderGeometry(r * 0.3, r * 0.26, r * 0.32, 12), toon('#b08a58'), 0, cy + r * 1.56, 0, 0.002);
    sc.add(j, lathe([[r * 0.42, r * 0.86], [r * 0.3, r * 1.05], [r * 0.3, r * 1.42], [r * 0.36, r * 1.46]], 1, 1, 16), glass, 0, cy, 0, 0.002);
    sc.add(j, lathe([[r * 0.33, -r * 0.06], [r * 0.38, 0], [r * 0.33, r * 0.06]], 1, 1, 12), leatherDark, 0, cy + r * 1.3, 0, 0);
    sc.add(j, ball(r, r, r, 24), glass, 0, cy, 0, 0.0022);
    const liq = toon(liquid, { emissive: liquid, emissiveIntensity: 0.6 });
    const fill = new THREE.SphereGeometry(r * 0.88, 24, 14, 0, Math.PI * 2, Math.PI * 0.36, Math.PI * 0.64);
    sc.add(j, fill, liq, 0, cy, 0, 0);
    const top = new THREE.CircleGeometry(r * 0.88 * Math.sin(Math.PI * 0.36), 24);
    top.rotateX(-Math.PI / 2);
    sc.add(j, top, toon(liquid, { emissive: '#ffffff', emissiveIntensity: 0.25 }), 0, cy + r * 0.88 * Math.cos(Math.PI * 0.36), 0, 0);
    // Glimt i glasset
    const glint = ball(r * 0.16, r * 0.3, r * 0.06);
    glint.rotateZ(0.5);
    sc.add(j, glint, toon('#ffffff', { emissive: '#ffffff', emissiveIntensity: 1 }), -r * 0.45, cy + r * 0.42, -r * 0.74, 0);
    sc.line = LINE.brown;
    this.dangles.push({ joint: j, len: cord + r * 1.5, gravity: 9.8, stiff: 0, drag: 0.75, light: 0.12, radius: r * 1.05 });
  }

  /** Hodet: formet skalle med hake, kinnbein og en liten nese, tegnet ansikt, og hår i buede bånd. */
  private buildHead(sc: Sculpt, head: THREE.Object3D, skin: THREE.Material, face: THREE.Material): void {
    const cy = BODY.headC;
    const skull = new THREE.SphereGeometry(1, 96, 72);
    const p = skull.getAttribute('position');
    const uv = skull.getAttribute('uv');
    const nor = skull.getAttribute('normal');
    const n = new THREE.Vector3();
    const gauss = (v: number, c: number, w: number) => Math.exp(-(((v - c) / w) ** 2));
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      const y = p.getY(i);
      let z = p.getZ(i);
      const front = Math.max(0, -z);
      if (y < 0) {
        const t = -y;
        // Kjeven smalner mot en myk hake som trekkes litt inn, og bakhodet går inn mot nakken
        x *= 1 - 0.43 * Math.pow(t, 1.5);
        z *= z > 0 ? 1 - 0.45 * t : 1 - 0.14 * Math.pow(t, 2.2);
      } else if (z < 0) z *= 1 - 0.05 * y;
      // Myke kinnbein, og litt flatere ansikt
      x *= 1 + 0.045 * gauss(y, -0.12, 0.22) * front;
      if (z < 0) z *= 0.94;
      let X = x * 0.079;
      const Y = y * 0.113;
      let Z = z * 0.094;
      // Nesa: en lav rygg ned fra panna og en liten, myk tipp
      const ridge = gauss(X, 0, 0.0085) * (0.0065 * (Y < 0.012 && Y > -0.04 ? 1 : gauss(Y, Y > 0 ? 0.012 : -0.04, 0.012)) + 0.009 * gauss(X, 0, 0.012) * gauss(Y, -0.036, 0.011));
      // Leppene buer så vidt ut
      const lips = 0.002 * gauss(X, 0, 0.022) * gauss(Y, -0.073, 0.008);
      if (z < 0) Z -= (ridge + lips) * front;
      X *= 1;
      p.setXYZ(i, X, Y + cy, Z);
      uv.setXY(i, 0.5 + X / 0.24, 0.5 + Y / 0.24);
      // Normaler som fra en kule: jevnt lys over ansiktet, ingen stygge skygger rundt nesa
      // og foran flates de ut mot «rett fram», så kinnene aldri deles av en hard skyggekant
      n.set(X / 0.079, Y / 0.113, Z / 0.094).normalize();
      if (n.z < 0) {
        const f = Math.min(1, -n.z * 2.2);
        const e = f * f * (3 - 2 * f);
        n.set(n.x * (1 - e), n.y * (1 - e) + 0.1 * e, n.z * (1 - e) - e).normalize();
      }
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    sc.line = LINE.brown;
    sc.add(head, skull, face, 0, 0, 0, 0.0018);
    for (const s of [-1, 1]) {
      const ear = ball(0.008, 0.024, 0.015, 16);
      ear.rotateZ(s * -0.12);
      sc.add(head, ear, skin, s * 0.078, cy - 0.014, 0.01, 0);
    }

    // --- Hår: en hårbunn som følger skallen, og buede bånd over ---------------------
    const hair = toon(HAIR);
    const hairLight = toon(HAIR_LIGHT);
    const hc = v3(0, cy + 0.012, 0.012);
    const R = v3(0.089, 0.126, 0.106);
    /** Punkt på «hårkula»: θ rundt hodet (0 = foran, + = høyre), φ = høyde (π/2 = issen). */
    const P = (th: number, ph: number, scale = 1) => v3(Math.sin(th) * Math.cos(ph) * R.x, Math.sin(ph) * R.y, -Math.cos(th) * Math.cos(ph) * R.z).multiplyScalar(scale).add(hc);
    /** Hårfestet: høyt i panna, ned foran ørene, lavt i nakken. */
    const hairline = (th: number) => {
      const a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th)));
      return a < 0.75 ? 0.66 : a < 1.25 ? 0.66 - ((a - 0.75) / 0.5) * 0.85 : -0.19 - Math.min(1, (a - 1.25) / 0.6) * 0.22;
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
        const q = P(th, ph, 0.975);
        cp.setXYZ(i, q.x, q.y, q.z);
      }
      cap.computeVertexNormals();
      sc.add(head, cap, hair, 0, 0, 0, 0);
    }

    const rng = createRng(2024);
    let count = 0;
    const HAIR_LINE = 0.0026;
    /** Et hårbånd gjennom punktene: bredt ved rota, smalner mykt til en spiss. */
    const ribbon = (target: THREE.Object3D, origin: THREE.Vector3, pts: THREE.Vector3[], width: number) => {
      const hint = pts[0]!.clone().sub(hc).normalize();
      const path = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5).getPoints(16);
      for (const q of path) q.sub(origin);
      const shape = (u: number) => width * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + u * 0.84)), 0.6) * (1 - Math.pow(u, 5) * 0.4);
      sc.add(target, tube(path, shape, 10, 0.2, hint), count++ % 3 === 1 ? hairLight : hair, 0, 0, 0, HAIR_LINE);
    };
    /** Bånd som ligger over hodet fra (θ, φ) til (θ + dθ, φ-tupp), med tuppen løftet litt ut. */
    const lock = (target: THREE.Object3D, origin: THREE.Vector3, th: number, phRoot: number, phTip: number, dTh: number, out: number, width: number) => {
      ribbon(target, origin, [P(th, phRoot, 0.99), P(th + dTh * 0.25, phRoot + (phTip - phRoot) * 0.35, 1.06), P(th + dTh * 0.7, phRoot + (phTip - phRoot) * 0.75, 1.07), P(th + dTh, phTip, 1.03 + out / 0.1)], width);
    };
    /** Bånd som henger fritt ned fra hodet og svinger ut i tuppen. */
    const hang = (target: THREE.Object3D, origin: THREE.Vector3, th: number, phRoot: number, phBase: number, dTh: number, drop: number, flick: number, width: number) => {
      const base = P(th + dTh * 0.8, phBase, 1.07);
      const low = base.clone();
      low.y -= drop * 0.75;
      const rad = v3(Math.sin(th + dTh), 0, -Math.cos(th + dTh));
      const tip = low.clone().addScaledVector(rad, flick);
      tip.y -= drop * 0.25 - flick * 0.25;
      ribbon(target, origin, [P(th, phRoot, 0.99), P(th + dTh * 0.4, (phRoot + phBase) / 2, 1.1), base, low, tip], width);
    };
    const strand = (name: string, th: number, ph: number, len: number, stiff: number): { j: THREE.Group; o: THREE.Vector3 } => {
      const o = P(th, ph, 1.0);
      const j = group(name, o.x, o.y, o.z);
      head.add(j);
      this.dangles.push({ joint: j, len, gravity: 1.5, stiff, drag: 2.4, light: 1 });
      return { j, o };
    };
    const zero = v3();

    // Issen: brede bånd som stråler ut fra virvelen bak på hodet
    for (let i = 0; i < 9; i++) {
      const th = (i / 9) * Math.PI * 2 + range(rng, -0.15, 0.15);
      const a = Math.abs(Math.atan2(Math.sin(th), Math.cos(th)));
      lock(head, zero, th, range(rng, 1.2, 1.42), a < 1.0 ? range(rng, 0.7, 0.82) : range(rng, 0.2, 0.45), range(rng, -0.5, 0.5), range(rng, 0.006, 0.02), range(rng, 0.044, 0.054));
    }
    // Luggen: buede bånd ned i panna, skilt litt til venstre for midten
    const fringe = strand('hairFringe', -0.05, 0.95, 0.09, 260);
    const fr: [number, number, number, number][] = [
      [-0.9, 0.3, -0.3, 0.036], [-0.55, 0.16, -0.38, 0.04], [-0.22, 0.2, -0.42, 0.036], [-0.02, 0.1, 0.3, 0.034], [0.22, 0.04, 0.36, 0.04],
      [0.5, 0.14, 0.42, 0.042], [0.85, 0.26, 0.34, 0.038],
    ];
    for (const [th, tip, d, w] of fr) lock(fringe.j, fringe.o, th, range(rng, 1.0, 1.15), tip, d, range(rng, 0.004, 0.01), w);
    // Tinningene: dekker ørene og svinger ut ved kjeven
    for (const s of [-1, 1]) {
      const side = strand(s === 1 ? 'hairSideR' : 'hairSideL', s * 1.45, 0.6, 0.11, 220);
      hang(side.j, side.o, s * 1.0, 0.95, 0.1, s * 0.18, 0.05, 0.006, 0.036);
      hang(side.j, side.o, s * 1.3, 0.9, -0.05, s * 0.1, 0.04, 0.012, 0.044);
      hang(side.j, side.o, s * 1.7, 0.85, -0.1, s * 0.08, 0.05, 0.016, 0.046);
    }
    // Nakken: de lengste båndene, ned mot kragen, med tupper som spriker
    for (let b = 0; b < 3; b++) {
      const back = strand(`hairBack${b}`, Math.PI + (b - 1) * 0.6, 0.35, 0.13, 180);
      for (let i = 0; i < (b === 1 ? 3 : 2); i++) {
        const th = Math.PI + (b - 1) * 0.62 + (i - (b === 1 ? 1 : 0.5)) * 0.3 + range(rng, -0.05, 0.05);
        hang(back.j, back.o, th, range(rng, 0.6, 0.9), -0.2, range(rng, -0.12, 0.12), range(rng, 0.05, 0.085), range(rng, 0.01, 0.028), range(rng, 0.044, 0.054));
      }
    }
    // Et par rufsete tjafser på toppen
    const tufts = strand('hairTufts', 2.6, 1.2, 0.07, 300);
    for (let i = 0; i < 3; i++) lock(tufts.j, tufts.o, 1.2 + i * 2.1 + range(rng, -0.3, 0.3), range(rng, 1.1, 1.3), range(rng, 0.75, 0.95), range(rng, -0.6, 0.6), range(rng, 0.016, 0.028), range(rng, 0.026, 0.032));
  }

  /** Avrundet lærsekk med overhengende lokk, reimer med spenner, lomme foran og to sidelommer. */
  private buildPack(sc: Sculpt, pack: THREE.Group): void {
    const body = toon(PACK);
    const dark = toon(PACK_DARK);
    const strapMat = toon(LEATHER_DARK);
    const brass = toon(BRASS);
    sc.line = LINE.brown;
    const W = 0.34;
    const H = 0.4;
    const D = 0.12;
    const bev = 0.04;
    const c = v3(0, -0.21, D / 2 + bev + 0.012);
    // Selve sekken: litt bredere nederst
    sc.add(pack, pillow(W, H, D, 0.1, bev, 0.84), body, c.x, c.y, c.z);
    // Lokket: henger ut over kanten på alle sider
    const lid = pillow(W * 0.9, 0.15, D + 0.03, 0.06, bev, 0.94);
    lid.rotateX(-0.12);
    sc.add(pack, lid, dark, c.x, c.y + H / 2 - 0.02, c.z + 0.006);
    const out = c.z + D / 2 + bev;
    // Bærehank øverst
    const handle = new THREE.TorusGeometry(0.03, 0.007, 6, 14, Math.PI);
    handle.rotateY(Math.PI / 2);
    sc.add(pack, handle, strapMat, 0, c.y + H / 2 + 0.085, c.z - 0.03, 0.002);
    // To reimer fra lokket og ned, med spenner
    for (const s of [-1, 1]) {
      const x = s * 0.075;
      const pts = [v3(x, c.y + H / 2 + 0.06, out - 0.035), v3(x, c.y + H / 2 + 0.01, out + 0.016), v3(x, c.y + 0.1, out + 0.014), v3(x, c.y + 0.02, out + 0.003)];
      const nor = [v3(0, 0.7, 0.7).normalize(), v3(0, 0.2, 1).normalize(), v3(0, 0, 1), v3(0, 0, 1)];
      sc.add(pack, tube(pts, () => 0.014, 6, 0.25, undefined, nor), strapMat, 0, 0, 0, 0.002);
      sc.add(pack, new THREE.BoxGeometry(0.038, 0.032, 0.009), brass, x, c.y + 0.085, out + 0.019, 0.002);
      sc.add(pack, new THREE.BoxGeometry(0.022, 0.016, 0.011), strapMat, x, c.y + 0.085, out + 0.02, 0);
    }
    // Lomme foran med egen klaff
    sc.add(pack, pillow(0.19, 0.12, 0.02, 0.035, 0.018), body, 0, c.y - 0.1, out - 0.005);
    sc.add(pack, pillow(0.2, 0.05, 0.026, 0.02, 0.016), dark, 0, c.y - 0.05, out - 0.002);
    sc.add(pack, ball(0.009), brass, 0, c.y - 0.066, out + 0.024, 0);
    // To små sidelommer
    for (const s of [-1, 1]) {
      const pocket = pillow(0.085, 0.13, 0.02, 0.03, 0.016);
      pocket.rotateY(s * (Math.PI / 2 - 0.12));
      sc.add(pack, pocket, body, s * (W / 2 + 0.008), c.y - 0.085, c.z - 0.004);
      const flap = pillow(0.094, 0.05, 0.026, 0.02, 0.014);
      flap.rotateY(s * (Math.PI / 2 - 0.12));
      sc.add(pack, flap, dark, s * (W / 2 + 0.01), c.y - 0.03, c.z - 0.004);
      sc.add(pack, ball(0.008), brass, s * (W / 2 + 0.04), c.y - 0.045, c.z - 0.004, 0);
    }
    // Flaskene: rød til venstre, blå til høyre, og en liten rød under lokket
    this.flask(sc, pack, 'packPotionHP', -(W / 2 + 0.05), c.y + 0.05, c.z + 0.06, 0.06, 0.045, '#d9262a');
    this.flask(sc, pack, 'packPotionMana', W / 2 + 0.05, c.y + 0.05, c.z + 0.06, 0.07, 0.043, '#2a6fe0');
    this.flask(sc, pack, 'packPotionSmall', 0.0, c.y + 0.03, out + 0.03, 0.045, 0.026, '#d9262a');
    this.dangles.push({ joint: pack, len: 0.4, gravity: 0, stiff: 420, drag: 0.5, light: 0.05 });
  }

  /** Lang, krokete stav av mørkt tre. Ingen stein på toppen: bare tråder, reimer, amuletter og en fjær. */
  private buildStaff(sc: Sculpt, staff: THREE.Group): void {
    const L = BODY.staffLen;
    const wood = toon(WOOD);
    sc.line = LINE.dark;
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
    sc.add(staff, tube(line.getPoints(90), radius, 14), wood);
    // En avbrukket grein og et kvistfeste
    sc.add(staff, tube(bezier(at(1.62), at(1.66).add(v3(0.04, 0.03, 0.01)), at(1.7).add(v3(0.06, 0.07, 0.015)), 8), (t) => 0.012 * (1 - t * 0.5), 10), wood, 0, 0, 0);
    sc.add(staff, ball(0.012, 0.02, 0.012), toon(WOOD_LIGHT), at(0.64).x + 0.016, 0.64, at(0.64).z, 0);

    // Fargede tråder surret rundt: rød, grønn og oker
    const band = (y: number, h: number, color: string) => {
      const c = at(y);
      const r = radius(uOf(y)) + 0.0018;
      sc.add(staff, lathe([[r - 0.003, -h / 2], [r, -h / 4], [r, h / 4], [r - 0.003, h / 2]], 1, 1, 14), toon(color), c.x, y, c.z, 0);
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
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const y = y0 + (y1 - y0) * t;
        const c = at(y);
        const r = radius(uOf(y)) + 0.0025;
        const a = t * turns * Math.PI * 2;
        pts.push(v3(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r));
      }
      sc.add(staff, tube(pts, () => 0.0045, 5), toon(LEATHER), 0, 0, 0, 0);
    };
    spiral(1.33, 1.44, 3);
    spiral(1.55, 1.63, 2);
    spiral(1.04, 1.2, 3.5);

    // Det som dingler: amuletter, perler og fjær i tynne snorer
    const cordMat = toon(LEATHER_DARK);
    const hang = (y: number, ang: number, len: number, build: (j: THREE.Group, end: number) => void, light = 0.35) => {
      const c = at(y);
      const r = radius(uOf(y)) + 0.004;
      const j = group('staffAmulet', c.x + Math.cos(ang) * r, y, c.z + Math.sin(ang) * r);
      staff.add(j);
      sc.add(j, tube([v3(0, 0.004, 0), v3(0, -len, 0)], () => 0.002, 5), cordMat, 0, 0, 0, 0);
      build(j, -len);
      this.dangles.push({ joint: j, len: len + 0.04, gravity: 9.8, stiff: 0, drag: light > 0.6 ? 3.2 : 1.1, light });
    };
    const feather = (j: THREE.Group, y: number, len: number, tilt: number) => {
      const pts = bezier(v3(0, y, 0), v3(tilt * 0.4, y - len * 0.5, 0.004), v3(tilt, y - len, 0), 12);
      sc.add(j, tube(pts, (t) => 0.019 * Math.sin(Math.PI * Math.pow(t, 0.75)) + 0.002, 8, 0.1, v3(0, 0, 1)), toon('#bcb7ad'), 0, 0, 0, 0.002);
      sc.add(j, tube(pts.slice(7), (t) => 0.0185 * Math.sin(Math.PI * Math.pow(0.58 + t * 0.42, 0.75)) + 0.001, 8, 0.13, v3(0, 0, 1)), toon('#4c4640'), 0, 0, 0, 0);
      sc.add(j, tube(pts, () => 0.0016, 4), toon('#ece6d8'), 0, 0, 0.002, 0);
    };
    const bead = (j: THREE.Group, y: number, r: number, color: string) => sc.add(j, ball(r), toon(color), 0, y, 0, 0);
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
      const coin = new THREE.CylinderGeometry(0.023, 0.023, 0.006, 20);
      coin.rotateX(Math.PI / 2);
      sc.add(j, coin, toon('#a8742f'), 0, e - 0.022, 0, 0.002);
      sc.add(j, new THREE.TorusGeometry(0.011, 0.0025, 5, 14), toon('#e0b25a'), 0, e - 0.022, -0.004, 0);
    });
    hang(1.52, 5.4, 0.3, (j, e) => {
      bead(j, e + 0.06, 0.008, '#9c342c');
      bead(j, e + 0.04, 0.007, '#4f7a40');
      // Avlang treamulett
      sc.add(j, ball(0.014, 0.022, 0.007), toon('#8a5a2c'), 0, e - 0.02, 0, 0.002);
    });
    hang(1.3, 1.2, 0.08, (j, e) => {
      bead(j, e, 0.011, '#b88a34');
      bead(j, e - 0.018, 0.008, '#9c342c');
    });
    sc.line = LINE.brown;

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

let glassMat: THREE.MeshToonMaterial | undefined;
function flaskGlass(): THREE.MeshToonMaterial {
  glassMat ??= toon('#e9fbf8', { transparent: true, opacity: 0.3, emissive: '#bfeee8', emissiveIntensity: 0.25 });
  return glassMat;
}

/** Skjørtet: en klokke av ringer fra beltet og ned til midt på låret, med myke folder og bølget kant. */
function buildSkirt(pelvis: THREE.Object3D): ApprenticeModel['skirt'] {
  const rings = 12;
  const segs = 48;
  const pos = new Float32Array(rings * segs * 3);
  const uv = new Float32Array(rings * segs * 2);
  const rng = createRng(31);
  const jag = Array.from({ length: segs }, () => rng());
  for (let k = 0; k < rings; k++) {
    const t = k / (rings - 1);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const w = Math.pow(t, 0.8);
      const rx = 0.137 + (0.19 - 0.137) * w;
      const rz = 0.094 + (0.15 - 0.094) * w;
      const pleat = 1 + 0.04 * Math.sin(a * 7 + 1) * t + 0.018 * Math.sin(a * 13 + 2) * t;
      let y = 0.052 - 0.335 * t;
      // Slitt nederst: små bølger og hakk i kanten
      if (k === rings - 1) y += 0.006 * Math.sin(a * 9) + (jag[j]! - 0.6) * 0.016;
      const i = (k * segs + j) * 3;
      pos[i] = Math.sin(a) * rx * pleat;
      pos[i + 1] = y;
      pos[i + 2] = -Math.cos(a) * rz * pleat;
      uv[(k * segs + j) * 2] = 0.03 + (j / segs) * 0.1;
      uv[(k * segs + j) * 2 + 1] = 0.1 + (1 - t) * 0.4;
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
  const mesh = new THREE.Mesh(geo, toon(TUNIC, { side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.name = 'skirt';
  pelvis.add(mesh);
  return { mesh, rest: pos, rings, segs };
}
