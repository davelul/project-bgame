import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { arcGeometry, bladeGeometry, PUFF, Strokes } from './strokes';

const one = { x: 0, y: 1, z: 0, vx: 2, vy: 0, vz: 0, life: 0.5, size: 1, color: new THREE.Color(1, 1, 1), edge: new THREE.Color(0, 0, 0), shape: PUFF };

describe('Strokes', () => {
  it('moves the strokes, lets them die and reuses them', () => {
    const s = new Strokes(4);
    for (let i = 0; i < 6; i++) s.spawn({ ...one, gravity: 10 });
    // Aldri flere enn det er plass til
    expect(s.count).toBe(4);
    s.update(0.1);
    const g = s.mesh.geometry as THREE.InstancedBufferGeometry;
    expect(g.instanceCount).toBe(4);
    const pos = g.getAttribute('aPos').array as Float32Array;
    expect(pos[0]).toBeCloseTo(0.2, 5);
    expect(pos[1]).toBeLessThan(1);
    for (let i = 0; i < 5; i++) s.update(0.1);
    expect(s.count).toBe(0);
    expect(g.instanceCount).toBe(0);
    s.spawn(one);
    expect(s.count).toBe(1);
    s.dispose();
  });

  it('clouds wear away from the edge instead of shrinking', () => {
    const s = new Strokes(2);
    s.spawn({ ...one, erode: true, life: 1 });
    s.update(0.2);
    const col = s.mesh.geometry.getAttribute('aCol').array as Float32Array;
    const early = col[3]!;
    s.update(0.7);
    expect(col[3]!).toBeGreaterThan(early + 0.3);
    s.dispose();
  });
});

describe('brush shapes', () => {
  it('the arc is a crescent with pointed ends around radius one', () => {
    const g = arcGeometry(2.5, 0.3, 10);
    const p = g.getAttribute('position');
    // Endene: inner- og ytterkant møtes
    expect(Math.hypot(p.getX(0) - p.getX(1), p.getZ(0) - p.getZ(1))).toBeLessThan(1e-6);
    // Midten: tykk, og buer mot +z
    const mid = 10;
    expect(p.getZ(mid + 1) - p.getZ(mid)).toBeGreaterThan(0.25);
    expect(bladeGeometry(4).getAttribute('position').count).toBe(10);
  });
});
