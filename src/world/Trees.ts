import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, pick, range } from '../core/random';
import { isInBuilding, isOpenGround, WORLD } from './layout';
import type { Terrain } from './Terrain';
import { isInPond } from './terrainHeight';
import { SectorBatch } from './SectorBatch';

/**
 * Høye, magiske lavpoly-trær. Hvert tre er én sammenslått geometri med
 * fargede hjørner, så det tegnes med ett kall. Stammen får en fysikk-kollider.
 */
const LEAF_GREENS = ['#3f9a4a', '#52b356', '#2f8a5a', '#6cc46a', '#3aa37a'];
const LEAF_MAGIC = ['#ff8fc7', '#b894ff', '#ffd36e', '#7fe0e0'];
const BARK = ['#7a5236', '#8b6040', '#6b4a32'];

export interface TreeInfo {
  x: number;
  z: number;
  height: number;
  trunkRadius: number;
}

function colorize(geo: THREE.BufferGeometry, color: THREE.Color, rng: () => number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const count = g.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 3) {
    const j = 0.88 + rng() * 0.2;
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = color.r * j;
      colors[(i + k) * 3 + 1] = color.g * j;
      colors[(i + k) * 3 + 2] = color.b * j;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Forskyver hjørnene litt så formene ser organiske ut. */
function wobble(geo: THREE.BufferGeometry, amount: number, rng: () => number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const seen = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let off = seen.get(key);
    if (!off) {
      off = new THREE.Vector3(range(rng, -1, 1), range(rng, -1, 1), range(rng, -1, 1)).multiplyScalar(amount);
      seen.set(key, off);
    }
    pos.setXYZ(i, pos.getX(i) + off.x, pos.getY(i) + off.y, pos.getZ(i) + off.z);
  }
  return geo;
}

function buildTree(rng: () => number, height: number, trunkRadius: number, magic: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bark = new THREE.Color(pick(rng, BARK));
  const trunkH = height * range(rng, 0.55, 0.7);

  const trunk = new THREE.CylinderGeometry(trunkRadius * 0.6, trunkRadius, trunkH, 7, 3);
  trunk.translate(0, trunkH / 2, 0);
  wobble(trunk, trunkRadius * 0.12, rng);
  parts.push(colorize(trunk, bark, rng));

  // Røtter
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng();
    const root = new THREE.ConeGeometry(trunkRadius * 0.45, trunkRadius * 2.2, 4);
    root.rotateZ(Math.PI / 2 + 0.5);
    root.rotateY(-a);
    root.translate(Math.cos(a) * trunkRadius * 0.9, trunkRadius * 0.3, Math.sin(a) * trunkRadius * 0.9);
    parts.push(colorize(root, bark, rng));
  }

  const leaf = new THREE.Color(magic ? pick(rng, LEAF_MAGIC) : pick(rng, LEAF_GREENS));
  const pine = !magic && rng() < 0.35;
  if (pine) {
    const layers = 4;
    for (let i = 0; i < layers; i++) {
      const t = i / layers;
      const r = height * 0.28 * (1 - t * 0.6);
      const cone = new THREE.ConeGeometry(r, height * 0.3, 7);
      cone.translate(0, trunkH * 0.55 + i * height * 0.14 + height * 0.15, 0);
      wobble(cone, r * 0.06, rng);
      parts.push(colorize(cone, leaf.clone().offsetHSL(0, 0, -0.04 + t * 0.06), rng));
    }
  } else {
    const blobs = 4 + Math.floor(rng() * 3);
    const canopyR = height * range(rng, 0.2, 0.26);
    for (let i = 0; i < blobs; i++) {
      const r = canopyR * range(rng, 0.65, 1.05);
      const blob = new THREE.IcosahedronGeometry(r, 0);
      const a = rng() * Math.PI * 2;
      const d = i === 0 ? 0 : canopyR * range(rng, 0.4, 0.8);
      blob.scale(1, range(rng, 0.8, 1.05), 1);
      blob.translate(Math.cos(a) * d, trunkH + range(rng, -0.2, 0.8) * canopyR + (i === 0 ? canopyR * 0.6 : 0), Math.sin(a) * d);
      wobble(blob, r * 0.08, rng);
      parts.push(colorize(blob, leaf.clone().offsetHSL(range(rng, -0.02, 0.02), 0, range(rng, -0.05, 0.05)), rng));
    }
  }
  const merged = mergeGeometries(parts)!;
  merged.computeVertexNormals();
  return merged;
}

export class Trees {
  readonly group = new THREE.Group();
  readonly trees: TreeInfo[] = [];
  /** Urørte trær tegnes samlet, rute for rute (se SectorBatch). */
  readonly batch: SectorBatch;

  constructor(terrain: Terrain) {
    const rng = createRng(WORLD.seed + 1);
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });

    // Trær langt ute i skogen deler form: noen få varianter, skalert og snudd.
    // Det sparer minne og tid når spillet starter. Et kuttet tre får sin egen form.
    const variants: { geo: THREE.BufferGeometry; height: number; trunkRadius: number }[] = [];
    for (let i = 0; i < 18; i++) {
      const height = range(rng, 12, 17);
      const trunkRadius = height * range(rng, 0.045, 0.06);
      const geo = buildTree(rng, height, trunkRadius, i % 9 === 8);
      variants.push({ geo, height, trunkRadius });
    }

    const place = (count: number, minR: number, maxR: number, big: boolean, shared = false) => {
      let tries = 0;
      let placed = 0;
      while (placed < count && tries < count * 50) {
        tries++;
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(range(rng, minR * minR, maxR * maxR));
        const x = WORLD.clearing.x + Math.cos(a) * r;
        const z = WORLD.clearing.z + Math.sin(a) * r;
        if (isInPond(x, z, 3) || isInBuilding(x, z, 4) || isOpenGround(x, z, 2.5)) continue;
        const minDist = big ? 6 : shared ? 5.2 : 4.5;
        if (this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < minDist)) continue;

        let height: number;
        let trunkRadius: number;
        let mesh: THREE.Mesh;
        if (shared) {
          const v = variants[Math.floor(rng() * variants.length)]!;
          const k = range(rng, 0.85, 1.25);
          height = v.height * k;
          trunkRadius = v.trunkRadius * k;
          mesh = new THREE.Mesh(v.geo, material);
          mesh.scale.setScalar(k);
          mesh.userData.shared = true;
        } else {
          height = big ? range(rng, 14, 22) : range(rng, 11, 18);
          trunkRadius = height * range(rng, 0.045, 0.06);
          const magic = rng() < (big ? 0.22 : 0.12);
          mesh = new THREE.Mesh(buildTree(rng, height, trunkRadius, magic), material);
        }
        mesh.position.set(x, terrain.heightAt(x, z) - 0.2, z);
        mesh.rotation.y = rng() * Math.PI * 2;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.trees.push({ x, z, height, trunkRadius });
        placed++;
      }
    };

    place(22, WORLD.innerForest.min, WORLD.innerForest.max, true);
    place(70, WORLD.outerForest.min, WORLD.outerForest.max, false);
    place(270, WORLD.deepForest.min, WORLD.deepForest.max, false, true);
    this.group.name = 'trees';
    // Et tre som er kuttet eller borte tegnes for seg selv
    this.batch = new SectorBatch(this.group.children as THREE.Mesh[], material, 32, (i) => this.trees[i]!.height > 0 && !this.parts[i]);
  }

  /**
   * Skjuler trær som er så langt unna at tåka har gjemt dem helt, så de
   * ikke tegnes (heller ikke i skyggene).
   */
  cull(x: number, z: number, far: number): void {
    this.trees.forEach((t, i) => {
      const mesh = this.group.children[i]!;
      if (t.height <= 0) return;
      mesh.visible = Math.hypot(t.x - x, t.z - z) < far + t.height * 0.3;
    });
    this.batch.cull(x, z, far);
  }

  /** Collideren til hvert tre (samme rekkefølge som `trees` og meshene). */
  readonly colliders: (RAPIER.Collider | null)[] = [];
  /** Delene et kuttet tre består av nå (i verden), til neste kutt. */
  readonly parts: (THREE.BufferGeometry[] | undefined)[] = [];
  /** Hvor bakken er for hvert tre (m), så vi vet hva som står fast etter et kutt. */
  readonly groundY: number[] = [];

  createColliders(world: RAPIER.World, R: typeof RAPIER, terrain: Terrain): void {
    for (const t of this.trees) {
      const half = t.height * 0.35;
      const ground = terrain.heightAt(t.x, t.z);
      this.groundY.push(ground);
      this.colliders.push(world.createCollider(R.ColliderDesc.cylinder(half, t.trunkRadius * 0.85).setTranslation(t.x, ground + half, t.z)));
    }
  }

  /** Treet med denne collideren, eller -1. */
  indexOf(handle: number): number {
    return this.colliders.findIndex((c) => c?.handle === handle);
  }

  /**
   * Et tre er kuttet: det som står igjen i bakken (i verdens-koordinater)
   * blir treet nå, med en kollider som følger formen nøyaktig. Tomt = borte.
   */
  setRemains(i: number, parts: THREE.BufferGeometry[], world: RAPIER.World, R: typeof RAPIER): void {
    this.parts[i] = parts;
    const remains = parts.length ? mergeGeometries(parts) : null;
    const mesh = this.group.children[i] as THREE.Mesh;
    const old = this.colliders[i];
    if (old) world.removeCollider(old, false);
    this.colliders[i] = null;
    const info = this.trees[i];
    if (!remains) {
      // Tom form, så siktet og kuttingen ikke treffer et usynlig tre
      if (!mesh.userData.shared) mesh.geometry.dispose();
      mesh.userData.shared = false;
      mesh.geometry = new THREE.BufferGeometry();
      mesh.visible = false;
      info.height = 0;
      return;
    }
    // Kollider for stammen og røttene (det som går ned i bakken), nøyaktig etter
    // formen. Kronen har ingen kollider, akkurat som før treet ble kuttet.
    const ground = this.groundY[i] ?? mesh.position.y;
    const trunk = parts.filter((p) => {
      p.computeBoundingBox();
      return p.boundingBox!.min.y < ground + 0.6;
    });
    const solid = trunk.length ? mergeGeometries(trunk) : null;
    if (solid) {
      const points = solid.getAttribute('position').array as Float32Array;
      const idx = new Uint32Array(points.length / 3);
      for (let k = 0; k < idx.length; k++) idx[k] = k;
      const desc = R.ColliderDesc.trimesh(new Float32Array(points), idx);
      if (desc) this.colliders[i] = world.createCollider(desc);
      solid.dispose();
    }
    // Tilbake til treets eget koordinatsystem
    mesh.updateMatrixWorld();
    const local = remains.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
    local.computeVertexNormals();
    remains.dispose();
    if (!mesh.userData.shared) mesh.geometry.dispose();
    mesh.userData.shared = false;
    mesh.geometry = local;
    local.computeBoundingBox();
    const top = local.boundingBox!.max.y * mesh.scale.y + mesh.position.y;
    info.height = Math.max(0, top - (this.groundY[i] ?? mesh.position.y));
  }
}
