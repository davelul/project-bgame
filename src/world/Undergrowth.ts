import * as THREE from 'three';
import { createRng, pick, range } from '../core/random';
import { paintedMaterial, type PaintPalette } from './painted/paint';
import { buildLeafClump, GREEN_PALETTES } from './painted/PaintedTree';
import { TreeLeaves } from './painted/TreeLeaves';
import { isInBuilding, isOpenGround, WORLD } from './layout';
import type { Terrain } from './Terrain';
import { isInGorge, isInPond } from './terrainHeight';

/**
 * Smått som vokser på skogbunnen i den store skogen: bregner som vaier,
 * runde busker og små klynger med sopp. Alt er instanser, så tusenvis av
 * planter tegnes med noen få kall. De har ingen fysikk, du går gjennom dem.
 */
/** Brukes ikke til fargene (de kommer fra hver plante), men materialet trenger en palett. */
const PLANT_PALETTE: PaintPalette = { shadow: '#2a5a3a', mid: '#4f9a45', light: '#78c850', highlight: '#b6e06a' };

export class Undergrowth {
  readonly group = new THREE.Group();
  private readonly meshes: { mesh: THREE.InstancedMesh; full: number }[] = [];

  /** Buskene: løvdotter som tegnes samlet, rute for rute. */
  readonly bushes: TreeLeaves;

  constructor(terrain: Terrain) {
    const rng = createRng(WORLD.seed + 51);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    const UP = new THREE.Vector3(0, 1, 0);

    /** Et tilfeldig sted på skogbunnen (ikke i lysningen, bekken, på stien eller i åsene). */
    const spot = (min = WORLD.clearing.radius + 3, max = WORLD.playRadius - 4): [number, number] | null => {
      for (let t = 0; t < 20; t++) {
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(range(rng, min * min, max * max));
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (isInPond(x, z, 2) || isInBuilding(x, z, 2) || isOpenGround(x, z, 0.6) || isInGorge(x, z, 1.5)) continue;
        return [x, z];
      }
      return null;
    };
    const place = (mesh: THREE.InstancedMesh, count: number, colors: string[], size: [number, number], at?: () => [number, number] | null) => {
      let i = 0;
      let tries = 0;
      while (i < count && tries++ < count * 4) {
        const xz = (at ?? spot)();
        if (!xz) continue;
        const [x, z] = xz;
        p.set(x, terrain.heightAt(x, z) - 0.04, z);
        q.setFromAxisAngle(UP, rng() * Math.PI * 2);
        const k = range(rng, size[0], size[1]);
        s.set(k, k * range(rng, 0.85, 1.15), k);
        mesh.setMatrixAt(i, m.compose(p, q, s));
        mesh.setColorAt(i, c.set(pick(rng, colors)).offsetHSL(0, range(rng, -0.04, 0.04), range(rng, -0.05, 0.05)));
        i++;
      }
      mesh.count = i;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.meshes.push({ mesh, full: i });
    };

    // Bregner: buede blader som brer seg ut fra midten og vaier i vinden
    const fp: number[] = [];
    const fb: number[] = [];
    const fi: number[] = [];
    const FRONDS = 8;
    for (let f = 0; f < FRONDS; f++) {
      const a = (f / FRONDS) * Math.PI * 2 + rng() * 0.5;
      const len = range(rng, 0.75, 1.1);
      const rise = range(rng, 0.5, 0.8);
      const rand = rng();
      const base = fp.length / 3;
      const SEG = 5;
      for (let k = 0; k <= SEG; k++) {
        const t = k / SEG;
        // Bladet stiger først og bøyer seg så utover og ned i tuppen
        const out = t * len;
        const up = Math.sin(t * 2.2) * rise * 0.6;
        const w = 0.16 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) + 0.01;
        for (const side of [-1, 1]) {
          fp.push(Math.cos(a) * out - Math.sin(a) * side * w, up, Math.sin(a) * out + Math.cos(a) * side * w);
          fb.push(0.25 + t * 0.75, rand, 0.5);
        }
        if (k < SEG) {
          const v = base + k * 2;
          fi.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        }
      }
    }
    const fernGeo = new THREE.BufferGeometry();
    fernGeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    fernGeo.setAttribute('aBlade', new THREE.Float32BufferAttribute(fb, 3));
    fernGeo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(fp.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    fernGeo.setIndex(fi);
    const fernMat = paintedMaterial({ palette: PLANT_PALETTE, fromColor: true, wind: 'grass', upNormal: true, wrap: 0.3, soft: 0.1, translucency: 0.3, shade: 0.45 }, { side: THREE.DoubleSide });
    place(new THREE.InstancedMesh(fernGeo, fernMat, 1400), 1400, ['#3f8f45', '#4fa64e', '#5bb858', '#357d48'], [0.7, 1.3]);

    // Busker: små klaser av løvdotter, malt som trekronene
    const clumps = [0, 1, 2, 3, 4, 5].map((v) => {
      const cl = [{ x: 0, y: 0.5, z: 0, r: 0.62 }];
      const n = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) {
        const a = rng() * Math.PI * 2;
        const r = range(rng, 0.36, 0.5);
        cl.push({ x: Math.cos(a) * 0.5, y: range(rng, 0.28, 0.5), z: Math.sin(a) * 0.5, r });
      }
      return buildLeafClump(cl, 500 + v, 0.6);
    });
    const BUSHES = 320;
    this.bushes = new TreeLeaves(GREEN_PALETTES, BUSHES);
    for (let i = 0; i < BUSHES; i++) {
      const xz = spot();
      if (!xz) continue;
      const k = range(rng, 0.9, 1.7);
      p.set(xz[0], terrain.heightAt(xz[0], xz[1]) - 0.05, xz[1]);
      q.setFromAxisAngle(UP, rng() * Math.PI * 2);
      const clump = pick(rng, clumps);
      this.bushes.add(i, { cards: clump.cardList, clusters: clump.clusters, matrix: new THREE.Matrix4().compose(p, q, s.setScalar(k)), scale: k, palette: Math.floor(rng() * GREEN_PALETTES.length) });
    }
    this.bushes.sync();
    this.group.add(this.bushes.group);

    // Sopp: rund hatt med lys fot, i små ringer
    const stemGeo = new THREE.CylinderGeometry(0.04, 0.06, 0.22, 8);
    stemGeo.translate(0, 0.11, 0);
    const capGeo = new THREE.SphereGeometry(0.16, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
    capGeo.scale(1, 0.75, 1);
    capGeo.translate(0, 0.2, 0);
    const shroomMat = paintedMaterial({ palette: PLANT_PALETTE, fromColor: true, wrap: 0.5, soft: 0.08, shade: 0.5 });
    let ring: [number, number] | null = null;
    let left = 0;
    const inRing = (): [number, number] | null => {
      if (left <= 0 || !ring) {
        ring = spot();
        left = 4 + Math.floor(rng() * 6);
      }
      left--;
      if (!ring) return null;
      const a = rng() * Math.PI * 2;
      return [ring[0] + Math.cos(a) * range(rng, 0.2, 1.1), ring[1] + Math.sin(a) * range(rng, 0.2, 1.1)];
    };
    const caps = new THREE.InstancedMesh(capGeo, shroomMat, 420);
    // Samme steder for hatt og fot: lagre rng-tilstanden ved å lage stedene først
    const spots: [number, number][] = [];
    for (let i = 0; i < 420; i++) {
      const xz = inRing();
      if (xz && !isOpenGround(xz[0], xz[1], 0.3)) spots.push(xz);
    }
    let k = 0;
    place(caps, spots.length, ['#e8483f', '#f07a3a', '#d9445e', '#c9925a', '#f2d36b'], [1.2, 2.4], () => spots[k++] ?? null);
    const stems = new THREE.InstancedMesh(stemGeo, shroomMat, caps.count);
    for (let i = 0; i < caps.count; i++) {
      caps.getMatrixAt(i, m);
      stems.setMatrixAt(i, m);
      stems.setColorAt(i, c.set('#f3ead6'));
    }
    stems.count = caps.count;
    stems.receiveShadow = true;
    this.group.add(stems);
    this.meshes.push({ mesh: stems, full: caps.count });
    this.group.name = 'undergrowth';
  }

  /** Viser bare en andel (0–1), for bedre ytelse (følger gresstettheten). */
  setDensity(fraction: number): void {
    for (const { mesh, full } of this.meshes) mesh.count = Math.floor(full * Math.min(1, Math.max(0, fraction)));
  }
}
