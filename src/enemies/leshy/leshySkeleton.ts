import * as THREE from 'three';

import type { LeshyAsset, LeshyBone } from './LeshyModel';

/**
 * Skjelettet til Leshy uten modellen: beina står der de står i fila
 * (målt i hvilestillingen, meter). Brukes i testene, som kjører uten å kunne
 * hente .glb-fila.
 */
const REST: Record<LeshyBone, [parent: LeshyBone | null, x: number, y: number, z: number]> = {
  Hips: [null, 0, 1.517, -0.038],
  Spine: ['Hips', 0.001, 1.666, -0.046],
  Spine1: ['Spine', 0.002, 1.816, -0.053],
  Spine2: ['Spine1', 0.003, 1.97, -0.061],
  Neck: ['Spine2', 0.004, 2.044, -0.065],
  Head: ['Neck', 0.006, 2.164, -0.072],
  LeftShoulder: ['Spine2', 0.08, 2.083, -0.067],
  LeftArm: ['LeftShoulder', 0.382, 2.083, -0.07],
  LeftForeArm: ['LeftArm', 0.537, 1.688, -0.075],
  LeftHand: ['LeftForeArm', 0.815, 1.364, -0.02],
  RightShoulder: ['Spine2', -0.072, 2.089, -0.068],
  RightArm: ['RightShoulder', -0.375, 2.089, -0.072],
  RightForeArm: ['RightArm', -0.537, 1.694, -0.07],
  RightHand: ['RightForeArm', -0.796, 1.364, -0.026],
  LeftUpLeg: ['Hips', 0.176, 1.368, -0.038],
  LeftLeg: ['LeftUpLeg', 0.259, 0.775, 0.058],
  LeftFoot: ['LeftLeg', 0.298, 0.244, -0.077],
  LeftToeBase: ['LeftFoot', 0.304, 0.054, 0.07],
  RightUpLeg: ['Hips', -0.168, 1.368, -0.038],
  RightLeg: ['RightUpLeg', -0.246, 0.775, 0.058],
  RightFoot: ['RightLeg', -0.285, 0.238, -0.071],
  RightToeBase: ['RightFoot', -0.301, 0.048, 0.077],
};

export function leshySkeleton(): { root: THREE.Object3D; bones: Record<LeshyBone, THREE.Bone> } {
  const root = new THREE.Group();
  // Som i fila: beina ligger under et ledd som er skalert til centimeter
  const armature = new THREE.Group();
  armature.scale.setScalar(0.01);
  root.add(armature);
  const bones = {} as Record<LeshyBone, THREE.Bone>;
  for (const name of Object.keys(REST) as LeshyBone[]) {
    const [parent, x, y, z] = REST[name];
    const bone = new THREE.Bone();
    bone.name = `mixamorig${name}`;
    const from = parent ? REST[parent] : null;
    bone.position.set(x - (from?.[1] ?? 0), y - (from?.[2] ?? 0), z - (from?.[3] ?? 0)).multiplyScalar(100);
    (parent ? bones[parent] : armature).add(bone);
    bones[name] = bone;
  }
  return { root, bones };
}

/**
 * En stand-in for modellfila: samme skjelett, og en bitte liten figur som
 * følger det. Nok til å lage en `LeshyFigure` i testene.
 */
export function leshyTestAsset(): LeshyAsset {
  const { root, bones } = leshySkeleton();
  const list = Object.values(bones);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(12).fill(0), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  geo.setIndex([0, 1, 2]);
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
  mesh.name = 'char1';
  root.children[0]!.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  return { scene: root, clips: [] };
}
