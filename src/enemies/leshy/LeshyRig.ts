import * as THREE from 'three';

import type { LeshyBone } from './LeshyModel';
import { clamp01, type LeshyPose } from './leshyPoses';

/**
 * Gjør en positur (tallene i leshyPoses.ts) om til rotasjoner på
 * Mixamo-skjelettet. Alt regnes i modellens eget rom (føttene i origo, han
 * ser mot +z): hvert bein får en dreining fra hvilestillingen, og så settes
 * beinets egen rotasjon ut fra forelderens.
 *
 * Overkroppen er rene vinkler. Armene henger fra skuldrene som pendler: de
 * følger brystets dreining, men bare litt av helningen, så de blir hengende
 * tungt når han lener seg fram. Beina løses fra der føttene skal stå, så
 * føttene står i bakken uansett hva hofta gjør.
 */

/** Hvor mye av ryggens bøy hvert av de tre ryggbeina har fått (nederst først). */
const SPINE_SHARE = [0.3, 0.65, 1];
/** Hvor mye av brystets helning armene følger. */
const ARM_FOLLOW = 0.35;
/** Hælen ligger så langt bak ankelen (m). */
const HEEL = 0.07;

const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _h = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const IDENTITY = new THREE.Quaternion();

/** Rotasjonen til et ledd som peker langs `dir` og bøyer seg rundt `hinge`. */
function frame(dir: THREE.Vector3, hinge: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  _y.copy(dir).normalize();
  _x.copy(hinge).addScaledVector(_y, -hinge.dot(_y)).normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

const euler = (x: number, y: number, z: number, out: THREE.Quaternion) => out.setFromEuler(_e.set(x, y, z, 'YXZ'));

interface Joint {
  bone: THREE.Bone;
  parent: Joint | null;
  /** Hvilestillingen i modellens rom: rotasjon og plass (m). */
  restQ: THREE.Quaternion;
  restP: THREE.Vector3;
  /** Dreiningen fra hvilestillingen i denne posituren, og rotasjonen i modellens rom. */
  turn: THREE.Quaternion;
  world: THREE.Quaternion;
  /** Plassen i modellens rom i denne posituren. */
  spot: THREE.Vector3;
}

interface Limb {
  upper: Joint;
  lower: Joint;
  end: Joint;
  l1: number;
  l2: number;
  /** Den omvendte rotasjonen til de to leddene i hvilestillingen (se `frame`). */
  upper0: THREE.Quaternion;
  lower0: THREE.Quaternion;
}

export class LeshyRig {
  private readonly joints = {} as Record<LeshyBone, Joint>;
  private readonly order: Joint[] = [];
  /** Fra modellens rom til rommet hofta ligger i (leddet over er skalert til centimeter). */
  private readonly toHipSpace = new THREE.Matrix4();
  private readonly parentQ = new THREE.Quaternion();
  private readonly arms: Record<'L' | 'R', Limb>;
  private readonly legs: Record<'L' | 'R', Limb>;
  private readonly ankle: number;
  private readonly ball: number;

  /** `body`: modellen (se LeshyBody). Bare skjelettet brukes her. */
  constructor(body: { root: THREE.Object3D; bones: Record<LeshyBone, THREE.Bone> }) {
    const root = body.root;
    // Hvilestillingen måles med modellen i origo
    const keep = { p: root.position.clone(), q: root.quaternion.clone(), s: root.scale.clone(), parent: root.parent };
    root.removeFromParent();
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    root.scale.setScalar(1);
    root.updateMatrixWorld(true);

    const add = (name: LeshyBone, parent: LeshyBone | null): Joint => {
      const bone = body.bones[name];
      const j: Joint = {
        bone,
        parent: parent ? this.joints[parent] : null,
        restQ: bone.getWorldQuaternion(new THREE.Quaternion()),
        restP: bone.getWorldPosition(new THREE.Vector3()),
        turn: new THREE.Quaternion(),
        world: new THREE.Quaternion(),
        spot: new THREE.Vector3(),
      };
      this.joints[name] = j;
      this.order.push(j);
      return j;
    };
    add('Hips', null);
    add('Spine', 'Hips');
    add('Spine1', 'Spine');
    add('Spine2', 'Spine1');
    add('Neck', 'Spine2');
    add('Head', 'Neck');
    for (const s of ['Left', 'Right'] as const) {
      add(`${s}Shoulder`, 'Spine2');
      add(`${s}Arm`, `${s}Shoulder`);
      add(`${s}ForeArm`, `${s}Arm`);
      add(`${s}Hand`, `${s}ForeArm`);
      add(`${s}UpLeg`, 'Hips');
      add(`${s}Leg`, `${s}UpLeg`);
      add(`${s}Foot`, `${s}Leg`);
      add(`${s}ToeBase`, `${s}Foot`);
    }
    const hipParent = body.bones.Hips.parent!;
    this.toHipSpace.copy(hipParent.matrixWorld).invert();
    hipParent.getWorldQuaternion(this.parentQ);

    const J = this.joints;
    const limb = (upper: Joint, lower: Joint, end: Joint, hinge: (dir: THREE.Vector3) => THREE.Vector3): Limb => {
      const u = _a.subVectors(lower.restP, upper.restP);
      const l = _b.subVectors(end.restP, lower.restP);
      return {
        upper, lower, end,
        l1: u.length(),
        l2: l.length(),
        upper0: frame(u, hinge(u), new THREE.Quaternion()).invert(),
        lower0: frame(l, hinge(l), new THREE.Quaternion()).invert(),
      };
    };
    // Armene står litt ut fra kroppen i hvilestillingen, og albuen bøyer forover
    const elbow = (dir: THREE.Vector3) => _c.crossVectors(dir, Z);
    this.arms = {
      L: limb(J.LeftArm, J.LeftForeArm, J.LeftHand, elbow),
      R: limb(J.RightArm, J.RightForeArm, J.RightHand, elbow),
    };
    // Knærne er lett bøyd i hvilestillingen: aksen de bøyer rundt går på tvers av beinet
    const knee = (s: 'Left' | 'Right') => {
      const hip = J[`${s}UpLeg`].restP;
      const dir = _a.subVectors(J[`${s}Foot`].restP, hip).normalize();
      const out = _b.subVectors(J[`${s}Leg`].restP, hip);
      out.addScaledVector(dir, -out.dot(dir));
      const axis = new THREE.Vector3().crossVectors(out, dir).normalize();
      return () => axis;
    };
    this.legs = {
      L: limb(J.LeftUpLeg, J.LeftLeg, J.LeftFoot, knee('Left')),
      R: limb(J.RightUpLeg, J.RightLeg, J.RightFoot, knee('Right')),
    };
    this.ankle = (J.LeftFoot.restP.y + J.RightFoot.restP.y) / 2;
    this.ball = (J.LeftToeBase.restP.z - J.LeftFoot.restP.z + J.RightToeBase.restP.z - J.RightFoot.restP.z) / 2;

    keep.parent?.add(root);
    root.position.copy(keep.p);
    root.quaternion.copy(keep.q);
    root.scale.copy(keep.s);
  }

  /** Lengden på et strakt bein fra hofteleddet til ankelen (m). */
  get legLength(): number {
    return this.legs.L.l1 + this.legs.L.l2;
  }

  /** Plassen til barnet når forelderen er dreid: hvilestillingens avstand, dreid med forelderen. */
  private hang(child: Joint): void {
    const p = child.parent!;
    child.spot.subVectors(child.restP, p.restP).applyQuaternion(p.turn).add(p.spot);
  }

  apply(p: LeshyPose): void {
    const J = this.joints;

    // --- Hofte, rygg og hode --------------------------------------------------------
    const hips = J.Hips;
    euler(p.prx, p.pry, p.prz, hips.turn);
    hips.spot.copy(hips.restP);
    hips.spot.x += p.px;
    hips.spot.y += p.py;
    hips.spot.z += p.pz;
    const bend = euler(p.sx, p.sy, p.sz, _q);
    const spine = [J.Spine, J.Spine1, J.Spine2];
    spine.forEach((s, i) => {
      s.turn.copy(hips.turn).multiply(_q2.copy(IDENTITY).slerp(bend, SPINE_SHARE[i]!));
      this.hang(s);
    });
    const chest = J.Spine2;
    const nod = euler(p.hx, p.hy, p.hz, _q);
    J.Neck.turn.copy(chest.turn).multiply(_q2.copy(IDENTITY).slerp(nod, 0.4));
    this.hang(J.Neck);
    J.Head.turn.copy(chest.turn).multiply(nod);
    this.hang(J.Head);

    // --- Armene: pendler fra skuldrene ------------------------------------------------
    // Rommet armene henger i: brystets dreining, men bare litt av helningen
    const hangQ = euler((p.prx + p.sx) * ARM_FOLLOW, p.pry + p.sy, (p.prz + p.sz) * ARM_FOLLOW, _q3);
    this.arm('L', 1, p.cLy, p.cLz, p.aLx, p.aLz, p.aLy, p.eL, p.wL, hangQ);
    this.arm('R', -1, p.cRy, p.cRz, p.aRx, p.aRz, p.aRy, p.eR, p.wR, hangQ);

    // --- Beina: løses fra der føttene står ---------------------------------------------
    this.leg('L', 1, p.lx, p.ly, p.lz, p.lp, p.lw, p.pry);
    this.leg('R', -1, p.rx, p.ry, p.rz, p.rp, p.rw, p.pry);

    // --- Sett beinas egne rotasjoner ---------------------------------------------------
    for (const j of this.order) {
      j.world.copy(j.turn).multiply(j.restQ);
      const parent = j.parent ? j.parent.world : this.parentQ;
      j.bone.quaternion.copy(_q.copy(parent).invert()).multiply(j.world);
    }
    hips.bone.position.copy(hips.spot).applyMatrix4(this.toHipSpace);
  }

  /** `s` er +1 for venstre og −1 for høyre. */
  private arm(side: 'L' | 'R', s: number, fwd: number, up: number, ax: number, az: number, ay: number, e: number, w: number, hangQ: THREE.Quaternion): void {
    const J = this.joints;
    const limb = this.arms[side];
    const clav = side === 'L' ? J.LeftShoulder : J.RightShoulder;
    // Kragebeinet: skulderen fram og opp
    clav.turn.copy(J.Spine2.turn).multiply(euler(0, -s * fwd, s * up, _q));
    this.hang(clav);
    this.hang(limb.upper);

    // Overarmen: ned, svingt fram, ut fra kroppen og vridd om sin egen akse
    const armQ = _q.copy(hangQ).multiply(_q2.setFromEuler(_e.set(-ax, -s * ay, s * az, 'ZXY')));
    const dir = _a.set(0, -1, 0).applyQuaternion(armQ);
    const hinge = _h.set(-1, 0, 0).applyQuaternion(armQ);
    limb.upper.turn.copy(frame(dir, hinge, _q2)).multiply(limb.upper0);
    // Underarmen bøyer forover rundt albuen
    const fore = _b.copy(dir).applyAxisAngle(hinge, e);
    limb.lower.turn.copy(frame(fore, hinge, _q2)).multiply(limb.lower0);
    // Hånden fortsetter fra underarmen, med håndleddet bøyd samme vei
    limb.end.turn.copy(_q2.setFromAxisAngle(hinge, w)).multiply(limb.lower.turn);
  }

  private leg(side: 'L' | 'R', s: number, x: number, lift: number, z: number, pitch: number, toeOut: number, hipYaw: number): void {
    const J = this.joints;
    const limb = this.legs[side];
    const foot = limb.end;
    const toe = side === 'L' ? J.LeftToeBase : J.RightToeBase;
    this.hang(limb.upper);
    const hip = limb.upper.spot;

    // Foten: flat i hvilestillingen. Vipper den, ruller den over tåballen (hælen opp)
    // eller hælen (tærne opp), så ingenting går gjennom bakken.
    const yaw = _q3.setFromAxisAngle(_y.set(0, 1, 0), s * toeOut);
    foot.turn.copy(yaw).multiply(_q.setFromAxisAngle(X, pitch));
    const pivot = pitch >= 0 ? this.ball : -HEEL;
    const ankle = _a.set(0, this.ankle, -pivot).applyQuaternion(foot.turn);
    ankle.add(_b.set(0, 0, pivot).applyQuaternion(yaw));
    ankle.x += x;
    ankle.y += lift;
    ankle.z += z;
    // Tærne blir liggende i bakken mens hælen løftes
    const flat = pitch > 0 ? clamp01(1 - lift / 0.06) : 0;
    toe.turn.copy(foot.turn).multiply(_q.setFromAxisAngle(X, -pitch * flat));

    // Kneet peker fram og litt ut, og følger foten og hofta
    const pole = _c.set(s * 0.14, 0, 1).applyAxisAngle(_y.set(0, 1, 0), s * toeOut * 0.6 + hipYaw * 0.5);
    const dir = _d.subVectors(ankle, hip);
    const reach = (limb.l1 + limb.l2) * 0.9995;
    const d = Math.min(Math.max(dir.length(), 0.05), reach);
    dir.normalize();
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const along = (limb.l1 * limb.l1 - limb.l2 * limb.l2 + d * d) / (2 * d);
    const out = Math.sqrt(Math.max(0, limb.l1 * limb.l1 - along * along));
    const hinge = _h.crossVectors(pole, dir);
    const thigh = _b.copy(dir).multiplyScalar(along).addScaledVector(pole, out);
    const shin = _a.copy(dir).multiplyScalar(d).sub(thigh);
    limb.upper.turn.copy(frame(thigh, hinge, _q2)).multiply(limb.upper0);
    limb.lower.turn.copy(frame(shin, hinge, _q2)).multiply(limb.lower0);
  }

  /**
   * Hvor langt beinet må strekke seg for å nå foten i denne posituren, som
   * andel av beinets lengde (over 1 = foten når ikke ned). Brukes i testene.
   */
  stretch(p: LeshyPose, side: 'L' | 'R'): number {
    this.apply(p);
    const s = side === 'L' ? 1 : -1;
    const limb = this.legs[side];
    const pitch = side === 'L' ? p.lp : p.rp;
    const yaw = _q3.setFromAxisAngle(_y.set(0, 1, 0), s * (side === 'L' ? p.lw : p.rw));
    const turn = _q.copy(yaw).multiply(_q2.setFromAxisAngle(X, pitch));
    const pivot = pitch >= 0 ? this.ball : -HEEL;
    const ankle = _a.set(0, this.ankle, -pivot).applyQuaternion(turn).add(_b.set(0, 0, pivot).applyQuaternion(yaw));
    ankle.x += side === 'L' ? p.lx : p.rx;
    ankle.y += side === 'L' ? p.ly : p.ry;
    ankle.z += side === 'L' ? p.lz : p.rz;
    return ankle.distanceTo(limb.upper.spot) / (limb.l1 + limb.l2);
  }
}
