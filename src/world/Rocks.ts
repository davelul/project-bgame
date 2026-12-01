import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createRng, range } from '../core/random';
import { BROOK, isInBuilding, isOpenGround, onStairs, WORLD } from './layout';
import type { Terrain } from './Terrain';
import { isInGorge, isInPond } from './terrainHeight';
import { SectorBatch } from './SectorBatch';
import { boulder, ROCK_PALETTE } from './painted/boulder';
import { paintedMaterial } from './painted/paint';

/** Runde, malte kampesteiner i lysningen, ved dammen og i skogen, med mose på oversiden. */
export class Rocks {
  readonly group = new THREE.Group();
  /** Steinene tegnes samlet, rute for rute. En kuttet stein er skjult og tas ut. */
  readonly batch: SectorBatch;
  private bodies: { x: number; y: number; z: number; points: Float32Array; rot: THREE.Quaternion }[] = [];

  constructor(terrain: Terrain) {
    const rng = createRng(WORLD.seed + 2);
    // Malt stein med mose i flekker på oversiden. Fargen brukes av bitene når steinen kuttes.
    const material = paintedMaterial(
      { palette: ROCK_PALETTE, wrap: 0.45, soft: 0.07, shade: 0.45, strokes: 0.35, strokes3d: true, moss: { color: '#6f9c38', amount: 1 } },
      { color: '#9c9c96' },
    );

    const add = (x: number, z: number, size: number, _mossy: boolean) => {
      // Runde kampesteiner: de store får finere form
      const geo = boulder(rng, size, range(rng, 0.55, 0.8), size > 1.2 ? 3 : 2);
      const pos = geo.getAttribute('position');
      const mesh = new THREE.Mesh(geo, material);
      const y = terrain.heightAt(x, z) + size * 0.15;
      mesh.position.set(x, y, z);
      mesh.rotation.y = rng() * Math.PI;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.bodies.push({
        x, y, z,
        points: new Float32Array(pos.array as ArrayLike<number>),
        rot: mesh.quaternion.clone(),
      });
    };

    // Store steiner spredt rundt i lysningen
    let placed = 0;
    while (placed < 10) {
      const a = rng() * Math.PI * 2;
      const r = range(rng, 6, 26);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (isInPond(x, z, 1.5) || isInBuilding(x, z, 2) || onStairs(x, z, 1.2) || isOpenGround(x, z, 1)) continue;
      add(x, z, range(rng, 0.5, 1.6), rng() < 0.6);
      placed++;
    }
    // Små steiner langs dammen
    const { pond } = WORLD;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rng() * 0.4;
      const r = pond.radius * range(rng, 1.05, 1.25);
      add(pond.x + Math.cos(a) * r, pond.z + Math.sin(a) * r, range(rng, 0.25, 0.55), false);
    }
    // Kampesteiner inne i skogen og oppe i åsene
    placed = 0;
    let tries = 0;
    while (placed < 46 && tries++ < 2000) {
      const a = rng() * Math.PI * 2;
      const r = range(rng, WORLD.outerForest.min, WORLD.playRadius + 4);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (isOpenGround(x, z, 2) || isInGorge(x, z, 4)) continue;
      const big = r > WORLD.rimStart ? range(rng, 1.4, 3.2) : range(rng, 0.7, 2.2);
      add(x, z, big, rng() < 0.7);
      placed++;
    }
    // Rundslipte steiner langs bekken
    for (let i = 0; i < 30; i++) {
      const pts = BROOK.points;
      const j = Math.floor(rng() * (pts.length - 1));
      const k = rng();
      const [ax, az] = pts[j]!;
      const [bx, bz] = pts[j + 1]!;
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const side = rng() < 0.5 ? -1 : 1;
      const off = side * range(rng, BROOK.width * 0.9, BROOK.width * 1.6);
      const x = ax + (bx - ax) * k + (-(bz - az) / len) * off;
      const z = az + (bz - az) * k + ((bx - ax) / len) * off;
      if (Math.hypot(x, z) < WORLD.clearing.radius + 2 || isInGorge(x, z, 3)) continue;
      add(x, z, range(rng, 0.3, 0.7), rng() < 0.5);
    }
    this.group.name = 'rocks';
    this.batch = new SectorBatch(this.group.children as THREE.Mesh[], material, 64, (i) => this.group.children[i]!.visible);
  }

  /** Colliderne til steinene, så vi kan vite når spilleren står på stein. */
  readonly colliderHandles = new Set<number>();

  /** Collideren til hver stein (samme rekkefølge som meshene i `group`). */
  readonly colliders: (RAPIER.Collider | null)[] = [];

  createColliders(world: RAPIER.World, R: typeof RAPIER): void {
    for (const b of this.bodies) {
      const desc = R.ColliderDesc.convexHull(b.points);
      if (!desc) {
        this.colliders.push(null);
        continue;
      }
      desc.setTranslation(b.x, b.y, b.z).setRotation(b.rot);
      const c = world.createCollider(desc);
      this.colliders.push(c);
      this.colliderHandles.add(c.handle);
    }
  }

  /** Steinen med denne collideren (indeks i `group.children`), eller -1. */
  indexOf(handle: number): number {
    return this.colliders.findIndex((c) => c?.handle === handle);
  }

  /** Fjerner en stein (når den er kuttet i biter). */
  remove(i: number, world: RAPIER.World): void {
    const mesh = this.group.children[i];
    if (!mesh || !mesh.visible) return;
    mesh.visible = false;
    const c = this.colliders[i];
    if (c) {
      this.colliderHandles.delete(c.handle);
      world.removeCollider(c, false);
      this.colliders[i] = null;
    }
  }
}
