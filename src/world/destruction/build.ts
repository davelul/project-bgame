/**
 * Gjør bit-beskrivelsene om til Three.js-mesher og Rapier-colliders.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lookGeometry } from '../buildings/looks';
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
  // Hyttene: fargene i hjørnene (bark, endeved, hver takstein) ganges med disse
  log: paint('#b57a3a', 0.55, { vertexColors: true }),
  beam: paint('#6a4529', 0.55, { vertexColors: true }),
  tile: paint('#b35238', 0.3, { vertexColors: true }),
  masonry: paint('#9b9387', 0.4, { vertexColors: true }),
  turf: paint('#5e8a33', 0.5, { vertexColors: true }),
  herb: paint('#5f9a3c', 0.4, { vertexColors: true }),
  petal: paint('#ffffff', 0.25, { vertexColors: true }),
  iron: paint('#3a302a', 0.2),
  glassWarm: paint('#ffd58a', 0, { transparent: true, opacity: 0.66, depthWrite: false, emissive: '#ff9f2e', emissiveIntensity: 0.5 }),
  potionCyan: paint('#7ff4ff', 0.1, { emissive: '#22d8ee', emissiveIntensity: 0.7 }),
  potionGreen: paint('#7ef0a6', 0.1, { emissive: '#1fcf6a', emissiveIntensity: 0.7 }),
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
  log: 380,
  beam: 380,
  tile: 900,
  masonry: 1600,
  turf: 500,
  herb: 200,
  petal: 200,
  iron: 2500,
  glassWarm: 1200,
  potionCyan: 900,
  potionGreen: 900,
};

/** Hvilken lyd en bit lager. */
export function soundMaterial(m: PieceMaterial): 'wood' | 'stone' | 'metal' {
  if (m === 'stone' || m === 'stoneDark' || m === 'glass' || m === 'potion' || m === 'masonry' || m === 'tile' || m === 'glassWarm' || m === 'potionCyan' || m === 'potionGreen') return 'stone';
  if (m === 'metal' || m === 'brass' || m === 'iron') return 'metal';
  return 'wood';
}

const geoCache = new Map<string, THREE.BufferGeometry>();

/** Hvit farge i hjørnene (eller `tint`), så alle bitene har samme egenskaper og kan slås sammen. */
function withColor(g: THREE.BufferGeometry, tint?: string): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const c = tint ? new THREE.Color(tint) : null;
  const arr = new Float32Array(n * 3);
  const old = g.getAttribute('color');
  for (let i = 0; i < n; i++) {
    const r = old ? old.getX(i) : 1;
    const gg = old ? old.getY(i) : 1;
    const b = old ? old.getZ(i) : 1;
    arr[i * 3] = r * (c ? c.r : 1);
    arr[i * 3 + 1] = gg * (c ? c.g : 1);
    arr[i * 3 + 2] = b * (c ? c.b : 1);
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/**
 * Formen til en bit. Hver form har posisjon, normal og farge. Skrog (hull)
 * lages på nytt hver gang og må kastes av den som spør; resten deles.
 */
export function pieceGeometry(p: PieceSpec): THREE.BufferGeometry {
  if (p.shape === 'hull') {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < p.points.length; i += 3) pts.push(new THREE.Vector3(p.points[i], p.points[i + 1], p.points[i + 2]));
    return withColor(new ConvexGeometry(pts), p.tint);
  }
  const dims = p.shape === 'box' ? p.half : p.shape === 'ring' ? [p.radius, p.tube] : [p.radius, p.halfHeight];
  const look = p.look && p.shape !== 'ring' ? p.look : undefined;
  const key = `${p.shape[0]}${dims.map((v) => v.toFixed(3)).join(',')}${look ? `|${look.kind},${look.seed ?? 0},${look.a ?? 0},${look.b ?? 0}` : ''}${p.tint ? `|${p.tint}` : ''}`;
  let g = geoCache.get(key);
  if (!g) {
    if (look) g = lookGeometry(p.shape as 'box' | 'cylinder', dims, look);
    else if (p.shape === 'box') g = new THREE.BoxGeometry(p.half[0] * 2, p.half[1] * 2, p.half[2] * 2);
    else if (p.shape === 'ring') g = new THREE.TorusGeometry(p.radius, p.tube, 6, 16).rotateX(Math.PI / 2);
    else g = new THREE.CylinderGeometry(p.radius, p.radius, p.halfHeight * 2, 12);
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
    withColor(g, p.tint);
    g.computeBoundingSphere();
    geoCache.set(key, g);
  }
  return g;
}

/** Konturfarge for hyttene: tynn, varm brun (som tusj i en tegnefilm). */
export const OUTLINE = { thickness: 0.016, color: '#2b1e16' } as const;

/**
 * Formen bak konturen: alle bitene med myke normaler (hjørnene delt), så
 * den vrengte kopien blir hel rundt kantene. Glass og glør får ingen kontur.
 */
export function outlineGeometry(pieces: PieceSpec[]): THREE.BufferGeometry | null {
  const list: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3();
  for (const p of pieces) {
    if (p.material === 'glass' || p.material === 'glassWarm' || p.material === 'ember') continue;
    // Torvlagene på taket glir over i hverandre; streker mellom dem ser ut som sprekker
    if (p.look?.kind === 'turf') continue;
    const reachMin = p.shape === 'box' ? Math.min(...p.half) : p.shape === 'ring' ? p.tube : p.shape === 'cylinder' ? p.radius : 1;
    // Bitte små ting (blomster, bokrygger) blir bare svarte prikker med kontur
    if (reachMin < 0.012) continue;
    // Stokker, planker og enkle former: konturen av den enkle formen holder (og er mye billigere)
    const simple = !p.look || p.look.kind === 'log' || p.look.kind === 'plank';
    const src =
      simple && p.shape === 'box'
        ? new THREE.BoxGeometry(p.half[0] * 2, p.half[1] * 2, p.half[2] * 2)
        : simple && p.shape === 'cylinder'
          ? new THREE.CylinderGeometry(p.radius, p.radius, p.halfHeight * 2, 10)
          : pieceGeometry(p);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position').clone());
    if (src.index) g.setIndex(src.index.clone());
    if (p.shape === 'hull' || (simple && p.shape !== 'ring')) src.dispose();
    const merged = mergeVertices(g, 1e-3);
    g.dispose();
    merged.computeVertexNormals();
    merged.applyMatrix4(m.compose(v.set(...p.pos), q.setFromEuler(e.set(...p.rot)), one));
    list.push(merged.index ? merged.toNonIndexed() : merged);
    if (merged.index) merged.dispose();
  }
  if (!list.length) return null;
  const out = mergeGeometries(list);
  for (const l of list) l.dispose();
  return out;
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
