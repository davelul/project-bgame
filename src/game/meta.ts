/**
 * Det som varer mellom rundene: et permanent nivå fra all exp du samler,
 * talentpoeng (ett per nivå, pluss noen fra mål du når i rundene) til
 * oppgraderingstreet (Damage | Survival | Utility), permanente boss-troféer,
 * og opplåste formler (fra første død og boss-kills — aldri fra talenttreet).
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

/**
 * Poeng brukt i greina som trengs for hvert trinn (seks trinn i Skogen).
 * Trinnene åpner seg ett og ett, så det alltid er noe nytt å strekke seg etter.
 */
export const TIER_COST = tune('talents', 'TIER_COST', [0, 5, 10, 16, 23, 30] as const);

export type TalentId =
  // Damage
  | 'arcanePower'
  | 'blastArea'
  | 'haste'
  | 'crit'
  | 'forceMastery'
  | 'fireMastery'
  | 'passiveMastery'
  | 'giantBreaker'
  | 'critMass'
  | 'staggeringBlows'
  | 'doubleCast'
  | 'soulBurst'
  | 'archmage'
  // Survival
  | 'vitality'
  | 'armor'
  | 'fleetLung'
  | 'heartSpring'
  | 'closeCall'
  | 'blastWard'
  | 'luck'
  | 'eliteFeast'
  | 'vitality2'
  | 'aegisMastery'
  | 'secondChance'
  // Utility
  | 'swift'
  | 'magnet'
  | 'wisdom'
  | 'reroll'
  | 'banish'
  | 'prepared'
  | 'blinkMastery'
  | 'fortune'
  | 'treasureSense'
  | 'eliteBounty'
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
  /** Teksten beskriver alle nivåene samlet (ikke «per nivå»). */
  allRanks?: boolean;
  /**
   * Hvilken ring i treet talentet hører til: 0 = Skogen (åpen fra start), og
   * ring n åpner seg når n kart er slått. Hvert nye kart gir treet en ny ring.
   */
  ring?: number;
}

/** Hva talentene gir, per nivå (tekstene i talenttreet lages av disse tallene). */
export const TALENT_FX = tune('talents', 'TALENT_FX', {
  /** Arcane Power: mer skade på alle formler per nivå (andel). */
  arcanePower: 0.04,
  /** Blast Radius: større smell og AoE per nivå (andel). */
  blastArea: 0.03,
  /** Quick Cast: kortere ventetid på alt per nivå (andel). */
  haste: 0.02,
  /** Critical Spark: sjanse for kritisk treff per nivå (andel). */
  critChance: 0.03,
  /** Skadefaktor for kritiske treff. */
  critMul: 1.75,
  /** Critical Mass: kritiske treff gjør enda mer skade per nivå (legges til skadefaktoren). */
  critMass: 0.1,
  /** Force Mastery: mer skade (andel) og større smell (andel) på Force Blast, per nivå. */
  forceDamage: 0.06,
  forceArea: 0.03,
  /** Fire Mastery: mer skade på Fireball (andel), og den brennende bakken varer lenger (andel), per nivå. */
  fireDamage: 0.06,
  fireBurnTime: 0.1,
  /** Staggering Blows: monstre i Stagger tar enda mer skade, per nivå (prosentpoeng som andel). */
  staggeringBlows: 0.05,
  /** Passive Mastery: mer skade fra passive formler (som Slime Pulse) per nivå (andel). */
  passiveDamage: 0.06,
  /** Giant Breaker: ekstra skade mot elites og bosser per nivå (andel). */
  giantBreaker: 0.05,
  /** Soul Burst: monstre som dør smeller og skader de rundt seg med denne andelen av sitt eget maks-liv, per nivå. */
  soulBurst: 0.05,
  /** Soul Burst: hvor langt smellet når (m). */
  soulBurstRadius: 3,
  /** Vitality: mer maks liv per nivå (liv-poeng). */
  vitality: 10,
  /** Vitality II (dypere i treet): enda mer maks liv per nivå (liv-poeng). */
  vitality2: 10,
  /** Thick Skin: mindre skade fra alt per nivå (andel). */
  armor: 0.03,
  /** Fleet Lung: mer maks stamina og raskere stamina-regen per nivå (andel). */
  fleetLung: 0.08,
  /** Life Spring: livskuler slippes oftere (andel) og gir mer liv (liv-poeng), per nivå. */
  heartChance: 0.2,
  heartHeal: 3,
  /** Close Call: under denne andelen av livet går et gratis Force Blast av rundt deg. */
  closeCallBelow: 0.3,
  /** Close Call: sekunder mellom hver gang, for nivå 1, 2 og 3. */
  closeCallCooldown: [60, 50, 40] as readonly number[],
  /** Blast Ward: mindre selvskade og fallskade per nivå (andel). */
  blastWard: 0.2,
  /** Lucky Recovery: livskortet dukker opp oftere (andel) og helbreder mer (andel av maks liv), per nivå. */
  luckChance: 0.35,
  luckHeal: 0.1,
  /** Elite Feast: liv du får når en elite eller sjef dør, per nivå (liv-poeng). */
  eliteFeast: 4,
  /** Aegis Mastery: skjoldet tåler mer (andel) og Shatter Nova gjør mer skade (andel), per nivå. */
  aegisHp: 0.08,
  aegisNova: 0.08,
  /** Swift Feet: raskere gange og sprint per nivå (andel). */
  swift: 0.02,
  /** Magnet: større radius for exp-kuler per nivå (andel). */
  magnet: 0.1,
  /** Wisdom: mer exp fra alt per nivå (andel). */
  wisdom: 0.04,
  /** Blink Mastery: kortere ventetid på Teleport (andel) og sterkere implosjon (andel), per nivå. */
  blinkCooldown: 0.04,
  blinkDamage: 0.08,
  /** Fortune: større sjanse for at et kort blir Rare eller Epic, per nivå (prosentpoeng som andel). */
  fortune: 0.02,
  /** Treasure Sense: større sjanse for at et kort fra en skattekiste blir Epic, per nivå (prosentpoeng som andel). */
  treasureSense: 0.05,
  /** Elite Bounty: mer exp fra elites og sjefer per nivå (andel). */
  eliteBounty: 0.1,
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

const closeCallText = TALENT_FX.closeCallCooldown.join(' / ');

/**
 * Treet for Skogen: seks trinn i hver grein, mange små steg som gjør deg litt
 * sterkere for hver runde. Ingen formler låses opp her (de kommer fra sjefene
 * og fra mål i rundene), og ferdighet skal alltid telle mest.
 */
export const TALENTS: readonly TalentDef[] = tune('talents', 'TALENTS', [
  // Damage
  { id: 'arcanePower', branch: 'damage', tier: 0, name: 'Arcane Power', text: `+${pct(TALENT_FX.arcanePower)}% spell damage`, max: 5 },
  { id: 'blastArea', branch: 'damage', tier: 0, name: 'Blast Radius', text: `+${pct(TALENT_FX.blastArea)}% bigger blasts & AoE`, max: 5 },
  { id: 'haste', branch: 'damage', tier: 1, name: 'Quick Cast', text: `${pct(TALENT_FX.haste)}% shorter cooldown on all spells`, max: 5 },
  { id: 'crit', branch: 'damage', tier: 1, name: 'Critical Spark', text: `+${pct(TALENT_FX.critChance)}% crit chance (${TALENT_FX.critMul}× damage)`, max: 5 },
  { id: 'forceMastery', branch: 'damage', tier: 2, name: 'Force Mastery', text: `Force Blast: +${pct(TALENT_FX.forceDamage)}% damage & +${pct(TALENT_FX.forceArea)}% radius`, max: 5 },
  { id: 'fireMastery', branch: 'damage', tier: 2, name: 'Fire Mastery', text: `Fireball: +${pct(TALENT_FX.fireDamage)}% damage, and the burning ground lasts ${pct(TALENT_FX.fireBurnTime)}% longer`, max: 5 },
  { id: 'passiveMastery', branch: 'damage', tier: 3, name: 'Passive Mastery', text: `+${pct(TALENT_FX.passiveDamage)}% damage from passive spells`, max: 5 },
  { id: 'giantBreaker', branch: 'damage', tier: 3, name: 'Giant Breaker', text: `+${pct(TALENT_FX.giantBreaker)}% damage to elites & bosses`, max: 5 },
  { id: 'critMass', branch: 'damage', tier: 4, name: 'Critical Mass', text: `Critical hits deal +${pct(TALENT_FX.critMass)}% more damage`, max: 3 },
  { id: 'staggeringBlows', branch: 'damage', tier: 4, name: 'Staggering Blows', text: `Staggered monsters take +${pct(TALENT_FX.staggeringBlows)}% more damage`, max: 3 },
  { id: 'doubleCast', branch: 'damage', tier: 5, name: 'Double Cast', text: 'Force Blast and Fireball fire one extra from the start', max: 1 },
  { id: 'soulBurst', branch: 'damage', tier: 5, name: 'Soul Burst', text: `Monsters burst when they die, hitting those nearby for ${pct(TALENT_FX.soulBurst)}% of their max life`, max: 3 },
  { id: 'archmage', branch: 'damage', tier: 5, name: 'Archmage', text: 'New spells you learn get a free upgrade', max: 1 },
  // Survival
  { id: 'vitality', branch: 'survival', tier: 0, name: 'Vitality', text: `+${TALENT_FX.vitality} max life`, max: 5 },
  { id: 'armor', branch: 'survival', tier: 0, name: 'Thick Skin', text: `${pct(TALENT_FX.armor)}% less damage from everything`, max: 5 },
  { id: 'fleetLung', branch: 'survival', tier: 1, name: 'Fleet Lung', text: `+${pct(TALENT_FX.fleetLung)}% max stamina & regen`, max: 5 },
  { id: 'heartSpring', branch: 'survival', tier: 1, name: 'Life Spring', text: `Life orbs drop ${pct(TALENT_FX.heartChance)}% more often and heal ${TALENT_FX.heartHeal} more`, max: 5 },
  { id: 'closeCall', branch: 'survival', tier: 2, name: 'Close Call', text: `Below ${pct(TALENT_FX.closeCallBelow)}% life a free Force Blast erupts around you (every ${closeCallText} s)`, max: 3, allRanks: true },
  { id: 'blastWard', branch: 'survival', tier: 2, name: 'Blast Ward', text: `${pct(TALENT_FX.blastWard)}% less self-damage & fall damage`, max: 3 },
  { id: 'luck', branch: 'survival', tier: 3, name: 'Lucky Recovery', text: `Life Potion shows up more often and heals ${pct(TALENT_FX.luckHeal)}% more`, max: 3 },
  { id: 'eliteFeast', branch: 'survival', tier: 3, name: 'Elite Feast', text: `Heal ${TALENT_FX.eliteFeast} life when an elite or boss dies`, max: 5 },
  { id: 'vitality2', branch: 'survival', tier: 4, name: 'Vitality II', text: `+${TALENT_FX.vitality2} max life`, max: 5 },
  { id: 'aegisMastery', branch: 'survival', tier: 4, name: 'Aegis Mastery', text: `Shield: +${pct(TALENT_FX.aegisHp)}% strength & +${pct(TALENT_FX.aegisNova)}% Shatter Nova damage`, max: 5 },
  { id: 'secondChance', branch: 'survival', tier: 5, name: 'Second Chance', text: 'Get back up once per run with half your life', max: 1 },
  // Utility
  { id: 'swift', branch: 'utility', tier: 0, name: 'Swift Feet', text: `+${pct(TALENT_FX.swift)}% move speed`, max: 5 },
  { id: 'magnet', branch: 'utility', tier: 0, name: 'Magnet', text: `+${pct(TALENT_FX.magnet)}% exp pickup radius`, max: 5 },
  { id: 'wisdom', branch: 'utility', tier: 1, name: 'Wisdom', text: `+${pct(TALENT_FX.wisdom)}% more exp from everything`, max: 5 },
  { id: 'reroll', branch: 'utility', tier: 1, name: 'Reroll', text: 'Draw new cards one more time per run', max: 3 },
  { id: 'banish', branch: 'utility', tier: 2, name: 'Banish', text: 'Remove a card for the rest of the run one more time', max: 3 },
  { id: 'prepared', branch: 'utility', tier: 2, name: 'Prepared', text: 'Start the run with one extra level-up card', max: 2 },
  { id: 'blinkMastery', branch: 'utility', tier: 2, name: 'Blink Mastery', text: `Teleport: ${pct(TALENT_FX.blinkCooldown)}% shorter cooldown & +${pct(TALENT_FX.blinkDamage)}% implosion damage`, max: 5 },
  { id: 'fortune', branch: 'utility', tier: 3, name: 'Fortune', text: `+${pct(TALENT_FX.fortune)}% chance that a card is Rare or Epic`, max: 5 },
  { id: 'treasureSense', branch: 'utility', tier: 3, name: 'Treasure Sense', text: `+${pct(TALENT_FX.treasureSense)}% chance that a treasure chest card is Epic`, max: 5 },
  { id: 'eliteBounty', branch: 'utility', tier: 4, name: 'Elite Bounty', text: `+${pct(TALENT_FX.eliteBounty)}% exp from elites & bosses`, max: 3 },
  { id: 'wideChoice', branch: 'utility', tier: 5, name: 'Wide Knowledge', text: `${TALENT_FX.wideCards} cards to choose from instead of ${TALENT_FX.cards}`, max: 1 },
  { id: 'treasure', branch: 'utility', tier: 5, name: 'Treasure Hunter', text: `Bosses drop ${TALENT_FX.treasureChests} treasure chests`, max: 1 },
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

/**
 * Mål du når én gang, og som gir talentpoeng med en gang (også midt i en runde).
 * De første er lette, så de første rundene alltid gir noe å bruke i treet.
 */
export type GoalId = 'survive3' | 'level10' | 'elite' | 'survive5' | 'survive7' | 'survive10' | 'boss0' | 'boss1' | 'boss2';

export interface GoalDef {
  id: GoalId;
  name: string;
  /** Hva som telles: sekunder overlevd, nivå i runden, elites slått i runden, eller en sjef (indeks) slått. */
  kind: 'time' | 'level' | 'elites' | 'boss';
  /** Hvor mye som trengs (sekunder, nivå, antall, eller sjefens indeks). */
  need: number;
  /** Talentpoeng målet gir. */
  points: number;
  /** Formelen målet låser opp (kortet kan komme med en gang, også i runden der målet nås). */
  unlocks?: SpellId;
}

export const GOALS: readonly GoalDef[] = tune('talents', 'GOALS', [
  { id: 'survive3', name: 'Hold out for 3 minutes', kind: 'time', need: 180, points: 1, unlocks: 'arcaneOrbs' },
  { id: 'level10', name: 'Reach level 10 in one run', kind: 'level', need: 10, points: 1, unlocks: 'chainSpark' },
  { id: 'elite', name: 'Defeat an elite', kind: 'elites', need: 1, points: 1, unlocks: 'rootSpikes' },
  { id: 'survive5', name: 'Hold out for 5 minutes', kind: 'time', need: 300, points: 1, unlocks: 'gravityCrush' },
  { id: 'survive7', name: 'Hold out for 7 minutes', kind: 'time', need: 420, points: 1, unlocks: 'demonSkull' },
  { id: 'survive10', name: 'Hold out for 10 minutes', kind: 'time', need: 600, points: 1 },
  { id: 'boss0', name: `Beat ${BOSSES[0]?.name ?? 'the first boss'}`, kind: 'boss', need: 0, points: 3 },
  { id: 'boss1', name: `Beat ${BOSSES[1]?.name ?? 'the second boss'}`, kind: 'boss', need: 1, points: 3 },
  { id: 'boss2', name: `Beat ${BOSSES[2]?.name ?? 'the final boss'}`, kind: 'boss', need: 2, points: 3 },
]);

/** Målet som låser opp formelen (hvis den låses opp av et mål). */
export function goalFor(spell: SpellId): GoalDef | undefined {
  return GOALS.find((g) => g.unlocks === spell);
}

/** Det som har skjedd i en runde (eller i dine beste runder), som målene sjekkes mot. */
export interface GoalStats {
  /** Sekunder overlevd. */
  time: number;
  /** Nivået du nådde i runden. */
  level: number;
  /** Elites slått. */
  elites: number;
  /** Sjefer (indeks) som er slått. */
  bosses: readonly number[];
}

/**
 * Bumpes når treet eller nivåkurven bygges om. Eldre lagringer regnes da om:
 * all exp telles på den nye kurven, og alle talentpoeng gis tilbake.
 */
export const TREE_VERSION = 2;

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
  /** Mål som er nådd (hvert gir talentpoeng én gang). */
  goals: GoalId[];
  /** Hvilken utgave av treet og nivåkurven lagringen gjelder. */
  treeVersion: number;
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
    goals: [],
    treeVersion: TREE_VERSION,
  };
}

/**
 * Standardverdiene lagringen leses mot. Felt som mangler i en lagring får
 * verdiene herfra, så en lagring uten `treeVersion` regnes som det gamle treet.
 */
export function savedMetaDefaults(): MetaState {
  return { ...newMeta(), treeVersion: 1 };
}

/**
 * Permanente nivåer: exp til nivå 2, økning per nivå og kvadratisk vekst.
 * Kurven er slak i starten, så hver runde gir flere poeng til treet.
 */
export const META_LEVEL = tune('exp', 'META_LEVEL', {
  /** Exp til nivå 2. */
  base: 80,
  /** Lineær økning per nivå. */
  perLevel: 30,
  /** Kvadratisk økning × (nivå − 1)², så treet varer gjennom mange runder. */
  square: 1.2,
});

/** Kurven fra før treet ble bygget om (bare for å regne om gamle lagringer). */
const OLD_META_LEVEL = { base: 150, perLevel: 120, square: 20 } as const;
/** Høyeste permanente nivå en lagring kan ha (vern mot ødelagte tall). */
const MAX_META_LEVEL = 999;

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

/** Talentpoeng fra målene du har nådd. */
export function goalPoints(m: MetaState): number {
  let n = 0;
  for (const g of GOALS) if (m.goals.includes(g.id)) n += g.points;
  return n;
}

/** Alle talentpoeng du har tjent: ett per nivå over 1, pluss poengene fra målene. */
export function pointsTotal(m: MetaState): number {
  return m.level - 1 + goalPoints(m);
}

export function pointsFree(m: MetaState): number {
  return pointsTotal(m) - pointsSpent(m);
}

function goalMet(g: GoalDef, s: GoalStats): boolean {
  if (g.kind === 'time') return s.time >= g.need;
  if (g.kind === 'level') return s.level >= g.need;
  if (g.kind === 'elites') return s.elites >= g.need;
  return s.bosses.includes(g.need);
}

/** Krysser av målene som er nådd med `s`. Returnerer de som var nye (poengene gis med en gang). */
export function claimGoals(m: MetaState, s: GoalStats): GoalDef[] {
  const fresh: GoalDef[] = [];
  for (const g of GOALS) {
    if (m.goals.includes(g.id) || !goalMet(g, s)) continue;
    m.goals.push(g.id);
    fresh.push(g);
  }
  return fresh;
}

/** Hvor mange ringer av treet som er åpne: Skogens ring, pluss én for hvert kart du har slått. */
export function ringsOpen(m: MetaState): number {
  return 1 + m.mapsCleared.length;
}

export function talentUnlocked(m: MetaState, t: TalentDef): boolean {
  if ((t.ring ?? 0) >= ringsOpen(m)) return false;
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
  /** Mål som ble nådd da runden ble gjort opp (de som ikke allerede var krysset av underveis). */
  goals: GoalDef[];
  /** Nye formler som ble låst opp i denne runden (f.eks. Fireball på første død, eller boss-formler). */
  unlockedSpells: SpellId[];
}

/**
 * Legger en ferdig runde til: exp gir permanente nivåer, første død/runde
 * låser opp Fireball, og nye boss-kills låser opp bossens formler.
 */
export function awardRun(m: MetaState, exp: number, bossesKilled: readonly number[], run?: Omit<GoalStats, 'bosses'>): MetaGain {
  const gain: MetaGain = { exp: Math.max(0, Math.floor(exp)), levels: 0, goals: [], unlockedSpells: [] };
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
  gain.goals = claimGoals(m, { time: run?.time ?? 0, level: run?.level ?? 0, elites: run?.elites ?? 0, bosses: m.bossesBeaten });
  return gain;
}

/** Alt talentene og boss-troféene gir, samlet for en runde. */
export interface MetaBonus {
  /** Formler som kan dukke opp på valgkortene i Skogen. */
  spells: SpellId[];
  damageMul: number;
  /** Ekstra skade og radius på Force Blast (Force Mastery). */
  forceDamageMul: number;
  forceAreaMul: number;
  /** Ekstra skade på Fireball, og lengre brennende bakke (Fire Mastery). */
  fireDamageMul: number;
  burnDurationMul: number;
  /** Staggering Blows: legges til skaden monstre i Stagger tar (andel). */
  staggerBonus: number;
  /** Ekstra skade fra passive formler (Passive Mastery). */
  passiveDamageMul: number;
  /** Soul Burst: andel av et dødt monsters maks-liv som skader de rundt (0 = av), og hvor langt det når (m). */
  soulBurst: number;
  soulBurstRadius: number;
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
  /** Close Call: sekunder mellom hvert gratis Force Blast (0 = har ikke talentet), og livsandelen det går av under. */
  closeCallCooldown: number;
  closeCallBelow: number;
  /** Elite Feast: liv du får når en elite eller sjef dør. */
  eliteHeal: number;
  /** Aegis Mastery: skjoldet tåler mer, og Shatter Nova gjør mer skade. */
  shieldHpMul: number;
  shieldNovaMul: number;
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
  /** Elite Bounty: exp fra elites og sjefer ganges med dette. */
  eliteExpMul: number;
  /** Blink Mastery: ventetiden på Teleport og skaden fra implosjonen ganges med disse. */
  blinkCooldownMul: number;
  blinkDamageMul: number;
  /** Fortune: ekstra sjanse (0–1) for at et kort blir Rare eller Epic. */
  rareLuck: number;
  /** Treasure Sense: ekstra sjanse (0–1) for at et kort fra en skattekiste blir Epic. */
  chestEpicLuck: number;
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
  // Passive formler som målene låser opp
  for (const g of GOALS) if (g.unlocks && m.goals.includes(g.id)) unlocked.add(g.unlocks);
  const spells = FOREST_SPELLS.filter((id) => unlocked.has(id));

  return {
    spells,
    damageMul: (1 + TALENT_FX.arcanePower * r('arcanePower')) * (tooth ? 1 + TROPHY_FX.trollDamage : 1),
    forceDamageMul: 1 + TALENT_FX.forceDamage * r('forceMastery'),
    forceAreaMul: 1 + TALENT_FX.forceArea * r('forceMastery'),
    fireDamageMul: 1 + TALENT_FX.fireDamage * r('fireMastery'),
    burnDurationMul: 1 + TALENT_FX.fireBurnTime * r('fireMastery'),
    staggerBonus: TALENT_FX.staggeringBlows * r('staggeringBlows'),
    passiveDamageMul: 1 + TALENT_FX.passiveDamage * r('passiveMastery'),
    soulBurst: TALENT_FX.soulBurst * r('soulBurst'),
    soulBurstRadius: TALENT_FX.soulBurstRadius,
    bossDamageMul: 1 + TALENT_FX.giantBreaker * r('giantBreaker') + (tooth ? TROPHY_FX.trollBossDamage : 0),
    areaMul: (1 + TALENT_FX.blastArea * r('blastArea')) * (tooth ? 1 + TROPHY_FX.trollArea : 1),
    cooldownMul: Math.pow(1 - TALENT_FX.haste, r('haste')),
    critChance: TALENT_FX.critChance * r('crit'),
    critMul: TALENT_FX.critMul + TALENT_FX.critMass * r('critMass'),
    extraCast: r('doubleCast'),
    splitCastChance: crown ? TROPHY_FX.crownSplitChance : 0,
    splitCastDamage: TROPHY_FX.crownSplitDamage,
    freeUpgradeOnLearn: r('archmage') > 0,
    damageTaken: Math.pow(1 - TALENT_FX.armor, r('armor')),
    selfDamageMul: Math.max(0.2, 1 - TALENT_FX.blastWard * r('blastWard')),
    closeCallCooldown: r('closeCall') > 0 ? (TALENT_FX.closeCallCooldown[Math.min(r('closeCall'), TALENT_FX.closeCallCooldown.length) - 1] ?? 0) : 0,
    closeCallBelow: TALENT_FX.closeCallBelow,
    eliteHeal: TALENT_FX.eliteFeast * r('eliteFeast'),
    shieldHpMul: 1 + TALENT_FX.aegisHp * r('aegisMastery'),
    shieldNovaMul: 1 + TALENT_FX.aegisNova * r('aegisMastery'),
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
    maxHpBonus: TALENT_FX.vitality * r('vitality') + TALENT_FX.vitality2 * r('vitality2') + (crown ? TROPHY_FX.crownHp : 0),
    speedMul: 1 + TALENT_FX.swift * r('swift') + (silk ? TROPHY_FX.silkSpeed : 0),
    magnetMul: 1 + TALENT_FX.magnet * r('magnet'),
    expMul: 1 + TALENT_FX.wisdom * r('wisdom'),
    eliteExpMul: 1 + TALENT_FX.eliteBounty * r('eliteBounty'),
    blinkCooldownMul: Math.pow(1 - TALENT_FX.blinkCooldown, r('blinkMastery')),
    blinkDamageMul: 1 + TALENT_FX.blinkDamage * r('blinkMastery'),
    rareLuck: TALENT_FX.fortune * r('fortune'),
    chestEpicLuck: TALENT_FX.treasureSense * r('treasureSense'),
  };
}

/** Leser lagret tilstand trygt (ukjente eller ødelagte felt blir standard). */
export function sanitizeMeta(raw: unknown): MetaState {
  const m = newMeta();
  if (!raw || typeof raw !== 'object') return m;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, min: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.floor(v)) : min);
  m.exp = num(r.exp, 0);
  m.level = Math.min(MAX_META_LEVEL, num(r.level, 1));
  m.runs = num(r.runs, 0);
  // Lagringer fra før treet ble bygget om: all exp telles på den nye, slakere kurven
  const oldTree = r.treeVersion !== TREE_VERSION;
  if (oldTree) convertOldLevels(m);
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

  // Målene: de lagrede, og sjefene du alt har slått teller med en gang
  if (Array.isArray(r.goals)) m.goals = GOALS.filter((g) => (r.goals as unknown[]).includes(g.id)).map((g) => g.id);
  claimGoals(m, { time: 0, level: 0, elites: 0, bosses: m.bossesBeaten });

  // Gammelt tre: alle poengene gis tilbake, så de kan settes på nytt i det nye treet
  if (!oldTree && r.talents && typeof r.talents === 'object') {
    for (const t of TALENTS) {
      const v = (r.talents as Record<string, unknown>)[t.id];
      if (typeof v === 'number') m.talents[t.id] = Math.min(t.max, Math.max(0, Math.floor(v)));
    }
  }
  // For mange poeng brukt (f.eks. endret tre)? Da nullstilles treet så spilleren får alle poengene tilbake.
  if (pointsFree(m) < 0) m.talents = {};
  return m;
}

/** Regner et nivå fra den gamle kurven om til den nye: summen av all exp du har tjent er den samme. */
function convertOldLevels(m: MetaState): void {
  let total = m.exp;
  for (let l = 1; l < m.level; l++) {
    const n = l - 1;
    total += Math.round(OLD_META_LEVEL.base + OLD_META_LEVEL.perLevel * n + OLD_META_LEVEL.square * n * n);
  }
  m.level = 1;
  m.exp = total;
  for (let need = metaExpFor(m.level); m.exp >= need && m.level < MAX_META_LEVEL; need = metaExpFor(m.level)) {
    m.exp -= need;
    m.level++;
  }
}
