/**
 * Valgkortene når du går opp et nivå i overlevelses-modus, og hva de gjør.
 *
 * Modell 1 + sjeldenhet i fire farger (Common hvit / Uncommon grønn / Rare blå / Epic lilla):
 * - Du starter med grunnformelen og lærer opplåste formler via «New spell!»-kort
 *   (opptil `MAX_RUN_SPELLS` formler per runde så builden holdes stram).
 * - Oppgraderings- og magikerkort ruller Common (55%), Uncommon (27%), Rare (13%)
 *   eller Epic (5%), og gir ×1, ×1,5, ×2 og ×3 av grunnverdien.
 *   Skattekister fra bosser garanterer minst Rare (70% Rare / 30% Epic).
 *
 * Ingen grafikk her: bare tallene, så det kan testes.
 */
import { isPassive, type SpellId } from '../magic/spells';
import { tune } from '../balance/tune';

/** Høyeste nivå for hver formel. */
export const MAX_LEVEL = tune('cards', 'MAX_LEVEL', 15);

/** Maks antall formler du kan ha samtidig i én runde (holder kort-poolen stram). */
export const MAX_RUN_SPELLS = tune('cards', 'MAX_RUN_SPELLS', 6);

/** Maks antall passive formler i én runde (de teller også med i `MAX_RUN_SPELLS`). */
export const MAX_RUN_PASSIVES = tune('cards', 'MAX_RUN_PASSIVES', 4);

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic';
/** Sjeldenhetene fra vanligst til sjeldnest. */
export const RARITY_LIST: readonly Rarity[] = ['common', 'uncommon', 'rare', 'epic'];

/** Sannsynlighet for hver sjeldenhet på vanlige nivå-kort og boss-kister. */
export const RARITY_CHANCE = tune('cards', 'RARITY_CHANCE', {
  /** Vanlig level-up: andel Uncommon, Rare og Epic (resten er Common). */
  uncommon: 0.27,
  rare: 0.13,
  epic: 0.05,
  /** Boss-skattekiste: andel Epic (resten er Rare — aldri Common eller Uncommon). */
  chestEpic: 0.3,
} as const);

/**
 * Hvor mye mer et kort gir etter sjeldenhet (Common = 1). Gjelder alle
 * oppgraderingskort: «større område» på 12 % blir 18 %, 24 % og 36 %.
 */
export const RARITY_MUL: Record<Rarity, number> = tune('cards', 'RARITY_MUL', {
  common: 1,
  uncommon: 1.5,
  rare: 2,
  epic: 3,
});

/** Ventetiden på en formel kan aldri bli kortere enn denne andelen av grunnverdien, uansett hvor mange kort du tar. */
export const COOLDOWN_FLOOR = tune('cards', 'COOLDOWN_FLOOR', 0.3);

export type UpgradeKind =
  | 'damage'
  | 'area'
  | 'count'
  | 'cooldown'
  | 'charge'
  | 'strength'
  | 'charges'
  | 'duration'
  | 'recharge'
  | 'pulse'
  | 'range'
  | 'shock'
  | 'reach'
  | 'collapse';

/** Hvilke forbedringer hver formel kan få. */
export const SPELL_UPGRADES: Record<SpellId, readonly UpgradeKind[]> = {
  force: ['damage', 'area', 'count', 'cooldown'],
  fire: ['damage', 'area', 'count', 'cooldown', 'charge'],
  solarBeam: ['damage', 'area', 'duration', 'cooldown'],
  gravityCrush: ['damage', 'area', 'cooldown'],
  // Ventetiden gjelder både tiden mellom smellene og tiden før du kan ofre på nytt
  demonSkull: ['damage', 'area', 'cooldown'],
  shield: ['strength', 'pulse', 'area', 'cooldown'],
  teleport: ['range', 'damage', 'area', 'cooldown', 'charges'],
  slimePulse: ['damage', 'area', 'cooldown'],
  arcaneOrbs: ['damage', 'count', 'area'],
  chainSpark: ['damage', 'count', 'cooldown'],
  rootSpikes: ['damage', 'area', 'cooldown'],
  // Pausede formler (beholdes for fremtidige kart)
  cut: ['reach', 'cooldown'],
  meteor: ['damage', 'area', 'cooldown'],
  void: ['reach', 'cooldown', 'collapse'],
  eclipse: ['cooldown'],
};

/** Hvor mange ganger en forbedring kan tas per formel. */
export const UPGRADE_CAP: Partial<Record<UpgradeKind, number>> = tune('cards', 'UPGRADE_CAP', {
  /** Større område: høyst så mange ganger. */
  area: 6,
  /** Flere kuler: høyst så mange ganger. */
  count: 4,
  /** Kortere ventetid: høyst så mange ganger. */
  cooldown: 6,
  /** Raskere lading (Ildkule): høyst så mange ganger. */
  charge: 3,
  /** Ekstra Blink-ladning (kun Epic): høyst så mange ganger. */
  charges: 2,
  /** Skjold-HP: høyst så mange ganger. */
  strength: 6,
  /** Skjoldet lader fortere: høyst så mange ganger. */
  recharge: 6,
  /** Varighet / rekkevidde: høyst så mange ganger. */
  duration: 6,
  range: 6,
});

/** Basisverdi per forbedring (Common). Uncommon/Rare/Epic ganges opp med `RARITY_MUL`. */
export const STEP = tune('cards', 'STEP', {
  /** Mer skade (andel på Common). */
  damage: 0.2,
  /** Større område (andel på Common). */
  area: 0.12,
  /** Kortere ventetid (andel reduksjon på Common). */
  cooldown: 0.08,
  /** Raskere Fireball-lading (andel reduksjon på Common). */
  charge: 0.12,
  /** Mer skjold-HP på Arcane Aegis (andel på Common). */
  strength: 0.25,
  /** Skjoldet varer lenger (andel på Common). */
  duration: 0.18,
  /** Skjoldet lader opp fortere (andel reduksjon på Common). */
  recharge: 0.1,
  /** Shatter Nova-skade blir sterkere (andel på Common). */
  pulse: 0.3,
  /** Teleport når lenger (andel på Common). */
  range: 0.15,
  /** Skade fra smellet der du lander etter teleport (Common). */
  shock: 30,
  /** Kuttet og det svarte hullet når lenger (andel på Common). */
  reach: 0.12,
  /** Det svarte hullet kollapser hardere (andel på Common). */
  collapse: 0.35,
} as const);

/** Ekstra skade når «+1 Projectile» ruller Epic. */
export const EPIC_COUNT_BONUS = 0.15;

export function upgradeAmount(kind: UpgradeKind, rarity: Rarity): number {
  if (kind === 'count' || kind === 'charges') return 1;
  if (kind === 'cooldown' || kind === 'recharge' || kind === 'charge') {
    // Ett enkelt kort kutter aldri mer enn 40 %, så ventetiden ikke forsvinner på ett valg
    const base = STEP[kind];
    return Math.min(0.4, Math.round(base * RARITY_MUL[rarity] * 100) / 100);
  }
  const base = STEP[kind];
  if (kind === 'shock') return Math.round(base * RARITY_MUL[rarity]);
  return Math.round(base * RARITY_MUL[rarity] * 100) / 100;
}

export type StatId = 'might' | 'swift' | 'vitality' | 'endurance' | 'focus' | 'wisdom' | 'magnet' | 'crit';
export const STAT_LIST: readonly StatId[] = ['might', 'swift', 'vitality', 'endurance', 'focus', 'wisdom', 'magnet', 'crit'];

export const STAT_CAP: Record<StatId, number> = tune('cards', 'STAT_CAP', {
  /** Arcane Might (all skade): maks antall ganger per runde. */
  might: 8,
  /** Swift Feet (fart): maks antall ganger per runde. */
  swift: 6,
  /** Vitality (maks liv): maks antall ganger per runde. */
  vitality: 8,
  /** Endurance (stamina & regen): maks antall ganger per runde. */
  endurance: 5,
  /** Focus (alle cooldowns): maks antall ganger per runde. */
  focus: 6,
  /** Wisdom (mer exp): maks antall ganger per runde. */
  wisdom: 5,
  /** Magnet (pickup-radius): maks antall ganger per runde. */
  magnet: 5,
  /** Critical Spark (crit chance): maks antall ganger per runde. */
  crit: 6,
});

/** Verdier per sjeldenhet for hvert globale magiker-kort. */
export const STAT_VALUES: Record<StatId, Record<Rarity, number>> = tune('cards', 'STAT_VALUES', {
  /** All spell damage (andel). */
  might: { common: 0.1, uncommon: 0.15, rare: 0.2, epic: 0.3 },
  /** Gang- og løpefart (andel). */
  swift: { common: 0.05, uncommon: 0.08, rare: 0.1, epic: 0.15 },
  /** Maks liv (liv-poeng, healer også det samme). */
  vitality: { common: 15, uncommon: 22, rare: 30, epic: 45 },
  /** Maks stamina og regen-hastighet (andel). */
  endurance: { common: 0.15, uncommon: 0.22, rare: 0.3, epic: 0.45 },
  /** Kortere ventetid på alle formler (andel reduksjon). */
  focus: { common: 0.05, uncommon: 0.08, rare: 0.1, epic: 0.15 },
  /** Mer exp fra alt (andel). */
  wisdom: { common: 0.1, uncommon: 0.15, rare: 0.2, epic: 0.3 },
  /** Større radius for exp-kuler (andel). */
  magnet: { common: 0.2, uncommon: 0.3, rare: 0.4, epic: 0.6 },
  /** Sjanse for kritisk treff (andel). */
  crit: { common: 0.05, uncommon: 0.08, rare: 0.1, epic: 0.15 },
});

export interface SpellProgress {
  level: number;
  picks: Partial<Record<UpgradeKind, number>>;
  /** Samlet verdi fra alle valgte Common/Rare/Epic-kort for hver oppgradering. */
  value: Partial<Record<UpgradeKind, number>>;
}

export interface Build {
  spells: Partial<Record<SpellId, SpellProgress>>;
  /** Antall ganger hvert magiker-kort er tatt. */
  stats: Record<StatId, number>;
  /** Samlet effekt av magiker-kortene (støtter Common/Rare/Epic). */
  statValue: Record<StatId, number>;
  /** Multiplikativ ventetid-faktor fra Focus-kort (starter på 1). */
  focusMul: number;
  /** Kort du har forvist for resten av runden («spell:fire», «stat:swift»). */
  banned: string[];
}

function zeroStats(): Record<StatId, number> {
  return { might: 0, swift: 0, vitality: 0, endurance: 0, focus: 0, wisdom: 0, magnet: 0, crit: 0 };
}

export function newBuild(start: readonly SpellId[]): Build {
  const b: Build = { spells: {}, stats: zeroStats(), statValue: zeroStats(), focusMul: 1, banned: [] };
  for (const id of start) b.spells[id] = { level: 1, picks: {}, value: {} };
  return b;
}

export type Card =
  | { type: 'learn'; spell: SpellId }
  | { type: 'upgrade'; spell: SpellId; kind: UpgradeKind; level: number; rarity: Rarity }
  | { type: 'stat'; stat: StatId; level: number; rarity: Rarity }
  | { type: 'heal'; rarity: Rarity };

export function knows(b: Build, id: SpellId): boolean {
  return !!b.spells[id];
}

export function spellCount(b: Build): number {
  return Object.keys(b.spells).length;
}

/** Hvor mange passive formler du har i runden. */
export function passiveCount(b: Build): number {
  let n = 0;
  for (const id of Object.keys(b.spells) as SpellId[]) if (isPassive(id)) n++;
  return n;
}

/** Hvor mange ganger forbedringen er tatt for formelen. */
export function picks(b: Build, id: SpellId, kind: UpgradeKind): number {
  return b.spells[id]?.picks[kind] ?? 0;
}

/** Forbedringene formelen fortsatt kan få. */
export function openKinds(b: Build, id: SpellId): UpgradeKind[] {
  const p = b.spells[id];
  if (!p || p.level >= MAX_LEVEL) return [];
  return SPELL_UPGRADES[id].filter((k) => (p.picks[k] ?? 0) < (UPGRADE_CAP[k] ?? Infinity));
}

/** Hvor ofte et heldig livskort er blant kortene (når du ikke har fullt liv). */
export const HEAL_CHANCE = tune('cards', 'HEAL_CHANCE', 0.16);
/** De første nivåene i en runde (til og med dette) viser alltid minst ett kort til en formel du har. */
export const SURE_UPGRADE_LEVELS = tune('cards', 'SURE_UPGRADE_LEVELS', 4);
/** Hvor mye av livet livskortet gir tilbake per sjeldenhet (andel av maks). */
export const HEAL_BY_RARITY: Record<Rarity, number> = tune('cards', 'HEAL_BY_RARITY', {
  common: 0.35,
  uncommon: 0.45,
  rare: 0.6,
  epic: 1.0,
});
/** Standard helbredelse (for eldre referanser). */
export const HEAL_AMOUNT = HEAL_BY_RARITY.common;

/** Flaks fra talentene: ekstra sjanse (0–1) for Rare/Epic på vanlige kort, og for Epic i skattekister. */
export interface RarityLuck {
  rare?: number;
  chestEpic?: number;
}

/**
 * Trekker sjeldenheten til et kort. `chest = true` gir minst Rare. `luck.rare`
 * legges til sjansen for Rare og Epic (delt i samme forhold som de har fra før),
 * og tas fra Common.
 */
export function rollRarity(rng: () => number, chest = false, luck?: RarityLuck): Rarity {
  const r = rng();
  if (chest) return r < Math.min(1, RARITY_CHANCE.chestEpic + (luck?.chestEpic ?? 0)) ? 'epic' : 'rare';
  const good = RARITY_CHANCE.epic + RARITY_CHANCE.rare;
  const lift = good > 0 ? Math.min(1, good + (luck?.rare ?? 0)) / good : 1;
  const epic = RARITY_CHANCE.epic * lift;
  const rare = RARITY_CHANCE.rare * lift;
  if (r < epic) return 'epic';
  if (r < epic + rare) return 'rare';
  if (r < epic + rare + RARITY_CHANCE.uncommon) return 'uncommon';
  return 'common';
}

/**
 * Trekker `n` ulike kort. Nye formler (opptil `MAX_RUN_SPELLS`), oppgraderinger
 * med Common/Rare/Epic og globale magiker-kort blandes; ingen formel eller
 * styrke kommer to ganger samtidig. `chest = true` garanterer minst Rare.
 * `ensureUpgrade = true` (de første nivåene i en runde) gir alltid minst ett
 * kort som forbedrer en formel du allerede har.
 */
export function rollCards(
  b: Build,
  all: readonly SpellId[],
  rng: () => number,
  n = 3,
  hurt = false,
  healChance = HEAL_CHANCE,
  chest = false,
  ensureUpgrade = false,
  luck?: RarityLuck,
): Card[] {
  const canLearnMore = spellCount(b) < MAX_RUN_SPELLS;
  const canLearnPassive = passiveCount(b) < MAX_RUN_PASSIVES;
  const pool: { w: number; upgrade?: boolean; make: () => Card }[] = [];
  for (const id of all) {
    if (b.banned.includes(`spell:${id}`)) continue;
    if (!knows(b, id)) {
      if (canLearnMore && (canLearnPassive || !isPassive(id))) pool.push({ w: 1.35, make: () => ({ type: 'learn', spell: id }) });
    } else {
      const kinds = openKinds(b, id);
      if (kinds.length) {
        pool.push({
          w: 1.15,
          upgrade: true,
          make: () => {
            const kind = kinds[Math.floor(rng() * kinds.length)]!;
            let rarity = rollRarity(rng, chest, luck);
            // +1 Projectile er alltid minst Rare, og +1 Blink Charge er alltid Epic!
            if (kind === 'count' && (rarity === 'common' || rarity === 'uncommon')) rarity = 'rare';
            if (kind === 'charges') rarity = 'epic';
            return { type: 'upgrade', spell: id, kind, level: b.spells[id]!.level + 1, rarity };
          },
        });
      }
    }
  }
  for (const s of STAT_LIST) {
    if (b.stats[s] < STAT_CAP[s] && !b.banned.includes(`stat:${s}`)) {
      pool.push({
        w: 0.65,
        make: () => ({ type: 'stat', stat: s, level: b.stats[s] + 1, rarity: rollRarity(rng, chest, luck) }),
      });
    }
  }
  const out: Card[] = [];
  // Det første kortet er sikret en formel du har (hvis noen kan forbedres)
  let sure = ensureUpgrade && n > 0 && pool.some((p) => p.upgrade);
  const kept = sure ? 1 : 0;
  while (out.length < n && pool.length) {
    let total = 0;
    for (const p of pool) if (!sure || p.upgrade) total += p.w;
    let x = rng() * total;
    let pick = -1;
    for (let i = 0; i < pool.length; i++) {
      if (sure && !pool[i]!.upgrade) continue;
      pick = i;
      x -= pool[i]!.w;
      if (x < 0) break;
    }
    sure = false;
    out.push(pool[pick]!.make());
    pool.splice(pick, 1);
  }
  // Livet fylles bare opp av et heldig kort (i stedet for en oppgradering, men aldri det sikrede kortet)
  if (out.length > kept && hurt && rng() < healChance) {
    out[kept + Math.floor(rng() * (out.length - kept))] = { type: 'heal', rarity: rollRarity(rng, chest, luck) };
  }
  if (!out.length) out.push({ type: 'heal', rarity: rollRarity(rng, chest, luck) });
  return out;
}

/** Nøkkelen et kort forvises med (null for livskortet). */
export function banKey(c: Card): string | null {
  if (c.type === 'learn' || c.type === 'upgrade') return `spell:${c.spell}`;
  if (c.type === 'stat') return `stat:${c.stat}`;
  return null;
}

export function applyCard(b: Build, c: Card): void {
  if (c.type === 'learn') {
    if (!b.spells[c.spell]) b.spells[c.spell] = { level: 1, picks: {}, value: {} };
  } else if (c.type === 'upgrade') {
    const p = b.spells[c.spell];
    if (!p || p.level >= MAX_LEVEL) return;
    p.level++;
    p.picks[c.kind] = (p.picks[c.kind] ?? 0) + 1;
    const amt = upgradeAmount(c.kind, c.rarity);
    if (c.kind === 'cooldown' || c.kind === 'recharge' || c.kind === 'charge') {
      const cur = p.value[c.kind] ?? 1;
      p.value[c.kind] = cur * (1 - amt);
    } else {
      p.value[c.kind] = (p.value[c.kind] ?? 0) + amt;
      // Epic +1 Projectile gir også +15% skade på formelen
      if (c.kind === 'count' && c.rarity === 'epic') {
        p.value.damage = (p.value.damage ?? 0) + EPIC_COUNT_BONUS;
      }
    }
  } else if (c.type === 'stat') {
    if (b.stats[c.stat] >= STAT_CAP[c.stat]) return;
    b.stats[c.stat]++;
    const amt = STAT_VALUES[c.stat][c.rarity];
    if (c.stat === 'focus') b.focusMul *= 1 - amt;
    else b.statValue[c.stat] += amt;
  }
}

// --- Hva forbedringene gir --------------------------------------------------

/** Global skadefaktor fra Arcane Might-kortene. */
export function globalDamageMul(b: Build): number {
  return 1 + b.statValue.might;
}

export function damageMul(b: Build, id: SpellId): number {
  return (1 + (b.spells[id]?.value.damage ?? 0)) * globalDamageMul(b);
}

export function areaMul(b: Build, id: SpellId): number {
  return 1 + (b.spells[id]?.value.area ?? 0);
}

/** Hvor mange kuler/støt per kast. */
export function projectiles(b: Build, id: SpellId): number {
  return 1 + Math.round(b.spells[id]?.value.count ?? 0);
}

/** Ventetid ganges med dette (formelens egen forbedring og magikerens fokus). */
export function cooldownMul(b: Build, id: SpellId): number {
  return Math.max(COOLDOWN_FLOOR, (b.spells[id]?.value.cooldown ?? 1) * b.focusMul);
}

/** Ladetid-multiplikator for Fireball (lavere = raskere lading). */
export function chargeMul(b: Build, id: SpellId): number {
  return Math.max(COOLDOWN_FLOOR, b.spells[id]?.value.charge ?? 1);
}

export function durationMul(b: Build, id: SpellId): number {
  return 1 + (b.spells[id]?.value.duration ?? 0);
}

/** Skjold-HP multiplikator (Arcane Aegis). */
export function strengthMul(b: Build, id: SpellId): number {
  return 1 + (b.spells[id]?.value.strength ?? 0);
}

/** Antall Blink-ladninger (1 fra start, +1 per Epic charges-kort). */
export function blinkCharges(b: Build): number {
  return 1 + Math.round(b.spells.teleport?.value.charges ?? 0);
}

export function rechargeMul(b: Build, id: SpellId): number {
  return Math.max(COOLDOWN_FLOOR, (b.spells[id]?.value.recharge ?? 1) * b.focusMul);
}

export function pulseMul(b: Build, id: SpellId): number {
  return 1 + (b.spells[id]?.value.pulse ?? 0);
}

export function rangeMul(b: Build, id: SpellId): number {
  return 1 + (b.spells[id]?.value.range ?? 0);
}

export function shockDamage(b: Build, id: SpellId): number {
  return (b.spells[id]?.value.shock ?? 0) * globalDamageMul(b);
}

export function reachMul(b: Build, id: SpellId): number {
  return 1 + (b.spells[id]?.value.reach ?? 0);
}

export function collapseMul(b: Build, id: SpellId): number {
  return 1 + (b.spells[id]?.value.collapse ?? 0);
}

export function maxHp(b: Build, base: number): number {
  return base + Math.round(b.statValue.vitality);
}

export function speedMul(b: Build): number {
  return 1 + b.statValue.swift;
}

export function staminaMul(b: Build): number {
  return 1 + b.statValue.endurance;
}

export function magnetMul(b: Build): number {
  return 1 + b.statValue.magnet;
}

export function expGainMul(b: Build): number {
  return 1 + b.statValue.wisdom;
}

export function critChanceBonus(b: Build): number {
  return b.statValue.crit;
}

export function healFraction(rarity: Rarity, extra = 0): number {
  return Math.min(1, HEAL_BY_RARITY[rarity] + extra);
}

// --- Tekst på kortene --------------------------------------------------------

const pct = (x: number) => Math.round(x * 100);

const COUNT_NAME: Partial<Record<SpellId, string>> = {
  force: 'Force Blast',
  fire: 'Fireball',
};

export function upgradeText(id: SpellId, kind: UpgradeKind, rarity: Rarity = 'common'): string {
  const v = upgradeAmount(kind, rarity);
  if (kind === 'count') {
    const label = id === 'arcaneOrbs' ? '+1 orb in orbit' : id === 'chainSpark' ? '+1 jump' : COUNT_NAME[id] ? `+1 ${COUNT_NAME[id]} per cast` : '+1 per cast';
    return rarity === 'epic' ? `${label} and +${pct(EPIC_COUNT_BONUS)}% damage` : label;
  }
  if (kind === 'charges') return '+1 Blink charge';
  if (kind === 'strength') return `+${pct(v)}% Shield HP`;
  if (kind === 'damage') return id === 'teleport' ? `+${pct(v)}% rift implosion damage` : id === 'demonSkull' ? `+${pct(v)}% skull explosion damage` : `+${pct(v)}% damage`;
  if (kind === 'area')
    return id === 'shield'
      ? `+${pct(v)}% bigger Shatter Nova`
      : id === 'teleport'
        ? `+${pct(v)}% bigger rift radius`
        : id === 'solarBeam'
          ? `+${pct(v)}% wider & longer beam`
          : id === 'gravityCrush'
            ? `+${pct(v)}% wider zone`
            : id === 'demonSkull'
              ? `+${pct(v)}% bigger skull explosions`
            : id === 'arcaneOrbs'
              ? `+${pct(v)}% wider orbit & bigger orbs`
              : id === 'rootSpikes'
                ? `+${pct(v)}% wider patch of roots`
                : `+${pct(v)}% bigger blast & AoE`;
  if (kind === 'cooldown') return id === 'demonSkull' ? `${pct(v)}% less time between skull explosions` : `${pct(v)}% shorter cooldown`;
  if (kind === 'charge') return `${pct(v)}% faster charge time`;
  if (kind === 'duration') return `Lasts ${pct(v)}% longer`;
  if (kind === 'recharge') return `Recharges ${pct(v)}% faster`;
  if (kind === 'pulse') return `+${pct(v)}% stronger Shatter Nova damage`;
  if (kind === 'range') return `+${pct(v)}% longer Blink range`;
  if (kind === 'shock') return `Landing blast deals +${Math.round(v)} damage`;
  if (kind === 'reach') return id === 'void' ? `Pulls monsters from ${pct(v)}% farther away` : `Reaches ${pct(v)}% farther`;
  return `Collapse hits ${pct(v)}% harder`;
}

export const STAT_NAME: Record<StatId, string> = {
  might: 'Arcane Might',
  swift: 'Swift Feet',
  vitality: 'Vitality',
  endurance: 'Endurance',
  focus: 'Focus',
  wisdom: 'Wisdom',
  magnet: 'Magnet',
  crit: 'Critical Spark',
};

export function statText(stat: StatId, rarity: Rarity = 'common'): string {
  const v = STAT_VALUES[stat][rarity];
  switch (stat) {
    case 'might':
      return `+${pct(v)}% damage on all spells`;
    case 'swift':
      return `+${pct(v)}% move speed`;
    case 'vitality':
      return `+${Math.round(v)} max life (and heal ${Math.round(v)})`;
    case 'endurance':
      return `+${pct(v)}% max stamina & regen`;
    case 'focus':
      return `${pct(v)}% shorter cooldown on all spells`;
    case 'wisdom':
      return `+${pct(v)}% more exp from everything`;
    case 'magnet':
      return `+${pct(v)}% exp pickup radius`;
    case 'crit':
      return `+${pct(v)}% critical hit chance (1.75×)`;
  }
}
