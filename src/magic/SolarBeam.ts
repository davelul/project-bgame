import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SolarBeamSounds } from '../audio/SolarBeamSounds';
import { PUFF, Strokes } from '../enemies/spiderBoss/strokes';
import type { Particles } from '../fx/Particles';
import { PLAYER_GROUPS } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { glowTexture, starTexture } from '../player/apprentice/textures';
import { blazeGeometry, blazeMaterial, Glints, orbMaterial, waveGeometry, waveMaterial } from './paintFx';
import { SOLAR_BEAM, solarTickDamage } from './solarBeamMath';

/**
 * Solstråle (Solar Beam — Boss 3 / The Troll):
 * Kanalisert, sveipbar og gjennomtrengende solstråle i håndmalt Studio Ghibli-stil
 * (se concept-art/spells/solar-beam-vfx.jpg):
 *
 * - 0.25 s sol-samling ved stavkrystallen: tett hvit-gyllen kjerne, to skråstilte
 *   malte gull/oransje fokusringer som krymper inn og stjernegnister som suges inn.
 * - Full stråle:
 *   1. Formet, avsmalnende hvitglødende kjerne-stråle med gyllen cel-kant.
 *   2. Ytre malt plasma-hylse med bølgende vertex-støy og revne gull/oransje/kobber
 *      cel-tunger som strømmer fremover (ingen harde sylindere!).
 *   3. To kraftige, kryssede 3D-spiralbånd med mørkoransje blekk-kontur som snor
 *      seg fremover rundt strålen.
 *   4. Kompakt sol-stjerne ved stavtuppen + 3 malte gull/oransje trykkringer.
 *   5. Nedslagsutbrudd: kokende cel-shaded sol-korona, doble malte bakkeringer med
 *      mørk oransje kant, glødende svidd spor langs bakken mens du sveiper, varm
 *      støvsky og fontene av 4-taggede stjernegnister + strek-glør.
 */

const C = {
  core: new THREE.Color('#fffdf2'),
  gold: new THREE.Color('#ffe047'),
  amber: new THREE.Color('#ff9419'),
  tangerine: new THREE.Color('#e64a0e'),
  russet: new THREE.Color('#8a2208'),
  dust: new THREE.Color('#8f7558'),
  dustEdge: new THREE.Color('#4d3c2c'),
};
const SOLAR_RAMP = [C.core, C.gold, C.amber, C.tangerine, C.russet, C.dustEdge];
const GLINT_COLORS = [C.core, C.gold, C.gold, C.amber, C.tangerine];
const SPARK_COLORS = [C.core, C.gold, C.amber, C.tangerine];
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;

const MAX_SCORCH = 36;
const SCORCH_LIFE = 4.5;

interface ScorchPatch {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
  live: boolean;
}

/** Hvitglødende, avsmalnende kjerne-stråle med levende puls og gyllen cel-kant. */
function coreBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLen: { value: 14 },
      uAlpha: { value: 1 },
      uCore: { value: C.core.clone() },
      uGold: { value: C.gold.clone() },
      uAmber: { value: C.amber.clone() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uLen;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vUv = uv;
        vec3 p = position;
        // Smalere ved krystallen, svulmer mykt ut og blusser ørlite ved treffet
        float z = p.z;
        float startTaper = mix(0.42, 1.0, smoothstep(0.0, 0.08, z));
        float endFlare = 1.0 + 0.22 * smoothstep(0.88, 1.0, z);
        float surge = 1.0 + 0.09 * sin(z * uLen * 1.15 - uTime * 34.0) + 0.05 * sin(z * uLen * 2.7 - uTime * 52.0);
        p.xy *= startTaper * endFlare * surge;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLen;
      uniform float uAlpha;
      uniform vec3 uCore;
      uniform vec3 uGold;
      uniform vec3 uAmber;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float edge = 1.0 - facing;
        float rip = 0.08 * sin(vUv.y * uLen * 2.2 - uTime * 36.0 + vUv.x * 12.566);
        // Tydelige Ghibli cel-trinn: hvit kjerne → solgul → rav ytterst
        float e = edge + rip;
        vec3 col = e < 0.44 ? uCore : e < 0.72 ? uGold : uAmber;
        float a = smoothstep(0.96, 0.74, edge) * uAlpha;
        if (a < 0.02) discard;
        gl_FragColor = vec4(col * a, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
  });
}

/**
 * Ytre håndmalt plasma-hylse: bølgende overflate med revne flamme-tunger som
 * strømmer langs strålen, tydelig oransje/kobber cel-kontur (ikke utvasket hvit!).
 */
function sleeveBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLen: { value: 14 },
      uAlpha: { value: 1 },
      uGold: { value: C.gold.clone() },
      uAmber: { value: C.amber.clone() },
      uTang: { value: C.tangerine.clone() },
      uEdge: { value: C.russet.clone() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uLen;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vUv = uv;
        vec3 p = position;
        float z = p.z;
        float a = atan(p.y, p.x);
        float startTaper = mix(0.32, 1.0, smoothstep(0.0, 0.12, z));
        float endFlare = 1.0 + 0.35 * smoothstep(0.84, 1.0, z);
        // Levende, håndmalte flammebølger som ruller nedover strålen
        float w1 = sin(z * uLen * 0.85 - uTime * 24.0 + a * 3.0);
        float w2 = sin(z * uLen * 1.9 - uTime * 38.0 - a * 5.0 + 1.3);
        float swell = 1.0 + (w1 * 0.14 + w2 * 0.08) * smoothstep(0.02, 0.15, z);
        p.xy *= startTaper * endFlare * swell;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLen;
      uniform float uAlpha;
      uniform vec3 uGold;
      uniform vec3 uAmber;
      uniform vec3 uTang;
      uniform vec3 uEdge;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float edge = 1.0 - facing;
        float s = vUv.y * uLen * 0.55 - uTime * 11.5;
        float n1 = 0.5 + 0.5 * sin(vUv.x * 6.2832 * 5.0 + s * 2.6);
        float n2 = 0.5 + 0.5 * sin(vUv.x * 6.2832 * 9.0 - s * 3.8 + 2.1);
        float n3 = 0.5 + 0.5 * sin(vUv.y * uLen * 2.4 - uTime * 29.0 + vUv.x * 18.85);
        float flame = n1 * 0.5 + n2 * 0.32 + n3 * 0.18;
        // Revne, organiske tunger langs ytterkanten (ingen rett sylinderkant!)
        float mask = flame - edge * 0.52;
        if (mask < 0.12) discard;
        // Myk tenning ved krystallen
        float cap = smoothstep(0.0, 0.05, vUv.y);
        // 4 tydelige Ghibli cel-trinn med mørk kobber-kontur langs kanten
        vec3 col = mask < 0.2 ? uEdge : mask < 0.36 ? uTang : mask < 0.56 ? uAmber : uGold;
        float a = smoothstep(0.12, 0.22, mask) * cap * 0.88 * uAlpha;
        if (a < 0.02) discard;
        gl_FragColor = vec4(col * a, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
  });
}

/**
 * Bygger 2 flettede 3D-spiralbånd med kryssede blader (synlige og fyldige
 * både fra siden og bakfra!) langs +Z fra z=0 til z=1.
 */
function helixRibbonGeometry(strands = 2, turns = 2.2, segments = 84, halfWidth = 0.16): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let s = 0; s < strands; s++) {
    const offset = (s / strands) * Math.PI * 2;
    // To vinkelrette blader per spiral-tråd (tangent + radial) så båndet alltid har volum
    for (let blade = 0; blade < 2; blade++) {
      const base = pos.length / 3;
      for (let i = 0; i <= segments; i++) {
        const u = i / segments;
        const a = offset + u * turns * Math.PI * 2;
        const env = smooth01(u / 0.1) * smooth01((1 - u) / 0.08);
        const r = (0.5 + 0.38 * env) * (1 + 0.1 * Math.sin(u * 18 + s * 3.14));
        const w = halfWidth * (0.25 + 0.75 * env);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const cx = ca * r;
        const cy = sa * r;
        const dx = blade === 0 ? -sa * w : ca * w * 0.72;
        const dy = blade === 0 ? ca * w : sa * w * 0.72;
        pos.push(cx - dx, cy - dy, u, cx + dx, cy + dy, u);
        uv.push(u, 0, u, 1);
        if (i < segments) {
          idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function smooth01(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

/** Håndmalte spiral-plasmabånd med tydelig mørk oransje/kobber kontur (match til konseptarket!). */
function helixRibbonMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 1 },
      uCore: { value: C.gold.clone() },
      uMid: { value: C.amber.clone() },
      uTang: { value: C.tangerine.clone() },
      uInk: { value: C.russet.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uTang;
      uniform vec3 uInk;
      varying vec2 vUv;
      void main() {
        float c = abs(vUv.y - 0.5) * 2.0;
        float lick = 0.16 * sin(vUv.x * 30.0 - uTime * 28.0) + 0.08 * sin(vUv.x * 55.0 - uTime * 41.0 + 1.5);
        float body = 1.0 - c + lick;
        if (body < 0.08) discard;
        // Myk inntoning fra stavtuppen så sikten bak skulderen er krystallklar
        float fade = smoothstep(0.03, 0.15, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        // Mørk tegnet kant ytterst, så brennende oransje, rav og lys solgull i midten
        vec3 col = body < 0.22 ? uInk : body < 0.48 ? uTang : body < 0.76 ? uMid : uCore;
        float a = smoothstep(0.08, 0.18, body) * fade * uAlpha;
        if (a < 0.02) discard;
        gl_FragColor = vec4(col * a, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
  });
}

/** Håndtegnet 8-tagget sol-stjerne ved stavtuppen (i XY-planet, vinkelrett på strålen). */
function starburstMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 1 },
      uCore: { value: C.core.clone() },
      uGold: { value: C.gold.clone() },
      uAmber: { value: C.tangerine.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uCore;
      uniform vec3 uGold;
      uniform vec3 uAmber;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float rays = pow(abs(cos(a * 4.0 + uTime * 2.4)), 4.0) * 0.55 + pow(abs(cos(a * 8.0 - uTime * 3.8)), 6.0) * 0.35;
        float shape = (0.32 + rays * 0.68) - r;
        if (shape < 0.0) discard;
        vec3 col = r < 0.24 ? uCore : shape > 0.16 ? uGold : uAmber;
        float alpha = smoothstep(0.0, 0.08, shape) * uAlpha;
        gl_FragColor = vec4(col * alpha, alpha * 0.85);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
  });
}

/** Malt, glødende svidd flekk på bakken der strålen har sveipet (kjøler ned til kull). */
function scorchPatchMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uHeat: { value: 1 },
      uFade: { value: 1 },
      uSeed: { value: seed },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uHeat;
      uniform float uFade;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float edge = 0.72 + 0.18 * sin(a * 5.0 + uSeed) + 0.1 * sin(a * 9.0 - uSeed * 1.7);
        if (r > edge) discard;
        float d = r / edge;
        float crack = abs(sin(a * 7.0 + r * 8.0 + uSeed * 2.3));
        vec3 soot = mix(vec3(0.08, 0.05, 0.03), vec3(0.26, 0.16, 0.09), smoothstep(0.45, 0.95, d));
        float glow = (1.0 - smoothstep(0.0, 0.78, d)) * (0.45 + 0.55 * step(0.82, crack)) * uHeat;
        vec3 col = mix(soot, vec3(1.0, 0.58, 0.12), glow);
        col = mix(col, vec3(1.0, 0.92, 0.55), glow * glow * (1.0 - d));
        float alpha = (0.85 - 0.35 * smoothstep(0.6, 1.0, d)) * uFade;
        gl_FragColor = vec4(col * alpha, alpha);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
}

export type SolarPhase = 'idle' | 'windup' | 'firing';

export class SolarBeam {
  readonly group = new THREE.Group();
  /** Oppgraderinger fra kort og meta. */
  damageMul = 1;
  areaMul = 1;
  durationMul = 1;
  /** Kalles hvert `tickEvery` sekund mens strålen brenner (for skade på sverm og monstre). */
  onTick?: (from: THREE.Vector3, to: THREE.Vector3, radius: number, damage: number, push: number) => void;
  /** Kalles hvert tick ved treffpunktet (for ødeleggelse av kasser/gjerder). */
  onImpact?: (point: THREE.Vector3, radius: number, damage: number) => void;
  /** Kalles idet strålen tenner etter lading (for kamerastøt). */
  onIgnite?: () => void;

  phase: SolarPhase = 'idle';
  /** Tid brukt på full stråle i dette kastet (s). */
  spent = 0;
  private windupT = 0;
  private tickT = 0;
  private time = 0;
  private fadeOut = 0;
  private lastLen = 10;
  private scorchDist = 0;
  private scorchIdx = 0;

  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  private readonly rayFlags: number;

  // 3D-grafikk
  private readonly beamRoot = new THREE.Group();
  private readonly coreMesh: THREE.Mesh;
  private readonly coreMat: THREE.ShaderMaterial;
  private readonly sleeveMesh: THREE.Mesh;
  private readonly sleeveMat: THREE.ShaderMaterial;
  private readonly helixMesh: THREE.Mesh;
  private readonly helixMat: THREE.ShaderMaterial;
  private readonly muzzleOrb: THREE.Mesh;
  private readonly starburstMesh: THREE.Mesh;
  private readonly starburstMat: THREE.ShaderMaterial;
  private readonly windupRings: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private readonly muzzleRings: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private readonly impactCorona: THREE.Mesh;
  private readonly impactCoronaMat: THREE.ShaderMaterial;
  private readonly impactCore: THREE.Mesh;
  private readonly impactRings: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private readonly scorches: ScorchPatch[] = [];
  private readonly light = new THREE.PointLight('#ffbd42', 0, 18, 1.4);
  private readonly stars = new Glints(380, starTexture());
  private readonly glows = new Glints(280, glowTexture());
  private readonly dustStrokes = new Strokes(160);

  // Scratch-vektorer (null GC i frame-løkka)
  private readonly dir = new THREE.Vector3();
  private readonly endPoint = new THREE.Vector3();
  private readonly lastScorchAt = new THREE.Vector3(9999, 0, 9999);
  private readonly hitNormal = new THREE.Vector3(0, 1, 0);
  private readonly lookAtTmp = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private readonly qTmp = new THREE.Quaternion();

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sounds: SolarBeamSounds,
    private readonly sparks: Particles,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    this.rayFlags = this.R.QueryFilterFlags.EXCLUDE_DYNAMIC | this.R.QueryFilterFlags.EXCLUDE_SENSORS;

    // Oppsplittet sylinder langs +Z fra z=0 til z=1 for organisk vertex-bølging & avsmalning
    const coreGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 28, true);
    coreGeo.rotateX(Math.PI * 0.5);
    coreGeo.translate(0, 0, 0.5);
    this.coreMat = coreBeamMaterial();
    this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
    this.coreMesh.renderOrder = 7;
    this.coreMesh.frustumCulled = false;

    const sleeveGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 36, true);
    sleeveGeo.rotateX(Math.PI * 0.5);
    sleeveGeo.translate(0, 0, 0.5);
    this.sleeveMat = sleeveBeamMaterial();
    this.sleeveMesh = new THREE.Mesh(sleeveGeo, this.sleeveMat);
    this.sleeveMesh.renderOrder = 6;
    this.sleeveMesh.frustumCulled = false;

    this.helixMat = helixRibbonMaterial();
    this.helixMesh = new THREE.Mesh(helixRibbonGeometry(2, 2.2, 84, 0.16), this.helixMat);
    this.helixMesh.renderOrder = 8;
    this.helixMesh.frustumCulled = false;

    // 8-tagget håndmalt sol-stjerne ved stavtuppen (vinkelrett på strålen)
    this.starburstMat = starburstMaterial();
    this.starburstMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.starburstMat);
    this.starburstMesh.position.set(0, 0, 0.08);
    this.starburstMesh.renderOrder = 9;
    this.starburstMesh.frustumCulled = false;

    this.beamRoot.add(this.sleeveMesh, this.coreMesh, this.helixMesh, this.starburstMesh);

    // 3 tydelige, håndmalte gull/oransje fokus-ringer ved stavtuppen (ikke additive — behold skarp Ghibli-kontur!)
    const ringGeo = waveGeometry(0.62, 52);
    ringGeo.rotateX(Math.PI * 0.5);
    for (let i = 0; i < 3; i++) {
      const mat = waveMaterial('#fff2a6', '#d9480f', 2.1 + i * 2.3, false);
      mat.uniforms.uThin!.value = 0.2;
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.renderOrder = 8;
      mesh.frustumCulled = false;
      this.beamRoot.add(mesh);
      this.muzzleRings.push({ mesh, mat });
    }
    this.beamRoot.visible = false;

    // Kompakt sol-kjerne ved stavtuppen (skal IKKE blokkere staven og utsikten bakfra)
    const orbGeo = new THREE.SphereGeometry(1, 14, 10);
    this.muzzleOrb = new THREE.Mesh(orbGeo, orbMaterial('#fffdf2', '#ffaa2b', 0.45));
    this.muzzleOrb.renderOrder = 9;
    this.muzzleOrb.visible = false;

    // 2 skråstilte lade-ringer rundt stavkrystallen under 0.25 s sol-samling
    const flatRingGeo = waveGeometry(0.66, 48);
    for (let i = 0; i < 2; i++) {
      const mat = waveMaterial('#ffe66b', '#d9480f', 5.3 + i * 2.9, false);
      mat.uniforms.uThin!.value = 0.12;
      const mesh = new THREE.Mesh(flatRingGeo, mat);
      mesh.renderOrder = 8;
      mesh.visible = false;
      this.group.add(mesh);
      this.windupRings.push({ mesh, mat });
    }

    // Nedslagsutbrudd: kokende cel-shaded sol-korona + liten hvit kjerne + 2 malte bakkeringer
    this.impactCoronaMat = blazeMaterial(SOLAR_RAMP, 3.1, false);
    this.impactCoronaMat.uniforms.uBurn!.value = 0.22;
    this.impactCoronaMat.uniforms.uErode!.value = 0.14;
    this.impactCoronaMat.uniforms.uRise!.value = 2.6;
    this.impactCorona = new THREE.Mesh(blazeGeometry(3), this.impactCoronaMat);
    this.impactCorona.renderOrder = 7;
    this.impactCorona.visible = false;

    this.impactCore = new THREE.Mesh(orbGeo, orbMaterial('#fffdf2', '#ffe047', 0.5));
    this.impactCore.renderOrder = 8;
    this.impactCore.visible = false;

    const groundRingGeo = waveGeometry(0.42, 56);
    for (let i = 0; i < 2; i++) {
      const mat = waveMaterial('#ffe66b', '#c93b0a', 7.7 + i * 3.1, false);
      const mesh = new THREE.Mesh(groundRingGeo, mat);
      mesh.renderOrder = 6;
      mesh.visible = false;
      this.group.add(mesh);
      this.impactRings.push({ mesh, mat });
    }

    // Pool av glødende svimerker langs bakken der strålen sveiper
    const patchGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5);
    for (let i = 0; i < MAX_SCORCH; i++) {
      const mat = scorchPatchMaterial(i * 1.7 + 0.5);
      const mesh = new THREE.Mesh(patchGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.scorches.push({ mesh, mat, age: 0, live: false });
    }

    this.group.name = 'solarBeam';
    this.group.add(
      this.beamRoot,
      this.muzzleOrb,
      this.impactCorona,
      this.impactCore,
      this.light,
      this.stars.mesh,
      this.glows.mesh,
      this.dustStrokes.mesh,
    );
  }

  get active(): boolean {
    return this.phase !== 'idle';
  }

  get firing(): boolean {
    return this.phase === 'firing';
  }

  /** Maks varighet med oppgraderinger (s). */
  get maxDuration(): number {
    return SOLAR_BEAM.duration * this.durationMul;
  }

  /** Gjeldende treffradius (m). */
  get beamRadius(): number {
    return SOLAR_BEAM.radius * Math.sqrt(this.areaMul);
  }

  /** Gjeldende rekkevidde (m). */
  get beamRange(): number {
    return SOLAR_BEAM.range * (1 + (this.areaMul - 1) * 0.55);
  }

  /** 0–1 nivå for lærling-animasjonen og HUD (0..0.5 i lading, 1 i full stråle). */
  get animLevel(): number {
    if (this.phase === 'windup') return Math.min(0.5, (this.windupT / SOLAR_BEAM.windup) * 0.5);
    if (this.phase === 'firing') return 1;
    return 0;
  }

  /** Andel igjen av kanaliseringen (1 → 0) for spell-badge. */
  get remainingFraction(): number {
    if (this.phase === 'windup') return 1;
    if (this.phase === 'firing') return Math.max(0, 1 - this.spent / this.maxDuration);
    return 0;
  }

  /** Begynner ladingen (0.25 s sol-samling ved stavkrystallen). */
  begin(): boolean {
    if (this.phase !== 'idle') return false;
    this.phase = 'windup';
    this.windupT = 0;
    this.spent = 0;
    this.tickT = 0;
    this.fadeOut = 0;
    this.scorchDist = 99;
    this.sounds.startWindup();
    return true;
  }

  /**
   * Avslutter strålen (sluppet tidlig, maks varighet, eller avbrutt).
   * Returnerer sekunder med full stråle (0 hvis avbrutt under lading).
   */
  stop(): number {
    if (this.phase === 'idle') return 0;
    const wasFiring = this.phase === 'firing';
    const spent = this.spent;
    this.phase = 'idle';
    this.windupT = 0;
    this.spent = 0;
    this.tickT = 0;
    this.fadeOut = wasFiring ? 0.18 : 0;
    this.sounds.stop();
    if (!wasFiring) this.hideVisuals();
    return wasFiring ? spent : 0;
  }

  /** Nullstiller alt umiddelbart (ny runde / besvimelse). */
  reset(): void {
    this.phase = 'idle';
    this.windupT = 0;
    this.spent = 0;
    this.tickT = 0;
    this.fadeOut = 0;
    this.sounds.stop(0.02);
    this.hideVisuals();
    for (const sc of this.scorches) {
      sc.live = false;
      sc.mesh.visible = false;
    }
  }

  private hideVisuals(): void {
    this.beamRoot.visible = false;
    this.muzzleOrb.visible = false;
    this.impactCorona.visible = false;
    this.impactCore.visible = false;
    for (const r of this.impactRings) r.mesh.visible = false;
    for (const r of this.windupRings) r.mesh.visible = false;
    this.light.intensity = 0;
  }

  private dropScorch(at: THREE.Vector3, normal: THREE.Vector3, r: number): void {
    const sc = this.scorches[this.scorchIdx]!;
    this.scorchIdx = (this.scorchIdx + 1) % MAX_SCORCH;
    sc.age = 0;
    sc.live = true;
    sc.mesh.visible = true;
    sc.mesh.position.copy(at).addScaledVector(normal, 0.035);
    this.qTmp.setFromUnitVectors(this.upVec, normal);
    sc.mesh.quaternion.copy(this.qTmp);
    sc.mesh.rotateY(Math.random() * Math.PI * 2);
    sc.mesh.scale.setScalar(r * (2.2 + Math.random() * 0.7));
    sc.mat.uniforms.uHeat!.value = 1;
    sc.mat.uniforms.uFade!.value = 1;
    this.lastScorchAt.copy(at);
  }

  private updateScorches(dt: number): void {
    for (const sc of this.scorches) {
      if (!sc.live) continue;
      sc.age += dt;
      if (sc.age >= SCORCH_LIFE) {
        sc.live = false;
        sc.mesh.visible = false;
        continue;
      }
      const k = sc.age / SCORCH_LIFE;
      sc.mat.uniforms.uHeat!.value = Math.max(0, 1 - k * 1.65);
      sc.mat.uniforms.uFade!.value = k > 0.6 ? Math.max(0, 1 - (k - 0.6) / 0.4) : 1;
    }
  }

  /**
   * Oppdaterer strålen hver frame. Returnerer `true` hvis maks varighet akkurat ble nådd.
   */
  update(dt: number, tip: THREE.Vector3, aimFrom: THREE.Vector3, aimDir: THREE.Vector3): boolean {
    this.time += dt;
    this.stars.update(dt);
    this.glows.update(dt);
    this.dustStrokes.update(dt);
    this.updateScorches(dt);

    if (this.phase === 'idle') {
      if (this.fadeOut > 0) {
        this.fadeOut = Math.max(0, this.fadeOut - dt);
        const k = this.fadeOut / 0.18;
        this.coreMat.uniforms.uAlpha!.value = k;
        this.sleeveMat.uniforms.uAlpha!.value = k;
        this.helixMat.uniforms.uAlpha!.value = k;
        this.starburstMat.uniforms.uAlpha!.value = k;
        this.light.intensity = 30 * k;
        const r = this.beamRadius * (0.25 + 0.75 * k);
        this.coreMesh.scale.set(r * 0.34, r * 0.34, this.lastLen);
        this.sleeveMesh.scale.set(r * 0.72, r * 0.72, this.lastLen);
        this.helixMesh.scale.set(r * 0.66, r * 0.66, this.lastLen);
        this.impactCorona.scale.setScalar(r * 0.9 * k);
        this.impactCore.scale.setScalar(r * 0.4 * k);
        if (this.fadeOut <= 0) this.hideVisuals();
      }
      return false;
    }

    if (this.phase === 'windup') {
      this.windupT += dt;
      const k = Math.min(1, this.windupT / SOLAR_BEAM.windup);
      this.beamRoot.visible = false;
      this.impactCorona.visible = false;
      this.impactCore.visible = false;
      for (const ir of this.impactRings) ir.mesh.visible = false;
      this.muzzleOrb.visible = true;
      this.muzzleOrb.position.copy(tip);
      this.muzzleOrb.scale.setScalar(0.06 + k * 0.16);
      this.light.position.copy(tip);
      this.light.intensity = 10 + k * 24;

      // 2 krympende, malte gull-oransje fokusringer rundt stavkrystallen
      for (let i = 0; i < this.windupRings.length; i++) {
        const wr = this.windupRings[i]!;
        wr.mesh.visible = true;
        wr.mesh.position.copy(tip);
        wr.mesh.rotation.set(this.time * (4.2 + i * 1.5) + i, this.time * (3.1 - i * 1.2), i * 1.2);
        wr.mesh.scale.setScalar(0.75 * (1 - k * 0.68) + 0.14);
        wr.mat.uniforms.uAlpha!.value = 0.55 + k * 0.45;
        wr.mat.uniforms.uT!.value = 0;
      }

      // 4-taggede stjernegnister som trekkes INN mot krystallen
      if (Math.random() < dt * 80) {
        const a = Math.random() * Math.PI * 2;
        const el = (Math.random() - 0.5) * Math.PI;
        const dist = 0.65 + Math.random() * 0.6;
        const ox = Math.cos(a) * Math.cos(el) * dist;
        const oy = Math.sin(el) * dist;
        const oz = Math.sin(a) * Math.cos(el) * dist;
        this.stars.spawn({
          x: tip.x + ox,
          y: tip.y + oy,
          z: tip.z + oz,
          vx: -ox * 4.5,
          vy: -oy * 4.5,
          vz: -oz * 4.5,
          life: 0.2,
          size: 0.2 + Math.random() * 0.14,
          color: pick(GLINT_COLORS),
          spin: 6,
        });
      }

      if (this.windupT >= SOLAR_BEAM.windup) {
        this.phase = 'firing';
        this.spent = 0;
        this.tickT = SOLAR_BEAM.tickEvery;
        for (const r of this.windupRings) r.mesh.visible = false;
        this.computeEndPoint(tip, aimFrom, aimDir);
        this.sounds.ignite(this.endPoint.x, this.endPoint.y, this.endPoint.z);
        this.onIgnite?.();
        // Tennings-bluss med skarpe strek-gnister ved stavtuppen
        for (let i = 0; i < 24; i++) {
          const spread = 0.65;
          const spd = 5 + Math.random() * 9;
          this.glows.spawn({
            x: tip.x,
            y: tip.y,
            z: tip.z,
            vx: (this.dir.x + (Math.random() - 0.5) * spread) * spd,
            vy: (this.dir.y + (Math.random() - 0.5) * spread) * spd,
            vz: (this.dir.z + (Math.random() - 0.5) * spread) * spd,
            life: 0.26 + Math.random() * 0.2,
            size: 0.18 + Math.random() * 0.14,
            color: pick(GLINT_COLORS),
            streak: 4.5,
            drag: 2.5,
          });
        }
      }
      return false;
    }

    // --- FULL SOLSTRÅLE ---
    this.spent += dt;
    const len = this.computeEndPoint(tip, aimFrom, aimDir);
    this.lastLen = len;
    const r = this.beamRadius;
    const pulse = 1 + Math.sin(this.time * 34) * 0.07;
    const ramp = Math.min(1, this.spent * 18);

    this.beamRoot.visible = true;
    this.beamRoot.position.copy(tip);
    this.lookAtTmp.copy(tip).add(this.dir);
    this.beamRoot.lookAt(this.lookAtTmp);

    // 1. Avsmalnende hvitglødende kjerne
    this.coreMat.uniforms.uTime!.value = this.time;
    this.coreMat.uniforms.uLen!.value = len;
    this.coreMat.uniforms.uAlpha!.value = 1;
    this.coreMesh.scale.set(r * 0.34 * pulse * ramp, r * 0.34 * pulse * ramp, len);

    // 2. Bølgende, håndmalt flamme-hylse med revne oransje/kobber tunger
    this.sleeveMat.uniforms.uTime!.value = this.time;
    this.sleeveMat.uniforms.uLen!.value = len;
    this.sleeveMat.uniforms.uAlpha!.value = 0.96 * ramp;
    this.sleeveMesh.scale.set(r * 0.72 * pulse * ramp, r * 0.72 * pulse * ramp, len);

    // 3. Kryssede, håndmalte spiral-plasmabånd med blekk-kontur
    this.helixMat.uniforms.uTime!.value = this.time;
    this.helixMat.uniforms.uAlpha!.value = 0.95 * ramp;
    this.helixMesh.rotation.z = this.time * 6.8;
    this.helixMesh.scale.set(r * 0.68 * ramp, r * 0.68 * ramp, len);

    // 4. Sol-stjerne + kompakt kjerne ved stavtuppen + 3 malte fokusringer
    this.starburstMat.uniforms.uTime!.value = this.time;
    this.starburstMat.uniforms.uAlpha!.value = 0.92 * ramp;
    this.starburstMesh.scale.setScalar(r * (1.75 + Math.sin(this.time * 26) * 0.2) * ramp);

    this.muzzleOrb.visible = true;
    this.muzzleOrb.position.copy(tip);
    this.muzzleOrb.scale.setScalar(0.18 * pulse * ramp);

    for (let i = 0; i < this.muzzleRings.length; i++) {
      const mr = this.muzzleRings[i]!;
      const p = (this.time * 3.2 + i / this.muzzleRings.length) % 1;
      mr.mesh.position.set(0, 0, Math.min(len * 0.45, 0.14 + p * 2.2));
      mr.mesh.scale.setScalar(r * (0.58 + p * 0.85));
      mr.mesh.rotation.z = this.time * 2.6 + i * 2.1;
      mr.mat.uniforms.uT!.value = p * 0.65;
      mr.mat.uniforms.uAlpha!.value = (1 - p) * 0.9;
    }

    // 5. Nedslagsutbrudd: kokende cel-shaded korona + kjerne + 2 malte bakkeringer
    this.impactCorona.visible = true;
    this.impactCorona.position.copy(this.endPoint).addScaledVector(this.hitNormal, r * 0.25);
    this.impactCorona.scale.setScalar(r * (0.95 + Math.sin(this.time * 24) * 0.14) * ramp);
    this.impactCorona.rotation.set(this.time * 1.9, this.time * 2.7, 0);
    this.impactCoronaMat.uniforms.uTime!.value = this.time;

    this.impactCore.visible = true;
    this.impactCore.position.copy(this.endPoint);
    this.impactCore.scale.setScalar(r * (0.48 + Math.sin(this.time * 32) * 0.08) * ramp);

    this.qTmp.setFromUnitVectors(this.upVec, this.hitNormal);
    for (let i = 0; i < this.impactRings.length; i++) {
      const ir = this.impactRings[i]!;
      const p = (this.time * 2.6 + i * 0.5) % 1;
      ir.mesh.visible = true;
      ir.mesh.position.copy(this.endPoint).addScaledVector(this.hitNormal, 0.06 + i * 0.02);
      ir.mesh.quaternion.copy(this.qTmp);
      ir.mesh.scale.setScalar(r * (1.1 + p * 2.4));
      ir.mat.uniforms.uT!.value = p;
      ir.mat.uniforms.uSpin!.value = this.time * (0.9 - i * 0.4);
      ir.mat.uniforms.uAlpha!.value = (1 - p) * 0.95;
    }

    // Svidd, glødende spor på bakken der strålen treffer flatt terreng
    if (this.hitNormal.y > 0.65) {
      this.scorchDist = this.endPoint.distanceTo(this.lastScorchAt);
      if (this.scorchDist >= r * 0.75) this.dropScorch(this.endPoint, this.hitNormal, r);
    }

    this.light.position.copy(this.endPoint).addScaledVector(this.hitNormal, 0.6);
    this.light.intensity = 34 + Math.sin(this.time * 28) * 5;

    // 4-taggede stjernegnister langs strålen
    const beamStars = Math.min(5, Math.floor(dt * 85) + (Math.random() < (dt * 85) % 1 ? 1 : 0));
    for (let i = 0; i < beamStars; i++) {
      const f = 0.05 + Math.random() * 0.92;
      const px = tip.x + this.dir.x * len * f + (Math.random() - 0.5) * r * 1.6;
      const py = tip.y + this.dir.y * len * f + (Math.random() - 0.5) * r * 1.6;
      const pz = tip.z + this.dir.z * len * f + (Math.random() - 0.5) * r * 1.6;
      this.stars.spawn({
        x: px,
        y: py,
        z: pz,
        vx: this.dir.x * 4.2 + (Math.random() - 0.5) * 2.2,
        vy: 1.2 + Math.random() * 2.5,
        vz: this.dir.z * 4.2 + (Math.random() - 0.5) * 2.2,
        life: 0.25 + Math.random() * 0.28,
        size: 0.2 + Math.random() * 0.16,
        color: pick(GLINT_COLORS),
        spin: 5,
      });
    }

    // Strek-glør & malte støvskyer som spruter opp ved nedslaget
    const impactStreaks = Math.min(5, Math.floor(dt * 95) + (Math.random() < (dt * 95) % 1 ? 1 : 0));
    for (let i = 0; i < impactStreaks; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 3.5 + Math.random() * 7.5;
      this.glows.spawn({
        x: this.endPoint.x,
        y: this.endPoint.y + 0.12,
        z: this.endPoint.z,
        vx: Math.cos(a) * spd + this.hitNormal.x * 2.5,
        vy: 2.2 + Math.random() * 5.2 + this.hitNormal.y * 2.2,
        vz: Math.sin(a) * spd + this.hitNormal.z * 2.5,
        gravity: 11,
        drag: 1.6,
        life: 0.28 + Math.random() * 0.28,
        size: 0.14 + Math.random() * 0.12,
        color: pick(SPARK_COLORS),
        streak: 3.8,
      });
    }
    if (Math.random() < dt * 18) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 3.0;
      this.dustStrokes.spawn({
        x: this.endPoint.x + Math.cos(a) * r * 0.55,
        y: this.endPoint.y + 0.14,
        z: this.endPoint.z + Math.sin(a) * r * 0.55,
        vx: Math.cos(a) * spd,
        vy: 1.0 + Math.random() * 1.6,
        vz: Math.sin(a) * spd,
        gravity: -0.5,
        drag: 2.4,
        life: 0.38 + Math.random() * 0.25,
        size: 0.16 + Math.random() * 0.14,
        grow: 1.85,
        color: C.dust,
        edge: C.dustEdge,
        shape: PUFF,
        spin: 2.5,
      });
    }
    // Gnister til felles partikkellag også
    if (Math.random() < dt * 60) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5;
      this.sparks.spawn({
        x: this.endPoint.x,
        y: this.endPoint.y + 0.1,
        z: this.endPoint.z,
        vx: Math.cos(a) * spd,
        vy: 2 + Math.random() * 4,
        vz: Math.sin(a) * spd,
        color: pick(SPARK_COLORS),
        life: 0.3 + Math.random() * 0.25,
        size: 0.08 + Math.random() * 0.07,
        gravity: 9,
        drag: 1.8,
      });
    }

    this.sounds.updateImpact(dt, this.endPoint.x, this.endPoint.y, this.endPoint.z);

    // Skade-ticks hvert 0.1 s
    this.tickT += dt;
    while (this.tickT >= SOLAR_BEAM.tickEvery) {
      this.tickT -= SOLAR_BEAM.tickEvery;
      const dmg = solarTickDamage(SOLAR_BEAM.dps * this.damageMul, SOLAR_BEAM.tickEvery);
      this.onTick?.(tip, this.endPoint, r, dmg, SOLAR_BEAM.push);
      this.onImpact?.(this.endPoint, r * 1.6, dmg * 0.9);
    }

    return this.spent >= this.maxDuration;
  }

  /**
   * Sikter fra kameraet (siktet) til et punkt ute i verden, og legger strålen
   * fra stavtuppen (`tip`) mot dette punktet (stoppet av terreng/trær/vegger).
   */
  private computeEndPoint(tip: THREE.Vector3, aimFrom: THREE.Vector3, aimDir: THREE.Vector3): number {
    const maxRange = this.beamRange;
    this.ray.origin = { x: aimFrom.x, y: aimFrom.y, z: aimFrom.z };
    this.ray.dir = { x: aimDir.x, y: aimDir.y, z: aimDir.z };
    const camHit = this.physics.world.castRayAndGetNormal(this.ray, maxRange + 8, true, this.rayFlags, PLAYER_GROUPS, this.exclude);
    const camDist = camHit ? Math.max(2.5, camHit.timeOfImpact) : maxRange + 4;
    this.endPoint.copy(aimFrom).addScaledVector(aimDir, camDist);

    this.dir.copy(this.endPoint).sub(tip);
    const rawLen = this.dir.length();
    if (rawLen > 1e-4) this.dir.divideScalar(rawLen);
    else this.dir.copy(aimDir);

    const beamMax = Math.min(maxRange, rawLen + 0.5);
    this.ray.origin = { x: tip.x, y: tip.y, z: tip.z };
    this.ray.dir = { x: this.dir.x, y: this.dir.y, z: this.dir.z };
    const hit = this.physics.world.castRayAndGetNormal(this.ray, beamMax, true, this.rayFlags, PLAYER_GROUPS, this.exclude);
    const len = hit ? Math.max(0.6, hit.timeOfImpact) : maxRange;
    this.endPoint.copy(tip).addScaledVector(this.dir, len);
    if (hit) {
      this.hitNormal.set(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
    } else {
      this.hitNormal.copy(this.dir).negate();
      if (this.hitNormal.lengthSq() < 1e-4) this.hitNormal.copy(this.zAxis);
    }
    return len;
  }
}
