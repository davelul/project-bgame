import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

import { ramp } from '../../player/apprentice/build';

/**
 * Leshy, skogvokteren: en tre meter høy skikkelse av bark og mose med
 * hjortehodeskalle, gevir og et blått krystallhjerte i brystet. Modellen er
 * laget i Meshy (Mixamo-skjelett, 24 bein) og ligger i `public/models/`.
 *
 * Fila er krympet med `scripts/optimize-meshy.mjs` (51 MB til 2,4 MB): bare
 * fargeteksturen er med (2048 px JPEG). Figuren er 10 400 trekanter.
 *
 * Her males han i samme tegnede stil som resten av spillet: lys i tre trinn,
 * tynn mørk kontur, og krystallene (alt som er blågrønt i teksturen) lyser.
 */
export const LESHY_URL = `${import.meta.env.BASE_URL}models/leshy-meshy.glb`;

/** Hvor mye lysere enn teksturen han males (barken er malt mørk). */
const PAINT_LIFT = 1.35;
/** Konturen: mørk barkbrun, og tykkelsen i meter på modellen. */
const LINE_COLOR = '#17120d';
const LINE_WIDTH = 0.0075;
/** Lenger unna enn dette (m) tegnes han uten kontur (ett tegnekall mindre, og den synes ikke der). */
export const LESHY_FAR = 38;

export interface LeshyAsset {
  scene: THREE.Object3D;
  /** Gange og løp slik de fulgte med fila (brukes bare til sammenligning i forhåndsvisningen). */
  clips: THREE.AnimationClip[];
}

let pending: Promise<LeshyAsset> | null = null;

/**
 * Henter modellen (én gang, deles av alle). En side som ikke kan hente
 * .glb-filer selv (forhåndsvisningen som deles på nett) kan legge innholdet
 * i `window.__meshyModels.leshy` før den lastes.
 */
export function loadLeshy(url = LESHY_URL): Promise<LeshyAsset> {
  const given = (globalThis as { __meshyModels?: { leshy?: ArrayBuffer } }).__meshyModels?.leshy;
  const loader = new GLTFLoader();
  pending ??= (given ? loader.parseAsync(given, '') : loader.loadAsync(url)).then((g) => {
    smoothNormals(figure(g.scene).geometry);
    return { scene: g.scene, clips: g.animations };
  });
  return pending;
}

function figure(root: THREE.Object3D): THREE.SkinnedMesh {
  let found: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    if (!found && (o as THREE.SkinnedMesh).isSkinnedMesh) found = o as THREE.SkinnedMesh;
  });
  if (!found) throw new Error('Leshy-modellen har ingen figur');
  return found;
}

/**
 * Meshy gir hvert hjørne sin egen normal (flatene står som fasetter). Her får
 * alle hjørner som ligger på samme sted samme normal: snittet av flatene
 * rundt. Da blir lyset mykt, og konturen (figuren tegnet vrengt og litt
 * større) henger sammen i stedet for å sprekke opp i kantene.
 */
function smoothNormals(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  const index = geo.getIndex()!;
  const slot = new Map<string, number>();
  const of = new Uint32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 5000)},${Math.round(pos.getY(i) * 5000)},${Math.round(pos.getZ(i) * 5000)}`;
    let s = slot.get(key);
    if (s === undefined) slot.set(key, (s = slot.size));
    of[i] = s;
  }
  const sum = new Float32Array(slot.size * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const ia = index.getX(t);
    const ib = index.getX(t + 1);
    const ic = index.getX(t + 2);
    a.fromBufferAttribute(pos, ia);
    b.fromBufferAttribute(pos, ib).sub(a);
    c.fromBufferAttribute(pos, ic).sub(a);
    // Kryssproduktet er så langt som flaten er stor: store flater teller mest
    b.cross(c);
    for (const i of [ia, ib, ic]) {
      sum[of[i]! * 3] += b.x;
      sum[of[i]! * 3 + 1] += b.y;
      sum[of[i]! * 3 + 2] += b.z;
    }
  }
  const normal = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i = 0; i < pos.count; i++) {
    a.set(sum[of[i]! * 3]!, sum[of[i]! * 3 + 1]!, sum[of[i]! * 3 + 2]!);
    if (a.lengthSq() < 1e-16) a.fromBufferAttribute(geo.getAttribute('normal'), i);
    a.normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
  }
  geo.setAttribute('normal', normal);
}

export interface LeshyUniforms {
  /** Hvor sterkt krystallene lyser. */
  glow: { value: number };
  /** Blinker når han tar skade (0–1). */
  flash: { value: number };
  /** Løses opp i lys (0 = hel, 1 = borte). */
  fade: { value: number };
}

/** Malt materiale: tre lystrinn, og det blågrønne i teksturen lyser av seg selv. */
function paintedMaterial(map: THREE.Texture | null, uniforms: LeshyUniforms): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ map, gradientMap: ramp, side: THREE.DoubleSide });
  m.color.setScalar(PAINT_LIFT);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLeshyGlow = uniforms.glow;
    shader.uniforms.uLeshyFlash = uniforms.flash;
    shader.uniforms.uLeshyFade = uniforms.fade;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uLeshyGlow;
        uniform float uLeshyFlash;
        uniform float uLeshyFade;
        float leshyHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // Mykt støy over teksturen: bestemmer hvor han løses opp først
        float leshyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(leshyHash(i), leshyHash(i + vec2(1.0, 0.0)), f.x), mix(leshyHash(i + vec2(0.0, 1.0)), leshyHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float leshyEdge = 0.0;
        #ifdef USE_MAP
        if (uLeshyFade > 0.0) {
          float n = leshyNoise(vMapUv * 60.0) * 0.96 + 0.02;
          if (n < uLeshyFade) discard;
          leshyEdge = 1.0 - smoothstep(0.0, 0.1, n - uLeshyFade);
        }
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          // Krystallhjertet, øynene, runen og soppene: blått og grønt uten rødt
          float crystal = smoothstep(0.1, 0.34, min(diffuseColor.g, diffuseColor.b) - diffuseColor.r);
          totalEmissiveRadiance += diffuseColor.rgb * crystal * uLeshyGlow;
          totalEmissiveRadiance += vec3(1.0, 0.82, 0.7) * uLeshyFlash * 0.55;
          totalEmissiveRadiance += vec3(0.3, 0.9, 1.0) * leshyEdge * 2.2;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'leshy-painted';
  return m;
}

let line: THREE.MeshBasicMaterial | null = null;

/** Konturen: figuren tegnes vrengt og litt større bak seg selv. Deles av alle. */
function lineMaterial(): THREE.MeshBasicMaterial {
  if (!line) {
    line = new THREE.MeshBasicMaterial({ color: LINE_COLOR, side: THREE.BackSide });
    line.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${LINE_WIDTH.toFixed(5)};`);
    };
    line.customProgramCacheKey = () => 'leshy-line';
  }
  return line;
}

export type LeshyLook = 'painted' | 'original';

/** Beina i skjelettet vi styrer. */
const BONES = [
  'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
  'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
  'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
  'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase',
] as const;
export type LeshyBone = (typeof BONES)[number];

/**
 * Én Leshy: en egen kopi av skjelettet, mens form og tekstur deles av alle.
 * `root` står med føttene i origo og ser mot +z (slik Mixamo-figurer gjør).
 */
export class LeshyBody {
  readonly root: THREE.Object3D;
  readonly mesh: THREE.SkinnedMesh;
  readonly bones = {} as Record<LeshyBone, THREE.Bone>;
  /** Snuten på hodeskallen har et eget bein. */
  readonly snout: THREE.Bone | null = null;
  readonly uniforms: LeshyUniforms = { glow: { value: 1.2 }, flash: { value: 0 }, fade: { value: 0 } };
  private readonly outline: THREE.SkinnedMesh;
  private readonly painted: THREE.MeshToonMaterial;
  private readonly original: THREE.Material;
  private currentLook: LeshyLook = 'painted';
  private outlined = true;
  private far = false;

  constructor(asset: LeshyAsset) {
    this.root = cloneSkinned(asset.scene);
    this.root.name = 'leshy';
    this.mesh = figure(this.root);
    this.root.traverse((o) => {
      const b = o as THREE.Bone;
      if (!b.isBone) return;
      const name = b.name.replace(/^mixamorig:?/, '');
      if ((BONES as readonly string[]).includes(name)) this.bones[name as LeshyBone] = b;
      else if (name === 'headfront') (this as { snout: THREE.Bone | null }).snout = b;
    });
    for (const name of BONES) if (!this.bones[name]) throw new Error(`Leshy-modellen mangler beinet ${name}`);

    this.original = this.mesh.material as THREE.Material;
    this.painted = paintedMaterial((this.original as THREE.MeshStandardMaterial).map, this.uniforms);
    this.outline = new THREE.SkinnedMesh(this.mesh.geometry, lineMaterial());
    this.outline.name = 'outline';
    this.outline.bind(this.mesh.skeleton, this.mesh.bindMatrix);
    this.mesh.parent!.add(this.outline);

    // Grensene til en figur med skjelett følger ikke posituren: en romslig kule rundt hele ham
    // (figuren ligger under et ledd som er skalert til centimeter).
    const bounds = new THREE.Sphere(new THREE.Vector3(0, 150, 0), 290);
    for (const m of [this.mesh, this.outline]) {
      m.boundingSphere = bounds;
      m.castShadow = m !== this.outline;
      m.receiveShadow = false;
    }
    this.refresh();
  }

  private refresh(): void {
    this.mesh.material = this.currentLook === 'painted' ? this.painted : this.original;
    this.outline.visible = !this.far && this.outlined && this.currentLook === 'painted';
  }

  get look(): LeshyLook {
    return this.currentLook;
  }

  /** Malt som resten av spillet, eller slik han kom fra Meshy. */
  set look(look: LeshyLook) {
    this.currentLook = look;
    this.refresh();
  }

  get contour(): boolean {
    return this.outlined;
  }

  set contour(on: boolean) {
    this.outlined = on;
    this.refresh();
  }

  get distant(): boolean {
    return this.far;
  }

  /** Langt unna: tegnes uten kontur. */
  set distant(on: boolean) {
    if (on === this.far) return;
    this.far = on;
    this.refresh();
  }

  /** Rydder opp. Figuren blir stående der den er (en kløyvd Leshy tegnes videre som to halvdeler). */
  dispose(): void {
    this.painted.dispose();
    this.mesh.skeleton.dispose();
  }
}
