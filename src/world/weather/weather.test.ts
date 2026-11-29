import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/random';
import {
  fireBurnRate,
  fireSpreadFactor,
  groundGrip,
  mixParams,
  nextKind,
  nextWetness,
  WEATHER,
  WEATHER_FX,
  WEATHER_PRESETS,
  WeatherClock,
  WeatherState,
  WIND,
  windAccel,
  windStrength,
} from './weather';

describe('vær', () => {
  it('glir mykt mellom to vær', () => {
    const a = WEATHER_PRESETS.sun;
    const b = WEATHER_PRESETS.rain;
    expect(mixParams(a, b, 0)).toEqual(a);
    expect(mixParams(a, b, 1)).toEqual(b);
    const mid = mixParams(a, b, 0.5);
    expect(mid.rain).toBeCloseTo(0.5, 5);
  });

  it('skifter aldri til det samme været', () => {
    const rng = createRng(4);
    for (let i = 0; i < 50; i++) expect(nextKind('rain', rng)).not.toBe('rain');
  });

  it('skifter av seg selv etter en stund', () => {
    const c = new WeatherClock(createRng(1));
    c.snap('sun');
    for (let t = 0; t < WEATHER.maxSpell + WEATHER.blend + 1; t += 0.5) c.update(0.5);
    expect(c.kind).not.toBe('sun');
  });

  it('et fast valg kommer raskt og blir værende', () => {
    const c = new WeatherClock(createRng(2));
    c.snap('sun');
    c.choose('rain');
    for (let t = 0; t < WEATHER.quickBlend + 0.5; t += 0.1) c.update(0.1);
    expect(c.params.rain).toBeCloseTo(1, 3);
    for (let t = 0; t < 1000; t += 1) c.update(1);
    expect(c.kind).toBe('rain');
  });
});

describe('været i verden', () => {
  it('bakken blir våt i regn og tørker sakte', () => {
    let wet = 0;
    for (let t = 0; t < 30; t += 0.5) wet = nextWetness(wet, 1, 0.5);
    expect(wet).toBeGreaterThan(0.95);
    let dry = wet;
    for (let t = 0; t < 10; t += 0.5) dry = nextWetness(dry, 0, 0.5);
    expect(dry).toBeLessThan(wet);
    expect(dry).toBeGreaterThan(0.7);
  });

  it('våt bakke er glatt', () => {
    expect(groundGrip(0)).toBe(1);
    expect(groundGrip(1)).toBeCloseTo(WEATHER_FX.wetGrip);
  });

  it('ild sprer seg dårlig i regn og best med vinden', () => {
    const dry = fireSpreadFactor({ damp: 0, windX: 0, windZ: 0 }, 1, 0);
    const wet = fireSpreadFactor({ damp: 1, windX: 0, windZ: 0 }, 1, 0);
    expect(dry).toBe(1);
    expect(wet).toBeLessThan(0.2);
    const windy = { damp: 0, windX: 1, windZ: 0 };
    expect(fireSpreadFactor(windy, 1, 0)).toBeGreaterThan(1.5);
    expect(fireSpreadFactor(windy, -1, 0)).toBeLessThan(0.5);
    expect(fireBurnRate({ damp: 1, windX: 0, windZ: 0 })).toBeGreaterThan(3);
  });

  it('vinden tar lette ting mer enn tunge, og ingenting når det er stille', () => {
    expect(windAccel(0.2, 10)).toBe(0);
    const light = windAccel(1.2, 10);
    const heavy = windAccel(1.2, 300);
    expect(light).toBeGreaterThan(heavy);
    // Sterk nok til å skyve en lett kasse langs bakken (friksjon ca. 0.6 × 9.81)
    expect(light).toBeGreaterThan(6);
    // Ting som allerede farer av gårde med vinden får ikke mer fart
    expect(windAccel(1.2, 10, WIND.maxSpeed)).toBe(0);
    expect(windStrength(WEATHER_PRESETS.sun.wind, 1)).toBeLessThan(WIND.calm);
    expect(windStrength(WEATHER_PRESETS.wind.wind, 0.3)).toBeGreaterThan(WIND.calm);
  });

  it('samlet vær: regn gjør det vått for ilden', () => {
    const w = new WeatherState(createRng(3));
    w.snap('rain');
    expect(w.wet).toBe(1);
    expect(w.fire.damp).toBe(1);
    w.snap('wind');
    w.update(0.1, 0.5);
    expect(Math.hypot(w.wind.x, w.wind.z)).toBeCloseTo(w.strength, 5);
    expect(w.fire.damp).toBeLessThan(0.05);
  });
});
