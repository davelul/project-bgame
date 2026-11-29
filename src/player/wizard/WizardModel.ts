import * as THREE from 'three';
import { joint, limb, mat, mesh, pointyHat } from './parts';

/**
 * Magikeren, bygget i kode av lavpoly-former. Figuren er et hierarki av ledd
 * (hofte, overkropp, hode, armer, bein), så den kan animeres uten ferdige
 * animasjonsfiler. Fronten er -Z, føttene står på y = 0.
 */
export type Gender = 'boy' | 'girl';
export type Weapon = 'staff' | 'wand';

export interface WizardOptions {
  gender: Gender;
  weapon: Weapon;
}

interface Palette {
  robe: string;
  robeDark: string;
  trim: string;
  hat: string;
  hatBand: string;
  hair: string;
  legs: string;
}

const PALETTES: Record<Gender, Palette> = {
  boy: { robe: '#3d5fd9', robeDark: '#2c46a8', trim: '#ffd45a', hat: '#3653c9', hatBand: '#ffd45a', hair: '#7a4a24', legs: '#3a3348' },
  girl: { robe: '#8b45d6', robeDark: '#6a2fb0', trim: '#ff9fd6', hat: '#2e2552', hatBand: '#a35cff', hair: '#e0602c', legs: '#2b2238' },
};

const SKIN = '#f3c9a2';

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

  constructor(readonly options: WizardOptions) {
    const p = PALETTES[options.gender];
    const D = DIMENSIONS;
    // Litt egenlys i huden så ansiktet ikke blir grått i skyggen av hatten
    const skin = mat(SKIN, { roughness: 0.7, emissive: '#6a3a26', emissiveIntensity: 0.55 });
    const robe = mat(p.robe);
    const robeDark = mat(p.robeDark);
    const trim = mat(p.trim, { emissive: p.trim, emissiveIntensity: 0.15 });
    const legs = mat(p.legs);
    const shoe = mat('#4a2e1f');
    const hair = mat(p.hair, { roughness: 0.9 });

    // --- Hofte og bein -------------------------------------------------
    const hips = joint('hips', 0, D.hipY, 0);
    this.root.add(hips);

    const makeLeg = (side: 1 | -1) => {
      const thigh = joint(side === 1 ? 'thighR' : 'thighL', side * 0.1, 0, 0);
      thigh.add(limb(D.thigh, 0.075, 0.06, legs));
      const knee = joint(side === 1 ? 'kneeR' : 'kneeL', 0, -D.thigh, 0);
      knee.add(limb(D.shin, 0.06, 0.05, legs));
      const foot = mesh(new THREE.BoxGeometry(0.11, 0.07, 0.2), shoe, 0, -D.shin - 0.01, -0.04);
      knee.add(foot);
      thigh.add(knee);
      hips.add(thigh);
      return { thigh, knee };
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);

    // Kappe/kjole som henger fra livet og svaier
    const skirt = joint('skirt', 0, 0.08, 0);
    const skirtLen = options.gender === 'boy' ? 0.78 : 0.56;
    const skirtGeo = new THREE.CylinderGeometry(0.2, options.gender === 'boy' ? 0.36 : 0.4, skirtLen, 10, 1, true);
    skirtGeo.translate(0, -skirtLen / 2, 0);
    const skirtMesh = mesh(skirtGeo, mat(p.robe));
    (skirtMesh.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    skirt.add(skirtMesh);
    const hem = mesh(new THREE.TorusGeometry(options.gender === 'boy' ? 0.355 : 0.395, 0.022, 4, 12), trim, 0, -skirtLen, 0);
    hem.rotation.x = Math.PI / 2;
    skirt.add(hem);
    hips.add(skirt);

    // --- Overkropp ----------------------------------------------------
    const spine = joint('spine', 0, 0.06, 0);
    hips.add(spine);
    const torsoGeo = new THREE.CylinderGeometry(0.19, 0.2, D.spine, 8);
    torsoGeo.translate(0, D.spine / 2, 0);
    spine.add(mesh(torsoGeo, robe));
    // Belte
    spine.add(mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.06, 8), options.gender === 'boy' ? mat('#6b4426') : robeDark, 0, 0.05, 0));
    spine.add(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.03), trim, 0, 0.05, -0.2));
    // Krage
    const collar = mesh(new THREE.TorusGeometry(0.15, 0.035, 4, 10), trim, 0, D.spine - 0.01, 0);
    collar.rotation.x = Math.PI / 2;
    spine.add(collar);
    if (options.gender === 'boy') {
      // Stjerner på kappen
      for (const [x, y] of [[0.08, 0.3], [-0.06, 0.18], [0.02, 0.4]] as const) {
        spine.add(mesh(new THREE.OctahedronGeometry(0.025, 0), trim, x, y, -0.2));
      }
    }

    // --- Hode ---------------------------------------------------------
    const neck = joint('neck', 0, D.spine, 0);
    spine.add(neck);
    const head = joint('head', 0, 0.05, 0);
    neck.add(head);
    const hr = D.headRadius;
    head.add(mesh(new THREE.IcosahedronGeometry(hr, 1), skin, 0, hr, 0));
    // Ansikt: øyne, kinn og nese
    const eye = mat('#2a1d3a', { roughness: 0.3 });
    head.add(mesh(new THREE.SphereGeometry(0.022, 6, 4), eye, -0.06, hr + 0.02, -hr + 0.015));
    head.add(mesh(new THREE.SphereGeometry(0.022, 6, 4), eye, 0.06, hr + 0.02, -hr + 0.015));
    const cheek = mat('#ff9a9a', { roughness: 0.9 });
    head.add(mesh(new THREE.SphereGeometry(0.025, 5, 3), cheek, -0.095, hr - 0.035, -hr + 0.04));
    head.add(mesh(new THREE.SphereGeometry(0.025, 5, 3), cheek, 0.095, hr - 0.035, -hr + 0.04));
    head.add(mesh(new THREE.ConeGeometry(0.022, 0.05, 4), skin, 0, hr - 0.01, -hr - 0.01).rotateX(-Math.PI / 2));

    // Hår
    let hairBack: THREE.Group | undefined;
    const fringe = mesh(new THREE.IcosahedronGeometry(hr * 1.04, 0), hair, 0, hr + 0.04, 0.02);
    fringe.scale.set(1, 0.7, 1);
    head.add(fringe);
    if (options.gender === 'girl') {
      hairBack = joint('hairBack', 0, hr + 0.06, 0.1);
      const long = new THREE.CylinderGeometry(0.15, 0.2, 0.42, 7);
      long.translate(0, -0.21, 0);
      hairBack.add(mesh(long, hair));
      // Fletter på sidene
      for (const s of [-1, 1]) {
        const braid = new THREE.CylinderGeometry(0.035, 0.025, 0.3, 5);
        braid.translate(0, -0.15, 0);
        hairBack.add(mesh(braid, hair, s * 0.15, -0.02, -0.08));
        hairBack.add(mesh(new THREE.OctahedronGeometry(0.03, 0), mat(p.trim), s * 0.15, -0.31, -0.08));
      }
      head.add(hairBack);
    }

    // Hatt
    const hat = options.gender === 'boy'
      ? pointyHat(0.6, 0.19, 0.3, p.hat, 0.9)
      : pointyHat(0.55, 0.17, 0.4, p.hat, 1.2);
    hat.position.set(0, hr * 1.55, 0.01);
    hat.rotation.x = 0.08;
    const band = mesh(new THREE.CylinderGeometry(options.gender === 'boy' ? 0.185 : 0.165, options.gender === 'boy' ? 0.19 : 0.17, 0.05, 9), mat(p.hatBand), 0, 0.045, 0);
    hat.add(band);
    if (options.gender === 'girl') {
      hat.add(mesh(new THREE.BoxGeometry(0.06, 0.05, 0.02), mat('#ffd45a', { emissive: '#7a5a00', emissiveIntensity: 0.3 }), 0, 0.045, -0.17));
    } else {
      const star = mesh(new THREE.OctahedronGeometry(0.05, 0), mat('#ffe27a', { emissive: '#ffb000', emissiveIntensity: 0.5 }), 0, 0.22, -0.15);
      star.scale.set(1, 1, 0.4);
      hat.add(star);
    }
    head.add(hat);

    // --- Armer --------------------------------------------------------
    const makeArm = (side: 1 | -1) => {
      const shoulder = joint(side === 1 ? 'shoulderR' : 'shoulderL', side * 0.23, D.spine - 0.07, 0);
      const sleeve = new THREE.CylinderGeometry(0.065, 0.095, D.upperArm, 6);
      sleeve.translate(0, -D.upperArm / 2, 0);
      shoulder.add(mesh(sleeve, robe));
      const elbow = joint(side === 1 ? 'elbowR' : 'elbowL', 0, -D.upperArm, 0);
      const cuff = new THREE.CylinderGeometry(0.09, 0.11, D.forearm * 0.75, 6);
      cuff.translate(0, -D.forearm * 0.375, 0);
      elbow.add(mesh(cuff, robe));
      elbow.add(mesh(new THREE.TorusGeometry(0.1, 0.018, 4, 8), trim, 0, -D.forearm * 0.75, 0).rotateX(Math.PI / 2));
      elbow.add(mesh(new THREE.IcosahedronGeometry(0.055, 0), skin, 0, -D.forearm - 0.02, 0));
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
  const wood = mat('#7a5236', { roughness: 0.9 });
  if (kind === 'staff') {
    // Holdes rundt midten, står loddrett
    const len = 1.55;
    const shaft = new THREE.CylinderGeometry(0.025, 0.032, len, 6, 4);
    const pos = shaft.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      pos.setX(i, pos.getX(i) + Math.sin(y * 7) * 0.012);
      pos.setZ(i, pos.getZ(i) + Math.cos(y * 5) * 0.01);
    }
    shaft.computeVertexNormals();
    shaft.translate(0, 0.35, 0);
    parent.add(mesh(shaft, wood));
    // Klo som holder krystallen
    const topY = 0.35 + len / 2;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const claw = new THREE.ConeGeometry(0.018, 0.16, 4);
      claw.rotateZ(0.5);
      claw.rotateY(a);
      claw.translate(Math.cos(a) * 0.04, topY + 0.04, -Math.sin(a) * 0.04);
      parent.add(mesh(claw, wood));
    }
    const crystal = mesh(new THREE.OctahedronGeometry(0.075, 0), mat('#7ff3ff', { emissive: '#35d4ff', emissiveIntensity: 1.4, roughness: 0.2 }), 0, topY + 0.1, 0);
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
