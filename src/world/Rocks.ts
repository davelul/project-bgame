import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createRng, range } from '../core/random';
import { BROOK, isInBuilding, isOpenGround, WORLD } from './layout';
import type { Terrain } from './Terrain';
import { isInGorge, isInPond } from './terrainHeight';
import { SectorBatch } from './SectorBatch';

/** Steiner i lysningen og ved dammen, med mose på toppen av noen. */
export class Rocks {
  readonly group = new THREE.Group();
  /** Steinene tegnes samlet, rute for rute. En kuttet stein er skjult og tas ut. */
  readonly batch: SectorBatch;
  private bodies: { x: number; y: number; z: number; points: Float32Array; rot: THREE.Quaternion }[] = [];

  constructor(terrain: Terrain) {
    const rng = createRng(WORLD.seed + 2);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
    const stone = new THREE.Color('#9aa3b5');
    const moss = new THREE.Color('#5fae55');

    const add = (x: number, z: number, size: number, mossy: boolean) => {
      const geo = new THREE.DodecahedronGeometry(size, 0); // allerede uten indeks
      const pos = geo.getAttribute('position');
      // Gjør steinen flatere og ujevn
      for (let i = 0; i < pos.count; i++) {
        const k = 1 + (Math.sin(pos.getX(i) * 7.1 + pos.getZ(i) * 3.3) * 0.12);
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * 0.65 * k, pos.getZ(i) * k);
      }
      geo.computeVertexNormals();
      const colors = new Float32Array(pos.count * 3);
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i += 3) {
        const ny = geo.getAttribute('normal').getY(i);
        c.copy(stone).offsetHSL(0, 0, range(rng, -0.06, 0.06));
        if (mossy && ny > 0.6) c.lerp(moss, 0.85);
        for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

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
      if (isInPond(x, z, 1.5) || isInBuilding(x, z, 2)) continue;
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
