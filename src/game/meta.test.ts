import { describe, expect, it } from 'vitest';
import {
  awardRun,
  BOSS_SET,
  BRANCHES,
  canLearn,
  claimGoals,
  goalFor,
  goalPoints,
  GOALS,
  learnTalent,
  metaBonus,
  metaExpFor,
  newMeta,
  pointsFree,
  pointsTotal,
  resetTalents,
  sanitizeMeta,
  savedMetaDefaults,
  TALENT_FX,
  TALENTS,
  talentUnlocked,
  TIER_COST,
  TREE_VERSION,
  TROPHY_FX,
  type TalentDef,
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

  it('har seks trinn, og hvert trinn kan nås med talentene over det', () => {
    expect(TIER_COST.length).toBe(6);
    expect(TALENTS.length).toBeGreaterThanOrEqual(35);
    expect(new Set(TALENTS.map((t) => t.id)).size).toBe(TALENTS.length);
    for (const br of BRANCHES) {
      for (let tier = 0; tier < TIER_COST.length; tier++) {
        const here = TALENTS.filter((t) => t.branch === br.id && t.tier === tier);
        expect(here.length, `${br.id} trinn ${tier}`).toBeGreaterThan(0);
        const above = TALENTS.filter((t) => t.branch === br.id && t.tier < tier).reduce((n, t) => n + t.max, 0);
        expect(above, `${br.id} trinn ${tier}`).toBeGreaterThanOrEqual(TIER_COST[tier]!);
      }
    }
    // Rundt 140 poeng å bruke i Skogen
    const all = TALENTS.reduce((n, t) => n + t.max, 0);
    expect(all).toBeGreaterThanOrEqual(130);
    expect(all).toBeLessThanOrEqual(150);
  });

  it('hele treet kan læres, trinn for trinn', () => {
    const m = newMeta();
    m.level = 500;
    for (const t of [...TALENTS].sort((a, b) => a.tier - b.tier)) {
      for (let i = 0; i < t.max; i++) expect(learnTalent(m, t.id), t.id).toBe(true);
      expect(canLearn(m, t.id)).toBe(false);
    }
  });

  it('en ny ring åpner seg først når et kart er slått', () => {
    const m = newMeta();
    const next: TalentDef = { id: 'arcanePower', branch: 'damage', tier: 0, name: 'x', text: 'x', max: 1, ring: 1 };
    expect(talentUnlocked(m, next)).toBe(false);
    m.mapsCleared.push('forest');
    expect(talentUnlocked(m, next)).toBe(true);
  });

  it('nye talenter gir det teksten lover', () => {
    const m = newMeta();
    expect(metaBonus(m).closeCallCooldown).toBe(0);
    expect(metaBonus(m).soulBurst).toBe(0);
    m.talents = { forceMastery: 5, fireMastery: 2, critMass: 3, closeCall: 2, soulBurst: 3, eliteFeast: 5, aegisMastery: 5, blinkMastery: 5, fortune: 5, treasureSense: 5, eliteBounty: 3, vitality: 5, vitality2: 5, passiveMastery: 5 };
    const b = metaBonus(m);
    expect(b.forceDamageMul).toBeCloseTo(1 + 5 * TALENT_FX.forceDamage);
    expect(b.forceAreaMul).toBeCloseTo(1 + 5 * TALENT_FX.forceArea);
    expect(b.fireDamageMul).toBeCloseTo(1 + 2 * TALENT_FX.fireDamage);
    expect(b.passiveDamageMul).toBeCloseTo(1 + 5 * TALENT_FX.passiveDamage);
    expect(b.critMul).toBeCloseTo(TALENT_FX.critMul + 3 * TALENT_FX.critMass);
    expect(b.closeCallCooldown).toBe(TALENT_FX.closeCallCooldown[1]);
    expect(b.soulBurst).toBeCloseTo(3 * TALENT_FX.soulBurst);
    expect(b.eliteHeal).toBe(5 * TALENT_FX.eliteFeast);
    expect(b.shieldHpMul).toBeCloseTo(1 + 5 * TALENT_FX.aegisHp);
    expect(b.blinkCooldownMul).toBeCloseTo(Math.pow(1 - TALENT_FX.blinkCooldown, 5));
    expect(b.blinkDamageMul).toBeCloseTo(1 + 5 * TALENT_FX.blinkDamage);
    expect(b.rareLuck).toBeCloseTo(5 * TALENT_FX.fortune);
    expect(b.chestEpicLuck).toBeCloseTo(5 * TALENT_FX.treasureSense);
    expect(b.eliteExpMul).toBeCloseTo(1 + 3 * TALENT_FX.eliteBounty);
    expect(b.maxHpBonus).toBe(5 * TALENT_FX.vitality + 5 * TALENT_FX.vitality2);
  });

  it('målet «hold ut 3 minutter» låser opp Arcane Orbs', () => {
    const m = newMeta();
    expect(metaBonus(m).spells).not.toContain('arcaneOrbs');
    expect(goalFor('arcaneOrbs')?.id).toBe('survive3');
    const fresh = claimGoals(m, { time: 181, level: 1, elites: 0, bosses: [] });
    expect(fresh.map((g) => g.id)).toContain('survive3');
    expect(metaBonus(m).spells).toContain('arcaneOrbs');
    // Opplåsingen følger målet, så den overlever at talentene nullstilles
    resetTalents(m);
    expect(metaBonus(m).spells).toContain('arcaneOrbs');
  });

  it('målet «nivå 10 i én runde» låser opp Chain Spark', () => {
    const m = newMeta();
    expect(metaBonus(m).spells).not.toContain('chainSpark');
    expect(goalFor('chainSpark')?.id).toBe('level10');
    expect(claimGoals(m, { time: 60, level: 9, elites: 0, bosses: [] }).map((g) => g.id)).not.toContain('level10');
    expect(claimGoals(m, { time: 60, level: 10, elites: 0, bosses: [] }).map((g) => g.id)).toContain('level10');
    expect(metaBonus(m).spells).toContain('chainSpark');
    resetTalents(m);
    expect(metaBonus(m).spells).toContain('chainSpark');
  });

  it('målet «hold ut i 7 minutter» låser opp Demon Skull', () => {
    const m = newMeta();
    expect(metaBonus(m).spells).not.toContain('demonSkull');
    expect(goalFor('demonSkull')?.id).toBe('survive7');
    expect(claimGoals(m, { time: 400, level: 3, elites: 0, bosses: [] }).map((g) => g.id)).not.toContain('survive7');
    expect(claimGoals(m, { time: 420, level: 3, elites: 0, bosses: [] }).map((g) => g.id)).toContain('survive7');
    expect(metaBonus(m).spells).toContain('demonSkull');
  });

  it('målet «slå en elite» låser opp Root Spikes', () => {
    const m = newMeta();
    expect(metaBonus(m).spells).not.toContain('rootSpikes');
    expect(goalFor('rootSpikes')?.id).toBe('elite');
    expect(claimGoals(m, { time: 60, level: 3, elites: 0, bosses: [] }).map((g) => g.id)).not.toContain('elite');
    expect(claimGoals(m, { time: 60, level: 3, elites: 1, bosses: [] }).map((g) => g.id)).toContain('elite');
    expect(metaBonus(m).spells).toContain('rootSpikes');
    resetTalents(m);
    expect(metaBonus(m).spells).toContain('rootSpikes');
  });

  it('Stagger og brennende bakke blir sterkere med talentene', () => {
    const m = newMeta();
    expect(metaBonus(m).staggerBonus).toBe(0);
    expect(metaBonus(m).burnDurationMul).toBe(1);
    m.talents = { staggeringBlows: 3, fireMastery: 5 };
    const b = metaBonus(m);
    expect(b.staggerBonus).toBeCloseTo(3 * TALENT_FX.staggeringBlows);
    expect(b.burnDurationMul).toBeCloseTo(1 + 5 * TALENT_FX.fireBurnTime);
    expect(TALENTS.find((t) => t.id === 'staggeringBlows')!.max).toBe(3);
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

describe('mål som gir talentpoeng', () => {
  it('hvert mål gir poengene sine én gang', () => {
    const m = newMeta();
    expect(pointsTotal(m)).toBe(0);
    const first = claimGoals(m, { time: 200, level: 4, elites: 0, bosses: [] });
    expect(first.map((g) => g.id)).toEqual(['survive3']);
    expect(pointsFree(m)).toBe(1);
    expect(claimGoals(m, { time: 200, level: 4, elites: 0, bosses: [] })).toEqual([]);
    const more = claimGoals(m, { time: 430, level: 12, elites: 2, bosses: [0] });
    expect(more.map((g) => g.id)).toEqual(['level10', 'elite', 'survive5', 'survive7', 'boss0']);
    expect(goalPoints(m)).toBe(1 + 4 + 3);
  });

  it('runden gjøres opp med målene den nådde, og sjefene teller', () => {
    const m = newMeta();
    const g = awardRun(m, 0, [0], { time: 190, level: 3, elites: 1 });
    expect(g.goals.map((x) => x.id).sort()).toEqual(['boss0', 'elite', 'survive3']);
    expect(pointsFree(m)).toBe(5);
    // Poengene kan brukes i treet med en gang
    expect(learnTalent(m, 'vitality')).toBe(true);
    expect(pointsFree(m)).toBe(4);
  });

  it('alle målene til sammen gir en god håndfull poeng', () => {
    const total = GOALS.reduce((n, g) => n + g.points, 0);
    expect(total).toBeGreaterThanOrEqual(10);
    expect(total).toBeLessThanOrEqual(25);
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
    const m = sanitizeMeta({ level: 6, talents: { arcanePower: 9, oldFire: 1 }, items: ['slimeCrown', 'tull'], bossSet: BOSS_SET, bossesBeaten: [0], treeVersion: TREE_VERSION });
    expect(m.talents.arcanePower).toBe(5);
    expect(m.items).toEqual(['slimeCrown']);
    expect(m.unlockedSpells).toContain('fire');
    expect(m.unlockedSpells).toContain('shield');
    expect(m.unlockedSpells).toContain('slimePulse');
    expect(sanitizeMeta({ level: 1, talents: { arcanePower: 1 }, treeVersion: TREE_VERSION }).talents).toEqual({});
    // Sjefen som alt er slått gir målet sitt
    expect(m.goals).toContain('boss0');
  });

  it('gamle lagringer regnes om til den nye kurven, og poengene gis tilbake', () => {
    // Nivå 6 på den gamle kurven: 150 + 290 + 470 + 690 + 950 = 2550 exp, pluss 100 på vei mot neste
    const old = { ...savedMetaDefaults(), level: 6, exp: 100, runs: 9, talents: { arcanePower: 3, vitality: 2 } };
    expect(old.treeVersion).not.toBe(TREE_VERSION);
    const m = sanitizeMeta(old);
    expect(m.treeVersion).toBe(TREE_VERSION);
    expect(m.talents).toEqual({});
    expect(m.level).toBeGreaterThan(6);
    let total = m.exp;
    for (let l = 1; l < m.level; l++) total += metaExpFor(l);
    expect(total).toBe(2650);
    expect(m.exp).toBeLessThan(metaExpFor(m.level));
    expect(pointsFree(m)).toBe(m.level - 1);
    // Lagret på nytt (med ny versjon) leses den uendret
    learnTalent(m, 'arcanePower');
    const again = sanitizeMeta(JSON.parse(JSON.stringify(m)));
    expect(again.level).toBe(m.level);
    expect(again.exp).toBe(m.exp);
    expect(again.talents).toEqual({ arcanePower: 1 });
  });

  it('en helt ny spiller starter på nivå 1 uten poeng', () => {
    const m = sanitizeMeta(savedMetaDefaults());
    expect(m.level).toBe(1);
    expect(m.exp).toBe(0);
    expect(pointsFree(m)).toBe(0);
    expect(m.treeVersion).toBe(TREE_VERSION);
  });

  it('nivåene kommer raskere enn før', () => {
    // Den første runden skal gi flere poeng: 2500 exp ga nivå 5 før, og skal gi klart mer nå
    const m = newMeta();
    awardRun(m, 2500, []);
    expect(m.level).toBeGreaterThanOrEqual(9);
  });
});
