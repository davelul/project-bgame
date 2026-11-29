import { describe, expect, it } from 'vitest';
import {
  buoyancyAccel,
  crossesSurface,
  dragFactor,
  RELATIVE_DENSITY,
  splashSize,
  submergedFraction,
  wadeFactor,
  WATER,
  waterDepth,
  type Pool,
} from './waterMath';

const pool: Pool = { x: 0, z: 0, radius: 5, level: 0 };
const bowl = (x: number, z: number) => -1 + Math.hypot(x, z) * 0.3;

/** Slipper en kloss (1 m høy) i vannet og lar den finne roen. */
function settle(rel: number, seconds = 20): { y: number; vy: number } {
  let y = 2;
  let vy = 0;
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    const sub = submergedFraction(y, 0.5, pool.level);
    vy += (buoyancyAccel(sub, rel) - WATER.gravity) * dt;
    vy *= dragFactor(sub, dt, WATER.verticalDrag);
    y += vy * dt;
    if (y < -50) break;
  }
  return { y, vy };
}

describe('vann', () => {
  it('vet hvor det er vann og hvor dypt', () => {
    expect(waterDepth(pool, 0, 0, bowl(0, 0))).toBeCloseTo(1);
    expect(waterDepth(pool, 4, 0, bowl(4, 0))).toBe(0); // bakken er over vannet
    expect(waterDepth(pool, 9, 0, -5)).toBe(0); // utenfor dammen
  });

  it('regner ut hvor mye som er under vann', () => {
    expect(submergedFraction(2, 0.5, 0)).toBe(0);
    expect(submergedFraction(0, 0.5, 0)).toBeCloseTo(0.5);
    expect(submergedFraction(-3, 0.5, 0)).toBe(1);
  });

  it('tre flyter med halvparten under vann', () => {
    const r = settle(RELATIVE_DENSITY.wood);
    // Midten ligger i vannflaten: halve klossen under
    expect(r.y).toBeCloseTo(0, 1);
    expect(Math.abs(r.vy)).toBeLessThan(0.05);
  });

  it('stein synker, men saktere enn i lufta', () => {
    const r = settle(RELATIVE_DENSITY.stone, 3);
    expect(r.y).toBeLessThan(-2);
    // Fritt fall i 3 s ville gitt nesten 30 m/s
    expect(Math.abs(r.vy)).toBeLessThan(6);
  });

  it('magikeren går tregere jo dypere det er', () => {
    expect(wadeFactor(0)).toBe(1);
    expect(wadeFactor(0.5)).toBeLessThan(1);
    expect(wadeFactor(3)).toBeCloseTo(WATER.wadeSlow);
  });

  it('spruter bare når noe treffer vannet fort, og mer for tunge ting', () => {
    expect(splashSize(0.5, 30)).toBe(0);
    expect(splashSize(8, 30)).toBeGreaterThan(splashSize(3, 30));
    expect(splashSize(5, 200)).toBeGreaterThan(splashSize(5, 5));
  });

  it('finner punktet der noe går gjennom vannflaten', () => {
    const p = crossesSurface(pool, { x: -1, y: 1, z: 0 }, { x: 1, y: -1, z: 0 }, bowl);
    expect(p).not.toBeNull();
    expect(p!.x).toBeCloseTo(0);
    expect(p!.y).toBe(0);
    // Over tørt land: ingen vannflate
    expect(crossesSurface(pool, { x: 4, y: 1, z: 0 }, { x: 4.2, y: -1, z: 0 }, bowl)).toBeNull();
    // Holder seg over vannet
    expect(crossesSurface(pool, { x: 0, y: 2, z: 0 }, { x: 1, y: 1, z: 0 }, bowl)).toBeNull();
  });
});
