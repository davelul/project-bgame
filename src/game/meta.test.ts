import { describe, expect, it } from 'vitest';
import {
  awardRun,
  BOSS_SET,
  canLearn,
  learnTalent,
  metaBonus,
  metaExpFor,
  newMeta,
  pointsFree,
  resetTalents,
  sanitizeMeta,
  TALENTS,
  TIER_COST,
  TROPHY_FX,
} from './meta';

describe('permanente nivåer og opplåsinger', () => {
  it('exp fra rundene gir nivåer og oppgraderingspoeng med kvadratisk kurve', () => {
    const m = newMeta();
    expect(pointsFree(m)).toBe(0);
    expect(metaExpFor(2)).toBeGreaterThan(metaExpFor(1));
    expect(metaExpFor(10) - metaExpFor(9)).toBeGreaterThan(metaExpFor(2) - metaExpFor(1));
    const g = awardRun(m, metaExpFor(1) + metaExpFor(2) + 10, []);
    expect(g.levels).toBe(2);
    expect(m.level).toBe(3);
    expect(m.exp).toBe(10);
    expect(pointsFree(m)).toBe(2);
  });

  it('første runde/død låser opp Fireball én gang', () => {
    const m = newMeta();
    expect(metaBonus(m).spells).toEqual(['force']);
    const g1 = awardRun(m, 50, []);
    expect(g1.unlockedSpells).toEqual(['fire']);
    expect(metaBonus(m).spells).toContain('fire');
    const g2 = awardRun(m, 50, []);
    expect(g2.unlockedSpells).toEqual([]);
  });

  it('boss kills låser opp bossens formler (aktiv + passiv)', () => {
    const m = newMeta();
    const g1 = awardRun(m, 0, [0]);
    expect(g1.unlockedSpells).toEqual(['fire', 'shield', 'slimePulse']);
    expect(metaBonus(m).spells).toEqual(['force', 'fire', 'shield', 'slimePulse']);
    const g2 = awardRun(m, 0, [1]);
    expect(g2.unlockedSpells).toEqual(['teleport']);
    expect(metaBonus(m).spells).toContain('teleport');
    const g3 = awardRun(m, 0, [2]);
    expect(g3.unlockedSpells).toEqual(['solarBeam']);
    expect(metaBonus(m).spells).toContain('solarBeam');
  });
});

describe('oppgraderingstreet (Damage | Survival | Utility)', () => {
  it('har ingen spell-unlocks i treet', () => {
    expect(TALENTS.length).toBeGreaterThan(15);
    for (const t of TALENTS) {
      expect(['damage', 'survival', 'utility']).toContain(t.branch);
      expect(TIER_COST[t.tier]).toBeDefined();
    }
  });

  it('dypere trinn krever poeng i greina', () => {
    const m = newMeta();
    m.level = 30;
    expect(canLearn(m, 'haste')).toBe(false);
    for (let i = 0; i < TIER_COST[1]; i++) learnTalent(m, 'arcanePower');
    expect(canLearn(m, 'haste')).toBe(true);
    // Poeng i Damage åpner ikke Survival Tier 1
    expect(canLearn(m, 'fleetLung')).toBe(false);
  });

  it('nullstilles gratis', () => {
    const m = newMeta();
    m.level = 5;
    learnTalent(m, 'arcanePower');
    learnTalent(m, 'vitality');
    expect(pointsFree(m)).toBe(2);
    resetTalents(m);
    expect(pointsFree(m)).toBe(4);
  });
});

describe('permanente boss-troféer', () => {
  it('Slime Crown gir +15 HP, Split Cast og Slime Pulse-tilgang', () => {
    const m = newMeta();
    m.items.push('slimeCrown');
    const b = metaBonus(m);
    expect(b.maxHpBonus).toBe(TROPHY_FX.crownHp);
    expect(b.splitCastChance).toBeCloseTo(TROPHY_FX.crownSplitChance);
    expect(b.spells).toContain('slimePulse');
  });

  it('Spider Silk gir stamina, regen, fart og silkesone', () => {
    const m = newMeta();
    m.items.push('spiderSilk');
    const b = metaBonus(m);
    expect(b.staminaMaxMul).toBeCloseTo(1 + TROPHY_FX.silkStamina);
    expect(b.staminaRegenMul).toBeCloseTo(1 + TROPHY_FX.silkRegen);
    expect(b.speedMul).toBeCloseTo(1 + TROPHY_FX.silkSpeed);
    expect(b.silkTrail).toBe(true);
  });

  it('Troll Tooth gir Giant Slayer og Titan Might', () => {
    const m = newMeta();
    m.items.push('trollTooth');
    const b = metaBonus(m);
    expect(b.bossDamageMul).toBeCloseTo(1 + TROPHY_FX.trollBossDamage);
    expect(b.damageMul).toBeCloseTo(1 + TROPHY_FX.trollDamage);
    expect(b.areaMul).toBeCloseTo(1 + TROPHY_FX.trollArea);
  });
});

describe('lagring og migrering', () => {
  it('tåler rare og gamle lagringsdata', () => {
    expect(sanitizeMeta(null).level).toBe(1);
    const m = sanitizeMeta({ level: 6, talents: { arcanePower: 9, oldFire: 1 }, items: ['slimeCrown', 'tull'], bossSet: BOSS_SET, bossesBeaten: [0] });
    expect(m.talents.arcanePower).toBe(5);
    expect(m.items).toEqual(['slimeCrown']);
    expect(m.unlockedSpells).toContain('fire');
    expect(m.unlockedSpells).toContain('shield');
    expect(m.unlockedSpells).toContain('slimePulse');
    expect(sanitizeMeta({ level: 1, talents: { arcanePower: 1 } }).talents).toEqual({});
  });
});
