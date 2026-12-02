import { describe, expect, it } from 'vitest';
import {
  CH, cycleLength, gaitSpeed, LEGS, legPhase, load, pawPath, planted, snarl, SNARL, springStep, stalk, STALK, stand, trot, TROT, twoBone, walk, WALK, watch, WOLF_BODY,
  type Gait, type WolfPose,
} from './wolfMath';

const GAITS: [string, Gait, (phase: number) => WolfPose][] = [
  ['stalk', STALK, stalk],
  ['walk', WALK, walk],
  ['trot', TROT, trot],
];

/** Avstanden fra skulderen (eller hofta) til håndleddet (eller hasen) i en positur: beinet må rekke. */
function stretch(p: WolfPose, leg: (typeof LEGS)[number]): number {
  const B = WOLF_BODY;
  const hind = leg[0] === 'h';
  const top = hind ? B.hip : B.shoulder;
  const paw = hind ? B.hindPaw : B.frontPaw;
  const mid = hind ? B.hock : B.wrist;
  // Kroppen: hofta flyttes, og framparten senkes med vinkelen i hofta (små vinkler)
  const y = top.y + p.py - (top.z - B.pelvis.z) * Math.sin(p.prx + (hind ? 0 : p.sx)) + (hind ? 0 : leg === 'fl' ? p.scL : p.scR);
  const z = top.z + p.pz;
  // Mellomfoten står omtrent som i hvilestillingen, vippet med bøyen i leddet
  const l3 = Math.hypot(paw.y - mid.y, paw.z - mid.z);
  const rest = Math.atan2(paw.z - mid.z, -(paw.y - mid.y));
  const a = rest - p[`${leg}w`];
  const jy = paw.y + p[`${leg}y`] + Math.cos(a) * l3;
  const jz = paw.z + p[`${leg}z`] - Math.sin(a) * l3;
  return Math.hypot(jy - y, jz - z);
}

describe('ulvens gangarter', () => {
  it('lister seg sakte, går fortere og traver fortest', () => {
    expect(gaitSpeed(STALK)).toBeGreaterThan(0.25);
    expect(gaitSpeed(STALK)).toBeLessThan(0.5);
    expect(gaitSpeed(WALK)).toBeGreaterThan(gaitSpeed(STALK) * 2);
    expect(gaitSpeed(TROT)).toBeGreaterThan(gaitSpeed(WALK) * 2);
  });

  it('i listegangen står minst tre poter i bakken hele tiden', () => {
    for (let i = 0; i < 200; i++) {
      const down = LEGS.filter((_, k) => planted(i / 200, STALK, k)).length;
      expect(down).toBeGreaterThanOrEqual(3);
    }
  });

  it('i skrittgang settes potene ned i rekkefølgen venstre bak, venstre fram, høyre bak, høyre fram', () => {
    const order = LEGS.map((leg, k) => ({ leg, at: (1 - legPhase(0, WALK, k)) % 1 })).sort((a, b) => a.at - b.at);
    expect(order.map((o) => o.leg)).toEqual(['hl', 'fl', 'hr', 'fr']);
  });

  it('i trav går beina i kryss: venstre bak sammen med høyre fram', () => {
    for (let i = 0; i < 50; i++) {
      const phase = i / 50;
      expect(planted(phase, TROT, 0)).toBe(planted(phase, TROT, 3));
      expect(planted(phase, TROT, 1)).toBe(planted(phase, TROT, 2));
    }
  });

  it.each(GAITS)('%s: poten står i ro mot bakken mens den bærer', (_name, g) => {
    for (const hind of [false, true]) {
      const steps = 40;
      for (let i = 1; i < steps; i++) {
        const a = pawPath((g.stance * (i - 1)) / steps, g, hind);
        const b = pawPath((g.stance * i) / steps, g, hind);
        // Kroppen flytter seg `cycleLength` per syklus: poten glir like fort bakover
        expect(a.z - b.z).toBeCloseTo((cycleLength(g) * g.stance) / steps, 6);
        expect(a.x).toBe(0);
      }
      // Hælen løftes først helt på slutten
      expect(pawPath(g.stance * 0.5, g, hind).y).toBe(0);
    }
  });

  it.each(GAITS)('%s: potens bane henger sammen hele veien rundt', (_name, g) => {
    for (const hind of [false, true]) {
      let was = pawPath(0, g, hind);
      for (let i = 1; i <= 400; i++) {
        const now = pawPath(i / 400, g, hind);
        expect(Math.hypot(now.y - was.y, now.z - was.z)).toBeLessThan(0.03);
        expect(Math.abs(now.pitch - was.pitch)).toBeLessThan(0.12);
        expect(Math.abs(now.wrist - was.wrist)).toBeLessThan(0.12);
        expect(now.y).toBeGreaterThanOrEqual(-1e-9);
        was = now;
      }
    }
  });

  it('i listegangen løftes poten høyt og holdes framme før den settes ned', () => {
    const mid = pawPath(STALK.stance + (1 - STALK.stance) * 0.5, STALK, false);
    const end = pawPath(1 - 1e-6, STALK, false);
    expect(mid.y).toBeGreaterThan(STALK.lift * 0.9);
    // Halvveis i løftet er poten alt nesten framme
    expect(mid.z).toBeGreaterThan(end.z - STALK.reach * 0.25);
    expect(mid.wrist).toBeGreaterThan(0.5);
  });

  it.each(GAITS)('%s: alle fire bein rekker ned hele syklusen', (_name, _g, pose) => {
    const B = WOLF_BODY;
    const front = Math.hypot(B.elbow.y - B.shoulder.y, B.elbow.z - B.shoulder.z) + Math.hypot(B.wrist.y - B.elbow.y, B.wrist.z - B.elbow.z);
    const hind = Math.hypot(B.knee.y - B.hip.y, B.knee.z - B.hip.z) + Math.hypot(B.hock.y - B.knee.y, B.hock.z - B.knee.z);
    for (let i = 0; i < 100; i++) {
      const p = pose(i / 100);
      for (const leg of LEGS) expect(stretch(p, leg)).toBeLessThan((leg[0] === 'h' ? hind : front) * 1.01);
    }
  });

  it('skulderbladet skyves opp bare mens forbeinet bærer vekt', () => {
    expect(load(STALK.stance * 0.5, STALK)).toBeCloseTo(1, 6);
    expect(load(STALK.stance + 0.05, STALK)).toBe(0);
    const p = stalk(STALK.stance * 0.5 - STALK.offsets[1]);
    expect(p.scL).toBeGreaterThan(0.05);
  });
});

describe('ulvens positurer', () => {
  it('i jaktstilling er kroppen lavere og nakken senket, men blikket løftet', () => {
    const up = stand(1);
    const low = watch(1);
    expect(low.py).toBeLessThan(up.py - 0.1);
    expect(low.nx).toBeGreaterThan(up.nx + 0.7);
    // Hodet vippes mye mindre ned enn nakken: snuten peker fram, ikke i bakken
    expect(low.hx).toBeLessThan(low.nx * 0.3);
  });

  it('hodet står stille mens den lister seg', () => {
    for (let i = 0; i < 50; i++) {
      const p = stalk(i / 50);
      expect(p.hy).toBe(0);
      expect(p.hz).toBe(0);
      expect(p.hx).toBeCloseTo(stalk(0).hx, 6);
    }
  });

  it('alle positurer har tall i alle kanaler', () => {
    const poses = [stand(0.3), watch(2.1), stalk(0.37), walk(0.81), trot(0.12)];
    for (const p of poses) for (const c of CH) expect(Number.isFinite(p[c])).toBe(true);
    for (const v of Object.values(snarl(0.6))) expect(Number.isFinite(v)).toBe(true);
  });

  it('knurringen går tilbake til ingenting', () => {
    for (const v of Object.values(snarl(SNARL.time))) expect(Math.abs(v)).toBeLessThan(1e-6);
    expect(snarl(0.7).earL!).toBeGreaterThan(0.5);
  });
});

describe('fjærer og bein', () => {
  it('fjæra havner på målet', () => {
    let x = 0;
    let v = 0;
    for (let i = 0; i < 300; i++) [x, v] = springStep(x, v, 1, 10, 0.8, 1 / 60);
    expect(x).toBeCloseTo(1, 3);
    expect(v).toBeCloseTo(0, 2);
  });

  it('et bein med to ledd når akkurat fram', () => {
    const { along, out, reach } = twoBone(0.3, 0.36, 0.5);
    expect(reach).toBe(0.5);
    expect(Math.hypot(along, out)).toBeCloseTo(0.3, 6);
    expect(Math.hypot(reach - along, out)).toBeCloseTo(0.36, 6);
  });

  it('et bein som ikke rekker, strekkes helt ut', () => {
    const { out, reach } = twoBone(0.3, 0.36, 0.9);
    expect(reach).toBeLessThan(0.66);
    expect(out).toBeLessThan(0.02);
  });
});
