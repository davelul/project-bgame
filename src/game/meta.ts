/**
 * Det som varer mellom rundene: et permanent nivå fra all exp du samler,
 * talentpoeng (ett per nivå) til talenttreet, og boss souls (første gang
 * du slår hver sjef) til sjelealteret med generelle styrker.
 *
 * Bare tall og regler her, så det kan testes. Lagres i nettleseren.
 */
import type { SpellId } from '../magic/spells';
import { tune } from '../balance/tune';

export type Branch = 'kraft' | 'utholdenhet' | 'kunnskap';
export const BRANCHES: readonly { id: Branch; name: string; text: string }[] = [
  { id: 'kraft', name: 'Power', text: 'New attack spells and stronger magic' },
  { id: 'utholdenhet', name: 'Endurance', text: 'Defense, life and a second chance' },
  { id: 'kunnskap', name: 'Knowledge', text: 'More and better level-up cards' },
];

/** Poeng brukt i greina som trengs for hvert trinn. */
export const TIER_COST = tune('talents', 'TIER_COST', [0, 4, 9, 15] as const);

export type TalentId =
  | 'fire'
  | 'cut'
  | 'meteor'
  | 'void'
  | 'eclipse'
  | 'blastArea'
  | 'haste'
  | 'doubleCast'
  | 'archmage'
  | 'shield'
  | 'teleport'
  | 'armor'
  | 'heartSpring'
  | 'luck'
  | 'secondChance'
  | 'reroll'
  | 'prepared'
  | 'banish'
  | 'wideChoice'
  | 'treasure';

export interface TalentDef {
  id: TalentId;
  branch: Branch;
  /** Trinnet i greina (0 = øverst). Hvert trinn krever flere poeng brukt i greina. */
  tier: number;
  name: string;
  /** Tekst for ett nivå (eller hele talentet om det bare har ett). */
  text: string;
  /** Høyeste nivå på talentet. */
  max: number;
  /** Talentet lærer deg denne formelen. */
  spell?: SpellId;
}

/** Hva talentene gir, per nivå (tekstene i talenttreet lages av disse tallene). */
export const TALENT_FX = tune('talents', 'TALENT_FX', {
  /** Blast Power: større smell per nivå (andel). */
  blastArea: 0.05,
  /** Quick Magic: kortere ventetid på alt per nivå (andel). */
  haste: 0.04,
  /** Thick Skin: mindre skade fra alt per nivå (andel). */
  armor: 0.04,
  /** Life Spring: livskuler slippes oftere (andel) og gir mer liv (liv-poeng), per nivå. */
  heartChance: 0.3,
  heartHeal: 5,
  /** Lucky: livskortet dukker opp oftere (andel) og helbreder mer (andel av maks liv), per nivå. */
  luckChance: 0.35,
  luckHeal: 0.1,
  /** Antall kort å velge mellom, uten og med Wide Knowledge. */
  cards: 3,
  wideCards: 4,
  /** Skattekister fra hver sjef, uten og med Treasure Hunter. */
  chests: 1,
  treasureChests: 2,
});

const pct = (x: number) => Math.round(x * 100);

export const TALENTS: readonly TalentDef[] = tune('talents', 'TALENTS', [
  // Kraft
  { id: 'fire', branch: 'kraft', tier: 0, name: 'Fireball', text: 'Fireball can show up on the level-up cards', max: 1, spell: 'fire' },
  { id: 'blastArea', branch: 'kraft', tier: 0, name: 'Blast Power', text: `+${pct(TALENT_FX.blastArea)}% bigger blasts`, max: 5 },
  { id: 'cut', branch: 'kraft', tier: 1, name: 'Cut', text: 'Cut can show up on the level-up cards', max: 1, spell: 'cut' },
  { id: 'haste', branch: 'kraft', tier: 1, name: 'Quick Magic', text: `${pct(TALENT_FX.haste)}% shorter cooldown on all spells`, max: 5 },
  { id: 'meteor', branch: 'kraft', tier: 2, name: 'Meteor', text: 'Meteor can show up on the level-up cards', max: 1, spell: 'meteor' },
  { id: 'doubleCast', branch: 'kraft', tier: 2, name: 'Double Cast', text: 'Force Blast and Fireball fire one extra from the start', max: 1 },
  { id: 'void', branch: 'kraft', tier: 3, name: 'Black Hole', text: 'Black Hole can show up on the level-up cards', max: 1, spell: 'void' },
  { id: 'eclipse', branch: 'kraft', tier: 3, name: 'Eclipse', text: 'Eclipse (ultimate) can show up on the level-up cards', max: 1, spell: 'eclipse' },
  { id: 'archmage', branch: 'kraft', tier: 3, name: 'Archmage', text: 'New spells you learn get a free upgrade', max: 1 },
  // Utholdenhet
  { id: 'shield', branch: 'utholdenhet', tier: 0, name: 'Shield', text: 'Shield can show up on the level-up cards', max: 1, spell: 'shield' },
  { id: 'armor', branch: 'utholdenhet', tier: 0, name: 'Thick Skin', text: `${pct(TALENT_FX.armor)}% less damage from everything`, max: 5 },
  { id: 'teleport', branch: 'utholdenhet', tier: 1, name: 'Teleport', text: 'Teleport can show up on the level-up cards', max: 1, spell: 'teleport' },
  { id: 'heartSpring', branch: 'utholdenhet', tier: 1, name: 'Life Spring', text: `Life orbs drop ${pct(TALENT_FX.heartChance)}% more often and heal ${TALENT_FX.heartHeal} more`, max: 3 },
  { id: 'luck', branch: 'utholdenhet', tier: 2, name: 'Lucky', text: `The Life Potion shows up more often and heals ${pct(TALENT_FX.luckHeal)}% more`, max: 3 },
  { id: 'secondChance', branch: 'utholdenhet', tier: 3, name: 'Second Chance', text: 'Get back up once per run with half your life', max: 1 },
  // Kunnskap
  { id: 'reroll', branch: 'kunnskap', tier: 0, name: 'Reroll', text: 'Draw new cards one more time per run', max: 3 },
  { id: 'prepared', branch: 'kunnskap', tier: 0, name: 'Prepared', text: 'Start the run with one extra level-up card', max: 3 },
  { id: 'banish', branch: 'kunnskap', tier: 1, name: 'Banish', text: 'Remove a card for the rest of the run one more time', max: 3 },
  { id: 'wideChoice', branch: 'kunnskap', tier: 2, name: 'Wide Knowledge', text: `${TALENT_FX.wideCards} cards to choose from instead of ${TALENT_FX.cards}`, max: 1 },
  { id: 'treasure', branch: 'kunnskap', tier: 3, name: 'Treasure Hunter', text: `Bosses drop ${TALENT_FX.treasureChests} treasure chests`, max: 1 },
]);

export type SoulStat = 'hp' | 'damage' | 'speed' | 'magnet' | 'exp';
export interface SoulStatDef {
  id: SoulStat;
  name: string;
  text: string;
  /** Høyeste nivå (prisen er 1, 2, 3 … sjeler per nivå). */
  max: number;
  /** Hva hvert nivå gir (liv-poeng for Vitality, ellers andel). */
  step: number;
}
export const SOUL_STATS: readonly SoulStatDef[] = tune('talents', 'SOUL_STATS', [
  { id: 'hp', name: 'Vitality', text: '+10 max life', max: 5, step: 10 },
  { id: 'damage', name: 'Strength', text: '+4% damage', max: 5, step: 0.04 },
  { id: 'speed', name: 'Swift Feet', text: '+3% speed', max: 5, step: 0.03 },
  { id: 'magnet', name: 'Magnet', text: '+12% exp pickup radius', max: 5, step: 0.12 },
  { id: 'exp', name: 'Wisdom', text: '+5% exp', max: 5, step: 0.05 },
]);

/** Boss souls første gang du slår hver sjef (samme rekkefølge som sjefene). */
// Tekstene følger tallene i balansefila
const SOUL_TEXT: Record<SoulStat, (step: number) => string> = {
  hp: (x) => `+${x} max life`,
  damage: (x) => `+${pct(x)}% damage`,
  speed: (x) => `+${pct(x)}% speed`,
  magnet: (x) => `+${pct(x)}% exp pickup radius`,
  exp: (x) => `+${pct(x)}% exp`,
};
for (const s of SOUL_STATS) s.text = SOUL_TEXT[s.id](s.step);

export const SOULS_FOR_BOSS = tune('talents', 'SOULS_FOR_BOSS', [3, 5, 8] as const);
/** Bumpes når sjefene byttes ut, så «slått før» gjelder de nye sjefene. */
export const BOSS_SET = 2;

/** Gjenstander du får fra sjefene. Lagres for godt, og vises på utstyr-siden. */
export type ItemId = 'slimeCrown' | 'spiderSilk' | 'trollTooth';
export const ITEMS: readonly { id: ItemId; name: string; from: string; text: string }[] = [
  { id: 'slimeCrown', name: "The Slime King's Crown", from: 'The Slime King', text: 'Gives a bonus that will be decided later.' },
  { id: 'spiderSilk', name: "The Spider's Silk", from: 'The Spider', text: 'Gives a bonus that will be decided later.' },
  { id: 'trollTooth', name: "The Troll's Tooth", from: 'The Troll', text: 'Gives a bonus that will be decided later.' },
];

export interface MetaState {
  /** Exp samlet totalt mot neste permanente nivå. */
  exp: number;
  level: number;
  souls: number;
  /** Hvilke sjefer (indeks) du har slått minst én gang. */
  bossesBeaten: number[];
  talents: Partial<Record<TalentId, number>>;
  soulStats: Partial<Record<SoulStat, number>>;
  /** Gjenstander fra sjefene. */
  items: ItemId[];
  /** Hvilket sett med sjefer `bossesBeaten` gjelder. */
  bossSet: number;
}

export function newMeta(): MetaState {
  return { exp: 0, level: 1, souls: 0, bossesBeaten: [], talents: {}, soulStats: {}, items: [], bossSet: BOSS_SET };
}

/** Permanente nivåer: exp til nivå 2, og hvor mye mer for hvert nivå etter det. */
export const META_LEVEL = tune('exp', 'META_LEVEL', {
  /** Exp til nivå 2. */
  base: 120,
  /** Hvor mye mer exp hvert nivå etter det krever. */
  perLevel: 60,
});

/** Exp som trengs fra `level` til neste permanente nivå. */
export function metaExpFor(level: number): number {
  return META_LEVEL.base + META_LEVEL.perLevel * Math.max(0, level - 1);
}

export function talentRank(m: MetaState, id: TalentId): number {
  return m.talents[id] ?? 0;
}

export function pointsSpent(m: MetaState, branch?: Branch): number {
  let n = 0;
  for (const t of TALENTS) if (!branch || t.branch === branch) n += talentRank(m, t.id);
  return n;
}

/** Ett talentpoeng per nivå over 1. */
export function pointsFree(m: MetaState): number {
  return m.level - 1 - pointsSpent(m);
}

export function talentUnlocked(m: MetaState, t: TalentDef): boolean {
  return pointsSpent(m, t.branch) >= (TIER_COST[t.tier] ?? Infinity);
}

export function canLearn(m: MetaState, id: TalentId): boolean {
  const t = TALENTS.find((x) => x.id === id);
  if (!t) return false;
  return pointsFree(m) > 0 && talentRank(m, id) < t.max && talentUnlocked(m, t);
}

export function learnTalent(m: MetaState, id: TalentId): boolean {
  if (!canLearn(m, id)) return false;
  m.talents[id] = talentRank(m, id) + 1;
  return true;
}

/** Gratis nullstilling: alle poengene tilbake. */
export function resetTalents(m: MetaState): void {
  m.talents = {};
}

export function soulRank(m: MetaState, id: SoulStat): number {
  return m.soulStats[id] ?? 0;
}

/** Pris for neste nivå på en styrke: 1, 2, 3 … sjeler. */
export function soulCost(m: MetaState, id: SoulStat): number {
  return soulRank(m, id) + 1;
}

export function buySoulStat(m: MetaState, id: SoulStat): boolean {
  const s = SOUL_STATS.find((x) => x.id === id);
  if (!s || soulRank(m, id) >= s.max) return false;
  const cost = soulCost(m, id);
  if (m.souls < cost) return false;
  m.souls -= cost;
  m.soulStats[id] = soulRank(m, id) + 1;
  return true;
}

export interface MetaGain {
  exp: number;
  levels: number;
  souls: number;
}

/** Legger en ferdig runde til: exp gir nivåer, og nye sjefer gir sjeler. */
export function awardRun(m: MetaState, exp: number, bossesKilled: readonly number[]): MetaGain {
  const gain: MetaGain = { exp: Math.max(0, Math.floor(exp)), levels: 0, souls: 0 };
  m.exp += gain.exp;
  for (let need = metaExpFor(m.level); m.exp >= need; need = metaExpFor(m.level)) {
    m.exp -= need;
    m.level++;
    gain.levels++;
  }
  for (const b of bossesKilled) {
    if (m.bossesBeaten.includes(b)) continue;
    m.bossesBeaten.push(b);
    const s = SOULS_FOR_BOSS[b] ?? 0;
    m.souls += s;
    gain.souls += s;
  }
  return gain;
}

/** Alt talentene og sjelene gir, samlet for en runde. */
export interface MetaBonus {
  /** Formler som kan dukke opp på kortene. */
  spells: SpellId[];
  damageMul: number;
  areaMul: number;
  cooldownMul: number;
  extraCast: number;
  freeUpgradeOnLearn: boolean;
  /** Skade du tar ganges med dette. */
  damageTaken: number;
  heartChanceMul: number;
  heartBonus: number;
  healChanceMul: number;
  healBonus: number;
  revives: number;
  rerolls: number;
  banishes: number;
  startCards: number;
  cardCount: number;
  chestsPerBoss: number;
  maxHpBonus: number;
  speedMul: number;
  magnetMul: number;
  expMul: number;
}

export function metaBonus(m: MetaState): MetaBonus {
  const r = (id: TalentId) => talentRank(m, id);
  const s = (id: SoulStat) => soulRank(m, id) * (SOUL_STATS.find((x) => x.id === id)?.step ?? 0);
  const spells: SpellId[] = ['force'];
  for (const t of TALENTS) if (t.spell && r(t.id) > 0) spells.push(t.spell);
  return {
    spells,
    damageMul: 1 + s('damage'),
    areaMul: 1 + TALENT_FX.blastArea * r('blastArea'),
    cooldownMul: Math.pow(1 - TALENT_FX.haste, r('haste')),
    extraCast: r('doubleCast'),
    freeUpgradeOnLearn: r('archmage') > 0,
    damageTaken: Math.pow(1 - TALENT_FX.armor, r('armor')),
    heartChanceMul: 1 + TALENT_FX.heartChance * r('heartSpring'),
    heartBonus: TALENT_FX.heartHeal * r('heartSpring'),
    healChanceMul: 1 + TALENT_FX.luckChance * r('luck'),
    healBonus: TALENT_FX.luckHeal * r('luck'),
    revives: r('secondChance'),
    rerolls: r('reroll'),
    banishes: r('banish'),
    startCards: r('prepared'),
    cardCount: r('wideChoice') > 0 ? TALENT_FX.wideCards : TALENT_FX.cards,
    chestsPerBoss: r('treasure') > 0 ? TALENT_FX.treasureChests : TALENT_FX.chests,
    maxHpBonus: s('hp'),
    speedMul: 1 + s('speed'),
    magnetMul: 1 + s('magnet'),
    expMul: 1 + s('exp'),
  };
}

/** Leser lagret tilstand trygt (ukjente eller ødelagte felt blir standard). */
export function sanitizeMeta(raw: unknown): MetaState {
  const m = newMeta();
  if (!raw || typeof raw !== 'object') return m;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, min: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.floor(v)) : min);
  m.exp = num(r.exp, 0);
  m.level = num(r.level, 1);
  m.souls = num(r.souls, 0);
  // Nye sjefer: de gamle «slått før» gjelder ikke lenger (sjelene du fikk beholder du)
  if (Array.isArray(r.bossesBeaten) && r.bossSet === BOSS_SET) m.bossesBeaten = r.bossesBeaten.filter((b): b is number => typeof b === 'number');
  if (Array.isArray(r.items)) m.items = ITEMS.filter((it) => (r.items as unknown[]).includes(it.id)).map((it) => it.id);
  if (r.talents && typeof r.talents === 'object') {
    for (const t of TALENTS) {
      const v = (r.talents as Record<string, unknown>)[t.id];
      if (typeof v === 'number') m.talents[t.id] = Math.min(t.max, Math.max(0, Math.floor(v)));
    }
  }
  if (r.soulStats && typeof r.soulStats === 'object') {
    for (const s of SOUL_STATS) {
      const v = (r.soulStats as Record<string, unknown>)[s.id];
      if (typeof v === 'number') m.soulStats[s.id] = Math.min(s.max, Math.max(0, Math.floor(v)));
    }
  }
  // For mange poeng brukt (f.eks. endret tre)? Da nullstilles treet.
  if (pointsFree(m) < 0) m.talents = {};
  return m;
}
