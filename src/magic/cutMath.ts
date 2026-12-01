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
  /** Minste vinkel mellom der du begynte og der du slapp (radianer). Kortere enn det blir det ikke noe kutt. */
  minAngle: 0.06,
  /** Hvor fort de to halvdelene skilles (m/s). */
  separate: 1.5,
  /** Alt nærmere kuttflaten enn dette kløyves rett av (m). */
  core: 1.2,
  /** Trykket fra kuttet når så langt ut til hver side av kuttflaten (m). Vanlige monstre der dør. */
  aoe: 3.5,
  /** Hvor hardt løse ting slenges ut til sidene (m/s). */
  push: 11,
  /** Så stor del av livet mister en sjef som står i kuttet. */
  bossShare: 0.08,
} as const);

/** Tidslinja fra knappen slippes (s): riften låses, smellet, det tjukke kuttet smalner, riften lukkes. */
export const CUT_T = { rift: 0.14, impact: 0.3, thick: 0.75, end: 1.6 } as const;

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

/**
 * Hvor langt et punkt er fra kuttflaten (vifta fra `eye` mellom retningene
 * `a` og `b`, ut til `reach`), og hvilken side av flaten det ligger på
 * (+1 = samme side som normalen a × b). Ren regning uten three, så den
 * kan brukes i de tette løkkene.
 */
export function strokeDistance(
  eye: { x: number; y: number; z: number },
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  reach: number,
  p: { x: number; y: number; z: number },
  out: { dist: number; side: number },
): { dist: number; side: number } {
  let nx = a.y * b.z - a.z * b.y;
  let ny = a.z * b.x - a.x * b.z;
  let nz = a.x * b.y - a.y * b.x;
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl;
  ny /= nl;
  nz /= nl;
  const dx = p.x - eye.x;
  const dy = p.y - eye.y;
  const dz = p.z - eye.z;
  const off = dx * nx + dy * ny + dz * nz;
  out.side = off >= 0 ? 1 : -1;
  // Punktet lagt ned i flaten
  const qx = dx - nx * off;
  const qy = dy - ny * off;
  const qz = dz - nz * off;
  const ql = Math.hypot(qx, qy, qz);
  // Mellom a og b? (begge kryssproduktene peker samme vei som normalen)
  const ca = (a.y * qz - a.z * qy) * nx + (a.z * qx - a.x * qz) * ny + (a.x * qy - a.y * qx) * nz;
  const cb = (qy * b.z - qz * b.y) * nx + (qz * b.x - qx * b.z) * ny + (qx * b.y - qy * b.x) * nz;
  let inPlane = 0;
  if (ca >= 0 && cb >= 0) inPlane = Math.max(0, ql - reach);
  else {
    // Utenfor vifta: avstanden til den nærmeste av de to kantene
    const edge = (d: { x: number; y: number; z: number }) => {
      const t = Math.min(reach, Math.max(0, qx * d.x + qy * d.y + qz * d.z));
      return Math.hypot(qx - d.x * t, qy - d.y * t, qz - d.z * t);
    };
    inPlane = Math.min(edge(a), edge(b));
  }
  out.dist = Math.hypot(off, inPlane);
  return out;
}
