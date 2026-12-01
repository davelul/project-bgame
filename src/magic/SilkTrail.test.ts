import { describe, expect, it } from 'vitest';
import { SILK_TRAIL, SilkTrail } from './SilkTrail';

describe('silkesone (The Spider Silk)', () => {
  it('legger igjen en bremse-sone som varer i SILK_TRAIL.life og forsvinner etterpå', () => {
    const trail = new SilkTrail();
    expect(trail.slowAt(0, 0)).toBe(1);
    trail.drop(0, 0, 0);
    expect(trail.slowAt(0.5, 0.5)).toBeCloseTo(SILK_TRAIL.slowFactor);
    expect(trail.slowAt(10, 10)).toBe(1);
    // Respekterer spacing
    trail.drop(0.3, 0, 0);
    // Forsvinner etter levetiden
    trail.update(SILK_TRAIL.life + 0.1);
    expect(trail.slowAt(0.5, 0.5)).toBe(1);
  });
});
