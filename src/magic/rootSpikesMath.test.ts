import { describe, expect, it } from 'vitest';
import { densestSpot, ROOT_SPIKES, spikeCount } from './rootSpikesMath';

/** Monstre som flat liste: x, z, størrelse. */
const pts = (...list: [number, number, number?][]) => list.flatMap(([x, z, r]) => [x, z, r ?? 0.4]);

describe('Root Spikes', () => {
  it('svarer 0 når det ikke er noen monstre', () => {
    const out = { x: 9, z: 9 };
    expect(densestSpot([], 0, 2.5, 0, 0, out)).toBe(0);
    expect(out).toEqual({ x: 9, z: 9 });
  });

  it('velger et enslig monster når det er det eneste', () => {
    const out = { x: 0, z: 0 };
    expect(densestSpot(pts([6, -3]), 1, 2.5, 0, 0, out)).toBe(1);
    expect(out.x).toBeCloseTo(6);
    expect(out.z).toBeCloseTo(-3);
  });

  it('velger flokken fremfor den enslige, og sikter midt i flokken', () => {
    const p = pts([2, 0], [10, 0], [11, 0], [10, 1], [11, 1]);
    const out = { x: 0, z: 0 };
    expect(densestSpot(p, 5, 2.5, 0, 0, out)).toBe(4);
    expect(out.x).toBeCloseTo(10.5);
    expect(out.z).toBeCloseTo(0.5);
  });

  it('står to flokker likt, vinner den nærmest magikeren', () => {
    const p = pts([12, 0], [13, 0], [-5, 0], [-6, 0]);
    const out = { x: 0, z: 0 };
    expect(densestSpot(p, 4, 2.5, 0, 0, out)).toBe(2);
    expect(out.x).toBeCloseTo(-5.5);
  });

  it('måler til kanten, så et stort monster like utenfor telles med', () => {
    const out = { x: 0, z: 0 };
    expect(densestSpot(pts([0, 0], [4, 0, 0.4]), 2, 2.5, 0, 0, out)).toBe(1);
    expect(densestSpot(pts([0, 0], [4, 0, 2]), 2, 2.5, 0, 0, out)).toBe(2);
  });

  it('bruker bare de `n` første i listen', () => {
    const p = pts([5, 0], [20, 0], [20.5, 0], [21, 0]);
    const out = { x: 0, z: 0 };
    expect(densestSpot(p, 1, 2.5, 0, 0, out)).toBe(1);
    expect(out.x).toBeCloseTo(5);
  });

  it('tåler en veldig stor flokk', () => {
    const list: [number, number][] = [];
    for (let i = 0; i < 900; i++) list.push([(i % 30) * 3, Math.floor(i / 30) * 3]);
    // En tett klynge et sted i rutenettet
    for (let i = 0; i < 12; i++) list.push([45 + (i % 4) * 0.4, 45 + Math.floor(i / 4) * 0.4]);
    const out = { x: 0, z: 0 };
    expect(densestSpot(pts(...list), list.length, 2.5, 0, 0, out)).toBeGreaterThanOrEqual(12);
    expect(Math.hypot(out.x - 45.6, out.z - 45.4)).toBeLessThan(2.5);
  });

  it('større område gir flere røtter', () => {
    expect(spikeCount(ROOT_SPIKES.radius)).toBe(ROOT_SPIKES.spikes);
    expect(spikeCount(ROOT_SPIKES.radius * 1.5)).toBeGreaterThan(ROOT_SPIKES.spikes);
    expect(spikeCount(0.1)).toBe(4);
  });
});
