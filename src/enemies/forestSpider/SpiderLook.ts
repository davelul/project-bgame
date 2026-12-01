/**
 * Formene til skogsedderkoppen: samme art som The Spider (se spiderBoss/),
 * bare liten. Pæreformet forkropp, fyldig dråpeformet bakkropp med lysende
 * flekker, seks blanke øyne, to buede hoggtenner, to små følere og åtte
 * buede, avsmalnende bein.
 *
 * Alt her lages én gang og deles av alle edderkopper. Pelsen er malt i
 * gråtoner i hjørnene, så hver edderkopp gir den sin egen farge med
 * materialet. Fram er −z, opp er +y, og midten er midt i fysikk-kula.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, valueNoise2D } from '../../core/random';
import { curve, tube } from '../../player/apprentice/build';
import { plain, sphereDirs, surface, surfaceGeometry, tint, tufts, type Surface, type TuftSpec } from '../spiderBoss/shapes';

/** Lengden på lår og legg (m). */
export const THIGH = 0.52;
export const SHIN = 0.86;
/** Der bakkroppen henger på forkroppen (den vipper og dupper rundt dette punktet). */
export const WAIST = new THREE.Vector3(0, 0.03, 0.08);
/** Der de to følerne er festet (høyre side; venstre speiles). */
export const PALP = new THREE.Vector3(0.115, -0.075, -0.3);
/** Konturen: mørk plomme, tynnere enn på sjefen. */
export const SPIDER_INK = '#1e1624';

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const grey = (k: number) => new THREE.Color(k, k, k);

/** Forkroppen: kompakt pære, smalere mot ansiktet. */
const THORAX: Surface = surface(v3(0, 0, -0.1), v3(0.25, 0.2, 0.28), (d) => 1 - 0.2 * Math.max(0, -d.z) * Math.abs(d.x) - 0.06 * Math.max(0, -d.y), 0.04, 11);
/** Bakkroppen: fyldig dråpe, tyngst bak og litt flat under. */
const ABDOMEN: Surface = surface(v3(0, 0.15, 0.4), v3(0.37, 0.33, 0.44), (d) => 1 - 0.2 * Math.max(0, -d.z) ** 1.5 + 0.05 * Math.max(0, d.z) - 0.12 * Math.max(0, -d.y) ** 2, 0.045, 23);

/** De seks øynene: retning ut fra forkroppen og størrelse. To store i midten, to på siden, to små over. */
const EYES: [x: number, y: number, z: number, r: number][] = [
  [0.27, 0.16, -1, 0.058],
  [0.68, 0.3, -0.8, 0.037],
  [0.2, 0.62, -0.9, 0.027],
];

/** Flekkene på ryggen: retning, lengde og bredde (radianer), og hvor mye de spisser seg bakover. */
const SPOTS: [x: number, y: number, z: number, len: number, wide: number, point: number][] = [
  [0, 1, 0.12, 0.36, 0.2, 0.4],
  [0.5, 0.82, -0.12, 0.17, 0.11, 0.25],
  [-0.5, 0.82, -0.12, 0.17, 0.11, 0.25],
  [0.46, 0.74, 0.5, 0.16, 0.1, 0.2],
  [-0.46, 0.74, 0.5, 0.16, 0.1, 0.2],
  [0, 0.7, 0.8, 0.15, 0.1, 0.3],
  [0, 0.86, -0.52, 0.13, 0.09, 0.1],
];

export interface SpiderShapes {
  /** Forkroppen med pels, og den samme uten pels (til konturen). */
  thorax: THREE.BufferGeometry;
  thoraxLine: THREE.BufferGeometry;
  /** Bakkroppen, regnet fra `WAIST`. */
  abdomen: THREE.BufferGeometry;
  abdomenLine: THREE.BufferGeometry;
  spots: THREE.BufferGeometry;
  glints: THREE.BufferGeometry;
  palp: THREE.BufferGeometry;
  thigh: THREE.BufferGeometry;
  shin: THREE.BufferGeometry;
  /** Mosedott med en liten kvist (bare de største), regnet fra `WAIST`. */
  moss: THREE.BufferGeometry;
}

/** Malte gråtoner på pelsen: lysest oppå, mørkere under, litt flekkete. */
function fur(g: THREE.BufferGeometry, seed: number): THREE.BufferGeometry {
  return tint(g, (p, n, c) => {
    const mottle = valueNoise2D(p.x * 9 + seed, p.z * 9 + p.y * 7, seed) - 0.5;
    c.setScalar(1.08 + 0.3 * n.y + mottle * 0.2);
  });
}

function furTufts(s: Surface, dirs: THREE.Vector3[], flow: THREE.Vector3, len: number, lift: number): THREE.BufferGeometry {
  const specs: TuftSpec[] = dirs.map((d, i) => ({
    p: s.at(d, v3()),
    n: s.normal(d, v3()),
    flow,
    len: len * (0.85 + ((i * 37) % 10) * 0.03),
    width: len * 0.13,
    lift,
    base: grey(1.0),
    tip: grey(1.75),
  }));
  return tufts(specs, 4);
}

/** En flat flekk som ligger på bakkroppen. */
function spot(dir: THREE.Vector3, len: number, wide: number, point: number): THREE.BufferGeometry {
  const d0 = dir.clone().normalize();
  // Lengderetningen peker bakover langs kroppen
  const along = v3(0, 0, 1).addScaledVector(d0, -d0.z).normalize();
  const across = new THREE.Vector3().crossVectors(d0, along);
  const SEG = 12;
  const pos: number[] = [];
  const nor: number[] = [];
  const at = (a: number, k: number, out: THREE.Vector3, n: THREE.Vector3) => {
    // Dråpeform: bredest foran, spissere bak
    const r = k * (1 - point * Math.max(0, Math.cos(a)));
    const d = out.copy(d0).addScaledVector(along, Math.cos(a) * len * k).addScaledVector(across, Math.sin(a) * wide * r).normalize();
    ABDOMEN.normal(d, n);
    ABDOMEN.at(d, out).addScaledVector(n, 0.007).sub(WAIST);
  };
  const c = v3();
  const cn = v3();
  const a = v3();
  const an = v3();
  const b = v3();
  const bn = v3();
  at(0, 0, c, cn);
  for (let i = 0; i < SEG; i++) {
    at((i / SEG) * Math.PI * 2, 1, a, an);
    at(((i + 1) / SEG) * Math.PI * 2, 1, b, bn);
    pos.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
    nor.push(cn.x, cn.y, cn.z, an.x, an.y, an.z, bn.x, bn.y, bn.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

let shapes: SpiderShapes | null = null;

/** Formene alle skogsedderkopper deler (lages første gang de trengs). */
export function spiderShapes(): SpiderShapes {
  if (shapes) return shapes;
  const rng = createRng(77);

  // --- Forkroppen, med to lodne kjever under øynene -----------------------------
  const thoraxParts: THREE.BufferGeometry[] = [plain(fur(surfaceGeometry(THORAX, 5), 3))];
  for (const side of [-1, 1]) {
    const jaw = surface(v3(side * 0.068, -0.085, -0.31), v3(0.062, 0.085, 0.075), () => 1, 0.05, 40 + side);
    thoraxParts.push(plain(fur(surfaceGeometry(jaw, 2), 5)));
  }
  const thoraxLine = mergeGeometries(thoraxParts.map((g) => g.clone()))!;
  // Pels: bryn over øynene, kinn og nakke, som stritter bakover
  const brow = [v3(0, 0.9, -0.45), v3(0.36, 0.74, -0.56), v3(-0.36, 0.74, -0.56), v3(0.72, 0.36, -0.3), v3(-0.72, 0.36, -0.3), v3(0.5, 0.7, 0.2), v3(-0.5, 0.7, 0.2), v3(0, 0.95, 0.1), v3(0.8, 0.1, 0.2), v3(-0.8, 0.1, 0.2), v3(0.25, 0.9, -0.2), v3(-0.25, 0.9, -0.2), v3(0.6, 0.55, -0.15), v3(-0.6, 0.55, -0.15), v3(0.3, 0.8, 0.45), v3(-0.3, 0.8, 0.45), v3(0.9, -0.1, -0.2), v3(-0.9, -0.1, -0.2)].map((d) => d.normalize());
  thoraxParts.push(furTufts(THORAX, brow, v3(0, 0.25, 1), 0.1, 0.5));
  const thorax = mergeGeometries(thoraxParts)!;

  // --- Bakkroppen -----------------------------------------------------------------
  const abdSurface = plain(fur(surfaceGeometry(ABDOMEN, 6), 9));
  const abdomenLine = abdSurface.clone().translate(-WAIST.x, -WAIST.y, -WAIST.z);
  // Pelstuster rundt silhuetten (ikke der flekkene er)
  const ring = sphereDirs(64, rng, 0.6).filter((d) => d.y < 0.62 && d.y > -0.45 && d.z > -0.6);
  const abdomen = mergeGeometries([abdSurface, furTufts(ABDOMEN, ring, v3(0, -0.1, 1), 0.13, 0.5)])!.translate(-WAIST.x, -WAIST.y, -WAIST.z);

  const spots = mergeGeometries(SPOTS.map(([x, y, z, len, wide, point]) => spot(v3(x, y, z), len, wide, point)))!;

  // --- Lysglimt i øynene -----------------------------------------------------------
  const glintParts: THREE.BufferGeometry[] = [];
  eachEye((centre, r) => {
    const g = new THREE.SphereGeometry(r * 0.26, 6, 5).translate(centre.x + r * 0.3, centre.y + r * 0.42, centre.z - r * 0.78);
    g.deleteAttribute('uv');
    glintParts.push(g);
  });
  const glints = mergeGeometries(glintParts)!;

  // --- Føler: kort, buet og lodden --------------------------------------------------
  const palpTube = tube(curve([v3(0, 0, 0), v3(0.012, -0.015, -0.085), v3(0, -0.085, -0.15)], 6), (t) => 0.034 - 0.016 * t, 6);
  const palp = plain(tint(palpTube, (p, _n, c) => c.setScalar(0.9 + 0.4 * Math.min(1, -p.z / 0.15))));

  // --- Bein: buet, avsmalnende lår med lodden knetust, og legg med mørk klo ----------
  const thighTube = tube(curve([v3(0, 0, 0), v3(THIGH * 0.5, 0.04, 0), v3(THIGH, 0, 0)], 8), (t) => 0.054 - 0.012 * t + 0.008 * Math.max(0, 1 - Math.abs(t - 0.12) / 0.12), 7);
  const knee = surfaceGeometry(surface(v3(THIGH, 0.004, 0), v3(0.047, 0.046, 0.046), () => 1, 0.08, 61), 2);
  const thigh = mergeGeometries([plain(tint(thighTube, (p, _n, c) => c.setScalar(0.95 - 0.1 * (p.x / THIGH)))), plain(tint(knee, (_p, n, c) => c.setScalar(0.92 + 0.16 * n.y)))])!;
  const shinTube = tube(curve([v3(0, 0, 0), v3(SHIN * 0.4, 0.05, 0), v3(SHIN * 0.78, 0.035, 0), v3(SHIN, 0, 0)], 10), (t) => 0.042 - 0.035 * t ** 0.75, 7);
  const shin = plain(
    tint(shinTube, (p, _n, c) => {
      const t = p.x / SHIN;
      c.setScalar(t > 0.86 ? 0.25 : 0.88 - 0.16 * t);
    }),
  );

  // --- Mosedott og kvist ------------------------------------------------------------
  const mossDir = v3(0.5, 0.78, -0.3).normalize();
  const mossAt = ABDOMEN.at(mossDir, v3());
  const mossN = ABDOMEN.normal(mossDir, v3());
  const MOSS = ['#3d5c30', '#4f7a38', '#6f9a46'].map((c) => new THREE.Color(c));
  const mossParts: THREE.BufferGeometry[] = [];
  for (const [dx, dz, r] of [[0, 0, 0.12], [0.09, 0.06, 0.08], [-0.08, 0.07, 0.07], [0.02, -0.1, 0.065]] as const) {
    const lump = surface(mossAt.clone().add(v3(dx, 0, dz)).addScaledVector(mossN, -r * 0.35), v3(r, r * 0.6, r), () => 1, 0.16, 70 + r * 100);
    mossParts.push(plain(tint(surfaceGeometry(lump, 2), (_p, n, c) => c.copy(MOSS[0]!).lerp(MOSS[2]!, Math.max(0, n.y) * 0.9))));
  }
  // Kvisten: tynn, bøyd, med to små blader
  const twigPts = curve([mossAt.clone(), mossAt.clone().add(v3(0.03, 0.09, 0.01)), mossAt.clone().add(v3(0.08, 0.17, -0.02)), mossAt.clone().add(v3(0.09, 0.25, -0.01))], 6);
  mossParts.push(plain(tint(tube(twigPts, (t) => 0.011 - 0.006 * t, 5), '#5b4028')));
  for (const [i, sx] of [[3, 1], [5, -1]] as const) {
    const p = twigPts[i]!;
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.Float32BufferAttribute([p.x, p.y, p.z, p.x + sx * 0.06, p.y + 0.035, p.z + 0.02, p.x + sx * 0.035, p.y + 0.005, p.z - 0.03], 3));
    leaf.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    mossParts.push(tint(leaf, MOSS[2]!));
  }
  const moss = mergeGeometries(mossParts)!.translate(-WAIST.x, -WAIST.y, -WAIST.z);

  shapes = { thorax, thoraxLine, abdomen, abdomenLine, spots, glints, palp, thigh, shin, moss };
  return shapes;
}

/** Midten og størrelsen på hvert øye (begge sider). */
function eachEye(fn: (centre: THREE.Vector3, r: number, out: THREE.Vector3) => void): void {
  const d = v3();
  const p = v3();
  for (const side of [-1, 1]) {
    for (const [x, y, z, r] of EYES) {
      d.set(x * side, y, z).normalize();
      THORAX.at(d, p).addScaledVector(d, -r * 0.3);
      fn(p, r, d);
    }
  }
}

const faces = new Map<string, THREE.BufferGeometry>();

/** Øynene (med mørk pupill) og hoggtennene i én form, med øyefargen malt inn. */
export function spiderFace(eye: string): THREE.BufferGeometry {
  const cached = faces.get(eye);
  if (cached) return cached;
  const iris = new THREE.Color(eye);
  const rim = iris.clone().multiplyScalar(0.45);
  const pupil = new THREE.Color('#120b10');
  const ivory = new THREE.Color('#f3e8d2');
  const parts: THREE.BufferGeometry[] = [];
  const local = v3();
  eachEye((centre, r, out) => {
    const c0 = centre.clone();
    const o = out.clone();
    const g = new THREE.SphereGeometry(r, 12, 9).translate(c0.x, c0.y, c0.z);
    parts.push(
      plain(
        tint(g, (p, _n, c) => {
          // Pupillen ser rett ut, og irisen er lysest rundt den
          const k = local.copy(p).sub(c0).normalize().dot(o);
          if (k > 0.8) c.copy(pupil);
          else c.copy(rim).lerp(iris, THREE.MathUtils.smoothstep(k, -0.2, 0.75));
        }),
      ),
    );
  });
  for (const side of [-1, 1]) {
    const pts = curve([v3(side * 0.07, -0.13, -0.355), v3(side * 0.072, -0.2, -0.4), v3(side * 0.055, -0.265, -0.395), v3(side * 0.03, -0.3, -0.36)], 8);
    parts.push(plain(tint(tube(pts, (t) => 0.027 * (1 - t) ** 0.7 + 0.002, 7), (p, _n, c) => c.copy(ivory).multiplyScalar(0.82 + 0.18 * Math.min(1, (-0.13 - p.y) / 0.17)))));
  }
  const g = mergeGeometries(parts)!;
  faces.set(eye, g);
  return g;
}
