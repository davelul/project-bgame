import { describe, expect, it } from 'vitest';
import { FixedStepLoop } from './FixedStepLoop';

function makeLoop(hz = 60, max = 5) {
  const steps: number[] = [];
  const alphas: number[] = [];
  const loop = new FixedStepLoop(
    { fixedUpdate: (dt) => steps.push(dt), render: (a) => alphas.push(a) },
    hz,
    max,
  );
  return { loop, steps, alphas };
}

describe('FixedStepLoop', () => {
  it('kjører ett steg per 1/60 s', () => {
    const { loop, steps } = makeLoop();
    expect(loop.advance(1 / 60 + 1e-9)).toBe(1);
    expect(steps[0]).toBeCloseTo(1 / 60);
  });

  it('samler opp tid fra korte bilder (144 Hz-skjerm)', () => {
    const { loop, steps } = makeLoop();
    for (let i = 0; i < 144; i++) loop.advance(1 / 144);
    // ett sekund med 144 bilder skal gi ca. 60 fysikk-steg
    expect(steps.length).toBeGreaterThanOrEqual(59);
    expect(steps.length).toBeLessThanOrEqual(60);
  });

  it('kjører flere steg på trege bilder (30 Hz-skjerm)', () => {
    const { loop } = makeLoop();
    expect(loop.advance(1 / 30 + 1e-9)).toBe(2);
  });

  it('begrenser antall steg per bilde ved store hopp', () => {
    const { loop } = makeLoop(60, 5);
    expect(loop.advance(0.2)).toBe(5);
    // resten kastes, så neste korte bilde gir ikke en ny haug med steg
    expect(loop.advance(1 / 60 + 1e-9)).toBe(1);
  });

  it('ignorerer negative og ugyldige verdier', () => {
    const { loop, steps } = makeLoop();
    loop.advance(-1);
    loop.advance(Number.NaN);
    expect(steps.length).toBe(0);
  });

  it('gir alpha mellom 0 og 1', () => {
    const { loop, alphas } = makeLoop();
    loop.advance(1 / 120);
    expect(alphas[0]).toBeGreaterThan(0.4);
    expect(alphas[0]).toBeLessThan(0.6);
  });
});
