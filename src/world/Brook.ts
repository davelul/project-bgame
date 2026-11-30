import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range } from '../core/random';
import { BROOK, WORLD } from './layout';
import { boulder, ROCK_PALETTE } from './painted/boulder';
import { paintedMaterial } from './painted/paint';
import { brookLength, brookPoint, brookSurface, fallPool } from './terrainHeight';
import { createMist, fallMaterial, fallRibbon, ribbon, setMistScale, streamMaterial, type RibbonRow } from './water/paintedWater';

/**
 * Bekken: kommer ut mellom steinene oppe i åsene, renner bratt ned til en
 * kant og faller som en foss ned i en kulp i en kløft av stein. Derfra går
 * den i små trinn gjennom skogen og ut i dammen i lysningen: stille kulper
 * med et lite, hvitt stryk mellom hver.
 */
export class Brook {
  readonly group = new THREE.Group();
  /** Der fossen treffer kulpen. */
  readonly impact = new THREE.Vector3();
  private readonly mist: THREE.Points;
  /** Steinene i kløfta: midten og hvor store de er (til kollidere). */
  private readonly stones: { x: number; y: number; z: number; r: number }[] = [];
  /** Colliderne til steinene, så fottrinnene høres riktige ut. */
  readonly colliderHandles = new Set<number>();

  constructor(groundAt: (x: number, z: number) => number) {
    const total = brookLength();
    const { fall } = BROOK;
    const pool = fallPool();
    const { pond } = WORLD;

    const rowAt = (d: number, half: number, along: number): RibbonRow => {
      const [x, z] = brookPoint(d);
      // Retningen over et par meter, så svingene blir myke
      const p0 = brookPoint(d - 2);
      const p1 = brookPoint(d + 2);
      const y0 = brookSurface(Math.max(0, d - 0.6) / total);
      const y1 = brookSurface(Math.min(total, d + 0.6) / total);
      return { x, y: brookSurface(d / total), z, dx: p1[0] - p0[0], dz: p1[1] - p0[1], half, along, slope: Math.max(0, (y0 - y1) / 1.2) };
    };
    const smooth = (a: number, b: number, v: number): number => {
      const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };

    // Øverst: fra kilden og ned til kanten av fossen
    const START = 3;
    const upper: RibbonRow[] = [];
    for (let d = START; d < fall.lip - 0.01; d += 0.5) upper.push(rowAt(d, 0.5 + 1.5 * smooth(START, START + 3, d), d));
    {
      // Siste tverrsnitt ligger akkurat på kanten, i høyde med vannet rett ovenfor
      const last = rowAt(fall.lip - 0.3, 2, fall.lip);
      const [x, z] = brookPoint(fall.lip);
      upper.push({ ...last, x, z });
    }
    const lip = upper[upper.length - 1]!;
    const dir = new THREE.Vector2(lip.dx, lip.dz).normalize();
    const reach = 2.7;
    this.impact.set(lip.x + dir.x * reach, pool.level, lip.z + dir.y * reach);

    // Nedenfor: kulpen i kløfta, og så hele veien til dammen
    const base = BROOK.width * 1.55;
    const lower: RibbonRow[] = [];
    for (let d = fall.lip - 0.5; d <= total; d += 0.5) {
      const inGorge = smooth(fall.lip - 1, fall.lip + 1, d) * (1 - smooth(fall.poolEnd - 1.5, fall.poolEnd + 3, d));
      const row = rowAt(d, base + (fall.poolRadius + 1.2 - base) * inGorge, d);
      // Under selve fallet er vannflaten kulpens
      if (d < fall.lip + 0.4) {
        row.y = pool.level;
        row.slope = 0;
      }
      lower.push(row);
      // Stopp når bekken er godt ute i dammen
      if (Math.hypot(row.x - pond.x, row.z - pond.z) < pond.radius * 0.6) break;
    }

    const upperMesh = new THREE.Mesh(ribbon(upper, 6, groundAt), streamMaterial(1.5));
    const lowerMesh = new THREE.Mesh(ribbon(lower, 12, groundAt), streamMaterial(1, this.impact));
    const fallMesh = new THREE.Mesh(fallRibbon(new THREE.Vector3(lip.x, lip.y, lip.z), dir, reach, lip.y - pool.level + 0.15, 1.05), fallMaterial());
    upperMesh.renderOrder = 1;
    lowerMesh.renderOrder = 1;
    fallMesh.renderOrder = 2;
    this.mist = createMist(this.impact, dir);
    this.mist.renderOrder = 3;

    this.group.add(this.buildGorge(groundAt, pool, new THREE.Vector3(lip.x, lip.y, lip.z), dir), upperMesh, lowerMesh, fallMesh, this.mist);
    this.group.name = 'brook';
  }

  /** Steinveggen rundt kulpen: store, mosegrodde kampesteiner i en hestesko, åpen der bekken renner ut. */
  private buildGorge(groundAt: (x: number, z: number) => number, pool: { x: number; z: number; radius: number; level: number }, lip: THREE.Vector3, dir: THREE.Vector2): THREE.Mesh {
    const rng = createRng(WORLD.seed + 24);
    const parts: THREE.BufferGeometry[] = [];
    const put = (x: number, y: number, z: number, r: number, squash = 1, solid = true) => {
      const g = boulder(rng, r, squash);
      g.rotateY(rng() * Math.PI * 2);
      g.translate(x, y, z);
      parts.push(g);
      if (solid) this.stones.push({ x, y, z, r: r * Math.min(1, squash) * 0.82 });
    };
    const floor = pool.level - BROOK.water;
    const out = Math.atan2(dir.y, dir.x);
    const ring = pool.radius + 1.5;
    const step = 2.3 / ring;
    for (let a = -Math.PI; a < Math.PI; a += step) {
      // Åpent der bekken renner videre
      const off = Math.abs(a);
      if (off < 0.5) continue;
      const ca = Math.cos(out + a);
      const sa = Math.sin(out + a);
      const top = groundAt(pool.x + ca * (ring + 2.5), pool.z + sa * (ring + 2.5));
      const wall = top - floor;
      if (wall < 0.8) continue;
      // Lavere og mindre ut mot åpningen
      const size = 0.55 + 0.45 * Math.min(1, (off - 0.5) / 0.9);
      // Rett bak fossen (a = π) ligger steinene under kanten, så vannet går fritt utfor
      const behind = Math.PI - off < 0.32;
      let y = floor + 0.4;
      let tier = 0;
      while (y < top + 0.6) {
        const r = range(rng, 1.9, 2.5) * size;
        const cy = behind ? Math.min(y, lip.y - r * 1.02 - 0.15) : y;
        const d = ring + tier * 0.55 + range(rng, -0.25, 0.35) + (behind ? 0.5 : 0);
        put(pool.x + ca * d + range(rng, -0.4, 0.4), cy, pool.z + sa * d + range(rng, -0.4, 0.4), r, range(rng, 0.9, 1.1));
        if (behind && cy < y) break;
        y += r * 1.15;
        tier++;
      }
    }
    // To steiner som holder vannet på plass ved kanten
    const sx = dir.y;
    const sz = -dir.x;
    for (const s of [-1, 1]) put(lip.x + sx * s * 2.5 - dir.x * 0.4, lip.y - 0.2, lip.z + sz * s * 2.5 - dir.y * 0.4, 1.5, 0.9);
    // Kilden: vannet kommer ut mellom noen steiner øverst
    const [qx, qz] = brookPoint(2.2);
    put(qx, groundAt(qx, qz) + 0.5, qz, 1.5, 0.85);
    for (const s of [-1, 1]) {
      const [ux, uz] = brookPoint(3.4);
      put(ux + sx * s * 1.7, groundAt(ux + sx * s * 1.7, uz + sz * s * 1.7) + 0.3, uz + sz * s * 1.7, 1.0, 0.8);
    }
    // Småstein i kulpen og i vannkanten
    for (let i = 0; i < 12; i++) {
      const a = rng() * Math.PI * 2;
      const d = pool.radius * range(rng, 0.55, 1.0);
      const x = pool.x + Math.cos(a) * d;
      const z = pool.z + Math.sin(a) * d;
      if (Math.hypot(x - this.impact.x, z - this.impact.z) < 1.6) continue;
      const r = range(rng, 0.3, 0.7);
      put(x, groundAt(x, z) + r * 0.25, z, r, range(rng, 0.6, 0.85), false);
    }
    const geo = mergeGeometries(parts)!;
    for (const p of parts) p.dispose();
    const mesh = new THREE.Mesh(geo, paintedMaterial({ palette: ROCK_PALETTE, wrap: 0.45, soft: 0.07, shade: 0.45, moss: { color: '#5f9a3a', amount: 1 } }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'gorge';
    return mesh;
  }

  createColliders(world: RAPIER.World, R: typeof RAPIER): void {
    for (const s of this.stones) {
      const c = world.createCollider(R.ColliderDesc.ball(s.r).setTranslation(s.x, s.y, s.z));
      this.colliderHandles.add(c.handle);
    }
  }

  /** Spruten ved fossen følger størrelsen på skjermen. */
  setView(viewportHeight: number, fovDeg: number): void {
    setMistScale(this.mist, viewportHeight, fovDeg);
  }
}
