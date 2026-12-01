import { describe, expect, it } from 'vitest';
import { pieceReach } from '../destruction/pieces';
import { barrelModel, crateModel, OAK_BARREL, rockModel } from './propModels';

const loose = (m: { pieces: { decor?: boolean }[] }) => m.pieces.filter((p) => !p.decor).length;

describe('malte props', () => {
  it('kasse: holder seg innenfor kassa, og blir ikke til altfor mange biter', () => {
    for (const s of [0.85, 0.55]) {
      const m = crateModel(s, 1);
      expect(m.shape).toEqual({ kind: 'box', half: s / 2 });
      for (const p of m.pieces) for (let k = 0; k < 3; k++) expect(Math.abs(p.pos[k]!)).toBeLessThan(s / 2 + 0.03);
      expect(loose(m)).toBeGreaterThan(20);
      expect(loose(m)).toBeLessThanOrEqual(40);
      expect(m.damaged).toHaveLength(m.pieces.length);
    }
  });

  it('tønne: tolv buede staver, to lokk og to jernbånd', () => {
    const m = barrelModel(1);
    expect(m.pieces.filter((p) => p.shape === 'stave')).toHaveLength(OAK_BARREL.staves);
    expect(m.pieces.filter((p) => p.shape === 'band')).toHaveLength(2);
    expect(m.pieces.filter((p) => p.shape === 'cylinder' && !p.decor)).toHaveLength(2);
    for (const p of m.pieces) expect(pieceReach(p)).toBeLessThan(OAK_BARREL.halfHeight + OAK_BARREL.rMid);
    expect(m.shape.kind).toBe('hull');
  });

  it('steiner: alle tre variantene deles i klumper og har en kollider', () => {
    for (const v of ['cracked', 'crystal', 'slate'] as const) {
      const m = rockModel(v, 0.45, 7);
      const chunks = m.pieces.filter((p) => !p.decor && (p.material === 'granite' || p.material === 'slate'));
      expect(chunks.length).toBeGreaterThanOrEqual(5);
      for (const p of chunks) expect(pieceReach(p)).toBeLessThan(0.45 * 2);
      expect(m.shape.kind === 'hull' && m.shape.points.length).toBeGreaterThan(30);
      expect(m.bottom).toBeGreaterThan(0.1);
      expect(m.glitter).toBe(v === 'crystal');
    }
    expect(rockModel('crystal', 0.45, 7).pieces.filter((p) => p.material === 'crystal')).toHaveLength(3);
  });
});
