import { describe, expect, it } from 'vitest';
import { CRATER, craterDelta, craterTint, craterWobble } from './crater';
import { meteorPath, shakeAt } from '../magic/blast';

describe('krater', () => {
  it('er dypest i midten', () => {
    expect(craterDelta(0)).toBeCloseTo(-CRATER.depth, 2);
    expect(craterDelta(1)).toBeLessThan(craterDelta(2));
    expect(craterDelta(2)).toBeLessThan(craterDelta(3));
  });

  it('har en vold rundt kanten', () => {
    expect(craterDelta(CRATER.radius * 1.05)).toBeGreaterThan(0.2);
  });

  it('lar bakken langt unna være i fred', () => {
    expect(craterDelta(CRATER.radius * CRATER.reach)).toBe(0);
    expect(craterDelta(100)).toBe(0);
  });

  it('går jevnt over i bakken rundt (ingen trapp ytterst)', () => {
    expect(Math.abs(craterDelta(CRATER.radius * (CRATER.reach - 0.02)))).toBeLessThan(0.01);
  });

  it('har en ujevn, men ikke vill kant', () => {
    for (let a = 0; a < Math.PI * 2; a += 0.1) {
      const w = craterWobble(a, 3);
      expect(w).toBeGreaterThan(0.8);
      expect(w).toBeLessThan(1.2);
    }
  });

  it('farger skåla mest og blekner utover', () => {
    expect(craterTint(0)).toBeGreaterThan(craterTint(CRATER.radius * 1.4));
    expect(craterTint(CRATER.radius * 3)).toBe(0);
  });
});

describe('meteor', () => {
  it('faller fra start til mål, fortere og fortere', () => {
    const a = { x: 0, y: 60, z: 30 };
    const b = { x: 0, y: 0, z: 0 };
    expect(meteorPath(a, b, 0)).toEqual(a);
    expect(meteorPath(a, b, 1)).toEqual(b);
    const first = 60 - meteorPath(a, b, 0.5).y;
    const second = meteorPath(a, b, 0.5).y - 0;
    expect(second).toBeGreaterThan(first);
  });

  it('rister kameraet mest når du er nær', () => {
    expect(shakeAt(0)).toBe(1);
    expect(shakeAt(20)).toBeGreaterThan(shakeAt(40));
    expect(shakeAt(500)).toBe(0);
  });
});
