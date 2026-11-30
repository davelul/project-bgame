/**
 * Tallene og reglene for The Spider, den andre sjefen i skogen: en stor,
 * lodden edderkopp med lysende sopper på ryggen. Ingen grafikk her, så det
 * kan testes. Skaden er en andel av magikerens maks liv, som hos Slimkongen.
 */
import { tune } from '../balance/tune';

export const SPIDER_BOSS = tune('bosses', 'SPIDER_BOSS', {
  /** Hvor stor hun er for treff fra smell (m fra midten), og hvor høyt kroppen henger over bakken (m). */
  radius: 2,
  height: 1.9,
  /** Hvor langt ut beina når (m fra midten). */
  legReach: 3.6,

  /** Fart når hun går mot deg (m/s): vanlig og sint. Du går 4,6 og løper 8,2. */
  walk: 2.6,
  walkRage: 4.2,
  /** Hvor fort hun snur seg (rad/s). */
  turn: 2.2,
  /** Hun liker å holde seg et stykke unna (m) og skyte; kommer du nærmere, biter hun. */
  keepAway: 7,

  /** Bitt foran: hvor nær du må stå (m fra midten av henne) før hun går til angrep, og hvor langt kjevene når fra munnen etter utfallet (m). */
  biteRange: 4.8,
  biteReach: 2.1,
  /** Bittet: skade (andel av maks liv), tid hun reiser seg før utfallet og tid mellom bitt (s). */
  biteDamage: 0.14,
  biteWindup: 0.55,
  biteEvery: 1.8,
  /** Hvor fort hun kaster seg fram når hun biter (m/s). */
  biteLunge: 10,
  /** Hvor hardt bittet dytter deg bort (m/s). */
  biteKnock: 9,
  /** Beinstikk når du står ved siden av eller bak henne: hvor nær du må være (m fra midten) og hvor stort treffet er (radius, m). */
  stabRange: 5.6,
  stabRadius: 1.2,
  /** Stikket: skade (andel av maks liv), tid beinet løftes og tid mellom stikk (s). */
  stabDamage: 0.1,
  stabWindup: 0.6,
  stabEvery: 2.2,
  /** Hvor hardt stikket dytter deg (m/s). */
  stabKnock: 6,
  /** Nærkampangrepene kommer så mye oftere når hun er sint (gange). */
  meleeRage: 0.75,

  /** Tid mellom angrepene (s): vanlig og sint. */
  attackEvery: 3.4,
  attackEveryRage: 2.3,

  /** Nettvolley: antall nett (vanlig og sint), tid hun lader, flytid og hvor spredt de lander rundt deg (m). */
  volleyCount: 7,
  volleyCountRage: 11,
  volleyWindup: 0.8,
  volleyFlight: 1.15,
  volleySpread: 9,
  /** Hvor stort nettet på bakken er (radius, m). */
  webRadius: 1.5,
  /** Går du inn i et nett (eller det lander på deg), sitter du fast: antall trykk på bevegelsestastene for å rive deg løs, og hvor lenge (s) du ikke setter deg fast på nytt etterpå. */
  webBreak: 6,
  webGrace: 1,
  /** Flest nett på bakken samtidig (de eldste forsvinner). Ild brenner dem bort. */
  webMax: 70,

  /** Eggsekker: antall per gang (vanlig og sint), flest ute samtidig, liv, og tid før de klekkes (s). */
  eggCount: 3,
  eggCountRage: 4,
  eggMax: 8,
  eggHp: 140,
  eggHatch: 8,
  /** Små edderkopper som kryper ut av hver sekk. */
  eggBrood: 7,
  /** Hvor langt fra henne sekkene lander (m), minst og lengst. */
  eggThrowMin: 4,
  eggThrowMax: 9,

  /** Giftsprut: hvor langt den når (m), halve vinkelen på kjeglen (rad), tid hun lader og tid hun spruter (s). */
  venomRange: 11,
  venomAngle: 0.5,
  venomWindup: 0.85,
  venomSpray: 1,
  /** Giften: skade per sekund (andel av maks liv) og hvor lenge den varer (s). */
  venomDps: 0.045,
  venomTime: 4,

  /** Under denne andelen av livet blir hun sint (fase to), og hvor lang tid fargen bruker (s). */
  rageAt: 0.5,
  rageBlend: 1.5,
  /** Nettveggene i fase to: radius på ringen rundt deg (m), antall vegger, åpninger, høyde (m), liv og hvor lenge de står (s). */
  wallRadius: 12,
  wallCount: 12,
  wallGaps: 3,
  wallHeight: 3.4,
  wallHp: 160,
  wallLife: 20,
  /** Tid mellom hver gang hun spinner nye vegger (s). */
  wallEvery: 18,

  /** Å komme borti beina hennes: skade og hvor ofte (s). */
  touchDamage: 0.06,
  touchEvery: 1,
} as const);

export type SpiderAttack = 'volley' | 'eggs' | 'venom';

/**
 * Neste angrep. Giftsprut bare når du er innenfor rekkevidden, egg bare når
 * det er plass til flere. Ellers nett.
 */
export function pickSpiderAttack(rng: () => number, dist: number, eggsAlive: number, last: SpiderAttack | null): SpiderAttack {
  const options: { a: SpiderAttack; w: number }[] = [{ a: 'volley', w: 1 }];
  if (eggsAlive < SPIDER_BOSS.eggMax) options.push({ a: 'eggs', w: eggsAlive === 0 ? 0.9 : 0.5 });
  if (dist <= SPIDER_BOSS.venomRange * 0.9) options.push({ a: 'venom', w: 1.1 });
  // Ikke samme angrep to ganger på rad hvis det finnes noe annet
  const pool = options.length > 1 ? options.filter((o) => o.a !== last) : options;
  const total = pool.reduce((s, o) => s + o.w, 0);
  let r = rng() * total;
  for (const o of pool) {
    r -= o.w;
    if (r <= 0) return o.a;
  }
  return pool[pool.length - 1]!.a;
}

/**
 * Hvor nettene i en volley lander: det første rett på deg, resten spredt
 * rundt deg (tettere inn mot deg), og ikke for nær hverandre.
 */
export function volleyTargets(rng: () => number, px: number, pz: number, n: number, spread = SPIDER_BOSS.volleySpread): { x: number; z: number }[] {
  const out = [{ x: px, z: pz }];
  const minGap = SPIDER_BOSS.webRadius * 1.3;
  for (let i = 1; i < n; i++) {
    let best = { x: px, z: pz };
    for (let tries = 0; tries < 12; tries++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * spread;
      const p = { x: px + Math.cos(a) * r, z: pz + Math.sin(a) * r };
      best = p;
      if (out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= minGap)) break;
    }
    out.push(best);
  }
  return out;
}

/** Er (dx, dz) fra munnen innenfor giftkjeglen som peker i retning `yaw` (atan2(x, z))? */
export function inVenomCone(dx: number, dz: number, yaw: number, range = SPIDER_BOSS.venomRange, angle = SPIDER_BOSS.venomAngle): boolean {
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  if (d < 0.5) return true;
  let a = Math.atan2(dx, dz) - yaw;
  a = Math.atan2(Math.sin(a), Math.cos(a));
  // Litt bredere helt inntil munnen (magikeren har en kropp)
  return Math.abs(a) <= angle + Math.atan2(0.4, d);
}

/**
 * Nettveggene i fase to: en ring av vegger rundt (cx, cz), med `gaps`
 * åpninger spredt rundt, så du alltid kan komme deg ut (eller brenne deg ut).
 * Hver vegg går fra vinkel `a0` til `a1`.
 */
export function wallRing(rng: () => number, count = SPIDER_BOSS.wallCount, gaps = SPIDER_BOSS.wallGaps): { a0: number; a1: number }[] {
  const step = (Math.PI * 2) / count;
  const start = rng() * Math.PI * 2;
  // Åpningene: jevnt fordelt, med litt tilfeldighet
  const open = new Set<number>();
  const g = Math.max(1, Math.min(count - 1, gaps));
  for (let i = 0; i < g; i++) open.add(Math.floor((i / g) * count + rng() * (count / g) * 0.5) % count);
  const out: { a0: number; a1: number }[] = [];
  for (let i = 0; i < count; i++) {
    if (open.has(i)) continue;
    out.push({ a0: start + i * step, a1: start + (i + 1) * step });
  }
  return out;
}

/** Avstand fra punktet (px, pz) til linjestykket fra (ax, az) til (bx, bz). */
export function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/**
 * Kneet i et bein med to ledd (lår `a`, legg `b`) fra hofta `h` til foten
 * `f`, bøyd i retning `bend` (bør peke opp og ut). Gir kneets posisjon.
 */
export function kneeAt(
  h: { x: number; y: number; z: number },
  f: { x: number; y: number; z: number },
  a: number,
  b: number,
  bend: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  let dx = f.x - h.x;
  let dy = f.y - h.y;
  let dz = f.z - h.z;
  let d = Math.hypot(dx, dy, dz);
  if (d < 1e-6) return { x: h.x + bend.x * a, y: h.y + bend.y * a, z: h.z + bend.z * a };
  dx /= d;
  dy /= d;
  dz /= d;
  d = Math.min(d, (a + b) * 0.999);
  const along = (a * a - b * b + d * d) / (2 * d);
  const up = Math.sqrt(Math.max(0, a * a - along * along));
  // Bøyeretningen, rett på beinet
  const dot = bend.x * dx + bend.y * dy + bend.z * dz;
  let px = bend.x - dx * dot;
  let py = bend.y - dy * dot;
  let pz = bend.z - dz * dot;
  const pl = Math.hypot(px, py, pz) || 1;
  px /= pl;
  py /= pl;
  pz /= pl;
  return { x: h.x + dx * along + px * up, y: h.y + dy * along + py * up, z: h.z + dz * along + pz * up };
}
