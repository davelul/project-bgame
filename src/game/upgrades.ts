/**
 * Valgkortene når du går opp et nivå i overlevelses-modus, og hva de gjør.
 *
 * Et kort kan lære deg en ny trylleformel, gjøre en formel du kan bedre
 * (en tilfeldig forbedring, som mer skade eller større område), eller
 * gjøre magikeren selv sterkere. Hver type kort har 15 nivåer.
 *
 * Ingen grafikk her: bare tallene, så det kan testes.
 */
import type { SpellId } from '../magic/spells';
import { tune } from '../balance/tune';

/** Høyeste nivå for hver type kort. */
export const MAX_LEVEL = tune('cards', 'MAX_LEVEL', 15);

export type UpgradeKind =
  | 'damage'
  | 'area'
  | 'count'
  | 'cooldown'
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
  fire: ['damage', 'area', 'count', 'cooldown'],
  shield: ['duration', 'recharge', 'pulse'],
  teleport: ['range', 'cooldown', 'shock'],
  cut: ['reach', 'cooldown'],
  meteor: ['damage', 'area', 'cooldown'],
  void: ['reach', 'cooldown', 'collapse'],
  eclipse: ['cooldown'],
};

/** Hvor mange ganger en forbedring kan tas (resten er uten tak opp til nivå 15). */
export const UPGRADE_CAP: Partial<Record<UpgradeKind, number>> = tune('cards', 'UPGRADE_CAP', {
  /** Flere kuler: høyst så mange ganger. */
  count: 4,
  /** Kortere ventetid: høyst så mange ganger. */
  cooldown: 8,
  /** Skjoldet lader fortere: høyst så mange ganger. */
  recharge: 8,
});

/** Hvor mye hver forbedring gir, per gang den er tatt. */
export const STEP = tune('cards', 'STEP', {
  /** Mer skade (andel per gang). */
  damage: 0.25,
  /** Større område (andel per gang). */
  area: 0.1,
  /** Kortere ventetid (ganges med dette per gang). */
  cooldown: 0.92,
  /** Skjoldet varer lenger (andel per gang). */
  duration: 0.2,
  /** Skjoldet lader opp fortere (ganges med dette per gang). */
  recharge: 0.88,
  /** Skjoldpulsen blir sterkere (andel per gang). */
  pulse: 0.6,
  /** Teleport når lenger (andel per gang). */
  range: 0.15,
  /** Skade fra smellet der du lander etter teleport. */
  shock: 30,
  /** Kuttet og det svarte hullet når lenger (andel per gang). */
  reach: 0.12,
  /** Det svarte hullet kollapser hardere (andel per gang). */
  collapse: 0.4,
} as const);

export type StatId = 'vitality' | 'swift' | 'magnet' | 'focus';
export const STAT_LIST: readonly StatId[] = ['vitality', 'swift', 'magnet', 'focus'];

export const STAT_STEP = tune('cards', 'STAT_STEP', {
  /** Mer liv (liv-poeng). */
  vitality: 10,
  /** Raskere (andel). */
  swift: 0.05,
  /** Større radius for exp (andel). */
  magnet: 0.15,
  /** Kortere ventetid på alt (ganges med). */
  focus: 0.96,
} as const);

export interface SpellProgress {
  level: number;
  picks: Partial<Record<UpgradeKind, number>>;
}

export interface Build {
  spells: Partial<Record<SpellId, SpellProgress>>;
  stats: Record<StatId, number>;
  /** Kort du har forvist for resten av runden («spell:fire», «stat:swift»). */
  banned: string[];
}

export function newBuild(start: readonly SpellId[]): Build {
  const b: Build = { spells: {}, stats: { vitality: 0, swift: 0, magnet: 0, focus: 0 }, banned: [] };
  for (const id of start) b.spells[id] = { level: 1, picks: {} };
  return b;
}

export type Card =
  | { type: 'learn'; spell: SpellId }
  | { type: 'upgrade'; spell: SpellId; kind: UpgradeKind; level: number }
  | { type: 'stat'; stat: StatId; level: number }
  | { type: 'heal' };

export function knows(b: Build, id: SpellId): boolean {
  return !!b.spells[id];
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
/** Hvor mye av livet livskortet gir tilbake (andel av maks). */
export const HEAL_AMOUNT = tune('cards', 'HEAL_AMOUNT', 0.4);

/**
 * Trekker `n` ulike kort. Nye formler, forbedringer og styrker til
 * magikeren blandes; ingen formel eller styrke kommer to ganger samtidig.
 */
export function rollCards(b: Build, all: readonly SpellId[], rng: () => number, n = 3, hurt = false, healChance = HEAL_CHANCE): Card[] {
  const pool: { w: number; make: () => Card }[] = [];
  for (const id of all) {
    if (b.banned.includes(`spell:${id}`)) continue;
    if (!knows(b, id)) pool.push({ w: 1.2, make: () => ({ type: 'learn', spell: id }) });
    else {
      const kinds = openKinds(b, id);
      if (kinds.length) {
        pool.push({
          w: 1,
          make: () => ({ type: 'upgrade', spell: id, kind: kinds[Math.floor(rng() * kinds.length)]!, level: b.spells[id]!.level + 1 }),
        });
      }
    }
  }
  for (const s of STAT_LIST) {
    if (b.stats[s] < MAX_LEVEL && !b.banned.includes(`stat:${s}`)) pool.push({ w: 0.7, make: () => ({ type: 'stat', stat: s, level: b.stats[s] + 1 }) });
  }
  const out: Card[] = [];
  while (out.length < n && pool.length) {
    let total = 0;
    for (const p of pool) total += p.w;
    let x = rng() * total;
    let pick = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      x -= pool[i]!.w;
      if (x < 0) {
        pick = i;
        break;
      }
    }
    out.push(pool[pick]!.make());
    pool.splice(pick, 1);
  }
  // Livet fylles bare opp av et heldig kort (i stedet for en oppgradering)
  if (out.length && hurt && rng() < healChance) out[Math.floor(rng() * out.length)] = { type: 'heal' };
  if (!out.length) out.push({ type: 'heal' });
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
    if (!b.spells[c.spell]) b.spells[c.spell] = { level: 1, picks: {} };
  } else if (c.type === 'upgrade') {
    const p = b.spells[c.spell];
    if (!p || p.level >= MAX_LEVEL) return;
    p.level++;
    p.picks[c.kind] = (p.picks[c.kind] ?? 0) + 1;
  } else if (c.type === 'stat') {
    b.stats[c.stat] = Math.min(MAX_LEVEL, b.stats[c.stat] + 1);
  }
}

// --- Hva forbedringene gir --------------------------------------------------

export function damageMul(b: Build, id: SpellId): number {
  return 1 + STEP.damage * picks(b, id, 'damage');
}

export function areaMul(b: Build, id: SpellId): number {
  return 1 + STEP.area * picks(b, id, 'area');
}

/** Hvor mange kuler/støt per kast. */
export function projectiles(b: Build, id: SpellId): number {
  return 1 + picks(b, id, 'count');
}

/** Ventetid ganges med dette (formelens egen forbedring og magikerens fokus). */
export function cooldownMul(b: Build, id: SpellId): number {
  return Math.pow(STEP.cooldown, picks(b, id, 'cooldown')) * Math.pow(STAT_STEP.focus, b.stats.focus);
}

export function durationMul(b: Build, id: SpellId): number {
  return 1 + STEP.duration * picks(b, id, 'duration');
}

export function rechargeMul(b: Build, id: SpellId): number {
  return Math.pow(STEP.recharge, picks(b, id, 'recharge')) * Math.pow(STAT_STEP.focus, b.stats.focus);
}

export function pulseMul(b: Build, id: SpellId): number {
  return 1 + STEP.pulse * picks(b, id, 'pulse');
}

export function rangeMul(b: Build, id: SpellId): number {
  return 1 + STEP.range * picks(b, id, 'range');
}

export function shockDamage(b: Build, id: SpellId): number {
  return STEP.shock * picks(b, id, 'shock');
}

export function reachMul(b: Build, id: SpellId): number {
  return 1 + STEP.reach * picks(b, id, 'reach');
}

export function collapseMul(b: Build, id: SpellId): number {
  return 1 + STEP.collapse * picks(b, id, 'collapse');
}

export function maxHp(b: Build, base: number): number {
  return base + STAT_STEP.vitality * b.stats.vitality;
}

export function speedMul(b: Build): number {
  return 1 + STAT_STEP.swift * b.stats.swift;
}

export function magnetMul(b: Build): number {
  return 1 + STAT_STEP.magnet * b.stats.magnet;
}

// --- Tekst på kortene --------------------------------------------------------

const COUNT_TEXT: Partial<Record<SpellId, string>> = {
  force: '+1 Force Blast per cast',
  fire: '+1 Fireball per cast',
};

const KIND_TEXT: Record<UpgradeKind, string> = {
  damage: `+${Math.round(STEP.damage * 100)}% damage`,
  area: `+${Math.round(STEP.area * 100)}% bigger blast`,
  count: '+1 per cast',
  cooldown: `${Math.round((1 - STEP.cooldown) * 100)}% shorter cooldown`,
  duration: `Lasts ${Math.round(STEP.duration * 100)}% longer`,
  recharge: `Recharges ${Math.round((1 - STEP.recharge) * 100)}% faster`,
  pulse: 'The pulse when you raise it deals more damage',
  range: `+${Math.round(STEP.range * 100)}% longer jump`,
  shock: 'A blast where you land hurts the monsters around you',
  reach: `+${Math.round(STEP.reach * 100)}% longer reach`,
  collapse: `The collapse hits ${Math.round(STEP.collapse * 100)}% harder`,
};

export function upgradeText(id: SpellId, kind: UpgradeKind): string {
  if (kind === 'count') return COUNT_TEXT[id] ?? KIND_TEXT.count;
  if (kind === 'reach' && id === 'void') return `Pulls monsters from ${Math.round(STEP.reach * 100)}% farther away`;
  if (kind === 'reach' && id === 'cut') return `The cut reaches ${Math.round(STEP.reach * 100)}% farther`;
  return KIND_TEXT[kind];
}

export const STAT_INFO: Record<StatId, { name: string; text: string }> = {
  vitality: { name: 'Vitality', text: `+${STAT_STEP.vitality} max life` },
  swift: { name: 'Swift Feet', text: `+${Math.round(STAT_STEP.swift * 100)}% speed` },
  magnet: { name: 'Magnet', text: `Exp orbs come to you from ${Math.round(STAT_STEP.magnet * 100)}% farther away` },
  focus: { name: 'Focus', text: `${Math.round((1 - STAT_STEP.focus) * 100)}% shorter cooldown on all spells` },
};
