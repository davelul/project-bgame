import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range } from '../../core/random';
import { paintedDepthMaterial, paintedMaterial, type PaintOptions, type PaintPalette } from './paint';
import { createBarkTexture, createLeafAtlas, LEAF_ATLAS, LEAF_CELL } from './textures';

/**
 * Et malt løvtre, bygget i kode. Stammen vokser frem som et skjelett av
 * greiner som deler seg, og blir til runde, myke rør med malt bark og mose.
 * Kronen er klaser av «pensel-dotter» med blader som alltid vender mot deg,
 * og lyset regnes som om hver klase var en myk ball. Slik får treet store,
 * rolige lyse og mørke flater i stedet for kantete former.
 */
export type CrownStyle = 'airy' | 'dense' | 'pine';

export interface TreeShape {
  /** Høyde i meter. */
  height: number;
  /** Stammens tykkelse (radius) ved bakken, i meter. */
  trunkRadius: number;
  /** 'airy' = løs krone med luft mellom klasene, 'dense' = tett og rund. */
  style: CrownStyle;
  seed: number;
  /**
   * Enklere form til skogen i spillet: grovere greiner og færre, større
   * løvdotter (0–1, der 1 er som i forhåndsvisningen). Utelatt = 1.
   */
  detail?: number;
  /** Fargen i hjørnene på stammen (brukes av bitene når treet kuttes). */
  barkColor?: string;
}

/** Én løvdott: hvor den er, hvor den vender og hvordan den ser ut. */
export interface LeafCard {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  size: number;
  rot: number;
  depth: number;
  rand: number;
  sway: number;
  /** Rute i bladarket. */
  cell: number;
  /** Hvilken klase dotten hører til. */
  cluster: number;
}

export interface LeafCluster {
  x: number;
  y: number;
  z: number;
  r: number;
  /** Hvor flat klasen er (1 = kule). Furua har flate lag. */
  flat?: number;
}

export interface PaintedTreeGeometry {
  trunk: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry;
  clusters: LeafCluster[];
  shape: TreeShape;
  /** Antall bladdotter. */
  cards: number;
  /** Dottene én for én (brukes når hele skogen tegnes samlet). */
  cardList: LeafCard[];
}

interface Limb {
  pts: THREE.Vector3[];
  radii: number[];
  depth: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const GOLDEN = 2.39996;

/** Lar greinene vokse: stamme, hovedgreiner og smågreiner, med en bladklase i hver ende. */
function growSkeleton(shape: TreeShape, rng: () => number): { limbs: Limb[]; clusters: LeafCluster[] } {
  const limbs: Limb[] = [];
  const clusters: LeafCluster[] = [];
  const dense = shape.style === 'dense';
  const pine = shape.style === 'pine';
  const H = shape.height;
  const clusterBase = H * (pine ? 0.115 : dense ? 0.155 : 0.145);
  // I spillet følger leddene på greinene høyden på treet, så et høyt tre ikke får flere trekanter enn et lavt
  const coarse = (shape.detail ?? 1) >= 1 ? 1 : Math.max(1.4, H / 9);
  let azimuth = rng() * Math.PI * 2;

  const addCluster = (p: THREE.Vector3, d: THREE.Vector3, scale: number) => {
    const r = clusterBase * scale * range(rng, 0.85, 1.15);
    if (pine) clusters.push({ x: p.x, y: p.y - r * 0.05, z: p.z, r, flat: 0.55 });
    else clusters.push({ x: p.x + d.x * r * 0.35, y: p.y + d.y * r * 0.35 + r * 0.12, z: p.z + d.z * r * 0.35, r });
  };

  const grow = (start: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, depth: number): void => {
    const n = Math.max(3, Math.ceil(len / ((depth === 0 ? 0.7 : 0.5) * coarse)));
    const step = len / n;
    const pts = [start.clone()];
    const radii = [r0];
    const d = dir.clone().normalize();
    const p = start.clone();
    const tipR = r0 * (depth === 0 ? 0.2 : 0.28);
    const bend = (pine ? (depth === 0 ? 0.025 : 0.07) : depth === 0 ? 0.1 : 0.17) * Math.sqrt(coarse);

    // Hvor på greina nye greiner skal skyte ut
    const kids = pine ? (depth === 0 ? 24 : 0) : depth === 0 ? (dense ? 8 : 6) : depth === 1 ? (dense ? 5 : 4) : 0;
    const from = pine ? 0.3 : depth === 0 ? 0.36 : 0.3;
    const spawnAt: number[] = [];
    for (let k = 0; k < kids; k++) spawnAt.push(Math.round((from + ((k + range(rng, 0.1, 0.9)) / kids) * (0.97 - from)) * n));

    for (let i = 1; i <= n; i++) {
      const t = i / n;
      d.x += range(rng, -bend, bend);
      d.z += range(rng, -bend, bend);
      d.y += range(rng, -bend, bend) * 0.4;
      // Stammen retter seg opp igjen, greinene bøyer seg mot lyset
      if (depth === 0) d.lerp(UP, 0.1);
      else d.y += pine ? (t < 0.7 ? -0.045 : 0.03) : 0.012;
      d.normalize();
      p.addScaledVector(d, step);
      const r = r0 + (tipR - r0) * Math.pow(t, depth === 0 ? 0.85 : 0.7);
      pts.push(p.clone());
      radii.push(r);

      for (const s of spawnAt) {
        if (s !== i) continue;
        azimuth += GOLDEN + range(rng, -0.5, 0.5);
        const u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
        const v = new THREE.Vector3().crossVectors(d, u);
        const side = u.multiplyScalar(Math.cos(azimuth)).addScaledVector(v, Math.sin(azimuth));
        const ang = pine ? range(rng, 1.35, 1.6) - t * 0.35 : depth === 0 ? range(rng, 0.95, 1.3) - t * 0.5 : range(rng, 0.6, 1.0);
        const cd = d.clone().multiplyScalar(Math.cos(ang)).addScaledVector(side, Math.sin(ang));
        if (depth === 0 && !pine) cd.y = Math.max(cd.y, 0.12);
        cd.normalize();
        // Furua har lange greiner nederst og korte i toppen, som en kjegle
        const childLen = pine ? H * range(rng, 0.3, 0.36) * (1.1 - t) + 0.4 : depth === 0 ? H * range(rng, 0.44, 0.58) * (1.2 - t * 0.6) : len * range(rng, 0.45, 0.62);
        grow(p.clone(), cd, childLen, r * (depth === 0 ? 0.7 : 0.68), depth + 1);
      }
      // Den tette krona får ekstra klaser langs de ytterste greinene
      if (depth === 1 && i === Math.round(n * 0.62)) addCluster(p, d, pine ? 0.8 + len / H : 0.85);
      if (dense && depth === 2 && i === Math.round(n * 0.5)) addCluster(p, d, 0.8);
    }
    limbs.push({ pts, radii, depth });
    if (pine) addCluster(p, d, depth === 0 ? 0.75 : 0.7 + (len / H) * 1.6);
    else addCluster(p, d, depth === 0 ? 1.25 : depth === 1 ? 1.1 : 0.92);
  };

  const lean = new THREE.Vector3(range(rng, -0.12, 0.12), 1, range(rng, -0.12, 0.12));
  if (pine) lean.set(lean.x * 0.3, 1, lean.z * 0.3);
  grow(new THREE.Vector3(0, -0.5, 0), lean, H * (pine ? 0.96 : dense ? 0.78 : 0.82) + 0.5, shape.trunkRadius, 0);
  return { limbs, clusters };
}

/** Gjør en grein om til et rundt rør. Stammen får brede røtter nederst. */
function limbGeometry(limb: Limb, rng: () => number, detail: number, bark: THREE.Color): THREE.BufferGeometry {
  const fine = detail >= 1;
  const segs = limb.depth === 0 ? (fine ? 12 : 10) : limb.depth === 1 ? (fine ? 9 : 6) : fine ? 6 : 3;
  const n = limb.pts.length;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const tangent = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const prevT = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const lobes = 4 + Math.floor(rng() * 3);
  const lobePhase = rng() * 6.28;
  const uRepeat = limb.depth === 0 ? 2 : 1;
  let along = 0;

  for (let i = 0; i < n; i++) {
    const a = limb.pts[Math.max(0, i - 1)]!;
    const b = limb.pts[Math.min(n - 1, i + 1)]!;
    tangent.subVectors(b, a).normalize();
    if (i === 0) {
      N.crossVectors(tangent, Math.abs(tangent.x) > 0.9 ? UP : new THREE.Vector3(1, 0, 0)).normalize();
    } else {
      // Følger greina uten å vri røret
      q.setFromUnitVectors(prevT, tangent);
      N.applyQuaternion(q).normalize();
      along += limb.pts[i]!.distanceTo(limb.pts[i - 1]!);
    }
    B.crossVectors(tangent, N).normalize();
    prevT.copy(tangent);
    const p = limb.pts[i]!;
    const r = limb.radii[i]!;
    for (let j = 0; j <= segs; j++) {
      const ang = (j / segs) * Math.PI * 2;
      const cx = Math.cos(ang);
      const sx = Math.sin(ang);
      let flare = 1;
      if (limb.depth === 0) {
        // Røttene brer seg utover i noen tydelige «tær»
        const low = Math.exp(-Math.max(0, p.y + 0.2) * 1.5);
        flare = 1 + low * (0.95 + 0.85 * Math.pow(Math.sin(ang * lobes * 0.5 + lobePhase) , 2));
        // Små furer oppover stammen
        flare += 0.045 * Math.sin(ang * 9 + p.y * 0.8 + lobePhase);
      }
      const rr = r * flare;
      pos.push(p.x + (N.x * cx + B.x * sx) * rr, p.y + (N.y * cx + B.y * sx) * rr, p.z + (N.z * cx + B.z * sx) * rr);
      nor.push(N.x * cx + B.x * sx, N.y * cx + B.y * sx, N.z * cx + B.z * sx);
      uv.push((j / segs) * uRepeat, along / 3.2);
    }
  }
  const ring = segs + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * ring + j;
      const b = a + ring;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  // Lokk i begge ender, så greina er en lukket form (kuttingen trenger det)
  for (const end of [0, n - 1]) {
    const c = pos.length / 3;
    const p = limb.pts[end]!;
    const other = limb.pts[end === 0 ? 1 : n - 2]!;
    tangent.subVectors(p, other).normalize();
    pos.push(p.x, p.y, p.z);
    nor.push(tangent.x, tangent.y, tangent.z);
    uv.push(0.5, end === 0 ? 0 : along / 3.2);
    for (let j = 0; j < segs; j++) {
      const a = end * ring + j;
      if (end === 0) idx.push(c, a + 1, a);
      else idx.push(c, a, a + 1);
    }
  }
  const col = new Float32Array(pos.length);
  for (let i = 0; i < col.length; i += 3) bark.toArray(col, i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** Bladdottene: fire hjørner per dott, alle på samme punkt. Skyggeleggeren bretter dem ut mot kameraet. */
function leafGeometry(clusters: LeafCluster[], shape: TreeShape, rng: () => number): { geo: THREE.BufferGeometry; cards: number; cardList: LeafCard[] } {
  const dense = shape.style === 'dense';
  const detail = shape.detail ?? 1;
  // Færre dotter gjør hver dott større, så krona er like full
  const grow = 1 / Math.sqrt(Math.max(0.2, detail));
  const cardList: LeafCard[] = [];
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const card: number[] = [];
  const leafAttr: number[] = [];
  const idx: number[] = [];

  // Midten av krona: lyset regnes litt som om hele krona var én stor ball
  const centre = new THREE.Vector3();
  for (const c of clusters) centre.add(new THREE.Vector3(c.x, c.y, c.z));
  centre.multiplyScalar(1 / clusters.length);
  let crownR = 1;
  for (const c of clusters) crownR = Math.max(crownR, Math.hypot(c.x - centre.x, c.y - centre.y, c.z - centre.z) + c.r);

  const dir = new THREE.Vector3();
  const fromCentre = new THREE.Vector3();
  const normal = new THREE.Vector3();
  let cards = 0;
  for (let ci = 0; ci < clusters.length; ci++) {
    const c = clusters[ci]!;
    const flat = c.flat ?? 0.78;
    const count = Math.max(4, Math.round((dense ? 38 : 42) * Math.pow(c.r / (shape.height * 0.15), 2) * detail * (c.flat ? 1.5 : 1)));
    for (let i = 0; i < count; i++) {
      // Jevnt fordelt på en kule, flest på oversiden og utsiden der du ser dem
      const y = 1 - (i + 0.5) / count * 1.75;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * GOLDEN + rng() * 0.6;
      dir.set(Math.cos(a) * ring, y, Math.sin(a) * ring);
      // Noen dotter ligger dypt inne i klasen, så du ikke ser tvers gjennom krona
      const f = i % 4 === 3 ? range(rng, 0.12, 0.5) : range(rng, 0.6, 1.0);
      const px = c.x + dir.x * c.r * f;
      const py = c.y + dir.y * c.r * f * flat;
      const pz = c.z + dir.z * c.r * f;
      fromCentre.set(px - centre.x, py - centre.y, pz - centre.z);
      const outer = Math.min(1, fromCentre.length() / crownR);
      fromCentre.normalize();
      normal.copy(dir).multiplyScalar(0.7).addScaledVector(fromCentre, 0.45).addScaledVector(UP, 0.12).normalize();
      const depth = Math.min(1, (0.45 + f * 0.55) * (0.5 + Math.pow(outer, 1.4) * 0.6));
      const size = c.r * range(rng, 0.36, 0.52) * grow * (c.flat ? 0.85 : 1);
      const rot = rng() * Math.PI * 2;
      const rand = rng();
      const sway = 0.35 + Math.pow(Math.min(1, py / shape.height), 1.5) * 0.9;
      const cell = Math.floor(rng() * LEAF_ATLAS * LEAF_ATLAS);
      const cu = (cell % LEAF_ATLAS) / LEAF_ATLAS;
      const cv = Math.floor(cell / LEAF_ATLAS) / LEAF_ATLAS;
      cardList.push({ x: px, y: py, z: pz, nx: normal.x, ny: normal.y, nz: normal.z, size, rot, depth, rand, sway, cell, cluster: ci });
      const base = cards * 4;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        pos.push(px, py, pz);
        nor.push(normal.x, normal.y, normal.z);
        uv.push(cu + (sx * 0.5 + 0.5) / LEAF_ATLAS, cv + (sy * 0.5 + 0.5) / LEAF_ATLAS);
        card.push(sx, sy, size, rot);
        leafAttr.push(depth, rand, sway);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      cards++;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 4));
  geo.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leafAttr, 3));
  geo.setIndex(idx);
  // Dottene brettes ut i skyggeleggeren, så vi må si fra selv hvor stor krona er
  geo.boundingSphere = new THREE.Sphere(centre.clone(), crownR + shape.height * 0.12);
  geo.boundingBox = new THREE.Box3().setFromCenterAndSize(centre, new THREE.Vector3(1, 1, 1).multiplyScalar((crownR + shape.height * 0.12) * 2));
  return { geo, cards, cardList };
}

/**
 * Løvdotter for en busk eller annen liten klump uten stamme: klasene er gitt
 * i klumpens egne koordinater (meter). Tegnes med TreeLeaves som trærne.
 */
export function buildLeafClump(clusters: LeafCluster[], seed: number, detail = 1): { cardList: LeafCard[]; clusters: LeafCluster[] } {
  let r = 0.1;
  for (const c of clusters) r = Math.max(r, c.r);
  const { geo, cardList } = leafGeometry(clusters, { height: r / 0.15, trunkRadius: 0, style: 'dense', seed, detail }, createRng(seed));
  geo.dispose();
  return { cardList, clusters };
}

/** Bygger formen til ett tre. Samme `seed` gir alltid samme tre. */
export function buildPaintedTree(shape: TreeShape): PaintedTreeGeometry {
  const rng = createRng(shape.seed);
  const { limbs, clusters } = growSkeleton(shape, rng);
  const bark = new THREE.Color(shape.barkColor ?? BARK_VERTEX);
  const tubes = limbs.map((l) => limbGeometry(l, rng, shape.detail ?? 1, bark));
  const trunk = mergeGeometries(tubes)!;
  for (const t of tubes) t.dispose();
  const { geo: leaves, cards, cardList } = leafGeometry(clusters, shape, rng);
  return { trunk, leaves, clusters, shape, cards, cardList };
}

/** Hjørnefargen på barken. Kuttflater får en lysere farge, og vises derfor som treverk. */
export const BARK_VERTEX = '#6f5b4a';
/** Furu: mørkere og blåere enn løvtrærne. */
export const PINE_PALETTE: PaintPalette = { shadow: '#143a36', mid: '#1f5c3c', light: '#3f8a3e', highlight: '#8fc257' };
/** Løvtrær i litt ulike grønntoner, så skogen ikke blir ensfarget. */
export const GREEN_PALETTES: PaintPalette[] = [
  { shadow: '#1d4f40', mid: '#2f7d33', light: '#69b53a', highlight: '#b9e25c' },
  { shadow: '#1f5238', mid: '#3a8a2f', light: '#7fc23c', highlight: '#cdea66' },
  { shadow: '#1a4a44', mid: '#2a7446', light: '#56a84a', highlight: '#a6dc6a' },
];
/** Magiske trær: rosa, fiolett, gyllent og turkis. */
export const MAGIC_PALETTES: PaintPalette[] = [
  { shadow: '#7a2f5c', mid: '#c2538c', light: '#f08fbb', highlight: '#ffd3e6' },
  { shadow: '#43317a', mid: '#7557bd', light: '#a98bea', highlight: '#dccbff' },
  { shadow: '#8a5a1c', mid: '#cf9330', light: '#f2c552', highlight: '#fff0a8' },
  { shadow: '#1c5f66', mid: '#2f97a0', light: '#62cfd0', highlight: '#c4f5ee' },
];
export const LEAF_PALETTE: PaintPalette = { shadow: '#1d4f40', mid: '#2f7d33', light: '#69b53a', highlight: '#b9e25c' };
export const BARK_PALETTE: PaintPalette = { shadow: '#4b3b3c', mid: '#6f5b4a', light: '#a8937a', highlight: '#e3d6b4' };

/** Materialene deles av alle trær, så en hel skog tegnes med få bytter. */
export class PaintedTreeMaterials {
  readonly trunk: THREE.MeshLambertMaterial;
  readonly leaves: THREE.MeshLambertMaterial;
  readonly leavesDepth: THREE.MeshDepthMaterial;

  constructor(palette: PaintPalette = LEAF_PALETTE) {
    const atlas = createLeafAtlas();
    const leafOpts: PaintOptions = { palette, billboard: true, wind: 'leaf', wrap: 0.55, soft: 0.07, translucency: 1.0, strokes: 0.3, mapSize: LEAF_ATLAS * LEAF_CELL };
    this.leaves = paintedMaterial(leafOpts, { map: atlas, alphaTest: 0.5, alphaToCoverage: true });
    // Dottene vender mot lyset i skyggekartet, så de må tegnes fra forsiden der også
    this.leaves.shadowSide = THREE.FrontSide;
    this.leavesDepth = paintedDepthMaterial(leafOpts, { map: atlas, alphaTest: 0.5 });
    this.trunk = paintedMaterial(
      { palette: BARK_PALETTE, wrap: 0.45, shade: 0.5, soft: 0.08, strokes: 0.85, moss: { color: '#6f9c38', amount: 1 } },
      { map: createBarkTexture() },
    );
  }
}

/** Setter sammen stamme og løv til ett tre som kan stå i verdenen. */
export function createPaintedTree(geo: PaintedTreeGeometry, mats: PaintedTreeMaterials): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(geo.trunk, mats.trunk);
  const leaves = new THREE.Mesh(geo.leaves, mats.leaves);
  leaves.customDepthMaterial = mats.leavesDepth;
  for (const m of [trunk, leaves]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  trunk.name = 'trunk';
  leaves.name = 'leaves';
  group.add(trunk, leaves);
  return group;
}
