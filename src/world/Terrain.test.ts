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
      // (Ikke akkurat på et hjørne i den flate dammen: der kan en loddrett stråle gli mellom trekantene)
      const points = [[0, 0], [9.2, -6.9], [25, 12], [-30, -20], [40, 35], [-12.3, 7.7]];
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

describe('krater i bakken', () => {
  it('senker bakken i midten og hever volden, og trekantene følger med', () => {
    const t = new Terrain();
    const x = 20.3;
    const z = -14.6;
    const before = t.heightAt(x, z);
    const rimBefore = t.heightAt(x + 4.4, z);
    const far = t.heightAt(x + 20, z);
    const faces = t.dig(x, z, 4.2, 1.7, 0);
    expect(faces.length).toBeGreaterThan(0);
    expect(t.heightAt(x, z)).toBeLessThan(before - 1.2);
    expect(t.heightAt(x + 4.4, z)).toBeGreaterThan(rimBefore);
    expect(t.heightAt(x + 20, z)).toBe(far);
    // Den synlige bakken er der høydene sier
    const pos = t.mesh.geometry.getAttribute('position');
    for (const f of faces.slice(0, 200)) {
      for (let k = 0; k < 3; k++) {
        const i = f * 3 + k;
        expect(pos.getY(i)).toBeCloseTo(t.heightAt(pos.getX(i), pos.getZ(i)), 4);
      }
    }
  });
});
