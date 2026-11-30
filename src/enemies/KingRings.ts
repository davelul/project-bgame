/**
 * Sjokkbølgene fra Slimkongens store hopp: en lav vegg av slim som ruller
 * langt utover og følger bakken (opp og ned bakker). Den går fortere enn du
 * kan løpe, så du må hoppe over den. Flere bølger kan være ute samtidig
 * (tre hopp på rad i fase to).
 */
import * as THREE from 'three';
import type { MonsterWorld } from './Monster';
import { KING, ringHits } from './kingMath';

const SEGMENTS = 96;
/** Rader med punkter: innerkant på bakken, foten av veggen, toppen av veggen. */
const ROWS = 3;
const MAX_RINGS = 4;

interface Ring {
  mesh: THREE.Mesh;
  pos: THREE.BufferAttribute;
  r: number;
  x: number;
  z: number;
  hit: boolean;
}

export class KingRings {
  readonly group = new THREE.Group();
  private readonly rings: Ring[] = [];
  private readonly mat: THREE.MeshBasicMaterial;

  constructor() {
    this.group.name = 'king-rings';
    this.mat = new THREE.MeshBasicMaterial({ color: '#e8ffd0', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    // Samme rutenett for alle bølgene; bare punktene flyttes
    const index: number[] = [];
    for (let s = 0; s < SEGMENTS; s++) {
      const n = (s + 1) % SEGMENTS;
      for (let row = 0; row < ROWS - 1; row++) {
        const a = s * ROWS + row;
        const b = n * ROWS + row;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    for (let i = 0; i < MAX_RINGS; i++) {
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(SEGMENTS * ROWS * 3), 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', pos);
      g.setIndex(index);
      const mesh = new THREE.Mesh(g, this.mat.clone());
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, pos, r: -1, x: 0, z: 0, hit: false });
    }
  }

  /** En ny bølge fra (x, z), som starter `r` fra midten. */
  start(x: number, z: number, r: number): void {
    // Ta en ledig, ellers den eldste (den som har kommet lengst)
    let ring = this.rings.find((q) => q.r < 0);
    if (!ring) ring = this.rings.reduce((a, b) => (b.r > a.r ? b : a));
    ring.r = r;
    ring.x = x;
    ring.z = z;
    ring.hit = false;
  }

  /** Flytter bølgene og sjekker om de treffer magikeren. */
  step(dt: number, w: MonsterWorld, onHit: (x: number, z: number, dist: number) => void): void {
    const px = w.player.x;
    const pz = w.player.z;
    for (const q of this.rings) {
      if (q.r < 0) continue;
      const before = q.r;
      q.r += KING.ringSpeed * dt;
      const d = Math.hypot(px - q.x, pz - q.z);
      const above = w.player.y - w.groundAt(px, pz);
      if (!q.hit && w.playerAlive && ringHits(d, before, q.r, above)) {
        q.hit = true;
        onHit(q.x, q.z, d);
      }
      if (q.r > KING.ringMax) {
        q.r = -1;
        q.mesh.visible = false;
        continue;
      }
      this.shape(q, w);
    }
  }

  /** Legger punktene på bakken rundt bølgen. */
  private shape(q: Ring, w: MonsterWorld): void {
    const a = q.pos.array as Float32Array;
    const inner = Math.max(0.2, q.r - KING.ringWidth);
    const h = KING.ringClear + 0.05;
    for (let s = 0; s < SEGMENTS; s++) {
      const ang = (s / SEGMENTS) * Math.PI * 2;
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      const x = q.x + c * q.r;
      const z = q.z + sn * q.r;
      const y = w.groundAt(x, z) + 0.06;
      const ix = q.x + c * inner;
      const iz = q.z + sn * inner;
      const o = s * ROWS * 3;
      a[o] = ix;
      a[o + 1] = w.groundAt(ix, iz) + 0.06;
      a[o + 2] = iz;
      a[o + 3] = x;
      a[o + 4] = y;
      a[o + 5] = z;
      a[o + 6] = x;
      a[o + 7] = y + h;
      a[o + 8] = z;
    }
    q.pos.needsUpdate = true;
    q.mesh.visible = true;
    // Blekner først helt mot slutten
    const k = q.r / KING.ringMax;
    (q.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k * k * k);
  }

  clear(): void {
    for (const q of this.rings) {
      q.r = -1;
      q.mesh.visible = false;
    }
  }

  dispose(): void {
    for (const q of this.rings) {
      q.mesh.geometry.dispose();
      (q.mesh.material as THREE.Material).dispose();
    }
    this.mat.dispose();
  }
}
