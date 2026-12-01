/**
 * Ragdoll: når magikeren besvimer blir kroppen slapp og styres av fysikken.
 * Hver kroppsdel (hofte, overkropp, hode, armer, bein) blir et eget
 * fysikklegeme koblet sammen med ledd. Leddene i modellen følger legemene,
 * så det er den samme figuren som flyr av gårde.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { blastImpulse, FORCE_EXPLOSION, type Explosion } from '../magic/blast';
import { RAGDOLL_GROUPS } from '../physics/groups';

/** Leddene i figuren som fysikken tar over. Hvert ledd har −y langs lemmet og x som bøyeakse. */
export interface RagdollBones {
  hips: THREE.Object3D;
  spine: THREE.Object3D;
  head: THREE.Object3D;
  shoulderL: THREE.Object3D;
  shoulderR: THREE.Object3D;
  elbowL: THREE.Object3D;
  elbowR: THREE.Object3D;
  thighL: THREE.Object3D;
  thighR: THREE.Object3D;
  kneeL: THREE.Object3D;
  kneeR: THREE.Object3D;
}

type Bone = keyof RagdollBones;

interface PartSpec {
  name: string;
  bone: Bone;
  parent: string | null;
  /** Kapsel (halv lengde, radius) eller kule (radius), sentrert i `at`. */
  shape: { capsule: [number, number] } | { ball: number };
  at: [number, number, number];
  mass: number;
  /** Kne og albue bøyer seg bare én vei. */
  hinge?: [number, number];
}

// Målene følger lærlingen (se BODY i ApprenticeModel): lår 0,44, legg 0,40, overarm 0,29, underarm 0,255
const PARTS: PartSpec[] = [
  { name: 'pelvis', bone: 'hips', parent: null, shape: { capsule: [0.05, 0.14] }, at: [0, 0, 0], mass: 14 },
  { name: 'torso', bone: 'spine', parent: 'pelvis', shape: { capsule: [0.11, 0.145] }, at: [0, 0.25, 0], mass: 18 },
  { name: 'head', bone: 'head', parent: 'torso', shape: { ball: 0.125 }, at: [0, 0.105, 0], mass: 5 },
  { name: 'upperArmL', bone: 'shoulderL', parent: 'torso', shape: { capsule: [0.095, 0.05] }, at: [0, -0.145, 0], mass: 2.5 },
  { name: 'upperArmR', bone: 'shoulderR', parent: 'torso', shape: { capsule: [0.095, 0.05] }, at: [0, -0.145, 0], mass: 2.5 },
  { name: 'forearmL', bone: 'elbowL', parent: 'upperArmL', shape: { capsule: [0.12, 0.045] }, at: [0, -0.16, 0], mass: 2, hinge: [-0.1, 2.4] },
  { name: 'forearmR', bone: 'elbowR', parent: 'upperArmR', shape: { capsule: [0.12, 0.045] }, at: [0, -0.16, 0], mass: 2.5, hinge: [-0.1, 2.4] },
  { name: 'thighL', bone: 'thighL', parent: 'pelvis', shape: { capsule: [0.15, 0.07] }, at: [0, -0.22, 0], mass: 6 },
  { name: 'thighR', bone: 'thighR', parent: 'pelvis', shape: { capsule: [0.15, 0.07] }, at: [0, -0.22, 0], mass: 6 },
  { name: 'shinL', bone: 'kneeL', parent: 'thighL', shape: { capsule: [0.18, 0.055] }, at: [0, -0.23, 0], mass: 4, hinge: [-2.4, 0.1] },
  { name: 'shinR', bone: 'kneeR', parent: 'thighR', shape: { capsule: [0.18, 0.055] }, at: [0, -0.23, 0], mass: 4, hinge: [-2.4, 0.1] },
];

interface Part {
  spec: PartSpec;
  bone: THREE.Object3D;
  body: RAPIER.RigidBody;
  prevPos: THREE.Vector3;
  prevRot: THREE.Quaternion;
  currPos: THREE.Vector3;
  currRot: THREE.Quaternion;
  restPos: THREE.Vector3;
  restRot: THREE.Quaternion;
}

const tmpM = new THREE.Matrix4();
const tmpInv = new THREE.Matrix4();
const tmpP = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);

export class Ragdoll {
  private readonly parts: Part[] = [];

  /** Lager ragdollen der modellen står nå, med samme positur. */
  constructor(
    private readonly world: RAPIER.World,
    R: typeof RAPIER,
    root: THREE.Object3D,
    joints: RagdollBones,
    velocity: THREE.Vector3,
  ) {
    root.updateMatrixWorld(true);
    const byName = new Map<string, Part>();
    for (const spec of PARTS) {
      const bone = joints[spec.bone];
      bone.matrixWorld.decompose(tmpP, tmpQ, tmpS);
      const body = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(tmpP.x, tmpP.y, tmpP.z)
          .setRotation({ x: tmpQ.x, y: tmpQ.y, z: tmpQ.z, w: tmpQ.w })
          .setLinvel(velocity.x, velocity.y, velocity.z)
          .setLinearDamping(0.05)
          .setAngularDamping(1.5)
          .setGravityScale(1.6)
          .setCcdEnabled(true),
      );
      const desc = 'ball' in spec.shape ? R.ColliderDesc.ball(spec.shape.ball) : R.ColliderDesc.capsule(...spec.shape.capsule);
      desc
        .setTranslation(...spec.at)
        .setMass(spec.mass)
        .setFriction(0.9)
        .setRestitution(0.1)
        .setCollisionGroups(RAGDOLL_GROUPS);
      world.createCollider(desc, body);

      const part: Part = {
        spec,
        bone,
        body,
        prevPos: tmpP.clone(),
        prevRot: tmpQ.clone(),
        currPos: tmpP.clone(),
        currRot: tmpQ.clone(),
        restPos: bone.position.clone(),
        restRot: bone.quaternion.clone(),
      };
      this.parts.push(part);
      byName.set(spec.name, part);

      // Ledd mot forelderen, der dette beinet/armen/hodet sitter fast
      if (spec.parent) {
        const parent = byName.get(spec.parent)!;
        // Hvor leddet er i forelderens eget koordinatsystem
        tmpInv.copy(parent.bone.matrixWorld).invert();
        const anchor = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld).applyMatrix4(tmpInv);
        const a1 = { x: anchor.x, y: anchor.y, z: anchor.z };
        const a2 = { x: 0, y: 0, z: 0 };
        let data: RAPIER.JointData;
        if (spec.hinge) {
          data = R.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 });
          data.limitsEnabled = true;
          data.limits = spec.hinge;
        } else {
          data = R.JointData.spherical(a1, a2);
        }
        const j = world.createImpulseJoint(data, parent.body, body, true);
        j.setContactsEnabled(false);
      }
    }
  }

  /** Midten av kroppen (hoften). */
  centre(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.parts[0].currPos);
  }

  /** Dytter kroppen bort fra et smell (som kraftstøtet). `scale` > 1 gir lengre flytur. */
  knock(point: THREE.Vector3, scale = 1, e: Explosion = FORCE_EXPLOSION): void {
    for (const p of this.parts) {
      const t = p.body.translation();
      const imp = blastImpulse(point, t, p.body.mass(), e);
      if (!imp) continue;
      // Ekstra løft, så du faktisk flyr av gårde og ikke bare sklir bortover
      const m = p.body.mass();
      p.body.applyImpulse({ x: imp.x * scale, y: imp.y * scale + m * 4.5, z: imp.z * scale }, true);
    }
    // Litt spinn så det ser ut som han blir slengt
    const torso = this.parts[1].body;
    torso.applyTorqueImpulse({ x: (Math.random() - 0.5) * 8, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 8 }, true);
  }

  /** Etter hvert fysikk-steg: husk hvor delene er, for glatt tegning. */
  capture(): void {
    for (const p of this.parts) {
      p.prevPos.copy(p.currPos);
      p.prevRot.copy(p.currRot);
      const t = p.body.translation();
      const r = p.body.rotation();
      p.currPos.set(t.x, t.y, t.z);
      p.currRot.set(r.x, r.y, r.z, r.w);
    }
  }

  /** Flytter leddene i modellen dit legemene er. */
  sync(alpha: number): void {
    for (const p of this.parts) {
      tmpP.lerpVectors(p.prevPos, p.currPos, alpha);
      tmpQ.slerpQuaternions(p.prevRot, p.currRot, alpha);
      tmpM.compose(tmpP, tmpQ, ONE);
      const parent = p.bone.parent!;
      parent.updateWorldMatrix(true, false);
      tmpInv.copy(parent.matrixWorld).invert();
      tmpM.premultiply(tmpInv);
      tmpM.decompose(p.bone.position, p.bone.quaternion, tmpS);
      p.bone.updateMatrixWorld(true);
    }
  }

  /** Fjerner fysikken og setter modellen tilbake i vanlig positur. */
  dispose(): void {
    for (const p of this.parts) {
      this.world.removeRigidBody(p.body);
      p.bone.position.copy(p.restPos);
      p.bone.quaternion.copy(p.restRot);
    }
    this.parts.length = 0;
  }
}
