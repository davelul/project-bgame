import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Verktøy for å «skulpturere» en figur i kode: myke kuler, dreide former,
 * rør langs en bue, og en samler som slår sammen alt som sitter på samme
 * ledd til få tegnekall.
 */
export const ramp = new THREE.DataTexture(new Uint8Array([132, 202, 255]), 3, 1, THREE.RedFormat);
ramp.minFilter = THREE.NearestFilter;
ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

export interface ToonOptions {
  emissive?: string;
  emissiveIntensity?: number;
  side?: THREE.Side;
  map?: THREE.Texture | null;
  transparent?: boolean;
  opacity?: number;
}
const toons = new Map<string, THREE.MeshToonMaterial>();

/** Tegnefilm-materiale: lyset deles i tre trinn (skygge, mellomtone, lys). Like farger deler materiale. */
export function toon(color: string, o: ToonOptions = {}): THREE.MeshToonMaterial {
  const key = o.map || o.transparent ? '' : `${color}|${o.emissive ?? ''}|${o.emissiveIntensity ?? 1}|${o.side ?? 0}`;
  let m = key ? toons.get(key) : undefined;
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: ramp, emissive: o.emissive ?? '#000000', emissiveIntensity: o.emissiveIntensity ?? 1, side: o.side ?? THREE.FrontSide, transparent: !!o.transparent, opacity: o.opacity ?? 1, depthWrite: !o.transparent });
    if (o.map) m.map = o.map;
    if (key) toons.set(key, m);
  }
  return m;
}

/** Konturfarger: varm mørkebrun til hud, hår og lær, mørk skoggrønn til tunikaen. */
export const LINE = { brown: '#361f14', green: '#173821', dark: '#211b17' };
const lines = new Map<string, THREE.MeshBasicMaterial>();

/** Tynn, farget kontur: formen tegnes vrengt og litt større bak figuren. */
export function lineMaterial(color: string, thickness: number): THREE.MeshBasicMaterial {
  const key = `${color}|${thickness}`;
  let m = lines.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${thickness.toFixed(5)};`);
    };
    m.customProgramCacheKey = () => `apprentice-line-${thickness.toFixed(5)}`;
    lines.set(key, m);
  }
  return m;
}

export const v3 = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** En kule strukket til en myk klump. */
export function ball(rx: number, ry = rx, rz = rx, seg = 14): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.7))).scale(rx, ry, rz);
}

/** Dreid form rundt y-aksen. `profile` er [radius, y]; `sx`/`sz` gjør den oval. */
export function lathe(profile: [number, number][], sx = 1, sz = 1, seg = 14): THREE.BufferGeometry {
  const pts = [...profile].sort((a, b) => a[1] - b[1]).map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y));
  const g = new THREE.LatheGeometry(pts, seg);
  g.scale(sx, 1, sz);
  return g;
}

/**
 * Et rør langs punktene. `radius(t)` gir tykkelsen fra start (0) til slutt
 * (1), `flat` klemmer det flatt (hårlokker, reimer, fjær) i retningen `hint`
 * (eller `normals`, én per punkt).
 */
export function tube(pts: THREE.Vector3[], radius: (t: number) => number, sides = 6, flat = 1, hint?: THREE.Vector3, normals?: THREE.Vector3[]): THREE.BufferGeometry {
  const n = pts.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const tan = new THREE.Vector3();
  const nor = new THREE.Vector3();
  const bin = new THREE.Vector3();
  const p = new THREE.Vector3();
  nor.copy(hint ?? new THREE.Vector3(0.31, 0.2, 0.93));
  for (let i = 0; i < n; i++) {
    tan.subVectors(pts[Math.min(i + 1, n - 1)]!, pts[Math.max(i - 1, 0)]!).normalize();
    if (normals) nor.copy(normals[i]!);
    nor.addScaledVector(tan, -nor.dot(tan));
    if (nor.lengthSq() < 1e-8) nor.set(tan.y, tan.z, tan.x).addScaledVector(tan, -(tan.y * tan.x + tan.z * tan.y + tan.x * tan.z));
    nor.normalize();
    bin.crossVectors(tan, nor);
    const t = i / (n - 1);
    const r = Math.max(radius(t), 0.0004);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      p.copy(pts[i]!).addScaledVector(nor, Math.cos(a) * r * flat).addScaledVector(bin, Math.sin(a) * r);
      pos.push(p.x, p.y, p.z);
      uv.push(j / sides, t);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      idx.push(a, b, c, b, d, c);
    }
  }
  // Lokk i begge ender
  const s0 = pos.length / 3;
  pos.push(pts[0]!.x, pts[0]!.y, pts[0]!.z);
  uv.push(0.5, 0);
  const s1 = s0 + 1;
  pos.push(pts[n - 1]!.x, pts[n - 1]!.y, pts[n - 1]!.z);
  uv.push(0.5, 1);
  for (let j = 0; j < sides; j++) {
    idx.push(s0, (j + 1) % sides, j);
    idx.push(s1, (n - 1) * sides + j, (n - 1) * sides + ((j + 1) % sides));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  faceOutward(g);
  g.computeVertexNormals();
  return g;
}

/** Snur trekantene hvis formen er vrengt (regner ut volumet med fortegn). */
export function faceOutward(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position');
  const index = g.getIndex()!;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const mid = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) mid.add(a.fromBufferAttribute(pos, i));
  mid.divideScalar(pos.count);
  let vol = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(pos, index.getX(i)).sub(mid);
    b.fromBufferAttribute(pos, index.getX(i + 1)).sub(mid);
    c.fromBufferAttribute(pos, index.getX(i + 2)).sub(mid);
    vol += a.dot(b.cross(c));
  }
  if (vol < 0) {
    const arr = index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1]!;
      arr[i + 1] = arr[i + 2]!;
      arr[i + 2] = t;
    }
  }
}

/** Punkter langs en myk bue gjennom kontrollpunktene. */
export function curve(points: THREE.Vector3[], samples: number): THREE.Vector3[] {
  return new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5).getPoints(samples);
}

/** Punkter langs en bue fra `a` til `c` som bøyer seg mot `b`. */
export function bezier(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, samples: number): THREE.Vector3[] {
  return new THREE.QuadraticBezierCurve3(a, b, c).getPoints(samples);
}

function prep(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g.getIndex() ? g.toNonIndexed() : g;
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  if (!out.getAttribute('uv')) out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.getAttribute('position').count * 2), 2));
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') out.deleteAttribute(name);
  out = out.clone();
  out.morphAttributes = {};
  return out;
}

interface Item {
  geo: THREE.BufferGeometry;
  material: THREE.Material;
  outline: number;
  line: string;
}

/**
 * Samler delene til figuren per ledd. `finish()` slår sammen alt som har
 * samme materiale på samme ledd til én mesh, og lager én felles kontur per
 * ledd, så en detaljert figur ikke koster hundrevis av tegnekall.
 */
export class Sculpt {
  private readonly items = new Map<THREE.Object3D, Item[]>();
  static readonly OUTLINE = 0.0032;
  /** Konturfargen til delene som legges til fra nå. */
  line = LINE.brown;

  /** `outline`: tykkelse på konturen i meter, 0 = ingen. */
  add(joint: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, outline = Sculpt.OUTLINE): void {
    if (x !== 0 || y !== 0 || z !== 0) geo.translate(x, y, z);
    let list = this.items.get(joint);
    if (!list) this.items.set(joint, (list = []));
    list.push({ geo, material, outline, line: this.line });
  }

  finish(): void {
    for (const [joint, list] of this.items) {
      const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
      const byOutline = new Map<string, THREE.BufferGeometry[]>();
      for (const it of list) {
        const g = prep(it.geo);
        let a = byMat.get(it.material);
        if (!a) byMat.set(it.material, (a = []));
        a.push(g);
        if (it.outline > 0) {
          const key = `${it.line}|${it.outline}`;
          let o = byOutline.get(key);
          if (!o) byOutline.set(key, (o = []));
          o.push(g);
        }
      }
      for (const [material, geos] of byMat) {
        const m = new THREE.Mesh(geos.length === 1 ? geos[0]! : mergeGeometries(geos)!, material);
        m.castShadow = !material.transparent;
        joint.add(m);
      }
      for (const [key, geos] of byOutline) {
        const [color, thickness] = key.split('|');
        const o = new THREE.Mesh(geos.length === 1 ? geos[0]! : mergeGeometries(geos)!, lineMaterial(color!, Number(thickness)));
        o.name = 'outline';
        o.raycast = () => {};
        joint.add(o);
      }
    }
    this.items.clear();
  }
}
