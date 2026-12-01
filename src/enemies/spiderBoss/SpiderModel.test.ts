import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SpiderModel, type SpiderLook } from './SpiderModel';
import { surface, surfaceGeometry, tufts } from './shapes';

const look = (over: Partial<SpiderLook> = {}): SpiderLook => ({ rear: 0, dip: 0, abdTilt: 0, fangOpen: 0, rage: 0, dead: -1, eyeGlow: 1.2, spinGlow: 0.1, sweep: 0, kick: 0, flare: 0, speed: 0, ...over });

const finite = (g: THREE.BufferGeometry): boolean => (g.getAttribute('position').array as Float32Array).every((v) => Number.isFinite(v));

describe('spider shapes', () => {
  it('builds a closed lump without holes in the numbers', () => {
    const g = surfaceGeometry(surface(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 2, 3), () => 1, 0.05, 4), 2);
    expect(finite(g)).toBe(true);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.z).toBeGreaterThan(2.5);
    expect(g.boundingBox!.max.z).toBeLessThan(3.5);
  });

  it('makes three triangles per strand of fur', () => {
    const spec = { p: new THREE.Vector3(), n: new THREE.Vector3(0, 1, 0), flow: new THREE.Vector3(0, 1, 0), len: 0.3, width: 0.03, lift: 0.5, base: new THREE.Color(1, 0, 0), tip: new THREE.Color(0, 0, 1) };
    const g = tufts([spec, spec], 3);
    expect(g.getAttribute('position').count).toBe(2 * 3 * 9);
    // Pelsen ligger langs flaten selv når `flow` peker rett ut
    expect(finite(g)).toBe(true);
  });
});

describe('SpiderModel', () => {
  it('survives every state without NaN, and the mushrooms go out when she dies', () => {
    const m = new SpiderModel();
    for (let i = 0; i < 8; i++) m.setLeg(i, 1, 2, 0, 2.5, 3.5, 0, 4.5, 0, 0);
    m.update(0.016, look({ rear: 1, rage: 1, fangOpen: 1, flare: 1, kick: 1, speed: 3 }));
    const alive = new THREE.Color();
    m.capWorld(0, new THREE.Vector3());
    alive.copy(m.capWorld(0, new THREE.Vector3()));
    m.update(0.016, look({ dead: 5 }));
    const dead = m.capWorld(0, new THREE.Vector3());
    expect(alive.r + alive.g + alive.b).toBeGreaterThan(0.5);
    expect(dead.r + dead.g + dead.b).toBeLessThan(0.05);
    m.body.updateMatrixWorld(true);
    m.body.traverse((o) => expect(o.matrixWorld.elements.every((v) => Number.isFinite(v))).toBe(true));
    expect(m.capCount).toBeGreaterThan(8);
    m.dispose();
  });
});
