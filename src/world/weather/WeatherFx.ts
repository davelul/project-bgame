/**
 * Hvordan været ser ut: himmelfarge, lys, tåke, skyer som driver med
 * vinden, regn rundt kameraet med små plask, våt og mørkere bakke og
 * blader som blåser forbi. Leser bare tallene fra `WeatherState`.
 *
 * Ingen lys legges til eller fjernes her (det ville bygd alle shaderne på
 * nytt); vi endrer bare styrken og fargen på de som finnes.
 */
import * as THREE from 'three';
import { createMood, type Mood } from '../mood';
import type { Quality } from '../../core/settings';
import type { Particles } from '../../fx/Particles';
import type { WeatherState } from './weather';
import { waterUniforms } from '../water/paintedWater';

/** Fargene himmelen glir mellom. */
const SKY = {
  clear: { top: new THREE.Color('#4a9bff'), horizon: new THREE.Color('#cfeaff'), bottom: new THREE.Color('#bfe3c8') },
  overcast: { top: new THREE.Color('#7d8c9c'), horizon: new THREE.Color('#bcc5cc'), bottom: new THREE.Color('#a9b5ad') },
  fog: new THREE.Color('#c8d0d3'),
  sun: new THREE.Color('#fff2c4'),
  storm: { top: new THREE.Color('#353d48'), horizon: new THREE.Color('#68717a'), bottom: new THREE.Color('#5b6660') },
  flash: new THREE.Color('#e4eaff'),
};
const FOG = {
  clear: new THREE.Color('#cde6f5'),
  rain: new THREE.Color('#a9b4bc'),
  fog: new THREE.Color('#c8d0d3'),
  storm: new THREE.Color('#6d767e'),
};
const SUN = { intensity: 2.6, hemi: 1.25, exposure: 1.05 };
const WET_GROUND = new THREE.Color('#8d9590');
const LEAVES = ['#d98a2b', '#c9a43a', '#9cbc4a', '#b4642c', '#e0b84a'].map((c) => new THREE.Color(c));
const SPLASH = new THREE.Color('#d8e6f2');
const GREY_CLOUD = new THREE.Color('#9aa3ab');
const STORM_CLOUD = new THREE.Color('#4f5862');
const CLOUD_GLOW = new THREE.Color('#5a6670');
const STORM_GLOW = new THREE.Color('#242a31');

/** Antall regndråper per grafikkvalg. */
const RAIN_DROPS: Record<Quality, number> = { low: 1800, medium: 4000, high: 7000 };
/** Regnboksen rundt kameraet (m). */
const RAIN_BOX = { w: 44, h: 26 };
const RAIN_SPEED = 21;

const CLOUDS = 34;
const PUFFS = 6;
const CLOUD_FIELD = 230;

interface Cloud {
  x: number;
  z: number;
  y: number;
  scale: number;
  /** Puffene i skya, relativt til midten. */
  puffs: { x: number; y: number; z: number; s: number }[];
}

export class WeatherFx {
  readonly rain: THREE.LineSegments;
  readonly clouds: THREE.InstancedMesh;
  private readonly rainMat: THREE.ShaderMaterial;
  private readonly cloudMat: THREE.MeshLambertMaterial;
  private readonly cloudList: Cloud[] = [];
  private readonly skyU: Record<string, THREE.IUniform>;
  private readonly fog: THREE.Fog;
  private readonly terrainMat: THREE.MeshLambertMaterial;
  private rainDensity = 1;
  private time = 0;
  private splashAcc = 0;
  private leafAcc = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    sky: THREE.Mesh,
    private readonly sun: THREE.DirectionalLight,
    private readonly hemi: THREE.HemisphereLight,
    private readonly gl: THREE.WebGLRenderer,
    terrain: THREE.Mesh,
    private readonly dust: Particles,
    private readonly heightAt: (x: number, z: number) => number,
    private readonly rng: () => number = Math.random,
  ) {
    this.skyU = (sky.material as THREE.ShaderMaterial).uniforms;
    this.fog = scene.fog as THREE.Fog;
    this.terrainMat = terrain.material as THREE.MeshLambertMaterial;

    // --- Regn: streker som faller i en boks som følger kameraet. Alt regnes ut i shaderen.
    const max = RAIN_DROPS.high;
    const pos = new Float32Array(max * 2 * 3);
    const end = new Float32Array(max * 2);
    const seed = new Float32Array(max * 2);
    for (let i = 0; i < max; i++) {
      const x = this.rng();
      const y = this.rng();
      const z = this.rng();
      const sd = this.rng();
      for (let k = 0; k < 2; k++) {
        const j = i * 2 + k;
        pos.set([x, y, z], j * 3);
        end[j] = k;
        seed[j] = sd;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.rainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uWind: { value: new THREE.Vector2() },
        uAmount: { value: 0 },
        uColor: { value: new THREE.Color('#b7c9da') },
      },
      vertexShader: /* glsl */ `
        attribute float aEnd;
        attribute float aSeed;
        uniform float uTime;
        uniform vec3 uCam;
        uniform vec2 uWind;
        uniform float uAmount;
        varying float vAlpha;
        const float W = ${RAIN_BOX.w.toFixed(1)};
        const float H = ${RAIN_BOX.h.toFixed(1)};
        void main() {
          float speed = ${RAIN_SPEED.toFixed(1)} * (0.85 + aSeed * 0.3);
          float fall = uTime * speed;
          // Dråpen faller og blåses med vinden. Boksen følger kameraet, men
          // dråpene ligger fast i verden og hopper rundt når de går ut av den.
          vec3 slant = vec3(uWind.x, -1.0, uWind.y);
          vec3 p = vec3(position.x * W, position.y * H, position.z * W);
          p.xz += uWind * fall;
          vec3 wp;
          wp.x = uCam.x - W * 0.5 + mod(p.x - uCam.x + W * 0.5, W);
          wp.z = uCam.z - W * 0.5 + mod(p.z - uCam.z + W * 0.5, W);
          wp.y = uCam.y - H * 0.4 + mod(p.y - fall - uCam.y + H * 0.4, H);
          wp -= normalize(slant) * aEnd * (0.55 + aSeed * 0.35);
          float d = length(wp.xz - uCam.xz) / (W * 0.5);
          vAlpha = (1.0 - smoothstep(0.65, 1.0, d)) * (aEnd < 0.5 ? 0.15 : 1.0);
          // Bare en andel av dråpene vises, etter hvor mye det regner
          if (aSeed > uAmount) wp = uCam - vec3(0.0, 1000.0, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(uColor, vAlpha * 0.55);
          #include <colorspace_fragment>
        }`,
    });
    this.rain = new THREE.LineSegments(geo, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 5;
    this.rain.visible = false;
    this.rain.name = 'rain';
    scene.add(this.rain);

    // --- Skyer: klumper av kantete puffer som driver med vinden
    const puff = new THREE.IcosahedronGeometry(1, 1);
    this.cloudMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, fog: false, emissive: '#5a6670', transparent: true });
    this.clouds = new THREE.InstancedMesh(puff, this.cloudMat, CLOUDS * PUFFS);
    this.clouds.frustumCulled = false;
    this.clouds.name = 'clouds';
    for (let i = 0; i < CLOUDS; i++) {
      const puffs: Cloud['puffs'] = [];
      const n = PUFFS;
      for (let k = 0; k < n; k++) {
        const along = (k / (n - 1) - 0.5) * 2;
        puffs.push({
          x: along * 2.2 + (this.rng() - 0.5) * 0.8,
          y: (1 - Math.abs(along)) * 0.9 + this.rng() * 0.4,
          z: (this.rng() - 0.5) * 1.6,
          s: 1.1 + (1 - Math.abs(along)) * 0.9 + this.rng() * 0.4,
        });
      }
      this.cloudList.push({
        x: (this.rng() - 0.5) * CLOUD_FIELD * 2,
        z: (this.rng() - 0.5) * CLOUD_FIELD * 2,
        y: 62 + this.rng() * 30,
        scale: 4 + this.rng() * 4,
        puffs,
      });
    }
    scene.add(this.clouds);
  }

  setQuality(q: Quality): void {
    this.rainDensity = RAIN_DROPS[q] / RAIN_DROPS.high;
  }

  /** `shelter` 0–1: hvor mye kameraet står under tak (da skjules regnet). */
  /** Stemningen (dag, gyllen kveld, skumring) som legges oppå været. Settes av spillet. */
  readonly mood: Mood = createMood();

  /**
   * Legger stemningen oppå det været nettopp har satt: fargetoner på himmel,
   * tåke og skyer, og farge og styrke på lysene.
   */
  private applyMood(): void {
    const m = this.mood;
    const mul = (c: THREE.Color, t: readonly [number, number, number]) => c.setRGB(c.r * t[0], c.g * t[1], c.b * t[2]);
    mul(this.skyU.topColor.value as THREE.Color, m.skyTop);
    mul(this.skyU.horizonColor.value as THREE.Color, m.skyHorizon);
    mul(this.skyU.bottomColor.value as THREE.Color, m.skyBottom);
    mul(this.skyU.sunColor.value as THREE.Color, m.sunDisc);
    mul(this.fog.color, m.fog);
    mul(this.cloudMat.color, m.cloud);
    mul(this.cloudMat.emissive, m.cloud);
    this.sun.color.setRGB(m.sunColor[0], m.sunColor[1], m.sunColor[2]);
    this.sun.intensity *= m.sun;
    this.hemi.color.setRGB(m.hemiSky[0], m.hemiSky[1], m.hemiSky[2]);
    this.hemi.groundColor.setRGB(m.hemiGround[0], m.hemiGround[1], m.hemiGround[2]);
    this.hemi.intensity *= m.hemi;
    this.gl.toneMappingExposure *= m.exposure;
  }

  update(dt: number, w: WeatherState, camera: THREE.Camera, player: THREE.Vector3, active: boolean, shelter = 0, flash = 0): void {
    this.time += dt;
    const p = w.params;
    const cloud = p.cloud;

    // --- Himmel og lys
    const grey = Math.min(1, cloud * 1.15);
    // Storm gjør alt mørkt; et lynglimt lyser opp hele himmelen
    const st = p.storm;
    const fl = Math.min(1, flash);
    (this.skyU.topColor.value as THREE.Color).copy(SKY.clear.top).lerp(SKY.overcast.top, grey).lerp(SKY.fog, p.fog * 0.85).lerp(SKY.storm.top, st).lerp(SKY.flash, fl * 0.75);
    (this.skyU.horizonColor.value as THREE.Color).copy(SKY.clear.horizon).lerp(SKY.overcast.horizon, grey).lerp(SKY.fog, p.fog).lerp(SKY.storm.horizon, st).lerp(SKY.flash, fl * 0.85);
    (this.skyU.bottomColor.value as THREE.Color).copy(SKY.clear.bottom).lerp(SKY.overcast.bottom, grey).lerp(SKY.fog, p.fog).lerp(SKY.storm.bottom, st).lerp(SKY.flash, fl * 0.5);
    const sunny = Math.pow(1 - Math.min(1, cloud), 1.6);
    (this.skyU.sunColor.value as THREE.Color).copy(SKY.sun).multiplyScalar(sunny * (1 - p.fog));
    this.sun.intensity = SUN.intensity * (0.3 + 0.7 * sunny) * (1 - p.fog * 0.35) * (1 - st * 0.55);
    this.hemi.intensity = SUN.hemi * (1 - cloud * 0.18) * (1 - st * 0.3) + fl * 1.6;
    this.gl.toneMappingExposure = SUN.exposure * (1 - p.rain * 0.08) + fl * 0.25;

    // --- Tåke: tettere i regn, veldig tett i tåka
    this.fog.color.copy(FOG.clear).lerp(FOG.rain, p.rain).lerp(FOG.fog, p.fog).lerp(FOG.storm, st).lerp(SKY.flash, fl * 0.6);
    // Dempet, så monstrene aldri forsvinner i været: du ser alltid et godt stykke
    this.fog.near = THREE.MathUtils.lerp(THREE.MathUtils.lerp(55, 32, p.rain), 14, p.fog);
    this.fog.far = THREE.MathUtils.lerp(THREE.MathUtils.lerp(160, 120, p.rain), 78, p.fog);

    // --- Våt bakke: mørkere
    this.terrainMat.color.setRGB(1, 1, 1).lerp(WET_GROUND, w.wet * 0.85);

    // --- Skyer
    const shown = Math.round(CLOUDS * Math.min(1, 0.18 + cloud * 0.95));
    this.clouds.count = shown * PUFFS;
    this.cloudMat.color.setRGB(1, 1, 1).lerp(GREY_CLOUD, Math.max(0, cloud - 0.3) * 1.2).lerp(STORM_CLOUD, st);
    this.cloudMat.emissive.copy(CLOUD_GLOW).lerp(STORM_GLOW, st).lerp(SKY.flash, fl * 0.8);
    // I tåka forsvinner skyene i det grå
    this.cloudMat.opacity = 1 - p.fog * 0.92;
    this.clouds.visible = this.cloudMat.opacity > 0.02;
    this.applyMood();
    // Vannet farges av lyset akkurat nå, og speiler himmelen
    {
      const sunK = (this.sun.intensity / SUN.intensity) * 0.55;
      const hemiK = (this.hemi.intensity / SUN.hemi) * 0.5;
      waterUniforms.uLight.value.setRGB(
        this.sun.color.r * sunK + this.hemi.color.r * hemiK,
        this.sun.color.g * sunK + this.hemi.color.g * hemiK,
        this.sun.color.b * sunK + this.hemi.color.b * hemiK,
      );
      waterUniforms.uSky.value.copy(this.skyU.horizonColor.value as THREE.Color).lerp(this.skyU.topColor.value as THREE.Color, 0.45);
      waterUniforms.uGlitter.value = sunny * (1 - p.fog) * Math.min(1, this.mood.sun * 1.5);
      waterUniforms.uTime.value = this.time;
    }
    const drift = 2 + w.strength * 9;
    const cam = camera.getWorldPosition(this.v.set(0, 0, 0));
    const cx = cam.x;
    const cz = cam.z;
    let n = 0;
    for (let i = 0; i < shown; i++) {
      const c = this.cloudList[i];
      c.x += Math.cos(w.windAngle) * drift * dt;
      c.z += Math.sin(w.windAngle) * drift * dt;
      // Skyer som driver ut av feltet kommer inn igjen på andre siden
      const F = CLOUD_FIELD;
      c.x = cx - F + (((c.x - cx + F) % (2 * F)) + 2 * F) % (2 * F);
      c.z = cz - F + (((c.z - cz + F) % (2 * F)) + 2 * F) % (2 * F);
      // Lavere og større skyer når det er overskyet
      const sc = c.scale * (1 + cloud * 0.6);
      const y = c.y - cloud * 14;
      for (const pf of c.puffs) {
        this.s.set(pf.s * sc, pf.s * sc * 0.65, pf.s * sc);
        this.m.compose(this.v.set(c.x + pf.x * sc, y + pf.y * sc * 0.7, c.z + pf.z * sc), this.q, this.s);
        this.clouds.setMatrixAt(n++, this.m);
      }
    }
    this.clouds.instanceMatrix.needsUpdate = true;

    // --- Regn
    const amount = p.rain * this.rainDensity * (1 - shelter);
    this.rain.visible = amount > 0.01;
    if (this.rain.visible) {
      const u = this.rainMat.uniforms;
      u.uTime.value = this.time;
      camera.getWorldPosition(u.uCam.value);
      // Hvor skrått regnet faller: vind delt på fallfarten
      u.uWind.value.set(w.wind.x * 0.45, w.wind.z * 0.45);
      u.uAmount.value = amount;
      u.uColor.value.set(p.fog > 0.5 ? '#c4cfd8' : '#b7c9da');
    }

    if (!active) return;
    // --- Små plask rundt magikeren
    this.splashAcc += dt * amount * 90;
    while (this.splashAcc >= 1) {
      this.splashAcc -= 1;
      const a = this.rng() * Math.PI * 2;
      const r = 0.8 + Math.sqrt(this.rng()) * 13;
      const x = player.x + Math.cos(a) * r;
      const z = player.z + Math.sin(a) * r;
      const y = this.heightAt(x, z) + 0.04;
      for (let k = 0; k < 2; k++) {
        this.dust.spawn({
          x, y, z,
          vx: (this.rng() - 0.5) * 1.2,
          vy: 1 + this.rng() * 1.2,
          vz: (this.rng() - 0.5) * 1.2,
          color: SPLASH,
          life: 0.22 + this.rng() * 0.12,
          size: 0.05 + this.rng() * 0.03,
          gravity: 14,
        });
      }
    }

    // --- Blader som blåser forbi i sterk vind
    const leafy = Math.max(0, w.strength - 0.45);
    this.leafAcc += dt * leafy * 26;
    while (this.leafAcc >= 1) {
      this.leafAcc -= 1;
      // Bladene kommer fra siden vinden blåser fra
      const back = w.windAngle + Math.PI + (this.rng() - 0.5) * 2.2;
      const r = 6 + this.rng() * 16;
      const x = player.x + Math.cos(back) * r;
      const z = player.z + Math.sin(back) * r;
      const speed = 5 + w.strength * 7;
      this.dust.spawn({
        x,
        y: this.heightAt(x, z) + 0.4 + this.rng() * 4,
        z,
        vx: Math.cos(w.windAngle) * speed + (this.rng() - 0.5) * 2,
        vy: (this.rng() - 0.3) * 1.5,
        vz: Math.sin(w.windAngle) * speed + (this.rng() - 0.5) * 2,
        color: LEAVES[Math.floor(this.rng() * LEAVES.length)],
        life: 2.5 + this.rng() * 2,
        size: 0.12 + this.rng() * 0.08,
        gravity: 0.6,
      });
    }
  }
}
