import { describe, expect, it } from 'vitest';
import { collapseExplosion, playerPullSpeed, pullAccel, VOID, voidScale } from './voidMath';

describe('svart hull', () => {
  it('åpner seg, holder seg og kollapser', () => {
    expect(voidScale(0)).toBe(0);
    expect(voidScale(VOID.grow / 2)).toBeGreaterThan(0.5);
    expect(voidScale(3)).toBe(1);
    // Blåser seg litt opp rett før det klapper sammen
    expect(voidScale(VOID.life - VOID.collapse * 0.75)).toBeGreaterThan(1);
    expect(voidScale(VOID.life - 0.01)).toBeLessThan(0.05);
    expect(voidScale(VOID.life + 1)).toBe(0);
  });

  it('drar hardest i det som er nær', () => {
    expect(pullAccel(2)).toBeGreaterThan(pullAccel(5));
    expect(pullAccel(5)).toBeGreaterThan(pullAccel(10));
    expect(pullAccel(0.1)).toBeLessThanOrEqual(VOID.maxPull);
    expect(pullAccel(VOID.reach)).toBe(0);
    expect(pullAccel(5, 0)).toBe(0);
  });

  it('slipper taket mykt ytterst (ikke et rykk)', () => {
    expect(pullAccel(VOID.reach - 0.05)).toBeLessThan(0.1);
  });

  it('drar deg ikke fortere enn du kan løpe fra langt unna', () => {
    expect(playerPullSpeed(12)).toBeLessThan(2);
    expect(playerPullSpeed(1)).toBeLessThanOrEqual(VOID.playerPull);
  });

  it('smeller hardere jo mer det har spist', () => {
    expect(collapseExplosion(30).strength).toBeGreaterThan(collapseExplosion(0).strength);
    expect(collapseExplosion(1000).radius).toBe(collapseExplosion(25).radius);
  });
});
