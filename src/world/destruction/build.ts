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
  // Malte props: tegnes egentlig med prop-materialet (world/props/paintedPieces.ts);
  // disse brukes bare der koden trenger et vanlig materiale (kutt-snittflater).
  oak: paint('#bd833e', 0.6),
  oakDark: paint('#7d5232', 0.6),
  oakLight: paint('#d39a55', 0.5),
  iron: paint('#585c66', 0.2),
  granite: paint('#9c9b94', 0.45),
  slate: paint('#8e9089', 0.45),
  crackCoal: paint('#232124', 0.2),
  mossProp: paint('#669138', 0.5),
  crystal: paint('#7ef4ff', 0.1, { emissive: '#3fc8e0', emissiveIntensity: 0.7 }),
  mushroom: paint('#d9783a', 0.2),
  stem: paint('#efe1c4', 0.2),
  burnt: paint('#4a3020', 0.3),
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
  oak: 420,
  oakDark: 420,
  oakLight: 420,
  iron: 2500,
  granite: 1600,
  slate: 1500,
  crackCoal: 1600,
  mossProp: 400,
  crystal: 1300,
  mushroom: 300,
  stem: 300,
  burnt: 380,
};

/** Hvilken lyd en bit lager. */
export function soundMaterial(m: PieceMaterial): 'wood' | 'stone' | 'metal' {
  if (m === 'stone' || m === 'stoneDark' || m === 'glass' || m === 'potion' || m === 'granite' || m === 'slate' || m === 'crackCoal' || m === 'crystal') return 'stone';
  if (m === 'metal' || m === 'brass' || m === 'iron') return 'metal';
  return 'wood';
}

const geoCache = new Map<string, THREE.BufferGeometry>();

export function pieceGeometry(p: PieceSpec): THREE.BufferGeometry {
  if (p.shape === 'stave' || p.shape === 'band') {
    const key = p.shape === 'stave' ? `s${[p.halfW, p.halfHeight, p.thick, p.bulge, p.taper].map((v) => v.toFixed(3)).join(',')}` : `n${[p.radius, p.halfHeight, p.thick].map((v) => v.toFixed(3)).join(',')}`;
    let g = geoCache.get(key);
    if (!g) geoCache.set(key, (g = p.shape === 'stave' ? staveGeometry(p) : bandGeometry(p)));
    return g;
  }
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

/**
 * Lukket form av firkanter: `rings` er tverrsnitt (like mange hjørner hver),
 * som bindes sammen, og endene lukkes. Trekantene snus så de peker bort fra
 * midten av tverrsnittet de hører til.
 */
function loft(rings: THREE.Vector3[][], capEnds: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const centres = rings.map((r) => r.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / r.length));
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ref: THREE.Vector3) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const mid = new THREE.Vector3().add(a).add(b).add(c).multiplyScalar(1 / 3);
    if (n.dot(mid.sub(ref)) < 0) pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    else pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  const k = rings[0]!.length;
  for (let j = 0; j < rings.length - 1; j++) {
    const ref = centres[j]!.clone().add(centres[j + 1]!).multiplyScalar(0.5);
    for (let i = 0; i < k; i++) {
      const a = rings[j]![i]!, b = rings[j]![(i + 1) % k]!, c = rings[j + 1]![(i + 1) % k]!, d = rings[j + 1]![i]!;
      tri(a, b, c, ref);
      tri(a, c, d, ref);
    }
  }
  if (capEnds) {
    for (const j of [0, rings.length - 1]) {
      const ring = rings[j]!;
      const other = centres[j === 0 ? 1 : rings.length - 2]!;
      for (let i = 1; i < k - 1; i++) tri(ring[0]!, ring[i]!, ring[i + 1]!, other);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Tønnestav: buet utover på midten, smalere i endene. */
function staveGeometry(p: Extract<PieceSpec, { shape: 'stave' }>): THREE.BufferGeometry {
  const rows = 10;
  const rings: THREE.Vector3[][] = [];
  for (let j = 0; j <= rows; j++) {
    const t = (j / rows) * 2 - 1;
    const y = t * p.halfHeight;
    const k = 1 - t * t;
    const z = p.bulge * k - p.bulge * 0.5;
    const w = p.halfW * (p.taper + (1 - p.taper) * k);
    const wi = w * 0.9;
    rings.push([new THREE.Vector3(-w, y, z), new THREE.Vector3(w, y, z), new THREE.Vector3(wi, y, z - p.thick), new THREE.Vector3(-wi, y, z - p.thick)]);
  }
  return loft(rings, true);
}

/** Flatt jernbånd: et rektangel dreid rundt y-aksen. */
function bandGeometry(p: Extract<PieceSpec, { shape: 'band' }>): THREE.BufferGeometry {
  const seg = 28;
  const pos: number[] = [];
  const r0 = p.radius, r1 = p.radius + p.thick, h = p.halfHeight;
  // Ytre kant litt avrundet (hamret bånd): midten stikker en anelse ut
  const prof: [number, number][] = [[r0, -h], [r1 - p.thick * 0.2, -h], [r1, -h * 0.55], [r1, h * 0.55], [r1 - p.thick * 0.2, h], [r0, h]];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    for (let q = 0; q < prof.length; q++) {
      const [ra, ya] = prof[q]!;
      const [rb, yb] = prof[(q + 1) % prof.length]!;
      // Firkant (a0,a)-(a1,a)-(a1,b)-(a0,b), vendt utover fra tverrsnittets midte
      const A = [ra * s0, ya, ra * c0], B = [ra * s1, ya, ra * c1], C = [rb * s1, yb, rb * c1], D = [rb * s0, yb, rb * c0];
      pos.push(...A, ...C, ...B, ...A, ...D, ...C);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // Sjekk retningen én gang: første trekant skal peke bort fra midten av tverrsnittet
  const n = g.getAttribute('normal');
  const pa = g.getAttribute('position');
  const mid = new THREE.Vector3((r0 + r1) / 2 * Math.sin(Math.PI / seg), 0, (r0 + r1) / 2 * Math.cos(Math.PI / seg));
  const v = new THREE.Vector3(pa.getX(0), pa.getY(0), pa.getZ(0)).sub(mid);
  if (v.dot(new THREE.Vector3(n.getX(0), n.getY(0), n.getZ(0))) < 0) {
    for (let i = 0; i < pa.count; i += 3) {
      for (let c = 0; c < 3; c++) {
        const t = pa.getComponent(i + 1, c);
        pa.setComponent(i + 1, c, pa.getComponent(i + 2, c));
        pa.setComponent(i + 2, c, t);
      }
    }
    g.computeVertexNormals();
  }
  return g;
}

/** Collider-form for en bit, sentrert i biten. */
export function pieceCollider(R: typeof RAPIER, p: PieceSpec): RAPIER.ColliderDesc | null {
  if (p.shape === 'box') return R.ColliderDesc.cuboid(...p.half);
  if (p.shape === 'cylinder') return R.ColliderDesc.cylinder(p.halfHeight, p.radius);
  if (p.shape === 'ring') return R.ColliderDesc.cylinder(p.tube, p.radius + p.tube);
  if (p.shape === 'band') return R.ColliderDesc.cylinder(p.halfHeight, p.radius + p.thick);
  if (p.shape === 'stave') return R.ColliderDesc.convexHull(new Float32Array(pieceGeometry(p).getAttribute('position').array as ArrayLike<number>));
  return R.ColliderDesc.convexHull(new Float32Array(p.points));
}

/** Omtrentlig volum (m³), for å gi bitene riktig masse. */
export function pieceVolume(p: PieceSpec): number {
  if (p.shape === 'box') return 8 * p.half[0] * p.half[1] * p.half[2];
  if (p.shape === 'cylinder') return Math.PI * p.radius * p.radius * p.halfHeight * 2;
  if (p.shape === 'ring') return 2 * Math.PI * p.radius * Math.PI * p.tube * p.tube;
  if (p.shape === 'band') return 2 * Math.PI * p.radius * p.halfHeight * 2 * p.thick;
  if (p.shape === 'stave') return 8 * p.halfW * p.halfHeight * p.thick;
  let m = 0;
  for (let i = 0; i < p.points.length; i += 3) m = Math.max(m, Math.hypot(p.points[i], p.points[i + 1], p.points[i + 2]));
  return 0.5 * (4 / 3) * Math.PI * m * m * m;
}
