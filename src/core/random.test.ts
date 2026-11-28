import { describe, expect, it } from 'vitest';
import { createRng, fbm2D, smoothstep, valueNoise2D } from './random';

describe('random', () => {
  it('samme seed gir samme tall', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
  });

  it('gir tall i [0, 1)', () => {
    const r = createRng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('støy er glatt og deterministisk', () => {
    expect(valueNoise2D(1.5, 2.5, 3)).toBe(valueNoise2D(1.5, 2.5, 3));
    const d = Math.abs(valueNoise2D(1.5, 2.5) - valueNoise2D(1.501, 2.5));
    expect(d).toBeLessThan(0.01);
  });

  it('fbm holder seg innenfor [-1, 1]', () => {
    for (let i = 0; i < 200; i++) {
      const v = fbm2D(i * 0.37, i * 0.91);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('smoothstep', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
  });
});
