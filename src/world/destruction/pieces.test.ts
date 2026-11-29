import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/random';
import { BARREL, barrelPieces, cratePieces, fencePieces, pieceReach, rockPieces } from './pieces';

describe('bitene ting er laget av', () => {
  it('kasse: 16 biter som holder seg innenfor kassen', () => {
    const size = 0.85;
    const p = cratePieces(size);
    expect(p).toHaveLength(16);
    for (const b of p) {
      expect(b.shape).toBe('box');
      if (b.shape !== 'box') continue;
      for (let k = 0; k < 3; k++) expect(Math.abs(b.pos[k]) + Math.min(...b.half)).toBeLessThanOrEqual(size / 2 + 1e-6);
    }
  });

  it('tønne: staver rundt og to lokk', () => {
    const p = barrelPieces();
    expect(p.filter((b) => b.shape === 'box')).toHaveLength(BARREL.staves);
    expect(p.filter((b) => b.shape === 'cylinder')).toHaveLength(2);
    for (const b of p) {
      expect(Math.hypot(b.pos[0], b.pos[2])).toBeLessThan(BARREL.radius);
      expect(Math.abs(b.pos[1])).toBeLessThan(BARREL.halfHeight);
    }
  });

  it('gjerde: stolpe(r) og fire spilehalvdeler som dekker hele lengden', () => {
    const len = 1.6;
    const p = fencePieces(len, false);
    expect(p).toHaveLength(5);
    expect(fencePieces(len, true)).toHaveLength(6);
    const rails = p.filter((b) => b.shape === 'box' && b.half[0] > 0.2) as { half: number[] }[];
    const total = rails.reduce((s, b) => s + b.half[0] * 2, 0);
    expect(total).toBeCloseTo(len * 2, 5);
  });

  it('stein: riktig antall klumper innenfor steinen', () => {
    const p = rockPieces(0.5, 6, createRng(1));
    expect(p).toHaveLength(6);
    for (const b of p) {
      expect(b.shape).toBe('hull');
      expect(pieceReach(b)).toBeLessThan(0.5 * 1.1);
    }
  });
});
