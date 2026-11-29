/**
 * Gjør bit-beskrivelsene om til Three.js-mesher og Rapier-colliders.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import type { PieceMaterial, PieceSpec } from './pieces';

const std = (color: string, roughness = 0.9, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness, ...extra });

export const MATERIALS: Record<PieceMaterial, THREE.MeshStandardMaterial> = {
  wood: std('#a9713f', 0.85),
  woodDark: std('#7d4f2a'),
  woodLight: std('#c99055', 0.85),
  stone: std('#9aa0a8', 0.95),
  stoneDark: std('#767b84', 0.95),
  metal: std('#5b5e6b', 0.45, { metalness: 0.6 }),
  brass: std('#c9a24a', 0.4, { metalness: 0.7 }),
  roof: std('#b5573f', 0.85),
  roofDark: std('#8f4232', 0.85),
  moss: std('#6f9a4c', 0.95),
  mossDark: std('#557d3b', 0.95),
  glass: std('#bfe3f2', 0.15, { transparent: true, opacity: 0.38, depthWrite: false }),
  cloth: std('#b8443a', 0.95),
  linen: std('#efe6d2', 0.95),
  blue: std('#4a6fa5', 0.9),
  green: std('#4f8f5a', 0.9),
  ember: std('#ff8a3a', 0.8, { emissive: '#ff6a1a', emissiveIntensity: 1.6 }),
  potion: std('#b07cff', 0.25, { emissive: '#7d3bff', emissiveIntensity: 0.6 }),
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
