import { describe, expect, it } from 'vitest';
import { addExp, EXP, expForLevel, homingStep, levelProgress, newLevelState, ORB_TIERS, tierOf } from './expMath';

describe('nivåene', () => {
  it('krever litt mer for hvert nivå', () => {
    expect(expForLevel(1)).toBe(5);
    for (let l = 1; l < 50; l++) expect(expForLevel(l + 1)).toBeGreaterThan(expForLevel(l));
  });

  it('går opp ett eller flere nivåer, og tar med resten', () => {
    const s = newLevelState();
    expect(addExp(s, 4)).toBe(0);
    expect(s.level).toBe(1);
    expect(addExp(s, 1)).toBe(1);
    expect(s.level).toBe(2);
    expect(s.exp).toBe(0);
    // Nok til to nivåer på en gang
    const ups = addExp(s, expForLevel(2) + expForLevel(3) + 3);
    expect(ups).toBe(2);
    expect(s.level).toBe(4);
    expect(s.exp).toBe(3);
    expect(s.total).toBe(5 + expForLevel(2) + expForLevel(3) + 3);
  });

  it('bryr seg ikke om null eller negativ exp', () => {
    const s = newLevelState();
    expect(addExp(s, 0)).toBe(0);
    expect(addExp(s, -5)).toBe(0);
    expect(addExp(s, NaN)).toBe(0);
    expect(s.total).toBe(0);
  });

  it('viser hvor langt du har kommet', () => {
    const s = newLevelState();
    addExp(s, 2);
    expect(levelProgress(s)).toBeCloseTo(2 / 5);
  });
});

describe('kulene', () => {
  it('blir større og får ny farge jo mer de er verdt', () => {
    expect(tierOf(3)).toBe(0);
    expect(tierOf(12)).toBe(1);
    expect(tierOf(30)).toBe(2);
    expect(tierOf(500)).toBe(ORB_TIERS.length - 1);
    for (let i = 1; i < ORB_TIERS.length; i++) expect(ORB_TIERS[i]!.size).toBeGreaterThan(ORB_TIERS[i - 1]!.size);
  });

  it('tar igjen en magiker som løper fra den', () => {
    // Kula starter 3 m bak deg, og du løper bort i 7 m/s
    const v = new Float32Array(3);
    let ox = 0;
    let px = 3;
    let speed = 0;
    let caught = false;
    const dt = 1 / 60;
    for (let t = 0; t < 4; t += dt) {
      px += 7 * dt;
      speed = homingStep(v, 0, px - ox, 0, 0, speed, dt);
      ox += v[0]! * dt;
      if (px - ox < EXP.collectRadius) {
        caught = true;
        break;
      }
    }
    expect(caught).toBe(true);
    expect(speed).toBeLessThanOrEqual(EXP.maxSpeed);
  });
});
