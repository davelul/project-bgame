import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

import { LINE, lineMaterial, ramp } from '../../player/apprentice/build';

/**
 * Ulven som ferdig 3D-modell: en stor, gråsvart ulv med runehalsbånd, et
 * stykke lenke og et sverd i kjeften. Modellen kom fra Meshy uten skjelett.
 * Det har vi satt inn selv (scripts/rig-wolf.mjs): 35 bein med rygg, nakke,
 * hode, kjeve, ører, hale, skulderblad og hele beina ned til potene, og to
 * bein i lenka så den kan henge og slenge.
 *
 * Fila i public/models er eksporten (30 MB) med skjelett og vekter lagt til,
 * og bare fargeteksturen (2K JPEG).
 */
export const WOLF_URL = `${import.meta.env.BASE_URL}models/wolf.glb`;

/** Beina i skjelettet, slik de heter i fila. */
export const WOLF_BONES = [
  'Root', 'Pelvis', 'Spine1', 'Spine2', 'Chest', 'Neck1', 'Neck2', 'Head', 'Jaw', 'Ear.L', 'Ear.R',
  'Chain1', 'Chain2',
  'Tail1', 'Tail2', 'Tail3', 'Tail4',
  'Scapula.L', 'UpperArm.L', 'Forearm.L', 'Wrist.L', 'FrontPaw.L', 'Thigh.L', 'Shin.L', 'Hock.L', 'HindPaw.L',
  'Scapula.R', 'UpperArm.R', 'Forearm.R', 'Wrist.R', 'FrontPaw.R', 'Thigh.R', 'Shin.R', 'Hock.R', 'HindPaw.R',
] as const;
export type WolfBone = (typeof WOLF_BONES)[number];

export interface WolfAsset {
  scene: THREE.Object3D;
}

let pending: Promise<WolfAsset> | null = null;

/**
 * Henter modellen (én gang, deles av alle som spør). En side som ikke kan
 * hente .glb-filer selv (forhåndsvisningen som deles på nett) kan legge
 * innholdet i `window.__wolfModel` før siden lastes.
 */
export function loadWolf(url = WOLF_URL): Promise<WolfAsset> {
  const loader = new GLTFLoader();
  const given = (globalThis as { __wolfModel?: ArrayBuffer }).__wolfModel;
  pending ??= (given ? loader.parseAsync(given, '') : loader.loadAsync(url)).then((g) => ({ scene: g.scene }));
  return pending;
}

export type WolfLook = 'painted' | 'original';

/** Hvor mye lysere enn teksturen figuren males i tegnet stil. */
const PAINT_LIFT = 1.2;
/** Konturens tykkelse (m ved modellens egen størrelse). */
const LINE_WIDTH = 0.007;
/** Lenger unna kameraet enn dette (m) tegnes den uten kontur. */
export const WOLF_FAR = 38;
/** Kula som brukes for å avgjøre om ulven er i bildet (romslig, så hale, sverd og løftede poter alltid er innenfor). */
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.7);

/**
 * Øynene er malt på modellen og kan ikke rulle. Pupillene legger vi derfor på
 * selv, som to små mørke skiver som kan flytte seg i øyet: [midt i øyet,
 * retningen øyet ser ut av hodet] i modellens rom (venstre øye; høyre er speilet).
 */
const EYE = { at: new THREE.Vector3(0.0678, 1.3535, 0.8687), out: new THREE.Vector3(0.545, -0.097, 0.833).normalize(), pupil: 0.0048, travel: 0.0115 };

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

export interface WolfUniforms {
  /** Blinker når den tar skade (0–1). */
  flash: { value: number };
  /** Løses opp (0 = hel, 1 = borte). */
  fade: { value: number };
  /** Hvor sterkt øynene og runene i halsbåndet og sverdet lyser (1 = vanlig). */
  glow: { value: number };
}

/** Malt materiale: tre lystrinn. Hver figur har sitt eget (blink og oppløsning), men alle deler samme program. */
function paintedMaterial(map: THREE.Texture | null, uniforms: WolfUniforms): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ map, gradientMap: ramp, side: THREE.DoubleSide });
  // Teksturen er malt mørk: løft den, så den ikke forsvinner i skyggen under trærne
  m.color.setScalar(PAINT_LIFT);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWolfFlash = uniforms.flash;
    shader.uniforms.uWolfFade = uniforms.fade;
    shader.uniforms.uWolfGlow = uniforms.glow;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWolfFlash;
        uniform float uWolfFade;
        uniform float uWolfGlow;
        float wolfHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // Mykt støy over teksturen: bestemmer hvor den løses opp først
        float wolfNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wolfHash(i), wolfHash(i + vec2(1.0, 0.0)), f.x), mix(wolfHash(i + vec2(0.0, 1.0)), wolfHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float wolfEdge = 0.0;
        // Det isblå i teksturen (øynene og runene) lyser av seg selv
        float wolfRune = smoothstep(0.1, 0.3, min(diffuseColor.g, diffuseColor.b) - diffuseColor.r) * smoothstep(0.25, 0.55, diffuseColor.b);
        vec3 wolfLight = diffuseColor.rgb * wolfRune;
        #ifdef USE_MAP
        if (uWolfFade > 0.0) {
          float n = wolfNoise(vMapUv * 60.0) * 0.96 + 0.02;
          if (n < uWolfFade) discard;
          wolfEdge = 1.0 - smoothstep(0.0, 0.1, n - uWolfFade);
        }
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          totalEmissiveRadiance += vec3(1.0, 0.82, 0.7) * uWolfFlash * 0.55;
          totalEmissiveRadiance += wolfLight * uWolfGlow * 0.3;
          // Kanten der den løses opp gløder isblått, som runene
          totalEmissiveRadiance += vec3(0.4, 0.9, 1.0) * wolfEdge * 2.0;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'wolf-painted';
  return m;
}

export class WolfModel {
  /** Modellen slik den er rigget: ser mot +z, ulvens venstre side er +x, og potene står på y = 0. */
  readonly root: THREE.Object3D;
  readonly mesh: THREE.SkinnedMesh;
  readonly bones: Record<WolfBone, THREE.Bone>;
  private readonly outline: THREE.SkinnedMesh;
  /** Pupillene: skiva, der den ligger når øyet ser rett fram, og hva som er opp og til siden i øyet (i hodebeinets rom). */
  private readonly pupils: { mesh: THREE.Mesh; home: THREE.Vector3; up: THREE.Vector3; side: THREE.Vector3 }[] = [];
  private readonly original: THREE.Material;
  private readonly painted: THREE.MeshToonMaterial;
  readonly uniforms: WolfUniforms = { flash: { value: 0 }, fade: { value: 0 }, glow: { value: 1 } };
  private currentLook: WolfLook = 'painted';
  private outlined = true;
  private far = false;

  constructor(asset: WolfAsset) {
    this.root = cloneSkinned(asset.scene);
    this.root.name = 'wolf-model';
    let mesh: THREE.SkinnedMesh | null = null;
    const found = new Map<string, THREE.Bone>();
    this.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
      if ((o as THREE.Bone).isBone) found.set(o.name, o as THREE.Bone);
    });
    if (!mesh) throw new Error('Ulvemodellen har ingen figur');
    this.mesh = mesh as THREE.SkinnedMesh;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    this.mesh.boundingSphere = BOUNDS.clone();

    // three.js bytter ut punktum i navn: «Ear.L» heter «EarL» etter lasting
    const bones = {} as Record<WolfBone, THREE.Bone>;
    for (const name of WOLF_BONES) {
      const b = found.get(name) ?? found.get(name.replace(/\./g, ''));
      if (!b) throw new Error(`Ulvemodellen mangler beinet ${name}`);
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

    // Pupillene følger hodebeinet
    this.root.updateMatrixWorld(true);
    const head = this.bones.Head;
    const toHead = new THREE.Matrix4().copy(head.matrixWorld).invert().multiply(this.root.matrixWorld);
    const turn = new THREE.Quaternion().setFromRotationMatrix(toHead);
    const dot = new THREE.CircleGeometry(EYE.pupil, 14);
    const black = new THREE.MeshBasicMaterial({ color: '#0a0f14', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (const side of [1, -1]) {
      const out = new THREE.Vector3(EYE.out.x * side, EYE.out.y, EYE.out.z);
      const up = new THREE.Vector3(0, 1, 0).addScaledVector(out, -out.y).normalize();
      const mesh = new THREE.Mesh(dot, black);
      mesh.name = 'pupil';
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), out).premultiply(turn);
      // Smale pupiller, som hos et rovdyr som stirrer
      mesh.scale.set(0.8, 1.15, 1);
      const home = new THREE.Vector3(EYE.at.x * side, EYE.at.y, EYE.at.z).addScaledVector(out, 0.0012).applyMatrix4(toHead);
      mesh.position.copy(home);
      head.add(mesh);
      this.pupils.push({ mesh, home, up: up.applyQuaternion(turn), side: new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), out).normalize().applyQuaternion(turn) });
    }
  }

  /** Hvor øynene ser i forhold til hodet (rad): oppover (+) og mot ulvens venstre (+). Pupillene flytter seg i øyet. */
  eyes(up: number, left: number): void {
    const u = Math.sin(Math.max(-0.35, Math.min(0.62, up))) * EYE.travel;
    const l = Math.sin(Math.max(-0.5, Math.min(0.5, left))) * EYE.travel;
    for (const p of this.pupils) p.mesh.position.copy(p.home).addScaledVector(p.up, u).addScaledVector(p.side, -l);
  }

  /** Pupillene skjules når figuren løses opp. */
  set pupilsShown(on: boolean) {
    for (const p of this.pupils) p.mesh.visible = on;
  }

  get look(): WolfLook {
    return this.currentLook;
  }

  /** Tegnet stil som resten av spillet, eller slik modellen ble eksportert. */
  set look(look: WolfLook) {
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

  /** Rydder opp. Figuren blir stående der den er (en kløyvd ulv tegnes videre som to halvdeler). */
  dispose(): void {
    for (const p of this.pupils) p.mesh.removeFromParent();
    this.painted.dispose();
    this.mesh.skeleton.dispose();
  }
}
