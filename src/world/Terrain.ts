import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { smoothstep, valueNoise2D } from '../core/random';
import { CRATER, craterDelta, craterTint, craterWobble } from './crater';
import { BROOK, nearestOnLine, PATH, WORLD } from './layout';
import { baseHeight } from './terrainHeight';
import { paintedMaterial, type PaintPalette } from './painted/paint';

/** Brukes ikke til fargene (de kommer fra hjørnene), men materialet trenger en palett. */
const GROUND_PALETTE: PaintPalette = { shadow: '#2a5a3a', mid: '#4f9a45', light: '#78c850', highlight: '#b6e06a' };

/** Antall ruter langs hver side (8×8 = 64 indekserte ruter som frustum- og tåke-culles). */
const CHUNKS = 8;

/** Fargene på bakken. */
const GROUND = {
  grass: new THREE.Color('#78c850'),
  lush: new THREE.Color('#4fae4a'),
  dry: new THREE.Color('#a9d45a'),
  moss: new THREE.Color('#3f8f52'),
  sand: new THREE.Color('#e3cf8f'),
  mud: new THREE.Color('#8a7a5a'),
  dirt: new THREE.Color('#b8956a'),
  pebble: new THREE.Color('#8f9196'),
  heath: new THREE.Color('#8a8f6a'),
};

interface TerrainChunk {
  mesh: THREE.Mesh;
  pos: THREE.BufferAttribute;
  nor: THREE.BufferAttribute;
  col: THREE.BufferAttribute;
  cx: number;
  cz: number;
  radius: number;
  colorDirty: boolean;
}

/**
 * Terreng basert på et høydekart, delt i 8×8 indekserte ruter for frustum- og
 * tåke-culling og lavere verteksminne. Høydene lagres i en tabell, slik at vi
 * kan grave kratere (meteor) ved å oppdatere bare rutene som ble truffet.
 */
export class Terrain {
  readonly size: number;
  readonly segments: number;
  /** (segments+1)² høyder, rad for rad langs z, kolonne langs x. */
  readonly heights: Float32Array;
  readonly material: THREE.MeshLambertMaterial;
  readonly group = new THREE.Group();
  readonly step: number;
  /** Fysikken til bakken (byttes ut når det graves et krater). */
  collider: RAPIER.Collider | null = null;
  private readonly chunksPerSide = CHUNKS;
  private readonly chunkSegs: number;
  private readonly chunks: TerrainChunk[] = [];

  constructor() {
    this.size = WORLD.size;
    this.segments = WORLD.segments;
    this.step = this.size / this.segments;
    this.chunkSegs = this.segments / this.chunksPerSide;
    const n = this.segments + 1;
    this.heights = new Float32Array(n * n);
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const { x, z } = this.gridToWorld(ix, iz);
        this.heights[iz * n + ix] = baseHeight(x, z);
      }
    }
    // Malt bakke: fargene ligger i hjørnene (så brann og kratere kan endre dem),
    // og lyset deles i myke fargetoner som på trærne og gresset.
    this.material = paintedMaterial({ palette: GROUND_PALETTE, fromColor: true, patches: 0.3, wrap: 0.35, soft: 0.1, shade: 0.5, toneScale: 0.82 }, { vertexColors: true });
    this.group.name = 'terrain';
    this.buildChunks();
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

  /** Kaller `fn` for hver rute som eier rutenett-hjørnet `(ix, iz)` (1 inni ruter, 2–4 langs kanter). */
  private forEachChunkVert(ix: number, iz: number, fn: (chunk: TerrainChunk, lv: number) => void): void {
    const cs = this.chunkSegs;
    const maxC = this.chunksPerSide - 1;
    const cx0 = Math.max(0, Math.min(maxC, Math.floor((ix - 1) / cs)));
    const cx1 = Math.max(0, Math.min(maxC, Math.floor(ix / cs)));
    const cz0 = Math.max(0, Math.min(maxC, Math.floor((iz - 1) / cs)));
    const cz1 = Math.max(0, Math.min(maxC, Math.floor(iz / cs)));
    for (let cz = cz0; cz <= cz1; cz++) {
      const lz = iz - cz * cs;
      if (lz < 0 || lz > cs) continue;
      for (let cx = cx0; cx <= cx1; cx++) {
        const lx = ix - cx * cs;
        if (lx < 0 || lx > cs) continue;
        fn(this.chunks[cz * this.chunksPerSide + cx]!, lz * (cs + 1) + lx);
      }
    }
  }

  /** Leser fargen i rutenett-hjørnet `(ix, iz)` rett fra ruten. */
  readGridColor(ix: number, iz: number, out: THREE.Color): THREE.Color {
    const cs = this.chunkSegs;
    const cx = Math.min(this.chunksPerSide - 1, Math.floor(ix / cs));
    const cz = Math.min(this.chunksPerSide - 1, Math.floor(iz / cs));
    const lx = ix - cx * cs;
    const lz = iz - cz * cs;
    const chunk = this.chunks[cz * this.chunksPerSide + cx]!;
    return out.fromBufferAttribute(chunk.col, lz * (cs + 1) + lx);
  }

  /** Setter fargen i rutenett-hjørnet `(ix, iz)` på tvers av delte rutekanter. Kall `flushColors()` etterpå. */
  setGridColor(ix: number, iz: number, r: number, g: number, b: number): void {
    this.forEachChunkVert(ix, iz, (chunk, lv) => {
      chunk.col.setXYZ(lv, r, g, b);
      chunk.colorDirty = true;
    });
  }

  /** Laster opp fargebufferen bare for rutene som faktisk endret farge. */
  flushColors(): void {
    for (const c of this.chunks) {
      if (!c.colorDirty) continue;
      c.col.needsUpdate = true;
      c.colorDirty = false;
    }
  }

  /** Skjuler terrengruter som er helt gjemt i tåka. */
  cull(x: number, z: number, far: number): void {
    for (const c of this.chunks) {
      c.mesh.visible = Math.hypot(c.cx - x, c.cz - z) < far + c.radius;
    }
  }

  /**
   * Fargen bakken har i nærmeste hjørne av rutenettet, lest rett fra formen.
   * Rask, og tar med det brann og kratere har endret.
   */
  vertexColor(x: number, z: number, out: THREE.Color): THREE.Color {
    const ix = Math.min(this.segments, Math.max(0, Math.round((x + this.size / 2) / this.step)));
    const iz = Math.min(this.segments, Math.max(0, Math.round((z + this.size / 2) / this.step)));
    return this.readGridColor(ix, iz, out);
  }

  /** Fargen på bakken i et punkt (gresset bruker den samme, så det glir over i bakken). */
  colorAt(x: number, z: number, y: number, out: THREE.Color): THREE.Color {
    const { pond, clearing } = WORLD;
    const { grass, lush, dry, moss, sand, mud, dirt, pebble, heath } = GROUND;

    const n = valueNoise2D(x * 0.12, z * 0.12, 5);
    out.copy(grass).lerp(lush, n * 0.8);
    out.lerp(dry, Math.max(0, valueNoise2D(x * 0.05, z * 0.05, 9) - 0.55) * 1.5);

    const dc = Math.hypot(x - clearing.x, z - clearing.z);
    out.lerp(moss, smoothstep(clearing.radius, clearing.radius * 2.5, dc) * 0.6);

    // Ruinlysningen er lys og blomstrende som den store lysningen
    const g = WORLD.ruinGlade;
    out.lerp(dry, (1 - smoothstep(g.radius * 0.6, g.radius * 1.4, Math.hypot(x - g.x, z - g.z))) * 0.35);

    // Stien: tråkket jord med gress i kantene
    const path = nearestOnLine(x, z, PATH.points);
    const wob = valueNoise2D(x * 0.6, z * 0.6, 17) * 0.5;
    out.lerp(dirt, (1 - smoothstep(PATH.width * 0.35, PATH.width * 0.8 + wob, path.d)) * 0.85);

    // Bekken: grå småstein i bunnen og fuktig mose langs breddene
    const brook = nearestOnLine(x, z, BROOK.points);
    out.lerp(moss, (1 - smoothstep(BROOK.width * 0.8, BROOK.width * 2.2, brook.d)) * 0.5);
    out.lerp(pebble, 1 - smoothstep(BROOK.width * 0.4, BROOK.width * 0.9, brook.d));

    // Høyt oppe i åsene: mer stein og lyng
    out.lerp(heath, smoothstep(WORLD.rimStart + 8, WORLD.playRadius + 10, Math.hypot(x, z)) * 0.6);

    const dp = Math.hypot(x - pond.x, z - pond.z);
    out.lerp(sand, 1 - smoothstep(pond.radius * 0.9, pond.radius * 1.5, dp));
    if (y < pond.waterLevel - 0.2 && dp < pond.radius * 1.3) out.lerp(mud, 0.7);
    return out;
  }

  private buildChunks(): void {
    const cs = this.chunkSegs;
    const stride = cs + 1;
    // Felles indeksbuffer for alle 64 rutene (diagonal fra (0,0) til (1,1), mot klokka sett ovenfra)
    const idx = new Uint16Array(cs * cs * 6);
    let io = 0;
    for (let lz = 0; lz < cs; lz++) {
      for (let lx = 0; lx < cs; lx++) {
        const v00 = lz * stride + lx;
        const v10 = v00 + 1;
        const v01 = v00 + stride;
        const v11 = v01 + 1;
        idx[io++] = v00;
        idx[io++] = v11;
        idx[io++] = v10;
        idx[io++] = v00;
        idx[io++] = v01;
        idx[io++] = v11;
      }
    }
    const sharedIndex = new THREE.BufferAttribute(idx, 1);
    const color = new THREE.Color();
    const nrm = new THREE.Vector3();

    for (let cz = 0; cz < this.chunksPerSide; cz++) {
      for (let cx = 0; cx < this.chunksPerSide; cx++) {
        const vertCount = stride * stride;
        const positions = new Float32Array(vertCount * 3);
        const colors = new Float32Array(vertCount * 3);
        const normals = new Float32Array(vertCount * 3);
        for (let lz = 0; lz <= cs; lz++) {
          const iz = cz * cs + lz;
          for (let lx = 0; lx <= cs; lx++) {
            const ix = cx * cs + lx;
            const o = (lz * stride + lx) * 3;
            const { x, z } = this.gridToWorld(ix, iz);
            const h = this.h(ix, iz);
            positions[o] = x;
            positions[o + 1] = h;
            positions[o + 2] = z;
            this.colorAt(x, z, h, color);
            colors[o] = color.r;
            colors[o + 1] = color.g;
            colors[o + 2] = color.b;
            this.normalAt(ix, iz, nrm);
            normals[o] = nrm.x;
            normals[o + 1] = nrm.y;
            normals[o + 2] = nrm.z;
          }
        }
        const geo = new THREE.BufferGeometry();
        const pos = new THREE.BufferAttribute(positions, 3);
        const col = new THREE.BufferAttribute(colors, 3);
        const nor = new THREE.BufferAttribute(normals, 3);
        geo.setAttribute('position', pos);
        geo.setAttribute('color', col);
        geo.setAttribute('normal', nor);
        geo.setIndex(sharedIndex);
        geo.computeBoundingSphere();
        const bs = geo.boundingSphere!;
        const mesh = new THREE.Mesh(geo, this.material);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.name = `terrain-${cx}-${cz}`;
        this.group.add(mesh);
        this.chunks.push({ mesh, pos, nor, col, cx: bs.center.x, cz: bs.center.z, radius: bs.radius, colorDirty: false });
      }
    }
  }

  /** Hvilken vei bakken vender i et punkt på rutenettet (jevnet ut mellom naborutene). */
  private normalAt(ix: number, iz: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.h(ix - 1, iz) - this.h(ix + 1, iz), 2 * this.step, this.h(ix, iz - 1) - this.h(ix, iz + 1)).normalize();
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
    this.collider = world.createCollider(desc);
    return this.collider;
  }

  /** Bygger fysikken på nytt etter at høydene er endret. */
  rebuildCollider(world: RAPIER.World, R: typeof RAPIER): RAPIER.Collider {
    if (this.collider) world.removeCollider(this.collider, true);
    return this.createCollider(world, R);
  }

  /**
   * Graver et krater med midten i (x, z): senker bakken i en skål og legger
   * en jordvold rundt. Oppdaterer bare rutene der det er gravd (men ikke
   * fysikken; se `rebuildCollider`). Returnerer rutenett-indeksene (`iz * (segments+1) + ix`)
   * som ble endret.
   */
  dig(x: number, z: number, radius: number = CRATER.radius, depth: number = CRATER.depth, seed = Math.random() * 100): number[] {
    const n = this.segments + 1;
    const reach = radius * CRATER.reach * 1.2;
    const lo = (v: number) => Math.max(0, Math.floor((v - reach + this.size / 2) / this.step));
    const hi = (v: number) => Math.min(this.segments, Math.ceil((v + reach + this.size / 2) / this.step));
    const x0 = lo(x);
    const x1 = hi(x);
    const z0 = lo(z);
    const z1 = hi(z);
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        const p = this.gridToWorld(ix, iz);
        const dx = p.x - x;
        const dz = p.z - z;
        const d = Math.hypot(dx, dz);
        const delta = craterDelta(d, radius, depth, craterWobble(Math.atan2(dz, dx), seed));
        if (delta !== 0) this.heights[iz * n + ix] += delta;
      }
    }
    const nrm = new THREE.Vector3();
    const verts: number[] = [];
    const dirtyChunks = new Set<TerrainChunk>();
    const inner = new THREE.Color('#4e3b2b');
    const outer = new THREE.Color('#86663f');
    const c = new THREE.Color();
    const mix = new THREE.Color();
    const rx0 = Math.max(0, x0 - 1);
    const rx1 = Math.min(this.segments, x1 + 1);
    const rz0 = Math.max(0, z0 - 1);
    const rz1 = Math.min(this.segments, z1 + 1);
    for (let iz = rz0; iz <= rz1; iz++) {
      for (let ix = rx0; ix <= rx1; ix++) {
        const h = this.h(ix, iz);
        this.normalAt(ix, iz, nrm);
        const p = this.gridToWorld(ix, iz);
        const d = Math.hypot(p.x - x, p.z - z);
        const k = craterTint(d, radius);
        let tinted = false;
        if (k > 0) {
          this.readGridColor(ix, iz, c);
          // Mørk, svidd jord i skåla, lysere jord på volden
          mix.copy(inner).lerp(outer, Math.min(1, Math.max(0, (d / radius - 0.5) * 1.4)));
          const jitter = 0.9 + Math.random() * 0.18;
          c.lerp(mix, k);
          c.multiplyScalar(jitter);
          tinted = true;
        }
        verts.push(iz * n + ix);
        this.forEachChunkVert(ix, iz, (chunk, lv) => {
          chunk.pos.setY(lv, h);
          chunk.nor.setXYZ(lv, nrm.x, nrm.y, nrm.z);
          if (tinted) chunk.col.setXYZ(lv, c.r, c.g, c.b);
          dirtyChunks.add(chunk);
        });
      }
    }
    for (const chunk of dirtyChunks) {
      chunk.pos.needsUpdate = true;
      chunk.nor.needsUpdate = true;
      chunk.col.needsUpdate = true;
      chunk.mesh.geometry.computeBoundingSphere();
      const bs = chunk.mesh.geometry.boundingSphere!;
      chunk.cx = bs.center.x;
      chunk.cz = bs.center.z;
      chunk.radius = bs.radius;
    }
    return verts;
  }
}
