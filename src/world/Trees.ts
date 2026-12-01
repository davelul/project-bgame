import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range, valueNoise2D } from '../core/random';
import { isInBuilding, isOpenGround, PLACES, WORLD } from './layout';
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

interface Topple {
  t: number;
  /** Hvor lenge fallet varer (s). */
  time: number;
  axis: THREE.Vector3;
  /** Hvor langt det tipper (radianer). */
  angle: number;
  /** Slik sto det. */
  from: THREE.Quaternion;
  dx: number;
  dz: number;
  down: boolean;
}

const _pull = new THREE.Vector4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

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

/** Det hule kjempetreet: hvor høy den hule stammen er, og hvor tykk veggen er (m). */
const HOLLOW = { height: 14, base: 4.9, top: 3.1, wall: 0.95, doorHalf: 0.36, doorHeight: 4.3, crownAt: 10 } as const;

/**
 * Den hule stammen til kjempetreet: en tykk vegg av bark med røtter som
 * brer seg utover, et rom inni og en buet åpning du kan gå inn gjennom.
 * Åpningen vender mot +x før treet snus.
 */
function hollowBole(): THREE.BufferGeometry {
  const nA = 64;
  const nH = 28;
  const m = 3; // så mange ruter på hver side av midten er åpningen
  const pos: number[] = [];
  const idx: number[] = [];
  const yAt = (r: number) => -1.6 + (r / nH) * (HOLLOW.height + 1.6);
  /** Halve bredden på åpningen (radianer) i denne høyden: en bue. */
  const doorAt = (y: number) => (y < HOLLOW.doorHeight ? HOLLOW.doorHalf * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, y) / HOLLOW.doorHeight, 2.4))) : 0);
  const angle = (j: number, y: number) => {
    const w = doorAt(y);
    const k = j <= nA / 2 ? j : j - nA; // -nA/2 … nA/2
    if (Math.abs(k) <= m) return (k / m) * Math.max(w, 0.02);
    const t = (Math.abs(k) - m) / (nA / 2 - m);
    return Math.sign(k) * (Math.max(w, 0.02) + t * (Math.PI - Math.max(w, 0.02)));
  };
  const outer = (a: number, y: number) => {
    const t = Math.min(1, Math.max(0, y / HOLLOW.height));
    const taper = HOLLOW.base + (HOLLOW.top - HOLLOW.base) * Math.pow(t, 0.7);
    // Røtter: brede rygger nederst som glir ut i stammen oppover
    const roots = Math.pow(Math.abs(Math.sin(a * 3.5 + 0.6)), 2.2) * 2.3 * Math.exp(-Math.max(0, y + 0.3) / 2.3);
    const bumps = (valueNoise2D(a * 2.2 + 3, y * 0.5, 41) - 0.5) * 0.5 + (valueNoise2D(a * 6, y * 1.6, 43) - 0.5) * 0.16;
    return taper + roots + bumps;
  };
  const inner = (a: number, y: number) => {
    const t = Math.min(1, Math.max(0, y / HOLLOW.height));
    const taper = HOLLOW.base + (HOLLOW.top - HOLLOW.base) * Math.pow(t, 0.7) - HOLLOW.wall + (valueNoise2D(a * 3, y * 0.8, 47) - 0.5) * 0.25;
    // Rommet lukker seg som en kuppel under krona
    const roof = HOLLOW.crownAt - 0.6;
    return taper * Math.sqrt(Math.max(0.0004, 1 - Math.pow(Math.max(0, y) / roof, 3)));
  };
  // Ytterside, innside og toppen
  const vOuter = (r: number, j: number) => r * nA + (j % nA);
  const vInner = (r: number, j: number) => (nH + 1) * nA + r * nA + (j % nA);
  for (const shell of [outer, inner]) {
    for (let r = 0; r <= nH; r++) {
      const y = yAt(r);
      for (let j = 0; j < nA; j++) {
        const a = angle(j, y);
        const rad = shell === inner && y > HOLLOW.crownAt - 0.6 ? 0.02 : shell(a, y);
        pos.push(Math.cos(a) * rad, shell === inner ? Math.min(y, HOLLOW.crownAt - 0.6) : y, Math.sin(a) * rad);
      }
    }
  }
  const isDoor = (r: number, j: number) => {
    const k = j < nA / 2 ? j : j - nA;
    return k >= -m && k < m && yAt(r + 1) > -0.4 && doorAt(yAt(r)) > 0;
  };
  for (let r = 0; r < nH; r++) {
    for (let j = 0; j < nA; j++) {
      if (isDoor(r, j)) continue;
      idx.push(vOuter(r, j), vOuter(r + 1, j), vOuter(r, j + 1), vOuter(r, j + 1), vOuter(r + 1, j), vOuter(r + 1, j + 1));
      idx.push(vInner(r, j), vInner(r, j + 1), vInner(r + 1, j), vInner(r, j + 1), vInner(r + 1, j + 1), vInner(r + 1, j));
    }
    // Karmen: veggen mellom ytterside og innside i åpningen
    if (isDoor(r, 0)) {
      for (const [j, flip] of [[m, false], [nA - m, true]] as const) {
        const a = vOuter(r, j);
        const b = vOuter(r + 1, j);
        const c = vInner(r, j);
        const d = vInner(r + 1, j);
        if (flip) idx.push(a, b, c, c, b, d);
        else idx.push(a, c, b, c, d, b);
      }
    }
  }
  // Lokk på toppen
  const cap = pos.length / 3;
  pos.push(0, HOLLOW.height + 0.3, 0);
  for (let j = 0; j < nA; j++) idx.push(vOuter(nH, j), cap, vOuter(nH, j + 1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const bark = new THREE.Color(BARK_VERTEX);
  const col = new Float32Array(pos.length);
  for (let i = 0; i < col.length; i += 3) bark.toArray(col, i);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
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

    const builts: { built: Built; scale: number; lift?: number }[] = [];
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

    // Det hule kjempetreet: en hul stamme du kan gå inn i, med en stor krone på toppen
    {
      const h = PLACES.hollowTree;
      // Krona: et eget, svært tre som vokser ut av toppen av den hule stammen
      const crownGeo = buildPaintedTree({ height: 46, trunkRadius: HOLLOW.top * 0.9, style: 'dense', seed: WORLD.seed + 404, detail: DETAIL });
      crownGeo.leaves.dispose();
      crownGeo.trunk.deleteAttribute('uv');
      const crown: Built = { geo: crownGeo, height: 46, trunkRadius: HOLLOW.top, palette: 0 };
      const bole = hollowBole();
      const upper = crown.geo.trunk.clone().translate(0, HOLLOW.crownAt, 0);
      const geo = mergeGeometries([bole, upper])!;
      geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(h.x, terrain.heightAt(h.x, h.z), h.z);
      mesh.rotation.y = -h.door;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.shared = false;
      this.group.add(mesh);
      this.hollow = { index: 0, bole };
      this.trees.push({ x: h.x, z: h.z, height: crown.height + HOLLOW.crownAt, trunkRadius: HOLLOW.base });
      builts.push({ built: crown, scale: 1, lift: HOLLOW.crownAt });
    }

    place(22, WORLD.innerForest.min, WORLD.innerForest.max, true);
    place(70, WORLD.outerForest.min, WORLD.outerForest.max, false);
    place(270, WORLD.deepForest.min, WORLD.deepForest.max, false, true);
    this.group.name = 'trees';
    // Et tre som er kuttet eller borte tegnes for seg selv
    this.batch = new SectorBatch(this.group.children as THREE.Mesh[], material, 32, (i) => this.trees[i]!.height > 0 && !this.parts[i] && !this.toppling.has(i));

    this.leaves = new TreeLeaves(LEAF_PALETTES, this.trees.length, 32, (x, z) => terrain.heightAt(x, z));
    builts.forEach(({ built, scale, lift }, i) => {
      const mesh = this.group.children[i]!;
      mesh.updateMatrixWorld();
      const matrix = mesh.matrixWorld.clone();
      if (lift) matrix.multiply(new THREE.Matrix4().makeTranslation(0, lift, 0));
      this.leaves.add(i, { cards: built.geo.cardList, clusters: built.geo.clusters, matrix, scale, palette: built.palette });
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

  /** Det hule kjempetreet: hvilket tre det er, og formen på den hule stammen (til hitboksen). */
  private hollow: { index: number; bole: THREE.BufferGeometry } | null = null;

  /** Collideren til hvert tre (samme rekkefølge som `trees` og meshene). */
  readonly colliders: (RAPIER.Collider | null)[] = [];
  /** Delene et kuttet tre består av nå (i verden), til neste kutt. */
  readonly parts: (THREE.BufferGeometry[] | undefined)[] = [];
  /** Hvor bakken er for hvert tre (m), så vi vet hva som står fast etter et kutt. */
  readonly groundY: number[] = [];

  createColliders(world: RAPIER.World, R: typeof RAPIER, terrain: Terrain): void {
    for (const [i, t] of this.trees.entries()) {
      const half = t.height * 0.35;
      const ground = terrain.heightAt(t.x, t.z);
      this.groundY.push(ground);
      if (this.hollow?.index === i) {
        // Hitboksen følger den hule stammen nøyaktig, så du kan gå inn gjennom åpningen
        const mesh = this.group.children[i]!;
        mesh.updateMatrixWorld();
        const g = this.hollow.bole.clone().applyMatrix4(mesh.matrixWorld);
        const desc = R.ColliderDesc.trimesh(new Float32Array(g.getAttribute('position').array), new Uint32Array(g.index!.array));
        this.colliders.push(desc ? world.createCollider(desc) : null);
        g.dispose();
        continue;
      }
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

  /** Treet rives opp med rot (Eclipse): borte resten av runden. Med `pull` suges løvet mot det punktet. */
  uproot(i: number, world: RAPIER.World, R: typeof RAPIER, pull?: THREE.Vector4): void {
    if (pull) this.stripLeaves(i, pull);
    const lost = this.onLeavesLost;
    this.onLeavesLost = undefined;
    this.setRemains(i, [], world, R);
    this.onLeavesLost = lost;
  }

  /** Trærne som ligger veltet (Eclipse). */
  readonly fallen: boolean[] = [];
  /** Trær som er i ferd med å velte: de tegnes for seg selv til de ligger. */
  private readonly toppling = new Map<number, Topple>();
  /** Kalles når et veltet tre slår i bakken (der toppen lander). */
  onTreeDown?: (x: number, y: number, z: number, height: number) => void;

  /**
   * Alt løvet på tre `i` slipper taket på en gang: det suges mot punktet
   * (`pull.w` = 1) eller blåses bort fra det (`pull.w` = -1). Gir false om
   * treet ikke hadde løv igjen.
   */
  stripLeaves(i: number, pull: THREE.Vector4): boolean {
    return this.leaves.prune(i, () => false, pull).length > 0;
  }

  /** Kan treet veltes? (Ikke kjempetreet med døra, og ikke trær som er kuttet, borte eller alt ligger.) */
  canTopple(i: number): boolean {
    const t = this.trees[i];
    return !!t && t.height > 2 && !this.parts[i] && !this.fallen[i] && this.hollow?.index !== i;
  }

  /**
   * Treet veltes bort fra (`fromX`, `fromZ`) av sjokkbølgen: løvet blåses av,
   * og stammen knekker ved rota og deiser i bakken, der den blir liggende.
   */
  topple(i: number, fromX: number, fromZ: number, world: RAPIER.World, groundAt: (x: number, z: number) => number, rng: () => number = Math.random): boolean {
    if (!this.canTopple(i)) return false;
    const info = this.trees[i]!;
    const mesh = this.group.children[i] as THREE.Mesh;
    let dx = info.x - fromX;
    let dz = info.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    // Litt til siden, så de ikke ligger som fyrstikker på rekke
    const skew = (rng() - 0.5) * 0.5;
    const c = Math.cos(skew);
    const sn = Math.sin(skew);
    [dx, dz] = [(dx * c - dz * sn) / d, (dx * sn + dz * c) / d];
    this.stripLeaves(i, _pull.set(fromX, 0, fromZ, -1));
    const old = this.colliders[i];
    if (old) world.removeCollider(old, false);
    this.colliders[i] = null;
    // Hvor toppen lander avgjør hvor langt treet tipper (bakken er sjelden flat)
    const reach = info.height * 0.8;
    const base = this.groundY[i] ?? mesh.position.y;
    const slope = Math.atan2(groundAt(info.x + dx * reach, info.z + dz * reach) - base, reach);
    this.fallen[i] = true;
    this.toppling.set(i, {
      t: 0,
      time: 0.5 + info.height * 0.014 + rng() * 0.25,
      axis: new THREE.Vector3(dz, 0, -dx),
      angle: Math.min(1.72, Math.max(1.25, Math.PI / 2 - slope - 0.03)),
      from: mesh.quaternion.clone(),
      dx,
      dz,
      down: false,
    });
    return true;
  }

  /** Flytter trærne som velter. Når et tre ligger, får det en kollider langs stammen og tegnes samlet igjen. */
  tickFalls(dt: number, world: RAPIER.World, R: typeof RAPIER): void {
    for (const [i, f] of this.toppling) {
      f.t += dt;
      const mesh = this.group.children[i] as THREE.Mesh;
      const k = Math.min(1, f.t / f.time);
      // Slått ned av trykket: fortere og fortere, og et lite dunk når det treffer
      const after = f.t - f.time;
      const bounce = after > 0 ? -0.05 * Math.sin(Math.min(1, after / 0.45) * Math.PI) * (1 - Math.min(1, after / 0.45)) : 0;
      _q.setFromAxisAngle(f.axis, f.angle * Math.pow(k, 1.9) + bounce);
      mesh.quaternion.copy(_q).multiply(f.from);
      const info = this.trees[i]!;
      if (after >= 0 && !f.down) {
        f.down = true;
        const reach = info.height * 0.8;
        this.onTreeDown?.(info.x + f.dx * reach, mesh.position.y + Math.cos(f.angle) * reach, info.z + f.dz * reach, info.height);
      }
      if (after < 0.45) continue;
      this.toppling.delete(i);
      mesh.updateMatrixWorld();
      // Stammen blir liggende som en stokk du kan hoppe opp på
      const len = info.height * 0.62;
      const up = _v.set(0, 1, 0).applyQuaternion(_q);
      const r = info.trunkRadius * 0.8;
      const at = mesh.position;
      const desc = R.ColliderDesc.capsule(Math.max(0.1, len / 2 - r), r)
        .setTranslation(at.x + up.x * len * 0.5, at.y + up.y * len * 0.5 + r * 0.5, at.z + up.z * len * 0.5)
        .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
      this.colliders[i] = world.createCollider(desc);
      // Lavt nå: lynet og andre som ser etter høye trær bryr seg ikke om det
      info.height = Math.max(1, info.trunkRadius * 2.5);
    }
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
