import { describe, expect, it } from 'vitest';
import { createRng } from '../core/random';
import { FOREST_SPELLS, isPassive, type SpellId } from '../magic/spells';
import {
  applyCard,
  blinkCharges,
  chargeMul,
  cooldownMul,
  critChanceBonus,
  damageMul,
  expGainMul,
  knows,
  MAX_LEVEL,
  MAX_RUN_SPELLS,
  maxHp,
  newBuild,
  openKinds,
  passiveCount,
  MAX_RUN_PASSIVES,
  projectiles,
  RARITY_CHANCE,
  RARITY_LIST,
  RARITY_MUL,
  COOLDOWN_FLOOR,
  HEAL_BY_RARITY,
  STAT_VALUES,
  STEP,
  rollCards,
  rollRarity,
  upgradeAmount,
  SPELL_UPGRADES,
  staminaMul,
  STAT_CAP,
  STAT_LIST,
  statText,
  strengthMul,
  UPGRADE_CAP,
  upgradeText,
  type Card,
} from './upgrades';

describe('valgkortene (Modell 1 + Common/Rare/Epic)', () => {
  it('starter med bare kraftstøt', () => {
    const b = newBuild(['force']);
    expect(knows(b, 'force')).toBe(true);
    expect(knows(b, 'fire')).toBe(false);
  });

  it('gir tre ulike kort og respekterer maks formler per runde', () => {
    const rng = createRng(4);
    for (let n = 0; n < 50; n++) {
      const cards = rollCards(newBuild(['force']), FOREST_SPELLS, rng);
      expect(cards).toHaveLength(3);
      const keys = cards.map((c) => (c.type === 'learn' || c.type === 'upgrade' ? `s:${c.spell}` : c.type === 'stat' ? `t:${c.stat}` : 'heal'));
      expect(new Set(keys).size).toBe(3);
    }
    // Fullt på MAX_RUN_SPELLS? Ingen nye learn-kort
    const full = newBuild(['force', 'fire', 'shield', 'teleport', 'slimePulse', 'cut']);
    expect(Object.keys(full.spells)).toHaveLength(MAX_RUN_SPELLS);
    for (let n = 0; n < 30; n++) {
      const cards = rollCards(full, ['force', 'fire', 'shield', 'teleport', 'slimePulse', 'cut', 'meteor'], rng);
      expect(cards.some((c) => c.type === 'learn')).toBe(false);
    }
  });

  it('de første nivåene viser alltid et kort til en formel du har, også når du er skadet', () => {
    const rng = createRng(11);
    let without = 0;
    for (let n = 0; n < 200; n++) {
      const b = newBuild(['force']);
      const sure = rollCards(b, FOREST_SPELLS, rng, 3, true, 1, false, true);
      expect(sure).toHaveLength(3);
      expect(sure.some((c) => c.type === 'upgrade' && c.spell === 'force')).toBe(true);
      // Fortsatt tre ulike kort
      const keys = sure.map((c) => (c.type === 'learn' || c.type === 'upgrade' ? `s:${c.spell}` : c.type === 'stat' ? `t:${c.stat}` : 'heal'));
      expect(new Set(keys).size).toBe(3);
      if (!rollCards(b, FOREST_SPELLS, rng).some((c) => c.type === 'upgrade')) without++;
    }
    // Uten sikringen hender det at ingen av kortene gjelder en formel du har
    expect(without).toBeGreaterThan(0);
  });

  it('Common < Rare < Epic gir sterkere effekt, og Epic +1 projectile gir bonus-skade', () => {
    const cBuild = newBuild(['fire']);
    const eBuild = newBuild(['fire']);
    applyCard(cBuild, { type: 'upgrade', spell: 'fire', kind: 'damage', level: 2, rarity: 'common' });
    applyCard(eBuild, { type: 'upgrade', spell: 'fire', kind: 'damage', level: 2, rarity: 'epic' });
    expect(damageMul(eBuild, 'fire')).toBeGreaterThan(damageMul(cBuild, 'fire'));

    applyCard(eBuild, { type: 'upgrade', spell: 'fire', kind: 'count', level: 3, rarity: 'epic' });
    expect(projectiles(eBuild, 'fire')).toBe(2);
    expect(damageMul(eBuild, 'fire')).toBeGreaterThan(1.45);
  });

  it('fire farger: Common, Uncommon, Rare og Epic gir ×1, ×1,5, ×2 og ×3', () => {
    expect(RARITY_LIST).toEqual(['common', 'uncommon', 'rare', 'epic']);
    // «Større område»: 12 % blir 18 %, 24 % og 36 %
    expect(RARITY_LIST.map((r) => upgradeAmount('area', r))).toEqual([0.12, 0.18, 0.24, 0.36]);
    expect(upgradeAmount('damage', 'epic')).toBeCloseTo(STEP.damage * RARITY_MUL.epic);
    expect(upgradeText('force', 'area', 'epic')).toContain('36%');
    // Hver farge er bedre enn den forrige, på alle kort
    for (const s of STAT_LIST) {
      for (let i = 1; i < RARITY_LIST.length; i++) {
        expect(STAT_VALUES[s][RARITY_LIST[i]!], s).toBeGreaterThan(STAT_VALUES[s][RARITY_LIST[i - 1]!]);
      }
    }
    for (let i = 1; i < RARITY_LIST.length; i++) {
      expect(HEAL_BY_RARITY[RARITY_LIST[i]!]).toBeGreaterThan(HEAL_BY_RARITY[RARITY_LIST[i - 1]!]);
      expect(upgradeAmount('cooldown', RARITY_LIST[i]!)).toBeGreaterThan(upgradeAmount('cooldown', RARITY_LIST[i - 1]!));
    }
    // +1 per kast og +1 Blink-ladning er alltid én
    expect(upgradeAmount('count', 'epic')).toBe(1);
  });

  it('ruller alle fire farger omtrent så ofte som tabellen sier, og kister gir aldri under Rare', () => {
    const rng = createRng(21);
    const seen = { common: 0, uncommon: 0, rare: 0, epic: 0 };
    const N = 20000;
    for (let n = 0; n < N; n++) seen[rollRarity(rng)]++;
    expect(seen.epic / N).toBeCloseTo(RARITY_CHANCE.epic, 1);
    expect(seen.rare / N).toBeCloseTo(RARITY_CHANCE.rare, 1);
    expect(seen.uncommon / N).toBeCloseTo(RARITY_CHANCE.uncommon, 1);
    expect(seen.common).toBeGreaterThan(seen.uncommon);
    expect(seen.uncommon).toBeGreaterThan(seen.rare);
    expect(seen.rare).toBeGreaterThan(seen.epic);
    expect(seen.epic).toBeGreaterThan(0);
    for (let n = 0; n < 500; n++) expect(['rare', 'epic']).toContain(rollRarity(rng, true));
  });

  it('flaks fra talentene gir flere Rare og Epic, og flere Epic i kistene', () => {
    const N = 20000;
    const good = (luck?: { rare?: number; chestEpic?: number }, chest = false): number => {
      const rng = createRng(33);
      let n = 0;
      for (let i = 0; i < N; i++) {
        const r = rollRarity(rng, chest, luck);
        if (chest ? r === 'epic' : r === 'rare' || r === 'epic') n++;
      }
      return n / N;
    };
    const base = RARITY_CHANCE.rare + RARITY_CHANCE.epic;
    expect(good()).toBeCloseTo(base, 1);
    expect(good({ rare: 0.1 })).toBeCloseTo(base + 0.1, 1);
    expect(good({ rare: 0.1 })).toBeGreaterThan(good() + 0.07);
    expect(good({ chestEpic: 0.25 }, true)).toBeCloseTo(RARITY_CHANCE.chestEpic + 0.25, 1);
    // Aldri over 100 %
    expect(good({ rare: 5 })).toBeLessThanOrEqual(1);
  });

  it('ventetiden kan aldri bli kortere enn gulvet, selv med bare Epic-kort', () => {
    const b = newBuild(['force']);
    for (let n = 0; n < 6; n++) applyCard(b, { type: 'upgrade', spell: 'force', kind: 'cooldown', level: n + 2, rarity: 'epic' });
    for (let n = 0; n < 6; n++) applyCard(b, { type: 'stat', stat: 'focus', level: n + 1, rarity: 'epic' });
    expect(cooldownMul(b, 'force')).toBe(COOLDOWN_FLOOR);
    const one = newBuild(['force']);
    applyCard(one, { type: 'upgrade', spell: 'force', kind: 'cooldown', level: 2, rarity: 'epic' });
    expect(cooldownMul(one, 'force')).toBeCloseTo(1 - STEP.cooldown * RARITY_MUL.epic);
  });

  it('boss-kister garanterer minst Rare på oppgraderinger', () => {
    const b = newBuild(['force', 'fire']);
    const rng = createRng(19);
    for (let i = 0; i < 60; i++) {
      const cards = rollCards(b, ['force', 'fire'], rng, 3, false, 0, true);
      for (const c of cards) {
        if (c.type !== 'learn') expect(['rare', 'epic']).toContain(c.rarity);
      }
    }
  });

  it('stopper på maks nivå og respekterer alle tak', () => {
    const b = newBuild(FOREST_SPELLS);
    const rng = createRng(11);
    for (let n = 0; n < 2000; n++) {
      const cards = rollCards(b, FOREST_SPELLS, rng);
      applyCard(b, cards[0]!);
    }
    for (const id of FOREST_SPELLS) {
      const p = b.spells[id]!;
      expect(p.level).toBeLessThanOrEqual(MAX_LEVEL);
      for (const k of SPELL_UPGRADES[id]) expect(p.picks[k] ?? 0).toBeLessThanOrEqual(UPGRADE_CAP[k] ?? MAX_LEVEL);
    }
    for (const s of STAT_LIST) expect(b.stats[s]).toBeLessThanOrEqual(STAT_CAP[s]);
  });

  it('gir et livskort når alt er fullt', () => {
    const b = newBuild(FOREST_SPELLS);
    for (const id of FOREST_SPELLS) b.spells[id]!.level = MAX_LEVEL;
    for (const s of STAT_LIST) b.stats[s] = STAT_CAP[s];
    const cards: Card[] = rollCards(b, FOREST_SPELLS, createRng(1));
    expect(cards).toHaveLength(1);
    expect(cards[0]!.type).toBe('heal');
    expect(openKinds(b, 'fire')).toEqual([]);
  });

  it('globale magikerkort og Fireball Charge fungerer riktig', () => {
    const b = newBuild(['force', 'fire']);
    const beforeCd = cooldownMul(b, 'force');
    applyCard(b, { type: 'stat', stat: 'focus', level: 1, rarity: 'rare' });
    applyCard(b, { type: 'stat', stat: 'vitality', level: 1, rarity: 'common' });
    applyCard(b, { type: 'stat', stat: 'endurance', level: 1, rarity: 'epic' });
    applyCard(b, { type: 'stat', stat: 'wisdom', level: 1, rarity: 'rare' });
    applyCard(b, { type: 'stat', stat: 'crit', level: 1, rarity: 'common' });
    applyCard(b, { type: 'upgrade', spell: 'fire', kind: 'charge', level: 2, rarity: 'rare' });
    expect(cooldownMul(b, 'force')).toBeLessThan(beforeCd);
    expect(maxHp(b, 100)).toBe(115);
    expect(staminaMul(b)).toBeCloseTo(1.45);
    expect(expGainMul(b)).toBeCloseTo(1.2);
    expect(critChanceBonus(b)).toBeCloseTo(0.05);
    expect(chargeMul(b, 'fire')).toBeLessThan(1);
  });

  it('Arcane Aegis (strengthMul) og Phase Blink (Epic-only charges) fungerer riktig', () => {
    const b = newBuild(['shield', 'teleport']);
    expect(strengthMul(b, 'shield')).toBe(1);
    expect(blinkCharges(b)).toBe(1);
    applyCard(b, { type: 'upgrade', spell: 'shield', kind: 'strength', level: 2, rarity: 'rare' });
    expect(strengthMul(b, 'shield')).toBeGreaterThan(1.3);
    applyCard(b, { type: 'upgrade', spell: 'teleport', kind: 'charges', level: 2, rarity: 'epic' });
    expect(blinkCharges(b)).toBe(2);

    // charges-kort skal kun rulles som Epic
    const rng = createRng(77);
    for (let i = 0; i < 200; i++) {
      const hand = rollCards(newBuild(['teleport']), ['teleport'], rng);
      for (const c of hand) {
        if (c.type === 'upgrade' && c.kind === 'charges') expect(c.rarity).toBe('epic');
      }
    }
  });

  it('har tekst for alle forbedringene og magikerkortene', () => {
    for (const id of Object.keys(SPELL_UPGRADES) as SpellId[]) {
      for (const k of SPELL_UPGRADES[id]) {
        expect(upgradeText(id, k, 'common').length).toBeGreaterThan(3);
        expect(upgradeText(id, k, 'epic').length).toBeGreaterThan(3);
      }
    }
    for (const s of STAT_LIST) {
      expect(statText(s, 'common').length).toBeGreaterThan(3);
      expect(statText(s, 'epic').length).toBeGreaterThan(3);
    }
  });

  it('Arcane Orbs: kortene gir skade, flere kuler og større bane, og passive telles for seg', () => {
    expect(SPELL_UPGRADES.arcaneOrbs).toEqual(['damage', 'count', 'area']);
    const b = newBuild(['force']);
    expect(passiveCount(b)).toBe(0);
    applyCard(b, { type: 'learn', spell: 'arcaneOrbs' });
    applyCard(b, { type: 'learn', spell: 'slimePulse' });
    expect(passiveCount(b)).toBe(2);
    expect(MAX_RUN_PASSIVES).toBe(4);
    applyCard(b, { type: 'upgrade', spell: 'arcaneOrbs', kind: 'count', level: 2, rarity: 'rare' });
    expect(projectiles(b, 'arcaneOrbs')).toBe(2);
    expect(upgradeText('arcaneOrbs', 'count', 'rare')).toBe('+1 orb in orbit');
    expect(upgradeText('arcaneOrbs', 'area', 'common')).toContain('wider orbit');
    // Et nytt passivt kort kan komme så lenge du har plass til flere
    const rng = createRng(11);
    let offered = false;
    for (let i = 0; i < 60 && !offered; i++) {
      offered = rollCards(newBuild(['force']), ['force', 'arcaneOrbs'], rng).some((c) => c.type === 'learn' && c.spell === 'arcaneOrbs');
    }
    expect(offered).toBe(true);
  });

  it('Chain Spark: kortene gir skade, flere hopp og kortere ventetid, og den er passiv', () => {
    expect(SPELL_UPGRADES.chainSpark).toEqual(['damage', 'count', 'cooldown']);
    expect(isPassive('chainSpark')).toBe(true);
    const b = newBuild(['force']);
    applyCard(b, { type: 'learn', spell: 'chainSpark' });
    expect(passiveCount(b)).toBe(1);
    applyCard(b, { type: 'upgrade', spell: 'chainSpark', kind: 'count', level: 2, rarity: 'rare' });
    expect(b.spells.chainSpark?.value.count).toBe(1);
    expect(upgradeText('chainSpark', 'count', 'rare')).toBe('+1 jump');
    expect(upgradeText('chainSpark', 'cooldown', 'common')).toContain('shorter cooldown');
  });

  it('Demon Skull: kortene gir skade, større smell og kortere tid mellom smellene, og den er en hovedformel', () => {
    expect(SPELL_UPGRADES.demonSkull).toEqual(['damage', 'area', 'cooldown']);
    expect(isPassive('demonSkull')).toBe(false);
    expect(upgradeText('demonSkull', 'cooldown', 'common')).toContain('less time between skull explosions');
    expect(upgradeText('demonSkull', 'area', 'common')).toContain('bigger skull explosions');
    expect(upgradeText('demonSkull', 'damage', 'common')).toContain('skull explosion damage');
  });

  it('Root Spikes: kortene gir skade, større område og kortere ventetid, og den er passiv', () => {
    expect(SPELL_UPGRADES.rootSpikes).toEqual(['damage', 'area', 'cooldown']);
    expect(isPassive('rootSpikes')).toBe(true);
    const b = newBuild(['force']);
    applyCard(b, { type: 'learn', spell: 'rootSpikes' });
    expect(passiveCount(b)).toBe(1);
    expect(upgradeText('rootSpikes', 'area', 'common')).toContain('wider patch of roots');
    // Alle fire passive formler får plass i samme runde
    for (const id of ['slimePulse', 'arcaneOrbs', 'chainSpark'] as const) applyCard(b, { type: 'learn', spell: id });
    expect(passiveCount(b)).toBe(MAX_RUN_PASSIVES);
  });
});
