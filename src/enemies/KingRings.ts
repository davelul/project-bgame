/**
 * Sjokkbølgene fra Slimkongens store hopp: en lav vegg av slim som ruller
 * langt utover og følger bakken (opp og ned bakker). Den går fortere enn du
 * kan løpe, så du må hoppe over den. Flere bølger kan være ute samtidig
 * (tre hopp på rad i fase to).
 */
import * as THREE from 'three';
import type { MonsterWorld } from './Monster';
import { KING, ringHits } from './kingMath';

const SEGMENTS = 128;
/**
 * Rader med punkter, innenfra og ut: kjølvannet som blekner bak bølgen,
 * baksiden, kammen, skumkanten som krøller seg framover, og foten foran.
 */
const ROWS = 5;
/** Farge og tetthet for hver rad (før bølgen får kongens farge). */
const ROW_TINT = [0.0, 0.25, 0.7, 1.0, 0.45];
const ROW_ALPHA = [0.0, 0.24, 0.9, 1.0, 0.75];
const FOAM = new THREE.Color('#f4ffd6');
const MAX_RINGS = 4;

interface Ring {
  mesh: THREE.Mesh;
  pos: THREE.BufferAttribute;
  r: number;
  x: number;
  z: number;
  hit: boolean;
  seed: number;
}

export class KingRings {
  readonly group = new THREE.Group();
  private readonly rings: Ring[] = [];
  private readonly mat: THREE.MeshBasicMaterial;

  constructor() {
    this.group.name = 'king-rings';
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false });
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
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SEGMENTS * ROWS * 4), 4));
      g.setIndex(index);
      const mesh = new THREE.Mesh(g, this.mat.clone());
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, pos, r: -1, x: 0, z: 0, hit: false, seed: i * 1.7 });
    }
  }

  private time = 0;
  private readonly tint = new THREE.Color();

  /** En ny bølge fra (x, z), som starter `r` fra midten. `color` er fargen på slimet (grønn eller rød). */
  start(x: number, z: number, r: number, color?: THREE.Color): void {
    // Ta en ledig, ellers den eldste (den som har kommet lengst)
    let ring = this.rings.find((q) => q.r < 0);
    if (!ring) ring = this.rings.reduce((a, b) => (b.r > a.r ? b : a));
    ring.r = r;
    ring.x = x;
    ring.z = z;
    ring.hit = false;
    // Lys slimfarge i bølgen, og kremhvitt skum på kammen
    const base = this.tint.set(color ?? '#44b856').lerp(FOAM, 0.35);
    const col = ring.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let s = 0; s < SEGMENTS; s++) {
      for (let row = 0; row < ROWS; row++) {
        const k = ROW_TINT[row]!;
        col.setXYZW(s * ROWS + row, base.r + (FOAM.r - base.r) * k, base.g + (FOAM.g - base.g) * k, base.b + (FOAM.b - base.b) * k, ROW_ALPHA[row]!);
      }
    }
    col.needsUpdate = true;
  }

  /** Flytter bølgene og sjekker om de treffer magikeren. */
  step(dt: number, w: MonsterWorld, onHit: (x: number, z: number, dist: number) => void): void {
    const px = w.player.x;
    const pz = w.player.z;
    this.time += dt;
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

  /** Legger punktene på bakken rundt bølgen: en vegg med bølgete kam og et kjølvann bak. */
  private shape(q: Ring, w: MonsterWorld): void {
    const a = q.pos.array as Float32Array;
    const h = KING.ringClear + 0.05;
    const wake = Math.max(0.15, q.r - 1.7);
    const back = Math.max(0.2, q.r - KING.ringWidth);
    const set = (o: number, x: number, y: number, z: number) => {
      a[o] = x;
      a[o + 1] = y;
      a[o + 2] = z;
    };
    for (let s = 0; s < SEGMENTS; s++) {
      const ang = (s / SEGMENTS) * Math.PI * 2;
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      // Kammen går i bølger rundt ringen, og bølgene vandrer
      const crest = h * (0.8 + 0.35 * Math.sin(ang * 14 + this.time * 8 + q.seed) + 0.12 * Math.sin(ang * 31 - this.time * 5));
      const lip = 0.14 * Math.sin(ang * 9 - this.time * 6 + q.seed);
      const gy = w.groundAt(q.x + c * q.r, q.z + sn * q.r) + 0.06;
      const o = s * ROWS * 3;
      set(o, q.x + c * wake, w.groundAt(q.x + c * wake, q.z + sn * wake) + 0.07, q.z + sn * wake);
      set(o + 3, q.x + c * back, w.groundAt(q.x + c * back, q.z + sn * back) + 0.1, q.z + sn * back);
      set(o + 6, q.x + c * (q.r - 0.12), gy + crest, q.z + sn * (q.r - 0.12));
      set(o + 9, q.x + c * (q.r + 0.22 + lip), gy + crest * 0.72, q.z + sn * (q.r + 0.22 + lip));
      set(o + 12, q.x + c * (q.r + 0.3 + lip), gy, q.z + sn * (q.r + 0.3 + lip));
    }
    q.pos.needsUpdate = true;
    q.mesh.visible = true;
    // Blekner først helt mot slutten
    const k = q.r / KING.ringMax;
    (q.mesh.material as THREE.MeshBasicMaterial).opacity = 0.92 * (1 - k * k * k);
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
