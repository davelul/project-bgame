/**
 * Felles regler for monstrene: hva de gjør (vandre, jage, angripe), hvor
 * mye magien skader dem, hvor de dukker opp, og slimets størrelser.
 * Ren matematikk, så den kan testes.
 */
import type { Rng } from '../core/random';
import { tune } from '../balance/tune';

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

export const SLIME: Record<SlimeSize, SlimeSpec> = tune('monsters', 'SLIME', {
  2: { radius: 0.85, hp: 170, bite: 12, hop: 7, hopEvery: 1.1 },
  1: { radius: 0.55, hp: 80, bite: 7, hop: 6.4, hopEvery: 0.8 },
  0: { radius: 0.34, hp: 34, bite: 4, hop: 5.8, hopEvery: 0.55 },
});

export const SLIME_SENSES: Senses = tune('monsters', 'SLIME_SENSES', { notice: 15, giveUp: 26, reach: 0.35 });

export const MONSTERS = tune('monsters', 'MONSTERS', {
  /** Så mange store slim kan være ute samtidig. */
  maxSlimes: 5,
  /** Monstre dukker opp så langt unna magikeren (m)… */
  spawnMin: 24,
  /** …men ikke lenger unna enn dette… */
  spawnMax: 46,
  /** …og aldri oppe i åsene ytterst (m fra midten av kartet). */
  worldRadius: 128,
  /** Tid mellom hver gang et nytt monster dukker opp (s). */
  spawnEvery: 18,
  /** Tid mellom to angrep fra samme monster (s). */
  attackCooldown: 1.1,
  /** Skade per sekund når et monster står i flammene. */
  burn: 14,
  /** Hvor hardt du dyttes bakover når et monster treffer deg (m/s). */
  knock: 6,
  /** Så mange troll kan være ute samtidig. */
  maxTrolls: 2,
  /** Sjansen for at et nytt monster er et troll. */
  trollChance: 0.25,
  /** Så mange edderkopper kan være ute samtidig, og sjansen for at et nytt monster er edderkopper. */
  maxSpiders: 4,
  spiderChance: 0.3,
  /**
   * Hvor mye «trussel» som kan være ute samtidig, til sammen for alle
   * slags monstre (se `threatOf`). Nye monstre dukker ikke opp før noen er
   * slått eller har gått bort.
   */
  maxThreat: 6,
  /** Monstre som ikke jager deg og er så langt unna (m), forsvinner stille. */
  despawnDistance: 85,
} as const);

/** Hvor farlig hvert monster teller: et troll er like mye som to store slim. */
export function threatOf(kind: 'slime' | 'troll' | 'spider', size: SlimeSize = 2): number {
  if (kind === 'troll') return 2;
  if (kind === 'spider') return 1;
  return size === 2 ? 1 : size === 1 ? 0.5 : 0.25;
}

/** Er det plass til et nytt monster som teller `add`, når `now` allerede er ute? */
export function roomFor(now: number, add: number): boolean {
  return now + add <= MONSTERS.maxThreat + 1e-9;
}

/**
 * Skogtrollet: stort, tregt og seigt, og slår hardt med klubba. Det
 * løfter klubba en god stund før det slår, så du rekker å komme deg unna.
 */
export const TROLL = tune('monsters', 'TROLL', {
  /** Kroppen er en kapsel: radius og halv høyde på midtstykket (m). Hele trollet er 3 m høyt. */
  radius: 0.75,
  halfHeight: 0.75,
  hp: 700,
  /** Skade når klubba treffer deg. */
  smash: 28,
  /** Hvor hardt du dyttes bort av slaget (m/s). */
  knock: 11,
  /** Fart når det vandrer og når det jager (m/s). Du går fortere (4.6). */
  walk: 1.2,
  run: 3.3,
  /** Hvor fort det snur seg (rad/s), og mens det løfter klubba. */
  turn: 2.8,
  aimTurn: 1.1,
  /** Tiden fra det løfter klubba til den treffer (s). */
  windup: 0.8,
  /** Tiden det står etter slaget (s). */
  recover: 0.9,
  /** Tid mellom to slag (s). */
  cooldown: 2.4,
  /** Hvor langt slaget når fra trollets kant (m). */
  slamReach: 2.1,
  /** Skade fra kuttet: ett kutt er ikke nok. */
  cutDamage: 110,
  /** Hvor mye av dyttet fra smell trollet tar imot (det er tungt). */
  pushResist: 0.35,
} as const);

export const TROLL_SENSES: Senses = tune('monsters', 'TROLL_SENSES', { notice: 18, giveUp: 32, reach: 1.3 });

/**
 * Leshy, skogvokteren: tre meter bark og mose med hjortehodeskalle. Tung og
 * treg når han går, og et stormløp med geviret senket når du er langt unna.
 * Han har ingen angrep ennå, så foreløpig finnes han bare i sandkassen
 * (testpanelet, F9): han følger etter deg og blir stående og se på deg.
 */
export const LESHY = tune('monsters', 'LESHY', {
  /** Kroppen er en kapsel: radius og halv høyde på midtstykket (m). Han er 3 m høy. */
  radius: 0.6,
  halfHeight: 0.9,
  /** Foreløpig liv (til angrepene og rollen hans er bestemt). */
  hp: 1100,
  /** Fart når han går, og når han stormer (m/s). Skrittene følger farten, så føttene sklir ikke. */
  walk: 0.85,
  run: 2.5,
  /** Er du lenger unna enn dette (m), stormer han. Han går igjen når han er nærmere enn `calmAt`. */
  chargeFrom: 11,
  calmAt: 5,
  /** Hvor fort han snur seg (rad/s). Tregt: han er tung. */
  turn: 1.7,
  /** Hvor mye av dyttet fra smell han tar imot. */
  pushResist: 0.3,
} as const);

/** Han ser deg på lang avstand, og stopper et par meter unna. */
export const LESHY_SENSES: Senses = tune('monsters', 'LESHY_SENSES', { notice: 26, giveUp: 45, reach: 2.2 });

/**
 * Storeteren («Glutton», arbeidsnavn): tre meter råttent flesk med gevir og en
 * munn tvers over magen. Vagger sakte og bredbeint, og lunter etter deg når
 * du er langt unna. Den har ingen angrep ennå, så foreløpig finnes den bare i
 * sandkassen (testpanelet, F9): den følger etter deg og blir stående og sikle.
 */
export const GLUTTON = tune('monsters', 'GLUTTON', {
  /** Kroppen er en kapsel: radius og halv høyde på midtstykket (m). Den er 3 m høy og nesten like bred. */
  radius: 0.75,
  halfHeight: 0.75,
  /** Foreløpig liv (til angrepene og rollen er bestemt). */
  hp: 1350,
  /** Fart når den vagger, og når den lunter (m/s). Skrittene følger farten, så føttene sklir ikke. */
  walk: 0.55,
  run: 1.45,
  /** Er du lenger unna enn dette (m), lunter den. Den vagger igjen når den er nærmere enn `calmAt`. */
  chargeFrom: 10,
  calmAt: 5,
  /** Hvor fort den snur seg (rad/s). Tregt: den er tung. */
  turn: 1.4,
  /** Hvor mye av dyttet fra smell den tar imot. */
  pushResist: 0.25,
} as const);

/** Den ser deg på lang avstand, og stopper et par meter unna. */
export const GLUTTON_SENSES: Senses = tune('monsters', 'GLUTTON_SENSES', { notice: 26, giveUp: 45, reach: 2.2 });

/**
 * Ulven: en stor gråsvart ulv med runehalsbånd og et sverd i kjeften. Langt
 * unna traver den etter deg. Når den kommer nær, senker den seg i jaktstilling
 * og lister seg det siste stykket med blikket låst på deg. Den har ingen
 * angrep ennå, så foreløpig finnes den bare i sandkassen (testpanelet, F9).
 */
export const WOLF = tune('monsters', 'WOLF', {
  /** Hvor stor den er i forhold til modellen (som er 1,1 m over skuldrene). */
  size: 0.9,
  /** Kroppen er en kapsel: radius og halv høyde på midtstykket (m). */
  radius: 0.42,
  halfHeight: 0.2,
  /** Foreløpig liv (til angrepene og rollen er bestemt). */
  hp: 600,
  /** Fart når den lister seg på jakt, og når den traver (m/s). Skrittene følger farten, så potene sklir ikke. */
  stalk: 0.33,
  trot: 3.1,
  /** Er du lenger unna enn dette (m), traver den. Den lister seg igjen når den er nærmere enn `stalkAt`. */
  trotFrom: 13,
  stalkAt: 8,
  /** Hvor fort den snur seg (rad/s). */
  turn: 2.6,
  /** Hvor mye av dyttet fra smell den tar imot. */
  pushResist: 0.7,
} as const);

/** Den ser deg på lang avstand, og blir stående et par meter unna og stirre. */
export const WOLF_SENSES: Senses = tune('monsters', 'WOLF_SENSES', { notice: 30, giveUp: 50, reach: 3 });

/** Treffer slaget? `dist` = avstand fra trollets kant til deg, `facing` = cos til vinkelen mellom blikket og deg. */
export function slamHits(dist: number, facing: number): boolean {
  return dist <= TROLL.slamReach && facing > 0.25;
}

/**
 * Velger en retning rundt hindringer. Prøver rett mot målet først, så
 * litt til siden (helst den siden det valgte sist), så mer. `blocked(a)`
 * sier om det står noe i veien i retning `a` (radianer). Gir null hvis
 * alt er sperret.
 */
export function steer(want: number, side: 1 | -1, blocked: (a: number) => boolean): number | null {
  if (!blocked(want)) return want;
  for (const off of [0.6, 1.2, 1.8, 2.4]) {
    for (const s of [side, -side]) {
      const a = want + off * s;
      if (!blocked(a)) return a;
    }
  }
  return null;
}

/** Snur vinkelen `from` mot `to`, men høyst `max` radianer. */
export function turnToward(from: number, to: number, max: number): number {
  let d = to - from;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return from + Math.max(-max, Math.min(max, d));
}

/** Hva et slim deler seg i når det dør: to mindre, eller ingenting. */
export function splitInto(size: SlimeSize): SlimeSize[] {
  if (size === 2) return [1, 1];
  if (size === 1) return [0, 0];
  return [];
}

/**
 * Et sted et monster kan dukke opp: et stykke unna magikeren (så det ikke
 * popper opp foran nesa på deg), men ikke for langt unna, og inne i skogen
 * (ikke oppe i åsene). `ok` sier om stedet er lov (ikke i vann, ikke i et
 * hus). Gir null hvis ingen plass ble funnet.
 */
export function pickSpawn(rng: Rng, player: Vec3, ok: (x: number, z: number) => boolean, tries = 30): { x: number; z: number } | null {
  for (let i = 0; i < tries; i++) {
    const a = rng() * Math.PI * 2;
    const r = MONSTERS.spawnMin + Math.sqrt(rng()) * (MONSTERS.spawnMax - MONSTERS.spawnMin);
    const x = player.x + Math.cos(a) * r;
    const z = player.z + Math.sin(a) * r;
    if (Math.hypot(x, z) > MONSTERS.worldRadius) continue;
    if (!ok(x, z)) continue;
    return { x, z };
  }
  return null;
}

/**
 * Edderkoppen: liten, rask og spretten. Den klatrer opp vegger, steiner og
 * trær, kan sitte på lur oppe i en stamme, og hopper på deg fra flere
 * meters hold. Lite liv, så den dør av et godt treff.
 */
export const SPIDER = tune('monsters', 'SPIDER', {
  /** Kroppen er en kule (m). Med beina er den nesten to meter bred. */
  radius: 0.42,
  hp: 100,
  bite: 8,
  /** Fart når den løper etter deg (raskere enn du går, tregere enn du løper) og når den vandrer (m/s). */
  run: 6.2,
  walk: 2.6,
  /** Klatrefart opp en vegg (m/s). */
  climb: 3.4,
  /** Hvor sterkt tyngdekraften drar i den (1 = vanlig). */
  gravityScale: 1.4,
  /** Hopper på deg fra så langt unna (m)… */
  pounceMin: 2.2,
  pounceMax: 7.5,
  /** …med denne farten bortover (m/s). */
  pounceSpeed: 10,
  /** Tiden den dukker seg før hoppet, og tid mellom hoppene (s). */
  crouch: 0.32,
  pounceEvery: 2.6,
  /** Tid mellom to bitt (s). */
  biteEvery: 0.9,
  /** Hvor lenge den ligger død før den forsvinner (s). */
  linger: 1.6,
  /** Høyeste klatring før den gir opp og hopper ned (m over bakken). */
  maxClimb: 6,
} as const);

export const SPIDER_SENSES: Senses = tune('monsters', 'SPIDER_SENSES', { notice: 16, giveUp: 30, reach: 0.3 });

/**
 * Farten et hopp må ha for å lande i `to` fra `from`, med tyngdekraft `g`
 * (m/s², positiv). Flytiden følger avstanden, men et kort hopp er aldri
 * kortere enn `minT` og et langt aldri lenger enn `maxT`.
 */
export function pounceVelocity(from: Vec3, to: Vec3, g: number, speed: number, minT = 0.35, maxT = 0.9): Vec3 {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  const t = Math.max(minT, Math.min(maxT, d / speed));
  return { x: dx / t, y: (to.y - from.y + 0.5 * g * t * t) / t, z: dz / t };
}
