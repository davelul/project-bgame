import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range, valueNoise2D } from '../core/random';
import { MATERIALS } from './destruction/build';
import { PLACES, stairLine, WORLD } from './layout';
import { boulder, ROCK_PALETTE } from './painted/boulder';
import { paintedMaterial, solidPaint } from './painted/paint';
import { brookPoint } from './terrainHeight';

interface Box {
  at: THREE.Vector3;
  half: THREE.Vector3;
  q: THREE.Quaternion;
  wood: boolean;
}

/**
 * Stedene i skogen: steintrappa opp til huset, brønnen i lysningen, brua
 * over bekken og den gamle uglestatuen ved stien. Alt står fast, er malt i
 * samme stil som steinene og trærne, og har hitbokser du kan gå på.
 * (Det hule kjempetreet er et tre, se Trees.ts.)
 */
export class Places {
  readonly group = new THREE.Group();
  /** Colliderne av stein og tre (så fottrinn høres riktige ut). */
  readonly stoneHandles = new Set<number>();
  readonly woodHandles = new Set<number>();
  private readonly boxes: Box[] = [];
  private readonly rounds: { x: number; y: number; z: number; r: number; half: number }[] = [];
  private readonly stone: THREE.BufferGeometry[] = [];
  private readonly wood: THREE.BufferGeometry[] = [];
  private readonly woodDark: THREE.BufferGeometry[] = [];
  private readonly roof: THREE.BufferGeometry[] = [];
  private readonly rng = createRng(WORLD.seed + 77);

  constructor(private readonly groundAt: (x: number, z: number) => number) {
    this.group.name = 'places';
    this.stairs();
    this.well();
    this.bridge();
    this.statue();

    const stoneMat = paintedMaterial({ palette: ROCK_PALETTE, wrap: 0.45, soft: 0.07, shade: 0.45, strokes: 0.35, strokes3d: true, moss: { color: '#6f9c38', amount: 1 } });
    const add = (parts: THREE.BufferGeometry[], material: THREE.Material) => {
      if (!parts.length) return;
      const mesh = new THREE.Mesh(mergeGeometries(parts)!, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      for (const p of parts) p.dispose();
    };
    add(this.stone, stoneMat);
    add(this.wood, MATERIALS.wood);
    add(this.woodDark, MATERIALS.woodDark);
    add(this.roof, MATERIALS.roof);
  }

  /** En grovhugget steinhelle med myke kanter. */
  private slab(w: number, h: number, d: number, at: THREE.Vector3, q = new THREE.Quaternion(), collide = true): void {
    let g: THREE.BufferGeometry = new THREE.BoxGeometry(w, h, d, 3, 2, 3);
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g = mergeVertices(g);
    const pos = g.getAttribute('position');
    const seed = Math.floor(this.rng() * 1000);
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      // Hjørnene rundes av, og flatene bulker litt
      const cx = Math.abs(x) / (w / 2);
      const cy = Math.abs(y) / (h / 2);
      const cz = Math.abs(z) / (d / 2);
      const corner = Math.max(0, cx + cy + cz - 2);
      const k = 1 - corner * 0.16;
      const n = valueNoise2D(x * 2.1 + y * 3, z * 2.1 - y * 2, seed) - 0.5;
      x = x * k + n * w * 0.05;
      y = y * (1 - Math.max(0, cx + cz - 1.2) * 0.12) + n * h * 0.1;
      z = z * k + n * d * 0.05;
      pos.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    g.applyMatrix4(new THREE.Matrix4().compose(at, q, new THREE.Vector3(1, 1, 1)));
    this.stone.push(g.toNonIndexed());
    if (collide) this.boxes.push({ at: at.clone(), half: new THREE.Vector3(w / 2, h / 2, d / 2), q: q.clone(), wood: false });
  }

  /** En planke eller bjelke. */
  private plank(list: THREE.BufferGeometry[], w: number, h: number, d: number, at: THREE.Vector3, q = new THREE.Quaternion(), collide = false): void {
    const g = new THREE.BoxGeometry(w, h, d);
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().compose(at, q, new THREE.Vector3(1, 1, 1)));
    list.push(g.toNonIndexed());
    if (collide) this.boxes.push({ at: at.clone(), half: new THREE.Vector3(w / 2, h / 2, d / 2), q: q.clone(), wood: true });
  }

  private rock(x: number, z: number, r: number, squash = 0.7, lift = 0.1): void {
    const g = boulder(this.rng, r, squash, 2);
    g.rotateY(this.rng() * 6.28);
    g.translate(x, this.groundAt(x, z) + r * lift, z);
    this.stone.push(g.toNonIndexed());
    this.rounds.push({ x, y: this.groundAt(x, z) + r * lift, z, r: r * 0.8, half: r * squash * 0.8 });
  }

  /** Steintrappa: brede heller som følger bakken opp haugen, med kantstein på begge sider. */
  private stairs(): void {
    const s = stairLine();
    const yaw = Math.atan2(s.dx, s.dz);
    const q = new THREE.Quaternion();
    const run = 0.62;
    const count = Math.floor((s.from - s.to) / run);
    for (let k = 0; k <= count; k++) {
      const along = s.to + k * run;
      const side = range(this.rng, -0.07, 0.07);
      const x = s.x + s.dx * along - s.dz * side;
      const z = s.z + s.dz * along + s.dx * side;
      // Toppen av hella ligger litt over bakken i bakkant, så hvert trinn får en kant
      const top = this.groundAt(s.x + s.dx * (along - run * 0.45), s.z + s.dz * (along - run * 0.45)) + 0.03;
      const h = 0.42;
      q.setFromEuler(new THREE.Euler(range(this.rng, -0.02, 0.02), yaw + range(this.rng, -0.05, 0.05), range(this.rng, -0.025, 0.025)));
      this.slab(s.width * range(this.rng, 0.92, 1.06), h, run * 1.12, new THREE.Vector3(x, top - h / 2, z), q);
      // Kantstein
      if (k % 2 === 0) {
        for (const sd of [-1, 1]) {
          const off = sd * (s.width / 2 + range(this.rng, 0.25, 0.45));
          this.rock(s.x + s.dx * along - s.dz * off, s.z + s.dz * along + s.dx * off, range(this.rng, 0.26, 0.46), 0.75);
        }
      }
    }
    // En stor helle foran døra
    const lx = s.x + s.dx * (s.to - 0.75);
    const lz = s.z + s.dz * (s.to - 0.75);
    q.setFromEuler(new THREE.Euler(0, yaw, 0));
    const ly = this.groundAt(lx, lz) + 0.05;
    this.slab(2.3, 0.4, 1.1, new THREE.Vector3(lx, ly - 0.2, lz), q);
  }

  /** Brønnen: en ring av stein, et lite tak på to stolper, og en bøtte i tauet. */
  private well(): void {
    const { x, z } = PLACES.well;
    const y = this.groundAt(x, z);
    const q = new THREE.Quaternion();
    const R = 0.95;
    for (let layer = 0; layer < 3; layer++) {
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = ((i + (layer % 2) * 0.5) / n) * Math.PI * 2;
        q.setFromEuler(new THREE.Euler(0, -a + Math.PI / 2, 0));
        this.slab((2 * Math.PI * R) / n * 1.08, 0.3, 0.36, new THREE.Vector3(x + Math.cos(a) * R, y + 0.1 + layer * 0.27, z + Math.sin(a) * R), q, false);
      }
    }
    this.rounds.push({ x, y: y + 0.45, z, r: R + 0.2, half: 0.5 });
    // Mørkt vann nede i brønnen
    const water = new THREE.Mesh(new THREE.CircleGeometry(R - 0.1, 20).rotateX(-Math.PI / 2), solidPaint('#16323d', { local: false }));
    water.position.set(x, y + 0.3, z);
    this.group.add(water);
    // Stolper, tak og sveiv
    for (const sd of [-1, 1]) this.plank(this.woodDark, 0.13, 2.3, 0.13, new THREE.Vector3(x + sd * (R + 0.08), y + 1.15, z));
    this.plank(this.woodDark, 2.3, 0.1, 0.1, new THREE.Vector3(x, y + 1.62, z));
    for (const sd of [-1, 1]) {
      q.setFromEuler(new THREE.Euler(sd * 0.72, 0, 0));
      this.plank(this.roof, 2.7, 0.07, 1.05, new THREE.Vector3(x, y + 2.45, z + sd * 0.36), q);
    }
    this.plank(this.woodDark, 2.75, 0.09, 0.09, new THREE.Vector3(x, y + 2.8, z));
    // Tau og bøtte
    this.plank(this.wood, 0.025, 0.75, 0.025, new THREE.Vector3(x + 0.15, y + 1.24, z));
    const bucket = new THREE.CylinderGeometry(0.17, 0.13, 0.28, 10);
    bucket.deleteAttribute('uv');
    bucket.translate(x + 0.15, y + 0.78, z);
    this.wood.push(bucket.toNonIndexed());
  }

  /** Brua: en svakt buet trebru med rekkverk, på steiner i hver ende. */
  private bridge(): void {
    const b = PLACES.bridge;
    const [cx, cz] = brookPoint(b.along);
    const [ax, az] = brookPoint(b.along - 1);
    const [bx, bz] = brookPoint(b.along + 1);
    const tl = Math.hypot(bx - ax, bz - az) || 1;
    // Langs bekken (t) og tvers over (n)
    const tx = (bx - ax) / tl;
    const tz = (bz - az) / tl;
    const nx = -tz;
    const nz = tx;
    const yaw = Math.atan2(nx, nz);
    const half = b.length / 2;
    const yA = this.groundAt(cx - nx * half, cz - nz * half) + 0.06;
    const yB = this.groundAt(cx + nx * half, cz + nz * half) + 0.06;
    const deckY = (u: number) => yA + (yB - yA) * (u * 0.5 + 0.5) + 0.5 * (1 - u * u);
    const q = new THREE.Quaternion();
    const planks = 18;
    const step = b.length / planks;
    for (let i = 0; i < planks; i++) {
      const u = ((i + 0.5) / planks) * 2 - 1;
      const slope = Math.atan2(deckY(u + 0.02) - deckY(u - 0.02), 0.02 * b.length);
      q.setFromEuler(new THREE.Euler(-slope, yaw, 0, 'YXZ'));
      const at = new THREE.Vector3(cx + nx * u * half, deckY(u), cz + nz * u * half);
      this.plank(i % 3 === 1 ? this.woodDark : this.wood, b.width + range(this.rng, -0.08, 0.08), 0.09, step * 0.94, at, q, true);
      // Bærebjelker under
      for (const sd of [-1, 1]) {
        const off = sd * (b.width / 2 - 0.3);
        this.plank(this.woodDark, 0.16, 0.2, step * 1.03, new THREE.Vector3(at.x + tx * off, at.y - 0.14, at.z + tz * off), q);
      }
    }
    // Rekkverk: stolper og en håndlist på hver side
    const posts = 5;
    for (const sd of [-1, 1]) {
      const off = sd * (b.width / 2 - 0.08);
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i < posts; i++) {
        const u = (i / (posts - 1)) * 1.84 - 0.92;
        const base = new THREE.Vector3(cx + nx * u * half + tx * off, deckY(u), cz + nz * u * half + tz * off);
        q.setFromEuler(new THREE.Euler(0, yaw, 0));
        this.plank(this.woodDark, 0.11, 1.0, 0.11, base.clone().setY(base.y + 0.45), q);
        const top = base.clone().setY(base.y + 0.9);
        if (prev) {
          const mid = prev.clone().add(top).multiplyScalar(0.5);
          const len = prev.distanceTo(top);
          const slope = Math.asin((top.y - prev.y) / len);
          q.setFromEuler(new THREE.Euler(-slope, yaw, 0, 'YXZ'));
          this.plank(this.wood, 0.09, 0.09, len + 0.12, mid, q);
          this.plank(this.wood, 0.06, 0.06, len, mid.clone().setY(mid.y - 0.42), q);
          // Usynlig vegg så du ikke faller av brua
          this.boxes.push({ at: mid.clone().setY(mid.y - 0.35), half: new THREE.Vector3(0.06, 0.6, len / 2), q: q.clone(), wood: true });
        }
        prev = top;
      }
    }
    // Steiner som brua hviler på
    for (const e of [-1, 1]) {
      for (const sd of [-1, 1]) {
        const off = sd * (b.width / 2 + 0.2);
        this.rock(cx + nx * e * (half + 0.1) + tx * off, cz + nz * e * (half + 0.1) + tz * off, range(this.rng, 0.5, 0.75), 0.7);
      }
    }
  }

  /** Uglestatuen: en gammel, mosegrodd ugle av stein på en sokkel. */
  private statue(): void {
    const { x, z } = PLACES.statue;
    const y = this.groundAt(x, z);
    // Vender mot stien
    const yaw = Math.atan2(-34 - x, 28 - z + 6);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    this.slab(1.9, 0.4, 1.9, new THREE.Vector3(x, y + 0.12, z), q, false);
    this.slab(1.45, 0.5, 1.45, new THREE.Vector3(x, y + 0.52, z), q, false);
    this.rounds.push({ x, y: y + 1.2, z, r: 0.95, half: 1.3 });
    const parts: THREE.BufferGeometry[] = [];
    const ball = (r: number, sx: number, sy: number, sz: number, px: number, py: number, pz: number, rot?: THREE.Euler) => {
      let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, 3);
      g.deleteAttribute('uv');
      g.deleteAttribute('normal');
      g = mergeVertices(g);
      g.scale(sx, sy, sz);
      if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot));
      g.translate(px, py, pz);
      g.computeVertexNormals();
      parts.push(g.toNonIndexed());
    };
    // Kropp, hode, vinger, øyne, nebb, ørefjær og føtter
    ball(0.62, 1, 1.25, 0.92, 0, 1.5, 0);
    ball(0.52, 1.08, 0.88, 0.95, 0, 2.38, 0.04);
    for (const sd of [-1, 1]) {
      ball(0.5, 0.3, 1.15, 0.8, sd * 0.56, 1.5, -0.04, new THREE.Euler(0, 0, sd * 0.12));
      ball(0.19, 1, 1, 0.45, sd * 0.22, 2.44, 0.44);
      ball(0.085, 1, 1, 0.6, sd * 0.22, 2.44, 0.52);
      ball(0.14, 0.7, 1.9, 0.7, sd * 0.36, 2.86, -0.02, new THREE.Euler(0, 0, -sd * 0.35));
      ball(0.16, 1, 0.6, 1.5, sd * 0.24, 0.82, 0.36);
    }
    ball(0.09, 0.8, 1.3, 1.2, 0, 2.28, 0.52, new THREE.Euler(0.5, 0, 0));
    const owl = mergeGeometries(parts)!;
    owl.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1.15, 1.15, 1.15)));
    this.stone.push(owl);
    for (const p of parts) p.dispose();
    // Noen steiner rundt sokkelen
    for (let i = 0; i < 5; i++) {
      const a = this.rng() * 6.28;
      const r = range(this.rng, 1.5, 2.6);
      this.rock(x + Math.cos(a) * r, z + Math.sin(a) * r, range(this.rng, 0.25, 0.5), 0.7);
    }
  }

  createColliders(world: RAPIER.World, R: typeof RAPIER): void {
    for (const b of this.boxes) {
      const c = world.createCollider(R.ColliderDesc.cuboid(b.half.x, b.half.y, b.half.z).setTranslation(b.at.x, b.at.y, b.at.z).setRotation(b.q));
      (b.wood ? this.woodHandles : this.stoneHandles).add(c.handle);
    }
    for (const r of this.rounds) {
      const c = world.createCollider(R.ColliderDesc.cylinder(r.half, r.r).setTranslation(r.x, r.y, r.z));
      this.stoneHandles.add(c.handle);
    }
  }
}
