import * as THREE from 'three';

import { PUFF, CHUNK, type Strokes } from '../spiderBoss/strokes';

const DUST = new THREE.Color('#b7ad8c');
const DUST_EDGE = new THREE.Color('#6b5a40');
const SOIL = new THREE.Color('#6d5438');
const SOIL_EDGE = new THREE.Color('#2e2118');

/**
 * Støvet rundt foten når Leshy setter den ned: lave, tegnede skyer som
 * velter utover, og et par jordklumper når han stormer. `weight` er hvor
 * hardt steget er (0–1), `size` hvor stor han er i forhold til modellen.
 */
export function stepDust(strokes: Strokes, at: THREE.Vector3, ground: number, weight: number, size: number, rng: () => number): void {
  const puffs = 2 + Math.round(weight * 4);
  const start = rng() * Math.PI * 2;
  for (let i = 0; i < puffs; i++) {
    const a = start + (i / puffs) * Math.PI * 2 + (rng() - 0.5) * 0.5;
    const sp = (1.1 + rng() * 1.4) * (0.6 + weight) * size;
    const puff = (0.07 + rng() * 0.06) * (0.6 + 0.8 * weight) * size;
    strokes.spawn({
      x: at.x + Math.cos(a) * 0.12 * size, y: ground + 0.05 * size, z: at.z + Math.sin(a) * 0.12 * size,
      vx: Math.cos(a) * sp, vy: (0.15 + rng() * 0.3) * size, vz: Math.sin(a) * sp,
      drag: 3.6, life: 0.45 + rng() * 0.35, size: puff, grow: puff * (2 + rng() * 0.8),
      color: DUST, edge: DUST_EDGE, shape: PUFF, rot: (rng() - 0.5) * 1.2,
    });
  }
  if (weight < 0.75) return;
  for (let i = 0; i < 3; i++) {
    const a = rng() * Math.PI * 2;
    const sp = (0.8 + rng() * 1.6) * size;
    strokes.spawn({
      x: at.x, y: ground + 0.08 * size, z: at.z, vx: Math.cos(a) * sp, vy: (1.8 + rng() * 2) * size, vz: Math.sin(a) * sp,
      gravity: 16, life: 0.45 + rng() * 0.25, size: (0.07 + rng() * 0.07) * size, color: SOIL, edge: SOIL_EDGE, shape: CHUNK, rot: rng() * 6, spin: (rng() - 0.5) * 14,
    });
  }
}
