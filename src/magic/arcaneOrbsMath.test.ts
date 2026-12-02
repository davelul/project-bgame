import { describe, expect, it } from 'vitest';
import { angleStep, ARCANE_ORBS, orbAngle, orbCount, orbSpin } from './arcaneOrbsMath';

describe('Arcane Orbs', () => {
  it('tallene fra planen: to kuler, 25 skade, 2,5 m bane, høyst seks kuler', () => {
    expect(ARCANE_ORBS.count).toBe(2);
    expect(ARCANE_ORBS.damage).toBe(25);
    expect(ARCANE_ORBS.orbit).toBe(2.5);
    expect(ARCANE_ORBS.maxCount).toBe(6);
  });

  it('kortene gir flere kuler, men aldri flere enn taket', () => {
    expect(orbCount(0)).toBe(2);
    expect(orbCount(1)).toBe(3);
    expect(orbCount(4)).toBe(6);
    expect(orbCount(9)).toBe(6);
  });

  it('kulene står jevnt fordelt rundt banen', () => {
    expect(orbAngle(0, 2, 0)).toBe(0);
    expect(orbAngle(1, 2, 0)).toBeCloseTo(Math.PI);
    expect(orbAngle(1, 4, 0)).toBeCloseTo(Math.PI / 2);
    expect(orbAngle(5, 6, 1)).toBeCloseTo(1 + (5 / 6) * Math.PI * 2);
  });

  it('en runde tar så lang tid som det står', () => {
    expect(orbSpin(2)).toBeCloseTo(Math.PI);
    expect(orbSpin() * ARCANE_ORBS.period).toBeCloseTo(Math.PI * 2);
    expect(orbSpin(0)).toBe(0);
  });

  it('kulene tar korteste vei når de fordeler seg på nytt', () => {
    expect(angleStep(0, 1)).toBeCloseTo(1);
    expect(angleStep(0.2, Math.PI * 2 - 0.2)).toBeCloseTo(-0.4);
    expect(angleStep(Math.PI * 2 - 0.2, 0.2)).toBeCloseTo(0.4);
    expect(angleStep(1, 1 + Math.PI * 6)).toBeCloseTo(0);
  });
});
