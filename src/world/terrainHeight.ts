import { fbm2D, smoothstep } from '../core/random';
import { BROOK, nearestOnLine, PLACES, WORLD } from './layout';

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

  // Haugen huset står på: flat på toppen, slake sider
  const { knoll } = PLACES;
  h += (1 - smoothstep(knoll.top, knoll.foot, Math.hypot(x - knoll.x, z - knoll.z))) * knoll.height;

  // Dammen: en glatt skål
  const dp = Math.hypot(x - pond.x, z - pond.z);
  const t = 1 - smoothstep(pond.radius * 0.35, pond.radius * 1.25, dp);
  h = h * (1 - t) - pond.depth * t;

  return h;
}

/**
 * Bunnen av bekken langs veien fra kilden (0) til dammen (1). Vann renner
 * aldri oppover, så bunnen går bare nedover: der bakken stiger, graver
 * bekken seg dypere ned. Øverst renner den bratt ned til kanten av fossen,
 * faller ned i kulpen, og renner så videre i en jevn bakke ned til dammen.
 */
const BED_STEPS = 256;
let bedTable: Float32Array | null = null;
let course: { lens: number[]; total: number } | null = null;

function courseGet(): { lens: number[]; total: number } {
  if (course) return course;
  const pts = BROOK.points;
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    lens.push(l);
    total += l;
  }
  return (course = { lens, total });
}

/** Hvor lang bekken er (m). */
export function brookLength(): number {
  return courseGet().total;
}

/** Punktet `d` meter nedover bekken fra kilden. */
export function brookPoint(d: number): [number, number] {
  const { lens, total } = courseGet();
  const pts = BROOK.points;
  let left = Math.max(0, Math.min(total, d));
  let i = 0;
  while (i < lens.length - 1 && left > lens[i]!) left -= lens[i++]!;
  const k = Math.min(1, left / lens[i]!);
  return [pts[i]![0] + (pts[i + 1]![0] - pts[i]![0]) * k, pts[i]![1] + (pts[i + 1]![1] - pts[i]![1]) * k];
}

function bedTableGet(): Float32Array {
  if (bedTable) return bedTable;
  const { total } = courseGet();
  const { fall } = BROOK;
  const raw = new Float32Array(BED_STEPS + 1);
  let low = Infinity;
  for (let s = 0; s <= BED_STEPS; s++) {
    const [x, z] = brookPoint((s / BED_STEPS) * total);
    low = Math.min(low, landHeight(x, z) - BROOK.depth);
    raw[s] = low;
  }
  // Nedenfor fossen jevnes bunnen ut over noen meter, så vannet renner i en myk
  // bakke uten knekk. (Snittet av noe som bare går nedover, går også bare nedover.)
  const per = total / BED_STEPS;
  const win = Math.max(1, Math.round(4 / per));
  const smoothAt = (s: number): number => {
    let sum = 0;
    for (let k = -win; k <= win; k++) sum += raw[Math.min(BED_STEPS, Math.max(0, s + k))]!;
    return sum / (win * 2 + 1);
  };
  // Kulpen under fossen ligger på høyde med bekken der den renner ut av kløfta
  const pool = smoothAt(Math.round((fall.poolEnd / total) * BED_STEPS));
  const table = new Float32Array(BED_STEPS + 1);
  for (let s = 0; s <= BED_STEPS; s++) {
    const d = (s / BED_STEPS) * total;
    if (d < fall.lip) table[s] = raw[s]!;
    else if (d <= fall.poolEnd) table[s] = pool;
    else table[s] = Math.min(pool, smoothAt(s));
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

/** Høyden på vannflaten i bekken `t` (0–1) langs bekken. */
export function brookSurface(t: number): number {
  return brookBed(t) + BROOK.water;
}

/** Kulpen under fossen: midten, hvor stor den er og hvor høyt vannet står. */
export function fallPool(): { x: number; z: number; radius: number; level: number } {
  const { fall } = BROOK;
  const [x, z] = brookPoint(fall.poolAt);
  return { x, z, radius: fall.poolRadius, level: brookSurface(fall.poolAt / brookLength()) };
}

/** Er (x, z) i kulpen under fossen eller i kløfta rundt den? */
export function isInGorge(x: number, z: number, margin = 0): boolean {
  const p = fallPool();
  return Math.hypot(x - p.x, z - p.z) < p.radius + BROOK.fall.wall + margin;
}

export function baseHeight(x: number, z: number): number {
  let h = landHeight(x, z);
  const b = nearestOnLine(x, z, BROOK.points);
  // Bekkefaret: bunnen i midten, slake bredder ut til sidene
  const w = BROOK.width;
  const k = 1 - smoothstep(w * 0.35, w * 1.6, b.d);
  if (k > 0) h = Math.min(h, h * (1 - k) + brookBed(b.t) * k);
  // Kløfta rundt kulpen: bratte vegger ned til en rund skål
  if (Math.abs(x - GORGE_NEAR[0]) < 24 && Math.abs(z - GORGE_NEAR[1]) < 24) {
    const p = fallPool();
    const { fall } = BROOK;
    const d = Math.hypot(x - p.x, z - p.z);
    const g = 1 - smoothstep(p.radius, p.radius + fall.wall, d);
    if (g > 0) {
      const floor = p.level - BROOK.water - fall.poolDepth * (1 - smoothstep(p.radius * 0.3, p.radius, d));
      h = Math.min(h, h * (1 - g) + floor * g);
    }
  }
  return h;
}
/** Omtrent der fossen er, så resten av kartet slipper å regne på kløfta. */
const GORGE_NEAR = BROOK.points[0]!;

/** Er punktet under vann? */
export function isInPond(x: number, z: number, margin = 0): boolean {
  const { pond } = WORLD;
  return Math.hypot(x - pond.x, z - pond.z) < pond.radius + margin;
}
