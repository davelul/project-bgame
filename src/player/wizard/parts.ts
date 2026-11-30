import * as THREE from 'three';

import { addOutline } from '../../world/painted/outline';
import { solidPaint } from '../../world/painted/paint';

/** Små hjelpere for å bygge malte figurer av myke, runde former. */
const materials = new Map<string, THREE.MeshLambertMaterial>();

export function mat(color: string, opts: { emissive?: string; emissiveIntensity?: number; roughness?: number; side?: THREE.Side; flat?: boolean } = {}): THREE.MeshLambertMaterial {
  const key = `${color}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? 1}|${opts.side ?? 0}|${opts.flat ? 1 : 0}`;
  let m = materials.get(key);
  if (!m) {
    m = solidPaint(color, { wrap: 0.55, soft: 0.05, shade: 0.5, rim: 0.35 }, { emissive: opts.emissive ?? '#000000', emissiveIntensity: opts.emissiveIntensity ?? 1, side: opts.side ?? THREE.FrontSide, flatShading: !!opts.flat });
    materials.set(key, m);
  }
  return m;
}

/** En del av figuren. `outline` = tegn mørk kontur rundt (ikke på små detaljer). */
export function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, outline = false): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  if (outline) addOutline(m);
  return m;
}

/** En kule strukket til en avlang, myk form. */
export function blob(r: number, sx = 1, sy = 1, sz = 1, detail = 12): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, detail, Math.max(6, Math.round(detail * 0.7))).scale(sx, sy, sz);
}

/** Et ledd (pivot) med navn, så animasjonen kan finne det. */
export function joint(name: string, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  return g;
}

/** En lem som henger nedover fra leddet: lengde `len`, tykkelse fra `r0` til `r1`, rund i begge ender. */
export function limb(len: number, r0: number, r1: number, material: THREE.Material, sides = 10): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(r0, r1, len, sides, 1, true);
  geo.translate(0, -len / 2, 0);
  const m = mesh(geo, material, 0, 0, 0, true);
  // Runde ledd i begge ender, så lemmen henger sammen når den bøyes
  m.add(mesh(blob(r0 * 1.02), material, 0, 0, 0));
  m.add(mesh(blob(r1 * 1.02), material, 0, -len, 0));
  return m;
}

/** Spiss, slapp trollmannshatt med bred, bølget brem og bøyd tupp. */
export function pointyHat(height: number, baseRadius: number, brimRadius: number, color: string, bend: number): THREE.Group {
  const hat = new THREE.Group();
  const m = mat(color);
  const brimGeo = new THREE.CylinderGeometry(brimRadius, brimRadius * 1.02, 0.03, 20, 1);
  const bp = brimGeo.getAttribute('position');
  for (let i = 0; i < bp.count; i++) {
    const r = Math.hypot(bp.getX(i), bp.getZ(i));
    if (r < 0.01) continue;
    const a = Math.atan2(bp.getZ(i), bp.getX(i));
    // Bremmen henger litt og bølger rundt kanten
    bp.setY(i, bp.getY(i) - 0.035 + Math.sin(a * 3 + 0.7) * 0.022 + Math.sin(a * 5) * 0.01);
  }
  brimGeo.computeVertexNormals();
  hat.add(mesh(brimGeo, m, 0, 0, 0, true));

  const segments = 6;
  let parent: THREE.Object3D = hat;
  let r = baseRadius;
  const segH = height / segments;
  for (let i = 0; i < segments; i++) {
    const top = i === segments - 1 ? 0.012 : r * 0.78;
    const seg = joint(`hat-${i}`, 0, i === 0 ? 0.005 : segH, 0);
    const geo = new THREE.CylinderGeometry(top, r, segH * 1.04, 14, 1, true);
    geo.translate(0, segH / 2, 0);
    seg.add(mesh(geo, m, 0, 0, 0, true));
    if (i > 0) seg.add(mesh(blob(r * 0.99), m));
    seg.rotation.x = i === 0 ? 0 : -bend * (i / segments) * 0.7;
    seg.rotation.z = i > 2 ? 0.12 : 0;
    parent.add(seg);
    parent = seg;
    r = top;
  }
  parent.add(mesh(blob(0.02), m, 0, segH, 0));
  hat.name = 'hat';
  return hat;
}
