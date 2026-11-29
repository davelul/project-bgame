import * as THREE from 'three';

/** Små hjelpere for å bygge lavpoly-figurer av enkle former. */
const materials = new Map<string, THREE.MeshStandardMaterial>();

export function mat(color: string, opts: { emissive?: string; emissiveIntensity?: number; roughness?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? 1}|${opts.roughness ?? 0.8}`;
  let m = materials.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      flatShading: true,
      roughness: opts.roughness ?? 0.8,
      emissive: opts.emissive ?? '#000000',
      emissiveIntensity: opts.emissiveIntensity ?? 1,
    });
    materials.set(key, m);
  }
  return m;
}

export function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** Et ledd (pivot) med navn, så animasjonen kan finne det. */
export function joint(name: string, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  return g;
}

/** En lem som henger nedover fra leddet: lengde `len`, tykkelse fra `r0` til `r1`. */
export function limb(len: number, r0: number, r1: number, material: THREE.Material, sides = 6): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(r0, r1, len, sides);
  geo.translate(0, -len / 2, 0);
  return mesh(geo, material);
}

/** Spiss hatt med bøyd tupp, bygget av stablede kjegle-biter. */
export function pointyHat(height: number, baseRadius: number, brimRadius: number, color: string, bend: number): THREE.Group {
  const hat = new THREE.Group();
  const m = mat(color, { roughness: 0.75 });
  const brim = mesh(new THREE.CylinderGeometry(brimRadius, brimRadius * 1.02, 0.035, 12), m);
  hat.add(brim);

  const segments = 4;
  let parent: THREE.Object3D = hat;
  let r = baseRadius;
  const segH = height / segments;
  for (let i = 0; i < segments; i++) {
    const top = i === segments - 1 ? 0.005 : r * 0.72;
    const seg = joint(`hat-${i}`, 0, i === 0 ? 0.015 : segH, 0);
    const geo = new THREE.CylinderGeometry(top, r, segH, 9);
    geo.translate(0, segH / 2, 0);
    seg.add(mesh(geo, m));
    seg.rotation.x = i === 0 ? 0 : -bend * (i / segments);
    parent.add(seg);
    parent = seg;
    r = top;
  }
  hat.name = 'hat';
  return hat;
}
