import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Particles } from './Particles';

const WHITE = new THREE.Color('#ffffff');

describe('Particles', () => {
  it('kompakterer levende partikler og setter drawRange til bare de som lever', () => {
    const p = new Particles(100, true);
    expect(p.points.geometry.drawRange.count).toBe(0);

    p.spawn({ x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 0, color: WHITE, life: 0.5, size: 1 });
    p.spawn({ x: 4, y: 5, z: 6, vx: 0, vy: 0, vz: 0, color: WHITE, life: 1.5, size: 1 });
    p.update(0.6);

    // Den første er død, den andre flyttet inn på plass 0
    expect(p.count).toBe(1);
    expect(p.points.geometry.drawRange.count).toBe(1);
    const pos = p.points.geometry.attributes.position as THREE.BufferAttribute;
    expect(pos.getX(0)).toBeCloseTo(4);
    expect(pos.getY(0)).toBeCloseTo(5);
    expect(pos.getZ(0)).toBeCloseTo(6);

    p.update(1.0);
    expect(p.count).toBe(0);
    expect(p.points.geometry.drawRange.count).toBe(0);
  });

  it('gjenbruker plasser uten å overstige maks-antallet', () => {
    const p = new Particles(3, false);
    for (let i = 0; i < 5; i++) {
      p.spawn({ x: i, y: 0, z: 0, vx: 0, vy: 0, vz: 0, color: WHITE, life: 2, size: 1 });
    }
    p.update(0.1);
    expect(p.count).toBe(3);
    expect(p.points.geometry.drawRange.count).toBe(3);
  });
});
