import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { ForestSpider, SPIDER_STANCE, SPIDER_VARIANTS } from './ForestSpider';
import { spiderShapes } from './SpiderLook';

describe('skogsedderkoppen', () => {
  const foot = new THREE.Vector3();
  const run = (s: ForestSpider, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) s.update(1 / 60);
  };

  it('deler formene mellom alle edderkopper, men har egne materialer', () => {
    const a = new ForestSpider(SPIDER_VARIANTS[0]!, 1);
    const b = new ForestSpider(SPIDER_VARIANTS[3]!, 1.2);
    expect(spiderShapes()).toBe(spiderShapes());
    expect(a.materials[0]).not.toBe(b.materials[0]);
    expect(a.materials[0]!.color.getHexString()).not.toBe(b.materials[0]!.color.getHexString());
  });

  it('står med alle åtte føttene på bakken, uansett størrelse', () => {
    for (const size of [0.82, 1, 1.32]) {
      const s = new ForestSpider(SPIDER_VARIANTS[1]!, size);
      run(s, 1);
      for (let k = 0; k < 8; k++) {
        // Føttene i verden: edderkoppens eget rom, skalert og løftet som gruppa
        const y = s.foot(k, foot).y * size + s.group.position.y + SPIDER_STANCE;
        expect(y).toBeGreaterThan(-0.06);
        expect(y).toBeLessThan(0.12);
        expect(Math.abs(foot.x)).toBeGreaterThan(0.4);
      }
    }
  });

  it('løfter beina annenhver gang når den løper', () => {
    const s = new ForestSpider(SPIDER_VARIANTS[2]!, 1);
    s.speed = 6;
    let high = 0;
    for (let i = 0; i < 90; i++) {
      s.update(1 / 60);
      const a = s.foot(0, foot).y;
      const b = s.foot(1, foot).y;
      high = Math.max(high, Math.abs(a - b));
      expect(Number.isFinite(a + b)).toBe(true);
    }
    expect(high).toBeGreaterThan(0.1);
  });

  it('strekker frambeina fram i hoppet og krøller alle beina inn når den dør', () => {
    const s = new ForestSpider(SPIDER_VARIANTS[0]!, 1);
    run(s, 0.5);
    const reach = -s.foot(0, foot).z;
    s.state = 'air';
    run(s, 0.4);
    expect(-s.foot(0, foot).z).toBeGreaterThan(reach + 0.15);
    s.dead = true;
    run(s, 1.2);
    expect(s.curl).toBeGreaterThan(0.85);
    for (let k = 0; k < 8; k++) {
      // På magesiden, tett inntil kroppen
      expect(s.foot(k, foot).y).toBeLessThan(0);
      expect(Math.hypot(foot.x, foot.z)).toBeLessThan(0.75);
    }
  });
});
