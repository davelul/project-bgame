import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { LightPool } from './LightPool';

describe('LightPool', () => {
  it('samler inn punktlys fra scenen og erstatter dem med fast antall plasser', () => {
    const scene = new THREE.Scene();
    const grp = new THREE.Group();
    const lights: THREE.PointLight[] = [];
    for (let i = 0; i < 10; i++) {
      const l = new THREE.PointLight('#ffaa00', 0, 12, 1.6);
      l.position.set(i * 3, 1, 0);
      grp.add(l);
      lights.push(l);
    }
    scene.add(grp);

    const pool = new LightPool(4);
    expect(pool.harvest(scene)).toBe(10);
    expect(pool.sourceCount).toBe(10);

    let realLights = 0;
    scene.traverse((o) => {
      if ((o as THREE.PointLight).isPointLight) realLights++;
    });
    expect(realLights).toBe(4);
  });

  it('velger de nærmeste og sterkeste aktive lysene', () => {
    const scene = new THREE.Scene();
    const nearDim = new THREE.PointLight('#ff0000', 5, 10, 1.6);
    nearDim.position.set(2, 0, 0);
    const farDim = new THREE.PointLight('#00ff00', 5, 10, 1.6);
    farDim.position.set(60, 0, 0);
    const midBright = new THREE.PointLight('#0000ff', 200, 40, 1.4);
    midBright.position.set(15, 0, 0);
    const off = new THREE.PointLight('#ffffff', 0, 20, 1.6);
    scene.add(nearDim, farDim, midBright, off);

    const pool = new LightPool(2);
    pool.harvest(scene);
    pool.update(new THREE.Vector3(0, 0, 0));

    expect(pool.activeCount).toBe(2);
    const slots = pool.group.children as THREE.PointLight[];
    const intensities = slots.map((s) => s.intensity);
    expect(intensities).toEqual([200, 5]);
    expect(slots[0]!.position.x).toBe(15);
    expect(slots[1]!.position.x).toBe(2);
  });

  it('slår av ubrukte plasser når færre lys er aktive', () => {
    const scene = new THREE.Scene();
    const l = new THREE.PointLight('#abcdef', 12, 15, 1.6);
    scene.add(l);

    const pool = new LightPool(3);
    pool.harvest(scene);
    pool.update(new THREE.Vector3());
    expect(pool.activeCount).toBe(1);

    l.intensity = 0;
    pool.update(new THREE.Vector3());
    expect(pool.activeCount).toBe(0);
    for (const s of pool.group.children as THREE.PointLight[]) expect(s.intensity).toBe(0);
  });
});
