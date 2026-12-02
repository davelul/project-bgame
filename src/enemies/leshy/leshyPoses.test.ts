import { describe, expect, it } from 'vitest';

import { LeshyRig } from './LeshyRig';
import { bounce, footPath, idle, LESHY_CHANNELS, mix, run, RUN, speedOf, strideOf, thud, walk, WALK, type LeshyPose } from './leshyPoses';
import { leshySkeleton } from './leshySkeleton';

const GAITS = [
  ['gangen', walk, WALK],
  ['stormløpet', run, RUN],
] as const;

describe('Leshys gange og løp', () => {
  it('går sakte og tungt, og stormer mye fortere', () => {
    expect(speedOf(WALK)).toBeGreaterThan(0.6);
    expect(speedOf(WALK)).toBeLessThan(1);
    expect(speedOf(RUN)).toBeGreaterThan(speedOf(WALK) * 2.5);
    // Ett steg i sekundet når han går
    expect(WALK.freq * 2).toBeCloseTo(1, 5);
    // Løpet har et lite svev mellom stegene, gangen har alltid en fot i bakken
    expect(RUN.stance).toBeLessThan(0.5);
    expect(WALK.stance).toBeGreaterThan(0.6);
  });

  for (const [name, pose, gait] of GAITS) {
    it(`${name}: foten i bakken står i ro mot bakken`, () => {
      // Mens foten står i bakken, glir den bakover akkurat så fort som han går fram
      for (let i = 0; i < 40; i++) {
        const u = (i / 40) * gait.stance * 0.999;
        const a = footPath(u, gait);
        const b = footPath(u + 0.001, gait);
        expect(a.y).toBe(0);
        expect((a.z - b.z) / 0.001).toBeCloseTo(strideOf(gait), 6);
      }
    });

    it(`${name}: går i ring uten hopp`, () => {
      const first = pose(0);
      const again = pose(1);
      for (const k of LESHY_CHANNELS) expect(again[k]).toBeCloseTo(first[k], 6);
      let prev = pose(0);
      for (let i = 1; i <= 500; i++) {
        const now = pose(i / 500);
        for (const k of LESHY_CHANNELS) {
          expect(Number.isFinite(now[k])).toBe(true);
          expect(Math.abs(now[k] - prev[k])).toBeLessThan(0.05);
        }
        prev = now;
      }
    });

    it(`${name}: venstre og høyre fot gjør det samme, et halvt skritt etter hverandre`, () => {
      for (let i = 0; i < 20; i++) {
        const a = pose(i / 20);
        const b = pose(i / 20 + 0.5);
        expect(a.lz).toBeCloseTo(b.rz, 6);
        expect(a.ly).toBeCloseTo(b.ry, 6);
        expect(a.lp).toBeCloseTo(b.rp, 6);
        expect(a.aLx).toBeCloseTo(b.aRx, 6);
        expect(a.px).toBeCloseTo(-b.px, 6);
      }
    });
  }

  it('nedslaget faller fort og reiser seg sakte', () => {
    expect(thud(0)).toBe(0);
    expect(thud(0.2)).toBeCloseTo(1, 6);
    expect(thud(0.1)).toBeGreaterThan(0.8);
    expect(thud(0.6)).toBeGreaterThan(0.4);
    expect(thud(0.999)).toBeLessThan(0.01);
    // Bykset er på topp midt i svevet og dypest litt etter nedslaget
    expect(bounce(-0.07)).toBeCloseTo(0, 6);
    let low = 0;
    for (let i = 0; i < 100; i++) if (bounce(i / 100) > bounce(low)) low = i / 100;
    expect(low).toBeGreaterThan(0.2);
    expect(low).toBeLessThan(0.45);
  });
});

describe('Leshys skjelett', () => {
  const skeleton = leshySkeleton();
  const rig = new LeshyRig(skeleton);
  const world = (name: keyof typeof skeleton.bones) => {
    skeleton.root.updateMatrixWorld(true);
    return skeleton.bones[name].getWorldPosition(skeleton.bones[name].position.clone());
  };

  it('beina når ned til føttene i hele gangen, løpet og overgangene mellom dem', () => {
    const check = (p: LeshyPose) => {
      expect(rig.stretch(p, 'L')).toBeLessThan(0.995);
      expect(rig.stretch(p, 'R')).toBeLessThan(0.995);
    };
    for (let i = 0; i < 200; i++) {
      const u = i / 200;
      check(walk(u));
      check(run(u));
      for (const k of [0.25, 0.5, 0.75]) {
        check(mix(walk(u), run(u), k));
        check(mix(idle(u * 30), walk(u), k));
      }
    }
    for (let t = 0; t < 60; t += 0.7) check(idle(t));
  });

  it('setter føttene der posituren sier, og aldri gjennom bakken', () => {
    for (const pose of [walk, run]) {
      for (let i = 0; i < 100; i++) {
        const p = pose(i / 100);
        rig.apply(p);
        for (const [foot, toe, x, y, z, pitch] of [
          ['LeftFoot', 'LeftToeBase', p.lx, p.ly, p.lz, p.lp],
          ['RightFoot', 'RightToeBase', p.rx, p.ry, p.rz, p.rp],
        ] as const) {
          const ankle = world(foot);
          // Ankelen sitter 24 cm over sålen
          expect(ankle.y).toBeGreaterThan(0.2);
          expect(world(toe).y).toBeGreaterThan(0);
          if (pitch === 0 && y === 0) {
            expect(ankle.x).toBeCloseTo(x, 3);
            expect(ankle.z).toBeCloseTo(z, 3);
            expect(ankle.y).toBeCloseTo(0.241, 2);
          }
        }
      }
    }
  });

  it('hvilestillingen i tallene gir hvilestillingen i fila', () => {
    // Ingen dreining noe sted: hofte, rygg og hode står som i fila
    const zero = {} as LeshyPose;
    for (const k of LESHY_CHANNELS) zero[k] = 0;
    rig.apply({ ...zero, lx: 0.298, lz: -0.077, rx: -0.285, rz: -0.071 });
    expect(world('Hips').y).toBeCloseTo(1.517, 3);
    expect(world('Head').y).toBeCloseTo(2.164, 3);
    expect(world('LeftFoot').x).toBeCloseTo(0.298, 2);
    // Armene henger rett ned fra skuldrene
    const shoulder = world('LeftArm');
    const hand = world('LeftHand');
    expect(hand.x).toBeCloseTo(shoulder.x, 2);
    expect(shoulder.y - hand.y).toBeCloseTo(0.854, 2);
  });
});
