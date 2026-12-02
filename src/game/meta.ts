/**
 * Det som varer mellom rundene: et permanent nivå fra all exp du samler,
 * talentpoeng (ett per nivå) til det nye oppgraderingstreet (Damage | Survival |
 * Utility), permanente boss-troféer, og opplåste formler (fra første død og
 * boss-kills — aldri fra talenttreet).
 *
 * Bare tall og regler her, så det kan testes. Lagres i nettleseren.
 */
import { FOREST_SPELLS, type SpellId } from '../magic/spells';
import { tune } from '../balance/tune';
import { BOSSES } from './bossMath';
import { MAPS, type MapId } from './maps';

export type Branch = 'damage' | 'survival' | 'utility';
export const BRANCHES: readonly { id: Branch; name: string; text: string }[] = [
  { id: 'damage', name: 'Damage', text: 'Stronger spells, bigger blasts and critical hits' },
  { id: 'survival', name: 'Survival', text: 'Life, stamina, protection and a second chance' },
  { id: 'utility', name: 'Utility', text: 'Speed, exp, magnet and card control' },
];

/** Poeng brukt i greina som trengs for hvert trinn. */
export const TIER_COST = tune('talents', 'TIER_COST', [0, 4, 9, 15] as const);

export type TalentId =
  // Damage
  | 'arcanePower'
  | 'blastArea'
  | 'haste'
  | 'crit'
  | 'doubleCast'
  | 'giantBreaker'
  | 'archmage'
  // Survival
  | 'vitality'
  | 'armor'
  | 'fleetLung'
  | 'heartSpring'
  | 'blastWard'
  | 'luck'
  | 'secondChance'
  // Utility
  | 'swift'
  | 'magnet'
  | 'wisdom'
  | 'reroll'
  | 'banish'
  | 'prepared'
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
}

/** Hva talentene gir, per nivå (tekstene i talenttreet lages av disse tallene). */
export const TALENT_FX = tune('talents', 'TALENT_FX', {
  /** Arcane Power: mer skade på alle formler per nivå (andel). */
  arcanePower: 0.05,
  /** Blast Radius: større smell og AoE per nivå (andel). */
  blastArea: 0.05,
  /** Quick Cast: kortere ventetid på alt per nivå (andel). */
  haste: 0.04,
  /** Critical Spark: sjanse for kritisk treff per nivå (andel). */
  critChance: 0.04,
  /** Skadefaktor for kritiske treff. */
  critMul: 1.75,
  /** Giant Breaker: ekstra skade mot elites og bosser per nivå (andel). */
  giantBreaker: 0.08,
  /** Vitality: mer maks liv per nivå (liv-poeng). */
  vitality: 15,
  /** Thick Skin: mindre skade fra alt per nivå (andel). */
  armor: 0.04,
  /** Fleet Lung: mer maks stamina og raskere stamina-regen per nivå (andel). */
  fleetLung: 0.1,
  /** Life Spring: livskuler slippes oftere (andel) og gir mer liv (liv-poeng), per nivå. */
  heartChance: 0.3,
  heartHeal: 5,
  /** Blast Ward: mindre selvskade og fallskade per nivå (andel). */
  blastWard: 0.2,
  /** Lucky Recovery: livskortet dukker opp oftere (andel) og helbreder mer (andel av maks liv), per nivå. */
  luckChance: 0.35,
  luckHeal: 0.1,
  /** Swift Feet: raskere gange og sprint per nivå (andel). */
  swift: 0.03,
  /** Magnet: større radius for exp-kuler per nivå (andel). */
  magnet: 0.15,
  /** Wisdom: mer exp fra alt per nivå (andel). */
  wisdom: 0.06,
  /** Antall kort å velge mellom, uten og med Wide Knowledge. */
  cards: 3,
  wideCards: 4,
  /** Skattekister fra hver sjef, uten og med Treasure Hunter. */
  chests: 1,
  treasureChests: 2,
});

/** Effektene til de tre permanente boss-troféene i Skogen. */
export const TROPHY_FX = tune('talents', 'TROPHY_FX', {
  /** Slime King's Crown: ekstra maks liv. */
  crownHp: 15,
  /** Slime King's Crown: sjanse for Split Cast ved treff (andel). */
  crownSplitChance: 0.12,
  /** Slime King's Crown: skadeandel på den ekstra Split Cast-eksplosjonen. */
  crownSplitDamage: 0.45,
  /** Spider's Silk: ekstra maks stamina (andel). */
  silkStamina: 0.25,
  /** Spider's Silk: raskere stamina-regen (andel). */
  silkRegen: 0.25,
  /** Spider's Silk: ekstra gang- og løpefart (andel). */
  silkSpeed: 0.08,
  /** Troll's Tooth (Giant Slayer): ekstra skade mot elites og bosser (andel). */
  trollBossDamage: 0.15,
  /** Troll's Tooth (Titan's Might): ekstra all spell damage (andel). */
  trollDamage: 0.12,
  /** Troll's Tooth (Titan's Might): ekstra AoE-radius (andel). */
  trollArea: 0.1,
});

const pct = (x: number) => Math.round(x * 100);

export const TALENTS: readonly TalentDef[] = tune('talents', 'TALENTS', [
  // Damage (25 poeng maks)
  { id: 'arcanePower', branch: 'damage', tier: 0, name: 'Arcane Power', text: `+${pct(TALENT_FX.arcanePower)}% spell damage`, max: 5 },
  { id: 'blastArea', branch: 'damage', tier: 0, name: 'Blast Radius', text: `+${pct(TALENT_FX.blastArea)}% bigger blasts & AoE`, max: 5 },
  { id: 'haste', branch: 'damage', tier: 1, name: 'Quick Cast', text: `${pct(TALENT_FX.haste)}% shorter cooldown on all spells`, max: 5 },
  { id: 'crit', branch: 'damage', tier: 1, name: 'Critical Spark', text: `+${pct(TALENT_FX.critChance)}% crit chance (${TALENT_FX.critMul}× damage)`, max: 5 },
  { id: 'doubleCast', branch: 'damage', tier: 2, name: 'Double Cast', text: 'Force Blast and Fireball fire one extra from the start', max: 1 },
  { id: 'giantBreaker', branch: 'damage', tier: 2, name: 'Giant Breaker', text: `+${pct(TALENT_FX.giantBreaker)}% damage to elites & bosses`, max: 3 },
  { id: 'archmage', branch: 'damage', tier: 3, name: 'Archmage', text: 'New spells you learn get a free upgrade', max: 1 },
  // Survival (24 poeng maks)
  { id: 'vitality', branch: 'survival', tier: 0, name: 'Vitality', text: `+${TALENT_FX.vitality} max life`, max: 5 },
  { id: 'armor', branch: 'survival', tier: 0, name: 'Thick Skin', text: `${pct(TALENT_FX.armor)}% less damage from everything`, max: 5 },
  { id: 'fleetLung', branch: 'survival', tier: 1, name: 'Fleet Lung', text: `+${pct(TALENT_FX.fleetLung)}% max stamina & regen`, max: 4 },
  { id: 'heartSpring', branch: 'survival', tier: 1, name: 'Life Spring', text: `Life orbs drop ${pct(TALENT_FX.heartChance)}% more often and heal ${TALENT_FX.heartHeal} more`, max: 3 },
  { id: 'blastWard', branch: 'survival', tier: 2, name: 'Blast Ward', text: `${pct(TALENT_FX.blastWard)}% less self-damage & fall damage`, max: 3 },
  { id: 'luck', branch: 'survival', tier: 2, name: 'Lucky Recovery', text: `Life Potion shows up more often and heals ${pct(TALENT_FX.luckHeal)}% more`, max: 3 },
  { id: 'secondChance', branch: 'survival', tier: 3, name: 'Second Chance', text: 'Get back up once per run with half your life', max: 1 },
  // Utility (25 poeng maks)
  { id: 'swift', branch: 'utility', tier: 0, name: 'Swift Feet', text: `+${pct(TALENT_FX.swift)}% move speed`, max: 5 },
  { id: 'magnet', branch: 'utility', tier: 0, name: 'Magnet', text: `+${pct(TALENT_FX.magnet)}% exp pickup radius`, max: 5 },
  { id: 'wisdom', branch: 'utility', tier: 1, name: 'Wisdom', text: `+${pct(TALENT_FX.wisdom)}% more exp from everything`, max: 5 },
  { id: 'reroll', branch: 'utility', tier: 1, name: 'Reroll', text: 'Draw new cards one more time per run', max: 3 },
  { id: 'banish', branch: 'utility', tier: 2, name: 'Banish', text: 'Remove a card for the rest of the run one more time', max: 3 },
  { id: 'prepared', branch: 'utility', tier: 2, name: 'Prepared', text: 'Start the run with one extra level-up card', max: 2 },
  { id: 'wideChoice', branch: 'utility', tier: 3, name: 'Wide Knowledge', text: `${TALENT_FX.wideCards} cards to choose from instead of ${TALENT_FX.cards}`, max: 1 },
  { id: 'treasure', branch: 'utility', tier: 3, name: 'Treasure Hunter', text: `Bosses drop ${TALENT_FX.treasureChests} treasure chests`, max: 1 },
]);

/** Bumpes når sjefene byttes ut, så «slått før» gjelder de nye sjefene. */
export const BOSS_SET = 2;

/**
 * Formler som låses opp første gang du slår hver skogsboss (1 aktiv + 1 passiv).
 * (Spider sin passive Stjerne-glorie og Troll sin Solar Beam + Dommedags-merke
 * kobles inn her når de nye formlene er ferdige.)
 */
export const BOSS_SPELL_UNLOCKS: readonly (readonly SpellId[])[] = [
  ['shield', 'slimePulse'], // Boss 0: The Slime King
  ['teleport'], // Boss 1: The Spider (+ starHalo når klar)
  ['solarBeam'], // Boss 2: The Troll (+ doomsdayMark når klar)
];

/** Gjenstander du får fra sjefene. Lagres for godt, og vises på Gear-siden. */
export type ItemId = 'slimeCrown' | 'spiderSilk' | 'trollTooth';
export const ITEMS: readonly { id: ItemId; name: string; from: string; text: string; unlocks: string }[] = [
  {
    id: 'slimeCrown',
    name: "The Slime King's Crown",
    from: 'The Slime King',
    text: `+${TROPHY_FX.crownHp} max life & ${pct(TROPHY_FX.crownSplitChance)}% Split Cast chance. Also unlocks the Slime Pulse card.`,
    unlocks: 'Shield + Slime Pulse',
  },
  {
    id: 'spiderSilk',
    name: "The Spider's Silk",
    from: 'The Spider',
    text: `+${pct(TROPHY_FX.silkStamina)}% max stamina & regen, +${pct(TROPHY_FX.silkSpeed)}% move speed, and leaves a slowing silk trail when sprinting.`,
    unlocks: 'Teleport',
  },
  {
    id: 'trollTooth',
    name: "The Troll's Tooth",
    from: 'The Troll',
    text: `Giant Slayer (+${pct(TROPHY_FX.trollBossDamage)}% damage to elites & bosses) and Titan's Might (+${pct(TROPHY_FX.trollDamage)}% spell damage & +${pct(TROPHY_FX.trollArea)}% AoE).`,
    unlocks: 'Solar Beam',
  },
];

export interface MetaState {
  /** Exp samlet totalt mot neste permanente nivå. */
  exp: number;
  level: number;
  /** Antall runder du har spilt ferdig / besvimt i (brukes bl.a. til Fireball på første død). */
  runs: number;
  /** Hvilke sjefer (indeks) du har slått minst én gang. */
  bossesBeaten: number[];
  /** Formler du har låst opp (alltid minst 'force'). */
  unlockedSpells: SpellId[];
  talents: Partial<Record<TalentId, number>>;
  /** Gjenstander fra sjefene. */
  items: ItemId[];
  /** Hvilket sett med sjefer `bossesBeaten` gjelder. */
  bossSet: number;
  /** Kart der den siste sjefen er slått. Hvert av dem åpner veien til det neste kartet. */
  mapsCleared: MapId[];
}

export function newMeta(): MetaState {
  return {
    exp: 0,
    level: 1,
    runs: 0,
    bossesBeaten: [],
    unlockedSpells: ['force'],
    talents: {},
    items: [],
    bossSet: BOSS_SET,
    mapsCleared: [],
  };
}

/** Permanente nivåer: exp til nivå 2, økning per nivå og kvadratisk vekst. */
export const META_LEVEL = tune('exp', 'META_LEVEL', {
  /** Exp til nivå 2. */
  base: 150,
  /** Lineær økning per nivå. */
  perLevel: 120,
  /** Kvadratisk økning × (nivå − 1)², så treet varer gjennom mange runder. */
  square: 20,
});

/** Exp som trengs fra `level` til neste permanente nivå. */
export function metaExpFor(level: number): number {
  const n = Math.max(0, Math.floor(level) - 1);
  return Math.round(META_LEVEL.base + META_LEVEL.perLevel * n + META_LEVEL.square * n * n);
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

/** Kartet er slått (den siste sjefen falt). Returnerer true første gang, når veien videre åpnes. */
export function clearMap(m: MetaState, id: MapId): boolean {
  if (m.mapsCleared.includes(id)) return false;
  m.mapsCleared.push(id);
  return true;
}

/** Låser opp en formel hvis den ikke allerede er opplåst. Returnerer true hvis den var ny. */
export function unlockSpell(m: MetaState, id: SpellId): boolean {
  if (m.unlockedSpells.includes(id)) return false;
  m.unlockedSpells.push(id);
  return true;
}

/** Låser opp formlene som hører til boss `bossIndex` (returnerer de som var nye). */
export function unlockBossSpells(m: MetaState, bossIndex: number): SpellId[] {
  const out: SpellId[] = [];
  for (const id of BOSS_SPELL_UNLOCKS[bossIndex] ?? []) {
    if (unlockSpell(m, id)) out.push(id);
  }
  return out;
}

export interface MetaGain {
  exp: number;
  levels: number;
  /** Nye formler som ble låst opp i denne runden (f.eks. Fireball på første død, eller boss-formler). */
  unlockedSpells: SpellId[];
}

/**
 * Legger en ferdig runde til: exp gir permanente nivåer, første død/runde
 * låser opp Fireball, og nye boss-kills låser opp bossens formler.
 */
export function awardRun(m: MetaState, exp: number, bossesKilled: readonly number[]): MetaGain {
  const gain: MetaGain = { exp: Math.max(0, Math.floor(exp)), levels: 0, unlockedSpells: [] };
  m.runs++;
  m.exp += gain.exp;
  for (let need = metaExpFor(m.level); m.exp >= need; need = metaExpFor(m.level)) {
    m.exp -= need;
    m.level++;
    gain.levels++;
  }
  // Første død / fullførte runde låser opp Fireball!
  if (unlockSpell(m, 'fire')) gain.unlockedSpells.push('fire');
  for (const b of bossesKilled) {
    const freshBoss = !m.bossesBeaten.includes(b);
    if (freshBoss) m.bossesBeaten.push(b);
    for (const id of unlockBossSpells(m, b)) gain.unlockedSpells.push(id);
  }
  return gain;
}

/** Alt talentene og boss-troféene gir, samlet for en runde. */
export interface MetaBonus {
  /** Formler som kan dukke opp på valgkortene i Skogen. */
  spells: SpellId[];
  damageMul: number;
  /** Ekstra skadefaktor mot elites og bosser. */
  bossDamageMul: number;
  areaMul: number;
  cooldownMul: number;
  /** Sjanse (0–1) for kritisk treff. */
  critChance: number;
  critMul: number;
  extraCast: number;
  /** Slime Crown: sjanse for Split Cast-eksplosjon ved treff. */
  splitCastChance: number;
  splitCastDamage: number;
  freeUpgradeOnLearn: boolean;
  /** Skade du tar ganges med dette. */
  damageTaken: number;
  /** Selvskade og fallskade ganges med dette. */
  selfDamageMul: number;
  staminaMaxMul: number;
  staminaRegenMul: number;
  /** Spider Silk: legger igjen bremse-silke mens du sprinter. */
  silkTrail: boolean;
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
  const has = (id: ItemId) => m.items.includes(id);
  const crown = has('slimeCrown');
  const silk = has('spiderSilk');
  const tooth = has('trollTooth');

  const unlocked = new Set<SpellId>(['force']);
  for (const id of m.unlockedSpells) unlocked.add(id);
  if (crown) unlocked.add('slimePulse');
  const spells = FOREST_SPELLS.filter((id) => unlocked.has(id));

  return {
    spells,
    damageMul: (1 + TALENT_FX.arcanePower * r('arcanePower')) * (tooth ? 1 + TROPHY_FX.trollDamage : 1),
    bossDamageMul: 1 + TALENT_FX.giantBreaker * r('giantBreaker') + (tooth ? TROPHY_FX.trollBossDamage : 0),
    areaMul: (1 + TALENT_FX.blastArea * r('blastArea')) * (tooth ? 1 + TROPHY_FX.trollArea : 1),
    cooldownMul: Math.pow(1 - TALENT_FX.haste, r('haste')),
    critChance: TALENT_FX.critChance * r('crit'),
    critMul: TALENT_FX.critMul,
    extraCast: r('doubleCast'),
    splitCastChance: crown ? TROPHY_FX.crownSplitChance : 0,
    splitCastDamage: TROPHY_FX.crownSplitDamage,
    freeUpgradeOnLearn: r('archmage') > 0,
    damageTaken: Math.pow(1 - TALENT_FX.armor, r('armor')),
    selfDamageMul: Math.max(0.2, 1 - TALENT_FX.blastWard * r('blastWard')),
    staminaMaxMul: 1 + TALENT_FX.fleetLung * r('fleetLung') + (silk ? TROPHY_FX.silkStamina : 0),
    staminaRegenMul: 1 + TALENT_FX.fleetLung * r('fleetLung') + (silk ? TROPHY_FX.silkRegen : 0),
    silkTrail: silk,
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
    maxHpBonus: TALENT_FX.vitality * r('vitality') + (crown ? TROPHY_FX.crownHp : 0),
    speedMul: 1 + TALENT_FX.swift * r('swift') + (silk ? TROPHY_FX.silkSpeed : 0),
    magnetMul: 1 + TALENT_FX.magnet * r('magnet'),
    expMul: 1 + TALENT_FX.wisdom * r('wisdom'),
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
  m.runs = num(r.runs, 0);
  if (Array.isArray(r.bossesBeaten) && r.bossSet === BOSS_SET) m.bossesBeaten = r.bossesBeaten.filter((b): b is number => typeof b === 'number');
  if (Array.isArray(r.items)) m.items = ITEMS.filter((it) => (r.items as unknown[]).includes(it.id)).map((it) => it.id);
  if (Array.isArray(r.mapsCleared)) m.mapsCleared = MAPS.filter((map) => (r.mapsCleared as unknown[]).includes(map.id)).map((map) => map.id);
  // Lagringer fra før kartene fantes: har du slått den siste skogsbossen, er Skogen slått
  if (m.bossesBeaten.includes(BOSSES.findIndex((b) => b.final))) clearMap(m, 'forest');

  // Opplåste formler: les lagret liste + sikre at boss-kills/troféer/tidligere runder stemmer
  if (Array.isArray(r.unlockedSpells)) {
    for (const id of r.unlockedSpells) {
      if (typeof id === 'string' && FOREST_SPELLS.includes(id as SpellId)) unlockSpell(m, id as SpellId);
    }
  }
  if (m.runs > 0 || m.level > 1) unlockSpell(m, 'fire');
  for (const b of m.bossesBeaten) unlockBossSpells(m, b);
  if (m.items.includes('slimeCrown')) {
    unlockSpell(m, 'shield');
    unlockSpell(m, 'slimePulse');
  }
  if (m.items.includes('spiderSilk')) unlockSpell(m, 'teleport');

  if (r.talents && typeof r.talents === 'object') {
    for (const t of TALENTS) {
      const v = (r.talents as Record<string, unknown>)[t.id];
      if (typeof v === 'number') m.talents[t.id] = Math.min(t.max, Math.max(0, Math.floor(v)));
    }
  }
  // For mange poeng brukt (f.eks. endret tre)? Da nullstilles treet så spilleren får alle poengene tilbake.
  if (pointsFree(m) < 0) m.talents = {};
  return m;
}
