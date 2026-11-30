import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { solidPaint } from './painted/paint';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range } from '../core/random';
import { PATH, WORLD } from './layout';
import type { Terrain } from './Terrain';

/**
 * Den gamle ruinen i ruinlysningen: en ring av høye, mosegrodde
 * bautasteiner med blå runer som gløder svakt, restene av et rundt
 * tårn i midten, en steinport mot stien og løse blokker som har ramlet
 * ned. Alt er stein, med fysikk, så du kan klatre og stå på det.
 */
interface Block {
  /** Midten, størrelsen og dreiningen til blokken. */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  q: THREE.Quaternion;
}

const STONE = ['#a7adb8', '#9aa1ad', '#b3b5b0', '#8f96a3'];
const MOSS = new THREE.Color('#5fae55');

export class Ruin {
  readonly group = new THREE.Group();
  private readonly blocks: Block[] = [];
  readonly colliderHandles: number[] = [];
  private readonly runeMat: THREE.MeshStandardMaterial;
  private readonly rng = createRng(WORLD.seed + 41);

  constructor(private readonly terrain: Terrain) {
    const g = WORLD.ruinGlade;
    const rng = this.rng;
    // Porten og døråpningen vender mot der stien kommer inn
    const end = PATH.points[PATH.points.length - 1]!;
    const toPath = Math.atan2(end[1] - g.z, end[0] - g.x);
    const parts: THREE.BufferGeometry[] = [];
    const runes: THREE.BufferGeometry[] = [];

    // Bautasteiner i ring. Én har veltet, en annen heller.
    const ring = 9;
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2 + 0.3;
      const r = 8.2;
      const x = g.x + Math.cos(a) * r;
      const z = g.z + Math.sin(a) * r;
      const h = range(rng, 2.2, 3.3);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + Math.PI / 2, 0));
      if (i === 4) {
        // Veltet: ligger på bakken
        const fallen = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.08, -a + 0.4, 0, 'YXZ'));
        this.add(parts, x, z, 0.9, h, 0.6, fallen, 0.3, true);
        continue;
      }
      if (i === 7) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, 0, 0.12)));
      const b = this.add(parts, x, z, 0.95, h, 0.62, q, h / 2 - 0.25, true);
      // En glødende rune midt på steinen, på siden mot midten
      const rune = runeGeometry(rng);
      rune.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(0, 0.15, 0.32), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
      rune.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(b.x, b.y, b.z), q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0))), new THREE.Vector3(1, 1, 1)));
      runes.push(rune);
    }

    // Restene av et rundt tårn: steinringer som er brutt ned ujevnt, med en åpning
    const courses = 6;
    for (let c = 0; c < courses; c++) {
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (c % 2) * (Math.PI / n);
        // Døråpningen mot stien
        if (Math.abs(Math.atan2(Math.sin(a - toPath), Math.cos(a - toPath))) < 0.42 && c < 4) continue;
        // Høyest på baksiden, nesten borte foran
        const keep = 0.5 - 0.5 * Math.cos(a - toPath - 0.6);
        if (c / courses > keep * 1.05 + range(rng, -0.12, 0.12)) continue;
        const r = 3.1;
        const x = g.x + Math.cos(a) * r;
        const z = g.z + Math.sin(a) * r;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(range(rng, -0.03, 0.03), -a + range(rng, -0.05, 0.05), range(rng, -0.03, 0.03)));
        this.add(parts, x, z, 0.6, 0.5, 1.45, q, 0.25 + c * 0.5, c === courses - 1 || rng() < 0.25);
      }
    }

    // Porten mot stien: to søyler og en tung bjelke over
    const ga = toPath;
    const gx = g.x + Math.cos(ga) * 11.5;
    const gz = g.z + Math.sin(ga) * 11.5;
    const across = new THREE.Vector3(-Math.sin(ga), 0, Math.cos(ga));
    const gq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -ga, 0));
    for (const side of [-1, 1]) {
      this.add(parts, gx + across.x * side * 1.5, gz + across.z * side * 1.5, 0.7, 3.2, 0.7, gq, 1.4, false);
    }
    this.add(parts, gx, gz, 0.75, 0.6, 4.1, gq, 3.3, true);

    // Løse blokker som har ramlet ned
    for (let i = 0; i < 9; i++) {
      const a = range(rng, 0, Math.PI * 2);
      const r = range(rng, 4.2, 7);
      const x = g.x + Math.cos(a) * r;
      const z = g.z + Math.sin(a) * r;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(range(rng, -0.3, 0.3), range(rng, 0, 6), range(rng, -0.3, 0.3)));
      this.add(parts, x, z, range(rng, 0.5, 0.8), range(rng, 0.4, 0.55), range(rng, 0.9, 1.5), q, 0.1, rng() < 0.6);
    }

    const stoneMat = solidPaint('#ffffff', { local: false, strokes: 0.4, strokes3d: true, moss: { color: '#6f9c38', amount: 0.8 } }, { vertexColors: true });
    const merged = mergeGeometries(parts)!;
    merged.computeVertexNormals();
    const mesh = new THREE.Mesh(merged, stoneMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    for (const p of parts) p.dispose();

    this.runeMat = new THREE.MeshStandardMaterial({ color: '#8fe8ff', emissive: '#5fd8ff', emissiveIntensity: 1.2, roughness: 0.4, side: THREE.DoubleSide });
    const runeMesh = new THREE.Mesh(mergeGeometries(runes)!, this.runeMat);
    this.group.add(runeMesh);
    this.group.name = 'ruin';
  }

  /**
   * En steinblokk med midten `lift` meter over bakken. Grovhugget: hjørnene
   * er dyttet litt hit og dit. `mossy` gir mose på toppen.
   */
  private add(parts: THREE.BufferGeometry[], x: number, z: number, w: number, h: number, d: number, q: THREE.Quaternion, lift: number, mossy: boolean): Block {
    const rng = this.rng;
    const y = this.terrain.heightAt(x, z) + lift;
    let geo: THREE.BufferGeometry = new THREE.BoxGeometry(w, h, d, 1, 2, 1);
    geo = geo.toNonIndexed();
    const pos = geo.getAttribute('position');
    const seen = new Map<string, number[]>();
    for (let i = 0; i < pos.count; i++) {
      const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
      let off = seen.get(key);
      if (!off) seen.set(key, (off = [range(rng, -1, 1) * w * 0.07, range(rng, -1, 1) * h * 0.04, range(rng, -1, 1) * d * 0.07]));
      pos.setXYZ(i, pos.getX(i) + off[0]!, pos.getY(i) + off[1]!, pos.getZ(i) + off[2]!);
    }
    geo.computeVertexNormals();
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const base = new THREE.Color(STONE[Math.floor(rng() * STONE.length)]!);
    const normal = geo.getAttribute('normal');
    for (let i = 0; i < pos.count; i += 3) {
      c.copy(base).offsetHSL(0, 0, range(rng, -0.05, 0.05));
      // Mose på toppen, og litt nederst der det er fuktig
      if (mossy && normal.getY(i) > 0.6) c.lerp(MOSS, 0.85);
      else if (pos.getY(i) < -h * 0.3) c.lerp(MOSS, 0.25);
      for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.deleteAttribute('uv');
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)));
    parts.push(geo);
    const b: Block = { x, y, z, w, h, d, q };
    this.blocks.push(b);
    return b;
  }

  createColliders(world: RAPIER.World, R: typeof RAPIER): void {
    for (const b of this.blocks) {
      const c = world.createCollider(R.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2).setTranslation(b.x, b.y, b.z).setRotation(b.q));
      this.colliderHandles.push(c.handle);
    }
  }

  /** Runene pulserer sakte. */
  update(time: number): void {
    this.runeMat.emissiveIntensity = 0.9 + Math.sin(time * 1.3) * 0.35;
  }
}

/** En enkel rune av noen få streker (flate firkanter). */
function runeGeometry(rng: () => number): THREE.BufferGeometry {
  const strokes: THREE.BufferGeometry[] = [];
  const stroke = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const g = new THREE.PlaneGeometry(0.07, len);
    g.rotateZ(Math.atan2(x0 - x1, y1 - y0));
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
    strokes.push(g);
  };
  // En loddrett stav og to til tre skrå greiner
  stroke(0, -0.35, 0, 0.35);
  const n = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < n; i++) {
    const y = range(rng, -0.25, 0.3);
    const side = rng() < 0.5 ? -1 : 1;
    stroke(0, y, side * range(rng, 0.15, 0.24), y + range(rng, -0.2, 0.2));
  }
  const g = mergeGeometries(strokes)!;
  for (const s of strokes) s.dispose();
  return g;
}
