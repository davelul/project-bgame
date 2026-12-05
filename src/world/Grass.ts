import * as THREE from 'three';
import { createRng, pick, range, valueNoise2D } from '../core/random';
import { paintedMaterial, type PaintPalette } from './painted/paint';
import { BROOK, isInBuilding, nearestOnLine, onStairs, PATH, PLACES, WORLD } from './layout';
import type { Terrain } from './Terrain';
import { isInGorge, isInPond } from './terrainHeight';

/**
 * Gress og blomster som instanser (tusenvis tegnes med ett kall), malt i
 * samme stil som trærne. Vinden kommer fra de felles `paintUniforms`.
 */
/**
 * Et tilfeldig sted for gress: mest i den store lysningen (innenfor `r`),
 * men også i ruinlysningen og langs stien og bekken. `home` er andelen
 * i den store lysningen. Stedene blandes, så lavere gresstetthet tynner
 * ut alle stedene likt.
 */
function spot(rng: () => number, r: number, home: number): [number, number] {
  const u = rng();
  if (u < home) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * r;
    return [Math.cos(a) * d, Math.sin(a) * d];
  }
  if (u < home + (1 - home) * 0.65) {
    const g = WORLD.ruinGlade;
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * g.radius * 1.4;
    return [g.x + Math.cos(a) * d, g.z + Math.sin(a) * d];
  }
  // Langs stien eller bekken, et stykke ut fra midten
  const line = rng() < 0.5 ? PATH.points : BROOK.points;
  const i = Math.floor(rng() * (line.length - 1));
  const k = rng();
  const [ax, az] = line[i]!;
  const [bx, bz] = line[i + 1]!;
  const off = (rng() < 0.5 ? -1 : 1) * range(rng, 1.4, 4);
  const len = Math.hypot(bx - ax, bz - az) || 1;
  return [ax + (bx - ax) * k + (-(bz - az) / len) * off, az + (bz - az) * k + ((bx - ax) / len) * off];
}

/** I bekken eller midt på stien? Der vokser det ikke gress. */
function inWater(x: number, z: number): boolean {
  return isInGorge(x, z, 0.3) || nearestOnLine(x, z, BROOK.points).d < BROOK.width * 0.9 || nearestOnLine(x, z, PATH.points).d < PATH.width * 0.45;
}

/** Brukes ikke til fargene (de kommer fra hver tust), men materialet trenger en palett. */
const GRASS_PALETTE: PaintPalette = { shadow: '#2a5a3a', mid: '#4f9a45', light: '#78c850', highlight: '#b6e06a' };
/** Antall gresstuster (fire strå i hver) og blomster på høyeste grafikkvalg. */
const TUFTS = 90000;
const FLOWERS = 3200;
/** Så mange av blomstene står i hagen rundt huset. */
const GARDEN = 0.2;
/** Herfra og utover tar gresset i rutene over for gresset i lysningen (m fra midten). */
const FIELD_START = 41;

/**
 * Én gresstust = fire myke strå som står litt på skrå ut fra midten.
 * Hvert strå er bredt nederst og spisst øverst, med ledd så det kan bøye seg.
 */
export function grassTuft(rng: () => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const bladeAttr: number[] = [];
  const idx: number[] = [];
  const BLADES = 4;
  for (let b = 0; b < BLADES; b++) {
    const a = (b / BLADES) * Math.PI * 2 + rng() * 0.8;
    const ox = Math.cos(a) * 0.06;
    const oz = Math.sin(a) * 0.06;
    const face = a + Math.PI / 2 + range(rng, -0.6, 0.6);
    const lean = range(rng, 0.1, 0.32);
    const tall = range(rng, 0.7, 1);
    const w = range(rng, 0.036, 0.05);
    const rand = rng();
    const base = pos.length / 3;
    for (const [side, y] of [[-1, 0], [1, 0], [-0.75, 0.45], [0.75, 0.45], [-0.4, 0.8], [0.4, 0.8], [0, 1]] as const) {
      const out = y * y * lean;
      pos.push(ox + Math.cos(face) * side * w + Math.cos(a) * out, y * tall, oz + Math.sin(face) * side * w + Math.sin(a) * out);
      bladeAttr.push(y, rand, 1);
    }
    for (const k of [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]) idx.push(base + k);
  }
  const tuft = new THREE.BufferGeometry();
  tuft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tuft.setAttribute('aBlade', new THREE.Float32BufferAttribute(bladeAttr, 3));
  tuft.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  tuft.setIndex(idx);
  return tuft;
}

/** Materialet til gresset: fargen kommer fra hver tust, og vinden fra `paintUniforms`. */
export function grassMaterial(): THREE.MeshLambertMaterial {
  return paintedMaterial({ palette: GRASS_PALETTE, fromColor: true, wind: 'grass', upNormal: true, wrap: 0.3, soft: 0.1, translucency: 0.25, shade: 0.5 }, { side: THREE.DoubleSide });
}

export class Grass {
  readonly group = new THREE.Group();
  private readonly meshes: { mesh: THREE.InstancedMesh; full: number }[] = [];
  /** Gress og blomster som kan brenne (se fire/Wildfire.ts). */
  readonly burnables: THREE.InstancedMesh[] = [];
  /** Gresset i lysningen (og langs stien/bekken), delt i ruter som kan skjules og tynnes på avstand. */
  private readonly clearing: { mesh: THREE.InstancedMesh; full: number; cx: number; cz: number; radius: number }[] = [];
  /** Gresset utenfor lysningen, rute for rute. */
  private readonly field: { mesh: THREE.InstancedMesh; full: number; cx: number; cz: number; radius: number }[] = [];
  private density = 1;

  constructor(terrain: Terrain, density = 1) {
    const rng = createRng(WORLD.seed + 3);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();

    const tuft = grassTuft(rng);

    // Fargen kommer fra hver tust (samme som bakken under), så gresset glir
    // over i bakken og brannen kan svi det ved å endre fargen.
    // Delt i ruter så gress bak kamera og langt unna ikke tegnes, og skogbrann bare
    // laster opp rutene som faktisk brenner.
    const grassMat = grassMaterial();
    const count = Math.floor(TUFTS * density);
    const CLEAR_SECTOR = 20;
    const clearBuckets = new Map<string, { mats: number[]; cols: number[] }>();
    let i = 0;
    while (i < count) {
      const [x, z] = spot(rng, 42, 0.8);
      if (isInPond(x, z, 0.3) || isInBuilding(x, z, 0.05) || inWater(x, z) || onStairs(x, z, -0.1)) continue;
      const y = terrain.heightAt(x, z);
      p.set(x, y - 0.02, z);
      e.set(range(rng, -0.12, 0.12), rng() * Math.PI * 2, range(rng, -0.12, 0.12));
      q.setFromEuler(e);
      // Lavt og mykt, med høyere tuer her og der
      const high = valueNoise2D(x * 0.25, z * 0.25, 9);
      const h = range(rng, 0.2, 0.34) * (0.75 + high * 0.9);
      const k = range(rng, 0.85, 1.35);
      s.set(k, h, k);
      m.compose(p, q, s);
      terrain.colorAt(x, z, y, c).offsetHSL(range(rng, -0.012, 0.012), 0, range(rng, -0.05, 0.02));
      const key = `${Math.floor(x / CLEAR_SECTOR)},${Math.floor(z / CLEAR_SECTOR)}`;
      let bucket = clearBuckets.get(key);
      if (!bucket) clearBuckets.set(key, (bucket = { mats: [], cols: [] }));
      const me = m.elements;
      for (let j = 0; j < 16; j++) bucket.mats.push(me[j]!);
      bucket.cols.push(c.r, c.g, c.b);
      i++;
    }
    for (const bucket of clearBuckets.values()) {
      const n = bucket.cols.length / 3;
      const mesh = new THREE.InstancedMesh(tuft, grassMat, n);
      (mesh.instanceMatrix.array as Float32Array).set(bucket.mats);
      mesh.setColorAt(0, c);
      (mesh.instanceColor!.array as Float32Array).set(bucket.cols);
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      const bs = mesh.boundingSphere!;
      this.clearing.push({ mesh, full: n, cx: bs.center.x, cz: bs.center.z, radius: bs.radius });
      this.burnables.push(mesh);
      this.group.add(mesh);
    }

    // Resten av kartet: gress helt ut til åsene, delt i ruter som tegnes hver for seg.
    // Tettest inn mot lysningen (så du ikke ser en kant), glisnere inne i skogen.
    const R = WORLD.playRadius + 12;
    const CELL = 0.28;
    const SECTOR = 32;
    const lists = new Map<string, number[]>();
    for (let gz = -R; gz < R; gz += CELL) {
      for (let gx = -R; gx < R; gx += CELL) {
        const r = Math.hypot(gx, gz);
        if (r < FIELD_START || r > R) continue;
        const t = Math.min(1, Math.max(0, (r - FIELD_START) / 33));
        const keep = (1 - t * t * (3 - 2 * t) * 0.6) * (r > WORLD.rimStart ? 0.6 : 1);
        if (rng() > keep) continue;
        const x = gx + rng() * CELL;
        const z = gz + rng() * CELL;
        if (isInPond(x, z, 0.3) || isInBuilding(x, z, 0.05) || inWater(x, z) || onStairs(x, z, -0.1)) continue;
        const key = `${Math.floor(x / SECTOR)},${Math.floor(z / SECTOR)}`;
        let list = lists.get(key);
        if (!list) lists.set(key, (list = []));
        list.push(x, z);
      }
    }
    for (const list of lists.values()) {
      const n = list.length / 2;
      // Stokket rekkefølge, så vi kan tegne en andel av tustene langt unna uten at det blir hull
      for (let k = n - 1; k > 0; k--) {
        const j = Math.floor(rng() * (k + 1));
        for (const o of [0, 1]) {
          const tmp = list[k * 2 + o]!;
          list[k * 2 + o] = list[j * 2 + o]!;
          list[j * 2 + o] = tmp;
        }
      }
      const mesh = new THREE.InstancedMesh(tuft, grassMat, n);
      for (let k = 0; k < n; k++) {
        const x = list[k * 2]!;
        const z = list[k * 2 + 1]!;
        p.set(x, terrain.heightAt(x, z) - 0.02, z);
        e.set(range(rng, -0.12, 0.12), rng() * Math.PI * 2, range(rng, -0.12, 0.12));
        q.setFromEuler(e);
        const high = valueNoise2D(x * 0.25, z * 0.25, 9);
        const h = range(rng, 0.2, 0.34) * (0.75 + high * 0.9);
        const w = range(rng, 0.95, 1.5);
        s.set(w, h, w);
        mesh.setMatrixAt(k, m.compose(p, q, s));
        mesh.setColorAt(k, terrain.vertexColor(x, z, c).offsetHSL(range(rng, -0.012, 0.012), 0, range(rng, -0.05, 0.02)));
      }
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      const bs = mesh.boundingSphere!;
      this.field.push({ mesh, full: n, cx: bs.center.x, cz: bs.center.z, radius: bs.radius });
      this.group.add(mesh);
    }

    // Blomster: fem kronblader rundt en liten midte, på en tynn stilk
    const petals: number[] = [];
    const petalBlade: number[] = [];
    const petalIdx: number[] = [];
    const HEAD = 0.3;
    const centre = petals.length / 3;
    petals.push(0, HEAD + 0.012, 0);
    petalBlade.push(1, 0.5, 0.7);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const l = (a - 0.42);
      const r = (a + 0.42);
      const base = petals.length / 3;
      petals.push(Math.cos(l) * 0.075, HEAD + 0.03, Math.sin(l) * 0.075, Math.cos(r) * 0.075, HEAD + 0.03, Math.sin(r) * 0.075, Math.cos(a) * 0.14, HEAD + 0.055, Math.sin(a) * 0.14);
      for (let v = 0; v < 3; v++) petalBlade.push(1, 0.5, 0.7);
      petalIdx.push(centre, base + 1, base, base, base + 1, base + 2);
    }
    const flowerGeo = new THREE.BufferGeometry();
    flowerGeo.setAttribute('position', new THREE.Float32BufferAttribute(petals, 3));
    flowerGeo.setAttribute('aBlade', new THREE.Float32BufferAttribute(petalBlade, 3));
    flowerGeo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(petals.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    flowerGeo.setIndex(petalIdx);
    const stem = new THREE.BufferGeometry();
    stem.setAttribute('position', new THREE.Float32BufferAttribute([-0.008, 0, 0, 0.008, 0, 0, 0.008, HEAD + 0.02, 0, -0.008, HEAD + 0.02, 0, 0, 0, -0.008, 0, 0, 0.008, 0, HEAD + 0.02, 0.008, 0, HEAD + 0.02, -0.008], 3));
    stem.setAttribute('aBlade', new THREE.Float32BufferAttribute([0, 0.5, 0.7, 0, 0.5, 0.7, 1, 0.5, 0.7, 1, 0.5, 0.7, 0, 0.5, 0.7, 0, 0.5, 0.7, 1, 0.5, 0.7, 1, 0.5, 0.7], 3));
    stem.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(24).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    stem.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    // Kronbladene er lyse hele veien (ikke mørke ved «rota» som gresset)
    const flowerMat = paintedMaterial({ palette: GRASS_PALETTE, fromColor: true, wind: 'grass', upNormal: true, wrap: 1, soft: 0.1, shade: 0.7, flatBlade: true }, { side: THREE.DoubleSide });
    const stemMat = paintedMaterial({ palette: GRASS_PALETTE, fromColor: true, wind: 'grass', upNormal: true, wrap: 0.3, soft: 0.1, shade: 0.5 }, { side: THREE.DoubleSide });
    const fCount = Math.floor(FLOWERS * density);
    const heads = new THREE.InstancedMesh(flowerGeo, flowerMat, fCount);
    const stems = new THREE.InstancedMesh(stem, stemMat, fCount);
    const colours = ['#ff7eb6', '#ffd34d', '#ffffff', '#8fb4ff', '#c38cff', '#ff9d5c', '#ff5d6c', '#fff3a8'];
    i = 0;
    while (i < fCount) {
      // Blomster i klynger med samme farge, som i en eng
      let [cx, cz] = spot(rng, 38, 0.7);
      const colour = pick(rng, colours);
      const cluster = 5 + Math.floor(rng() * 14);
      let spread = range(rng, 0.8, 2.4);
      if (i < fCount * GARDEN) {
        // Hagen: tette bed inntil veggene og nedover haugen
        const a = rng() * Math.PI * 2;
        const r = range(rng, 3.2, PLACES.knoll.foot);
        cx = PLACES.knoll.x + Math.cos(a) * r;
        cz = PLACES.knoll.z + Math.sin(a) * r;
        spread = range(rng, 0.5, 1.1);
      }
      for (let k = 0; k < cluster && i < fCount; k++) {
        const x = cx + range(rng, -spread, spread);
        const z = cz + range(rng, -spread, spread);
        if (isInPond(x, z, 0.6) || isInBuilding(x, z, 0.3) || inWater(x, z) || onStairs(x, z)) continue;
        p.set(x, terrain.heightAt(x, z) - 0.02, z);
        e.set(range(rng, -0.2, 0.2), rng() * Math.PI * 2, range(rng, -0.2, 0.2));
        q.setFromEuler(e);
        const sc = range(rng, 0.8, 1.5);
        s.set(sc, sc * range(rng, 0.9, 1.5), sc);
        m.compose(p, q, s);
        heads.setMatrixAt(i, m);
        stems.setMatrixAt(i, m);
        heads.setColorAt(i, c.set(colour).offsetHSL(0, 0, range(rng, -0.04, 0.04)));
        stems.setColorAt(i, c.set('#5aa843'));
        i++;
      }
    }
    heads.userData.flower = true;
    stems.userData.flower = true;
    heads.frustumCulled = false;
    stems.frustumCulled = false;
    this.group.add(heads, stems);
    this.group.name = 'grass';
    this.meshes.push({ mesh: heads, full: fCount }, { mesh: stems, full: fCount });
    this.burnables.push(heads, stems);
  }

  /** Antall gresstuster i hele kartet (på høyeste grafikkvalg). */
  get tuftCount(): number {
    let n = 0;
    for (const f of this.clearing) n += f.full;
    for (const f of this.field) n += f.full;
    return n;
  }

  /**
   * Skjuler gressruter som tåka har gjemt, og tegner færre tuster i rutene
   * langt unna (der ser du ikke forskjell).
   */
  cull(x: number, z: number, far: number): void {
    for (const list of [this.clearing, this.field]) {
      for (const f of list) {
        const d = Math.hypot(f.cx - x, f.cz - z) - f.radius;
        f.mesh.visible = d < far;
        const k = Math.min(1, Math.max(0, (d - 22) / 63));
        f.mesh.count = Math.floor(f.full * this.density * (1 - k * 0.78));
      }
    }
  }

  /**
   * Bakken har fått ny form (krater): gresset utenfor lysningen følger
   * bakken innenfor `reach`, og i skåla (`clear`) er det blåst bort.
   * Gresset i lysningen tar brannen seg av (se fire/Wildfire.ts).
   */
  reshape(x: number, z: number, clear: number, reach: number, heightAt: (x: number, z: number) => number): void {
    const m = new THREE.Matrix4();
    for (const f of this.field) {
      if (Math.hypot(f.cx - x, f.cz - z) > reach + f.radius) continue;
      const arr = f.mesh.instanceMatrix.array;
      let dirty = false;
      for (let i = 0; i < f.full; i++) {
        const px = arr[i * 16 + 12]!;
        const pz = arr[i * 16 + 14]!;
        const d = Math.hypot(px - x, pz - z);
        if (d > reach) continue;
        if (d < clear) f.mesh.setMatrixAt(i, m.makeScale(0, 0, 0).setPosition(px, heightAt(px, pz), pz));
        else arr[i * 16 + 13] = heightAt(px, pz) - 0.02;
        dirty = true;
      }
      if (dirty) f.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Viser bare en andel (0–1) av gresset og blomstene, for bedre ytelse. */
  setDensity(fraction: number): void {
    this.density = Math.min(1, Math.max(0, fraction));
    for (const { mesh, full } of this.meshes) mesh.count = Math.floor(full * this.density);
    for (const f of this.clearing) f.mesh.count = Math.floor(f.full * this.density);
    for (const f of this.field) f.mesh.count = Math.floor(f.full * this.density);
  }
}
