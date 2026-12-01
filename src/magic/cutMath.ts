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
  reach: 45,
  /** Minste vinkel mellom der du begynte og der du slapp (radianer). Kortere enn det blir det ikke noe kutt. */
  minAngle: 0.06,
  /** Hvor fort de to halvdelene skilles (m/s). */
  separate: 1.5,
  /** Alt nærmere kuttflaten enn dette kløyves rett av (m). */
  core: 1.2,
  /** Kuttet tar alt så langt ut til hver side av kuttflaten (m). Vanlige monstre der kløyves i to. */
  aoe: 10,
  /** Hvor hardt løse ting slenges ut til sidene (m/s). */
  push: 11,
  /** Så stor del av livet mister en sjef som står i kuttet. */
  bossShare: 0.08,
} as const);

/**
 * Tidslinja fra knappen slippes, i ekte sekunder (verden går sakte imens):
 * streken er trukket (`draw`), tiden bremser (`slow`) til den nesten står
 * (`frozen`), rommet revner (`split`), og tiden slipper taket og skaden
 * kommer (`impact`). `end` = det siste av streken er borte.
 */
export const CUT_T = { draw: 0.08, slow: 0.1, frozen: 0.17, split: 0.52, impact: 0.98, end: 2.0 } as const;
/** Hvor fort verden går mens tiden henger (1 = vanlig fart). */
export const CUT_SLOW = 0.03;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const outCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const outBack = (x: number) => {
  const k = clamp01(x) - 1;
  return 1 + 2.7 * k * k * k + 1.7 * k * k;
};

/** Hvor fort verden går `t` sekunder etter at knappen ble sluppet. */
export function cutTimeScale(t: number): number {
  if (t < CUT_T.slow) return 1;
  if (t < CUT_T.frozen) return 1 + (CUT_SLOW - 1) * ((t - CUT_T.slow) / (CUT_T.frozen - CUT_T.slow));
  if (t < CUT_T.impact) return CUT_SLOW;
  const k = clamp01((t - CUT_T.impact) / 0.15);
  return CUT_SLOW + (1 - CUT_SLOW) * k * k;
}

/** Slik ser kuttet ut på skjermen (feltene er de samme som i render/PostFx RiftLook). */
export interface CutLook {
  line: number;
  draw: number;
  gap: number;
  shear: number;
  tail: number;
  mono: number;
  invert: number;
  flash: number;
  waveR: number;
  waveK: number;
}

/** Halve bredden på riften og hvor langt halvdelene sklir (andel av skjermhøyden). */
const GAP = 0.04;
const SHEAR = 0.055;

/** Utseendet `t` sekunder etter at knappen ble sluppet. */
export function cutLook(t: number, out: CutLook): CutLook {
  const T = CUT_T;
  const sinceSplit = t - T.split;
  const sinceHit = t - T.impact;
  const pulse = (from: number, len: number) => (t >= from && t < from + len ? 1 : 0);
  // Streken trekkes lynfort, står sylskarp, og blir hengende som et arr i lufta etter smellet
  out.draw = Math.min(2, (2 * t) / T.draw);
  out.line = sinceHit < 0 ? 1 : Math.pow(clamp01(1 - sinceHit / (T.end - T.impact)), 2) * (0.75 + 0.25 * Math.sin(t * 47) * Math.sin(t * 19));
  // Riften skyter ut mot kantene av skjermen i det rommet revner
  out.tail = sinceSplit < 0 ? 0.22 : 0.22 + 1.4 * outCubic(sinceSplit / 0.1);
  if (sinceSplit < 0) {
    out.gap = 0;
    out.shear = 0;
  } else if (sinceHit < 0) {
    // Smeller opp, og fortsetter å gli sakte mens tiden henger
    const creep = clamp01((sinceSplit - 0.14) / (T.impact - T.split - 0.14));
    out.gap = GAP * outBack(sinceSplit / 0.14) * (1 + 0.3 * creep);
    out.shear = SHEAR * outCubic(sinceSplit / 0.1) * (1 + 0.25 * creep);
  } else {
    // Klapper sammen igjen
    const k = clamp01(sinceHit / 0.09);
    out.gap = GAP * 1.3 * (1 - k) * (1 - k);
    out.shear = SHEAR * 1.25 * (1 - outBack(sinceHit / 0.12));
  }
  // Verden blir tusjtegning mens tiden henger, og blinker negativ i de tre harde slagene
  out.mono = sinceHit < 0 ? clamp01((t - 0.02) / (T.frozen - 0.02)) : clamp01(1 - (sinceHit - 0.05) / 0.3);
  out.invert = Math.max(pulse(T.draw, 0.045), pulse(T.split, 0.06), pulse(T.impact, 0.045));
  out.flash = sinceHit >= 0.045 ? 0.7 * Math.exp(-(sinceHit - 0.045) / 0.05) : sinceSplit >= 0.06 && sinceHit < 0 ? 0.5 * Math.exp(-(sinceSplit - 0.06) / 0.05) : 0;
  if (out.flash < 0.004) out.flash = 0;
  // Trykkbølgen ut fra kuttet
  out.waveR = Math.max(0, sinceHit) * 2.4;
  out.waveK = sinceHit < 0 ? 0 : 0.035 * clamp01(1 - sinceHit / 0.6);
  return out;
}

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
