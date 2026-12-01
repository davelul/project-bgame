/**
 * Kutter ting nøyaktig langs en konveks form: kula til område-teleporten,
 * eller kilen bak en kuttestrek.
 *
 * En ting består av «deler» (en planke, en stamme, en klump i trekronen).
 * Hver del er en lukket form, og kuttes for seg mot formen med CSG. Så blir
 * det som er inni formen, og det som er utenfor, til nye biter. Delene som
 * henger sammen (rører hverandre) blir til én bit.
 *
 * Alt her regnes i verdens-koordinater, og geometriene har bare
 * `position` og `color`.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg';

/** Farge kula gir flatene den lager, så vi finner dem igjen og kan farge dem. */
const SENTINEL = -1;
/** Biter som er mindre enn dette (lengste side, m) blir bare borte. */
export const MIN_PIECE = 0.08;
/** Hvor nær to deler må være for å regnes som «sammen» (m). */
const TOUCH = 0.015;

export interface CutResult {
  /** Bitene av hver del som er inni kula. */
  inside: THREE.BufferGeometry[];
  /** Bitene som er utenfor. */
  outside: THREE.BufferGeometry[];
  /** Punkter på kuttflatene (til glitter). */
  cutPoints: THREE.Vector3[];
}

/** Lager en ren geometri (bare posisjon og farge, uten indeks) i verden fra en mesh. */
export function bakeMesh(mesh: THREE.Mesh, matrix: THREE.Matrix4 = mesh.matrixWorld): THREE.BufferGeometry {
  const src = mesh.geometry;
  const g = new THREE.BufferGeometry();
  const flat = src.index ? src.toNonIndexed() : src;
  const pos = flat.getAttribute('position');
  const positions = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    positions[i * 3] = pos.getX(i);
    positions[i * 3 + 1] = pos.getY(i);
    positions[i * 3 + 2] = pos.getZ(i);
  }
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
  // Slik Three tegner det: materialets farge ganget med fargen i hjørnene
  const base = mat.color ?? new THREE.Color(1, 1, 1);
  const vc = flat.getAttribute('color');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    colors[i * 3] = base.r * (vc ? vc.getX(i) : 1);
    colors[i * 3 + 1] = base.g * (vc ? vc.getY(i) : 1);
    colors[i * 3 + 2] = base.b * (vc ? vc.getZ(i) : 1);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.applyMatrix4(matrix);
  return g;
}

/** Gjør om til trekanter uten indeks, med bare posisjon og farge. */
function soup(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geo.index ? geo.toNonIndexed() : geo;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', flat.getAttribute('position').clone());
  g.setAttribute('color', flat.getAttribute('color').clone());
  return g;
}

/**
 * Deler en geometri i bitene som henger sammen: trekanter som deler hjørner,
 * og grupper som rører hverandre.
 */
export function splitConnected(geo: THREE.BufferGeometry, touching = true): THREE.BufferGeometry[] {
  const g = soup(geo);
  const pos = g.getAttribute('position');
  const tris = pos.count / 3;
  if (tris === 0) return [];
  const parent = new Int32Array(tris);
  for (let i = 0; i < tris; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const join = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  // Trekanter som deler et hjørne
  // Hjørnene rundes til 0,1 mm og pakkes i ett tall (raskere enn tekst). Går fint
  // så lenge formen er under ca. 13 m × 2^17 trinn per akse; ellers brukes tekst.
  g.computeBoundingBox();
  const min = g.boundingBox!.min;
  const size = g.boundingBox!.getSize(new THREE.Vector3());
  const arr = pos.array as Float32Array;
  const STEP = 131072;
  const q = Math.max(size.x, size.y, size.z) * 1e4 < STEP - 2 ? 1e4 : (STEP - 2) / Math.max(size.x, size.y, size.z);
  if (q >= 2000) {
    const seen = new Map<number, number>();
    for (let v = 0; v < pos.count; v++) {
      const key = (Math.round((arr[v * 3]! - min.x) * q) * STEP + Math.round((arr[v * 3 + 1]! - min.y) * q)) * STEP + Math.round((arr[v * 3 + 2]! - min.z) * q);
      const t = (v / 3) | 0;
      const other = seen.get(key);
      if (other === undefined) seen.set(key, t);
      else join(t, other);
    }
  } else {
    const seen = new Map<string, number>();
    for (let v = 0; v < pos.count; v++) {
      const key = `${Math.round(pos.getX(v) * 1e4)},${Math.round(pos.getY(v) * 1e4)},${Math.round(pos.getZ(v) * 1e4)}`;
      const t = (v / 3) | 0;
      const other = seen.get(key);
      if (other === undefined) seen.set(key, t);
      else join(t, other);
    }
  }
  const groups = new Map<number, number[]>();
  for (let t = 0; t < tris; t++) {
    const r = find(t);
    let list = groups.get(r);
    if (!list) groups.set(r, (list = []));
    list.push(t);
  }
  const pieces = [...groups.values()].map((list) => pick(g, list));
  if (!touching) return pieces;
  // Små sprekker i hjørnene etter kuttingen: grupper som rører hverandre er samme bit
  return mergeTouching(pieces, TOUCH).map((ids) => (ids.length === 1 ? pieces[ids[0]] : mergeGeometries(ids.map((i) => pieces[i]))!));
}

function pick(g: THREE.BufferGeometry, tris: number[]): THREE.BufferGeometry {
  const pos = g.getAttribute('position').array as Float32Array;
  const col = g.getAttribute('color').array as Float32Array;
  const p = new Float32Array(tris.length * 9);
  const c = new Float32Array(tris.length * 9);
  tris.forEach((t, i) => {
    p.set(pos.subarray(t * 9, t * 9 + 9), i * 9);
    c.set(col.subarray(t * 9, t * 9 + 9), i * 9);
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(p, 3));
  out.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return out;
}

/** Hvilke geometrier som rører hverandre (boksene overlapper), som grupper av indekser. */
export function mergeTouching(geos: THREE.BufferGeometry[], eps = TOUCH): number[][] {
  const boxes = geos.map((g) => {
    g.computeBoundingBox();
    return g.boundingBox!.clone().expandByScalar(eps);
  });
  const parent = geos.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < geos.length; i++) {
    for (let j = i + 1; j < geos.length; j++) {
      if (boxes[i].intersectsBox(boxes[j])) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, number[]>();
  geos.forEach((_, i) => {
    const r = find(i);
    let list = groups.get(r);
    if (!list) groups.set(r, (list = []));
    list.push(i);
  });
  return [...groups.values()];
}

/** Lengste side av boksen rundt geometrien. */
export function extent(g: THREE.BufferGeometry): number {
  g.computeBoundingBox();
  const s = g.boundingBox!.getSize(new THREE.Vector3());
  return Math.max(s.x, s.y, s.z);
}

/** Fargen kuttflaten får: litt lysere og blekere enn delen den er kuttet av (som nytt treverk). */
export function cutColor(base: THREE.Color): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  return new THREE.Color().setHSL(hsl.h + 0.01, hsl.s * 0.85, Math.min(0.85, hsl.l + 0.15));
}

/**
 * En konveks form som kutter (kula til område-teleporten, kilen bak en
 * kuttestrek). Det som er inni formen og det som er utenfor blir hver sine
 * biter. Flatene formen lager får en egen, lysere farge.
 */
export class ConvexCutter {
  private readonly evaluator = new Evaluator();
  private brush: Brush | null = null;
  protected readonly planes: THREE.Plane[] = [];
  /** Boksen rundt formen. */
  readonly bounds = new THREE.Box3();

  constructor() {
    this.evaluator.attributes = ['position', 'color'];
    this.evaluator.useGroups = false;
  }

  /** Setter formen (i verden). Geometrien må være lukket og konveks; den blir tatt over. */
  setBrush(geo: THREE.BufferGeometry): void {
    for (const name of Object.keys(geo.attributes)) if (name !== 'position') geo.deleteAttribute(name);
    const flat = geo.index ? geo.toNonIndexed() : geo;
    if (flat !== geo) geo.dispose();
    flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(flat.getAttribute('position').count * 3).fill(SENTINEL), 3));
    this.brush?.geometry.dispose();
    this.brush = new Brush(flat);
    this.brush.updateMatrixWorld();
    flat.computeBoundingBox();
    this.bounds.copy(flat.boundingBox!);
    // Planene til flatene, så vi raskt kan sjekke om et punkt er inni
    const p = flat.getAttribute('position');
    const inner = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) inner.add(new THREE.Vector3().fromBufferAttribute(p, i));
    inner.divideScalar(p.count);
    this.planes.length = 0;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      if (b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() < 1e-12) continue;
      const plane = new THREE.Plane().setFromCoplanarPoints(a, b, c);
      // Normalen skal peke ut av formen
      if (plane.distanceToPoint(inner) > 0) plane.negate();
      this.planes.push(plane);
    }
  }

  /** Hjørnene i formen (x, y, z, x, y, z, ...). */
  points(): Float32Array {
    return this.brush!.geometry.getAttribute('position').array as Float32Array;
  }

  /** Er punktet inni formen? */
  contains(p: THREE.Vector3, margin = 0): boolean {
    for (const pl of this.planes) if (pl.distanceToPoint(p) > margin) return false;
    return true;
  }

  /** Kan boksen røre formen i det hele tatt? (Raskt og litt raust.) */
  touchesBox(box: THREE.Box3): boolean {
    if (!box.intersectsBox(this.bounds)) return false;
    const corner = new THREE.Vector3();
    for (const pl of this.planes) {
      // Hjørnet av boksen som ligger lengst inn mot formen
      corner.set(pl.normal.x > 0 ? box.min.x : box.max.x, pl.normal.y > 0 ? box.min.y : box.max.y, pl.normal.z > 0 ? box.min.z : box.max.z);
      if (pl.distanceToPoint(corner) > 0) return false;
    }
    return true;
  }

  /** Kan geometrien røre formen i det hele tatt? */
  touches(g: THREE.BufferGeometry): boolean {
    g.computeBoundingBox();
    return this.touchesBox(g.boundingBox!);
  }

  /**
   * Kutter delene. Null hvis kula ikke treffer noen av dem (da skal tingen
   * være i fred).
   */
  cut(parts: THREE.BufferGeometry[]): CutResult | null {
    const res: CutResult = { inside: [], outside: [], cutPoints: [] };
    const v = new THREE.Vector3();
    let hit = false;
    for (const part of parts) {
      if (!this.touches(part)) {
        res.outside.push(part);
        continue;
      }
      const pos = part.getAttribute('position');
      let inCount = 0;
      for (let i = 0; i < pos.count; i++) if (this.contains(v.fromBufferAttribute(pos, i))) inCount++;
      if (inCount === pos.count) {
        res.inside.push(part);
        hit = true;
        continue;
      }
      const [inside, outside] = this.evaluate(part);
      if (!inside) {
        // Rørte bare kula utenpå mangekanten
        res.outside.push(part);
        continue;
      }
      hit = true;
      const colour = cutColor(averageColour(part));
      for (const g of [inside, outside]) if (g) paintCut(g, colour, res.cutPoints);
      for (const piece of splitConnected(inside)) if (extent(piece) >= MIN_PIECE) res.inside.push(piece);
      if (outside) for (const piece of splitConnected(outside)) if (extent(piece) >= MIN_PIECE) res.outside.push(piece);
    }
    return hit ? res : null;
  }

  private evaluate(part: THREE.BufferGeometry): [THREE.BufferGeometry | null, THREE.BufferGeometry | null] {
    const a = new Brush(part.clone());
    a.updateMatrixWorld();
    const targets = [new Brush(), new Brush()];
    try {
      this.evaluator.evaluate(a, this.brush!, [INTERSECTION, SUBTRACTION], targets);
    } catch (err) {
      console.warn('Kunne ikke kutte en del', err);
      return [null, part];
    } finally {
      a.geometry.dispose();
    }
    const out = targets.map((t) => {
      const g = soup(t.geometry);
      t.geometry.dispose();
      return g.getAttribute('position').count >= 3 ? g : null;
    });
    return [out[0], out[1]];
  }
}

function averageColour(g: THREE.BufferGeometry): THREE.Color {
  const c = g.getAttribute('color');
  let r = 0;
  let gr = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < c.count; i++) {
    if (c.getX(i) < -0.5) continue;
    r += c.getX(i);
    gr += c.getY(i);
    b += c.getZ(i);
    n++;
  }
  return n ? new THREE.Color(r / n, gr / n, b / n) : new THREE.Color(0.8, 0.7, 0.55);
}

/** Farger flatene kula laget, og samler noen punkter på dem. */
function paintCut(g: THREE.BufferGeometry, colour: THREE.Color, points: THREE.Vector3[]): void {
  const c = g.getAttribute('color');
  const p = g.getAttribute('position');
  let first = true;
  for (let i = 0; i < c.count; i += 3) {
    if (c.getX(i) > -0.5) continue;
    // Litt variasjon per trekant, som resten av lavpoly-stilen
    const j = 0.94 + Math.random() * 0.1;
    for (let k = 0; k < 3; k++) c.setXYZ(i + k, colour.r * j, colour.g * j, colour.b * j);
    // Første punkt på hver kuttflate alltid, så resten tilfeldig
    if (points.length < 400 && (first || Math.random() < 0.5)) {
      first = false;
      points.push(new THREE.Vector3(
        (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3,
        (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3,
        (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3,
      ));
    }
  }
  c.needsUpdate = true;
}

/**
 * Kula som kutter: samme mangekant som kuppelen du ser, med samme
 * størrelse og rotasjon, så kuttet havner nøyaktig der markeringen er.
 */
export class SphereCutter extends ConvexCutter {
  readonly centre = new THREE.Vector3();
  radius = 1;

  constructor(private readonly detail = 1) {
    super();
  }

  /** Setter kula. `rotation` = rotasjonen til kuppelen. */
  set(centre: THREE.Vector3, radius: number, rotation: THREE.Quaternion): void {
    this.centre.copy(centre);
    this.radius = radius;
    const geo = new THREE.IcosahedronGeometry(1, this.detail);
    geo.scale(radius, radius, radius);
    geo.applyQuaternion(rotation);
    geo.translate(centre.x, centre.y, centre.z);
    this.setBrush(geo);
  }
}
