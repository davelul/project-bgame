/**
 * Hvilket underlag spilleren står på, så fottrinnene kan høres riktige ut.
 */
import { WORLD } from '../world/layout';

export type Surface = 'grass' | 'stone' | 'mud' | 'water' | 'wood';

export function surfaceAt(x: number, z: number, footY: number, onRock: boolean, onWood = false): Surface {
  if (onWood) return 'wood';
  if (onRock) return 'stone';
  const { pond } = WORLD;
  const d = Math.hypot(x - pond.x, z - pond.z);
  if (d < pond.radius - 0.2 && footY < pond.waterLevel + 0.05) return 'water';
  if (d < pond.radius + 1.4) return 'mud';
  return 'grass';
}
