import { describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, keyLabel, rebind, sanitizeBindings, unboundActions } from './keybinds';

describe('rebind', () => {
  it('setter en ny tast', () => {
    const { bindings, takenFrom } = rebind(DEFAULT_BINDINGS, 'jump', 1, 'KeyJ');
    expect(bindings.jump).toEqual(['Space', 'KeyJ']);
    expect(takenFrom).toBeNull();
  });

  it('flytter en tast som var i bruk, og sier fra hvor den kom fra', () => {
    const { bindings, takenFrom } = rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyE');
    expect(bindings.jump[0]).toBe('KeyE');
    expect(bindings.castTeleport).toEqual(['', '']);
    expect(takenFrom).toBe('castTeleport');
  });

  it('flytter mellom plassene på samme handling uten å si fra', () => {
    const { bindings, takenFrom } = rebind(DEFAULT_BINDINGS, 'forward', 1, 'KeyW');
    expect(bindings.forward).toEqual(['', 'KeyW']);
    expect(takenFrom).toBeNull();
  });

  it('tømmer en plass', () => {
    expect(rebind(DEFAULT_BINDINGS, 'forward', 1, '').bindings.forward).toEqual(['KeyW', '']);
  });

  it('endrer ikke originalen', () => {
    rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyJ');
    expect(DEFAULT_BINDINGS.jump[0]).toBe('Space');
  });
});

describe('sanitizeBindings', () => {
  it('gir standard for tomme eller ødelagte data', () => {
    expect(sanitizeBindings(null)).toEqual(DEFAULT_BINDINGS);
    expect(sanitizeBindings('tull')).toEqual(DEFAULT_BINDINGS);
    expect(sanitizeBindings({ jump: 'Space', forward: [1, 2] })).toEqual(DEFAULT_BINDINGS);
  });

  it('beholder gyldige bindinger', () => {
    const b = sanitizeBindings({ ...DEFAULT_BINDINGS, jump: ['KeyJ', ''] });
    expect(b.jump).toEqual(['KeyJ', '']);
  });

  it('fjerner reserverte taster og duplikater', () => {
    const b = sanitizeBindings({ ...DEFAULT_BINDINGS, jump: ['Escape', 'KeyW'] });
    expect(b.jump).toEqual(['', '']);
    expect(b.forward[0]).toBe('KeyW');
  });
});

describe('keyLabel og unboundActions', () => {
  it('lager lesbare navn', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('Digit3')).toBe('3');
    expect(keyLabel('Space')).toBe('Space');
    expect(keyLabel('Semicolon')).toBe('Ø');
    expect(keyLabel('Mouse2')).toBe('Right mouse');
    expect(keyLabel('')).toBe('–');
  });

  it('finner handlinger uten tast', () => {
    expect(unboundActions(DEFAULT_BINDINGS)).toEqual([]);
    const b = rebind(DEFAULT_BINDINGS, 'jump', 0, 'KeyE').bindings;
    expect(unboundActions(b)).toEqual(['castTeleport']);
  });
});
