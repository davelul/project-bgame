import { describe, expect, it } from 'vitest';
import { arc, KING, landingHits, pickAttack, ringHits, spitCount } from './kingMath';

describe('Slimkongen', () => {
  it('sluker deg bare når du er nær og slukingen er klar', () => {
    expect(pickAttack(() => 0.9, 0.5, true, false)).toBe('swallow');
    expect(pickAttack(() => 0.1, 0.5, false, false)).toBe('jump');
    expect(pickAttack(() => 0.9, 5, true, false)).toBe('spit');
    expect(pickAttack(() => 0.9, 0.5, true, true)).toBe('spit');
  });

  it('landingen treffer innenfor kroppen og litt utenfor', () => {
    expect(landingHits(KING.radius + 1, KING.radius)).toBe(true);
    expect(landingHits(KING.radius + KING.landReach + 0.1, KING.radius)).toBe(false);
  });

  it('du kan hoppe over sjokkbølgen', () => {
    expect(ringHits(5, 5, 5.1, 0)).toBe(true);
    expect(ringHits(5, 5, 5.1, KING.ringClear + 0.1)).toBe(false);
    expect(ringHits(5, 7, 7.2, 0)).toBe(false);
    // Et stort steg (lav fps) hopper ikke forbi deg
    expect(ringHits(5, 3, 8, 0)).toBe(true);
  });

  it('sjokkbølgen går fortere enn du løper, og langt', () => {
    expect(KING.ringSpeed).toBeGreaterThan(8.2);
    expect(KING.ringMax).toBeGreaterThanOrEqual(40);
  });

  it('spytter 3–5 slimer, de små bare 2', () => {
    expect(spitCount(() => 0, false)).toBe(3);
    expect(spitCount(() => 0.999, false)).toBe(5);
    expect(spitCount(() => 0.5, true)).toBe(2);
  });

  it('hoppet starter og slutter på bakken og når toppen midt i', () => {
    expect(arc(0, 1, 7)).toBe(0);
    expect(arc(1, 1, 7)).toBe(0);
    expect(arc(0.5, 1, 7)).toBeCloseTo(7);
  });
});
