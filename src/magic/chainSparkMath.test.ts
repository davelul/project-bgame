import { describe, expect, it } from 'vitest';
import { CHAIN_SPARK, pickChain, sparkJumps } from './chainSparkMath';

/** Mål som flat liste: x, z, radius. */
const pts = (...list: [number, number, number?][]) => list.flatMap(([x, z, r]) => [x, z, r ?? 0.4]);

describe('Chain Spark', () => {
  it('starter med 4 hopp, og kortene gir flere opp til taket', () => {
    expect(sparkJumps(0)).toBe(CHAIN_SPARK.jumps);
    expect(sparkJumps(2)).toBe(CHAIN_SPARK.jumps + 2);
    expect(sparkJumps(50)).toBe(CHAIN_SPARK.maxJumps);
    expect(sparkJumps(-50)).toBe(0);
  });

  it('treffer nærmeste først og hopper så til nærmeste etter tur', () => {
    const p = pts([9, 0], [3, 0], [6, 0], [3, 4]);
    const out: number[] = [];
    const n = pickChain(0, 0, p, 4, 14, 7, 5, out);
    expect(n).toBe(4);
    // (3,0) er nærmest magikeren. Derfra er (6,0) 3 m unna og (3,4) 4 m unna.
    expect(out).toEqual([1, 2, 0, 3]);
  });

  it('treffer aldri samme monster to ganger', () => {
    const p = pts([2, 0], [3, 0]);
    const out: number[] = [];
    expect(pickChain(0, 0, p, 2, 14, 7, 5, out)).toBe(2);
    expect(new Set(out).size).toBe(2);
  });

  it('stopper når antall treff er nådd', () => {
    const p = pts([1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0]);
    const out: number[] = [];
    expect(pickChain(0, 0, p, 6, 14, 7, 3, out)).toBe(3);
    expect(out).toEqual([0, 1, 2]);
  });

  it('gjør ingenting når ingen står innen rekkevidde', () => {
    const out: number[] = [9];
    expect(pickChain(0, 0, pts([20, 0]), 1, 14, 7, 5, out)).toBe(0);
    expect(out).toEqual([]);
  });

  it('stopper når neste monster står for langt unna til å hoppe', () => {
    const p = pts([5, 0], [20, 0]);
    const out: number[] = [];
    expect(pickChain(0, 0, p, 2, 14, 7, 5, out)).toBe(1);
    expect(out).toEqual([0]);
  });

  it('måler til kanten, så et stort monster nås lenger unna', () => {
    const out: number[] = [];
    expect(pickChain(0, 0, pts([16, 0, 0.4]), 1, 14, 7, 5, out)).toBe(0);
    expect(pickChain(0, 0, pts([16, 0, 3]), 1, 14, 7, 5, out)).toBe(1);
  });

  it('bruker bare de `n` første målene i listen', () => {
    const p = pts([5, 0], [2, 0]);
    const out: number[] = [];
    expect(pickChain(0, 0, p, 1, 14, 7, 5, out)).toBe(1);
    expect(out).toEqual([0]);
  });
});
