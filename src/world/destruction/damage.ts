/**
 * Hvor mye ting tåler, og hvor mye skade de tar av kraftstøt og harde støt.
 */
import { FORCE_EXPLOSION, type Explosion } from '../../magic/blast';

export type DestructibleKind =
  | 'barrel'
  | 'crate'
  | 'smallCrate'
  | 'fence'
  | 'rock'
  // Hus og hytter
  | 'wall'
  | 'logWall'
  | 'gable'
  | 'roof'
  | 'post'
  | 'floor'
  | 'foundation'
  | 'chimney'
  | 'door'
  // Innbo
  | 'table'
  | 'stool'
  | 'bed'
  | 'shelf'
  | 'lantern'
  // Ute ved hytta
  | 'woodpile';

/** Liv for hver type. Kasser er skjøre, steiner og mur tåler mye. */
export const MAX_HP: Record<DestructibleKind, number> = {
  smallCrate: 25,
  crate: 40,
  fence: 30,
  barrel: 60,
  rock: 75,
  wall: 70,
  logWall: 120,
  gable: 70,
  roof: 55,
  post: 90,
  floor: 150,
  foundation: 400,
  chimney: 260,
  door: 45,
  table: 35,
  stool: 20,
  bed: 50,
  shelf: 40,
  lantern: 12,
  woodpile: 40,
};

/** Ting av stein (lyder som stein, og brenner ikke). */
const STONE_KINDS = new Set<DestructibleKind>(['rock', 'foundation', 'chimney']);

export function isStone(kind: DestructibleKind): boolean {
  return STONE_KINDS.has(kind);
}

/** Kan ta fyr? Alt av tre og stoff, ikke stein. */
export function isFlammable(kind: DestructibleKind): boolean {
  return !STONE_KINDS.has(kind);
}

/** Struktur-skade fra kraftstøtet mot ting (kasser/gjerder knuses fortsatt på ett direkte treff). */
export const BLAST_DAMAGE = 50;
/** Hvor langt unna midten skaden når, i tillegg til tingens størrelse (m). Kortere enn dyttet. */
export const BLAST_DAMAGE_REACH = FORCE_EXPLOSION.damageReach;
const PROP_FORCE_BLAST: Pick<Explosion, 'damage' | 'damageReach'> = { damage: BLAST_DAMAGE, damageReach: BLAST_DAMAGE_REACH };

/**
 * Skade fra et kraftstøt `dist` meter unna tingens midte. `size` er omtrent
 * tingens radius, så store ting kan treffes litt lenger unna.
 */
export function blastDamage(dist: number, size: number, e: Pick<Explosion, 'damage' | 'damageReach'> = PROP_FORCE_BLAST): number {
  const reach = e.damageReach + size;
  if (dist >= reach) return 0;
  const f = 1 - dist / reach;
  return e.damage * f * f * (3 - 2 * f);
}

/**
 * Skade fra et hardt støt. `force` er kraften (N) i ett fysikk-steg, delt på
 * massen blir det hvor brått tingen ble stoppet. Å stå stille, bli dyttet
 * eller falle litt gir ingen skade.
 */
export const IMPACT_THRESHOLD = 220;
export function impactDamage(force: number, mass: number): number {
  if (mass <= 0) return 0;
  return Math.max(0, (force / mass - IMPACT_THRESHOLD) / 7);
}
