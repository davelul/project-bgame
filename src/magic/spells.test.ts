import { describe, expect, it } from 'vitest';
import { FOREST_SPELLS, SpellBook, SPELLS, WHEEL_SPELL_INDICES } from './spells';

describe('trylleformler', () => {
  it('kraftstøt først og valgt fra start, og pausede formler er ikke aktive i skogen', () => {
    expect(FOREST_SPELLS).toContain('force');
    expect(FOREST_SPELLS).toContain('fire');
    expect(FOREST_SPELLS).toContain('solarBeam');
    expect(FOREST_SPELLS).toContain('shield');
    expect(FOREST_SPELLS).toContain('teleport');
    expect(FOREST_SPELLS).toContain('slimePulse');
    expect(FOREST_SPELLS).not.toContain('cut');
    expect(FOREST_SPELLS).not.toContain('meteor');
    expect(FOREST_SPELLS).not.toContain('void');
    expect(FOREST_SPELLS).not.toContain('eclipse');
    const b = new SpellBook();
    expect(b.current.id).toBe('force');
  });

  it('hjulet viser kun hovedformler (ikke Q/E hurtigkast, passive eller pausede)', () => {
    const b = new SpellBook();
    expect(b.select(1)).toBe(true);
    expect(b.current.id).toBe('fire');
    expect(b.select(2)).toBe(true);
    expect(b.current.id).toBe('solarBeam');
    // Shield (Q) og Teleport (E) bruker hurtigkast, ikke hjulet
    expect(b.select(SPELLS.findIndex((s) => s.id === 'shield'))).toBe(false);
    expect(b.select(SPELLS.findIndex((s) => s.id === 'teleport'))).toBe(false);
    // Passiv formel (slimePulse) kan ikke velges i hjulet
    expect(b.select(SPELLS.findIndex((s) => s.id === 'slimePulse'))).toBe(false);
    // Pauset formel (void) kan ikke velges
    expect(b.select(SPELLS.findIndex((s) => s.id === 'void'))).toBe(false);
    expect(b.select(42)).toBe(false);
    expect(b.current.id).toBe('solarBeam');
    // Gravity Crush er en hovedformel og får fjerde plass i hjulet
    expect(b.select(3)).toBe(true);
    expect(b.current.id).toBe('gravityCrush');
    // Demon Skull er også en hovedformel, på femte plass
    expect(b.select(4)).toBe(true);
    expect(b.current.id).toBe('demonSkull');
    expect(b.select(2)).toBe(true);
    expect(WHEEL_SPELL_INDICES).toEqual([0, 1, 2, 3, 4]);
    expect(b.selectWheel(0)).toBe(true);
    expect(b.current.id).toBe('force');
  });

  it('nedkjøling per formel', () => {
    const b = new SpellBook();
    b.select(1);
    expect(b.trigger()).toBe(true);
    expect(b.trigger()).toBe(false);
    expect(b.ready(0)).toBe(true);
    expect(b.cooldownFraction(1)).toBeCloseTo(1);
    b.update(SPELLS[1]!.cooldown + 0.01);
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

  it('Slime Pulse er passiv og går i fast takt: hvert 5. sekund før kort', () => {
    const pulse = SPELLS.find((s) => s.id === 'slimePulse')!;
    expect(pulse.passive).toBe(true);
    expect(pulse.cooldown).toBe(5);
  });
});
