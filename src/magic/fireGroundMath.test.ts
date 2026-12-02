import { describe, expect, it } from 'vitest';
import { burnAt, FIRE_GROUND, patchAlive, patchChar, patchGlow, pickSlot, type FirePatch } from './fireGroundMath';

function patch(over: Partial<FirePatch> = {}): FirePatch {
  return { x: 0, y: 0, z: 0, radius: 6, dps: 40, life: 5, age: 0, ...over };
}
const out = (): FirePatch => patch({ life: 0 });

describe('brennende bakke', () => {
  it('tallene fra planen', () => {
    expect(FIRE_GROUND.radius).toBe(6);
    expect(FIRE_GROUND.duration).toBe(5);
    expect(FIRE_GROUND.dps).toBe(40);
    expect(FIRE_GROUND.linger).toBe(3);
  });

  it('skader bare innenfor flekken', () => {
    const p = [patch({ x: 10, z: -4 })];
    expect(burnAt(p, 10, -4)).toBe(40);
    expect(burnAt(p, 15.9, -4)).toBe(40);
    expect(burnAt(p, 16.1, -4)).toBe(0);
    expect(burnAt(p, 10, 2.1)).toBe(0);
  });

  it('en slukket flekk skader ikke', () => {
    expect(burnAt([patch({ age: 5 })], 0, 0)).toBe(0);
    expect(burnAt([out()], 0, 0)).toBe(0);
    expect(patchAlive(patch({ age: 4.99 }))).toBe(true);
    expect(patchAlive(patch({ age: 5 }))).toBe(false);
  });

  it('flekker oppå hverandre legges ikke sammen: den sterkeste gjelder', () => {
    const p = [patch({ dps: 40 }), patch({ x: 2, dps: 90 }), patch({ x: -2, dps: 60 })];
    expect(burnAt(p, 0, 0)).toBe(90);
    // Bare den svakeste når hit
    expect(burnAt(p, -5.5, 0)).toBe(60);
  });

  it('en ny flekk tar en ledig plass, ellers den som snart er slukket', () => {
    expect(pickSlot([patch(), out(), patch()])).toBe(1);
    expect(pickSlot([patch({ age: 1 }), patch({ age: 4 }), patch({ age: 2 })])).toBe(1);
    // Lengre brann (talent) teller: det er tiden som er igjen som avgjør
    expect(pickSlot([patch({ age: 4, life: 9 }), patch({ age: 3 })])).toBe(1);
    // Av flere slukkede tas den som har vært slukket lengst (der gresset har vokst mest opp igjen)
    expect(pickSlot([patch({ age: 6 }), patch({ age: 30 }), patch({ age: 9 })])).toBe(1);
    expect(pickSlot([patch({ age: 6 }), patch({ age: Infinity }), patch()])).toBe(1);
  });

  it('bakken er svidd en stund etter flammene, og så vokser gresset opp igjen', () => {
    expect(patchChar(patch({ age: 0 }), 10)).toBe(0);
    expect(patchChar(patch({ age: 1 }), 10)).toBe(1);
    expect(patchChar(patch({ age: 5 }), 10)).toBe(1);
    expect(patchChar(patch({ age: 8 }), 10)).toBe(1);
    const growing = patchChar(patch({ age: 12 }), 10);
    expect(growing).toBeGreaterThan(0);
    expect(growing).toBeLessThan(1);
    expect(patchChar(patch({ age: 15 }), 10)).toBe(0);
    expect(patchChar(patch({ age: Infinity }), 10)).toBe(0);
  });

  it('blusser opp, brenner jevnt og dør ut', () => {
    expect(patchGlow(patch({ age: 0 }))).toBe(0);
    expect(patchGlow(patch({ age: 0.15 }))).toBeCloseTo(0.5);
    expect(patchGlow(patch({ age: 2 }))).toBe(1);
    const dying = patchGlow(patch({ age: 4.5 }));
    expect(dying).toBeGreaterThan(0);
    expect(dying).toBeLessThan(1);
    expect(patchGlow(patch({ age: 5 }))).toBe(0);
  });
});
