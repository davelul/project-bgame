import * as THREE from 'three';
import { edgeTable, triTable } from 'three/examples/jsm/objects/MarchingCubes.js';

/**
 * «Leire» i kode: kroppen beskrives som myke klumper (avrundede kjegler) som
 * smelter sammen der de møtes, og gjøres så om til én sammenhengende flate.
 * Slik blir skuldre, albuer og knær myke overganger i stedet for kuler og
 * sylindre som er limt sammen. Hver klump vet hvilket ledd den følger, så
 * flaten kan bøyes med skjelettet (skinning).
 */
export interface Clay {
  /** Verden → leddets eget rom i grunnstillingen. */
  inv: THREE.Matrix4;
  a: THREE.Vector3;
  b: THREE.Vector3;
  ra: number;
  rb: number;
  /** Klemmer formen flat langs leddets akser (1 = rund). */
  squash: THREE.Vector3;
  /** Hvor mykt den smelter sammen med resten (meter). */
  k: number;
  /** Hvilke ledd den følger: [indeks, vekt]. */
  bones: [number, number][];
  /** Omtrentlig kule rundt klumpen i verden, for å hoppe over den når vi er langt unna. */
  center: THREE.Vector3;
  reach: number;
}

const _p = new THREE.Vector3();
const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();

/** Avstand fra punktet til klumpen (negativ inni). */
function distance(c: Clay, x: number, y: number, z: number): number {
  _p.set(x, y, z).applyMatrix4(c.inv);
  const s = c.squash;
  _p.set(_p.x / s.x, _p.y / s.y, _p.z / s.z);
  _ab.subVectors(c.b, c.a).set(_ab.x / s.x, _ab.y / s.y, _ab.z / s.z);
  _ap.set(_p.x - c.a.x / s.x, _p.y - c.a.y / s.y, _p.z - c.a.z / s.z);
  const len2 = _ab.lengthSq();
  const t = len2 > 1e-10 ? Math.min(1, Math.max(0, _ap.dot(_ab) / len2)) : 0;
  const d = Math.hypot(_ap.x - _ab.x * t, _ap.y - _ab.y * t, _ap.z - _ab.z * t) - (c.ra + (c.rb - c.ra) * t);
  return d * Math.min(s.x, s.y, s.z);
}

export function field(clay: Clay[], x: number, y: number, z: number): number {
  let d = 1e9;
  for (const c of clay) {
    const dx = x - c.center.x;
    const dy = y - c.center.y;
    const dz = z - c.center.z;
    if (dx * dx + dy * dy + dz * dz > (c.reach + 0.12) * (c.reach + 0.12)) continue;
    const v = distance(c, x, y, z);
    // Myk sammensmelting
    const h = Math.max(c.k - Math.abs(d - v), 0) / c.k;
    d = Math.min(d, v) - h * h * c.k * 0.25;
  }
  return d;
}

/** Lager en klump i rommet til `bone` (som må stå i grunnstillingen). */
export function clay(bone: THREE.Object3D, index: [number, number][], a: [number, number, number], b: [number, number, number], ra: number, rb: number, k = 0.02, squash: [number, number, number] = [1, 1, 1]): Clay {
  bone.updateWorldMatrix(true, false);
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const center = va.clone().add(vb).multiplyScalar(0.5).applyMatrix4(bone.matrixWorld);
  return { inv: bone.matrixWorld.clone().invert(), a: va, b: vb, ra, rb, squash: new THREE.Vector3(...squash), k, bones: index, center, reach: va.distanceTo(vb) / 2 + Math.max(ra, rb) };
}

/**
 * Gjør klumpene om til én flate (marching cubes) med myke normaler og vekter
 * for opptil fire ledd per hjørne.
 */
export function sculpt(list: Clay[], cell: number): THREE.BufferGeometry {
  const box = new THREE.Box3();
  for (const c of list) box.expandByPoint(c.center.clone().addScalar(c.reach + cell * 2)).expandByPoint(c.center.clone().addScalar(-c.reach - cell * 2));
  const nx = Math.ceil((box.max.x - box.min.x) / cell);
  const ny = Math.ceil((box.max.y - box.min.y) / cell);
  const nz = Math.ceil((box.max.z - box.min.z) / cell);
  const sx = nx + 1;
  const sy = ny + 1;
  const values = new Float32Array(sx * sy * (nz + 1));
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) values[i + j * sx + k * sx * sy] = field(list, box.min.x + i * cell, box.min.y + j * cell, box.min.z + k * cell);

  const pos: number[] = [];
  const idx: number[] = [];
  const made = new Map<number, number>();
  // Hjørnene i en celle, og hvilke to hjørner hver kant går mellom
  const CX = [0, 1, 1, 0, 0, 1, 1, 0];
  const CY = [0, 0, 1, 1, 0, 0, 1, 1];
  const CZ = [0, 0, 0, 0, 1, 1, 1, 1];
  const EA = [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3];
  const EB = [1, 2, 3, 0, 5, 6, 7, 4, 4, 5, 6, 7];
  const vert = new Int32Array(12);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let cube = 0;
        for (let c = 0; c < 8; c++) if (values[i + CX[c]! + (j + CY[c]!) * sx + (k + CZ[c]!) * sx * sy]! < 0) cube |= 1 << c;
        const bits = edgeTable[cube]!;
        if (bits === 0) continue;
        for (let e = 0; e < 12; e++) {
          if (!(bits & (1 << e))) continue;
          const a = EA[e]!;
          const b = EB[e]!;
          const ax = i + CX[a]!;
          const ay = j + CY[a]!;
          const az = k + CZ[a]!;
          const bx = i + CX[b]!;
          const by = j + CY[b]!;
          const bz = k + CZ[b]!;
          const ia = ax + ay * sx + az * sx * sy;
          const ib = bx + by * sx + bz * sx * sy;
          const key = Math.min(ia, ib) * 3 + (ax !== bx ? 0 : ay !== by ? 1 : 2);
          let v = made.get(key);
          if (v === undefined) {
            const da = values[ia]!;
            const db = values[ib]!;
            const t = da / (da - db);
            v = pos.length / 3;
            pos.push(box.min.x + (ax + (bx - ax) * t) * cell, box.min.y + (ay + (by - ay) * t) * cell, box.min.z + (az + (bz - az) * t) * cell);
            made.set(key, v);
          }
          vert[e] = v;
        }
        for (let t = cube * 16; triTable[t]! !== -1; t += 3) idx.push(vert[triTable[t]!]!, vert[triTable[t + 1]!]!, vert[triTable[t + 2]!]!);
      }
    }
  }

  const count = pos.length / 3;
  const normal = new Float32Array(count * 3);
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const n = new THREE.Vector3();
  const e = cell * 0.5;
  const weights = new Map<number, number>();
  for (let v = 0; v < count; v++) {
    const x = pos[v * 3]!;
    const y = pos[v * 3 + 1]!;
    const z = pos[v * 3 + 2]!;
    n.set(field(list, x + e, y, z) - field(list, x - e, y, z), field(list, x, y + e, z) - field(list, x, y - e, z), field(list, x, y, z + e) - field(list, x, y, z - e)).normalize();
    normal.set([n.x, n.y, n.z], v * 3);
    // Vekter: de klumpene flaten ligger nærmest bestemmer hvilke ledd den følger
    weights.clear();
    for (const c of list) {
      const dx = x - c.center.x;
      const dy = y - c.center.y;
      const dz = z - c.center.z;
      if (dx * dx + dy * dy + dz * dz > (c.reach + 0.08) * (c.reach + 0.08)) continue;
      const g = Math.exp(-Math.max(0, distance(c, x, y, z)) / 0.016);
      for (const [bone, w] of c.bones) weights.set(bone, (weights.get(bone) ?? 0) + g * w);
    }
    const top = [...weights.entries()].sort((p, q) => q[1] - p[1]).slice(0, 4);
    const sum = top.reduce((s, w) => s + w[1], 0) || 1;
    top.forEach(([bone, w], s) => {
      skinIndex[v * 4 + s] = bone;
      skinWeight[v * 4 + s] = w / sum;
    });
  }
  // Trekantene skal vende ut (samme vei som normalen)
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    a.fromArray(pos, idx[t]! * 3);
    b.fromArray(pos, idx[t + 1]! * 3).sub(a);
    c.fromArray(pos, idx[t + 2]! * 3).sub(a);
    n.fromArray(normal, idx[t]! * 3);
    if (b.cross(c).dot(n) < 0) {
      const s = idx[t + 1]!;
      idx[t + 1] = idx[t + 2]!;
      idx[t + 2] = s;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geo.setIndex(idx);
  return geo;
}
