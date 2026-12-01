import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { MOUNTAIN_PACE, MountainTroll, type BossAct } from './MountainTroll';

describe('fjelltrollet', { timeout: 30000 }, () => {
  const troll = new MountainTroll();
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      troll.actT += 1 / 60;
      troll.update(1 / 60);
    }
  };
  const bad = () => {
    let n = 0;
    for (const v of Object.values(troll.pose)) if (!Number.isFinite(v)) n++;
    troll.model.root.traverse((o) => {
      if (!Number.isFinite(o.quaternion.x + o.quaternion.w + o.position.y)) n++;
    });
    return n;
  };

  it('er på størrelse med et hus og står på bakken', () => {
    run(0.5);
    troll.group.updateMatrixWorld(true);
    const head = troll.model.joints.head.getWorldPosition(new THREE.Vector3());
    expect(head.y).toBeGreaterThan(4);
    expect(head.y).toBeLessThan(8);
    const foot = troll.model.joints.footL.getWorldPosition(new THREE.Vector3());
    expect(foot.y).toBeGreaterThan(0.05);
    expect(foot.y).toBeLessThan(0.6);
    expect(MOUNTAIN_PACE).toBeGreaterThan(1.5);
  });

  it('setter ned annenhver fot når han går', () => {
    troll.walkK = 1;
    const steps: number[] = [];
    for (let i = 0; i < 240; i++) {
      const before = troll.walkT;
      troll.walkT += 1 / 60;
      const s = troll.stepped(before);
      if (s !== 0) steps.push(s);
      troll.update(1 / 60);
    }
    expect(steps.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBe(-steps[i - 1]!);
    expect(bad()).toBe(0);
    troll.walkK = 0;
  });

  it('spiller alle angrepene uten ugyldige positurer, og klubba går aldri gjennom bakken', () => {
    const acts: BossAct[] = ['slam', 'swipe', 'grab', 'hold', 'throw', 'boulder', 'tree', 'stomp', 'roar', 'transform'];
    const tip = new THREE.Vector3();
    let low = Infinity;
    for (const a of acts) {
      troll.setAct(a, 1, 2.4);
      for (let i = 0; i < 130; i++) {
        run(1 / 60);
        troll.model.clubHead.getWorldPosition(tip);
        low = Math.min(low, tip.y);
      }
      expect(bad()).toBe(0);
    }
    expect(low).toBeGreaterThan(0.3);
  });

  it('blir steinkjempe i fase to, og knuses når han dør', () => {
    troll.setAct('walk');
    troll.rage = 1;
    run(0.2);
    expect(troll.model.uniforms.glow.value).toBeGreaterThan(0.5);
    expect(troll.model.uniforms.crack.value).toBeGreaterThan(0.5);
    troll.die();
    run(1.2);
    expect(troll.model.uniforms.glow.value).toBeLessThan(0.05);
    expect(troll.broken).toBe(false);
    run(1.5);
    expect(troll.broken).toBe(true);
    expect(troll.model.root.visible).toBe(false);
  });
});
