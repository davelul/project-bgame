import { describe, expect, it } from 'vitest';
import { computePose, footfallsBetween, stridePhasePerMeter, type PoseInput } from './pose';

const base: PoseInput = { speed: 0, grounded: true, vy: 0, phase: 0, time: 0, land: 0 };

describe('pose', () => {
  it('står rolig når farten er 0', () => {
    for (const phase of [0, 1, 2, 3]) {
      const p = computePose({ ...base, phase });
      expect(Math.abs(p.thighL)).toBeLessThan(1e-9);
      expect(Math.abs(p.thighR)).toBeLessThan(1e-9);
    }
  });

  it('beina svinger motsatt vei når man går', () => {
    const p = computePose({ ...base, speed: 4.6, phase: Math.PI / 2 });
    expect(Math.sign(p.thighL)).toBe(-Math.sign(p.thighR));
    expect(Math.abs(p.thighL)).toBeGreaterThan(0.4);
  });

  it('venstre arm svinger motsatt av venstre bein', () => {
    const p = computePose({ ...base, speed: 4.6, phase: Math.PI / 2 });
    expect(Math.sign(p.shoulderL)).toBe(-Math.sign(p.thighL));
  });

  it('lener seg mer fremover og svinger mer når man løper', () => {
    const walk = computePose({ ...base, speed: 4.6, phase: Math.PI / 2 });
    const run = computePose({ ...base, speed: 8.2, phase: Math.PI / 2 });
    expect(run.spineLean).toBeGreaterThan(walk.spineLean);
    expect(Math.abs(run.thighL)).toBeGreaterThan(Math.abs(walk.thighL));
  });

  it('trekker beina opp i lufta', () => {
    const p = computePose({ ...base, grounded: false, vy: 5 });
    expect(p.kneeL).toBeGreaterThan(0.5);
  });

  it('synker litt ved landing', () => {
    const p = computePose({ ...base, land: 0.5 });
    expect(p.hipsY).toBeLessThan(-0.05);
  });

  it('løping gir lengre steg (lavere fase per meter)', () => {
    expect(stridePhasePerMeter(8.2)).toBeLessThan(stridePhasePerMeter(4.6));
  });

  it('gir aldri ugyldige tall', () => {
    for (let i = 0; i < 200; i++) {
      const p = computePose({ speed: i * 0.05, grounded: i % 3 !== 0, vy: (i % 20) - 10, phase: i * 0.3, time: i * 0.1, land: (i % 10) / 10 });
      for (const v of Object.values(p)) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('footfallsBetween', () => {
  it('ingen fottrinn uten bevegelse', () => {
    expect(footfallsBetween(1, 1)).toEqual([]);
    expect(footfallsBetween(2, 1)).toEqual([]);
  });

  it('høyre fot ved π/2, venstre ved 3π/2', () => {
    expect(footfallsBetween(0, Math.PI / 2 + 0.01)).toEqual(['right']);
    expect(footfallsBetween(Math.PI, (3 * Math.PI) / 2 + 0.01)).toEqual(['left']);
  });

  it('annenhver fot over flere steg, og teller ikke samme steg to ganger', () => {
    expect(footfallsBetween(0, 4 * Math.PI)).toEqual(['right', 'left', 'right', 'left']);
    const a = footfallsBetween(0, 2);
    const b = footfallsBetween(2, 4);
    expect([...a, ...b]).toEqual(footfallsBetween(0, 4));
  });
});
