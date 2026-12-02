import { describe, expect, it } from 'vitest';

import { LESHY_RUN_SPEED, LESHY_WALK_SPEED, LeshyFigure } from './LeshyFigure';
import { leshyTestAsset } from './leshySkeleton';

describe('Leshy i bevegelse', () => {
  const asset = leshyTestAsset();

  it('hver Leshy har sitt eget skjelett', () => {
    const a = new LeshyFigure(asset);
    const b = new LeshyFigure(asset);
    expect(a.body.bones.Hips).not.toBe(b.body.bones.Hips);
    expect(a.body.mesh.geometry).toBe(b.body.mesh.geometry);
    expect(a.body.uniforms.glow).not.toBe(b.body.uniforms.glow);
  });

  it('skrittene følger farten, og hvert steg sier fra', () => {
    const fig = new LeshyFigure(asset);
    const steps: number[] = [];
    fig.onStep = (side) => steps.push(side);
    fig.move(LESHY_WALK_SPEED);
    for (let i = 0; i < 600; i++) fig.update(1 / 60);
    // Ti sekunder i gangfart: ett steg i sekundet, annenhver fot
    expect(steps.length).toBeGreaterThanOrEqual(9);
    expect(steps.length).toBeLessThanOrEqual(11);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBe(-steps[i - 1]!);
    expect(fig.walkK).toBeGreaterThan(0.95);
    expect(fig.hurry).toBeLessThan(0.05);
  });

  it('glir over i stormløpet når han får fart, og faller til ro når han stanser', () => {
    const fig = new LeshyFigure(asset);
    fig.move(LESHY_RUN_SPEED);
    for (let i = 0; i < 300; i++) fig.update(1 / 60);
    expect(fig.hurry).toBeGreaterThan(0.95);
    // Han lener seg dypt fram i løpet
    const lean = fig.body.bones.Spine2.getWorldQuaternion(fig.body.bones.Spine2.quaternion.clone());
    expect(Math.abs(lean.x) + Math.abs(lean.z)).toBeGreaterThan(0.15);
    const before = fig.stride;
    fig.move(0);
    for (let i = 0; i < 300; i++) fig.update(1 / 60);
    expect(fig.walkK).toBeLessThan(0.01);
    expect(fig.stride).toBe(before);
    for (const b of Object.values(fig.body.bones)) for (const v of b.quaternion.toArray()) expect(Number.isFinite(v)).toBe(true);
  });

  it('tåler lange og ujevne bilder uten å løpe løpsk', () => {
    const fig = new LeshyFigure(asset);
    fig.move(LESHY_RUN_SPEED);
    for (const dt of [0.2, 0.001, 0.1, 0.5, 0.016]) fig.update(dt);
    for (const b of Object.values(fig.body.bones)) for (const v of b.quaternion.toArray()) expect(Number.isFinite(v)).toBe(true);
    expect(Number.isFinite(fig.body.bones.Hips.position.y)).toBe(true);
  });
});
