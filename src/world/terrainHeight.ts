import { fbm2D, smoothstep } from '../core/random';
import { WORLD } from './layout';

/**
 * Ren høydefunksjon for terrenget (uten Three.js), så den kan testes.
 * Lysningen er nesten flat, dammen er en skål, og utenfor bølger bakkene.
 */
export function baseHeight(x: number, z: number): number {
  const { clearing, pond, seed } = WORLD;

  const dc = Math.hypot(x - clearing.x, z - clearing.z);
  // 0 i lysningen, 1 langt ute i skogen
  const wild = smoothstep(clearing.radius * 0.7, clearing.radius * 2.2, dc);

  const hills = fbm2D(x * 0.025, z * 0.025, 4, seed) * 6 + fbm2D(x * 0.09, z * 0.09, 2, seed + 99) * 0.8;
  const bumps = fbm2D(x * 0.15, z * 0.15, 2, seed + 7) * 0.15;
  // Kartet stiger svakt mot kantene, så verden føles som en dal.
  const bowl = smoothstep(45, 80, dc) * 7;

  let h = bumps + wild * (hills + 1.2) + bowl;

  // Dammen: en glatt skål
  const dp = Math.hypot(x - pond.x, z - pond.z);
  const t = 1 - smoothstep(pond.radius * 0.35, pond.radius * 1.25, dp);
  h = h * (1 - t) - pond.depth * t;

  return h;
}

/** Er punktet under vann? */
export function isInPond(x: number, z: number, margin = 0): boolean {
  const { pond } = WORLD;
  return Math.hypot(x - pond.x, z - pond.z) < pond.radius + margin;
}
