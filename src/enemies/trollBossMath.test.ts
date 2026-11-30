import { describe, expect, it } from 'vitest';
import { angleTo, logHits, pickTrollAttack, pickTrollMelee, spikeLine, swipeHits, TROLL_BOSS, waveHits } from './trollBossMath';

const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length]!;
};

describe('The Troll', () => {
  it('brøler bare når brølet er klart, og gjentar ikke samme angrep', () => {
    for (let i = 0; i < 50; i++) {
      const r = Math.random;
      expect(pickTrollAttack(r, 10, false, null)).not.toBe('roar');
      expect(pickTrollAttack(r, 10, true, 'boulder')).not.toBe('boulder');
    }
  });

  it('griper bare når du står foran ham og grepet er klart', () => {
    const always = seq([0]);
    expect(pickTrollMelee(always, 4, 0, true, null)).toBe('grab');
    expect(pickTrollMelee(always, 4, 0, false, null)).not.toBe('grab');
    expect(pickTrollMelee(always, 4, 1.5, true, null)).not.toBe('grab');
    expect(pickTrollMelee(always, TROLL_BOSS.grabRange + 1, 0, true, null)).not.toBe('grab');
  });

  it('vinkelen til et punkt', () => {
    expect(angleTo(0, 5, 0)).toBeCloseTo(0);
    expect(angleTo(5, 0, 0)).toBeCloseTo(Math.PI / 2);
    expect(Math.abs(angleTo(0, -5, 0))).toBeCloseTo(Math.PI);
  });

  it('det feiende slaget treffer foran og på siden, ikke bak eller langt unna', () => {
    expect(swipeHits(0, 5, 0)).toBe(true);
    expect(swipeHits(4, 3, 0)).toBe(true);
    expect(swipeHits(0, -5, 0)).toBe(false);
    expect(swipeHits(0, TROLL_BOSS.swipeRange + 1, 0)).toBe(false);
  });

  it('steinpiggene går i en linje ut fra ham, en etter en', () => {
    const line = spikeLine(0, 0, 0, 5, 2, 0.1);
    expect(line).toHaveLength(5);
    expect(line[0]!.x).toBeCloseTo(0);
    expect(line[4]!.z).toBeGreaterThan(line[0]!.z);
    expect(line[4]!.t).toBeCloseTo(0.4);
  });

  it('stokken treffer når du står i veien, men ikke når du hopper over', () => {
    expect(logHits(0, 0, 0, -4, 0, 4, 0, 0.45)).toBe(true);
    expect(logHits(0, 0, 1, -4, 0, 4, 0, 0.45)).toBe(false);
    expect(logHits(0, 3, 0, -4, 0, 4, 0, 0.45)).toBe(false);
    expect(logHits(6, 0, 0, -4, 0, 4, 0, 0.45)).toBe(false);
  });

  it('bølgen treffer bare der den er, og ikke når du hopper', () => {
    expect(waveHits(10, 9.5, 10.5, 0)).toBe(true);
    expect(waveHits(10, 9.5, 10.5, 1)).toBe(false);
    expect(waveHits(15, 9.5, 10.5, 0)).toBe(false);
  });
});
