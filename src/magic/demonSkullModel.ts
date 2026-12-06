/**
 * Selve demonskallen: modellen Petter laget i Meshy etter tegningen i
 * concept-art/spells/demon-skull-character.jpg (elfenbenshvit hodeskalle med
 * tunge, forkullede bukkehorn, lange hoggtenner, segl i pannen og røde
 * sprekker i beinet).
 *
 * Fila er gjort klar av `scripts/prepare-demon-skull.mjs`: kjeven er skåret
 * løs i kjeveleddene, så den kan henge løst under skallen og klapre, og alt
 * er skalert slik at ansiktet vender mot +z og kinnbeina er `SKULL_WIDTH` brede.
 *
 * Fargene kommer fra fargekartet til Meshy. Lyset er vårt eget (malt i trinn,
 * som resten av spillet), og det røde i kartet (seglet og sprekkene) er det
 * som gløder når skallen samler kraft.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const SKULL_URL = `${import.meta.env.BASE_URL}models/demon-skull.glb`;

/** Hengslet til kjeven (snittet i kjeveleddene), i skallens egne enheter. */
const HINGE = new THREE.Vector3(0, -0.4165, 0);
/** Så mye gaper kjeven i fila (radianer). Den vris like mye tilbake, så 0 er lukket munn. */
const JAW_GAPE = 0.42;
/** Bredden over kinnbeina, i skallens egne enheter (hornene rekker 1,6 ut til hver side). */
export const SKULL_WIDTH = 1.56;
/** Øyehulene, munnen og seglet i pannen (skallens egne enheter, ansiktet mot +z). */
export const SKULL_EYES: readonly [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(0.3, 0.02, 0.5), new THREE.Vector3(-0.3, 0.02, 0.5)];
export const SKULL_MOUTH = new THREE.Vector3(0, -0.72, 0.62);
export const SKULL_BROW = new THREE.Vector3(0, 0.43, 0.68);
/** Der røykhalen kommer ut (under bakhodet). */
export const SKULL_NECK = new THREE.Vector3(0, -0.4, -0.3);

// --- Materialet --------------------------------------------------------------

const NOISE = /* glsl */ `
  float sHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float sNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(sHash(i), sHash(i + vec3(1, 0, 0)), f.x), mix(sHash(i + vec3(0, 1, 0)), sHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(sHash(i + vec3(0, 0, 1)), sHash(i + vec3(1, 0, 1)), f.x), mix(sHash(i + vec3(0, 1, 1)), sHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float sFbm2(vec3 p) { return 0.62 * sNoise(p) + 0.38 * sNoise(p * 2.1 + 4.0); }
  float sFbm(vec3 p) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 4; i++) { s += a * sNoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
    return s;
  }
`;

/** Seglet: et loddrett øye inni en trekant med spissen ned. Avstand til strekene, der trekanten er omtrent 1 stor. */
export const SIGIL_GLSL = /* glsl */ `
  float sdTri(vec2 p, float r) {
    const float k = 1.7320508;
    p.x = abs(p.x) - r;
    p.y = p.y + r / k;
    if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
    p.x -= clamp(p.x, -2.0 * r, 0.0);
    return -length(p) * sign(p.y);
  }
  float sigilD(vec2 s) {
    float tri = abs(sdTri(vec2(s.x, -s.y), 0.86)) - 0.035;
    vec2 e = vec2(abs(s.x), s.y - 0.12);
    float slit = length(e - vec2(-0.42, 0.0)) - 0.60;
    float pupil = length(vec2(s.x * 2.6, s.y - 0.12)) - 0.16;
    float eye = min(abs(slit) - 0.03, pupil);
    eye = max(eye, abs(s.y - 0.12) - 0.46);
    float tick = max(abs(s.x) - 0.03, abs(s.y + 0.78) - 0.14);
    return min(min(tri, eye), tick);
  }
`;

/** Fargene i ilden: fra svart via dyp rød og blodrød til hvitglødende. */
export const FIRE_RAMP_GLSL = /* glsl */ `
  vec3 fireRamp(float x) {
    vec3 c = mix(vec3(0.0), vec3(0.42, 0.0, 0.05), smoothstep(0.0, 0.3, x));
    c = mix(c, vec3(0.98, 0.10, 0.14), smoothstep(0.25, 0.6, x));
    c = mix(c, vec3(1.0, 0.86, 0.84), smoothstep(0.6, 1.0, x));
    return c;
  }
`;

const VERT = /* glsl */ `
  uniform vec3 uOffset;
  uniform float uTurn;
  uniform float uLine;
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vView;
  varying vec2 vUv;
  void main() {
    // Kjeven er vridd igjen i forhold til fila: stedet i skallen regnes ut fra den lukkede stillingen
    float c = cos(uTurn);
    float s = sin(uTurn);
    vLocal = vec3(position.x, position.y * c - position.z * s, position.y * s + position.z * c) + uOffset;
    vUv = uv;
    vec3 p = position + normal * uLine;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vWorld = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSun;
  uniform float uTime;
  uniform float uCrack;
  uniform float uDissolve;
  uniform float uEye;
  uniform float uInk;
  uniform vec4 uClip;
  varying vec3 vLocal;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vView;
  varying vec2 vUv;
  ${NOISE}
  ${FIRE_RAMP_GLSL}
  float burnField(vec3 lp) { return (1.5 - lp.y) / 3.0 * 0.78 + 0.26 * sFbm2(lp * 2.6); }
  float toon(float x, float wob) {
    x += wob;
    return 0.30 * smoothstep(-0.28, -0.20, x) + 0.34 * smoothstep(0.08, 0.16, x) + 0.36 * smoothstep(0.52, 0.60, x);
  }
  void main() {
    // Skåret av i riften mens den kommer ut
    if (uClip.w > -1e5 && dot(vWorld, uClip.xyz) < uClip.w) discard;
    vec3 lp = vLocal;
    float bf = burnField(lp) - uDissolve * 1.12;
    if (uDissolve > 0.001 && bf < 0.0) discard;
    if (uInk > 0.5) {
      gl_FragColor = vec4(0.03, 0.008, 0.014, 1.0);
      #include <colorspace_fragment>
      return;
    }
    vec3 n = normalize(vN);
    // Fargekartet er malt slik det skal se ut på skjermen
    vec3 alb = texture2D(uMap, vUv).rgb;
    // Det røde i kartet er seglet og sprekkene: rødt som verken er beinhvitt eller hornbrunt
    float kin = smoothstep(0.72, 0.92, alb.b / max(alb.g, 0.02));
    // Det rosa rundt strekene gløder svakt
    float halo = smoothstep(0.07, 0.2, (alb.r - alb.g) * kin);
    // Selve strekene er mørke i kartet (nesten svarte i seglet): de er der gløden kommer fra
    float tone = (alb.r - alb.g) / max(alb.r, 0.06) * kin;
    float brow = smoothstep(0.34, 0.26, abs(lp.x)) * smoothstep(0.12, 0.2, lp.y) * smoothstep(0.66, 0.58, lp.y) * step(0.35, lp.z);
    float luma = dot(alb, vec3(0.3, 0.5, 0.2));
    float core = max(smoothstep(0.3, 0.52, tone), brow * smoothstep(0.46, 0.28, luma));
    // Gløden brer seg ut fra seglet når skallen samler kraft
    float away = length(lp - vec3(0.0, 0.43, 0.6));
    float reach = smoothstep(0.5 + uCrack * 2.8, 0.1 + uCrack * 2.8, away);
    float pulse = 0.85 + 0.15 * sNoise(lp * 3.0 + vec3(0.0, uTime * 1.3, 0.0));
    vec3 emi = fireRamp(0.44 + 0.2 * uCrack) * halo * (0.3 + 1.0 * uCrack);
    emi += fireRamp(0.56 + 0.3 * uCrack) * core * (0.75 + 1.3 * uCrack);
    emi *= reach * pulse;
    alb = mix(alb, alb * vec3(0.6, 0.25, 0.27), halo * reach * 0.5);
    float dif = toon(dot(n, uSun), (sFbm2(lp * 7.0) - 0.5) * 0.14);
    vec3 sunCol = vec3(1.0, 0.93, 0.80);
    vec3 col = mix(alb * vec3(0.42, 0.31, 0.42), alb * sunCol, dif) + alb * vec3(0.55, 0.62, 0.70) * 0.22;
    // Lyset fra egen ild: nedenfra og innenfra
    float under = clamp(-n.y * 0.6 + 0.25, 0.0, 1.0);
    col += alb * vec3(0.95, 0.08, 0.12) * under * under * (0.08 + 0.14 * uEye);
    // Dypt inne i øyehulene lyser ilden opp beinet
    float socket = smoothstep(0.22, 0.05, length((vec3(abs(lp.x), lp.y, lp.z) - vec3(0.3, 0.03, 0.36)) * vec3(1.0, 1.3, 0.7)));
    col += vec3(0.9, 0.07, 0.1) * socket * (0.1 + 0.3 * uEye);
    float rim = pow(1.0 - clamp(dot(n, vView), 0.0, 1.0), 3.0);
    col += rim * mix(vec3(0.5, 0.06, 0.10), sunCol * 0.35, smoothstep(-0.3, 0.5, n.y)) * 0.3;
    col += emi;
    // Brenner bort: en glødende kant spiser seg nedover
    float on = step(0.001, uDissolve);
    float edge = smoothstep(0.07, 0.0, bf) * on;
    col = mix(col, vec3(0.05, 0.03, 0.04), smoothstep(0.16, 0.05, bf) * on);
    col += fireRamp(0.42 + 0.26 * edge) * edge * edge * 1.5;
    // Fargene over er valgt slik de skal se ut på skjermen
    gl_FragColor = vec4(pow(max(col, 0.0), vec3(2.2)), 1.0);
    #include <colorspace_fragment>
  }
`;

export interface SkullModel {
  /** Skallen med ansiktet mot +z. Bredden over kinnbeina er `SKULL_WIDTH`. */
  root: THREE.Group;
  /** Kjeven: vris rundt x for å åpnes (0 = lukket), og flyttes ned for å henge løst. */
  jaw: THREE.Group;
  /** Hvor mye sprekkene gløder, hvor mye som er brent bort, og ilden i øynene. */
  look(crack: number, dissolve: number, eye: number, time: number): void;
  /** Lyset kommer fra denne retningen (i verden). */
  sun(dir: THREE.Vector3): void;
  /** Skjærer bort alt bak planet gjennom `point` med retningen `normal` (null = av). */
  clip(point: THREE.Vector3 | null, normal?: THREE.Vector3): void;
  dispose(): void;
}

interface SkullAsset {
  head: THREE.BufferGeometry;
  /** Kjeven, tegnet rundt hengslet sitt og gapende slik den er i fila. */
  jawGeo: THREE.BufferGeometry;
  map: THREE.Texture;
}

let pending: Promise<void> | null = null;
let asset: SkullAsset | null = null;

/**
 * Henter modellen (én gang, deles av alle skaller). En side som ikke kan hente
 * .glb-filer selv (forhåndsvisningen som deles på nett) kan legge innholdet i
 * `window.__meshyModels.skull` før den lastes.
 */
export function loadSkull(url = SKULL_URL): Promise<void> {
  const given = (globalThis as { __meshyModels?: { skull?: ArrayBuffer } }).__meshyModels?.skull;
  const loader = new GLTFLoader();
  pending ??= (given ? loader.parseAsync(given, '') : loader.loadAsync(url)).then((g) => {
    const part = (name: string): THREE.Mesh => {
      const m = g.scene.getObjectByName(name) as THREE.Mesh | undefined;
      if (!m?.isMesh) throw new Error(`Demonskallen mangler delen «${name}»`);
      return m;
    };
    const head = part('head');
    const map = (head.material as THREE.MeshStandardMaterial).map;
    if (!map) throw new Error('Demonskallen mangler fargekartet');
    // Fargene brukes slik de står i kartet, og regnes om til lys helt til slutt
    map.colorSpace = THREE.NoColorSpace;
    map.anisotropy = 8;
    map.needsUpdate = true;
    asset = { head: head.geometry, jawGeo: part('jaw').geometry, map };
  });
  return pending;
}

/** Bygger en skalle. Gir `null` til modellen er hentet (se `loadSkull`). */
export function buildSkull(): SkullModel | null {
  if (!asset) {
    void loadSkull().catch(() => {});
    return null;
  }
  const shared = {
    uMap: { value: asset.map },
    uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
    uTime: { value: 0 },
    uCrack: { value: 0.12 },
    uDissolve: { value: 0 },
    uEye: { value: 1 },
    uClip: { value: new THREE.Vector4(0, 0, 0, -1e6) },
  };
  const material = (offset: THREE.Vector3, turn: number, ink: boolean) =>
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uOffset: { value: offset }, uTurn: { value: turn }, uLine: { value: ink ? 0.012 : 0 }, uInk: { value: ink ? 1 : 0 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: ink ? THREE.BackSide : THREE.FrontSide,
      toneMapped: false,
    });
  const zero = new THREE.Vector3();
  const mats = [material(zero, 0, false), material(zero, 0, true), material(HINGE, -JAW_GAPE, false), material(HINGE, -JAW_GAPE, true)];
  const root = new THREE.Group();
  root.name = 'demon-skull';
  const jaw = new THREE.Group();
  jaw.position.copy(HINGE);
  // Fila har åpen munn: kjeven vris igjen, så `jaw` kan åpne den derfra
  const shut = new THREE.Group();
  shut.rotation.x = -JAW_GAPE;
  jaw.add(shut);
  root.add(new THREE.Mesh(asset.head, mats[0]), new THREE.Mesh(asset.head, mats[1]), jaw);
  shut.add(new THREE.Mesh(asset.jawGeo, mats[2]), new THREE.Mesh(asset.jawGeo, mats[3]));
  root.traverse((o) => (o.frustumCulled = false));
  return {
    root,
    jaw,
    look(crack, dissolve, eye, time) {
      shared.uCrack.value = crack;
      shared.uDissolve.value = dissolve;
      shared.uEye.value = eye;
      shared.uTime.value = time;
    },
    sun(dir) {
      shared.uSun.value.copy(dir).normalize();
    },
    clip(point, normal) {
      if (!point || !normal) shared.uClip.value.set(0, 0, 0, -1e6);
      else shared.uClip.value.set(normal.x, normal.y, normal.z, point.dot(normal));
    },
    dispose() {
      for (const m of mats) m.dispose();
    },
  };
}

/** Hengslet til kjeven (der `jaw` står når den er lukket). */
export const SKULL_HINGE = HINGE;
