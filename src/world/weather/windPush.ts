/**
 * Vinden dytter løse ting: lette kasser, tønner og biter sklir og velter,
 * tunge steiner rikker seg knapt. Bare ting nær magikeren, så vi ikke
 * vekker hele verden.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import { WIND, windAccel } from './weather';

export function pushWithWind(
  world: RAPIER.World,
  centre: { x: number; z: number },
  wind: { x: number; z: number },
  strength: number,
  dt: number,
  skip?: (body: RAPIER.RigidBody) => boolean,
): number {
  if (strength < WIND.calm) return 0;
  const dirX = wind.x / strength;
  const dirZ = wind.z / strength;
  const reach2 = WIND.reach * WIND.reach;
  // Samle først, dytt etterpå
  const bodies: RAPIER.RigidBody[] = [];
  world.bodies.forEach((b) => {
    if (!b.isDynamic()) return;
    const t = b.translation();
    const dx = t.x - centre.x;
    const dz = t.z - centre.z;
    if (dx * dx + dz * dz > reach2) return;
    if (skip?.(b)) return;
    bodies.push(b);
  });
  for (const b of bodies) {
    const mass = b.mass();
    const v = b.linvel();
    const a = windAccel(strength, mass, v.x * dirX + v.z * dirZ);
    if (a <= 0) continue;
    // Litt løft i kastene får lette ting til å velte og hoppe
    const j = mass * a * dt;
    b.applyImpulse({ x: dirX * j, y: j * 0.12, z: dirZ * j }, true);
    b.applyTorqueImpulse({ x: dirZ * j * 0.04, y: 0, z: -dirX * j * 0.04 }, true);
  }
  return bodies.length;
}
