import * as THREE from 'three';

import { createRng, range, type Rng } from '../../core/random';
import { lineMaterial, ramp, Sculpt, tube, v3 } from '../../player/apprentice/build';
import { clay, field, sculpt, type Clay } from '../../player/apprentice/sdf';

/**
 * Det eldgamle skogstrollet, formet etter konseptkunsten: lutrygget og tungt,
 * med pukkel, lange armer til knærne og stolpebein. Kroppen er «leire» (myke
 * klumper som smelter sammen til én flate, se apprentice/sdf.ts) som så får
 * en grov, forvitret overflate av støy, og farges som gråbrun stein, bark på
 * beina og mose der flaten vender opp. Sopp, kjuker, bregner, hår og skjegg
 * sitter fast på leddene.
 *
 * Modellen er bygget i «menneskestørrelse» (ca. 1,5 m) og skaleres opp av
 * ForestTroll. −Z er fremover, +X er trollets høyre.
 */
export const TROLL_BODY = {
  pelvisY: 0.62,
  hipX: 0.23,
  thigh: 0.27,
  shin: 0.25,
  ankle: 0.06,
  upperArm: 0.4,
  forearm: 0.4,
  /** Hvor mye større enn modellen trollet er i verden (ca. 2,3 × spilleren). */
  scale: 2.6,
};

export interface TrollJoints {
  pelvis: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  head: THREE.Bone;
  jaw: THREE.Bone;
  shoulderL: THREE.Bone;
  elbowL: THREE.Bone;
  handL: THREE.Bone;
  fingersL: THREE.Bone;
  shoulderR: THREE.Bone;
  elbowR: THREE.Bone;
  handR: THREE.Bone;
  fingersR: THREE.Bone;
  thighL: THREE.Bone;
  kneeL: THREE.Bone;
  footL: THREE.Bone;
  thighR: THREE.Bone;
  kneeR: THREE.Bone;
  footR: THREE.Bone;
}

/** Styrer forsteiningen og sprekkene i alle materialene til ett troll. */
export interface StoneUniforms {
  petrify: { value: number };
  crack: { value: number };
}

const OUTLINE = '#2b2620';
const OUTLINE_BROWN = '#33241a';

// --- Støy ---------------------------------------------------------------------
function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Glatt 3D-støy i [0, 1]. */
function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - xi);
  const v = s(y - yi);
  const w = s(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
/** To lag støy oppå hverandre, i [-1, 1]. */
const fbm = (x: number, y: number, z: number) => (noise3(x, y, z) * 0.65 + noise3(x * 2.1 + 7, y * 2.1 + 3, z * 2.1 + 11) * 0.35) * 2 - 1;
const sstep = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const GLSL = /* glsl */ `
uniform float uPetrify;
uniform float uCrack;
float trollHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float trollNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(trollHash(i), trollHash(i + vec3(1,0,0)), f.x), mix(trollHash(i + vec3(0,1,0)), trollHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(trollHash(i + vec3(0,0,1)), trollHash(i + vec3(1,0,1)), f.x), mix(trollHash(i + vec3(0,1,1)), trollHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Avstand til nærmeste og nest nærmeste «steinflak», og et tilfeldig tall for det nærmeste
vec3 trollCells(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p);
  float d1 = 9.0; float d2 = 9.0; float id = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 c = i + g;
    vec3 o = vec3(trollHash(c), trollHash(c + 17.3), trollHash(c + 41.7));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; id = o.x; } else if (d < d2) { d2 = d; }
  }
  return vec3(d1, d2, id);
}
`;

/** Lar materialet bli til grå granitt og sprekke opp, styrt av trollets uniformer. */
function stoneable<T extends THREE.MeshToonMaterial>(m: T, u: StoneUniforms, body: boolean): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPetrify = u.petrify;
    sh.uniforms.uCrack = u.crack;
    if (body) {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSpread;\nattribute float aMoss;\nattribute float aShade;\nvarying float vSpread;\nvarying float vMoss;\nvarying float vShade;\nvarying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpread = aSpread;\nvMoss = aMoss;\nvShade = aShade;\nvRest = position;');
    }
    const chunk = body
      ? /* glsl */ `
        // Forsteiningen kryper oppover fra føtter og hender
        float tn = trollNoise(vRest * 9.0);
        float stoneAmt = (1.0 - smoothstep(uPetrify * 1.4 - 0.3, uPetrify * 1.4, vSpread + tn * 0.12)) * step(0.001, uPetrify);
        // Steinen: flak i litt ulik tone, og rifter og furer som blekkstreker
        diffuseColor.rgb *= 1.0 - 0.14 * step(0.52, trollNoise(vRest * 3.4 + 5.0));
        vec3 plate = trollCells(vRest * 4.3 + (tn - 0.5) * 0.5);
        float rift = (1.0 - smoothstep(0.012, 0.045, plate.y - plate.x)) * step(0.42, fract(plate.z * 7.3 + trollNoise(vRest * 2.0) * 0.6));
        diffuseColor.rgb *= 0.93 + 0.14 * plate.z;
        diffuseColor.rgb *= 1.0 - 0.55 * rift;
        // Mosen: skarp, uregelmessig kant og to–tre grønntoner, som malt med pensel
        float mossy = smoothstep(0.4, 0.47, vMoss + (trollNoise(vRest * 13.0) - 0.5) * 0.5);
        vec3 mossCol = mix(vec3(0.045, 0.13, 0.035), vec3(0.13, 0.25, 0.05), step(0.48, trollNoise(vRest * 6.0 + 4.0)));
        mossCol = mix(mossCol, vec3(0.24, 0.36, 0.07), step(0.8, trollNoise(vRest * 10.0 + 1.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, mossCol, mossy) * vShade;
        float lum = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2));
        vec3 granite = vec3(0.33, 0.34, 0.36) * (0.7 + 0.35 * trollNoise(vRest * 26.0) + 0.9 * lum) * (0.4 + 0.6 * vShade) * (1.0 - 0.35 * rift);
        // Mosen tørker inn til støvete grågrønn
        vec3 dusty = vec3(0.27, 0.3, 0.24) * (0.8 + 0.3 * tn) * (0.4 + 0.6 * vShade);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(granite, dusty, mossy * 0.75), stoneAmt);
        float crackAmt = 0.0;
        if (uCrack > 0.0) {
          vec3 cell = trollCells(vRest * 5.2 + tn * 0.35);
          // Sprekkene starter i overkroppen og sprer seg utover
          float order = cell.z * 0.35 + (1.0 - vSpread) * 0.55;
          float reveal = smoothstep(order - 0.04, order + 0.1, uCrack * 1.05);
          crackAmt = (1.0 - smoothstep(0.015 + 0.03 * uCrack, 0.04 + 0.07 * uCrack, cell.y - cell.x)) * reveal;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.05, 0.045), crackAmt);
        }`
      : /* glsl */ `
        float stoneAmt = smoothstep(0.4, 1.0, uPetrify);
        float lum = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.33, 0.34) * (0.6 + 1.2 * lum), stoneAmt);
        float crackAmt = 0.0;`;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${body ? 'varying float vSpread;\nvarying float vMoss;\nvarying float vShade;\nvarying vec3 vRest;\n' : ''}${GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${chunk}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = totalEmissiveRadiance * (1.0 - stoneAmt) + vec3(1.0, 0.5, 0.18) * crackAmt * 0.035;');
  };
  m.customProgramCacheKey = () => (body ? 'forest-troll-body' : 'forest-troll-part');
  return m;
}

export class TrollModel {
  readonly root = new THREE.Group();
  readonly joints: TrollJoints;
  readonly uniforms: StoneUniforms = { petrify: { value: 0 }, crack: { value: 0 } };
  /** Øynene: gløder i rav, og slukner når trollet dør. */
  readonly eyeMaterial = new THREE.MeshBasicMaterial({ color: '#ffc93a', toneMapped: false });
  readonly eyeGlow: THREE.Sprite[] = [];
  private readonly eyeAt: THREE.Vector3[] = [];
  /** Soppen med lys i: slukner også. */
  readonly glowCaps!: THREE.MeshToonMaterial;
  /** Skjegget og håret i nakken svaier litt etter. */
  readonly beard = new THREE.Group();
  readonly mane = new THREE.Group();
  /** Punkter inni kroppen (i rommet til hvert ledd): her kommer steinbitene fra når det knuses. */
  readonly volume: { bone: THREE.Bone; at: THREE.Vector3; size: number; kind: 'rock' | 'moss' | 'cap' }[] = [];
  /** Skuldrene, i brystets rom: herfra drysser grus før det sprekker. */
  readonly shoulders: THREE.Vector3[] = [v3(-0.42, 0.3, 0), v3(0.42, 0.3, 0), v3(0.05, 0.46, 0.14)];

  constructor() {
    const B = TROLL_BODY;
    const u = this.uniforms;
    const mat = (color: string, o: { emissive?: string; emissiveIntensity?: number; side?: THREE.Side } = {}) =>
      stoneable(new THREE.MeshToonMaterial({ color, gradientMap: ramp, emissive: o.emissive ?? '#000000', emissiveIntensity: o.emissiveIntensity ?? 1, side: o.side ?? THREE.FrontSide }), u, false);

    // --- Skjelettet ----------------------------------------------------------
    const bone = (name: string, x: number, y: number, z: number, parent?: THREE.Object3D) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, z);
      parent?.add(b);
      return b;
    };
    const pelvis = bone('hips', 0, B.pelvisY, 0.02, this.root);
    const spine = bone('spine', 0, 0.1, 0, pelvis);
    const chest = bone('chest', 0, 0.3, -0.06, spine);
    const head = bone('head', 0, 0.2, -0.27, chest);
    const jaw = bone('jaw', 0, -0.085, -0.02, head);
    const arm = (s: number, n: string) => {
      const a = bone(`upperArm${n}`, s * 0.41, 0.14, -0.04, chest);
      const b = bone(`forearm${n}`, 0, -B.upperArm, 0, a);
      const c = bone(`hand${n}`, 0, -B.forearm, 0, b);
      const d = bone(`fingers${n}`, 0, -0.15, 0, c);
      return [a, b, c, d] as const;
    };
    const leg = (s: number, n: string) => {
      const a = bone(`thigh${n}`, s * B.hipX, -0.04, 0, pelvis);
      const b = bone(`shin${n}`, 0, -B.thigh, 0, a);
      const c = bone(`foot${n}`, 0, -B.shin, 0, b);
      return [a, b, c] as const;
    };
    const [shoulderL, elbowL, handL, fingersL] = arm(-1, 'L');
    const [shoulderR, elbowR, handR, fingersR] = arm(1, 'R');
    const [thighL, kneeL, footL] = leg(-1, 'L');
    const [thighR, kneeR, footR] = leg(1, 'R');
    this.joints = { pelvis, spine, chest, head, jaw, shoulderL, elbowL, handL, fingersL, shoulderR, elbowR, handR, fingersR, thighL, kneeL, footL, thighR, kneeR, footR };
    const bones = Object.values(this.joints) as THREE.Bone[];
    const ix = (b: THREE.Bone) => bones.indexOf(b);
    const one = (b: THREE.Bone): [number, number][] => [[ix(b), 1]];
    const two = (a: THREE.Bone, b: THREE.Bone, w = 0.5): [number, number][] => [[ix(a), w], [ix(b), 1 - w]];
    // Grunnstilling mens leira formes: armene og beina ut fra kroppen
    shoulderL.rotation.z = -0.75;
    shoulderR.rotation.z = 0.75;
    thighL.rotation.z = -0.14;
    thighR.rotation.z = 0.14;
    this.root.updateMatrixWorld(true);

    // --- Leira ---------------------------------------------------------------
    const list: Clay[] = [
      // Bekken, en diger vom, bred brystkasse og en skjev pukkel
      clay(pelvis, one(pelvis), [-0.13, 0, 0], [0.13, 0, 0], 0.2, 0.2, 0.06, [1, 0.9, 0.95]),
      clay(spine, two(spine, pelvis, 0.7), [0, 0.06, -0.06], [0, 0.2, -0.07], 0.3, 0.31, 0.045, [1.1, 1, 0.92]),
      clay(chest, two(chest, spine, 0.75), [-0.17, 0.03, -0.02], [0.17, 0.03, -0.02], 0.29, 0.29, 0.05),
      clay(chest, one(chest), [-0.17, 0.05, -0.2], [-0.12, 0.07, -0.25], 0.14, 0.13, 0.022),
      clay(chest, one(chest), [0.17, 0.05, -0.2], [0.12, 0.07, -0.25], 0.14, 0.13, 0.022),
      clay(chest, one(chest), [-0.08, 0.2, 0.1], [0.13, 0.2, 0.13], 0.24, 0.27, 0.08),
      clay(chest, one(chest), [0.02, 0.05, 0.16], [0.04, -0.12, 0.12], 0.24, 0.2, 0.08),
      // Nakken: tykk og kort, hodet sitter lavt mellom skuldrene
      clay(chest, two(chest, head), [0, 0.18, -0.08], [0, 0.2, -0.24], 0.17, 0.14, 0.06),
    ];
    for (const [s, sh, el, ha, fi] of [[-1, shoulderL, elbowL, handL, fingersL], [1, shoulderR, elbowR, handR, fingersR]] as const) {
      list.push(
        // Skuldermassen ut fra nakken, og en rund, tung skulder
        clay(chest, one(chest), [s * 0.16, 0.24, 0.02], [s * 0.38, 0.19, -0.02], 0.17, 0.17, 0.07),
        clay(sh, two(sh, chest, 0.6), [0, 0.02, 0], [0, -0.08, 0], 0.175, 0.16, 0.035),
        clay(sh, one(sh), [0, -0.06, 0], [0, -B.upperArm, 0], 0.15, 0.115, 0.05),
        clay(sh, one(sh), [0, -0.16, -0.05], [0, -0.26, -0.045], 0.115, 0.1, 0.025),
        // Underarmen blir tykkere mot håndleddet, som en klubbe
        clay(el, one(el), [0, 0.02, 0], [0, -0.1, 0], 0.118, 0.115, 0.04),
        clay(el, one(el), [0, -0.08, 0], [0, -B.forearm, 0], 0.118, 0.13, 0.04),
        clay(el, one(el), [s * 0.03, -0.14, 0.035], [s * 0.03, -0.28, 0.025], 0.1, 0.11, 0.025),
        // Neve: bred håndbak, tre tykke fingre og en tommel
        clay(ha, one(ha), [0, -0.02, 0], [0, -0.13, 0], 0.115, 0.12, 0.04, [0.62, 1, 1]),
        clay(ha, one(ha), [s * 0.02, -0.04, -0.07], [s * 0.01, -0.12, -0.1], 0.05, 0.05, 0.03),
        clay(ha, one(ha), [s * -0.02, -0.06, -0.1], [s * -0.07, -0.15, -0.135], 0.045, 0.036, 0.02),
        clay(ha, one(ha), [s * -0.07, -0.15, -0.135], [s * -0.1, -0.2, -0.13], 0.036, 0.028, 0.012),
      );
      for (const z of [-0.07, 0.005, 0.078]) {
        list.push(
          clay(ha, one(ha), [s * 0.025, -0.13, z], [s * 0.025, -0.15, z], 0.048, 0.048, 0.02),
          clay(fi, one(fi), [s * 0.02, 0.01, z], [s * -0.005, -0.085, z], 0.044, 0.04, 0.012),
          clay(fi, one(fi), [s * -0.005, -0.085, z], [s * -0.05, -0.15, z], 0.04, 0.03, 0.01),
        );
      }
    }
    for (const [s, th, kn, fo] of [[-1, thighL, kneeL, footL], [1, thighR, kneeR, footR]] as const) {
      list.push(
        clay(th, two(th, pelvis, 0.7), [0, 0.02, 0], [0, -0.1, 0], 0.2, 0.19, 0.06),
        clay(th, one(th), [0, -0.08, 0], [0, -B.thigh, 0], 0.19, 0.15, 0.05),
        clay(kn, one(kn), [0, 0.01, -0.04], [0, -0.03, -0.045], 0.14, 0.135, 0.02),
        // Leggen er en stolpe, nesten like tykk hele veien
        clay(kn, one(kn), [0, -0.02, 0], [0, -B.shin, 0.01], 0.145, 0.15, 0.04),
        // Flat, tung fot med grove tær
        clay(fo, one(fo), [0, -0.005, 0.03], [0, -0.012, -0.17], 0.085, 0.08, 0.04, [1.55, 0.72, 1]),
      );
      for (const [x, z, r] of [[-0.085, -0.25, 0.04], [-0.03, -0.275, 0.043], [0.03, -0.27, 0.04], [0.085, -0.245, 0.036]] as const) {
        list.push(clay(fo, one(fo), [s * x * 0.9, -0.012, z + 0.06], [s * x, -0.018, z], r, r * 0.92, 0.018, [1, 0.85, 1]));
      }
    }
    list.push(
      // Hodet: lav skalle, tung øyenbrynsbue, potetnese, kinn og en overleppe
      clay(head, one(head), [0, 0.015, 0.03], [0, 0.03, 0.0], 0.15, 0.145, 0.04, [1, 0.94, 1.04]),
      clay(head, one(head), [0, -0.03, -0.04], [0, -0.06, -0.055], 0.11, 0.095, 0.04, [1.12, 1, 1]),
      // Brynsbuen henger tungt ut over øynene
      clay(head, one(head), [-0.095, 0.05, -0.12], [-0.03, 0.062, -0.14], 0.042, 0.046, 0.016),
      clay(head, one(head), [0.095, 0.05, -0.12], [0.03, 0.062, -0.14], 0.042, 0.046, 0.016),
      // Neserygg og en bred potetnese med nesevinger
      clay(head, one(head), [0, 0.05, -0.14], [0, 0.0, -0.17], 0.028, 0.036, 0.02),
      clay(head, one(head), [0, -0.022, -0.19], [0, -0.036, -0.196], 0.046, 0.048, 0.016),
      clay(head, one(head), [-0.04, -0.042, -0.168], [-0.046, -0.044, -0.162], 0.029, 0.029, 0.01),
      clay(head, one(head), [0.04, -0.042, -0.168], [0.046, -0.044, -0.162], 0.029, 0.029, 0.01),
      // Kinnbein og overleppe
      clay(head, one(head), [-0.092, -0.045, -0.095], [-0.105, -0.06, -0.08], 0.056, 0.052, 0.02),
      clay(head, one(head), [0.092, -0.045, -0.095], [0.105, -0.06, -0.08], 0.056, 0.052, 0.02),
      clay(head, one(head), [-0.065, -0.094, -0.128], [0.065, -0.094, -0.128], 0.034, 0.034, 0.016),
      // Spisse ører
      clay(head, one(head), [-0.135, 0.0, 0.0], [-0.235, 0.075, 0.035], 0.04, 0.008, 0.015, [1, 1, 0.5]),
      clay(head, one(head), [0.135, 0.0, 0.0], [0.235, 0.075, 0.035], 0.04, 0.008, 0.015, [1, 1, 0.5]),
      // Underkjeven stikker frem foran overleppa (underbitt)
      clay(jaw, one(jaw), [-0.1, 0.03, 0.02], [-0.085, -0.04, -0.1], 0.05, 0.048, 0.02),
      clay(jaw, one(jaw), [0.1, 0.03, 0.02], [0.085, -0.04, -0.1], 0.05, 0.048, 0.02),
      clay(jaw, one(jaw), [-0.075, -0.045, -0.125], [0.075, -0.045, -0.125], 0.048, 0.048, 0.008),
      clay(jaw, one(jaw), [0, -0.075, -0.11], [0, -0.085, -0.1], 0.055, 0.05, 0.02),
    );

    const geo = sculpt(list, 0.011);
    this.weather(geo, list);
    const skeleton = new THREE.Skeleton(bones);
    const body = stoneable(new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: ramp }), u, true);
    for (const material of [body, lineMaterial(OUTLINE, 0.0042)]) {
      const m = new THREE.SkinnedMesh(geo, material);
      m.frustumCulled = false;
      m.castShadow = material === body;
      m.name = material === body ? 'trollBody' : 'outline';
      this.root.add(m);
      m.bind(skeleton, new THREE.Matrix4());
    }

    // --- Alt som sitter fast på kroppen (bygges i verden, flyttes inn i leddets rom) ----------
    const sc = new Sculpt();
    sc.line = OUTLINE_BROWN;
    const attach = (b: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, outline = 0.003) => {
      b.updateWorldMatrix(true, false);
      g.applyMatrix4(b.matrixWorld.clone().invert());
      sc.add(b, g, m, 0, 0, 0, outline);
    };
    /** Punktet på huden rett innenfor `from` i retningen `dir` (verden). */
    const skin = (from: THREE.Vector3, dir: THREE.Vector3): { p: THREE.Vector3; n: THREE.Vector3 } => {
      const d = dir.clone().normalize();
      const p = from.clone();
      for (let i = 0; i < 90; i++) {
        const f = field(list, p.x, p.y, p.z);
        if (f < 0.002) break;
        p.addScaledVector(d, Math.min(0.04, Math.max(0.003, f * 0.8)));
      }
      const e = 0.004;
      const n = v3(
        field(list, p.x + e, p.y, p.z) - field(list, p.x - e, p.y, p.z),
        field(list, p.x, p.y + e, p.z) - field(list, p.x, p.y - e, p.z),
        field(list, p.x, p.y, p.z + e) - field(list, p.x, p.y, p.z - e),
      ).normalize();
      return { p, n };
    };
    const W = (b: THREE.Object3D, x: number, y: number, z: number) => b.localToWorld(v3(x, y, z));
    const rng = createRng(77);

    this.buildFace(attach, mat, skin, head, jaw, W);
    this.buildHair(attach, mat, skin, head, jaw, W, rng);
    this.buildGrowth(attach, mat, skin, W, rng);
    sc.finish();

    // Tilbake til nøytral stilling
    shoulderL.rotation.z = 0;
    shoulderR.rotation.z = 0;
    thighL.rotation.z = 0;
    thighR.rotation.z = 0;

    // Hvor steinbitene kommer fra når trollet knuses
    const vol = (b: THREE.Bone, x: number, y: number, z: number, size: number, kind: 'rock' | 'moss' | 'cap' = 'rock') => this.volume.push({ bone: b, at: v3(x, y, z), size, kind });
    vol(pelvis, -0.12, 0, 0, 0.17);
    vol(pelvis, 0.12, 0, 0, 0.17);
    for (const [x, y, z] of [[-0.14, 0.05, -0.12], [0.14, 0.05, -0.12], [0, 0.2, -0.16], [-0.12, 0.2, 0.06], [0.12, 0.2, 0.06]] as const) vol(spine, x, y, z, 0.17);
    for (const [x, y, z] of [[-0.2, 0, -0.1], [0.2, 0, -0.1], [0, 0.05, -0.2], [-0.15, 0.1, 0.12], [0.15, 0.12, 0.14], [0, 0.3, 0.14], [-0.3, 0.2, 0], [0.3, 0.2, 0]] as const) vol(chest, x, y, z, 0.18);
    vol(head, 0, 0.03, 0.02, 0.15);
    vol(head, 0, -0.05, -0.08, 0.1);
    for (const [sh, el, ha] of [[shoulderL, elbowL, handL], [shoulderR, elbowR, handR]] as const) {
      vol(sh, 0, -0.08, 0, 0.14);
      vol(sh, 0, -0.28, 0, 0.12);
      vol(el, 0, -0.1, 0, 0.11);
      vol(el, 0, -0.3, 0, 0.12);
      vol(ha, 0, -0.1, 0, 0.11);
    }
    for (const [th, kn, fo] of [[thighL, kneeL, footL], [thighR, kneeR, footR]] as const) {
      vol(th, 0, -0.1, 0, 0.16);
      vol(kn, 0, -0.02, 0, 0.13);
      vol(kn, 0, -0.18, 0, 0.13);
      vol(fo, 0, 0, -0.1, 0.1);
    }
    for (const [x, y, z] of [[-0.3, 0.34, 0.02], [0.3, 0.36, 0.04], [0, 0.44, 0.16], [-0.12, 0.3, 0.26], [0.16, 0.3, 0.3], [0, 0.1, 0.34]] as const) vol(chest, x, y, z, 0.09, 'moss');
    for (const [x, y, z] of [[-0.34, 0.42, 0], [-0.28, 0.44, 0.06], [0.3, 0.42, 0.04], [0.1, 0.5, 0.14]] as const) vol(chest, x, y, z, 0.05, 'cap');
    vol(elbowL, -0.1, -0.2, 0, 0.05, 'cap');
    vol(elbowL, -0.06, -0.15, 0.04, 0.07, 'moss');
    vol(elbowR, 0.08, -0.18, 0.02, 0.07, 'moss');
  }

  /** Grov, forvitret overflate og farger: stein, bark på beina, mose der flaten vender opp. */
  private weather(geo: THREE.BufferGeometry, list: Clay[]): void {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    const n = pos.count;
    const color = new Float32Array(n * 3);
    const spread = new Float32Array(n);
    const moss = new Float32Array(n);
    const shade = new Float32Array(n);
    const j = this.joints;
    const hands = [j.fingersL.getWorldPosition(v3()), j.fingersR.getWorldPosition(v3())];
    const headAt = j.head.getWorldPosition(v3());
    const nose = j.head.localToWorld(v3(0, -0.04, -0.2));
    const stoneA = new THREE.Color('#77726a');
    const stoneB = new THREE.Color('#a9a498');
    const stoneWarm = new THREE.Color('#94846d');
    const barkA = new THREE.Color('#6d543b');
    const barkB = new THREE.Color('#4a3828');
    const hairCol = new THREE.Color('#4b3625');
    const pink = new THREE.Color('#a98678');
    const c = new THREE.Color();
    const p = v3();
    const nn = v3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i);
      nn.fromBufferAttribute(nor, i);
      // Hvor «åpent» punktet er: lavt i søkk og folder (rundt nese, muskler, fingre)
      const open = Math.min(1, Math.max(0, field(list, p.x + nn.x * 0.05, p.y + nn.y * 0.05, p.z + nn.z * 0.05) / 0.05));
      const f = fbm(p.x * 6.5, p.y * 6.5, p.z * 6.5);
      const fine = noise3(p.x * 19, p.y * 19, p.z * 19);
      const isLeg = Math.abs(p.x) < 0.48 && p.y < 0.6;
      const bark = isLeg ? 1 - sstep(0.36, 0.6, p.y + f * 0.16) : 0;
      const groove = noise3(p.x * 34 + 3, p.y * 4.5, p.z * 34);
      const face = 1 - sstep(0.13, 0.2, p.distanceTo(v3(headAt.x, headAt.y - 0.03, headAt.z - 0.12)));
      // Mose: oppå skuldre, rygg, pukkel og hode, på oversiden av armene, og i flekker ellers
      const high = sstep(0.95, 1.2, p.y);
      const back = Math.max(0, nn.z) * sstep(0.8, 1.05, p.y);
      const patch = sstep(0.56, 0.72, noise3(p.x * 4.1 + 11, p.y * 4.1 + 5, p.z * 4.1 + 2)) * sstep(-0.35, 0.25, nn.y);
      const blotch = noise3(p.x * 5.3 + 2, p.y * 5.3 + 8, p.z * 5.3 + 4);
      let m = sstep(0.42, 0.62, nn.y * 0.8 + (blotch - 0.5) * 1.1 + high * 0.22 - 0.05) * (0.3 + 0.7 * high) + back * 0.8 * sstep(0.45, 0.6, blotch);
      m = Math.max(m, patch * 0.9);
      m = Math.min(1, m) * (1 - face) * (1 - bark * 0.5);
      // Overflaten: store klumper, fine rifter, furer i barken, og mosen ligger litt utenpå
      const d = f * 0.024 + (fine - 0.5) * 0.009 + bark * (groove - 0.5) * 0.016 + m * (0.01 + 0.012 * fine) - (1 - open) * 0.006;
      pos.setXYZ(i, p.x + nn.x * d, p.y + nn.y * d, p.z + nn.z * d);

      c.copy(stoneA).lerp(stoneB, 0.5 + 0.5 * f).lerp(stoneWarm, 0.45 * noise3(p.x * 2.7 + 9, p.y * 2.7, p.z * 2.7));
      c.multiplyScalar(0.9 + 0.2 * fine);
      if (bark > 0) c.lerp(_c.copy(barkA).lerp(barkB, sstep(0.35, 0.65, groove)), bark);
      // Nesa er litt rosa, og håret gror rett ut av skallen
      c.lerp(pink, 0.4 * (1 - sstep(0.03, 0.07, p.distanceTo(nose))));
      const local = j.head.worldToLocal(_p.copy(p));
      const scalp = (1 - sstep(0.16, 0.2, local.length())) * sstep(0.03, 0.09, local.y + local.z * 0.9 - Math.abs(local.x) * 0.1);
      c.lerp(hairCol, scalp);
      shade[i] = 0.36 + 0.64 * sstep(0.25, 0.9, open);
      color.set([c.r, c.g, c.b], i * 3);
      moss[i] = m * (1 - scalp);
      // Forsteiningen starter i føtter og hender
      const hand = Math.min(p.distanceTo(hands[0]!), p.distanceTo(hands[1]!));
      spread[i] = Math.min(1, Math.min(p.y / 1.5, 0.12 + hand / 0.95));
    }
    geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geo.setAttribute('aSpread', new THREE.BufferAttribute(spread, 1));
    geo.setAttribute('aMoss', new THREE.BufferAttribute(moss, 1));
    geo.setAttribute('aShade', new THREE.BufferAttribute(shade, 1));
    geo.computeVertexNormals();
  }

  private buildFace(
    attach: (b: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, outline?: number) => void,
    mat: (color: string, o?: { emissive?: string; emissiveIntensity?: number; side?: THREE.Side }) => THREE.MeshToonMaterial,
    skin: (from: THREE.Vector3, dir: THREE.Vector3) => { p: THREE.Vector3; n: THREE.Vector3 },
    head: THREE.Bone,
    jaw: THREE.Bone,
    W: (b: THREE.Object3D, x: number, y: number, z: number) => THREE.Vector3,
  ): void {
    const socket = mat('#1f1813');
    const tusk = mat('#e8dcba');
    const brow = mat('#3b2a1d');
    for (const s of [-1, 1]) {
      // Små, dyptliggende øyne i mørke øyehuler under brynene
      const at = skin(W(head, s * 0.06, 0.006, -0.4), v3(0, 0, 1));
      const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, -1), at.n);
      const hole = new THREE.SphereGeometry(1, 14, 10).scale(0.03, 0.017, 0.008).applyQuaternion(q);
      hole.translate(at.p.x, at.p.y, at.p.z);
      attach(head, hole, socket, 0);
      const eye = new THREE.SphereGeometry(0.0105, 12, 10);
      eye.translate(at.p.x + at.n.x * 0.006, at.p.y + at.n.y * 0.006 - 0.001, at.p.z + at.n.z * 0.006);
      attach(head, eye, this.eyeMaterial, 0);
      this.eyeAt.push(head.worldToLocal(at.p.clone().addScaledVector(at.n, 0.02)));
      // Buskete bryn: korte tjafser langs brynsbuen
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const b0 = skin(W(head, s * (0.02 + t * 0.085), 0.058 - t * t * 0.02, -0.4), v3(0, 0, 1));
        const tip = b0.p.clone().add(v3(s * 0.03, 0.012 - t * 0.02, -0.012));
        attach(head, tube([b0.p.clone().addScaledVector(b0.n, -0.004), b0.p.clone().lerp(tip, 0.5).add(v3(0, 0.008, -0.006)), tip], (u) => 0.011 * (1 - u * 0.75), 5), brow, 0.002);
      }
      // To butte hoggtenner opp fra underkjeven
      const base = W(jaw, s * 0.058, -0.012, -0.158);
      const pts = [base, base.clone().add(v3(s * 0.006, 0.03, -0.008)), base.clone().add(v3(s * 0.012, 0.06, 0.002))];
      attach(jaw, tube(new THREE.CatmullRomCurve3(pts).getPoints(8), (t) => 0.0165 * (1 - t * 0.6), 8), tusk, 0.002);
    }
    // Munnen: en mørk strek der underleppa møter overleppa
    {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const x = (i / 8 - 0.5) * 0.19;
        const h = skin(W(jaw, x, 0.0 - Math.abs(x) * 0.12, -0.4), v3(0, 0, 1));
        pts.push(h.p.addScaledVector(h.n, -0.002));
      }
      attach(jaw, tube(new THREE.CatmullRomCurve3(pts).getPoints(20), (t) => 0.0065 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.7 + (t > 0.5 ? 0.15 - (t - 0.5) * 1.7 : 0))) + 0.002, 5), socket, 0);
    }
    const glow = glowSprite();
    if (glow) {
      for (const s of [-1, 1]) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: '#ffb52e', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
        sp.position.copy(this.eyeAt[s < 0 ? 0 : 1]!);
        sp.scale.setScalar(0.085);
        head.add(sp);
        this.eyeGlow.push(sp);
      }
    }
  }

  /** Hår, skjegg og bart som tykke «rotlokker», og et par kvister som har satt seg fast. */
  private buildHair(
    attach: (b: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, outline?: number) => void,
    mat: (color: string) => THREE.MeshToonMaterial,
    skin: (from: THREE.Vector3, dir: THREE.Vector3) => { p: THREE.Vector3; n: THREE.Vector3 },
    head: THREE.Bone,
    jaw: THREE.Bone,
    W: (b: THREE.Object3D, x: number, y: number, z: number) => THREE.Vector3,
    rng: Rng,
  ): void {
    const tones = [mat('#4b3625'), mat('#5f4a37'), mat('#3b2a1d'), mat('#7a6a56')];
    head.add(this.mane);
    jaw.add(this.beard);
    this.beard.position.set(0, -0.06, -0.08);
    this.mane.position.set(0, 0.02, 0.12);
    let k = 0;
    /** En rotlokk fra `root` (verden) som faller `len` ned, skyves `out` ut og vrir seg litt. */
    const lock = (to: THREE.Object3D, root: THREE.Vector3, out: THREE.Vector3, len: number, r: number, wild = 0.03) => {
      const pts = [root.clone()];
      const p = root.clone();
      const steps = 5;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        p.addScaledVector(out, (len / steps) * (1 - t) * 1.1);
        p.y -= (len / steps) * (0.35 + 0.65 * t);
        p.x += range(rng, -wild, wild);
        p.z += range(rng, -wild, wild);
        pts.push(p.clone());
      }
      const g = tube(new THREE.CatmullRomCurve3(pts).getPoints(14), (t) => r * (1 - t * 0.82) * (1 + 0.25 * Math.sin(t * 9 + k)), 6, 0.75);
      attach(to, g, tones[k++ % (rng() < 0.2 ? 4 : 3)]!, 0.0028);
    };
    const hc = W(head, 0, 0.03, 0.02);
    // Manken: fra issen og ned langs sidene og nakken
    for (let i = 0; i < 30; i++) {
      const th = range(rng, 0.75, Math.PI * 2 - 0.75);
      const ph = range(rng, 0.15, 1.35);
      const dir = v3(Math.sin(th) * Math.cos(ph), Math.sin(ph), -Math.cos(th) * Math.cos(ph));
      const root = hc.clone().add(v3(dir.x * 0.145, dir.y * 0.135, dir.z * 0.15));
      const behind = dir.z > 0.2;
      lock(behind ? this.mane : head, root, v3(dir.x, 0.15, dir.z).normalize(), range(rng, 0.2, behind ? 0.42 : 0.34), range(rng, 0.02, 0.03));
    }
    // Pannelugg: korte, ville tjafser over brynene
    for (let i = 0; i < 7; i++) {
      const x = range(rng, -0.11, 0.11);
      lock(head, skin(W(head, x, 0.105 - Math.abs(x) * 0.25, -0.4), v3(0, 0, 1)).p, v3(x * 4, 0.5, -1).normalize(), range(rng, 0.06, 0.1), range(rng, 0.016, 0.022), 0.01);
    }
    // Skjegget: fra kinnene og haka, lengst på midten
    for (let i = 0; i < 20; i++) {
      const a = range(rng, -1, 1);
      const root = W(jaw, a * 0.11, -0.07 - (1 - Math.abs(a)) * 0.03 + range(rng, -0.02, 0.02), -0.1 - (1 - a * a) * 0.05 + range(rng, 0, 0.04));
      lock(this.beard, root, v3(a * 0.5, 0, -1).normalize(), range(rng, 0.14, 0.2) + (1 - Math.abs(a)) * 0.2, range(rng, 0.018, 0.028), 0.018);
    }
    // Bart som henger ned på hver side av munnen
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) lock(head, W(head, s * (0.04 + i * 0.03), -0.085, -0.165 + i * 0.02), v3(s * 0.9, 0, -0.5).normalize(), 0.13 + i * 0.05, 0.02, 0.01);
    // Kvister i håret
    const twig = mat('#3a2a1c');
    for (let i = 0; i < 4; i++) {
      const th = range(rng, -1.2, 1.2) + (i % 2 ? Math.PI : 0);
      const root = hc.clone().add(v3(Math.sin(th) * 0.08, 0.13, -Math.cos(th) * 0.06));
      const tip = root.clone().add(v3(Math.sin(th) * range(rng, 0.05, 0.09), range(rng, 0.04, 0.07), range(rng, -0.04, 0.04)));
      const mid = root.clone().lerp(tip, 0.5).add(v3(range(rng, -0.02, 0.02), 0.02, range(rng, -0.02, 0.02)));
      attach(head, tube(new THREE.CatmullRomCurve3([root, mid, tip]).getPoints(8), (t) => 0.009 * (1 - t * 0.7), 5), twig, 0.002);
      const side = mid.clone().add(v3(range(rng, -0.05, 0.05), 0.05, range(rng, -0.05, 0.05)));
      attach(head, tube([mid, mid.clone().lerp(side, 0.5), side], (t) => 0.006 * (1 - t * 0.7), 5), twig, 0.002);
    }
  }

  /** Overveksten: hattesopper med lys i, kjuker, bregner og ranker. */
  private buildGrowth(
    attach: (b: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, outline?: number) => void,
    mat: (color: string, o?: { emissive?: string; emissiveIntensity?: number; side?: THREE.Side }) => THREE.MeshToonMaterial,
    skin: (from: THREE.Vector3, dir: THREE.Vector3) => { p: THREE.Vector3; n: THREE.Vector3 },
    W: (b: THREE.Object3D, x: number, y: number, z: number) => THREE.Vector3,
    rng: Rng,
  ): void {
    const j = this.joints;
    const stem = mat('#efe3c8');
    const glowCap = mat('#f7c59a', { emissive: '#ff9a4d', emissiveIntensity: 0.55 });
    (this as { glowCaps: THREE.MeshToonMaterial }).glowCaps = glowCap;
    const brownCap = mat('#8a6a4c');
    const shelfTop = mat('#c9a67a');
    const shelfUnder = mat('#ead9b4');
    const fern = mat('#4f8a34', { side: THREE.DoubleSide });
    const vine = mat('#3f6a2c');
    const UP = v3(0, 1, 0);
    const turn = (g: THREE.BufferGeometry, up: THREE.Vector3, at: THREE.Vector3) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, up.clone().normalize())).translate(at.x, at.y, at.z);

    /** En hattesopp: buet stilk og en hvelvet hatt. */
    const mushroom = (b: THREE.Object3D, at: { p: THREE.Vector3; n: THREE.Vector3 }, h: number, r: number, cap: THREE.Material) => {
      const up = at.n.clone().lerp(UP, 0.65).normalize();
      const top = at.p.clone().addScaledVector(up, h);
      const mid = at.p.clone().lerp(top, 0.5).addScaledVector(at.n, h * 0.12);
      attach(b, tube(new THREE.CatmullRomCurve3([at.p.clone().addScaledVector(up, -0.01), mid, top]).getPoints(8), (t) => r * (0.3 - 0.1 * t), 7), stem, 0.002);
      const prof = [[0.02, 0.02], [0.3, 0.0], [0.82, -0.05], [1, -0.02], [0.94, 0.14], [0.7, 0.4], [0.35, 0.58], [0.001, 0.62]].map(([x, y]) => new THREE.Vector2(x! * r, y! * r));
      attach(b, turn(new THREE.LatheGeometry(prof, 14), up.clone().lerp(at.n, 0.15), top), cap, 0.0024);
    };
    /** En kjuke: en halv skive som stikker rett ut fra huden, lagvis. */
    const shelf = (b: THREE.Object3D, at: { p: THREE.Vector3; n: THREE.Vector3 }, r: number) => {
      const out = v3(at.n.x, 0, at.n.z).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(v3(1, 0, 0), out);
      const top = new THREE.LatheGeometry([[1, 0], [0.85, 0.1], [0.5, 0.22], [0.001, 0.26]].map(([x, y]) => new THREE.Vector2(x! * r, y! * r * 0.8)), 12, 0, Math.PI);
      const under = new THREE.LatheGeometry([[0.001, -0.2], [0.4, -0.16], [0.8, -0.1], [1, 0]].map(([x, y]) => new THREE.Vector2(x! * r, y! * r * 0.8)), 12, 0, Math.PI);
      for (const [g, m] of [[top, shelfTop], [under, shelfUnder]] as const) {
        g.scale(1, 1, 1.25).applyQuaternion(q).translate(at.p.x - out.x * r * 0.18, at.p.y, at.p.z - out.z * r * 0.18);
        attach(b, g, m, 0.0024);
      }
    };
    /** Et bregneblad: en buet stilk med småblader som blir mindre mot tuppen. */
    const frond = (b: THREE.Object3D, at: { p: THREE.Vector3; n: THREE.Vector3 }, dir: THREE.Vector3, len: number) => {
      const side = v3().crossVectors(dir, UP).normalize();
      const pos: number[] = [];
      const idx: number[] = [];
      const pt = (t: number) => at.p.clone().addScaledVector(dir, len * t * (1 - 0.25 * t)).add(v3(0, len * (0.75 * t - 0.75 * t * t), 0));
      const N = 9;
      for (let i = 0; i < N; i++) {
        const a = pt(i / N);
        const c = pt((i + 0.9) / N);
        const w = len * 0.24 * Math.sin(Math.PI * Math.min(1, 0.12 + (i / N) * 0.95));
        const base = pos.length / 3;
        for (const q of [a, a.clone().lerp(c, 0.45).addScaledVector(side, w).add(v3(0, -w * 0.25, 0)), c, a.clone().lerp(c, 0.45).addScaledVector(side, -w).add(v3(0, -w * 0.25, 0))]) pos.push(q.x, q.y, q.z);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      attach(b, g, fern, 0);
    };

    const chest = j.chest;
    const from = (b: THREE.Object3D, x: number, y: number, z: number, dx: number, dy: number, dz: number) => skin(W(b, x, y, z).add(v3(dx, dy, dz).multiplyScalar(0.5)), v3(-dx, -dy, -dz));
    // Lysende hattesopper på venstre skulder, og noen på venstre underarm
    for (const [x, z, h, r] of [[-0.38, 0.0, 0.17, 0.062], [-0.3, 0.06, 0.12, 0.048], [-0.44, 0.05, 0.1, 0.042], [-0.34, -0.06, 0.075, 0.034], [-0.27, -0.02, 0.055, 0.028]] as const) {
      mushroom(chest, from(chest, x, 0.3, z, 0, 1, 0), h, r, glowCap);
    }
    for (const [y, h, r] of [[-0.12, 0.1, 0.042], [-0.19, 0.075, 0.034], [-0.07, 0.055, 0.028]] as const) {
      mushroom(j.elbowL, from(j.elbowL, 0, y, 0.02, -1, 0.5, 0.2), h, r, glowCap);
    }
    // Små brune på høyre skulder og bak på pukkelen
    for (const [x, z, h, r] of [[0.34, 0.02, 0.085, 0.04], [0.42, 0.06, 0.06, 0.032], [0.28, 0.1, 0.07, 0.034], [0.1, 0.2, 0.09, 0.04], [0.0, 0.26, 0.06, 0.03]] as const) {
      mushroom(chest, from(chest, x, 0.3, z, 0, 1, 0.15), h, r, brownCap);
    }
    // Kjuker lagvis på høyre skulder, på ryggen og på armene
    for (const [x, y, z, r] of [[0.5, 0.2, 0.0, 0.085], [0.52, 0.14, 0.03, 0.07], [0.5, 0.08, -0.02, 0.06]] as const) shelf(chest, from(chest, x * 0.6, y, z, 1, 0.1, 0.1), r);
    for (const [x, y, r] of [[0.14, 0.1, 0.085], [0.2, 0.03, 0.07], [0.08, -0.03, 0.075], [-0.16, 0.06, 0.06]] as const) shelf(chest, from(chest, x, y, 0.1, x * 0.6, 0.05, 1), r);
    for (const [y, r] of [[-0.1, 0.07], [-0.16, 0.058], [-0.22, 0.05]] as const) shelf(j.elbowR, from(j.elbowR, 0, y, 0, 1, 0, 0.25), r);
    for (const [y, r] of [[-0.22, 0.06], [-0.28, 0.05]] as const) shelf(j.shoulderL, from(j.shoulderL, 0, y, 0, -1, 0, 0.3), r);
    // Bregner som stikker ut av mosen
    for (const [x, y, z, a] of [[-0.44, 0.22, 0.06, 2.6], [-0.2, 0.32, 0.16, 3.4], [0.3, 0.3, 0.16, 0.4], [0.16, 0.34, 0.22, 1.2], [-0.05, 0.36, 0.24, 1.9]] as const) {
      const at = from(chest, x, y, z, x * 0.5, 1, 0.4);
      for (let i = 0; i < 3; i++) frond(chest, at, v3(Math.cos(a + (i - 1) * 0.8), 0, Math.sin(a + (i - 1) * 0.8)), range(rng, 0.11, 0.17));
    }
    {
      const at = from(j.elbowR, 0, -0.26, 0, 1, 0.3, 0);
      for (let i = 0; i < 3; i++) frond(j.elbowR, at, v3(Math.cos(i - 0.6), 0, Math.sin(i - 0.6)), range(rng, 0.09, 0.13));
    }
    // Ranker som slynger seg over ryggen og ned fra skulderen
    for (const [x0, x1, y0, y1] of [[-0.3, 0.26, 0.34, -0.05], [0.3, -0.12, 0.3, 0.02], [0.05, 0.14, 0.4, 0.1]] as const) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 7; i++) {
        const t = i / 7;
        const at = from(chest, x0 + (x1 - x0) * t + 0.05 * Math.sin(t * 7), y0 + (y1 - y0) * t, 0.12, 0, 0.35, 1);
        pts.push(at.p.addScaledVector(at.n, 0.006));
      }
      attach(chest, tube(new THREE.CatmullRomCurve3(pts).getPoints(28), (t) => 0.008 * (1 - 0.6 * t), 5), vine, 0.0018);
    }
  }
}

const _c = new THREE.Color();
const _p = new THREE.Vector3();

let glowTex: THREE.Texture | null | undefined;
function glowSprite(): THREE.Texture | null {
  if (glowTex !== undefined) return glowTex;
  if (typeof document === 'undefined') return (glowTex = null);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
export { glowSprite };
