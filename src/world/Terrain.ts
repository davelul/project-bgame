import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { smoothstep, valueNoise2D } from '../core/random';
import { WORLD } from './layout';
import { baseHeight } from './terrainHeight';

/**
 * Terreng basert på et høydekart. Høydene lagres i en tabell, slik at vi
 * senere kan grave kratere (meteor) ved å endre tabellen og bygge på nytt.
 */
export class Terrain {
  readonly size: number;
  readonly segments: number;
  /** (segments+1)² høyder, rad for rad langs z, kolonne langs x. */
  readonly heights: Float32Array;
  readonly mesh: THREE.Mesh;
  readonly step: number;

  constructor() {
    this.size = WORLD.size;
    this.segments = WORLD.segments;
    this.step = this.size / this.segments;
    const n = this.segments + 1;
    this.heights = new Float32Array(n * n);
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const { x, z } = this.gridToWorld(ix, iz);
        this.heights[iz * n + ix] = baseHeight(x, z);
      }
    }
    this.mesh = new THREE.Mesh(this.buildGeometry(), new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
    }));
    this.mesh.receiveShadow = true;
    this.mesh.name = 'terrain';
  }

  gridToWorld(ix: number, iz: number): { x: number; z: number } {
    return { x: -this.size / 2 + ix * this.step, z: -this.size / 2 + iz * this.step };
  }

  private h(ix: number, iz: number): number {
    const n = this.segments + 1;
    const cx = Math.min(this.segments, Math.max(0, ix));
    const cz = Math.min(this.segments, Math.max(0, iz));
    return this.heights[cz * n + cx]!;
  }

  /** Høyden på bakken akkurat der trekantene ligger (samme som det du ser). */
  heightAt(x: number, z: number): number {
    const gx = (x + this.size / 2) / this.step;
    const gz = (z + this.size / 2) / this.step;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const h00 = this.h(ix, iz);
    const h10 = this.h(ix + 1, iz);
    const h01 = this.h(ix, iz + 1);
    const h11 = this.h(ix + 1, iz + 1);
    // Samme trekant-oppdeling som i geometrien: diagonal fra (0,0) til (1,1).
    if (fx > fz) return h00 + (h10 - h00) * fx + (h11 - h10) * fz;
    return h00 + (h11 - h01) * fx + (h01 - h00) * fz;
  }

  private colorAt(x: number, z: number, y: number, out: THREE.Color): THREE.Color {
    const { pond, clearing } = WORLD;
    const grass = new THREE.Color('#78c850');
    const lush = new THREE.Color('#4fae4a');
    const dry = new THREE.Color('#a9d45a');
    const moss = new THREE.Color('#3f8f52');
    const sand = new THREE.Color('#e3cf8f');
    const mud = new THREE.Color('#8a7a5a');

    const n = valueNoise2D(x * 0.12, z * 0.12, 5);
    out.copy(grass).lerp(lush, n * 0.8);
    out.lerp(dry, Math.max(0, valueNoise2D(x * 0.05, z * 0.05, 9) - 0.55) * 1.5);

    const dc = Math.hypot(x - clearing.x, z - clearing.z);
    out.lerp(moss, smoothstep(clearing.radius, clearing.radius * 2.5, dc) * 0.6);

    const dp = Math.hypot(x - pond.x, z - pond.z);
    out.lerp(sand, 1 - smoothstep(pond.radius * 0.9, pond.radius * 1.5, dp));
    if (y < pond.waterLevel - 0.2 && dp < pond.radius * 1.3) out.lerp(mud, 0.7);
    return out;
  }

  private buildGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const colors: number[] = [];
    const color = new THREE.Color();
    const pushTri = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, ha: number, hb: number, hc: number) => {
      positions.push(ax, ha, az, bx, hb, bz, cx, hc, cz);
      this.colorAt((ax + bx + cx) / 3, (az + bz + cz) / 3, (ha + hb + hc) / 3, color);
      // Litt tilfeldig lysstyrke per trekant gir den typiske lavpoly-looken.
      const jitter = 0.94 + valueNoise2D(ax * 3.1, az * 2.7, 3) * 0.12;
      for (let i = 0; i < 3; i++) colors.push(color.r * jitter, color.g * jitter, color.b * jitter);
    };

    for (let iz = 0; iz < this.segments; iz++) {
      for (let ix = 0; ix < this.segments; ix++) {
        const a = this.gridToWorld(ix, iz);
        const b = this.gridToWorld(ix + 1, iz + 1);
        const h00 = this.h(ix, iz);
        const h10 = this.h(ix + 1, iz);
        const h01 = this.h(ix, iz + 1);
        const h11 = this.h(ix + 1, iz + 1);
        // Mot klokka sett ovenfra, så normalen peker opp.
        pushTri(a.x, a.z, b.x, b.z, b.x, a.z, h00, h11, h10);
        pushTri(a.x, a.z, a.x, b.z, b.x, b.z, h00, h01, h11);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  /** Lager en statisk fysikk-kollider som matcher terrenget nøyaktig. */
  createCollider(world: RAPIER.World, R: typeof RAPIER): RAPIER.Collider {
    const n = this.segments + 1;
    // Rapier vil ha høydene kolonnevis: rader = z, kolonner = x.
    const heights = new Float32Array(n * n);
    for (let ix = 0; ix < n; ix++) {
      for (let iz = 0; iz < n; iz++) heights[ix * n + iz] = this.heights[iz * n + ix]!;
    }
    const desc = R.ColliderDesc.heightfield(this.segments, this.segments, heights, {
      x: this.size,
      y: 1,
      z: this.size,
    }).setFriction(0.9);
    return world.createCollider(desc);
  }
}
