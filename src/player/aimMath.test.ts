import { describe, expect, it } from 'vitest';
import { aimRayOrigin } from './aimMath';

describe('aimRayOrigin', () => {
  it('starter strålen foran spillerens plan i tredjeperson så vegger bak magikeren ignoreres', () => {
    const feet = { x: 0, y: 0, z: 0 };
    const cam = { x: 0.45, y: 1.77, z: 4.2 };
    const dir = { x: 0, y: 0, z: -1 };
    const origin = aimRayOrigin(cam, dir, feet, 1.62, 0.2);
    // Strålen følger fortsatt eksakt samme X/Y som kameraet (siktet midt på skjermen)
    expect(origin.x).toBeCloseTo(0.45, 5);
    expect(origin.y).toBeCloseTo(1.77, 5);
    // Men starter 20 cm foran spilleren (z = -0.2), godt forbi en vegg på z = +0.5 bak spilleren
    expect(origin.z).toBeCloseTo(-0.2, 5);
  });

  it('fungerer likt når man sikter skrått nedover eller oppover', () => {
    const feet = { x: 0, y: 0, z: 0 };
    const pitch = -0.5;
    const dir = { x: 0, y: Math.sin(pitch), z: -Math.cos(pitch) };
    const dist = 4.2;
    const cam = {
      x: 0.45,
      y: 1.62 - dir.y * dist,
      z: -dir.z * dist,
    };
    const origin = aimRayOrigin(cam, dir, feet, 1.62, 0.2);
    const along = (origin.x - cam.x) * dir.x + (origin.y - cam.y) * dir.y + (origin.z - cam.z) * dir.z;
    expect(along).toBeCloseTo(dist + 0.2, 5);
  });

  it('fungerer med off-side kamera (Solar Beam) uten å flytte siktelinjen', () => {
    const feet = { x: 10, y: 2, z: -5 };
    const cam = { x: 11.3, y: 3.65, z: -1.3 };
    const dir = { x: 0, y: 0, z: -1 };
    const origin = aimRayOrigin(cam, dir, feet, 1.62, 0.2);
    expect(origin.x).toBeCloseTo(11.3, 5);
    expect(origin.z).toBeCloseTo(-5.2, 5);
  });

  it('rører ikke startpunktet når kameraet er ved øyet', () => {
    const feet = { x: 0, y: 0, z: 0 };
    const cam = { x: 0, y: 1.62, z: 0 };
    const dir = { x: 0, y: 0, z: -1 };
    const origin = aimRayOrigin(cam, dir, feet, 1.62, 0.2);
    expect(origin).toEqual(cam);
  });
});
