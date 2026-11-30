import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { smoothstep, valueNoise2D } from '../core/random';
import { CRATER, craterDelta, craterTint, craterWobble } from './crater';
import { BROOK, nearestOnLine, PATH, WORLD } from './layout';
import { baseHeight } from './terrainHeight';
import { paintedMaterial, type PaintPalette } from './painted/paint';

/** Brukes ikke til fargene (de kommer fra hjørnene), men materialet trenger en palett. */
const GROUND_PALETTE: PaintPalette = { shadow: '#2a5a3a', mid: '#4f9a45', light: '#78c850', highlight: '#b6e06a' };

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
  /** Fysikken til bakken (byttes ut når det graves et krater). */
  collider: RAPIER.Collider | null = null;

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
    // Malt bakke: fargene ligger i hjørnene (så brann og kratere kan endre dem),
    // og lyset deles i myke fargetoner som på trærne og gresset.
    this.mesh = new THREE.Mesh(
      this.buildGeometry(),
      paintedMaterial({ palette: GROUND_PALETTE, fromColor: true, patches: 0.3, wrap: 0.35, soft: 0.1, shade: 0.5, toneScale: 0.82 }, { vertexColors: true }),
    );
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

  /**
   * Fargen bakken har i nærmeste hjørne av rutenettet, lest rett fra formen.
   * Rask, og tar med det brann og kratere har endret.
   */
  vertexColor(x: number, z: number, out: THREE.Color): THREE.Color {
    const ix = Math.min(this.segments, Math.max(0, Math.round((x + this.size / 2) / this.step)));
    const iz = Math.min(this.segments, Math.max(0, Math.round((z + this.size / 2) / this.step)));
    const cx = Math.min(this.segments - 1, ix);
    const cz = Math.min(this.segments - 1, iz);
    // Hjørnene i en rute ligger i rekkefølgen (0,0) (1,1) (1,0) (0,0) (0,1) (1,1)
    const k = ix === cx ? (iz === cz ? 0 : 4) : iz === cz ? 2 : 1;
    return out.fromBufferAttribute(this.mesh.geometry.getAttribute('color') as THREE.BufferAttribute, (cz * this.segments + cx) * 6 + k);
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

  private buildGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const colors: number[] = [];
    const normals: number[] = [];
    const color = new THREE.Color();
    const nrm = new THREE.Vector3();
    // Farge og retning regnes ut i hvert hjørne, så bakken får myke overganger
    const corner = (x: number, z: number, h: number) => {
      positions.push(x, h, z);
      this.colorAt(x, z, h, color);
      colors.push(color.r, color.g, color.b);
      this.normalAt(Math.round((x + this.size / 2) / this.step), Math.round((z + this.size / 2) / this.step), nrm);
      normals.push(nrm.x, nrm.y, nrm.z);
    };
    const pushTri = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, ha: number, hb: number, hc: number) => {
      corner(ax, az, ha);
      corner(bx, bz, hb);
      corner(cx, cz, hc);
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
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geo;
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
   * en jordvold rundt. Oppdaterer trekantene og fargene der det er gravd
   * (men ikke fysikken; se `rebuildCollider`). Returnerer trekantene som er
   * endret (indekser i geometrien).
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
    // Trekantene i rutene som er endret
    const geo = this.mesh.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    const nrm = new THREE.Vector3();
    const faces: number[] = [];
    const inner = new THREE.Color('#4e3b2b');
    const outer = new THREE.Color('#86663f');
    const c = new THREE.Color();
    const mix = new THREE.Color();
    for (let iz = Math.max(0, z0 - 1); iz < Math.min(this.segments, z1 + 1); iz++) {
      for (let ix = Math.max(0, x0 - 1); ix < Math.min(this.segments, x1 + 1); ix++) {
        const h00 = this.h(ix, iz);
        const h10 = this.h(ix + 1, iz);
        const h01 = this.h(ix, iz + 1);
        const h11 = this.h(ix + 1, iz + 1);
        const v = (iz * this.segments + ix) * 6;
        // Samme rekkefølge som i buildGeometry
        const ys = [h00, h11, h10, h00, h01, h11];
        // Hjørnene i samme rekkefølge: (ix, iz) for hvert av de seks
        const at = [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]] as const;
        for (let k = 0; k < 6; k++) {
          pos.setY(v + k, ys[k]);
          this.normalAt(ix + at[k]![0], iz + at[k]![1], nrm);
          nor.setXYZ(v + k, nrm.x, nrm.y, nrm.z);
        }
        for (let t = 0; t < 2; t++) {
          const f = v / 3 + t;
          const cx = (pos.getX(f * 3) + pos.getX(f * 3 + 1) + pos.getX(f * 3 + 2)) / 3;
          const cz = (pos.getZ(f * 3) + pos.getZ(f * 3 + 1) + pos.getZ(f * 3 + 2)) / 3;
          const d = Math.hypot(cx - x, cz - z);
          const k = craterTint(d, radius);
          faces.push(f);
          if (k <= 0) continue;
          // Mørk, svidd jord i skåla, lysere jord på volden
          mix.copy(inner).lerp(outer, Math.min(1, Math.max(0, (d / radius - 0.5) * 1.4)));
          const jitter = 0.9 + Math.random() * 0.18;
          for (let i = 0; i < 3; i++) {
            c.fromBufferAttribute(col, f * 3 + i).lerp(mix, k);
            col.setXYZ(f * 3 + i, c.r * jitter, c.g * jitter, c.b * jitter);
          }
        }
      }
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    nor.needsUpdate = true;
    geo.computeBoundingSphere();
    return faces;
  }
}
