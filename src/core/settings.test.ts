import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, LIMITS, QUALITY_PRESETS, pixelRatioFor, sanitizeSettings } from './settings';

describe('sanitizeSettings', () => {
  it('gir standardverdier for tomme data', () => {
    expect(sanitizeSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it('beholder gyldige verdier', () => {
    const s = { sensitivity: 1.5, invertY: true, fov: 90, quality: 'low', soundOn: false, volume: 0.3, showFps: false, weather: 'rain', monsters: false, damageNumbers: false } as const;
    expect(sanitizeSettings(s)).toEqual(s);
  });

  it('holder tall innenfor grensene', () => {
    const s = sanitizeSettings({ sensitivity: 99, fov: 10, volume: -1 });
    expect(s.sensitivity).toBe(LIMITS.sensitivity.max);
    expect(s.fov).toBe(LIMITS.fov.min);
    expect(s.volume).toBe(0);
  });

  it('avviser feil typer og ukjente verdier', () => {
    const s = sanitizeSettings({ sensitivity: 'fort', fov: NaN, quality: 'ultra', invertY: 'ja', showFps: 1, weather: 'snø' });
    expect(s.sensitivity).toBe(DEFAULT_SETTINGS.sensitivity);
    expect(s.fov).toBe(DEFAULT_SETTINGS.fov);
    expect(s.quality).toBe(DEFAULT_SETTINGS.quality);
    expect(s.invertY).toBe(false);
    expect(s.showFps).toBe(true);
    expect(s.weather).toBe('auto');
  });

  it('runder synsfelt til hele grader', () => {
    expect(sanitizeSettings({ fov: 72.6 }).fov).toBe(73);
  });
});

describe('grafikkvalg', () => {
  it('lav tegner færre piksler enn høy på en retina-skjerm', () => {
    expect(pixelRatioFor(QUALITY_PRESETS.low, 2)).toBeLessThan(pixelRatioFor(QUALITY_PRESETS.high, 2));
    expect(pixelRatioFor(QUALITY_PRESETS.high, 2)).toBe(2);
    expect(pixelRatioFor(QUALITY_PRESETS.low, 2)).toBe(0.75);
  });

  it('går aldri over skjermens egen tetthet', () => {
    expect(pixelRatioFor(QUALITY_PRESETS.high, 1)).toBe(1);
  });

  it('mer gress og skygger jo høyere kvalitet', () => {
    const { low, medium, high } = QUALITY_PRESETS;
    expect(low.grassDensity).toBeLessThan(medium.grassDensity);
    expect(medium.grassDensity).toBeLessThan(high.grassDensity);
    expect(low.shadows).toBe(false);
    expect(high.shadows).toBe(true);
  });
});
