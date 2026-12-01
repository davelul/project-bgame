import * as THREE from 'three';
import { paintedDepthMaterial, paintedMaterial, paintUniforms, type PaintOptions, type PaintPalette } from './paint';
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

interface Entry {
  tree: number;
  card: LeafCard;
  /** Nummeret til dotten på treet. */
  k: number;
  /** Rangen (se `rankOf`), regnet ut én gang før sortering. */
  rank?: number;
}

/** Så lenge finnes løv som har falt av (s): det daler, ligger litt og visner. */
const FALL_TIME = 7.2;

/** Fast, tilfeldig rang 0–1 for dott nr. `k` på et tre. */
function rankOf(tree: number, k: number): number {
  return Math.abs(Math.sin(tree * 12.9898 + k * 78.233) * 43758.5453) % 1;
}

interface Sector {
  /** Antall dotter i ruta når alle tegnes. */
  full: number;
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
  private readonly opts: PaintOptions;
  private readonly falling: { mesh: THREE.Mesh; material: THREE.Material; t: number; life: number }[] = [];

  /**
   * @param palettes  fargene trærne kan ha (se `LeafTree.palette`)
   * @param count  antall trær i skogen
   * @param size  størrelsen på hver rute (m)
   * @param groundAt  høyden på bakken, så løv som faller av vet hvor det lander
   */
  constructor(palettes: PaintPalette[], count: number, private readonly size = 32, private readonly groundAt?: (x: number, z: number) => number) {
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
    this.opts = opts;
    this.material = paintedMaterial(opts, { map: atlas, alphaTest: 0.5, alphaToCoverage: true });
    // Dottene vender mot lyset i skyggekartet, så de må tegnes fra forsiden der også
    this.material.shadowSide = THREE.FrontSide;
    // Skyggen trenger bare halvparten av dottene (de blir større), den er myk uansett
    this.depthMaterial = paintedDepthMaterial({ ...opts, shadowKeep: 0.5 }, { map: atlas, alphaTest: 0.5 });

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
      this.sectors.push({ full: 0, trees: [], mesh: null, cx: 0, cz: 0, radius: 0, dirty: true });
    }
    this.sectors[s]!.trees.push(i);
    this.sectors[s]!.dirty = true;
    this.sectorOf[i] = s;
  }

  /** Bygger rutene som har endret seg. Billig når ingenting er nytt. */
  sync(): void {
    for (const s of this.sectors) if (s.dirty) this.rebuild(s);
    if (!this.keeper) this.keepFallingShader();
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
   * Med `pull` daler ikke løvet: det suges mot punktet (w = 1) eller blåses
   * bort fra det (w = -1).
   */
  prune(i: number, supported: (centre: THREE.Vector3, radius: number) => boolean, pull?: THREE.Vector4): THREE.Vector3[] {
    const tree = this.trees[i];
    const alive = this.alive[i];
    const lost: THREE.Vector3[] = [];
    if (!tree || !alive) return lost;
    const gone = new Set<number>();
    tree.clusters.forEach((c, k) => {
      if (!alive[k]) return;
      this.v.set(c.x, c.y, c.z).applyMatrix4(tree.matrix);
      if (supported(this.v, c.r * tree.scale)) return;
      alive[k] = false;
      gone.add(k);
      lost.push(this.v.clone());
    });
    if (lost.length) {
      const s = this.sectors[this.sectorOf[i]!];
      if (s) s.dirty = true;
      this.drop(i, gone, pull);
    }
    return lost;
  }

  /** Skjuler ruter som er så langt unna at tåka har gjemt dem. */
  cull(x: number, z: number, far: number): void {
    const lod = paintUniforms.uLeafLod.value;
    for (const s of this.sectors) {
      if (!s.mesh) continue;
      const d = Math.hypot(s.cx - x, s.cz - z) - s.radius;
      s.mesh.visible = d < far;
      // Skyggeleggeren krymper dottene med høy rang bort på avstand. Her hopper vi
      // helt over dem (regnet fra det nærmeste punktet i ruta, så ingenting synlig mangler).
      const t = Math.min(1, Math.max(0, (d - lod.z) / (lod.w - lod.z)));
      const keep = (1 - t * t * (3 - 2 * t) * (1 - lod.y)) * lod.x + 0.03;
      (s.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.min(s.full, Math.ceil(s.full * keep));
    }
  }

  private rebuild(s: Sector): void {
    s.dirty = false;
    const entries: Entry[] = [];
    for (const i of s.trees) {
      const t = this.trees[i]!;
      const alive = this.alive[i]!;
      t.cards.forEach((card, k) => {
        if (alive[card.cluster]) entries.push({ tree: i, card, k });
      });
    }
    const visible = s.mesh?.visible ?? true;
    if (s.mesh) {
      this.group.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mesh = null;
    }
    if (!entries.length) return;
    // Sortert etter rang: da kan vi tegne bare de første dottene i ruter langt unna
    for (const e of entries) e.rank = rankOf(e.tree, e.k);
    entries.sort((a, b) => a.rank! - b.rank!);
    const geo = this.build(entries, false);
    s.full = entries.length;
    s.cx = geo.boundingSphere!.center.x;
    s.cz = geo.boundingSphere!.center.z;
    s.radius = geo.boundingSphere!.radius;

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

  /** Pakker dottene til én form som tegnes med ett kall. `falling` legger til det som trengs for å dale. */
  private build(entries: Entry[], falling: boolean): THREE.InstancedBufferGeometry {
    const count = entries.length;
    // Per dott: plass (3), størrelse, vridning, rute, tre, og to pakker med småtall
    const f = new Float32Array(count * 7);
    const nrm = new Int8Array(count * 4);
    const leaf = new Uint8Array(count * 4);
    const fall = falling ? new Float32Array(count * 2) : null;
    const box = new THREE.Box3();
    let last = -1;
    entries.forEach(({ tree, card: c, k }, o) => {
      const t = this.trees[tree]!;
      if (tree !== last) {
        this.rot.setFromMatrix4(t.matrix);
        last = tree;
      }
      this.v.set(c.x, c.y, c.z).applyMatrix4(t.matrix);
      box.expandByPoint(this.v);
      f[o * 7] = this.v.x;
      f[o * 7 + 1] = this.v.y;
      f[o * 7 + 2] = this.v.z;
      f[o * 7 + 3] = c.size * t.scale;
      f[o * 7 + 4] = c.rot;
      f[o * 7 + 5] = c.cell;
      f[o * 7 + 6] = tree;
      this.n.set(c.nx, c.ny, c.nz).applyMatrix3(this.rot).normalize();
      nrm[o * 4] = Math.round(this.n.x * 127);
      nrm[o * 4 + 1] = Math.round(this.n.y * 127);
      nrm[o * 4 + 2] = Math.round(this.n.z * 127);
      nrm[o * 4 + 3] = t.palette;
      // Rangen bestemmer hvilke dotter som tegnes langt unna. Den er fast per dott,
      // så løvet ikke bytter utseende når ruta bygges på nytt.
      const rank = rankOf(tree, k);
      leaf[o * 4] = Math.round(c.depth * 255);
      leaf[o * 4 + 1] = Math.round(c.rand * 255);
      leaf[o * 4 + 2] = Math.round(Math.min(1, c.sway / 1.3) * 255);
      leaf[o * 4 + 3] = Math.round(rank * 255);
      if (fall) {
        fall[o * 2] = this.groundAt ? this.groundAt(this.v.x, this.v.z) : this.v.y;
        // De ytterste og laveste slipper først, så krona rakner i stedet for å falle som en klump
        fall[o * 2 + 1] = c.rand * 0.9 + (1 - c.depth) * 0.5;
      }
    });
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
    if (fall) geo.setAttribute('aFall', new THREE.InstancedBufferAttribute(fall, 2));
    geo.instanceCount = count;
    box.expandByScalar(2.5);
    geo.boundingBox = box.clone();
    geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return geo;
  }

  /** Løvet fra klasene som nettopp mistet greina si, daler ned for seg selv. */
  private drop(tree: number, lost: Set<number>, pull?: THREE.Vector4): void {
    const t = this.trees[tree]!;
    const entries: Entry[] = [];
    t.cards.forEach((card, k) => {
      if (lost.has(card.cluster)) entries.push({ tree, card, k });
    });
    if (!entries.length) return;
    const material = this.fallingMaterial();
    if (pull) (material.userData.paint as { uPull: { value: THREE.Vector4 } }).uPull.value.copy(pull);
    const mesh = new THREE.Mesh(this.build(entries, true), material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.raycast = () => undefined;
    this.group.add(mesh);
    this.falling.push({ mesh, material, t: 0, life: pull ? (pull.w > 0 ? 3 : 4.2) : FALL_TIME });
  }

  private fallingMaterial(): THREE.MeshLambertMaterial {
    return paintedMaterial({ ...this.opts, cards: { ...this.opts.cards!, falling: true } }, { map: this.material.map, alphaTest: 0.5, alphaToCoverage: true });
  }

  /**
   * Hvert løvfall har sitt eget materiale (egen klokke), som ryddes bort etterpå.
   * Uten denne tomme, faste formen ville skyggeleggeren blitt kastet sammen med
   * det siste av dem og bygget på nytt ved neste kutt, og det gir et hakk i bildet.
   */
  private keepFallingShader(): void {
    const t = this.trees.find((x) => x && x.cards.length);
    if (!t) return;
    const geo = this.build([{ tree: this.trees.indexOf(t), card: t.cards[0]!, k: 0 }], true);
    geo.instanceCount = 0;
    const mesh = new THREE.Mesh(geo, this.fallingMaterial());
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.raycast = () => undefined;
    this.group.add(mesh);
    this.keeper = mesh;
  }
  private keeper: THREE.Mesh | null = null;

  /** Flytter løvet som daler, og rydder bort det som har visnet. */
  tick(dt: number): void {
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const fl = this.falling[i]!;
      fl.t += dt;
      (fl.material.userData.paint as { uFall: { value: number } }).uFall.value = fl.t;
      if (fl.t < fl.life) continue;
      this.group.remove(fl.mesh);
      fl.mesh.geometry.dispose();
      fl.material.dispose();
      this.falling.splice(i, 1);
    }
  }
}
