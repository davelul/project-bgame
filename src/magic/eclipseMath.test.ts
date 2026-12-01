import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BREAK_T,
  ECLIPSE,
  ECLIPSE_T,
  breakFade,
  eclipseAmount,
  eclipseCam,
  eclipseScreen,
  eclipseShake,
  eclipseTimeScale,
  liftAt,
  planetFall,
  planetRadius,
  waveAt,
  waveReachTime,
  type EclipseCam,
  type EclipseScreen,
} from './eclipseMath';

const T = ECLIPSE_T;
const cam = (): EclipseCam => ({ weight: 0, pitch: 0, back: 0, fov: 0 });
const screen = (): EclipseScreen => ({ sun: 0, lens: 0, lines: 0, duo: 0, invert: 0, flash: 0, aberr: 0, shock: 0, shockAmount: 0 });

describe('eclipse timeline', () => {
  it('runs in order', () => {
    expect(T.darkFrom).toBeLessThan(T.darkTo);
    expect(T.gatherFrom).toBeLessThan(T.gatherTo);
    expect(T.hold).toBeLessThanOrEqual(T.release);
    expect(T.hush).toBeLessThan(T.release);
    expect(T.release).toBeLessThan(T.impact);
    expect(T.impact).toBeLessThan(T.burst);
    expect(T.burst).toBeLessThan(T.waveEnd);
    expect(T.clearFrom).toBeLessThan(T.clearTo);
    expect(T.landFrom).toBeLessThan(T.end);
  });

  it('darkens the sun and gives it back', () => {
    expect(eclipseAmount(0)).toBe(0);
    expect(eclipseAmount(T.darkTo)).toBeCloseTo(1);
    expect(eclipseAmount(T.impact)).toBeCloseTo(1);
    expect(eclipseAmount(T.clearTo)).toBe(0);
  });

  it('lifts the apprentice and puts him down again', () => {
    expect(liftAt(0)).toBe(0);
    expect(liftAt(3)).toBeGreaterThan(2);
    expect(liftAt(T.end)).toBeCloseTo(0, 3);
    // Slaget nedover drar kroppen litt ned
    expect(liftAt(T.release + 0.1)).toBeLessThan(liftAt(T.release - 0.05));
  });

  it('grows the planet while gathering', () => {
    expect(planetRadius(0)).toBeCloseTo(ECLIPSE.startRadius);
    expect(planetRadius(T.gatherTo)).toBeCloseTo(ECLIPSE.endRadius);
    let last = 0;
    for (let t = T.gatherFrom; t <= T.gatherTo; t += 0.25) {
      expect(planetRadius(t)).toBeGreaterThanOrEqual(last);
      last = planetRadius(t);
    }
  });

  it('drops the planet with growing speed', () => {
    expect(planetFall(T.release)).toBe(0);
    expect(planetFall(T.impact)).toBe(1);
    const mid = (T.release + T.impact) / 2;
    // Akselererer: mindre enn halvveis på halve tida
    expect(planetFall(mid)).toBeLessThan(0.5);
  });

  it('holds the wave back until the burst, then sends it over the whole map', () => {
    expect(waveAt(T.impact + 0.1)).toBe(0);
    expect(waveAt(T.burst)).toBe(0);
    expect(waveAt(T.waveEnd)).toBe(1);
    expect(waveAt((T.burst + T.waveEnd) / 2)).toBeGreaterThan(0.5);
    // Kartet er 320 m bredt: bølgen når ut uansett hvor planeten treffer
    expect(ECLIPSE.waveRadius).toBeGreaterThan(300);
  });

  it('wave reach time is the inverse of the wave', () => {
    for (const d of [0, 10, 40, 80]) {
      const s = waveReachTime(d);
      expect(waveAt(T.burst + s) * ECLIPSE.waveRadius).toBeCloseTo(d, 3);
    }
    expect(waveReachTime(500)).toBeCloseTo(T.waveEnd - T.burst);
  });

  it('holds its breath, stands still from impact to burst and comes back to normal speed', () => {
    expect(eclipseTimeScale(1)).toBe(1);
    expect(eclipseTimeScale(T.release - 0.01)).toBeLessThan(0.4);
    expect(eclipseTimeScale(T.impact + 0.05)).toBeLessThan(0.05);
    expect(eclipseTimeScale(T.burst - 0.01)).toBeLessThan(0.05);
    expect(eclipseTimeScale(T.burst + 0.01)).toBeGreaterThan(0.25);
    expect(eclipseTimeScale(T.end)).toBeCloseTo(1, 2);
    for (let t = 0; t < T.end; t += 0.05) {
      const s = eclipseTimeScale(t);
      expect(s).toBeGreaterThan(0);
      expect(s).toBeLessThanOrEqual(1);
    }
  });

  it('shakes hardest at impact and goes quiet in the hush', () => {
    expect(eclipseShake(T.hush + 0.1)).toBe(0);
    expect(eclipseShake(T.burst)).toBeCloseTo(1);
    expect(eclipseShake(T.burst - 0.1)).toBeLessThan(0.3);
    expect(eclipseShake(T.end)).toBeLessThan(0.02);
  });

  it('camera tilts up to the sky and follows the planet down', () => {
    const c = cam();
    expect(eclipseCam(0, c).weight).toBe(0);
    eclipseCam(4, c);
    expect(c.weight).toBeCloseTo(1);
    expect(c.pitch).toBeGreaterThan(0.4);
    eclipseCam(T.impact + 0.2, c);
    expect(c.pitch).toBeLessThan(0);
    expect(eclipseCam(T.end, c).weight).toBeCloseTo(0);
  });

  it('screen: negative frame and duotone standstill at impact, flash and shock ring at the burst', () => {
    const s = screen();
    eclipseScreen(4, s);
    expect(s.sun).toBeCloseTo(1);
    expect(s.invert + s.flash + s.duo + s.shockAmount).toBe(0);
    eclipseScreen(T.impact + 0.02, s);
    expect(s.invert).toBe(1);
    expect(s.duo).toBe(1);
    eclipseScreen(T.burst - 0.1, s);
    expect(s.invert).toBe(0);
    expect(s.duo).toBe(1);
    expect(s.shockAmount).toBe(0);
    eclipseScreen(T.burst + 0.1, s);
    expect(s.flash).toBeGreaterThan(0.5);
    expect(s.shockAmount).toBeGreaterThan(0.5);
    expect(s.shock).toBeGreaterThan(0);
    eclipseScreen(T.end, s);
    expect(s.duo + s.invert + s.flash + s.shockAmount).toBe(0);
  });

  it('break fades everything out', () => {
    expect(breakFade(0)).toBe(1);
    expect(breakFade(BREAK_T)).toBe(0);
  });
});

describe('Eclipse controller', () => {
  const g = globalThis as Record<string, unknown>;
  const had = 'document' in g;
  beforeAll(() => {
    if (!had) {
      const el = () => ({ className: '', textContent: '', classList: { toggle() {} } });
      g.document = { createElement: el, body: { append() {} } };
    }
  });
  afterAll(() => {
    if (!had) delete g.document;
  });

  it('channels, then runs by itself to the end', async () => {
    const { Eclipse } = await import('./Eclipse');
    const e = new Eclipse();
    expect(e.begin()).toBe(true);
    expect(e.begin()).toBe(false);
    expect(e.immune).toBe(true);
    expect(e.channeling).toBe(true);
    const beats: string[] = [];
    for (let i = 0; i < 1000 && e.active; i++) {
      const b = e.tick(1 / 60);
      if (b) beats.push(b);
      if (e.t > T.hold + 0.1) {
        expect(e.channeling).toBe(false);
        // Å slippe nå bryter ingenting
        expect(e.letGo()).toBe(false);
      }
    }
    expect(beats).toEqual(['release', 'impact', 'burst', 'done']);
    expect(e.active).toBe(false);
    expect(e.immune).toBe(false);
  });

  it('breaks when let go too early', async () => {
    const { Eclipse } = await import('./Eclipse');
    const e = new Eclipse();
    e.begin();
    for (let i = 0; i < 120; i++) e.tick(1 / 60);
    expect(e.letGo()).toBe(true);
    expect(e.phase).toBe('broken');
    expect(e.immune).toBe(false);
    expect(e.timeScale).toBe(1);
    let done = false;
    for (let i = 0; i < 200 && !done; i++) done = e.tick(1 / 60) === 'done';
    expect(done).toBe(true);
    expect(e.phase).toBe('idle');
  });
});
