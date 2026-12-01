/**
 * Regnestykkene bak Arcane Aegis (reworket skjold), uten grafikk og fysikkmotor,
 * så de kan testes.
 */
import type { Vec3 } from './blast';
import { tune } from '../balance/tune';

export const SHIELD = tune('spells', 'SHIELD', {
  /** Radius på boblen (m). */
  radius: 1.75,
  /** Hvor høyt over føttene midten av boblen er (m). */
  centerY: 0.95,
  /** Skjold-HP (tåler så mye skade før det brister). */
  maxHp: 60,
  /** Hvor lenge skjoldet maks varer (s). */
  duration: 5.0,
  /** Ventetid etter at skjoldet forsvinner (s). */
  recharge: 10.0,
  /** Perfect Parry-vindu rett etter aktivering (s). */
  parryWindow: 0.5,
  /** Cooldown-faktor når du treffer en Perfect Parry (0.65 = 35% kortere CD). */
  parryCooldownScale: 0.65,
  /** Shatter Nova-radius når skjoldet brister eller går ut (m). */
  shatterRadius: 4.5,
  /** Shatter Nova grunnskade (pluss 100% av absorbert skade). */
  shatterBaseDamage: 35,
  /** Shatter Nova knockback (m/s). */
  shatterStrength: 13,
  /** Hvor mye skade et avvist prosjektil teller mot skjold-HP. */
  projectileDrain: 8,
  /** Hvor fort ting skyves ut, per meter de stikker inn i boblen (1/s). */
  push: 9,
  /** Raskeste fart ting skyves ut med (m/s). */
  maxPushSpeed: 7,
  /** Hvor mye av farten inn mot boblen som spretter tilbake (0–1). */
  bounce: 0.55,
  /** Tyngre ting enn dette dyttes mindre (kg). */
  heavy: 60,
  /** Tid boblen bruker på å vokse frem (s). */
  growTime: 0.24,
} as const);

/** Liten trykkbølge når skjoldet smeller opp: dytter løse ting og nære fiender unna. */
export const SHIELD_PULSE = tune('spells', 'SHIELD_PULSE', {
  radius: 3.4,
  strength: 7,
  lift: 0.4,
  /** Pulsen dytter mest, men gjør litt vondt for monstre. */
  damage: 18,
} as const);

/** Skade fra Shatter Nova: grunnskade + absorbert skade, skalert med pulseMul. */
export function shatterDamage(absorbed: number, pulseMul = 1): number {
  return (SHIELD.shatterBaseDamage + Math.max(0, absorbed)) * pulseMul;
}

/**
 * Hvor langt en stråle fra `o` i retning `d` (lengde 1) går før den treffer
 * kula UTENFRA. Null hvis den ikke treffer innen `max`, eller starter inni
 * kula (det du skyter ut fra deg selv, går gjennom).
 */
export function sphereEntry(o: Vec3, d: Vec3, max: number, c: Vec3, r: number): number | null {
  const ox = o.x - c.x;
  const oy = o.y - c.y;
  const oz = o.z - c.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  if (cc <= 0) return null; // inni
  const b = ox * d.x + oy * d.y + oz * d.z;
  if (b >= 0) return null; // på vei bort
  const disc = b * b - cc;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 && t <= max ? t : null;
}

/** Speiler retningen `d` om flaten med normalen `n` (begge lengde 1). */
export function reflect(d: Vec3, n: Vec3): Vec3 {
  const k = 2 * (d.x * n.x + d.y * n.y + d.z * n.z);
  return { x: d.x - k * n.x, y: d.y - k * n.y, z: d.z - k * n.z };
}

/**
 * Ny fart for en ting som stikker inn i boblen. `n` peker ut fra midten
 * (lengde 1), `pen` er hvor langt inn den stikker (m). Fart inn mot midten
 * snus (litt svakere), og tingen skyves ut med en fart som er større jo
 * lenger inn den er. Tunge ting skyves mindre.
 */
export function shieldVelocity(v: Vec3, n: Vec3, pen: number, mass: number): Vec3 {
  const vn = v.x * n.x + v.y * n.y + v.z * n.z;
  const weight = Math.min(1, SHIELD.heavy / Math.max(mass, 1e-3));
  let out = vn < 0 ? -vn * SHIELD.bounce : vn;
  out = Math.max(out, Math.min(SHIELD.maxPushSpeed, pen * SHIELD.push) * weight);
  const dv = out - vn;
  return { x: v.x + n.x * dv, y: v.y + n.y * dv, z: v.z + n.z * dv };
}

/** Noe prosjektiler kan prelle av (kraftskjoldet). */
export interface Deflector {
  /** Hvor langt prosjektilet flyr før det treffer, eller null. */
  hitDistance(pos: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, max: number): number | null;
  /** Flytter prosjektilet til treffet og snur retningen. */
  deflect(pos: import('three').Vector3, dir: import('three').Vector3, t: number, strength?: number): void;
}
