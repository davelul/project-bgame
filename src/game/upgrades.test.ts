import { describe, expect, it } from 'vitest';
import { createRng } from '../core/random';
import { SPELLS, type SpellId } from '../magic/spells';
import {
  applyCard,
  cooldownMul,
  damageMul,
  knows,
  MAX_LEVEL,
  maxHp,
  newBuild,
  openKinds,
  projectiles,
  rollCards,
  SPELL_UPGRADES,
  STAT_LIST,
  UPGRADE_CAP,
  upgradeText,
  type Card,
} from './upgrades';

const ALL = SPELLS.map((s) => s.id);

describe('valgkortene', () => {
  it('starter med bare kraftstøt', () => {
    const b = newBuild(['force']);
    expect(knows(b, 'force')).toBe(true);
    expect(knows(b, 'fire')).toBe(false);
  });

  it('gir tre ulike kort', () => {
    const rng = createRng(4);
    for (let n = 0; n < 50; n++) {
      const cards = rollCards(newBuild(['force']), ALL, rng);
      expect(cards).toHaveLength(3);
      const keys = cards.map((c) => (c.type === 'learn' || c.type === 'upgrade' ? `s:${c.spell}` : c.type === 'stat' ? `t:${c.stat}` : 'heal'));
      expect(new Set(keys).size).toBe(3);
    }
  });

  it('lærer formler og går opp i nivå', () => {
    const b = newBuild(['force']);
    applyCard(b, { type: 'learn', spell: 'fire' });
    expect(knows(b, 'fire')).toBe(true);
    applyCard(b, { type: 'upgrade', spell: 'fire', kind: 'damage', level: 2 });
    applyCard(b, { type: 'upgrade', spell: 'fire', kind: 'count', level: 3 });
    expect(b.spells.fire!.level).toBe(3);
    expect(damageMul(b, 'fire')).toBeGreaterThan(1);
    expect(projectiles(b, 'fire')).toBe(2);
    expect(projectiles(b, 'force')).toBe(1);
  });

  it('stopper på nivå 15, og respekterer taket på hver forbedring', () => {
    const b = newBuild(ALL);
    const rng = createRng(11);
    for (let n = 0; n < 2000; n++) {
      const cards = rollCards(b, ALL, rng);
      applyCard(b, cards[0]!);
    }
    for (const id of ALL) {
      const p = b.spells[id]!;
      expect(p.level).toBeLessThanOrEqual(MAX_LEVEL);
      for (const k of SPELL_UPGRADES[id]) expect(p.picks[k] ?? 0).toBeLessThanOrEqual(UPGRADE_CAP[k] ?? MAX_LEVEL);
    }
    for (const s of STAT_LIST) expect(b.stats[s]).toBeLessThanOrEqual(MAX_LEVEL);
  });

  it('gir et hvile-kort når alt er fullt', () => {
    const b = newBuild(ALL);
    for (const id of ALL) b.spells[id]!.level = MAX_LEVEL;
    for (const s of STAT_LIST) b.stats[s] = MAX_LEVEL;
    const cards: Card[] = rollCards(b, ALL, createRng(1));
    expect(cards).toEqual([{ type: 'heal' }]);
    expect(openKinds(b, 'fire')).toEqual([]);
  });

  it('kortere ventetid og mer liv med styrkene', () => {
    const b = newBuild(['force']);
    const before = cooldownMul(b, 'force');
    applyCard(b, { type: 'stat', stat: 'focus', level: 1 });
    applyCard(b, { type: 'stat', stat: 'vitality', level: 1 });
    expect(cooldownMul(b, 'force')).toBeLessThan(before);
    expect(maxHp(b, 100)).toBe(110);
  });

  it('har tekst for alle forbedringene', () => {
    for (const id of Object.keys(SPELL_UPGRADES) as SpellId[]) for (const k of SPELL_UPGRADES[id]) expect(upgradeText(id, k).length).toBeGreaterThan(3);
  });
});
