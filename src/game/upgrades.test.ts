import { describe, expect, it } from 'vitest';
import { createRng } from '../core/random';
import { FOREST_SPELLS, type SpellId } from '../magic/spells';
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
  projectiles,
  rollCards,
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
    expect(staminaMul(b)).toBeCloseTo(1.35);
    expect(expGainMul(b)).toBeCloseTo(1.16);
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
});
