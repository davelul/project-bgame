import { describe, expect, it } from 'vitest';
import { FIRE_EXPLOSION } from '../magic/blast';
import { jumpVelocity, MOVE } from './movement';
import { fallDamage, Health, HEALTH, SELF_BLAST, selfBlastDamage } from './health';

describe('liv', () => {
  it('tar skade og dør ved 0', () => {
    const h = new Health();
    expect(h.damage(30)).toBe(30);
    expect(h.hp).toBe(70);
    expect(h.damage(200)).toBe(70);
    expect(h.dead).toBe(true);
    expect(h.damage(10)).toBe(0);
  });

  it('fylles opp igjen etter en stund uten skade', () => {
    const h = new Health();
    h.damage(50);
    h.update(HEALTH.regenDelay - 0.5);
    expect(h.hp).toBe(50);
    for (let i = 0; i < 60; i++) h.update(1 / 60); // 1 s
    expect(h.hp).toBeGreaterThan(50);
    for (let i = 0; i < 60 * 20; i++) h.update(1 / 60);
    expect(h.hp).toBe(HEALTH.max);
  });

  it('ny skade stopper oppfyllingen', () => {
    const h = new Health();
    h.damage(50);
    h.update(HEALTH.regenDelay + 1);
    const hp = h.hp;
    h.damage(1);
    h.update(1);
    expect(h.hp).toBe(hp - 1);
  });

  it('usårbar en liten stund etter å ha våknet', () => {
    const h = new Health();
    h.damage(100);
    h.reset();
    expect(h.hp).toBe(HEALTH.max);
    expect(h.damage(20)).toBe(0);
    h.update(HEALTH.spawnProtection + 0.1);
    expect(h.damage(20)).toBe(20);
  });

  it('vanlige hopp og små fall gjør ikke vondt, høye fall gjør det', () => {
    const v = (h: number) => Math.sqrt(2 * MOVE.gravity * h);
    expect(fallDamage(jumpVelocity())).toBe(0);
    expect(fallDamage(v(3))).toBe(0);
    expect(fallDamage(v(6))).toBeGreaterThan(10);
    expect(fallDamage(v(6))).toBeLessThan(40);
    expect(fallDamage(v(20))).toBeGreaterThan(HEALTH.max);
  });

  it('eget kraftstøt skader deg ikke, selv helt inntil', () => {
    expect(SELF_BLAST.max).toBe(0);
    expect(selfBlastDamage(0)).toBe(0);
    expect(selfBlastDamage(1)).toBe(0);
  });

  it('egen ildkule gjør vondt helt inntil, mindre litt unna og ingenting utenfor rekkevidde', () => {
    expect(selfBlastDamage(0, FIRE_EXPLOSION)).toBe(FIRE_EXPLOSION.selfDamage);
    expect(selfBlastDamage(1, FIRE_EXPLOSION)).toBeLessThan(FIRE_EXPLOSION.selfDamage);
    expect(selfBlastDamage(1, FIRE_EXPLOSION)).toBeGreaterThan(0);
    expect(selfBlastDamage(FIRE_EXPLOSION.selfReach, FIRE_EXPLOSION)).toBe(0);
  });
});
