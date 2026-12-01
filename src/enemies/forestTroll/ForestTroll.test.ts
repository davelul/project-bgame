import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { ForestTroll } from './ForestTroll';

describe('skogstrollet', () => {
  const troll = new ForestTroll();
  const finite = () => {
    for (const v of Object.values(troll.pose)) expect(Number.isFinite(v)).toBe(true);
    troll.model.root.traverse((o) => expect(Number.isFinite(o.quaternion.x + o.quaternion.w + o.position.y)).toBe(true));
  };

  it('er godt over dobbelt så høyt som spilleren og står på bakken', () => {
    for (let i = 0; i < 30; i++) troll.update(1 / 60);
    troll.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(troll.model.joints.pelvis);
    expect(box.max.y).toBeGreaterThan(1.75 * 2);
    expect(box.max.y).toBeLessThan(1.75 * 2.9);
    const foot = troll.model.joints.footL.getWorldPosition(new THREE.Vector3());
    expect(foot.y).toBeGreaterThan(0.05);
    expect(foot.y).toBeLessThan(0.3);
  });

  it('går og slår uten ugyldige positurer, og sier fra når nevene treffer bakken', () => {
    const events: string[] = [];
    troll.onEvent = (e) => events.push(e);
    troll.play('walk');
    for (let i = 0; i < 150; i++) troll.update(1 / 60);
    finite();
    expect(events).toContain('step');
    troll.play('slam');
    for (let i = 0; i < 240; i++) troll.update(1 / 60);
    finite();
    expect(events).toContain('slam');
    expect(troll.clip).toBe('walk');
  });

  it('blir til stein, sprekker og knuses når det dør', () => {
    const events: string[] = [];
    troll.onEvent = (e) => events.push(e);
    troll.die();
    for (let i = 0; i < 60; i++) troll.update(1 / 60);
    expect(troll.model.uniforms.petrify.value).toBeCloseTo(1, 5);
    expect(troll.model.root.visible).toBe(true);
    for (let i = 0; i < 60; i++) troll.update(1 / 60);
    expect(troll.model.uniforms.crack.value).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) troll.update(1 / 60);
    expect(events).toContain('shatter');
    expect(troll.model.root.visible).toBe(false);
    troll.play('idle');
    expect(troll.alive).toBe(true);
    expect(troll.model.root.visible).toBe(true);
    expect(troll.model.uniforms.petrify.value).toBe(0);
  });
});
