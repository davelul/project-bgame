import { describe, expect, it } from 'vitest';
import { emptyLook, floatHeight, GRAVITY, GRAVITY_T, gravityLook, gravityPhase, hitStop, inZone, shockRadius } from './gravityMath';

describe('Gravity Crush: tidslinja', () => {
  it('går cast → weightless → slam → after → done', () => {
    expect(gravityPhase(0)).toBe('cast');
    expect(gravityPhase(GRAVITY_T.lift + 0.01)).toBe('weightless');
    expect(gravityPhase(GRAVITY_T.slam + 0.01)).toBe('slam');
    expect(gravityPhase(GRAVITY_T.impact + 0.01)).toBe('after');
    expect(gravityPhase(GRAVITY_T.end + 0.01)).toBe('done');
  });

  it('smellet kommer etter at de har svevd så lenge som balansen sier', () => {
    expect(GRAVITY_T.slam - GRAVITY_T.lift).toBeCloseTo(GRAVITY.hang);
    expect(GRAVITY_T.impact - GRAVITY_T.slam).toBeCloseTo(GRAVITY.fall);
  });
});

describe('Gravity Crush: sveving', () => {
  it('starter på bakken og stiger mot høyden sin', () => {
    expect(floatHeight(0)).toBe(0);
    expect(floatHeight(0.2)).toBeGreaterThan(0.5);
    expect(floatHeight(1.4)).toBeGreaterThan(floatHeight(0.3));
  });

  it('gir hver sin høyde, men aldri under bakken eller langt over søyla', () => {
    for (let s = 0; s <= 1; s += 0.1) {
      for (let t = 0; t < GRAVITY.hang; t += 0.05) {
        const h = floatHeight(t, GRAVITY.height, s);
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThan(GRAVITY.height * 1.6);
      }
    }
    expect(floatHeight(1.4, GRAVITY.height, 0.9)).toBeGreaterThan(floatHeight(1.4, GRAVITY.height, 0.1));
  });
});

describe('Gravity Crush: sonen og trykkbølgen', () => {
  it('tar med det som står innenfor radiusen', () => {
    expect(inZone(0, 0)).toBe(true);
    expect(inZone(GRAVITY.radius - 0.1, 0)).toBe(true);
    expect(inZone(GRAVITY.radius + 0.5, 0)).toBe(false);
    // Store monstre tas med når de stikker inn i sonen
    expect(inZone(GRAVITY.radius + 0.5, 0, GRAVITY.radius, 1.5)).toBe(true);
  });

  it('trykkbølgen går utover og stopper forbi rekkevidden', () => {
    expect(shockRadius(0.1)).toBeGreaterThan(shockRadius(0));
    expect(shockRadius(1)).toBeGreaterThan(GRAVITY.waveRadius);
    expect(shockRadius(10)).toBeLessThan(GRAVITY.waveRadius * 1.5);
  });

  it('verden står nesten stille et kort hogg i smellet', () => {
    expect(hitStop(-0.1)).toBe(1);
    expect(hitStop(GRAVITY.hitStopTime * 0.5)).toBe(GRAVITY.hitStop);
    expect(hitStop(GRAVITY.hitStopTime + 0.01)).toBe(1);
  });
});

describe('Gravity Crush: utseendet', () => {
  it('holder seg innenfor 0–1 hele veien', () => {
    const look = emptyLook();
    for (let t = 0; t < GRAVITY_T.end + 1; t += 0.02) {
      gravityLook(t, look);
      for (const k of ['ring', 'flare', 'column', 'rise', 'streaks', 'flash', 'crater', 'ember', 'dust', 'bend', 'smear'] as const) {
        expect(look[k]).toBeGreaterThanOrEqual(0);
        expect(look[k]).toBeLessThanOrEqual(1);
      }
    }
  });

  it('søyla står mens de svever, stripene kommer i smellet og krateret etterpå', () => {
    const look = emptyLook();
    gravityLook(GRAVITY_T.lift + 0.8, look);
    expect(look.column).toBeGreaterThan(0.9);
    expect(look.flow).toBe(1);
    expect(look.streaks).toBe(0);
    expect(look.crater).toBe(0);
    gravityLook(GRAVITY_T.impact + 0.02, look);
    expect(look.flow).toBe(-1);
    expect(look.streaks).toBeGreaterThan(0.9);
    expect(look.crater).toBe(1);
    expect(look.flash).toBeGreaterThan(0.7);
    gravityLook(GRAVITY_T.end, look);
    expect(look.column).toBe(0);
    expect(look.ring).toBe(0);
  });
});
