import { describe, expect, it } from 'vitest';
import { createRng } from '../core/random';
import { inVenomCone, kneeAt, pickSpiderAttack, segmentDistance, SPIDER_BOSS, volleyTargets, wallRing } from './spiderBossMath';

describe('The Spider', () => {
  it('sprøyter gift bare når du er nær nok, og legger ikke egg når det er fullt', () => {
    const rng = createRng(3);
    const far = new Set(Array.from({ length: 200 }, () => pickSpiderAttack(rng, SPIDER_BOSS.venomRange + 5, 0, null)));
    expect(far.has('venom')).toBe(false);
    const full = new Set(Array.from({ length: 200 }, () => pickSpiderAttack(rng, 3, SPIDER_BOSS.eggMax, null)));
    expect(full.has('eggs')).toBe(false);
    expect(full.has('venom')).toBe(true);
  });

  it('gjør ikke samme angrep to ganger på rad når den kan velge', () => {
    const rng = createRng(9);
    for (let i = 0; i < 100; i++) expect(pickSpiderAttack(rng, 3, 0, 'volley')).not.toBe('volley');
  });

  it('sender det første nettet rett på deg og resten spredt rundt', () => {
    const t = volleyTargets(createRng(5), 10, -4, 9);
    expect(t).toHaveLength(9);
    expect(t[0]).toEqual({ x: 10, z: -4 });
    for (const p of t) expect(Math.hypot(p.x - 10, p.z + 4)).toBeLessThanOrEqual(SPIDER_BOSS.volleySpread + 1e-9);
  });

  it('giftkjeglen peker dit hun ser', () => {
    // yaw 0 = mot +z
    expect(inVenomCone(0, 5, 0)).toBe(true);
    expect(inVenomCone(0, -5, 0)).toBe(false);
    expect(inVenomCone(5, 0.5, 0)).toBe(false);
    expect(inVenomCone(0, SPIDER_BOSS.venomRange + 1, 0)).toBe(false);
    expect(inVenomCone(5, 0, Math.PI / 2)).toBe(true);
  });

  it('nettveggene har alltid åpninger', () => {
    const rng = createRng(11);
    for (let i = 0; i < 50; i++) {
      const walls = wallRing(rng, 12, 3);
      expect(walls.length).toBeLessThan(12);
      expect(walls.length).toBeGreaterThanOrEqual(9);
    }
  });

  it('måler avstand til en vegg', () => {
    expect(segmentDistance(0, 1, -1, 0, 1, 0)).toBeCloseTo(1);
    expect(segmentDistance(3, 0, -1, 0, 1, 0)).toBeCloseTo(2);
  });

  it('kneet ligger der begge leddene når, og bøyer seg opp', () => {
    const h = { x: 0, y: 2, z: 0 };
    const f = { x: 3, y: 0, z: 0 };
    const k = kneeAt(h, f, 2, 2, { x: 0, y: 1, z: 0 });
    expect(Math.hypot(k.x - h.x, k.y - h.y, k.z - h.z)).toBeCloseTo(2);
    expect(Math.hypot(k.x - f.x, k.y - f.y, k.z - f.z)).toBeCloseTo(2);
    expect(k.y).toBeGreaterThan(1);
  });
});
