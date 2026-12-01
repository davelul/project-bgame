import * as THREE from 'three';
import { blob, joint, limb, mat, mesh, pointyHat } from './parts';

/**
 * Magikeren, bygget i kode av myke, malte former med mørk kontur: en ung
 * eventyrer i hverdagsklær, med slapp trollmannshatt, skjerf og en ryggsekk
 * der det dingler flasker med rød og blå brygg. Figuren er et hierarki av
 * ledd (hofte, overkropp, hode, armer, bein), så den kan animeres uten
 * ferdige animasjonsfiler. Fronten er -Z, føttene står på y = 0.
 */
export type Gender = 'boy' | 'girl';
export type Weapon = 'staff' | 'wand';

export interface WizardOptions {
  gender: Gender;
  weapon: Weapon;
}

interface Palette {
  tunic: string;
  tunicDark: string;
  shirt: string;
  trim: string;
  scarf: string;
  hat: string;
  hatBand: string;
  hair: string;
  legs: string;
}

const PALETTES: Record<Gender, Palette> = {
  boy: { tunic: '#4168cf', tunicDark: '#2f4ca6', shirt: '#f0e6cb', trim: '#ffd45a', scarf: '#d9523f', hat: '#3552bd', hatBand: '#ffd45a', hair: '#7a4a24', legs: '#6e5642' },
  girl: { tunic: '#9150d8', tunicDark: '#6d36b4', shirt: '#f3e9d6', trim: '#ff9fd6', scarf: '#ffc94d', hat: '#3b2b6b', hatBand: '#b06cff', hair: '#e0602c', legs: '#4a3f66' },
};

const SKIN = '#f6cfa8';
const LEATHER = '#9a6a3c';
const LEATHER_DARK = '#6b4426';

export interface WizardJoints {
  hips: THREE.Group;
  spine: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  thighL: THREE.Group;
  thighR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  skirt: THREE.Group;
  hat: THREE.Group;
  hairBack?: THREE.Group;
  weapon: THREE.Group;
}

export const DIMENSIONS = {
  hipY: 0.82,
  thigh: 0.4,
  shin: 0.38,
  spine: 0.48,
  upperArm: 0.27,
  forearm: 0.25,
  headRadius: 0.17,
};

export class WizardModel {
  readonly root = new THREE.Group();
  readonly joints: WizardJoints;
  /** Lys-kilden på toppen av staven / tuppen av tryllestaven (for effekter senere). */
  readonly weaponTip = new THREE.Object3D();
  /** Det som dingler fra sekken og skjerfet (flasker, skjerftipp): svinger med gangen. */
  readonly dangles: THREE.Group[] = [];

  constructor(readonly options: WizardOptions) {
    const p = PALETTES[options.gender];
    const D = DIMENSIONS;
    const boy = options.gender === 'boy';
    // Litt egenlys i huden så ansiktet ikke blir grått i skyggen av hatten
    const skin = mat(SKIN, { emissive: '#6a3a26', emissiveIntensity: 0.45 });
    const tunic = mat(p.tunic);
    const tunicDark = mat(p.tunicDark);
    const shirt = mat(p.shirt);
    const trim = mat(p.trim, { emissive: p.trim, emissiveIntensity: 0.15 });
    const legs = mat(p.legs);
    const boot = mat('#553422');
    const leather = mat(LEATHER);
    const leatherDark = mat(LEATHER_DARK);
    const hair = mat(p.hair);
    const scarf = mat(p.scarf);

    // --- Hofte og bein -------------------------------------------------
    const hips = joint('hips', 0, D.hipY, 0);
    this.root.add(hips);
    hips.add(mesh(blob(0.17, 1.05, 0.72, 0.85), legs, 0, -0.02, 0, true));

    const makeLeg = (side: 1 | -1) => {
      const thigh = joint(side === 1 ? 'thighR' : 'thighL', side * 0.095, 0, 0);
      thigh.add(limb(D.thigh, 0.082, 0.066, legs));
      const knee = joint(side === 1 ? 'kneeR' : 'kneeL', 0, -D.thigh, 0);
      // Buksa er stappet ned i en støvel med brettet kant
      const shinLen = D.shin * 0.45;
      knee.add(limb(shinLen, 0.066, 0.06, legs));
      const shaft = new THREE.CylinderGeometry(0.074, 0.062, D.shin - shinLen, 10, 1, true);
      shaft.translate(0, -shinLen - (D.shin - shinLen) / 2, 0);
      knee.add(mesh(shaft, boot, 0, 0, 0, true));
      knee.add(mesh(new THREE.TorusGeometry(0.074, 0.02, 6, 12).rotateX(Math.PI / 2), mat('#6e4630'), 0, -shinLen, 0));
      // Rund tå og hæl
      knee.add(mesh(blob(0.07, 0.95, 0.72, 1.75), boot, 0, -D.shin + 0.015, -0.055, true));
      knee.add(mesh(blob(0.062, 1, 0.5, 1.9), mat('#3a2317'), 0, -D.shin - 0.022, -0.05));
      thigh.add(knee);
      hips.add(thigh);
      return { thigh, knee };
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);

    // Skjørtet på tunikaen: henger fra beltet og svaier når du går
    const skirt = joint('skirt', 0, 0.09, 0);
    const skirtLen = boy ? 0.3 : 0.4;
    const skirtBottom = boy ? 0.275 : 0.36;
    const skirtGeo = new THREE.CylinderGeometry(0.2, skirtBottom, skirtLen, 16, 3, true);
    skirtGeo.translate(0, -skirtLen / 2, 0);
    const sp = skirtGeo.getAttribute('position');
    for (let i = 0; i < sp.count; i++) {
      // Myke folder nederst
      const k = Math.max(0, -sp.getY(i) / skirtLen);
      const a = Math.atan2(sp.getZ(i), sp.getX(i));
      const f = 1 + Math.sin(a * 6) * 0.05 * k;
      sp.setX(i, sp.getX(i) * f);
      sp.setZ(i, sp.getZ(i) * f);
    }
    skirtGeo.computeVertexNormals();
    skirt.add(mesh(skirtGeo, mat(p.tunic, { side: THREE.DoubleSide }), 0, 0, 0, true));
    const hem = mesh(new THREE.TorusGeometry(skirtBottom - 0.004, 0.016, 5, 20), boy ? tunicDark : trim, 0, -skirtLen, 0);
    hem.rotation.x = Math.PI / 2;
    skirt.add(hem);
    hips.add(skirt);

    // --- Overkropp ----------------------------------------------------
    const spine = joint('spine', 0, 0.06, 0);
    hips.add(spine);
    // Tunika: smal i livet, rund over brystet og skuldrene
    const profile = [
      [0.19, 0], [0.2, 0.06], [0.195, 0.16], [0.205, 0.28], [0.2, 0.36], [0.17, 0.43], [0.11, D.spine], [0.07, D.spine + 0.03],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const torso = new THREE.LatheGeometry(profile, 16);
    torso.scale(1, 1, 0.84);
    spine.add(mesh(torso, tunic, 0, 0, 0, true));
    // Skjortekrage i halsen
    spine.add(mesh(blob(0.085, 1, 0.5, 0.9), shirt, 0, D.spine - 0.035, -0.07));
    // Belte med spenne og en liten veske
    const belt = mesh(new THREE.TorusGeometry(0.198, 0.03, 6, 18).rotateX(Math.PI / 2), leatherDark, 0, 0.07, 0);
    belt.scale.z = 0.86;
    spine.add(belt);
    spine.add(mesh(new THREE.BoxGeometry(0.075, 0.075, 0.03), trim, 0, 0.07, -0.19));
    spine.add(mesh(blob(0.07, 0.8, 1, 0.6), leather, 0.17, 0.02, -0.08, true));
    spine.add(mesh(blob(0.022), trim, 0.185, 0.03, -0.12));
    if (boy) {
      // Stjerner brodert på tunikaen
      for (const [x, y] of [[0.08, 0.3], [-0.07, 0.2]] as const) spine.add(mesh(new THREE.OctahedronGeometry(0.024, 0), trim, x, y, -0.172));
    } else {
      spine.add(mesh(blob(0.03, 1, 1, 0.5), trim, 0, 0.33, -0.165));
    }

    // Skjerf rundt halsen, med en ende som flagrer bak
    const wrap = mesh(new THREE.TorusGeometry(0.105, 0.05, 8, 16).rotateX(Math.PI / 2), scarf, 0, D.spine + 0.005, 0, true);
    wrap.scale.set(1, 1, 0.95);
    spine.add(wrap);
    const tail = joint('scarfTail', -0.07, D.spine - 0.01, 0.1);
    tail.rotation.x = 0.35;
    const tailGeo = new THREE.CylinderGeometry(0.035, 0.05, 0.3, 8, 3);
    tailGeo.scale(1, 1, 0.4);
    tailGeo.translate(0, -0.15, 0);
    tail.add(mesh(tailGeo, scarf, 0, 0, 0, true));
    spine.add(tail);
    this.dangles.push(tail);

    // --- Ryggsekk -----------------------------------------------------
    const pack = joint('pack', 0, 0.24, 0.215);
    spine.add(pack);
    pack.add(mesh(blob(0.2, 0.82, 0.95, 0.56, 14), leather, 0, 0, 0, true));
    // Klaff med spenne
    pack.add(mesh(blob(0.17, 0.9, 0.55, 0.6), leatherDark, 0, 0.09, 0.02, true));
    pack.add(mesh(new THREE.BoxGeometry(0.04, 0.09, 0.02), leatherDark, 0, 0.0, 0.11));
    pack.add(mesh(new THREE.BoxGeometry(0.05, 0.035, 0.03), trim, 0, -0.03, 0.115));
    // Sidelommer
    for (const s of [-1, 1]) pack.add(mesh(blob(0.07, 0.7, 1, 0.8), leather, s * 0.16, -0.07, 0.0, true));
    // Sammenrullet teppe på toppen
    const roll = new THREE.CylinderGeometry(0.065, 0.065, 0.36, 12).rotateZ(Math.PI / 2);
    pack.add(mesh(roll, mat('#7f9a55'), 0, 0.225, 0, true));
    for (const s of [-1, 1]) {
      pack.add(mesh(blob(0.065, 0.3, 1, 1), mat('#93ae66'), s * 0.18, 0.225, 0));
      pack.add(mesh(new THREE.TorusGeometry(0.067, 0.012, 5, 12).rotateY(Math.PI / 2), leatherDark, s * 0.1, 0.225, 0));
    }
    // Stropper over skuldrene
    for (const s of [-1, 1]) {
      const strap = mesh(new THREE.TorusGeometry(0.155, 0.02, 5, 14, Math.PI * 1.15), leatherDark, s * 0.13, 0.075, -0.2);
      strap.rotation.set(0, Math.PI / 2, -0.1);
      strap.scale.set(1.15, 1.05, 1);
      pack.add(strap);
    }
    // Flasker med brygg som dingler i snorer: rød, blå og en liten grønn
    const flask = (x: number, y: number, z: number, liquid: string, size: number) => {
      const j = joint('flask', x, y, z);
      const string = new THREE.CylinderGeometry(0.005, 0.005, 0.1, 4);
      string.translate(0, -0.05, 0);
      j.add(mesh(string, leatherDark));
      const body = mesh(blob(0.05 * size, 1, 0.95, 1, 12), mat(liquid, { emissive: liquid, emissiveIntensity: 0.55 }), 0, -0.16 * size - 0.02, 0, true);
      j.add(body);
      // Glasshals, kork og et lite glimt i glasset
      j.add(mesh(new THREE.CylinderGeometry(0.018 * size, 0.024 * size, 0.05 * size, 8), mat('#dff3f5'), 0, -0.105 * size - 0.02, 0));
      j.add(mesh(new THREE.CylinderGeometry(0.02 * size, 0.017 * size, 0.025 * size, 8), mat('#b98a55'), 0, -0.075 * size - 0.02, 0));
      j.add(mesh(blob(0.012 * size), mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.6 }), -0.022 * size, -0.145 * size - 0.02, 0.036 * size));
      pack.add(j);
      this.dangles.push(j);
    };
    flask(-0.19, -0.1, 0.05, '#e8413c', 1);
    flask(0.19, -0.1, 0.05, '#3f8cff', 1);
    flask(0.06, -0.16, 0.1, '#58d06a', 0.72);

    // --- Hode ---------------------------------------------------------
    const neck = joint('neck', 0, D.spine, 0);
    spine.add(neck);
    const head = joint('head', 0, 0.05, 0);
    // Litt stort hode gir et vennlig, tegnet uttrykk
    head.scale.setScalar(1.14);
    neck.add(head);
    const hr = D.headRadius;
    head.add(mesh(blob(hr, 1, 0.96, 0.97, 18), skin, 0, hr, 0, true));
    for (const s of [-1, 1]) head.add(mesh(blob(0.035, 0.5, 1, 0.8), skin, s * (hr - 0.005), hr - 0.01, 0.01));
    // Ansikt: store, mørke øyne med glimt, bryn, kinn, nese og et lite smil
    const eye = mat('#2a1d3a');
    const glint = mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.8 });
    const brow = mat(p.hair);
    for (const s of [-1, 1]) {
      head.add(mesh(blob(0.026, 0.9, 1.25, 0.5), eye, s * 0.062, hr + 0.012, -hr + 0.018));
      head.add(mesh(blob(0.008), glint, s * 0.062 - 0.008, hr + 0.026, -hr + 0.006));
      const b = mesh(new THREE.BoxGeometry(0.05, 0.012, 0.012), brow, s * 0.064, hr + 0.062, -hr + 0.02);
      b.rotation.z = s * -0.18;
      head.add(b);
      head.add(mesh(blob(0.03, 1, 0.7, 0.4), mat('#ff9a9a'), s * 0.1, hr - 0.04, -hr + 0.045));
    }
    head.add(mesh(blob(0.02, 1, 0.9, 1), skin, 0, hr - 0.015, -hr - 0.004));
    const smile = mesh(new THREE.TorusGeometry(0.03, 0.006, 4, 8, Math.PI), mat('#8a3b34'), 0, hr - 0.05, -hr + 0.012);
    smile.rotation.set(0.25, 0, Math.PI);
    head.add(smile);

    // Hår: en lue av hår under hatten, og lugger som stikker frem
    let hairBack: THREE.Group | undefined;
    const cap = new THREE.SphereGeometry(hr * 1.07, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const capMesh = mesh(cap, hair, 0, hr + 0.005, 0.012, true);
    capMesh.rotation.x = 0.42;
    head.add(capMesh);
    // Sideskilt lugg under hattebremmen
    const fringe = mesh(blob(0.1, 1.25, 0.34, 0.5), hair, 0.025, hr + 0.082, -hr + 0.045);
    fringe.rotation.z = 0.22;
    head.add(fringe);
    if (!boy) {
      hairBack = joint('hairBack', 0, hr + 0.06, 0.1);
      // To lange fletter med perler i endene
      for (const s of [-1, 1]) {
        for (let k = 0; k < 4; k++) hairBack.add(mesh(blob(0.045 - k * 0.004, 1, 1.25, 1), hair, s * 0.15, -0.06 - k * 0.085, -0.07, k % 2 === 0));
        hairBack.add(mesh(blob(0.03), mat(p.trim), s * 0.15, -0.39, -0.07));
      }
      head.add(hairBack);
    } else {
      // Litt bustete hår i nakken
      for (const x of [-0.07, 0, 0.07]) {
        const tuft = mesh(new THREE.ConeGeometry(0.04, 0.09, 6).rotateX(Math.PI), hair, x, hr - 0.07, hr - 0.02);
        tuft.rotation.x = 0.5;
        head.add(tuft);
      }
    }

    // Hatt
    const hat = boy ? pointyHat(0.6, 0.19, 0.33, p.hat, 0.9) : pointyHat(0.55, 0.18, 0.4, p.hat, 1.2);
    hat.position.set(0, hr * 1.55, 0.01);
    hat.rotation.x = 0.08;
    const bandR = boy ? 0.19 : 0.18;
    hat.add(mesh(new THREE.CylinderGeometry(bandR - 0.012, bandR + 0.002, 0.055, 14, 1, true), mat(p.hatBand), 0, 0.04, 0));
    hat.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.02), mat('#ffe27a', { emissive: '#ffb000', emissiveIntensity: 0.35 }), 0, 0.04, -bandR + 0.005));
    // En lapp på hatten: den har vært med på en del
    const patch = mesh(new THREE.BoxGeometry(0.07, 0.06, 0.012), mat(boy ? '#7fa0e8' : '#8a6fd0'), 0.1, 0.2, -0.085);
    patch.rotation.set(-0.25, -0.75, 0.2);
    hat.add(patch);
    head.add(hat);

    // --- Armer --------------------------------------------------------
    const makeArm = (side: 1 | -1) => {
      const shoulder = joint(side === 1 ? 'shoulderR' : 'shoulderL', side * 0.225, D.spine - 0.075, 0);
      // Kort tunikaerme over en lys skjorte
      shoulder.add(mesh(blob(0.085, 1, 0.95, 1), tunic, 0, -0.01, 0, true));
      const cap2 = new THREE.CylinderGeometry(0.078, 0.092, 0.13, 10, 1, true);
      cap2.translate(0, -0.075, 0);
      shoulder.add(mesh(cap2, tunic, 0, 0, 0, true));
      shoulder.add(limb(D.upperArm, 0.066, 0.058, shirt));
      const elbow = joint(side === 1 ? 'elbowR' : 'elbowL', 0, -D.upperArm, 0);
      elbow.add(limb(D.forearm * 0.55, 0.058, 0.06, shirt));
      // Lærmansjett og hånd
      const cuff = new THREE.CylinderGeometry(0.064, 0.056, D.forearm * 0.42, 10, 1, true);
      cuff.translate(0, -D.forearm * 0.76, 0);
      elbow.add(mesh(cuff, leather, 0, 0, 0, true));
      elbow.add(mesh(blob(0.056, 1, 1.1, 1), skin, 0, -D.forearm - 0.025, 0, true));
      elbow.add(mesh(blob(0.022, 1, 1.4, 1), skin, side * -0.04, -D.forearm - 0.03, -0.03));
      shoulder.add(elbow);
      spine.add(shoulder);
      return { shoulder, elbow };
    };
    const armL = makeArm(-1);
    const armR = makeArm(1);

    // Stav eller tryllestav i høyre hånd
    const weapon = joint('weapon', 0, -D.forearm - 0.02, 0);
    armR.elbow.add(weapon);
    buildWeapon(options.weapon, weapon, this.weaponTip);

    this.joints = {
      hips,
      spine,
      neck,
      head,
      shoulderL: armL.shoulder,
      shoulderR: armR.shoulder,
      elbowL: armL.elbow,
      elbowR: armR.elbow,
      thighL: legL.thigh,
      thighR: legR.thigh,
      kneeL: legL.knee,
      kneeR: legR.knee,
      skirt,
      hat,
      hairBack,
      weapon,
    };
    this.root.name = `wizard-${options.gender}-${options.weapon}`;
  }

  dispose(): void {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}

/** Lager staven eller tryllestaven. `tip` plasseres der magien skal komme ut. */
export function buildWeapon(kind: Weapon, parent: THREE.Object3D, tip: THREE.Object3D): void {
  const wood = mat('#8a5e3c');
  if (kind === 'staff') {
    // Holdes rundt midten, står loddrett
    const len = 1.55;
    const shaft = new THREE.CylinderGeometry(0.024, 0.034, len, 8, 8);
    const pos = shaft.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      pos.setX(i, pos.getX(i) + Math.sin(y * 7) * 0.012);
      pos.setZ(i, pos.getZ(i) + Math.cos(y * 5) * 0.01);
    }
    shaft.computeVertexNormals();
    shaft.translate(0, 0.35, 0);
    parent.add(mesh(shaft, wood, 0, 0, 0, true));
    // En knute øverst og en beslått ende nederst
    parent.add(mesh(blob(0.045, 1, 1.2, 1), wood, 0, 0.35 + len / 2 - 0.02, 0, true));
    parent.add(mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.07, 8), mat('#d9b25a'), 0, 0.35 - len / 2 + 0.03, 0));
    // Klo som holder krystallen
    const topY = 0.35 + len / 2;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const claw = new THREE.ConeGeometry(0.02, 0.17, 6);
      claw.rotateZ(0.5);
      claw.rotateY(a);
      claw.translate(Math.cos(a) * 0.04, topY + 0.04, -Math.sin(a) * 0.04);
      parent.add(mesh(claw, wood));
    }
    const crystal = mesh(new THREE.OctahedronGeometry(0.075, 0), mat('#7ff3ff', { emissive: '#35d4ff', emissiveIntensity: 1.4, flat: true }), 0, topY + 0.1, 0);
    crystal.scale.set(0.8, 1.3, 0.8);
    crystal.castShadow = false;
    crystal.name = 'crystal';
    parent.add(crystal);
    tip.position.set(0, topY + 0.1, 0);
  } else {
    // Tryllestav: kort, peker fremover fra hånden
    const len = 0.36;
    const wand = new THREE.CylinderGeometry(0.008, 0.016, len, 6);
    wand.rotateX(-Math.PI / 2);
    wand.translate(0, 0, -len / 2 + 0.03);
    parent.add(mesh(wand, mat('#3b2418', { roughness: 0.6 })));
    parent.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 6).rotateX(Math.PI / 2), mat('#d9b25a', { roughness: 0.4 }), 0, 0, 0.02));
    const spark = mesh(new THREE.OctahedronGeometry(0.02, 0), mat('#fff6b0', { emissive: '#ffe066', emissiveIntensity: 2 }), 0, 0, -len + 0.03);
    spark.castShadow = false;
    spark.name = 'crystal';
    parent.add(spark);
    tip.position.set(0, 0, -len + 0.03);
  }
  parent.add(tip);
}
