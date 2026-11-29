import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, pick, range } from '../core/random';
import { windMaterial, type WindUniforms } from './Grass';
import { isInBuilding, isOpenGround, WORLD } from './layout';
import type { Terrain } from './Terrain';
import { isInPond } from './terrainHeight';

/**
 * Smått som vokser på skogbunnen i den store skogen: bregner som vaier,
 * runde busker og små klynger med sopp. Alt er instanser, så tusenvis av
 * planter tegnes med noen få kall. De har ingen fysikk, du går gjennom dem.
 */
export class Undergrowth {
  readonly group = new THREE.Group();
  private readonly meshes: { mesh: THREE.InstancedMesh; full: number }[] = [];

  constructor(terrain: Terrain, wind: WindUniforms) {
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
        if (isInPond(x, z, 2) || isInBuilding(x, z, 2) || isOpenGround(x, z, 0.6)) continue;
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

    // Bregner: seks blader som bøyer seg ut fra midten
    const fronds: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.ConeGeometry(0.16, 1.1, 3, 1);
      leaf.scale(1, 1, 0.25);
      leaf.translate(0, 0.55, 0);
      leaf.rotateX(0.6 + (i % 2) * 0.25);
      leaf.rotateY((i / 6) * Math.PI * 2);
      fronds.push(leaf.toNonIndexed());
      leaf.dispose();
    }
    const fernGeo = mergeGeometries(fronds)!;
    fernGeo.computeVertexNormals();
    const fernMat = windMaterial(new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.9, side: THREE.DoubleSide }), wind, 0.25);
    place(new THREE.InstancedMesh(fernGeo, fernMat, 1400), 1400, ['#3f8f45', '#4fa64e', '#5bb858', '#357d48'], [0.7, 1.3]);

    // Busker: noen runde klumper
    const blobs: THREE.BufferGeometry[] = [];
    for (const [x, y, z, r] of [[0, 0.45, 0, 0.6], [0.45, 0.35, 0.15, 0.45], [-0.35, 0.32, -0.2, 0.42], [0.05, 0.3, -0.45, 0.38]] as const) {
      const b = new THREE.IcosahedronGeometry(r, 0);
      b.translate(x, y, z);
      blobs.push(b.toNonIndexed());
      b.dispose();
    }
    const bushGeo = mergeGeometries(blobs)!;
    bushGeo.computeVertexNormals();
    const bushMat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.85 });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 320);
    place(bushes, 320, ['#3f9a4a', '#52b356', '#2f8a5a', '#6aa84a', '#8fbf4a'], [0.8, 1.6]);
    bushes.castShadow = true;

    // Sopp: rød hatt med lys fot, i små ringer
    const stem = new THREE.CylinderGeometry(0.045, 0.06, 0.22, 6);
    stem.translate(0, 0.11, 0);
    const cap = new THREE.ConeGeometry(0.15, 0.12, 7);
    cap.translate(0, 0.27, 0);
    const stemGeo = stem.toNonIndexed();
    const capGeo = cap.toNonIndexed();
    stem.dispose();
    cap.dispose();
    stemGeo.computeVertexNormals();
    capGeo.computeVertexNormals();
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
    const caps = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.6, emissive: '#2a0a0a' }), 420);
    // Samme steder for hatt og fot: lagre rng-tilstanden ved å lage stedene først
    const spots: [number, number][] = [];
    for (let i = 0; i < 420; i++) {
      const xz = inRing();
      if (xz && !isOpenGround(xz[0], xz[1], 0.3)) spots.push(xz);
    }
    let k = 0;
    place(caps, spots.length, ['#e8483f', '#f07a3a', '#d9445e', '#c9925a', '#f2d36b'], [1.2, 2.4], () => spots[k++] ?? null);
    const stems = new THREE.InstancedMesh(stemGeo, new THREE.MeshStandardMaterial({ color: '#f3ead6', flatShading: true, roughness: 0.8 }), caps.count);
    for (let i = 0; i < caps.count; i++) {
      caps.getMatrixAt(i, m);
      stems.setMatrixAt(i, m);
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
