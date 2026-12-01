import * as THREE from 'three';

/** Laget som de skjulte enkelt-meshene ligger på mens de tegnes samlet. Kameraet ser bare lag 0. */
export const BATCHED_LAYER = 1;

interface Sector {
  items: number[];
  /** Var hver ting med i den samlede formen sist den ble bygget? */
  inBatch: boolean[];
  /** Hvor hver ting sto da ruta ble bygget (verdens-matrisen). */
  baked: Float32Array;
  mesh: THREE.Mesh | null;
  cx: number;
  cz: number;
  radius: number;
  dirty: boolean;
}

/**
 * Tegner mange ting som står stille (trær, steiner) med noen få kall:
 * alt innenfor en rute på bakken slås sammen til én form. Hver ting
 * beholder sin egen mesh, som brukes til sikting, kutting og brann; den
 * ligger bare på et lag kameraet ikke ser så lenge den er med i ruta.
 * Når en ting endrer seg (den brenner, blir kuttet eller er borte), tas
 * den ut av ruta og tegnes for seg selv, og ruta bygges på nytt.
 */
export class SectorBatch {
  readonly group = new THREE.Group();
  private readonly sectors: Sector[] = [];
  private readonly sectorOf: number[] = [];

  /**
   * @param items  enkelt-meshene, som ikke flytter seg
   * @param material  materialet de har når de er urørte
   * @param size  størrelsen på hver rute (m)
   * @param batchable  kan ting nr. `i` tegnes samlet nå?
   */
  constructor(
    private readonly items: THREE.Mesh[],
    private readonly material: THREE.Material,
    size: number,
    private readonly batchable: (i: number) => boolean,
    private readonly castShadow = true,
  ) {
    const byKey = new Map<string, number>();
    const at = new THREE.Vector3();
    items.forEach((mesh, i) => {
      mesh.updateWorldMatrix(true, false);
      at.setFromMatrixPosition(mesh.matrixWorld);
      const key = `${Math.floor(at.x / size)},${Math.floor(at.z / size)}`;
      let s = byKey.get(key);
      if (s === undefined) {
        s = this.sectors.length;
        byKey.set(key, s);
        this.sectors.push({ items: [], inBatch: [], baked: new Float32Array(0), mesh: null, cx: 0, cz: 0, radius: 0, dirty: true });
      }
      this.sectors[s]!.items.push(i);
      this.sectors[s]!.inBatch.push(false);
      this.sectorOf[i] = s;
    });
    // Midten og hvor langt ut ruta når, så vi kan skjule hele ruta langt unna
    const box = new THREE.Box3();
    const sphere = new THREE.Sphere();
    for (const s of this.sectors) {
      box.makeEmpty();
      for (const i of s.items) {
        const mesh = items[i]!;
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        box.union(new THREE.Box3().copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld));
      }
      box.getBoundingSphere(sphere);
      s.cx = sphere.center.x;
      s.cz = sphere.center.z;
      s.radius = sphere.radius;
    }
    this.group.name = 'batched';
    this.sync();
  }

  /** Antall ruter (og dermed tegnekall når alt er urørt). */
  get sectorCount(): number {
    return this.sectors.length;
  }

  /** Hvor mange ting som tegnes samlet nå. */
  get batchedCount(): number {
    let n = 0;
    for (const s of this.sectors) for (const b of s.inBatch) if (b) n++;
    return n;
  }

  /** Sjekker om noe har endret seg siden sist, og bygger rutene det gjelder på nytt. Billig, kan kalles hver frame. */
  sync(): void {
    for (const s of this.sectors) {
      for (let k = 0; k < s.items.length; k++) {
        const now = this.isBatchable(s.items[k]!);
        if (now !== s.inBatch[k] || (now && this.moved(s, k))) {
          s.inBatch[k] = now;
          s.dirty = true;
        }
      }
      if (s.dirty) this.rebuild(s);
    }
  }

  /** Ting nr. `i` har fått ny form eller ny plass: bygg ruta dens på nytt. */
  invalidate(i: number): void {
    const s = this.sectors[this.sectorOf[i]!];
    if (s) s.dirty = true;
  }

  /** Skjuler ruter som er så langt unna at tåka har gjemt dem. */
  cull(x: number, z: number, far: number): void {
    for (const s of this.sectors) {
      if (s.mesh) s.mesh.visible = Math.hypot(s.cx - x, s.cz - z) < far + s.radius;
    }
  }

  /** Har tingen flyttet seg siden ruta ble bygget? (Burde ikke skje, men da tegnes den riktig likevel.) */
  private moved(s: Sector, k: number): boolean {
    const e = this.items[s.items[k]!]!.matrixWorld.elements;
    const o = k * 16;
    for (let j = 0; j < 16; j++) if (Math.abs(e[j]! - s.baked[o + j]!) > 1e-4) return true;
    return false;
  }

  private isBatchable(i: number): boolean {
    const mesh = this.items[i]!;
    return mesh.material === this.material && this.batchable(i);
  }

  private rebuild(s: Sector): void {
    s.dirty = false;
    const parts: THREE.Mesh[] = [];
    if (s.baked.length !== s.items.length * 16) s.baked = new Float32Array(s.items.length * 16);
    s.items.forEach((i, k) => {
      const mesh = this.items[i]!;
      mesh.updateWorldMatrix(true, false);
      s.baked.set(mesh.matrixWorld.elements, k * 16);
      // Med i ruta: den egne meshen tegnes ikke (men kan fortsatt treffes av sikting)
      if (s.inBatch[k]) {
        mesh.layers.set(BATCHED_LAYER);
        parts.push(mesh);
      } else mesh.layers.set(0);
    });
    const visible = s.mesh?.visible ?? true;
    if (s.mesh) {
      this.group.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mesh = null;
    }
    if (!parts.length) return;
    const mesh = new THREE.Mesh(bake(parts), this.material);
    mesh.castShadow = this.castShadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.visible = visible;
    this.group.add(mesh);
    s.mesh = mesh;
  }
}

/** Slår sammen meshene til én indeksert form i verdens-koordinater (posisjon, normal og farge). */
export function bake(meshes: THREE.Mesh[]): THREE.BufferGeometry {
  let vCount = 0;
  let iCount = 0;
  for (const m of meshes) {
    const g = m.geometry;
    const p = g.getAttribute('position');
    vCount += p.count;
    iCount += g.index ? g.index.count : p.count;
  }
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const idx = vCount <= 65535 ? new Uint16Array(iCount) : new Uint32Array(iCount);
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  let vo = 0;
  let io = 0;
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    nm.getNormalMatrix(m.matrixWorld);
    const g = m.geometry;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = g.getAttribute('color');
    const base = vo;
    for (let j = 0; j < p.count; j++, vo++) {
      v.fromBufferAttribute(p, j).applyMatrix4(m.matrixWorld).toArray(pos, vo * 3);
      if (n) v.fromBufferAttribute(n, j).applyMatrix3(nm).normalize().toArray(nor, vo * 3);
      if (c) {
        col[vo * 3] = c.getX(j);
        col[vo * 3 + 1] = c.getY(j);
        col[vo * 3 + 2] = c.getZ(j);
      } else col.fill(1, vo * 3, vo * 3 + 3);
    }
    const index = g.index;
    if (index) {
      for (let k = 0; k < index.count; k++, io++) idx[io] = base + index.getX(k);
    } else {
      for (let k = 0; k < p.count; k++, io++) idx[io] = base + k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}
