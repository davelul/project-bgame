import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bellRadius, BODY_H, deformPoint, jellyGeometry, jellyUniforms } from './jelly';

describe('Geléen til Slimkongen', () => {
  it('er en klokke: bredest nede, spiss på toppen', () => {
    expect(bellRadius(0.5)).toBeCloseTo(1, 5);
    expect(bellRadius(BODY_H)).toBeCloseTo(0, 5);
    expect(bellRadius(1.2)).toBeLessThan(bellRadius(0.8));
    expect(bellRadius(0)).toBeGreaterThan(0.9);
  });

  it('står stille i hvile', () => {
    const p = deformPoint(jellyUniforms(), new THREE.Vector3(0.3, 1.1, 0.5));
    expect(p.x).toBeCloseTo(0.3, 5);
    expect(p.y).toBeCloseTo(1.1, 5);
    expect(p.z).toBeCloseTo(0.5, 5);
  });

  it('klemmes flat og bred, og toppen følger med når han lener seg', () => {
    const u = jellyUniforms();
    u.uKA.value.set(1.4, 0.5, 0, 0);
    u.uKB.value.set(0, 0.2, 0, 0);
    const p = deformPoint(u, new THREE.Vector3(0.5, 1, 0));
    expect(p.x).toBeCloseTo(0.7, 5);
    expect(p.y).toBeCloseTo(0.5, 5);
    expect(p.z).toBeCloseTo(0.1, 5);
  });

  it('revner: dras ut til sidene og snøres inn på midten', () => {
    const u = jellyUniforms();
    u.uKC.value.w = 1;
    const mid = deformPoint(u, new THREE.Vector3(0, 1, 0.5));
    const side = deformPoint(u, new THREE.Vector3(0.8, 1, 0.5));
    expect(mid.y).toBeLessThan(side.y);
    expect(side.x).toBeGreaterThan(0.8 * 1.7);
  });

  it('kroppen har skjørt og underside, uten hull', () => {
    const g = jellyGeometry();
    const k = g.getAttribute('aK');
    let skirt = 0;
    let bottom = 0;
    for (let i = 0; i < k.count; i++) {
      if (k.getX(i) > 0.5) skirt++;
      if (k.getZ(i) > 0.5) bottom++;
    }
    expect(skirt).toBeGreaterThan(500);
    expect(bottom).toBeGreaterThan(100);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
  });
});
