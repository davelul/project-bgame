import { describe, expect, it } from 'vitest';
import { SpellBook, SPELLS } from './spells';

describe('trylleformler', () => {
  it('åtte formler, kraftstøt først og valgt fra start', () => {
    expect(SPELLS).toHaveLength(8);
    const b = new SpellBook();
    expect(b.current.id).toBe('force');
  });

  it('kan velge alle sju formlene, men ikke en som ikke finnes', () => {
    const b = new SpellBook();
    expect(b.select(1)).toBe(true);
    expect(b.current.id).toBe('fire');
    expect(b.select(6)).toBe(true);
    expect(b.current.id).toBe('void');
    expect(b.select(42)).toBe(false);
    expect(b.current.id).toBe('void');
  });

  it('nedkjøling per formel', () => {
    const b = new SpellBook();
    b.select(1);
    expect(b.trigger()).toBe(true);
    expect(b.trigger()).toBe(false);
    expect(b.ready(0)).toBe(true); // kraftstøtet har egen nedkjøling
    expect(b.cooldownFraction(1)).toBeCloseTo(1);
    b.update(SPELLS[1].cooldown + 0.01);
    expect(b.trigger()).toBe(true);
  });

  it('kan få lengre ventetid, og viser den riktig', () => {
    const b = new SpellBook();
    b.setCooldown(2, 3);
    expect(b.ready(2)).toBe(false);
    expect(b.cooldownFraction(2)).toBeCloseTo(1);
    b.update(1.5);
    expect(b.cooldownFraction(2)).toBeCloseTo(0.5);
    b.update(2);
    expect(b.ready(2)).toBe(true);
  });
});
