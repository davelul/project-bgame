import { describe, expect, it } from 'vitest';
import { createRng } from '../core/random';
import { blastDamage, decideMode, inStroke, MONSTERS, pickSpawn, SLIME, SLIME_SENSES, pounceVelocity, roomFor, slamHits, SPIDER, SPIDER_SENSES, splitInto, steer, TROLL, TROLL_SENSES, threatOf, turnToward } from './monsterMath';

describe('monstre', () => {
  it('vandrer, oppdager deg, jager og angriper', () => {
    const s = SLIME_SENSES;
    expect(decideMode('wander', 40, s, true)).toBe('wander');
    expect(decideMode('wander', s.notice - 1, s, true)).toBe('chase');
    // Jager lenger enn det oppdager
    expect(decideMode('chase', s.notice + 3, s, true)).toBe('chase');
    expect(decideMode('chase', s.giveUp + 1, s, true)).toBe('wander');
    expect(decideMode('chase', 0.1, s, true)).toBe('attack');
    // Ikke når du er død
    expect(decideMode('chase', 2, s, false)).toBe('wander');
  });

  it('smell skader mest nærmest', () => {
    expect(blastDamage(0, 5, 50)).toBe(50);
    expect(blastDamage(1.5, 5, 50)).toBe(50);
    expect(blastDamage(4, 5, 50)).toBeLessThan(50);
    expect(blastDamage(4, 5, 50)).toBeGreaterThan(0);
    expect(blastDamage(6, 5, 50)).toBe(0);
    // Store monstre treffes fra lenger unna
    expect(blastDamage(5.5, 5, 50, 0.8)).toBeGreaterThan(0);
    expect(blastDamage(1, 5, 0)).toBe(0);
  });

  it('kuttet treffer det som er mellom de to retningene', () => {
    const eye = { x: 0, y: 1.6, z: 0 };
    // Et vannrett kutt fra venstre til høyre framover
    const a = { x: -0.7, y: 0, z: -0.7 };
    const b = { x: 0.7, y: 0, z: -0.7 };
    expect(inStroke(eye, a, b, 30, { x: 0, y: 1.6, z: -8 }, 0.5)).toBe(true);
    expect(inStroke(eye, a, b, 30, { x: 0, y: 1.9, z: -8 }, 0.5)).toBe(true); // litt over, men innenfor radius
    expect(inStroke(eye, a, b, 30, { x: 0, y: 3, z: -8 }, 0.5)).toBe(false); // over kuttet
    expect(inStroke(eye, a, b, 30, { x: 0, y: 1.6, z: 8 }, 0.5)).toBe(false); // bak deg
    expect(inStroke(eye, a, b, 30, { x: 0, y: 1.6, z: -40 }, 0.5)).toBe(false); // for langt unna
  });

  it('slim deler seg i mindre slim', () => {
    expect(splitInto(2)).toEqual([1, 1]);
    expect(splitInto(1)).toEqual([0, 0]);
    expect(splitInto(0)).toEqual([]);
    expect(SLIME[2].hp).toBeGreaterThan(SLIME[1].hp);
    expect(SLIME[1].radius).toBeGreaterThan(SLIME[0].radius);
  });

  it('dukker opp et stykke unna deg, og bare der det er lov', () => {
    const rng = createRng(4);
    const player = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 50; i++) {
      const p = pickSpawn(rng, player, (x) => x > 0);
      expect(p).not.toBeNull();
      expect(Math.hypot(p!.x, p!.z)).toBeGreaterThanOrEqual(MONSTERS.spawnMin);
      expect(Math.hypot(p!.x, p!.z)).toBeLessThanOrEqual(MONSTERS.spawnMax);
      expect(p!.x).toBeGreaterThan(0);
    }
    expect(pickSpawn(rng, player, () => false)).toBeNull();
  });

  it('trollet er tregere enn deg, seigere enn slim, og tåler et kutt', () => {
    expect(TROLL.run).toBeLessThan(4.6);
    expect(TROLL.hp).toBeGreaterThan(SLIME[2].hp * 3);
    expect(TROLL.cutDamage).toBeLessThan(TROLL.hp);
    expect(TROLL.pushResist).toBeLessThan(1);
    // Oppdager deg på lengre hold enn slimet, og må stå nær for å slå
    expect(TROLL_SENSES.notice).toBeGreaterThan(SLIME_SENSES.notice);
    expect(TROLL_SENSES.reach).toBeLessThan(TROLL.slamReach);
  });

  it('slaget treffer bare foran og innenfor rekkevidde', () => {
    expect(slamHits(1, 1)).toBe(true);
    expect(slamHits(TROLL.slamReach + 0.1, 1)).toBe(false);
    expect(slamHits(1, -0.5)).toBe(false); // bak trollet
    expect(slamHits(1, 0.6)).toBe(true); // litt på skrå
  });

  it('går rundt hindringer, helst til samme side', () => {
    expect(steer(0, 1, () => false)).toBe(0);
    // Rett fram er sperret: prøver først den siden det valgte sist
    expect(steer(0, 1, (a) => Math.abs(a) < 0.3)).toBeCloseTo(0.6);
    expect(steer(0, -1, (a) => Math.abs(a) < 0.3)).toBeCloseTo(-0.6);
    // Bare venstre er åpen
    expect(steer(0, 1, (a) => a > -1)).toBeCloseTo(-1.2);
    expect(steer(0, 1, () => true)).toBeNull();
  });

  it('snur seg korteste vei, men ikke fortere enn lov', () => {
    expect(turnToward(0, 1, 0.2)).toBeCloseTo(0.2);
    expect(turnToward(0, 0.1, 0.2)).toBeCloseTo(0.1);
    // Fra nesten +π til nesten -π er bare et lite stykke
    expect(turnToward(3, -3, 0.5)).toBeCloseTo(3 + 0.28, 1);
  });

  it('edderkoppens hopp lander der du står', () => {
    const g = 9.81 * SPIDER.gravityScale;
    for (const to of [
      { x: 5, y: 0.7, z: 0 },
      { x: -2, y: 0.7, z: 3 },
      { x: 1, y: -3, z: 6 }, // ned fra en vegg
    ]) {
      const from = { x: 0, y: 0, z: 0 };
      const v = pounceVelocity(from, to, g, SPIDER.pounceSpeed);
      // Følg hoppet til det er like langt bortover som målet
      const t = Math.abs(to.x) > 1e-6 ? to.x / v.x : to.z / v.z;
      expect(v.z * t).toBeCloseTo(to.z, 5);
      expect(v.y * t - 0.5 * g * t * t).toBeCloseTo(to.y, 5);
    }
  });

  it('edderkoppen er rask, men du kan løpe fra den', () => {
    expect(SPIDER.run).toBeGreaterThan(4.6);
    expect(SPIDER.run).toBeLessThan(8.2);
    expect(SPIDER.hp).toBeLessThan(TROLL.hp / 4);
    expect(SPIDER.pounceMax).toBeLessThan(SPIDER_SENSES.notice);
  });
});

describe('trussel og tak på monstre', () => {
  it('et troll teller som to store slim, en edderkopp som ett', () => {
    expect(threatOf('troll')).toBe(2);
    expect(threatOf('spider')).toBe(1);
    expect(threatOf('slime', 2)).toBe(1);
    expect(threatOf('slime', 1)).toBe(0.5);
    expect(threatOf('slime', 0)).toBe(0.25);
  });

  it('slipper ikke inn flere enn taket', () => {
    expect(roomFor(0, threatOf('troll'))).toBe(true);
    expect(roomFor(MONSTERS.maxThreat - 1, threatOf('troll'))).toBe(false);
    expect(roomFor(MONSTERS.maxThreat - 1, threatOf('spider'))).toBe(true);
    expect(roomFor(MONSTERS.maxThreat, threatOf('slime', 0))).toBe(false);
  });

  it('to troll og to edderkopper fyller taket', () => {
    expect(roomFor(threatOf('troll') * 2 + threatOf('spider') * 2, threatOf('slime', 1))).toBe(false);
  });
});
