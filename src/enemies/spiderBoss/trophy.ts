/**
 * Troféet fra The Spider: en liten, håndmalt tresnelle viklet tett med
 * lysende, hvit-lavendel silketråd, og en glødende turkis sopp som spirer
 * opp fra kanten.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { curve, tube } from '../../player/apprentice/build';
import { addOutline } from '../../world/painted/outline';
import { solidPaint } from '../../world/painted/paint';
import { plain, tint } from './shapes';

/** Snella med The Spider's Silk. Omtrent én enhet i radius. */
export function buildSilk(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'silk';
  const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Snella: to brede endeskiver og en smal kjerne, i varmt tre
  const woodLight = new THREE.Color('#c99a62');
  const woodDark = new THREE.Color('#8a5f38');
  const profile: [number, number][] = [[0.001, -0.82], [0.8, -0.82], [0.86, -0.74], [0.8, -0.64], [0.36, -0.6], [0.36, 0.6], [0.8, 0.64], [0.86, 0.74], [0.8, 0.82], [0.2, 0.82], [0.2, 0.7], [0.001, 0.7]];
  const spool = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  spool.computeVertexNormals();
  tint(spool, (p, _n, out) => out.copy(woodLight).lerp(woodDark, 0.5 + 0.5 * Math.sin(Math.atan2(p.z, p.x) * 9 + p.y * 3)));
  const wood = new THREE.Mesh(plain(spool), solidPaint('#ffffff', { wrap: 0.55, shade: 0.55, rim: 0.2 }, { vertexColors: true, side: THREE.DoubleSide }));
  wood.castShadow = true;
  g.add(addOutline(wood, 0.03, '#3d2a1c'));

  // Silken: en tykk vikling med tråder på kryss og tvers utenpå, og en løs ende som henger ned
  const silk: THREE.BufferGeometry[] = [];
  const body = new THREE.LatheGeometry([[0.37, -0.6], [0.6, -0.56], [0.68, -0.3], [0.7, 0], [0.68, 0.3], [0.6, 0.56], [0.37, 0.6]].map(([r, y]) => new THREE.Vector2(r!, y!)), 28);
  body.computeVertexNormals();
  silk.push(plain(body));
  for (let i = 0; i < 7; i++) {
    const pts: THREE.Vector3[] = [];
    const tilt = (i % 2 ? 1 : -1) * (0.12 + (i % 3) * 0.06);
    const y0 = -0.42 + (i / 6) * 0.84;
    for (let k = 0; k <= 28; k++) {
      const a = (k / 28) * Math.PI * 2 + i;
      const y = y0 + Math.sin(a) * tilt;
      const r = 0.705 - 0.5 * Math.max(0, Math.abs(y) - 0.3) ** 1.5 + 0.012;
      pts.push(v3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    silk.push(plain(tube(pts, () => 0.022, 5)));
  }
  silk.push(plain(tube(curve([v3(0.7, -0.2, 0.1), v3(0.9, -0.5, 0.2), v3(0.82, -0.86, 0.36), v3(1.0, -1.02, 0.5)], 14), (t) => 0.02 * (1 - t * 0.5), 5)));
  const silkGeo = mergeGeometries(silk.map((s) => (s.deleteAttribute('uv'), s)))!;
  const thread = new THREE.Mesh(silkGeo, solidPaint('#f4f0ff', { wrap: 0.75, shade: 0.72, gloss: 0.5, rim: 0.4 }, { emissive: '#c9bdf0', emissiveIntensity: 0.45 }));
  thread.castShadow = true;
  g.add(addOutline(thread, 0.022, '#6f6690'));

  // En liten turkis sopp spirer opp fra kanten
  const stem = tube(curve([v3(0.5, 0.8, 0.1), v3(0.56, 1.0, 0.12), v3(0.5, 1.2, 0.08)], 8), (t) => 0.06 - 0.02 * t, 7);
  stem.deleteAttribute('uv');
  const stemMesh = new THREE.Mesh(stem, solidPaint('#efe6d6', { wrap: 0.6, shade: 0.6 }));
  g.add(addOutline(stemMesh, 0.018, '#3d2a1c'));
  const cap = new THREE.LatheGeometry([[0.03, 0.03], [0.2, 0.01], [0.3, -0.03], [0.32, 0.02], [0.26, 0.12], [0.14, 0.2], [0.001, 0.22]].map(([r, y]) => new THREE.Vector2(r!, y!)), 16);
  cap.computeVertexNormals();
  cap.rotateZ(0.25).translate(0.5, 1.2, 0.08);
  const capMesh = new THREE.Mesh(cap, solidPaint('#45e8cf', { wrap: 0.8, shade: 0.8, gloss: 0.4 }, { emissive: '#45e8cf', emissiveIntensity: 0.9, side: THREE.DoubleSide }));
  g.add(addOutline(capMesh, 0.018, '#12322e'));
  return g;
}
