import { describe, expect, it } from 'vitest';
import { FORCE_EXPLOSION, STAGGER, blastImpulse, Cooldown } from './blast';

const c = { x: 0, y: 0, z: 0 };

describe('blastImpulse', () => {
  it('dytter bort fra treffpunktet og litt opp', () => {
    const i = blastImpulse(c, { x: 1, y: 0, z: 0 }, 10)!;
    expect(i.x).toBeGreaterThan(0);
    expect(i.y).toBeGreaterThan(0);
    expect(Math.abs(i.z)).toBeLessThan(1e-9);
  });

  it('svakere lenger unna, og ingenting utenfor radius', () => {
    const near = blastImpulse(c, { x: 0.5, y: 0, z: 0 }, 10)!;
    const far = blastImpulse(c, { x: 3, y: 0, z: 0 }, 10)!;
    expect(Math.hypot(near.x, near.y, near.z)).toBeGreaterThan(Math.hypot(far.x, far.y, far.z));
    expect(blastImpulse(c, { x: FORCE_EXPLOSION.radius + 0.1, y: 0, z: 0 }, 10)).toBeNull();
  });

  it('tunge ting får like mye fartsendring som lette (impuls skalerer med masse)', () => {
    const light = blastImpulse(c, { x: 1, y: 0, z: 1 }, 5)!;
    const heavy = blastImpulse(c, { x: 1, y: 0, z: 1 }, 50)!;
    expect(heavy.x / 50).toBeCloseTo(light.x / 5);
  });

  it('rett oppå treffpunktet dytter rett opp', () => {
    const i = blastImpulse(c, c, 10)!;
    expect(i.y).toBeGreaterThan(0);
    expect(i.x).toBe(0);
  });

  it('ting under treffpunktet blir ikke presset ned i bakken', () => {
    const i = blastImpulse(c, { x: 0.5, y: -1, z: 0 }, 10)!;
    expect(i.y).toBeGreaterThan(0);
  });
});

describe('Cooldown', () => {
  it('kan bare brukes igjen når tiden har gått', () => {
    const cd = new Cooldown(0.4);
    expect(cd.trigger()).toBe(true);
    expect(cd.trigger()).toBe(false);
    cd.update(0.2);
    expect(cd.ready).toBe(false);
    cd.update(0.25);
    expect(cd.trigger()).toBe(true);
  });
});

describe('Stagger', () => {
  it('tallene fra planen: +20 % skade i 3 s', () => {
    expect(STAGGER.bonus).toBeCloseTo(0.2);
    expect(STAGGER.seconds).toBe(3);
  });
});
