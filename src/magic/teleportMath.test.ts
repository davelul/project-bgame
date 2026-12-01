import { describe, expect, it } from 'vitest';
import { AREA, candidates, ChargePool, movedPosition, stepRadius, TELEPORT, walkable } from './teleportMath';

const from = { x: 0, y: 2, z: 0 };
const dir = { x: 0, y: 0, z: -1 };

describe('walkable', () => {
  it('flat bakke er grei, vegger er ikke', () => {
    expect(walkable(1)).toBe(true);
    expect(walkable(0.2)).toBe(false);
  });
});

describe('candidates', () => {
  it('begynner ved treffet og går tilbake mot deg', () => {
    const c = candidates(from, dir, 10, { x: 0, y: 1, z: 0 });
    expect(c[0].z).toBeCloseTo(-10);
    expect(c[1].z).toBeCloseTo(-10 + TELEPORT.retryStep);
    expect(c.length).toBe(TELEPORT.retries + 1);
  });
  it('holder avstand til en vegg', () => {
    const c = candidates(from, dir, 10, { x: 0, y: 0, z: 1 });
    expect(c[0].z).toBeGreaterThan(-10 + TELEPORT.wallGap - 0.01);
  });
  it('går aldri nærmere enn minsteavstanden', () => {
    const c = candidates(from, dir, 2.5, null);
    for (const p of c) expect(-p.z).toBeGreaterThanOrEqual(TELEPORT.minDistance);
  });
  it('ingenting når målet er rett foran deg', () => {
    expect(candidates(from, dir, 1, null)).toHaveLength(0);
  });
});

describe('movedPosition', () => {
  it('beholder plassen i forhold til midten, og løfter litt', () => {
    const p = movedPosition({ x: 11, y: 1, z: -2 }, { x: 10, y: 0.5, z: 0 }, { x: -5, y: 3, z: 5 });
    expect(p.x).toBeCloseTo(-4);
    expect(p.y).toBeCloseTo(3.5 + AREA.lift);
    expect(p.z).toBeCloseTo(3);
  });
});

describe('stepRadius', () => {
  it('hjulet opp gjør området større, ned mindre', () => {
    expect(stepRadius(2.5, -1)).toBeCloseTo(2.5 + AREA.radiusStep);
    expect(stepRadius(2.5, 2)).toBeCloseTo(2.5 - 2 * AREA.radiusStep);
  });
  it('holder seg innenfor grensene', () => {
    expect(stepRadius(AREA.maxRadius, -5)).toBe(AREA.maxRadius);
    expect(stepRadius(AREA.minRadius, 5)).toBe(AREA.minRadius);
  });
});

describe('ChargePool', () => {
  it('bruker og lader opp Blink-ladninger', () => {
    const p = new ChargePool();
    p.setMax(2);
    expect(p.charges).toBe(2);
    expect(p.spend(6)).toBe(true);
    expect(p.charges).toBe(1);
    expect(p.spend(6)).toBe(true);
    expect(p.charges).toBe(0);
    expect(p.spend(6)).toBe(false);
    p.update(3, 6);
    expect(p.cooldownFraction).toBeCloseTo(0.5);
    p.update(3.1, 6);
    expect(p.charges).toBe(1);
    p.update(6, 6);
    expect(p.charges).toBe(2);
    expect(p.cooldownFraction).toBe(0);
  });
});
