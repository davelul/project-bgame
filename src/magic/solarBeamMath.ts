/**
 * Regnestykkene bak Solstråle (Solar Beam), uten grafikk og fysikkmotor,
 * så alt kan testes.
 */
import { tune } from '../balance/tune';

export const SOLAR_BEAM = tune('spells', 'SOLAR_BEAM', {
  /** Samlingstid ved stavtuppen før strålen tenner (s). */
  windup: 0.25,
  /** Maks kanaliseringstid på full stråle (s). */
  duration: 2.5,
  /** Minste ventetid hvis du slipper strålen tidlig (s). */
  minCooldown: 2.8,
  /** Full ventetid etter maks varighet (s). */
  cooldown: 7.5,
  /** Hvor langt solstrålen rekker (m). */
  range: 24,
  /** Treffradius på sylinderen (m — 0.65 m radius = 1.3 m diameter). */
  radius: 0.65,
  /** Grunnskade per sekund på full stråle (DPS). */
  dps: 180,
  /** Tid mellom hvert skade-tick (s). */
  tickEvery: 0.1,
  /** Lett skyv bakover langs strålen per tick på små fiender (m/s). */
  push: 5.5,
  /** Gangfart-faktor mens du kanaliserer solstrålen. */
  moveSlow: 0.58,
  /** Liten FOV-endring når strålen fyrer (grader). */
  fovKick: 4,
} as const);

export interface SegmentHit {
  /** Kvadratet av avstanden fra punktet til nærmeste punkt på linjestykket. */
  distSq: number;
  /** Hvor langs linjestykket nærmeste punkt ligger (0 = start, 1 = slutt). */
  t: number;
}

/**
 * Nærmeste avstand (kvadrert) fra punkt `p` til linjestykket `a → b` i 3D.
 * Brukes til gjennomtrengende treffsjekk langs hele solstrålen.
 */
export function segmentPointDistanceSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): SegmentHit {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-8) {
    t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return { distSq: dx * dx + dy * dy + dz * dz, t };
}

/**
 * Skalerer cooldown etter hvor lenge du faktisk kanaliserte full stråle:
 * kort sveip gir lavere ventetid (`minCooldown`), full varighet gir full `cooldown`.
 */
export function solarCooldown(spent: number, maxDuration: number = SOLAR_BEAM.duration): number {
  const frac = maxDuration > 0 ? Math.max(0, Math.min(1, spent / maxDuration)) : 1;
  return SOLAR_BEAM.minCooldown + (SOLAR_BEAM.cooldown - SOLAR_BEAM.minCooldown) * frac;
}

/** Skade per tick ut fra DPS og tick-intervall. */
export function solarTickDamage(dps: number = SOLAR_BEAM.dps, tickEvery: number = SOLAR_BEAM.tickEvery): number {
  return dps * tickEvery;
}
