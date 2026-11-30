/**
 * Tallene og reglene for The Troll, sluttsjefen i skogen: et eldgammelt
 * fjelltroll av stein og mose med en hel furu som klubbe. Ingen grafikk
 * her, så det kan testes. Skaden er en andel av magikerens maks liv, som hos
 * de andre sjefene.
 */
import { tune } from '../balance/tune';

export const TROLL_BOSS = tune('bosses', 'TROLL_BOSS', {
  /** Hvor stor han er for treff fra smell (m fra midten), og hvor høyt midten av ham er over bakken (m). */
  radius: 2.6,
  centreY: 3.6,

  /** Fart når han går mot deg (m/s): vanlig og i fase to. Du går 4,6 og løper 8,2. */
  walk: 2.9,
  walkRage: 4.3,
  /** Hvor fort han snur seg (rad/s): vanlig og i fase to. */
  turn: 1.5,
  turnRage: 2.1,
  /** Innenfor denne avstanden (m fra midten) slåss han i nærkamp i stedet for å kaste ting. */
  meleeRange: 8,

  /** Tid mellom angrepene på avstand (s): vanlig og i fase to. */
  attackEvery: 3.3,
  attackEveryRage: 2.2,
  /** Tid mellom slagene i nærkamp (s): vanlig og i fase to. */
  meleeEvery: 1.3,
  meleeEveryRage: 0.8,

  /** Klubbeslaget: tid han løfter furua (vanlig og i fase to), hvor langt foran ham den treffer (m), og hvor stort treffet er (radius, m). */
  slamWindup: 1.05,
  slamWindupRage: 0.75,
  slamReach: 5.2,
  slamRadius: 3,
  /** Treffet: skade (andel av maks liv) og hvor hardt det dytter deg (m/s). */
  slamDamage: 0.22,
  slamKnock: 12,
  /** Sjokkbølgen fra slaget: fart (m/s), hvor langt den går (m), hvor tykk den er (m) og skade. Hopp over den! */
  waveSpeed: 13,
  waveMax: 32,
  waveWidth: 0.9,
  waveDamage: 0.12,
  /** Hvor høyt over bakken du må være for å hoppe over en bølge (m). */
  waveClear: 0.4,

  /** Feiende slag med furua: tid han drar den bakover, rekkevidde (m fra midten) og halve vinkelen foran ham som treffes (rad). */
  swipeWindup: 0.7,
  swipeRange: 8.5,
  swipeAngle: 1.25,
  /** Slaget: skade (andel av maks liv) og hvor hardt det slenger deg til siden (m/s). */
  swipeDamage: 0.16,
  swipeKnock: 16,

  /** Grepet: hvor nær du må være foran ham (m fra midten), tid før hånda lukkes og tid mellom hver gang han prøver (s). */
  grabRange: 6,
  grabWindup: 0.6,
  grabEvery: 9,
  /** Han klemmer deg (skade per sekund, andel av maks liv) og kaster deg etter så lang tid (s). */
  holdDps: 0.07,
  holdTime: 1.8,
  /** Antall trykk på bevegelsestastene for å vri deg løs. */
  grabBreak: 8,
  /** Kastet: fart bortover og oppover (m/s), og skaden (andel av maks liv). */
  throwSpeed: 15,
  throwUp: 8,
  throwDamage: 0.08,

  /** Kampestein: tid han river den opp, flytid, hvor stor den er (radius, m) og antall (vanlig og i fase to). */
  boulderWindup: 1,
  boulderFlight: 1.1,
  boulderRadius: 1.1,
  boulderCount: 1,
  boulderCountRage: 2,
  /** Når den lander, ruller den mot deg: fart (m/s), hvor langt (m) og skade (andel av maks liv). */
  boulderRoll: 9,
  boulderRollDist: 24,
  boulderDamage: 0.18,

  /** Treet: tid han river det opp, flytid, lengde (m) og hvor tykk stammen er (radius, m). */
  treeWindup: 1.2,
  treeFlight: 1,
  treeLength: 9,
  treeRadius: 0.45,
  /** Stammen ruller mot deg: fart (m/s), hvor langt (m) og skade (andel av maks liv). Hopp over den! */
  treeRoll: 8.5,
  treeRollDist: 26,
  treeDamage: 0.15,

  /** Stamp: tid han løfter foten, og antall linjer med steinpigger (vanlig og i fase to). */
  stompWindup: 0.8,
  stompLines: 1,
  stompLinesRage: 3,
  /** Vinkelen mellom linjene i fase to (rad). */
  stompSpread: 0.38,
  /** Piggene: antall i en linje, avstand mellom dem (m) og tid mellom hver (s). */
  spikeCount: 16,
  spikeGap: 1.35,
  spikeEvery: 0.05,
  /** Tid bakken sprekker før en pigg skyter opp (varsel), høyde (m), hvor nær du må være for å bli truffet (m), og hvor lenge den står (s). */
  spikeWarn: 0.45,
  spikeHeight: 2.4,
  spikeRadius: 0.9,
  spikeLife: 1.5,
  /** Skade fra en pigg (andel av maks liv). */
  spikeDamage: 0.16,

  /** Brølet: hvor lenge det varer (s), og antall små troll som våkner (vanlig og i fase to). */
  roarTime: 1.7,
  roarCount: 2,
  roarCountRage: 3,
  /** Flest små troll ute samtidig, og tid mellom hver gang han kan brøle (s). */
  roarMax: 5,
  roarEvery: 24,

  /** Under denne andelen av livet blir han en steinkjempe (fase to), og hvor lang tid forvandlingen tar (s). */
  rageAt: 0.5,
  rageBlend: 2.2,
  /** Jordskjelv fra hvert skritt i fase to: hvor langt bølgen går (m) og skade (andel av maks liv). */
  quakeMax: 9,
  quakeDamage: 0.05,

  /** Å komme borti ham: skade og hvor ofte (s). */
  touchDamage: 0.08,
  touchEvery: 1,
} as const);

export type TrollAttack = 'boulder' | 'tree' | 'stomp' | 'roar' | 'slam';
export type TrollMelee = 'slam' | 'swipe' | 'grab' | 'stomp';

/**
 * Neste angrep på avstand. Brøl bare når det er plass til flere små troll
 * og brølet er klart. Ikke samme angrep to ganger på rad hvis det finnes
 * noe annet.
 */
export function pickTrollAttack(rng: () => number, dist: number, roarReady: boolean, last: TrollAttack | null): TrollAttack {
  const options: { a: TrollAttack; w: number }[] = [
    { a: 'boulder', w: 1 },
    { a: 'tree', w: 0.9 },
    { a: 'stomp', w: dist < 22 ? 1 : 0.4 },
    // Klubbeslaget med sjokkbølgen når langt, så det brukes på avstand også
    { a: 'slam', w: dist < 16 ? 0.7 : 0.3 },
  ];
  if (roarReady) options.push({ a: 'roar', w: 1.4 });
  return weighted(rng, options, last);
}

/**
 * Nærkamp: grepet når du står rett foran ham og det er klart, feiende slag
 * når du er på siden, ellers klubbe eller stamp.
 */
export function pickTrollMelee(rng: () => number, dist: number, angle: number, grabReady: boolean, last: TrollMelee | null): TrollMelee {
  const front = Math.abs(angle) < 0.5;
  if (grabReady && front && dist <= TROLL_BOSS.grabRange && rng() < 0.55) return 'grab';
  const options: { a: TrollMelee; w: number }[] = [
    { a: 'swipe', w: front ? 0.8 : 1.6 },
    { a: 'slam', w: front ? 1.2 : 0.5 },
    { a: 'stomp', w: 0.45 },
  ];
  return weighted(rng, options, last);
}

function weighted<T extends string>(rng: () => number, options: { a: T; w: number }[], last: T | null): T {
  const pool = options.length > 1 ? options.filter((o) => o.a !== last) : options;
  const total = pool.reduce((s, o) => s + o.w, 0);
  let r = rng() * total;
  for (const o of pool) {
    r -= o.w;
    if (r <= 0) return o.a;
  }
  return pool[pool.length - 1]!.a;
}

/** Vinkelen fra der han ser (yaw = atan2(x, z)) til punktet (dx, dz), mellom -π og π. */
export function angleTo(dx: number, dz: number, yaw: number): number {
  const a = Math.atan2(dx, dz) - yaw;
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** Treffer det feiende slaget? (dx, dz) er fra midten av ham til deg. */
export function swipeHits(dx: number, dz: number, yaw: number, range: number = TROLL_BOSS.swipeRange, half: number = TROLL_BOSS.swipeAngle): boolean {
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  if (d < 1) return true;
  return Math.abs(angleTo(dx, dz, yaw)) <= half;
}

/**
 * Steinpiggene i en linje fra (x, z) i retning `yaw`: der de skyter opp,
 * og når (s etter at stampet traff).
 */
export function spikeLine(x: number, z: number, yaw: number, n: number = TROLL_BOSS.spikeCount, gap: number = TROLL_BOSS.spikeGap, every: number = TROLL_BOSS.spikeEvery): { x: number; z: number; t: number }[] {
  const out: { x: number; z: number; t: number }[] = [];
  const sx = Math.sin(yaw);
  const sz = Math.cos(yaw);
  for (let i = 0; i < n; i++) {
    const d = 2.6 + i * gap;
    out.push({ x: x + sx * d, z: z + sz * d, t: i * every });
  }
  return out;
}

/**
 * Treffer en rullende stokk deg? Stokken ligger på tvers fra (ax, az) til
 * (bx, bz), har radius `r`, og du er `above` meter over bakken.
 */
export function logHits(px: number, pz: number, above: number, ax: number, az: number, bx: number, bz: number, r: number): boolean {
  // Hopper du høyt nok, går stokken under deg
  if (above > r * 2 - 0.15) return false;
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t)) <= r + 0.4;
}

/**
 * En lav bølge langs bakken: traff den deg mellom `fromR` og `toR` (m fra
 * midten)? Du er trygg hvis du hopper over den.
 */
export function waveHits(dist: number, fromR: number, toR: number, above: number, width: number = TROLL_BOSS.waveWidth, clear: number = TROLL_BOSS.waveClear): boolean {
  if (above > clear) return false;
  return dist >= fromR - width / 2 && dist <= toR + width / 2;
}
