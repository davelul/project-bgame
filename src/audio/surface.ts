/**
 * Hvilket underlag spilleren står på, så fottrinnene kan høres riktige ut.
 */
import { BROOK, nearestOnLine, PATH, WORLD } from '../world/layout';
import { brookBed } from '../world/terrainHeight';

export type Surface = 'grass' | 'stone' | 'mud' | 'water' | 'wood';

export function surfaceAt(x: number, z: number, footY: number, onRock: boolean, onWood = false): Surface {
  if (onWood) return 'wood';
  if (onRock) return 'stone';
  const { pond } = WORLD;
  const d = Math.hypot(x - pond.x, z - pond.z);
  if (d < pond.radius - 0.2 && footY < pond.waterLevel + 0.05) return 'water';
  if (d < pond.radius + 1.4) return 'mud';
  // I bekken plasker det, og langs bredden er det gjørmete
  const b = nearestOnLine(x, z, BROOK.points);
  if (b.d < BROOK.width * 0.8 && footY < brookBed(b.t) + BROOK.water + 0.05) return 'water';
  if (b.d < BROOK.width * 1.3) return 'mud';
  // Stien er tråkket jord
  if (nearestOnLine(x, z, PATH.points).d < PATH.width * 0.6) return 'mud';
  return 'grass';
}
