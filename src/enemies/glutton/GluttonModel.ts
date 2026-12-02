import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

import { LINE, lineMaterial, ramp } from '../../player/apprentice/build';

/**
 * Storeteren («Glutton») som ferdig 3D-modell: en feit, råtten skogsskapning
 * med gevir, hette og en munn tvers over magen. Modellen er rigget for hånd
 * (ikke Mixamo), med egne bein for kjevene i magemunnen og «myke» bein i mage,
 * flanker, bryst og rumpe som vi lar disse (se Glutton).
 *
 * Fila i public/models er krympet fra originalen (52 MB): bare fargeteksturen
 * er med (2K JPEG), og testanimasjonen og det ubrukte ekstra skjelettet er
 * fjernet.
 */
export const GLUTTON_URL = `${import.meta.env.BASE_URL}models/glutton.glb`;

/** Beina i skjelettet, slik de heter i fila. */
export const GLUTTON_BONES = [
  'Root', 'Pelvis', 'Abdomen', 'Spine', 'Chest', 'Neck', 'Head',
  'Maw.Upper', 'Maw.Lower',
  'Clavicle.L', 'UpperArm.L', 'Forearm.L', 'Hand.L', 'Clavicle.R', 'UpperArm.R', 'Forearm.R', 'Hand.R',
  'Thigh.L', 'Shin.L', 'Foot.L', 'Toes.L', 'Thigh.R', 'Shin.R', 'Foot.R', 'Toes.R',
  'Soft.Belly', 'Soft.Flank.L', 'Soft.Flank.R', 'Soft.Pectoral.L', 'Soft.Pectoral.R', 'Soft.Rump.L', 'Soft.Rump.R',
] as const;
export type GluttonBone = (typeof GLUTTON_BONES)[number];

export interface GluttonAsset {
  scene: THREE.Object3D;
}

let pending: Promise<GluttonAsset> | null = null;

/**
 * Henter modellen (én gang, deles av alle som spør). En side som ikke kan
 * hente .glb-filer selv (forhåndsvisningen som deles på nett) kan legge
 * innholdet i `window.__gluttonModel` før siden lastes.
 */
export function loadGlutton(url = GLUTTON_URL): Promise<GluttonAsset> {
  const loader = new GLTFLoader();
  const given = (globalThis as { __gluttonModel?: ArrayBuffer }).__gluttonModel;
  pending ??= (given ? loader.parseAsync(given, '') : loader.loadAsync(url)).then((g) => ({ scene: g.scene }));
  return pending;
}

export type GluttonLook = 'painted' | 'original';

/** Hvor mye lysere enn teksturen figuren males i tegnet stil. */
const PAINT_LIFT = 1.3;
/** Konturens tykkelse (m ved modellens egen størrelse). */
const LINE_WIDTH = 0.011;
/** Lenger unna kameraet enn dette (m) tegnes den uten kontur. */
export const GLUTTON_FAR = 38;
/** Kula som brukes for å avgjøre om monsteret er i bildet (romslig, så armer og gevir alltid er innenfor). */
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 2.6);

/** Konturen trenger normaler som er like i alle hjørner som deler plass, ellers sprekker den i sømmene. */
const outlineGeometry = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function smoothed(source: THREE.BufferGeometry): THREE.BufferGeometry {
  let g = outlineGeometry.get(source);
  if (g) return g;
  const pos = source.getAttribute('position');
  const nor = source.getAttribute('normal');
  const sum = new Map<string, [number, number, number]>();
  const key = (i: number) => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const s = sum.get(k);
    if (s) {
      s[0] += nor.getX(i);
      s[1] += nor.getY(i);
      s[2] += nor.getZ(i);
    } else sum.set(k, [nor.getX(i), nor.getY(i), nor.getZ(i)]);
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const s = sum.get(key(i))!;
    const l = Math.hypot(s[0], s[1], s[2]) || 1;
    out[i * 3] = s[0] / l;
    out[i * 3 + 1] = s[1] / l;
    out[i * 3 + 2] = s[2] / l;
  }
  g = new THREE.BufferGeometry();
  for (const name of Object.keys(source.attributes)) if (name !== 'normal') g.setAttribute(name, source.getAttribute(name));
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  g.setIndex(source.getIndex());
  outlineGeometry.set(source, g);
  return g;
}

export interface GluttonUniforms {
  /** Blinker når den tar skade (0–1). */
  flash: { value: number };
  /** Løses opp (0 = hel, 1 = borte). */
  fade: { value: number };
}

/** Malt materiale: tre lystrinn. Hver figur har sitt eget (blink og oppløsning), men alle deler samme program. */
function paintedMaterial(map: THREE.Texture | null, uniforms: GluttonUniforms): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ map, gradientMap: ramp, side: THREE.DoubleSide });
  // Teksturen er malt mørk: løft den, så den ikke forsvinner i skyggen under trærne
  m.color.setScalar(PAINT_LIFT);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGluttonFlash = uniforms.flash;
    shader.uniforms.uGluttonFade = uniforms.fade;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGluttonFlash;
        uniform float uGluttonFade;
        float gluttonHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // Mykt støy over teksturen: bestemmer hvor den løses opp først
        float gluttonNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(gluttonHash(i), gluttonHash(i + vec2(1.0, 0.0)), f.x), mix(gluttonHash(i + vec2(0.0, 1.0)), gluttonHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float gluttonEdge = 0.0;
        #ifdef USE_MAP
        if (uGluttonFade > 0.0) {
          float n = gluttonNoise(vMapUv * 60.0) * 0.96 + 0.02;
          if (n < uGluttonFade) discard;
          gluttonEdge = 1.0 - smoothstep(0.0, 0.1, n - uGluttonFade);
        }
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          totalEmissiveRadiance += vec3(1.0, 0.82, 0.7) * uGluttonFlash * 0.55;
          // Kanten der den løses opp gløder sykelig gulgrønt
          totalEmissiveRadiance += vec3(0.7, 1.0, 0.25) * gluttonEdge * 2.0;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'glutton-painted';
  return m;
}

export class GluttonModel {
  /** Modellen slik den er laget: ser mot +z, og monsterets venstre side er +x. */
  readonly root: THREE.Object3D;
  readonly mesh: THREE.SkinnedMesh;
  readonly bones: Record<GluttonBone, THREE.Bone>;
  private readonly outline: THREE.SkinnedMesh;
  private readonly original: THREE.Material;
  private readonly painted: THREE.MeshToonMaterial;
  readonly uniforms: GluttonUniforms = { flash: { value: 0 }, fade: { value: 0 } };
  private currentLook: GluttonLook = 'painted';
  private outlined = true;
  private far = false;

  constructor(asset: GluttonAsset) {
    this.root = cloneSkinned(asset.scene);
    this.root.name = 'glutton-model';
    let mesh: THREE.SkinnedMesh | null = null;
    const found = new Map<string, THREE.Bone>();
    this.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
      if ((o as THREE.Bone).isBone) found.set(o.name, o as THREE.Bone);
    });
    if (!mesh) throw new Error('Glutton-modellen har ingen figur');
    this.mesh = mesh as THREE.SkinnedMesh;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    this.mesh.boundingSphere = BOUNDS.clone();

    // three.js bytter ut punktum i navn: «Maw.Upper» heter «MawUpper» etter lasting
    const bones = {} as Record<GluttonBone, THREE.Bone>;
    for (const name of GLUTTON_BONES) {
      const b = found.get(name) ?? found.get(name.replace(/\./g, ''));
      if (!b) throw new Error(`Glutton-modellen mangler beinet ${name}`);
      bones[name] = b;
    }
    this.bones = bones;

    this.original = this.mesh.material as THREE.Material;
    const std = this.original as THREE.MeshStandardMaterial;
    this.painted = paintedMaterial(std.map, this.uniforms);
    this.outline = new THREE.SkinnedMesh(smoothed(this.mesh.geometry), lineMaterial(LINE.dark, LINE_WIDTH));
    this.outline.name = 'outline';
    this.outline.bind(this.mesh.skeleton, this.mesh.bindMatrix);
    this.outline.boundingSphere = BOUNDS.clone();
    this.mesh.parent!.add(this.outline);
    this.look = 'painted';
  }

  get look(): GluttonLook {
    return this.currentLook;
  }

  /** Tegnet stil som resten av spillet, eller slik modellen ble eksportert. */
  set look(look: GluttonLook) {
    this.currentLook = look;
    this.mesh.material = look === 'painted' ? this.painted : this.original;
    this.outline.visible = !this.far && look === 'painted' && this.outlined;
  }

  get contour(): boolean {
    return this.outlined;
  }

  /** Tynn mørk kontur rundt figuren (bare i tegnet stil). */
  set contour(on: boolean) {
    this.outlined = on;
    this.look = this.currentLook;
  }

  get distant(): boolean {
    return this.far;
  }

  /** Langt unna: tegnes uten kontur. */
  set distant(on: boolean) {
    if (on === this.far) return;
    this.far = on;
    this.look = this.currentLook;
  }

  /** Rydder opp. Figuren blir stående der den er (en kløyvd storeter tegnes videre som to halvdeler). */
  dispose(): void {
    this.painted.dispose();
    this.mesh.skeleton.dispose();
  }
}
