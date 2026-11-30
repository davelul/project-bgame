import * as THREE from 'three';
import { createRng } from '../../core/random';
import { paintedDepthMaterial, paintedMaterial, type PaintOptions, type PaintPalette } from './paint';
import type { LeafCard, LeafCluster } from './PaintedTree';
import { createLeafAtlas, LEAF_ATLAS, LEAF_CELL } from './textures';

/**
 * Løvet til hele skogen. Hver løvdott er en kopi av den samme firkanten, og
 * alle dottene i en rute på bakken tegnes med ett kall. Det bruker lite minne
 * (noen få tall per dott) og lar oss:
 *
 *   - tegne færre og større dotter langt unna (skjer i skyggeleggeren),
 *   - la løvet på ett tre brenne opp og gro ut igjen (ett tall per tre),
 *   - ta bort klasene som mister greina si når et tre kuttes.
 */
export interface LeafTree {
  cards: LeafCard[];
  clusters: LeafCluster[];
  /** Fra treets egne koordinater til verden. */
  matrix: THREE.Matrix4;
  scale: number;
  /** Hvilken fargepalett treet bruker. */
  palette: number;
}

interface Sector {
  trees: number[];
  mesh: THREE.Mesh | null;
  cx: number;
  cz: number;
  radius: number;
  dirty: boolean;
}

export class TreeLeaves {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshLambertMaterial;
  readonly depthMaterial: THREE.MeshDepthMaterial;
  private readonly trees: (LeafTree | undefined)[] = [];
  /** Hvilke klaser som fortsatt sitter på treet. */
  private readonly alive: boolean[][] = [];
  private readonly sectors: Sector[] = [];
  private readonly sectorOf: number[] = [];
  private readonly byKey = new Map<string, number>();
  private readonly state: THREE.DataTexture;
  private readonly quad: THREE.BufferGeometry;
  private readonly v = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly rot = new THREE.Matrix3();

  /**
   * @param palettes  fargene trærne kan ha (se `LeafTree.palette`)
   * @param count  antall trær i skogen
   * @param size  størrelsen på hver rute (m)
   */
  constructor(palettes: PaintPalette[], count: number, private readonly size = 32) {
    // Ett punkt per tre: hvor mye av løvet som er brent bort (0–1)
    this.state = new THREE.DataTexture(new Float32Array(Math.max(1, count) * 4), Math.max(1, count), 1, THREE.RGBAFormat, THREE.FloatType);
    this.state.needsUpdate = true;
    const atlas = createLeafAtlas();
    const opts: PaintOptions = {
      palette: palettes[0]!,
      billboard: true,
      wind: 'leaf',
      wrap: 0.55,
      soft: 0.07,
      translucency: 1.0,
      strokes: 0.3,
      mapSize: LEAF_ATLAS * LEAF_CELL,
      cards: { atlas: LEAF_ATLAS, palettes, treeState: this.state },
    };
    this.material = paintedMaterial(opts, { map: atlas, alphaTest: 0.5, alphaToCoverage: true });
    // Dottene vender mot lyset i skyggekartet, så de må tegnes fra forsiden der også
    this.material.shadowSide = THREE.FrontSide;
    this.depthMaterial = paintedDepthMaterial(opts, { map: atlas, alphaTest: 0.5 });

    this.quad = new THREE.BufferGeometry();
    this.quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.quad.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    this.quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    this.quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.group.name = 'tree-leaves';
  }

  /** Legger til løvet for tre nr. `i`. Kall `sync` når alle er lagt til. */
  add(i: number, tree: LeafTree): void {
    this.trees[i] = tree;
    this.alive[i] = tree.clusters.map(() => true);
    this.v.setFromMatrixPosition(tree.matrix);
    const key = `${Math.floor(this.v.x / this.size)},${Math.floor(this.v.z / this.size)}`;
    let s = this.byKey.get(key);
    if (s === undefined) {
      s = this.sectors.length;
      this.byKey.set(key, s);
      this.sectors.push({ trees: [], mesh: null, cx: 0, cz: 0, radius: 0, dirty: true });
    }
    this.sectors[s]!.trees.push(i);
    this.sectors[s]!.dirty = true;
    this.sectorOf[i] = s;
  }

  /** Bygger rutene som har endret seg. Billig når ingenting er nytt. */
  sync(): void {
    for (const s of this.sectors) if (s.dirty) this.rebuild(s);
  }

  /** Antall løvdotter som finnes nå. */
  get cardCount(): number {
    let n = 0;
    for (const s of this.sectors) n += (s.mesh?.geometry as THREE.InstancedBufferGeometry | undefined)?.instanceCount ?? 0;
    return n;
  }

  /** Hvor mye av løvet på tre nr. `i` som er brent bort (0 = friskt, 1 = alt borte). */
  setBurn(i: number, burn: number): void {
    const data = this.state.image.data as Float32Array;
    if (data[i * 4] === burn) return;
    data[i * 4] = burn;
    this.state.needsUpdate = true;
  }

  /**
   * Treet er kuttet: klasene som ikke lenger har en grein å sitte på tas
   * bort. `supported` får midten og størrelsen på hver klase (i verden) og
   * sier om den fortsatt sitter fast. Gir tilbake midten av de som falt av.
   */
  prune(i: number, supported: (centre: THREE.Vector3, radius: number) => boolean): THREE.Vector3[] {
    const tree = this.trees[i];
    const alive = this.alive[i];
    const lost: THREE.Vector3[] = [];
    if (!tree || !alive) return lost;
    tree.clusters.forEach((c, k) => {
      if (!alive[k]) return;
      this.v.set(c.x, c.y, c.z).applyMatrix4(tree.matrix);
      if (supported(this.v, c.r * tree.scale)) return;
      alive[k] = false;
      lost.push(this.v.clone());
    });
    if (lost.length) {
      const s = this.sectors[this.sectorOf[i]!];
      if (s) s.dirty = true;
    }
    return lost;
  }

  /** Skjuler ruter som er så langt unna at tåka har gjemt dem. */
  cull(x: number, z: number, far: number): void {
    for (const s of this.sectors) {
      if (s.mesh) s.mesh.visible = Math.hypot(s.cx - x, s.cz - z) < far + s.radius;
    }
  }

  private rebuild(s: Sector): void {
    s.dirty = false;
    let count = 0;
    for (const i of s.trees) {
      const t = this.trees[i]!;
      const alive = this.alive[i]!;
      for (const c of t.cards) if (alive[c.cluster]) count++;
    }
    const visible = s.mesh?.visible ?? true;
    if (s.mesh) {
      this.group.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mesh = null;
    }
    if (!count) return;

    // Per dott: plass (3), størrelse, vridning, rute, tre, og to pakker med småtall
    const f = new Float32Array(count * 7);
    const nrm = new Int8Array(count * 4);
    const leaf = new Uint8Array(count * 4);
    const box = new THREE.Box3();
    let o = 0;
    for (const i of s.trees) {
      const t = this.trees[i]!;
      const alive = this.alive[i]!;
      // Samme rekkefølge hver gang, så løvet ikke bytter utseende når ruta bygges på nytt
      const rng = createRng(1000 + i * 7919);
      this.rot.setFromMatrix4(t.matrix);
      for (const c of t.cards) {
        const rank = rng();
        if (!alive[c.cluster]) continue;
        this.v.set(c.x, c.y, c.z).applyMatrix4(t.matrix);
        box.expandByPoint(this.v);
        f[o * 7] = this.v.x;
        f[o * 7 + 1] = this.v.y;
        f[o * 7 + 2] = this.v.z;
        f[o * 7 + 3] = c.size * t.scale;
        f[o * 7 + 4] = c.rot;
        f[o * 7 + 5] = c.cell;
        f[o * 7 + 6] = i;
        this.n.set(c.nx, c.ny, c.nz).applyMatrix3(this.rot).normalize();
        nrm[o * 4] = Math.round(this.n.x * 127);
        nrm[o * 4 + 1] = Math.round(this.n.y * 127);
        nrm[o * 4 + 2] = Math.round(this.n.z * 127);
        nrm[o * 4 + 3] = t.palette;
        leaf[o * 4] = Math.round(c.depth * 255);
        leaf[o * 4 + 1] = Math.round(c.rand * 255);
        leaf[o * 4 + 2] = Math.round(Math.min(1, c.sway / 1.3) * 255);
        leaf[o * 4 + 3] = Math.round(rank * 255);
        o++;
      }
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = this.quad.index;
    geo.setAttribute('position', this.quad.getAttribute('position'));
    geo.setAttribute('normal', this.quad.getAttribute('normal'));
    geo.setAttribute('uv', this.quad.getAttribute('uv'));
    const inter = new THREE.InstancedInterleavedBuffer(f, 7);
    geo.setAttribute('aPos', new THREE.InterleavedBufferAttribute(inter, 3, 0));
    geo.setAttribute('aCardI', new THREE.InterleavedBufferAttribute(inter, 4, 3));
    geo.setAttribute('aNrm', new THREE.InstancedBufferAttribute(nrm, 4, true));
    geo.setAttribute('aLeafI', new THREE.InstancedBufferAttribute(leaf, 4, true));
    geo.instanceCount = count;
    box.expandByScalar(2.5);
    geo.boundingBox = box.clone();
    geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    s.cx = geo.boundingSphere.center.x;
    s.cz = geo.boundingSphere.center.z;
    s.radius = geo.boundingSphere.radius;

    const mesh = new THREE.Mesh(geo, this.material);
    mesh.customDepthMaterial = this.depthMaterial;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.visible = visible;
    // Løvet skal ikke stoppe sikting, kutting eller teleportering
    mesh.raycast = () => undefined;
    this.group.add(mesh);
    s.mesh = mesh;
  }
}
