import { describe, expect, it } from 'vitest';
import {
  awardRun,
  buySoulStat,
  canLearn,
  learnTalent,
  metaBonus,
  metaExpFor,
  newMeta,
  pointsFree,
  resetTalents,
  sanitizeMeta,
  SOULS_FOR_BOSS,
  BOSS_SET,
  TALENTS,
  TIER_COST,
} from './meta';

describe('permanente nivåer', () => {
  it('exp fra rundene gir nivåer og talentpoeng', () => {
    const m = newMeta();
    expect(pointsFree(m)).toBe(0);
    const g = awardRun(m, metaExpFor(1) + metaExpFor(2) + 10, []);
    expect(g.levels).toBe(2);
    expect(m.level).toBe(3);
    expect(m.exp).toBe(10);
    expect(pointsFree(m)).toBe(2);
  });

  it('sjeler bare første gang du slår en sjef', () => {
    const m = newMeta();
    expect(awardRun(m, 0, [0, 1]).souls).toBe(SOULS_FOR_BOSS[0] + SOULS_FOR_BOSS[1]);
    expect(awardRun(m, 0, [0, 1, 2]).souls).toBe(SOULS_FOR_BOSS[2]);
    expect(m.souls).toBe(SOULS_FOR_BOSS[0] + SOULS_FOR_BOSS[1] + SOULS_FOR_BOSS[2]);
  });
});

describe('talenttreet', () => {
  it('starter med bare kraftstøt, og formler læres i treet', () => {
    const m = newMeta();
    expect(metaBonus(m).spells).toEqual(['force']);
    m.level = 2;
    expect(learnTalent(m, 'fire')).toBe(true);
    expect(metaBonus(m).spells).toContain('fire');
    expect(learnTalent(m, 'fire')).toBe(false); // bare ett nivå
  });

  it('dypere trinn krever poeng i greina', () => {
    const m = newMeta();
    m.level = 30;
    expect(canLearn(m, 'cut')).toBe(false);
    for (let i = 0; i < TIER_COST[1]; i++) learnTalent(m, i === 0 ? 'fire' : 'blastArea');
    expect(canLearn(m, 'cut')).toBe(true);
    // Poeng i en annen grein teller ikke
    expect(canLearn(m, 'teleport')).toBe(false);
  });

  it('nullstilles gratis', () => {
    const m = newMeta();
    m.level = 5;
    learnTalent(m, 'fire');
    learnTalent(m, 'armor');
    expect(pointsFree(m)).toBe(2);
    resetTalents(m);
    expect(pointsFree(m)).toBe(4);
  });

  it('alle talentene har gyldige trinn', () => {
    for (const t of TALENTS) expect(TIER_COST[t.tier]).toBeDefined();
  });
});

describe('sjelealteret', () => {
  it('koster mer for hvert nivå', () => {
    const m = newMeta();
    m.souls = 3;
    expect(buySoulStat(m, 'hp')).toBe(true); // 1
    expect(buySoulStat(m, 'hp')).toBe(true); // 2
    expect(m.souls).toBe(0);
    expect(buySoulStat(m, 'hp')).toBe(false);
    expect(metaBonus(m).maxHpBonus).toBe(20);
  });
});

describe('lagring', () => {
  it('tåler rare data', () => {
    expect(sanitizeMeta(null).level).toBe(1);
    const m = sanitizeMeta({ level: 3, talents: { fire: 9, nope: 2 }, souls: -5, soulStats: { hp: 2 } });
    expect(m.talents.fire).toBe(1);
    expect(m.souls).toBe(0);
    expect(m.soulStats.hp).toBe(2);
    // Brukt mer enn du har? Treet nullstilles.
    expect(sanitizeMeta({ level: 1, talents: { fire: 1 } }).talents).toEqual({});
  });
});

describe('gjenstander og nye sjefer', () => {
  it('beholder kjente gjenstander og glemmer ukjente', () => {
    const m = sanitizeMeta({ items: ['slimeCrown', 'tull'], bossSet: BOSS_SET, bossesBeaten: [0] });
    expect(m.items).toEqual(['slimeCrown']);
    expect(m.bossesBeaten).toEqual([0]);
  });
  it('glemmer «slått før» fra de gamle sjefene, men beholder sjelene', () => {
    const m = sanitizeMeta({ souls: 7, bossesBeaten: [0, 1] });
    expect(m.bossesBeaten).toEqual([]);
    expect(m.souls).toBe(7);
  });
});
