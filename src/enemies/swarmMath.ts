/**
 * Regnestykkene bak svermen: de små monstrene som kommer i hopetall i
 * overlevelses-modus. Ingen grafikk og ingen fysikkmotor her, så det kan
 * testes og kjøres raskt for hundrevis av monstre.
 */
import type { Rng } from '../core/random';
import { tune } from '../balance/tune';

export type SwarmKind = 'slimeling' | 'spiderling' | 'beetle';
export const SWARM_KIND_LIST: readonly SwarmKind[] = ['slimeling', 'spiderling', 'beetle'];

export interface SwarmKindSpec {
  /** Radius (m), både for kollisjon og treff. */
  radius: number;
  /** Høyden på midten over bakken (m), der treff sikter. */
  centre: number;
  /** Liv. */
  hp: number;
  /** Fart mot deg (m/s). */
  speed: number;
  /** Hvor fort den kommer opp i fart (1/s). */
  accel: number;
  /** Skade per bitt, og tid mellom bitt (s). */
  damage: number;
  hitEvery: number;
  /** Hvor lett den dyttes av smell (1 = vanlig, mindre = tyngre). */
  knock: number;
  /** Hvor mye exp den gir når den dør. */
  exp: number;
}

export const SWARM: Record<SwarmKind, SwarmKindSpec> = tune('monsters', 'SWARM', {
  /** Små slimklatter som hopper etter deg. */
  slimeling: { radius: 0.36, centre: 0.3, hp: 14, speed: 3.3, accel: 5, damage: 4, hitEvery: 0.9, knock: 1, exp: 1 },
  /** Små, raske edderkopper. Lite liv, kommer ofte i flokk. */
  spiderling: { radius: 0.32, centre: 0.22, hp: 9, speed: 4.7, accel: 8, damage: 3, hitEvery: 0.7, knock: 1.15, exp: 1 },
  /** Biller med tykt skall: trege, men tåler mye. */
  beetle: { radius: 0.5, centre: 0.32, hp: 48, speed: 2.4, accel: 3, damage: 8, hitEvery: 1.2, knock: 0.55, exp: 4 },
});

export const SWARM_LIMITS = tune('monsters', 'SWARM_LIMITS', {
  /** Flest monstre i svermen samtidig, uansett innstilling. */
  capacity: 900,
  /** Tyngdekraft når de blir kastet opp i lufta (m/s²). */
  gravity: 22,
  /** Hvor langt fra deg de forsvinner (og kommer igjen et annet sted) (m). */
  despawn: 80,
  /** Avstanden de holder til magikeren (i tillegg til sin egen radius) (m). */
  playerGap: 0.5,
  /** Hvor høyt over/under deg de kan bite (m). */
  biteHeight: 1.6,
  /**
   * Korteste tid mellom to bitt fra svermen til sammen (s). Står du midt i
   * en hel flokk, biter de etter tur i stedet for alle på en gang.
   */
  biteGap: 0.28,
} as const);

/**
 * Et rutenett med lenkede lister: rask oppslag av hvem som er i nærheten.
 * Bygges på nytt hver frame (det er billig) for de som beveger seg, og én
 * gang for ting som står stille (trær, steiner).
 */
export class SpatialHash {
  private readonly head: Int32Array;
  private next: Int32Array;
  private readonly mask: number;

  constructor(
    readonly cell: number,
    capacity: number,
    buckets = 4096,
  ) {
    this.head = new Int32Array(buckets).fill(-1);
    this.next = new Int32Array(capacity);
    this.mask = buckets - 1;
  }

  private bucket(cx: number, cz: number): number {
    return (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & this.mask;
  }

  clear(): void {
    this.head.fill(-1);
  }

  insert(i: number, x: number, z: number): void {
    if (i >= this.next.length) {
      const grown = new Int32Array(Math.max(i + 1, this.next.length * 2));
      grown.set(this.next);
      this.next = grown;
    }
    const b = this.bucket(Math.floor(x / this.cell), Math.floor(z / this.cell));
    this.next[i] = this.head[b]!;
    this.head[b] = i;
  }

  /**
   * Kaller `fn` for alle i rutene som dekker sirkelen. Noen kan ligge
   * utenfor sirkelen (eller i en annen rute med samme nøkkel): sjekk
   * avstanden selv.
   */
  query(x: number, z: number, r: number, fn: (i: number) => void): void {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c);
    const x1 = Math.floor((x + r) / c);
    const z0 = Math.floor((z - r) / c);
    const z1 = Math.floor((z + r) / c);
    // Store sirkler kan dekke samme bøtte flere ganger: hopp over dem vi har sett
    const many = (x1 - x0 + 1) * (z1 - z0 + 1) > 1;
    const seen = many ? new Set<number>() : null;
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const b = this.bucket(cx, cz);
        if (seen) {
          if (seen.has(b)) continue;
          seen.add(b);
        }
        for (let i = this.head[b]!; i !== -1; i = this.next[i]!) fn(i);
      }
    }
  }
}

/**
 * Overlevelses-modus: hvor mye som kommer, og hva, etter `t` sekunder.
 * Det starter rolig, og blir tettere og farligere for hvert minutt.
 */
export const SURVIVAL = tune('waves', 'SURVIVAL', {
  /** Monstre per sekund ved start, økning per minutt, og høyest. */
  rateStart: 1.2,
  ratePerMinute: 1.9,
  rateMax: 16,
  /** Hvor mange som kan være ute samtidig ved start, og økning per minutt. */
  aliveStart: 40,
  alivePerMinute: 90,
  /** Monstrene tåler så mye mer per minutt (andel). */
  hpPerMinute: 0.32,
  /** Og biter så mye hardere per minutt (andel). */
  damagePerMinute: 0.08,
  /** Hvor langt unna deg de kommer: minst og lengst (m). */
  ringMin: 26,
  ringMax: 36,
  /** Aldri lenger ut enn dette fra midten av kartet (m). */
  worldRadius: 136,
  /** En flokk edderkopper fra én kant, så ofte (s), og første gang. */
  rushEvery: 70,
  rushFirst: 55,
  /** Et troll som sjefsmonster, så ofte (s), og første gang. */
  trollEvery: 120,
  trollFirst: 150,
} as const);

export interface Wave {
  /** Nye monstre per sekund. */
  rate: number;
  /** Flest som kan være ute samtidig. */
  maxAlive: number;
  /** Hvor mye mer liv de har (1 = vanlig). */
  hp: number;
  /** Hvor mye hardere de biter (1 = vanlig). */
  damage: number;
  /** Vekter for hvilken type som kommer. */
  mix: Record<SwarmKind, number>;
}

function smooth(a: number, b: number, x: number): number {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/** Bølgen etter `t` sekunder, med høyst `cap` monstre ute (fra grafikkinnstillingen). */
export function waveAt(t: number, cap: number): Wave {
  const min = Math.max(0, t) / 60;
  return {
    rate: Math.min(SURVIVAL.rateMax, SURVIVAL.rateStart + SURVIVAL.ratePerMinute * min),
    maxAlive: Math.min(cap, Math.round(SURVIVAL.aliveStart + SURVIVAL.alivePerMinute * min)),
    hp: 1 + SURVIVAL.hpPerMinute * min,
    damage: 1 + SURVIVAL.damagePerMinute * min,
    mix: {
      slimeling: 1,
      spiderling: 0.15 + smooth(20, 100, t) * 0.75,
      beetle: smooth(90, 220, t) * 0.55,
    },
  };
}

/** Trekker en type etter vektene. */
export function pickKind(mix: Record<SwarmKind, number>, r: number): SwarmKind {
  let total = 0;
  for (const k of SWARM_KIND_LIST) total += Math.max(0, mix[k]);
  let x = r * total;
  for (const k of SWARM_KIND_LIST) {
    x -= Math.max(0, mix[k]);
    if (x < 0) return k;
  }
  return 'slimeling';
}

/**
 * Et sted på en ring rundt magikeren der et monster kan dukke opp.
 * `ok` sier nei til trær, vann og hus. `dir` (radianer) gir en flokk fra
 * én kant: da holder vi oss innenfor ±`spread`.
 */
export function ringSpot(
  rng: Rng,
  player: { x: number; z: number },
  ok: (x: number, z: number) => boolean,
  dir?: number,
  spread = 0.5,
  tries = 12,
): { x: number; z: number } | null {
  for (let i = 0; i < tries; i++) {
    const a = dir === undefined ? rng() * Math.PI * 2 : dir + (rng() * 2 - 1) * spread;
    const r = SURVIVAL.ringMin + rng() * (SURVIVAL.ringMax - SURVIVAL.ringMin);
    const x = player.x + Math.cos(a) * r;
    const z = player.z + Math.sin(a) * r;
    if (Math.hypot(x, z) > SURVIVAL.worldRadius) continue;
    if (!ok(x, z)) continue;
    return { x, z };
  }
  return null;
}

/**
 * Hvor langt en stråle (fra `o` i retning `d`, lengde 1) går før den
 * treffer kula, eller null innen `max`. Starter den inni, gir den 0.
 */
export function rayHitsSphere(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  max: number,
  cx: number, cy: number, cz: number,
  r: number,
): number | null {
  const px = ox - cx;
  const py = oy - cy;
  const pz = oz - cz;
  const c = px * px + py * py + pz * pz - r * r;
  if (c <= 0) return 0;
  const b = px * dx + py * dy + pz * dz;
  if (b >= 0) return null;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t <= max ? t : null;
}

/** Klokka i overlevelses-modus: «3:07». */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
