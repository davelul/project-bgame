/**
 * Det som varer mellom rundene: et permanent nivå fra all exp du samler,
 * talentpoeng (ett per nivå) til talenttreet, og boss souls (første gang
 * du slår hver sjef) til sjelealteret med generelle styrker.
 *
 * Bare tall og regler her, så det kan testes. Lagres i nettleseren.
 */
import type { SpellId } from '../magic/spells';

export type Branch = 'kraft' | 'utholdenhet' | 'kunnskap';
export const BRANCHES: readonly { id: Branch; name: string; text: string }[] = [
  { id: 'kraft', name: 'Kraft', text: 'Nye angrepsformler og sterkere magi' },
  { id: 'utholdenhet', name: 'Utholdenhet', text: 'Forsvar, liv og en ekstra sjanse' },
  { id: 'kunnskap', name: 'Kunnskap', text: 'Flere og bedre valgkort' },
];

/** Poeng brukt i greina som trengs for hvert trinn. */
export const TIER_COST = [0, 4, 9, 15] as const;

export type TalentId =
  | 'fire'
  | 'cut'
  | 'meteor'
  | 'void'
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
  tier: number;
  name: string;
  /** Tekst for ett nivå (eller hele talentet om det bare har ett). */
  text: string;
  max: number;
  /** Talentet lærer deg denne formelen. */
  spell?: SpellId;
}

export const TALENTS: readonly TalentDef[] = [
  // Kraft
  { id: 'fire', branch: 'kraft', tier: 0, name: 'Ildkule', text: 'Ildkula kan dukke opp på valgkortene', max: 1, spell: 'fire' },
  { id: 'blastArea', branch: 'kraft', tier: 0, name: 'Sprengkraft', text: '+5 % større smell', max: 5 },
  { id: 'cut', branch: 'kraft', tier: 1, name: 'Kutt', text: 'Kuttet kan dukke opp på valgkortene', max: 1, spell: 'cut' },
  { id: 'haste', branch: 'kraft', tier: 1, name: 'Hurtig magi', text: '4 % kortere ventetid på alle formler', max: 5 },
  { id: 'meteor', branch: 'kraft', tier: 2, name: 'Meteor', text: 'Meteoren kan dukke opp på valgkortene', max: 1, spell: 'meteor' },
  { id: 'doubleCast', branch: 'kraft', tier: 2, name: 'Dobbeltkast', text: 'Kraftstøt og Ildkule skyter én ekstra fra start', max: 1 },
  { id: 'void', branch: 'kraft', tier: 3, name: 'Svart hull', text: 'Det svarte hullet kan dukke opp på valgkortene', max: 1, spell: 'void' },
  { id: 'archmage', branch: 'kraft', tier: 3, name: 'Erkemagiker', text: 'Nye formler du lærer får en gratis oppgradering', max: 1 },
  // Utholdenhet
  { id: 'shield', branch: 'utholdenhet', tier: 0, name: 'Skjold', text: 'Skjoldet kan dukke opp på valgkortene', max: 1, spell: 'shield' },
  { id: 'armor', branch: 'utholdenhet', tier: 0, name: 'Hard hud', text: '4 % mindre skade fra alt', max: 5 },
  { id: 'teleport', branch: 'utholdenhet', tier: 1, name: 'Teleport', text: 'Teleport kan dukke opp på valgkortene', max: 1, spell: 'teleport' },
  { id: 'heartSpring', branch: 'utholdenhet', tier: 1, name: 'Livskilde', text: 'Livskuler kommer 30 % oftere og gir 5 liv mer', max: 3 },
  { id: 'luck', branch: 'utholdenhet', tier: 2, name: 'Heldig', text: 'Livsdrikken kommer oftere og gir 10 % mer liv', max: 3 },
  { id: 'secondChance', branch: 'utholdenhet', tier: 3, name: 'Andre sjanse', text: 'Våkner igjen én gang per runde med halve livet', max: 1 },
  // Kunnskap
  { id: 'reroll', branch: 'kunnskap', tier: 0, name: 'Nye kort', text: 'Trekk nye kort én gang til per runde', max: 3 },
  { id: 'prepared', branch: 'kunnskap', tier: 0, name: 'Forberedt', text: 'Start runden med ett valgkort til', max: 3 },
  { id: 'banish', branch: 'kunnskap', tier: 1, name: 'Forvis', text: 'Fjern et kort fra resten av runden én gang til', max: 3 },
  { id: 'wideChoice', branch: 'kunnskap', tier: 2, name: 'Bred viten', text: 'Fire kort å velge mellom i stedet for tre', max: 1 },
  { id: 'treasure', branch: 'kunnskap', tier: 3, name: 'Skattejeger', text: 'Sjefene slipper to skattekister', max: 1 },
];

export type SoulStat = 'hp' | 'damage' | 'speed' | 'magnet' | 'exp';
export const SOUL_STATS: readonly { id: SoulStat; name: string; text: string; max: number; step: number }[] = [
  { id: 'hp', name: 'Livskraft', text: '+10 maks liv', max: 5, step: 10 },
  { id: 'damage', name: 'Styrke', text: '+4 % skade', max: 5, step: 0.04 },
  { id: 'speed', name: 'Lette føtter', text: '+3 % fart', max: 5, step: 0.03 },
  { id: 'magnet', name: 'Magnet', text: '+12 % radius for exp', max: 5, step: 0.12 },
  { id: 'exp', name: 'Visdom', text: '+5 % exp', max: 5, step: 0.05 },
];

/** Boss souls første gang du slår hver sjef (samme rekkefølge som sjefene). */
export const SOULS_FOR_BOSS = [3, 5, 8] as const;
/** Bumpes når sjefene byttes ut, så «slått før» gjelder de nye sjefene. */
export const BOSS_SET = 2;

/** Gjenstander du får fra sjefene. Lagres for godt, og vises på utstyr-siden. */
export type ItemId = 'slimeCrown';
export const ITEMS: readonly { id: ItemId; name: string; from: string; text: string }[] = [
  { id: 'slimeCrown', name: 'Slimkongens krone', from: 'Slimkongen', text: 'Gir en bonus som bestemmes senere.' },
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

/** Exp som trengs fra `level` til neste permanente nivå. */
export function metaExpFor(level: number): number {
  return 120 + 60 * Math.max(0, level - 1);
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
    areaMul: 1 + 0.05 * r('blastArea'),
    cooldownMul: Math.pow(0.96, r('haste')),
    extraCast: r('doubleCast'),
    freeUpgradeOnLearn: r('archmage') > 0,
    damageTaken: Math.pow(0.96, r('armor')),
    heartChanceMul: 1 + 0.3 * r('heartSpring'),
    heartBonus: 5 * r('heartSpring'),
    healChanceMul: 1 + 0.35 * r('luck'),
    healBonus: 0.1 * r('luck'),
    revives: r('secondChance'),
    rerolls: r('reroll'),
    banishes: r('banish'),
    startCards: r('prepared'),
    cardCount: r('wideChoice') > 0 ? 4 : 3,
    chestsPerBoss: r('treasure') > 0 ? 2 : 1,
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
