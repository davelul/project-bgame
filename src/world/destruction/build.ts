/**
 * Gjør bit-beskrivelsene om til Three.js-mesher og Rapier-colliders.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { solidPaint } from '../painted/paint';
import type { PieceMaterial, PieceSpec } from './pieces';

/** Malt treverk og stein: ujevne penselstrøk som følger biten. */
const paint = (color: string, strokes = 0.5, extra: THREE.MeshLambertMaterialParameters = {}, moss = 0) =>
  solidPaint(color, { strokes, strokes3d: true, moss: moss ? { color: '#6f9c38', amount: moss } : undefined }, extra);

export const MATERIALS: Record<PieceMaterial, THREE.MeshLambertMaterial> = {
  wood: paint('#b07a48', 0.6),
  woodDark: paint('#87593a', 0.6),
  woodLight: paint('#d09a62', 0.5),
  stone: paint('#a3a39c', 0.45, {}, 0.55),
  stoneDark: paint('#83848a', 0.45, {}, 0.55),
  metal: paint('#666a78', 0.2),
  brass: paint('#d2aa52', 0.2),
  roof: paint('#bd5f45', 0.5, {}, 0.5),
  roofDark: paint('#96483a', 0.5, {}, 0.5),
  moss: paint('#7aa652', 0.5),
  mossDark: paint('#5d8742', 0.5),
  glass: paint('#bfe3f2', 0, { transparent: true, opacity: 0.38, depthWrite: false }),
  cloth: paint('#c04a40', 0.3),
  linen: paint('#f1e8d4', 0.3),
  blue: paint('#5078b0', 0.3),
  green: paint('#559861', 0.3),
  ember: paint('#ff8a3a', 0.2, { emissive: '#ff6a1a', emissiveIntensity: 1.6 }),
  potion: paint('#b07cff', 0.1, { emissive: '#7d3bff', emissiveIntensity: 0.6 }),
};

/** Hvor tungt hvert materiale er (kg/m³). Litt lettere enn i virkeligheten, så bitene flyr fint. */
export const DENSITY: Record<PieceMaterial, number> = {
  wood: 380,
  woodDark: 380,
  woodLight: 380,
  stone: 1600,
  stoneDark: 1600,
  metal: 2500,
  brass: 2500,
  roof: 600,
  roofDark: 600,
  moss: 500,
  mossDark: 500,
  glass: 1200,
  cloth: 200,
  linen: 200,
  blue: 300,
  green: 300,
  ember: 300,
  potion: 900,
};

/** Hvilken lyd en bit lager. */
export function soundMaterial(m: PieceMaterial): 'wood' | 'stone' | 'metal' {
  if (m === 'stone' || m === 'stoneDark' || m === 'glass' || m === 'potion') return 'stone';
  if (m === 'metal' || m === 'brass') return 'metal';
  return 'wood';
}

const geoCache = new Map<string, THREE.BufferGeometry>();

export function pieceGeometry(p: PieceSpec): THREE.BufferGeometry {
  if (p.shape === 'hull') {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < p.points.length; i += 3) pts.push(new THREE.Vector3(p.points[i], p.points[i + 1], p.points[i + 2]));
    return new ConvexGeometry(pts);
  }
  const key =
    p.shape === 'box' ? `b${p.half.map((v) => v.toFixed(3)).join(',')}` : p.shape === 'ring' ? `r${p.radius.toFixed(3)},${p.tube.toFixed(3)}` : `c${p.radius.toFixed(3)},${p.halfHeight.toFixed(3)}`;
  let g = geoCache.get(key);
  if (!g) {
    if (p.shape === 'box') g = new THREE.BoxGeometry(p.half[0] * 2, p.half[1] * 2, p.half[2] * 2);
    else if (p.shape === 'ring') g = new THREE.TorusGeometry(p.radius, p.tube, 4, 14).rotateX(Math.PI / 2);
    else g = new THREE.CylinderGeometry(p.radius, p.radius, p.halfHeight * 2, 10);
    geoCache.set(key, g);
  }
  return g;
}

export function pieceMesh(p: PieceSpec): THREE.Mesh {
  const m = new THREE.Mesh(pieceGeometry(p), MATERIALS[p.material]);
  m.position.set(...p.pos);
  m.rotation.set(...p.rot);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Collider-form for en bit, sentrert i biten. */
export function pieceCollider(R: typeof RAPIER, p: PieceSpec): RAPIER.ColliderDesc | null {
  if (p.shape === 'box') return R.ColliderDesc.cuboid(...p.half);
  if (p.shape === 'cylinder') return R.ColliderDesc.cylinder(p.halfHeight, p.radius);
  if (p.shape === 'ring') return R.ColliderDesc.cylinder(p.tube, p.radius + p.tube);
  return R.ColliderDesc.convexHull(new Float32Array(p.points));
}

/** Omtrentlig volum (m³), for å gi bitene riktig masse. */
export function pieceVolume(p: PieceSpec): number {
  if (p.shape === 'box') return 8 * p.half[0] * p.half[1] * p.half[2];
  if (p.shape === 'cylinder') return Math.PI * p.radius * p.radius * p.halfHeight * 2;
  if (p.shape === 'ring') return 2 * Math.PI * p.radius * Math.PI * p.tube * p.tube;
  let m = 0;
  for (let i = 0; i < p.points.length; i += 3) m = Math.max(m, Math.hypot(p.points[i], p.points[i + 1], p.points[i + 2]));
  return 0.5 * (4 / 3) * Math.PI * m * m * m;
}
