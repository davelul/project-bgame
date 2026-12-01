import { describe, expect, it } from 'vitest';
import { STAMINA, Stamina } from './stamina';

describe('stamina for nød-sprint', () => {
  it('tømmes kun når du sprinter og beveger deg', () => {
    const s = new Stamina();
    expect(s.step(true, false, 1)).toBe(false);
    expect(s.value).toBe(STAMINA.max);
    expect(s.step(true, true, 1)).toBe(true);
    expect(s.value).toBeCloseTo(STAMINA.max - STAMINA.drain);
    expect(s.sprinting).toBe(true);
  });

  it('venter en kort pause etter sprint før den lader sakte opp', () => {
    const s = new Stamina();
    s.step(true, true, 1);
    const afterSprint = s.value;
    // Under pausen skjer det ingenting
    s.step(false, true, STAMINA.regenDelay * 0.5);
    expect(s.value).toBeCloseTo(afterSprint);
    // Etter resten av pausen begynner den å lade
    s.step(false, true, STAMINA.regenDelay * 0.5);
    expect(s.value).toBeCloseTo(afterSprint);
    s.step(false, true, 1);
    expect(s.value).toBeCloseTo(afterSprint + STAMINA.regen);
  });

  it('blir utmattet ved 0 og krever lading over terskelen før ny sprint', () => {
    const s = new Stamina();
    // Tøm hele baren
    for (let i = 0; i < 40; i++) s.step(true, true, 0.1);
    expect(s.value).toBe(0);
    expect(s.exhausted).toBe(true);
    // Kan ikke sprinte mens utmattet
    expect(s.step(true, true, 0.1)).toBe(false);
    // Vent utmattelsespausen + litt lading under terskel
    s.step(false, false, STAMINA.exhaustedDelay);
    s.step(false, false, 0.5);
    expect(s.exhausted).toBe(true);
    expect(s.step(true, true, 0.1)).toBe(false);
    // Lad over terskelen
    s.step(false, false, 3);
    expect(s.exhausted).toBe(false);
    expect(s.step(true, true, 0.1)).toBe(true);
  });

  it('respekterer regenMul og setMax', () => {
    const s = new Stamina();
    s.setMax(125);
    s.regenMul = 1.5;
    expect(s.max).toBe(125);
    expect(s.value).toBe(125);
    s.step(true, true, 1);
    const low = s.value;
    s.step(false, false, STAMINA.regenDelay);
    s.step(false, false, 1);
    expect(s.value).toBeCloseTo(low + STAMINA.regen * 1.5);
  });
});
