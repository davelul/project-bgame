import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range } from '../core/random';
import { isInBuilding, isOpenGround, WORLD } from './layout';
import type { Terrain } from './Terrain';
import { isInGorge, isInPond } from './terrainHeight';
import { SectorBatch } from './SectorBatch';
import { paintedMaterial, type PaintPalette } from './painted/paint';
import { BARK_PALETTE, BARK_VERTEX, buildPaintedTree, GREEN_PALETTES, MAGIC_PALETTES, PINE_PALETTE, type CrownStyle, type PaintedTreeGeometry } from './painted/PaintedTree';
import { TreeLeaves } from './painted/TreeLeaves';

/**
 * Skogens trær, malt: stammer og greiner er runde rør med bark og mose, og
 * kronene er klaser av løvdotter (se painted/PaintedTree og TreeLeaves).
 * Stammen og greinene er treets «kropp»: den har fysikk-kollider og er det
 * som kan kuttes og brenne. Løvet følger med: det faller av greiner som
 * kuttes bort, og brenner opp når treet brenner.
 */
const LEAF_PALETTES: PaintPalette[] = [...GREEN_PALETTES, PINE_PALETTE, ...MAGIC_PALETTES];
const PINE_INDEX = GREEN_PALETTES.length;
const MAGIC_INDEX = PINE_INDEX + 1;
/** Hvor enkel formen er i spillet (1 = som i forhåndsvisningen). */
const DETAIL = 0.85;

export interface TreeInfo {
  x: number;
  z: number;
  height: number;
  trunkRadius: number;
}

interface Built {
  geo: PaintedTreeGeometry;
  height: number;
  trunkRadius: number;
  palette: number;
}

function buildTree(rng: () => number, height: number, magic: boolean): Built {
  const pine = !magic && rng() < 0.35;
  const style: CrownStyle = pine ? 'pine' : rng() < 0.5 ? 'airy' : 'dense';
  // Høye, gamle trær: tykke stammer, men ikke så tykke at de stenger skogen
  const trunkRadius = height * (pine ? range(rng, 0.021, 0.027) : range(rng, 0.027, 0.035));
  const palette = magic ? MAGIC_INDEX + Math.floor(rng() * MAGIC_PALETTES.length) : pine ? PINE_INDEX : Math.floor(rng() * GREEN_PALETTES.length);
  const geo = buildPaintedTree({ height, trunkRadius, style, seed: Math.floor(rng() * 1e9), detail: DETAIL });
  // Bare stammen og dottene brukes her (løvet tegnes samlet for hele skogen)
  geo.leaves.dispose();
  geo.trunk.deleteAttribute('uv');
  geo.trunk.computeBoundingBox();
  return { geo, height, trunkRadius, palette };
}

export class Trees {
  readonly group = new THREE.Group();
  readonly trees: TreeInfo[] = [];
  /** Urørte trær tegnes samlet, rute for rute (se SectorBatch). */
  readonly batch: SectorBatch;

  /** Løvet til alle trærne. */
  readonly leaves: TreeLeaves;
  /** Materialet til stammer og greiner. */
  readonly material: THREE.MeshLambertMaterial;
  /** Kalles når løvklaser faller av et kuttet tre (midten av hver klase, i verden). */
  onLeavesLost?: (centres: THREE.Vector3[], tree: number) => void;

  /**
   * Nytt materiale til en stamme som brenner (se Wildfire): kan sotes og gløde for seg selv.
   * Med `rest` følger barken flaten (til løse, kuttede biter, se Chunks).
   */
  woodMaterial(rest = false): THREE.MeshLambertMaterial {
    return paintedMaterial(
      { palette: BARK_PALETTE, wrap: 0.45, shade: 0.5, soft: 0.08, strokes: 0.7, strokes3d: true, cutRef: BARK_VERTEX, moss: { color: '#6f9c38', amount: 1 }, rest },
      { vertexColors: true },
    );
  }

  constructor(terrain: Terrain) {
    const rng = createRng(WORLD.seed + 1);
    const material = (this.material = this.woodMaterial());

    // Trær langt ute i skogen deler form: noen få varianter, skalert og snudd.
    // Det sparer minne og tid når spillet starter. Et kuttet tre får sin egen form.
    const variants: Built[] = [];
    for (let i = 0; i < 18; i++) variants.push(buildTree(rng, range(rng, 24, 34), i % 9 === 8));

    const builts: { built: Built; scale: number }[] = [];
    const place = (count: number, minR: number, maxR: number, big: boolean, shared = false) => {
      let tries = 0;
      let placed = 0;
      while (placed < count && tries < count * 50) {
        tries++;
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(range(rng, minR * minR, maxR * maxR));
        const x = WORLD.clearing.x + Math.cos(a) * r;
        const z = WORLD.clearing.z + Math.sin(a) * r;
        if (isInPond(x, z, 3) || isInBuilding(x, z, 4) || isOpenGround(x, z, 2.5) || isInGorge(x, z, 3.5)) continue;
        const minDist = big ? 6 : shared ? 5.2 : 4.5;
        if (this.trees.some((t) => Math.hypot(t.x - x, t.z - z) < minDist)) continue;

        let built: Built;
        let k = 1;
        if (shared) {
          built = variants[Math.floor(rng() * variants.length)]!;
          k = range(rng, 0.85, 1.25);
        } else {
          const height = big ? range(rng, 28, 44) : range(rng, 22, 36);
          built = buildTree(rng, height, rng() < (big ? 0.22 : 0.12));
        }
        const mesh = new THREE.Mesh(built.geo.trunk, material);
        mesh.scale.setScalar(k);
        mesh.userData.shared = shared;
        mesh.position.set(x, terrain.heightAt(x, z) - 0.2, z);
        mesh.rotation.y = rng() * Math.PI * 2;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.trees.push({ x, z, height: built.height * k, trunkRadius: built.trunkRadius * k });
        builts.push({ built, scale: k });
        placed++;
      }
    };

    place(22, WORLD.innerForest.min, WORLD.innerForest.max, true);
    place(70, WORLD.outerForest.min, WORLD.outerForest.max, false);
    place(270, WORLD.deepForest.min, WORLD.deepForest.max, false, true);
    this.group.name = 'trees';
    // Et tre som er kuttet eller borte tegnes for seg selv
    this.batch = new SectorBatch(this.group.children as THREE.Mesh[], material, 32, (i) => this.trees[i]!.height > 0 && !this.parts[i]);

    this.leaves = new TreeLeaves(LEAF_PALETTES, this.trees.length, 32, (x, z) => terrain.heightAt(x, z));
    builts.forEach(({ built, scale }, i) => {
      const mesh = this.group.children[i]!;
      mesh.updateMatrixWorld();
      this.leaves.add(i, { cards: built.geo.cardList, clusters: built.geo.clusters, matrix: mesh.matrixWorld.clone(), scale, palette: built.palette });
    });
    this.leaves.sync();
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
    this.leaves.cull(x, z, far);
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
      this.dropLeaves(i, []);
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
    this.dropLeaves(i, parts);
    // Myke, runde flater som før kuttet; kuttflatene har egen farge og får skarp kant
    const local = mergeVertices(remains.clone().applyMatrix4(mesh.matrixWorld.clone().invert()), 1e-3);
    local.computeVertexNormals();
    remains.dispose();
    if (!mesh.userData.shared) mesh.geometry.dispose();
    mesh.userData.shared = false;
    mesh.geometry = local;
    local.computeBoundingBox();
    const top = local.boundingBox!.max.y * mesh.scale.y + mesh.position.y;
    info.height = Math.max(0, top - (this.groundY[i] ?? mesh.position.y));
  }

  /** Løvklasene som ikke lenger har en grein i nærheten, faller av. */
  private dropLeaves(i: number, parts: THREE.BufferGeometry[]): void {
    const arrays = parts.map((p) => p.getAttribute('position').array as Float32Array);
    const lost = this.leaves.prune(i, (c, r) => {
      const reach = (r * 0.9 + 0.35) ** 2;
      for (const a of arrays) {
        for (let k = 0; k < a.length; k += 3) {
          const dx = a[k]! - c.x;
          const dy = a[k + 1]! - c.y;
          const dz = a[k + 2]! - c.z;
          if (dx * dx + dy * dy + dz * dz < reach) return true;
        }
      }
      return false;
    });
    if (lost.length) {
      this.leaves.sync();
      this.onLeavesLost?.(lost, i);
    }
  }
}
