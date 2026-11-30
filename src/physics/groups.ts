/**
 * Kollisjonsgrupper i Rapier. Et tall der de øverste 16 bitene sier hvem
 * man ER, og de nederste hvem man KOLLIDERER med.
 *
 * Brukes til at små rusk etter knusing ikke dytter spilleren eller
 * kameraet rundt.
 */
export const GROUP = {
  WORLD: 0x0001,
  PLAYER: 0x0002,
  DEBRIS: 0x0004,
  RAGDOLL: 0x0008,
  MONSTER: 0x0010,
} as const;

export function groups(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

/** Spilleren og kameraet: kolliderer med alt unntatt rusk og den slappe kroppen. */
export const PLAYER_GROUPS = groups(GROUP.PLAYER, 0xffff & ~GROUP.DEBRIS & ~GROUP.RAGDOLL);
/** Rusk: kolliderer med alt unntatt spilleren. */
/** Kameraet: stopper ved trær og vegger, men ikke ved monstre (store sjefer ville dratt det helt inn). */
export const CAMERA_GROUPS = groups(GROUP.PLAYER, 0xffff & ~GROUP.DEBRIS & ~GROUP.RAGDOLL & ~GROUP.MONSTER);
export const DEBRIS_GROUPS = groups(GROUP.DEBRIS, 0xffff & ~GROUP.PLAYER);
/** Den slappe kroppen når magikeren besvimer: treffer verden, ting og rusk, men ikke spilleren eller seg selv. */
export const RAGDOLL_GROUPS = groups(GROUP.RAGDOLL, 0xffff & ~GROUP.PLAYER & ~GROUP.RAGDOLL);
