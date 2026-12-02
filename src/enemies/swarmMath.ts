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
  /** Små slimklatter som hopper etter deg. Dør av ett godt Force Blast i starten. */
  slimeling: { radius: 0.36, centre: 0.3, hp: 45, speed: 3.3, accel: 5, damage: 7, hitEvery: 0.9, knock: 1, exp: 3 },
  /** Små, raske edderkopper. Lite liv, kommer ofte i flokk. */
  spiderling: { radius: 0.32, centre: 0.22, hp: 28, speed: 4.7, accel: 8, damage: 5, hitEvery: 0.7, knock: 1.15, exp: 3 },
  /** Biller med tykt skall: trege, men tåler mye. */
  beetle: { radius: 0.5, centre: 0.32, hp: 160, speed: 2.4, accel: 3, damage: 14, hitEvery: 1.2, knock: 0.55, exp: 12 },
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
  biteGap: 0.5,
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
 * Overlevelses-modus: hvor monstrene kommer fra, flokkene og elitene.
 * Hvor mange som kommer og hvor seige de er, står minutt for minutt i `WAVES`.
 */
export const SURVIVAL = tune('waves', 'SURVIVAL', {
  /** Sjansen for at det kommer tre sammen i stedet for én (små klynger). */
  clusterChance: 0.3,
  /** Hvor langt unna deg de kommer: minst og lengst (m). */
  ringMin: 26,
  ringMax: 36,
  /** Aldri lenger ut enn dette fra midten av kartet (m). */
  worldRadius: 136,
  /** En flokk edderkopper fra én kant, så ofte (s), og første gang. */
  rushEvery: 80,
  rushFirst: 150,
  /** Så mange i den første flokken, og så mange flere per minutt ut i runden. */
  rushCount: 6,
  rushPerMinute: 2,
  /** Et troll som elite, så ofte (s), og første gang. */
  trollEvery: 120,
  trollFirst: 210,
  /** Fra dette tidspunktet (s) kommer det også en elite-edderkopp sammen med trollet. */
  spiderEliteFrom: 300,
  /** Elitene tåler så mye mer for hvert minutt etter den første (andel). */
  eliteHpPerMinute: 0.12,
  /** Mens en sjef lever, kommer det bare så stor del av monstrene (andel). */
  bossRate: 0.5,
  /** Så lenge er det helt rolig etter at en sjef er slått (s). */
  calmAfterBoss: 20,
} as const);

/** Én rad i bølgetabellen: slik er det `min` minutter ut i runden. */
export interface WaveRow {
  /** Minutter ut i runden. */
  min: number;
  /** Nye monstre per sekund (i snitt, med klyngene regnet med). */
  rate: number;
  /** Flest som kan være ute samtidig. */
  alive: number;
  /** Hvor mye liv de har (1 = tallene i `SWARM`). */
  hp: number;
  /** Hvor hardt de biter (1 = tallene i `SWARM`). */
  damage: number;
  /** Hvor ofte det kommer edderkoppunger og biller, målt mot slim (slim = 1). */
  spiderling: number;
  beetle: number;
}

/**
 * Bølgetabellen for Skogen, minutt for minutt. Mellom radene glir tallene
 * jevnt fra den ene til den neste, og etter siste rad holder de seg der.
 * Rolig de to første minuttene (bare slim som dør av ett Force Blast), så
 * edderkoppunger, så biller, og skikkelig tøft først etter første sjef.
 */
export const WAVES: WaveRow[] = tune('waves', 'WAVES', [
  { min: 0, rate: 0.7, alive: 18, hp: 1, damage: 1, spiderling: 0, beetle: 0 },
  { min: 1, rate: 1, alive: 30, hp: 1.05, damage: 1, spiderling: 0, beetle: 0 },
  { min: 2, rate: 1.3, alive: 45, hp: 1.12, damage: 1.05, spiderling: 0, beetle: 0 },
  { min: 3, rate: 1.6, alive: 60, hp: 1.25, damage: 1.1, spiderling: 0.5, beetle: 0 },
  { min: 4, rate: 2, alive: 78, hp: 1.37, damage: 1.15, spiderling: 0.7, beetle: 0 },
  { min: 5, rate: 2.4, alive: 95, hp: 1.5, damage: 1.2, spiderling: 0.7, beetle: 0 },
  { min: 6, rate: 2.8, alive: 112, hp: 1.7, damage: 1.25, spiderling: 0.7, beetle: 0.25 },
  { min: 7, rate: 3.2, alive: 130, hp: 1.9, damage: 1.3, spiderling: 0.7, beetle: 0.45 },
  { min: 10, rate: 4.5, alive: 170, hp: 2.6, damage: 1.5, spiderling: 0.7, beetle: 0.45 },
  { min: 14, rate: 6.1, alive: 215, hp: 3.8, damage: 1.8, spiderling: 0.75, beetle: 0.5 },
  { min: 20, rate: 8, alive: 260, hp: 6, damage: 2.2, spiderling: 0.8, beetle: 0.55 },
]);

export interface Wave {
  /** Nye monstre per sekund (i snitt). */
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

/** Bølgen etter `t` sekunder, med høyst `cap` monstre ute (fra grafikkinnstillingen). */
export function waveAt(t: number, cap: number, rows: readonly WaveRow[] = WAVES): Wave {
  const min = Math.max(0, t) / 60;
  let a = rows[0]!;
  let b = a;
  for (const r of rows) {
    b = r;
    if (r.min >= min) break;
    a = r;
  }
  const span = b.min - a.min;
  const k = span > 0 ? Math.min(1, Math.max(0, (min - a.min) / span)) : 0;
  const mid = (x: number, y: number) => x + (y - x) * k;
  return {
    rate: mid(a.rate, b.rate),
    maxAlive: Math.min(cap, Math.round(mid(a.alive, b.alive))),
    hp: mid(a.hp, b.hp),
    damage: mid(a.damage, b.damage),
    mix: { slimeling: 1, spiderling: mid(a.spiderling, b.spiderling), beetle: mid(a.beetle, b.beetle) },
  };
}

/** Hvor mange monstre en klynge er i snitt (én, eller tre med sjansen `clusterChance`). */
export function clusterSize(): number {
  return 1 + SURVIVAL.clusterChance * 2;
}

/** Så mange edderkoppunger er det i flokken som kommer `t` sekunder ut i runden. */
export function rushSize(t: number): number {
  return Math.round(SURVIVAL.rushCount + (SURVIVAL.rushPerMinute * Math.max(0, t)) / 60);
}

/** Hvor mye mer liv en elite har `t` sekunder ut i runden (1 for den første). */
export function eliteHpScale(t: number): number {
  return 1 + (SURVIVAL.eliteHpPerMinute * Math.max(0, t - SURVIVAL.trollFirst)) / 60;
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
