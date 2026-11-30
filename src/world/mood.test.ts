import { describe, expect, it } from 'vitest';
import { DAY, DUSK, GOLDEN, MOOD_TIMES, createMood, moodAt, sunDirectionFor } from './mood';

describe('stemning over en runde', () => {
  it('er dag i sandkassa og i starten av runden', () => {
    expect(moodAt(null, createMood())).toEqual(DAY);
    expect(moodAt(0, createMood())).toEqual(DAY);
    expect(moodAt(MOOD_TIMES.dayEnd, createMood())).toEqual(DAY);
  });

  it('er gyllen kveld midt i runden og skumring mot slutten', () => {
    expect(moodAt(10 * 60, createMood())).toEqual(GOLDEN);
    expect(moodAt(20 * 60, createMood())).toEqual(DUSK);
    expect(moodAt(99 * 60, createMood())).toEqual(DUSK);
  });

  it('glir jevnt mellom stemningene uten hopp', () => {
    const a = createMood();
    const b = createMood();
    for (let s = 0; s < 21 * 60; s++) {
      moodAt(s, a);
      moodAt(s + 1, b);
      expect(Math.abs(a.elevation - b.elevation)).toBeLessThan(0.35);
      expect(Math.abs(a.sun - b.sun)).toBeLessThan(0.01);
      expect(Math.abs(a.skyTop[2] - b.skyTop[2])).toBeLessThan(0.01);
    }
  });

  it('sola synker hele veien og ildfluene kommer fram', () => {
    const m = createMood();
    let last = 90;
    let glow = 0;
    for (let s = 0; s <= 20 * 60; s += 30) {
      moodAt(s, m);
      expect(m.elevation).toBeLessThanOrEqual(last);
      expect(m.glow).toBeGreaterThanOrEqual(glow);
      last = m.elevation;
      glow = m.glow;
    }
    expect(glow).toBe(1);
  });

  it('blir aldri så mørkt at monstrene forsvinner', () => {
    const m = createMood();
    for (let s = 0; s <= 25 * 60; s += 20) {
      moodAt(s, m);
      expect(m.hemi).toBeGreaterThanOrEqual(0.85);
      expect(m.exposure).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('gir samme solretning som før om dagen, med lengde 1', () => {
    const d = { x: 0, y: 0, z: 0 };
    sunDirectionFor(DAY.elevation, d);
    const len = Math.hypot(0.55, 0.75, 0.35);
    expect(d.x).toBeCloseTo(0.55 / len, 2);
    expect(d.y).toBeCloseTo(0.75 / len, 2);
    expect(d.z).toBeCloseTo(0.35 / len, 2);
    expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1, 3);
  });
});
