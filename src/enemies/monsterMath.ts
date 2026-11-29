/**
 * Felles regler for monstrene: hva de gjør (vandre, jage, angripe), hvor
 * mye magien skader dem, hvor de dukker opp, og slimets størrelser.
 * Ren matematikk, så den kan testes.
 */
import type { Rng } from '../core/random';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type MonsterMode = 'wander' | 'chase' | 'attack';

export interface Senses {
  /** Hvor langt unna monsteret oppdager deg (m). */
  notice: number;
  /** Når du er så langt unna, gir det opp å jage (m). */
  giveUp: number;
  /** Hvor nær det må være for å angripe (m, fra kant til kant). */
  reach: number;
}

/** Hva monsteret skal gjøre nå. `dist` = avstand til magikeren, `alive` = om magikeren lever. */
export function decideMode(mode: MonsterMode, dist: number, s: Senses, alive: boolean): MonsterMode {
  if (!alive) return 'wander';
  if (dist <= s.reach) return 'attack';
  if (mode === 'wander') return dist <= s.notice ? 'chase' : 'wander';
  return dist <= s.giveUp ? 'chase' : 'wander';
}

/**
 * Skade fra et smell (kraftstøt, ildkule, meteor, lyn …). Full skade
 * innenfor en tredjedel av radiusen, så avtar den mot kanten.
 */
export function blastDamage(dist: number, radius: number, damage: number, size = 0): number {
  if (damage <= 0 || radius <= 0) return 0;
  const d = Math.max(0, dist - size);
  if (d >= radius) return 0;
  const k = d <= radius / 3 ? 1 : 1 - (d - radius / 3) / (radius * (2 / 3));
  return damage * Math.max(0, k);
}

/**
 * Treffer kuttet (en kile fra øyet mellom retningene `a` og `b`) en kule
 * med midten `p` og radius `r`?
 */
export function inStroke(eye: Vec3, a: Vec3, b: Vec3, reach: number, p: Vec3, r: number): boolean {
  // Normalen til kuttflaten
  let nx = a.y * b.z - a.z * b.y;
  let ny = a.z * b.x - a.x * b.z;
  let nz = a.x * b.y - a.y * b.x;
  const nl = Math.hypot(nx, ny, nz);
  if (nl < 1e-8) return false;
  nx /= nl;
  ny /= nl;
  nz /= nl;
  const dx = p.x - eye.x;
  const dy = p.y - eye.y;
  const dz = p.z - eye.z;
  const off = dx * nx + dy * ny + dz * nz;
  if (Math.abs(off) > r) return false;
  // Punktet projisert inn i kuttflaten
  const qx = dx - nx * off;
  const qy = dy - ny * off;
  const qz = dz - nz * off;
  const ql = Math.hypot(qx, qy, qz);
  if (ql > reach + r) return false;
  if (ql < 1e-6) return true;
  // Mellom a og b? (begge kryssproduktene peker samme vei som normalen)
  const side = (u: Vec3, v: Vec3) => (u.y * v.z - u.z * v.y) * nx + (u.z * v.x - u.x * v.z) * ny + (u.x * v.y - u.y * v.x) * nz;
  const q = { x: qx, y: qy, z: qz };
  // Litt slingringsmonn for kulas størrelse
  const slack = (r / ql) * Math.hypot(a.x, a.y, a.z) * 0.9;
  return side(a, q) >= -slack && side(q, b) >= -slack;
}

/** Slimets tre størrelser: 2 = stort, 1 = middels, 0 = lite. */
export type SlimeSize = 0 | 1 | 2;

export interface SlimeSpec {
  radius: number;
  hp: number;
  /** Skade når det treffer deg. */
  bite: number;
  /** Hvor høyt og langt det hopper. */
  hop: number;
  /** Tid mellom hoppene når det jager (s). */
  hopEvery: number;
}

export const SLIME: Record<SlimeSize, SlimeSpec> = {
  2: { radius: 0.85, hp: 60, bite: 12, hop: 7, hopEvery: 1.1 },
  1: { radius: 0.55, hp: 28, bite: 7, hop: 6.4, hopEvery: 0.8 },
  0: { radius: 0.34, hp: 12, bite: 4, hop: 5.8, hopEvery: 0.55 },
};

export const SLIME_SENSES: Senses = { notice: 15, giveUp: 26, reach: 0.35 };

export const MONSTERS = {
  /** Så mange store slim kan være ute samtidig. */
  maxSlimes: 5,
  /** Monstre dukker opp så langt unna magikeren (m)… */
  spawnMin: 24,
  /** …og ikke lenger ut enn dette fra midten av lysningen. */
  spawnMax: 48,
  /** Tid mellom hver gang et nytt monster dukker opp (s). */
  spawnEvery: 18,
  /** Tid mellom to angrep fra samme monster (s). */
  attackCooldown: 1.1,
  /** Skade per sekund når et monster står i flammene. */
  burn: 14,
  /** Hvor hardt du dyttes bakover når et monster treffer deg (m/s). */
  knock: 6,
} as const;

/** Hva et slim deler seg i når det dør: to mindre, eller ingenting. */
export function splitInto(size: SlimeSize): SlimeSize[] {
  if (size === 2) return [1, 1];
  if (size === 1) return [0, 0];
  return [];
}

/**
 * Et sted et monster kan dukke opp: et stykke unna magikeren (så det ikke
 * popper opp foran nesa på deg), men innenfor skogen. `ok` sier om stedet
 * er lov (ikke i vann, ikke i et hus). Gir null hvis ingen plass ble funnet.
 */
export function pickSpawn(rng: Rng, player: Vec3, ok: (x: number, z: number) => boolean, tries = 30): { x: number; z: number } | null {
  for (let i = 0; i < tries; i++) {
    const a = rng() * Math.PI * 2;
    const r = 14 + Math.sqrt(rng()) * (MONSTERS.spawnMax - 14);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (Math.hypot(x - player.x, z - player.z) < MONSTERS.spawnMin) continue;
    if (!ok(x, z)) continue;
    return { x, z };
  }
  return null;
}
