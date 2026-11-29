import { describe, expect, it } from 'vitest';
import { createRng } from '../core/random';
import { BIRD_SPECIES, birdPhrase, GustModel, phraseLength, volumeToGain } from './synth';

describe('volumeToGain', () => {
  it('er stille når lyden er av', () => {
    expect(volumeToGain(1, false)).toBe(0);
  });
  it('følger en kurve som er jevnere for øret', () => {
    expect(volumeToGain(1, true)).toBe(1);
    expect(volumeToGain(0.5, true)).toBeCloseTo(0.25);
    expect(volumeToGain(0, true)).toBe(0);
  });
  it('holder seg innenfor 0–1', () => {
    expect(volumeToGain(5, true)).toBe(1);
    expect(volumeToGain(-1, true)).toBe(0);
  });
});

describe('fuglesang', () => {
  it('alle arter lager korte fraser med hørbare toner', () => {
    const rng = createRng(7);
    for (const s of BIRD_SPECIES) {
      for (let i = 0; i < 20; i++) {
        const notes = birdPhrase(s, rng);
        expect(notes.length).toBeGreaterThan(1);
        expect(phraseLength(notes)).toBeLessThan(3);
        for (const n of notes) {
          expect(n.f0).toBeGreaterThan(200);
          expect(n.f1).toBeLessThan(12000);
          expect(n.dur).toBeGreaterThan(0);
          expect(n.gain).toBeGreaterThan(0);
          expect(n.gain).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('tonene kommer i rekkefølge', () => {
    const notes = birdPhrase('warbler', createRng(3));
    for (let i = 1; i < notes.length; i++) expect(notes[i].t).toBeGreaterThan(notes[i - 1].t);
  });

  it('samme frø gir samme sang', () => {
    expect(birdPhrase('tit', createRng(5))).toEqual(birdPhrase('tit', createRng(5)));
  });
});

describe('GustModel', () => {
  it('holder seg mellom 0 og 1 og varierer over tid', () => {
    const g = new GustModel(createRng(11));
    let min = 1;
    let max = 0;
    for (let i = 0; i < 60 * 120; i++) {
      const v = g.update(1 / 60);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(0.2);
  });
});
