import { describe, expect, it } from 'vitest';
import { MouseSpikeFilter } from './MouseFilter';

describe('MouseSpikeFilter', () => {
  it('godtar vanlige bevegelser', () => {
    const f = new MouseSpikeFilter();
    for (let i = 0; i < 50; i++) expect(f.accept(5, -3)).toBe(true);
  });

  it('kaster et plutselig enormt hopp midt i rolig bevegelse', () => {
    const f = new MouseSpikeFilter();
    for (let i = 0; i < 20; i++) f.accept(4, 1);
    expect(f.accept(1800, 0)).toBe(false);
    expect(f.accept(-900, 40)).toBe(false);
    // og fortsetter som normalt etterpå
    expect(f.accept(4, 1)).toBe(true);
  });

  it('godtar raske, men ekte sveip som bygger seg opp', () => {
    const f = new MouseSpikeFilter();
    const sweep = [10, 30, 60, 100, 160, 220, 260, 200, 120, 50];
    for (const dx of sweep) expect(f.accept(dx, 0)).toBe(true);
  });

  it('kaster alltid helt urealistiske verdier', () => {
    const f = new MouseSpikeFilter();
    for (let i = 0; i < 20; i++) f.accept(300, 0);
    expect(f.accept(5000, 0)).toBe(false);
  });
});
