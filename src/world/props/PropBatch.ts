/**
 * Tegner alle kasser, tønner og knusbare steiner samlet: én BatchedMesh for
 * selve tingene og én for konturene, uansett hvor mange det er. Hver ting er
 * en «instans» med sin egen plassering, og bytter til den skadde formen når
 * livet er under halvparten.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PieceSpec } from '../destruction/pieces';
import { hasOutline, outlineGeometry, paintedGeometry, propMaterial, propOutlineMaterial } from './paintedPieces';
import type { PropModel } from './propModels';

/** Alle bitene slått sammen til én form, i tingens eget rom. */
function bake(pieces: PieceSpec[], outline: boolean): THREE.BufferGeometry {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3();
  const list: THREE.BufferGeometry[] = [];
  for (const p of pieces) {
    if (outline && !hasOutline(p)) continue;
    const g = (outline ? outlineGeometry(p) : paintedGeometry(p)).clone();
    g.applyMatrix4(m.compose(v.set(...p.pos), q.setFromEuler(e.set(...p.rot)), one));
    list.push(g);
  }
  const merged = mergeGeometries(list)!;
  for (const g of list) g.dispose();
  return merged;
}

interface Shapes {
  main: number;
  line: number;
}

export class PropBatch {
  readonly mesh: THREE.BatchedMesh;
  readonly outline: THREE.BatchedMesh;
  /** Løse biter fra knuste props, også tegnet samlet. */
  readonly debrisMesh: THREE.BatchedMesh;
  readonly debrisOutline: THREE.BatchedMesh;
  private readonly shapes = new Map<PieceSpec[], Shapes>();
  private readonly pieceShapes = new Map<PieceSpec, Shapes>();
  private readonly loose = new Map<THREE.Object3D, [number, number]>();
  private readonly m = new THREE.Matrix4();

  constructor(models: PropModel[], maxInstances = 512, maxDebris = 600) {
    const mains: [PieceSpec[], THREE.BufferGeometry][] = [];
    const lines: THREE.BufferGeometry[] = [];
    let mv = 0;
    let lv = 0;
    let li = 0;
    for (const model of models) {
      for (const pieces of [model.pieces, model.damaged]) {
        if (mains.some(([p]) => p === pieces)) continue;
        const g = bake(pieces, false);
        const o = bake(pieces, true);
        mains.push([pieces, g]);
        lines.push(o);
        mv += g.getAttribute('position').count;
        lv += o.getAttribute('position').count;
        li += o.index!.count;
      }
    }
    this.mesh = new THREE.BatchedMesh(maxInstances, mv, mv * 2, propMaterial);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'props-painted';
    this.outline = new THREE.BatchedMesh(maxInstances, lv, li, propOutlineMaterial);
    this.outline.name = 'props-outline';
    this.outline.raycast = () => {};
    // Hver løse bit for seg (i bitens eget rom)
    const loose: PieceSpec[] = [];
    let dv = 0, ov = 0, oi = 0;
    for (const [pieces] of mains) {
      for (const p of pieces) {
        if (p.decor || loose.includes(p)) continue;
        loose.push(p);
        dv += paintedGeometry(p).getAttribute('position').count;
        if (hasOutline(p)) {
          const o = outlineGeometry(p);
          ov += o.getAttribute('position').count;
          oi += o.index!.count;
        }
      }
    }
    this.debrisMesh = new THREE.BatchedMesh(maxDebris, dv, dv * 2, propMaterial);
    this.debrisMesh.castShadow = true;
    this.debrisMesh.receiveShadow = true;
    this.debrisMesh.name = 'props-debris';
    this.debrisOutline = new THREE.BatchedMesh(maxDebris, Math.max(1, ov), Math.max(1, oi), propOutlineMaterial);
    this.debrisOutline.name = 'props-debris-outline';
    this.debrisOutline.raycast = () => {};
    // Bitene uten kontur får en tom kontur-form, så instansene følges ad
    const none = new THREE.BufferGeometry();
    none.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    none.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    none.setIndex([0, 1, 2]);
    let noLine = -1;
    for (const p of loose) {
      let line: number;
      if (hasOutline(p)) line = this.debrisOutline.addGeometry(outlineGeometry(p));
      else line = noLine >= 0 ? noLine : (noLine = this.debrisOutline.addGeometry(none, 3, 3));
      this.pieceShapes.set(p, { main: this.debrisMesh.addGeometry(paintedGeometry(p)), line });
    }

    mains.forEach(([pieces, g], i) => {
      const line = lines[i]!;
      this.shapes.set(pieces, { main: this.mesh.addGeometry(g), line: this.outline.addGeometry(line) });
      g.dispose();
      line.dispose();
    });
  }

  /** Legger til en ting med denne formen. Gir et håndtak til `move`, `reshape` og `remove`. */
  add(pieces: PieceSpec[]): [number, number] {
    const s = this.shapes.get(pieces)!;
    return [this.mesh.addInstance(s.main), this.outline.addInstance(s.line)];
  }

  /** Bytter formen (f.eks. til den skadde). */
  reshape(id: [number, number], pieces: PieceSpec[]): void {
    const s = this.shapes.get(pieces);
    if (!s) return;
    this.mesh.setGeometryIdAt(id[0], s.main);
    this.outline.setGeometryIdAt(id[1], s.line);
  }

  move(id: [number, number], object: THREE.Object3D): void {
    object.updateWorldMatrix(true, false);
    const visible = object.visible && (!object.parent || object.parent.visible);
    this.mesh.setVisibleAt(id[0], visible);
    this.outline.setVisibleAt(id[1], visible);
    if (!visible) return;
    this.m.copy(object.matrixWorld);
    this.mesh.setMatrixAt(id[0], this.m);
    this.outline.setMatrixAt(id[1], this.m);
  }

  remove(id: [number, number]): void {
    this.mesh.deleteInstance(id[0]);
    this.outline.deleteInstance(id[1]);
  }

  /**
   * En løs bit (fra en knust prop) som skal tegnes samlet. `obj` er biten
   * slik fysikken flytter den (den tegnes ikke selv). Gir false hvis biten
   * ikke kan tegnes her (da må den tegnes for seg selv).
   */
  addDebris(spec: PieceSpec, obj: THREE.Object3D): boolean {
    const s = this.pieceShapes.get(spec);
    if (!s || this.debrisMesh.instanceCount >= this.debrisMesh.maxInstanceCount) return false;
    const id: [number, number] = [this.debrisMesh.addInstance(s.main), this.debrisOutline.addInstance(s.line)];
    this.loose.set(obj, id);
    this.moveDebris(id, obj);
    return true;
  }

  removeDebris(obj: THREE.Object3D): void {
    const id = this.loose.get(obj);
    if (!id) return;
    this.loose.delete(obj);
    this.debrisMesh.deleteInstance(id[0]);
    this.debrisOutline.deleteInstance(id[1]);
  }

  private moveDebris(id: [number, number], obj: THREE.Object3D): void {
    obj.updateWorldMatrix(true, false);
    this.debrisMesh.setMatrixAt(id[0], obj.matrixWorld);
    this.debrisOutline.setMatrixAt(id[1], obj.matrixWorld);
  }

  /** Flytter de løse bitene dit fysikken har dem. Kalles hver frame. */
  syncDebris(): void {
    for (const [obj, id] of this.loose) this.moveDebris(id, obj);
  }
}
