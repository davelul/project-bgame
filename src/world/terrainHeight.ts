import { fbm2D, smoothstep } from '../core/random';
import { BROOK, nearestOnLine, WORLD } from './layout';

/**
 * Ren høydefunksjon for terrenget (uten Three.js), så den kan testes.
 * Lysningene er nesten flate, dammen er en skål, bekken har gravd seg et
 * far ned mot dammen, og ytterst reiser bratte åser seg rundt hele kartet.
 */

/** Bakkene i skogen, uten lysninger, dam og bekk. */
function hillsAt(x: number, z: number): number {
  const { seed } = WORLD;
  return fbm2D(x * 0.025, z * 0.025, 4, seed) * 6 + fbm2D(x * 0.09, z * 0.09, 2, seed + 99) * 0.8;
}

/** Høyden før bekken graver seg ned. */
function landHeight(x: number, z: number): number {
  const { clearing, pond, seed, ruinGlade, rimStart, playRadius } = WORLD;

  const dc = Math.hypot(x - clearing.x, z - clearing.z);
  // 0 i lysningen, 1 langt ute i skogen
  const wild = smoothstep(clearing.radius * 0.7, clearing.radius * 2.2, dc);
  const bumps = fbm2D(x * 0.15, z * 0.15, 2, seed + 7) * 0.15;
  // Kartet stiger svakt utover, og ytterst kommer bratte åser
  const valley = smoothstep(45, 100, dc) * 5;
  const rim = smoothstep(rimStart, playRadius + 6, dc) * 26;

  let h = bumps + wild * (hillsAt(x, z) + 1.2) + valley + rim;

  // Ruinlysningen: en flat slette i skogen
  const dg = Math.hypot(x - ruinGlade.x, z - ruinGlade.z);
  const flat = 1 - smoothstep(ruinGlade.radius * 0.85, ruinGlade.radius * 1.9, dg);
  if (flat > 0) {
    const base = hillsAt(ruinGlade.x, ruinGlade.z) + 1.2 + smoothstep(45, 100, Math.hypot(ruinGlade.x, ruinGlade.z)) * 5;
    h = h * (1 - flat) + (base + bumps) * flat;
  }

  // Dammen: en glatt skål
  const dp = Math.hypot(x - pond.x, z - pond.z);
  const t = 1 - smoothstep(pond.radius * 0.35, pond.radius * 1.25, dp);
  h = h * (1 - t) - pond.depth * t;

  return h;
}

/**
 * Bunnen av bekken langs veien fra kilden (0) til dammen (1). Vann renner
 * aldri oppover, så bunnen går bare nedover: der bakken stiger, graver
 * bekken seg dypere ned.
 */
const BED_STEPS = 256;
let bedTable: Float32Array | null = null;
function bedTableGet(): Float32Array {
  if (bedTable) return bedTable;
  const pts = BROOK.points;
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    lens.push(l);
    total += l;
  }
  const table = new Float32Array(BED_STEPS + 1);
  let low = Infinity;
  for (let s = 0; s <= BED_STEPS; s++) {
    let d = (s / BED_STEPS) * total;
    let i = 0;
    while (i < lens.length - 1 && d > lens[i]!) d -= lens[i++]!;
    const k = Math.min(1, d / lens[i]!);
    const x = pts[i]![0] + (pts[i + 1]![0] - pts[i]![0]) * k;
    const z = pts[i]![1] + (pts[i + 1]![1] - pts[i]![1]) * k;
    low = Math.min(low, landHeight(x, z) - BROOK.depth);
    table[s] = low;
  }
  bedTable = table;
  return table;
}

/** Høyden på bekkebunnen `t` (0–1) langs bekken. */
export function brookBed(t: number): number {
  const table = bedTableGet();
  const f = Math.max(0, Math.min(1, t)) * BED_STEPS;
  const i = Math.min(BED_STEPS - 1, Math.floor(f));
  return table[i]! + (table[i + 1]! - table[i]!) * (f - i);
}

export function baseHeight(x: number, z: number): number {
  const h = landHeight(x, z);
  const b = nearestOnLine(x, z, BROOK.points);
  // Bekkefaret: bunnen i midten, slake bredder ut til sidene
  const w = BROOK.width;
  const k = 1 - smoothstep(w * 0.35, w * 1.6, b.d);
  if (k <= 0) return h;
  const bed = brookBed(b.t);
  return Math.min(h, h * (1 - k) + bed * k);
}

/** Er punktet under vann? */
export function isInPond(x: number, z: number, margin = 0): boolean {
  const { pond } = WORLD;
  return Math.hypot(x - pond.x, z - pond.z) < pond.radius + margin;
}
