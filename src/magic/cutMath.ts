/**
 * Regning for kuttemagien: fra en strek på skjermen til formen som kutter.
 *
 * Streken går fra A til B på skjermen. Strålene fra øyet gjennom A og B
 * spenner ut et plan; det er kuttet. Formen som kutter er en kile på den
 * ene siden av planet, mellom de to strålene, så bare det streken faktisk
 * går over blir kuttet. Ren logikk uten DOM, så den kan testes.
 */
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { tune } from '../balance/tune';

export const CUT = tune('spells', 'CUT', {
  /** Hvor langt kuttet når (m). */
  reach: 35,
  /** Korteste strek som kutter (piksler). */
  minStroke: 24,
  /** Ventetid mellom hvert kutt (s). */
  cooldown: 0.5,
  /** Hvor fort de to halvdelene skilles (m/s). */
  separate: 0.6,
} as const);

export interface Wedge {
  /** Lukket, konveks form i verden. */
  geometry: THREE.BufferGeometry;
  /** Normalen til kuttplanet (peker inn i kilen). */
  normal: THREE.Vector3;
}

/**
 * Kilen bak en strek. `dirA` og `dirB` er retningene fra øyet gjennom
 * endene av streken. Null hvis streken er for kort til å gi et plan.
 */
export function strokeWedge(eye: THREE.Vector3, dirA: THREE.Vector3, dirB: THREE.Vector3, reach: number = CUT.reach): Wedge | null {
  const a = dirA.clone().normalize();
  const b = dirB.clone().normalize();
  const normal = new THREE.Vector3().crossVectors(a, b);
  if (normal.lengthSq() < 1e-8) return null;
  normal.normalize();
  const pa = eye.clone().addScaledVector(a, reach);
  const pb = eye.clone().addScaledVector(b, reach);
  const off = normal.clone().multiplyScalar(reach);
  const points = [eye.clone(), pa, pb, eye.clone().add(off), pa.clone().add(off), pb.clone().add(off)];
  return { geometry: new ConvexGeometry(points), normal };
}

/** Retningen fra kameraet gjennom et punkt på skjermen (NDC, -1..1). */
export function rayThrough(camera: THREE.Camera, ndcX: number, ndcY: number, eye: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(ndcX, ndcY, 0.5).unproject(camera).sub(eye).normalize();
}
