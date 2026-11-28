import RAPIER from '@dimforge/rapier3d-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { WORLD } from './layout';
import { Terrain } from './Terrain';
import { baseHeight } from './terrainHeight';

describe('terreng', () => {
  const terrain = new Terrain();

  it('lysningen er nesten flat', () => {
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r = WORLD.clearing.radius * 0.5;
      expect(Math.abs(baseHeight(Math.cos(a) * r - 4, Math.sin(a) * r + 4))).toBeLessThan(0.5);
    }
  });

  it('dammen er dypere enn vannflaten', () => {
    const { pond } = WORLD;
    expect(baseHeight(pond.x, pond.z)).toBeLessThan(pond.waterLevel - 1);
  });

  it('heightAt treffer høydene i rutenettet', () => {
    const n = WORLD.segments + 1;
    for (const [ix, iz] of [[10, 10], [48, 48], [70, 20]] as const) {
      const { x, z } = terrain.gridToWorld(ix, iz);
      expect(terrain.heightAt(x, z)).toBeCloseTo(terrain.heights[iz * n + ix]!, 5);
    }
  });

  describe('fysikk', () => {
    let world: RAPIER.World;
    beforeAll(async () => {
      await RAPIER.init();
      world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      terrain.createCollider(world, RAPIER);
      world.step();
    });

    it('fysikk-bakken ligger der den synlige bakken er', () => {
      const points = [[0, 0], [9, -7], [25, 12], [-30, -20], [40, 35], [-12.3, 7.7]];
      for (const [x, z] of points) {
        const ray = new RAPIER.Ray({ x: x!, y: 100, z: z! }, { x: 0, y: -1, z: 0 });
        const hit = world.castRay(ray, 200, true);
        expect(hit).not.toBeNull();
        const y = 100 - hit!.timeOfImpact;
        expect(y).toBeCloseTo(terrain.heightAt(x!, z!), 2);
      }
    });
  });
});
