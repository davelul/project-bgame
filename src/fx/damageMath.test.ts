import { describe, expect, it } from 'vitest';
import { DAMAGE_NUMBERS, damageScale, damageText, ELEMENT_COLORS, fade, popScale } from './damageMath';

describe('skadetall', () => {
  it('viser hele tall, minst 1', () => {
    expect(damageText(12.4)).toBe('12');
    expect(damageText(0.6)).toBe('1');
    expect(damageText(1234.5)).toBe('1235');
  });

  it('store treff gir større tall, men ikke uendelig store', () => {
    expect(damageScale(500)).toBeGreaterThan(damageScale(10));
    expect(damageScale(1e9)).toBeLessThanOrEqual(1.8);
    expect(damageScale(1)).toBeGreaterThanOrEqual(0.85);
  });

  it('spretter opp og blekner til slutt', () => {
    expect(popScale(0.1)).toBeGreaterThan(1);
    expect(popScale(0.4)).toBeCloseTo(1);
    expect(fade(0.1)).toBe(1);
    expect(fade(DAMAGE_NUMBERS.life)).toBe(0);
  });

  it('ild er rød, is blå og lyn gul', () => {
    expect(ELEMENT_COLORS.fire).toMatch(/^#ff4/);
    expect(ELEMENT_COLORS.ice).toMatch(/^#4f/);
    expect(ELEMENT_COLORS.lightning).toMatch(/^#ffe/);
  });
});
