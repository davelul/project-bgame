import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BROOK, isOpenGround, nearestOnLine, PATH, WORLD } from './layout';
import { Terrain } from './Terrain';
import { baseHeight, brookBed, brookLength, fallPool, isInGorge } from './terrainHeight';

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
      const points = [[0, 0], [9.2, -6.9], [25.3, 12.4], [-30, -20], [40, 35], [-12.3, 7.7]];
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
    const verts = t.dig(x, z, 4.2, 1.7, 0);
    expect(verts.length).toBeGreaterThan(0);
    expect(t.heightAt(x, z)).toBeLessThan(before - 1.2);
    expect(t.heightAt(x + 4.4, z)).toBeGreaterThan(rimBefore);
    expect(t.heightAt(x + 20, z)).toBe(far);
    // Den synlige bakken i rutene er der høydene sier
    const n = t.segments + 1;
    const checked = new Set(verts);
    for (const child of t.group.children) {
      const pos = (child as THREE.Mesh).geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        const ix = Math.round((px + t.size / 2) / t.step);
        const iz = Math.round((pz + t.size / 2) / t.step);
        if (!checked.has(iz * n + ix)) continue;
        expect(pos.getY(i)).toBeCloseTo(t.heightAt(px, pz), 4);
      }
    }
  });
});

describe('den store skogen', () => {
  it('bekken renner bare nedover, fra kilden til dammen', () => {
    let prev = Infinity;
    for (let i = 0; i <= 50; i++) {
      const b = brookBed(i / 50);
      expect(b).toBeLessThanOrEqual(prev + 1e-6);
      prev = b;
    }
    // Ender under vannflaten i dammen
    expect(brookBed(1)).toBeLessThan(WORLD.pond.waterLevel);
  });

  it('fossen faller flere meter ned i en kulp', () => {
    const total = brookLength();
    const above = brookBed((BROOK.fall.lip - 1) / total);
    const below = brookBed((BROOK.fall.lip + 1) / total);
    expect(above - below).toBeGreaterThan(5);
    // Kulpen er en skål som er dypere enn bekken, midt i kløfta
    const pool = fallPool();
    expect(baseHeight(pool.x, pool.z)).toBeLessThan(pool.level - 0.5);
    expect(isInGorge(pool.x, pool.z)).toBe(true);
    expect(isInGorge(0, 0)).toBe(false);
  });

  it('bekken har gravd seg ned i bakken', () => {
    const [x, z] = BROOK.points[3]!;
    const side = baseHeight(x + 4, z + 4);
    expect(baseHeight(x, z)).toBeLessThan(side - 0.3);
  });

  it('ruinlysningen er flat', () => {
    const g = WORLD.ruinGlade;
    const mid = baseHeight(g.x, g.z);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      expect(Math.abs(baseHeight(g.x + Math.cos(a) * g.radius * 0.7, g.z + Math.sin(a) * g.radius * 0.7) - mid)).toBeLessThan(0.5);
    }
  });

  it('åsene ytterst er høye og bratte', () => {
    const inside = baseHeight(WORLD.rimStart - 10, 0);
    const edge = baseHeight(WORLD.playRadius + 6, 0);
    expect(edge - inside).toBeGreaterThan(18);
  });

  it('trær og steiner holder seg unna bekken, stien og ruinlysningen', () => {
    expect(isOpenGround(BROOK.points[2]![0], BROOK.points[2]![1])).toBe(true);
    expect(isOpenGround(PATH.points[3]![0], PATH.points[3]![1])).toBe(true);
    expect(isOpenGround(WORLD.ruinGlade.x, WORLD.ruinGlade.z)).toBe(true);
    expect(isOpenGround(-100, -100)).toBe(false);
  });

  it('finner nærmeste sted på en strek', () => {
    const line = [[0, 0], [10, 0], [10, 10]] as const;
    const a = nearestOnLine(5, 3, line);
    expect(a.d).toBeCloseTo(3);
    expect(a.t).toBeCloseTo(0.25);
    const b = nearestOnLine(12, 10, line);
    expect(b.d).toBeCloseTo(2);
    expect(b.t).toBeCloseTo(1);
  });
});
