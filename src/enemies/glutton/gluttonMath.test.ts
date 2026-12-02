import { describe, expect, it } from 'vitest';

import {
  CH, chomp, CHOMP, cycleLength, footPath, gaitSpeed, GLUTTON_BODY, idle, legReach, mawAngles, roar, ROAR, springStep, trot, TROT, waddle, WADDLE,
  type GluttonPose,
} from './gluttonMath';

const REACH = GLUTTON_BODY.thigh + GLUTTON_BODY.shin;

describe('storeterens gange', () => {
  it('foten står stille i forhold til bakken mens den bærer vekt', () => {
    for (const g of [WADDLE, TROT]) {
      // Kroppen går cycleLength per syklus: foten må gli like fort bakover gjennom hele støttefasen
      const du = 0.01;
      for (let u = 0; u < g.stance - du; u += du) {
        const slip = (footPath(u, g).z - footPath(u + du, g).z) / du;
        expect(slip).toBeCloseTo(cycleLength(g), 5);
      }
    }
  });

  it('fotens bane henger sammen der steget begynner og slutter', () => {
    for (const g of [WADDLE, TROT]) {
      for (const u of [0, g.stance]) {
        const a = footPath(u - 1e-4, g);
        const b = footPath(u + 1e-4, g);
        expect(Math.abs(a.z - b.z)).toBeLessThan(2e-3);
        expect(Math.abs(a.y - b.y)).toBeLessThan(2e-3);
        expect(Math.abs(a.pitch - b.pitch)).toBeLessThan(2e-3);
      }
    }
  });

  it('foten er aldri under bakken, og løftes bare når den svinger fram', () => {
    for (const g of [WADDLE, TROT]) {
      for (let u = 0; u < 1; u += 0.01) {
        const f = footPath(u, g);
        expect(f.y).toBeGreaterThanOrEqual(-1e-9);
        if (u < g.stance * 0.75) expect(f.y).toBe(0);
      }
      expect(footPath(g.stance + (1 - g.stance) * 0.5, g).y).toBeGreaterThan(g.lift * 0.8);
    }
  });

  it('beina rekker ned til føttene i hele syklusen (de korte beina strekkes aldri helt ut)', () => {
    for (const gait of [waddle, trot]) {
      for (let phase = 0; phase < 1; phase += 0.01) {
        const p = gait(phase);
        expect(legReach(p, 'L')).toBeLessThan(REACH * 0.995);
        expect(legReach(p, 'R')).toBeLessThan(REACH * 0.995);
        expect(legReach(p, 'L')).toBeGreaterThan(REACH * 0.6);
      }
    }
  });

  it('venstre og høyre side gjør det samme et halvt steg etter hverandre', () => {
    for (const gait of [waddle, trot]) {
      for (const phase of [0.1, 0.37, 0.8]) {
        const a = gait(phase);
        const b = gait(phase + 0.5);
        expect(a.lz).toBeCloseTo(b.rz, 6);
        expect(a.ly).toBeCloseTo(b.ry, 6);
        expect(a.lx).toBeCloseTo(-b.rx, 6);
        expect(a.px).toBeCloseTo(-b.px, 6);
        expect(a.prz).toBeCloseTo(-b.prz, 6);
        expect(a.aLx).toBeCloseTo(b.aRx, 6);
      }
    }
  });

  it('vekta er over foten som står i bakken', () => {
    // Midt i venstre fots støttefase er hofta lengst til venstre (+x)
    expect(waddle(WADDLE.stance / 2).px).toBeGreaterThan(0.1);
    expect(waddle(0.5 + WADDLE.stance / 2).px).toBeLessThan(-0.1);
  });

  it('lunter fortere enn den vagger, men er fortsatt treg', () => {
    expect(gaitSpeed(TROT)).toBeGreaterThan(gaitSpeed(WADDLE) * 1.8);
    expect(gaitSpeed(WADDLE)).toBeLessThan(0.7);
    expect(gaitSpeed(TROT)).toBeLessThan(1.6);
  });
});

describe('storeterens positurer', () => {
  const finite = (p: Partial<GluttonPose>) => {
    for (const c of CH) if (p[c] !== undefined) expect(Number.isFinite(p[c])).toBe(true);
  };

  it('alle positurer gir tall', () => {
    for (let t = 0; t < 12; t += 0.37) {
      finite(idle(t));
      finite(waddle(t));
      finite(trot(t));
      finite(chomp(t % CHOMP.time));
      finite(roar(t % ROAR.time));
    }
  });

  it('glefset gaper først og smeller så igjen, og ender der det startet', () => {
    expect(chomp(CHOMP.bite - 0.02).maw).toBeGreaterThan(1);
    expect(chomp(CHOMP.bite + 0.1).maw).toBeLessThan(-0.8);
    for (const v of Object.values(chomp(CHOMP.time))) expect(Math.abs(v)).toBeLessThan(1e-6);
    for (const v of Object.values(chomp(0))) expect(Math.abs(v)).toBeLessThan(1e-6);
  });

  it('brølet ender der det startet', () => {
    expect(roar(1.2).maw).toBeGreaterThan(1);
    for (const v of Object.values(roar(ROAR.time))) expect(Math.abs(v)).toBeLessThan(1e-6);
    for (const v of Object.values(roar(0))) expect(Math.abs(v)).toBeLessThan(1e-6);
  });

  it('kjevene åpner hver sin vei og holder seg innenfor det modellen tåler', () => {
    expect(mawAngles(0)).toEqual({ lower: 0, upper: -0 });
    const open = mawAngles(1);
    expect(open.lower).toBeGreaterThan(0);
    expect(open.upper).toBeLessThan(0);
    const shut = mawAngles(-1);
    expect(shut.lower).toBeCloseTo(-0.2, 6);
    expect(shut.upper).toBeGreaterThan(0);
    expect(mawAngles(9).lower).toBe(mawAngles(1.25).lower);
    expect(mawAngles(-9).lower).toBe(mawAngles(-1).lower);
  });
});

describe('fjærene', () => {
  it('faller til ro på målet', () => {
    let x = 0;
    let v = 0;
    for (let i = 0; i < 600; i++) [x, v] = springStep(x, v, 1, 10, 0.3, 1 / 120);
    expect(x).toBeCloseTo(1, 3);
    expect(v).toBeCloseTo(0, 2);
  });

  it('svinger over når dempingen er lav, og tåler et langt bilde', () => {
    let x = 0;
    let v = 0;
    let top = 0;
    for (let i = 0; i < 240; i++) {
      [x, v] = springStep(x, v, 1, 10, 0.2, 1 / 120);
      top = Math.max(top, x);
    }
    expect(top).toBeGreaterThan(1.2);
    [x, v] = springStep(0, 0, 1, 30, 1, 0.5);
    expect(Number.isFinite(x)).toBe(true);
    expect(Math.abs(x - 1)).toBeLessThan(0.05);
  });
});
