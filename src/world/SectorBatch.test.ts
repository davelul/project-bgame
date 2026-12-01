import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bake, BATCHED_LAYER, SectorBatch } from './SectorBatch';

function box(x: number, z: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  mesh.position.set(x, 0, z);
  return mesh;
}

describe('SectorBatch', () => {
  const material = new THREE.MeshStandardMaterial();

  it('slår sammen ting i samme rute, og legger enkelt-meshene på det skjulte laget', () => {
    const items = [box(1, 1, material), box(3, 2, material), box(40, 40, material)];
    const batch = new SectorBatch(items, material, 32, () => true);
    expect(batch.sectorCount).toBe(2);
    expect(batch.group.children).toHaveLength(2);
    expect(batch.batchedCount).toBe(3);
    for (const m of items) expect(m.layers.mask).toBe(1 << BATCHED_LAYER);
  });

  it('tar en ting ut når den ikke kan tegnes samlet lenger, og tegner den for seg selv', () => {
    const items = [box(1, 1, material), box(3, 2, material)];
    const gone = new Set<number>();
    const batch = new SectorBatch(items, material, 32, (i) => !gone.has(i));
    const before = batch.group.children[0] as THREE.Mesh;
    gone.add(1);
    batch.sync();
    expect(batch.batchedCount).toBe(1);
    expect(items[1]!.layers.mask).toBe(1);
    expect(items[0]!.layers.mask).toBe(1 << BATCHED_LAYER);
    const after = batch.group.children[0] as THREE.Mesh;
    expect(after).not.toBe(before);
    expect(after.geometry.getAttribute('position').count).toBe(24);
    expect(after.geometry.index!.count).toBe(36);
  });

  it('tar ut en ting som har fått et annet materiale (et tre som brenner)', () => {
    const items = [box(1, 1, material), box(3, 2, material)];
    const batch = new SectorBatch(items, material, 32, () => true);
    items[0]!.material = material.clone();
    batch.sync();
    expect(batch.batchedCount).toBe(1);
    expect(items[0]!.layers.mask).toBe(1);
  });

  it('bygger ruta på nytt når en ting har flyttet seg', () => {
    const items = [box(1, 1, material)];
    const batch = new SectorBatch(items, material, 32, () => true);
    items[0]!.position.x = 2;
    items[0]!.updateMatrixWorld();
    batch.sync();
    const geo = (batch.group.children[0] as THREE.Mesh).geometry;
    geo.computeBoundingBox();
    expect(geo.boundingBox!.min.x).toBeCloseTo(1.5);
  });

  it('fjerner ruta helt når ingenting er igjen i den', () => {
    const items = [box(1, 1, material)];
    let ok = true;
    const batch = new SectorBatch(items, material, 32, () => ok);
    ok = false;
    batch.sync();
    expect(batch.group.children).toHaveLength(0);
  });

  it('skjuler ruter langt unna', () => {
    const items = [box(1, 1, material), box(100, 0, material)];
    const batch = new SectorBatch(items, material, 32, () => true);
    batch.cull(0, 0, 30);
    expect(batch.group.children.map((m) => m.visible)).toEqual([true, false]);
  });
});

describe('bake', () => {
  it('legger formene i verdens-koordinater og tar med fargene', () => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const colors = new Float32Array(geo.getAttribute('position').count * 3).fill(0.5);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo);
    mesh.position.set(10, 2, -3);
    mesh.scale.setScalar(2);
    const out = bake([mesh]);
    out.computeBoundingBox();
    expect(out.boundingBox!.min.toArray()).toEqual([9, 1, -4]);
    expect(out.boundingBox!.max.toArray()).toEqual([11, 3, -2]);
    expect(out.getAttribute('color').getX(0)).toBeCloseTo(0.5);
    expect(out.index).not.toBeNull();
    expect(out.index!.count).toBe(36);
  });
});
