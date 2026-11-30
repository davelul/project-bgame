import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { valueNoise2D } from '../../core/random';
import type { PaintPalette } from './paint';

/** Grå stein med kjølige skygger og varme høylys. */
export const ROCK_PALETTE: PaintPalette = { shadow: '#474c5e', mid: '#777c88', light: '#aeada3', highlight: '#e4dfca' };

/**
 * En rund, ujevn kampestein med myke former: store buler, små søkk og litt
 * flatere sider enn en kule. `detail` = hvor fin formen er (3 holder på avstand).
 */
export function boulder(rng: () => number, r: number, squash: number, detail = 3): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.getAttribute('position');
  const seed = Math.floor(rng() * 1000);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = valueNoise2D(v.x * 1.3 + v.y * 0.7, v.z * 1.3 - v.y * 0.5, seed) * 0.5 + valueNoise2D(v.x * 3.1 - v.z, v.y * 3.1 + v.z, seed + 7) * 0.2;
    const k = 0.72 + n * 0.62;
    const box = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z));
    v.multiplyScalar(k * (0.82 + 0.18 / box));
    pos.setXYZ(i, v.x * r, v.y * r * squash, v.z * r);
  }
  g.computeVertexNormals();
  return g;
}
