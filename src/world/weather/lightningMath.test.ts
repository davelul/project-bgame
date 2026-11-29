import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/random';
import { boltPath, LIGHTNING, nextStrikeWait, pickStrike, thunderDelay } from './lightningMath';

const flat = () => 0;

describe('lyn', () => {
  it('ingen lyn uten storm, oftere i full storm', () => {
    const rng = createRng(1);
    expect(nextStrikeWait(rng, 0)).toBe(Infinity);
    expect(nextStrikeWait(rng, 0.5)).toBe(Infinity);
    for (let i = 0; i < 50; i++) {
      const w = nextStrikeWait(rng, 1);
      expect(w).toBeGreaterThanOrEqual(LIGHTNING.minWait);
      expect(w).toBeLessThanOrEqual(LIGHTNING.maxWait);
    }
    expect(nextStrikeWait(createRng(2), 0.7)).toBeGreaterThan(nextStrikeWait(createRng(2), 1));
  });

  it('slår ned i bakken innenfor rekkevidde når det ikke er trær', () => {
    const rng = createRng(3);
    for (let i = 0; i < 100; i++) {
      const s = pickStrike(rng, { x: 5, y: 0, z: -3 }, [], flat);
      expect(s.tree).toBe(-1);
      expect(Math.hypot(s.x - 5, s.z + 3)).toBeLessThanOrEqual(LIGHTNING.reach + 1e-6);
      expect(s.y).toBe(0);
    }
  });

  it('høye trær trekker til seg lynet', () => {
    // Et ring av trær rundt magikeren: ett høyt, resten lave
    const trees = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const tall = i === 0;
      trees.push({ x: Math.cos(a) * 20, y: tall ? 18 : 6, z: Math.sin(a) * 20, height: tall ? 18 : 6 });
    }
    const rng = createRng(5);
    let tall = 0;
    let onTree = 0;
    for (let i = 0; i < 400; i++) {
      const s = pickStrike(rng, { x: 0, y: 0, z: 0 }, trees, flat);
      if (s.tree >= 0) {
        onTree++;
        expect(s.y).toBe(trees[s.tree].y);
      }
      if (s.tree === 0) tall++;
    }
    expect(onTree).toBeGreaterThan(30);
    // Det høye treet får langt mer enn sin andel (1/24)
    expect(tall / onTree).toBeGreaterThan(3 / 24);
  });

  it('lynstrålen går fra skyen helt ned til målet', () => {
    const top = { x: 3, y: 70, z: -2 };
    const bottom = { x: 0, y: 1, z: 0 };
    const p = boltPath(createRng(9), top, bottom, 14);
    expect(p).toHaveLength(15);
    expect(p[0]).toEqual(top);
    expect(p[14]).toEqual(bottom);
    for (let i = 1; i < p.length; i++) expect(p[i].y).toBeLessThan(p[i - 1].y + 2);
  });

  it('torden kommer etter glimtet', () => {
    expect(thunderDelay(0)).toBe(0);
    expect(thunderDelay(343)).toBeCloseTo(1);
  });
});
