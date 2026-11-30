import * as THREE from 'three';
import { createRng, pick, range } from '../core/random';
import { BUILDINGS, PATH, PLACES, WORLD } from './layout';
import { isInPond } from './terrainHeight';

/**
 * Smådyrene som gjør skogen levende: sommerfugler over blomstene om dagen,
 * ildfluer som blinker i skumringen, og fugler som seiler høyt over
 * trærne. Alt beveger seg i skyggeleggeren, så det koster nesten ingenting
 * uansett hvor mange de er.
 */
const BUTTERFLIES = 150;
const FIREFLIES = 520;
const FLOCKS = 6;
const BIRDS_PER_FLOCK = 6;

const FOG_VERT = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
`;

export class Critters {
  readonly group = new THREE.Group();
  private readonly uniforms = {
    uTime: { value: 0 },
    /** 1 = dag (sommerfugler og fugler er ute), 0 = skumring eller regn. */
    uDay: { value: 1 },
    /** 1 = skumring (ildfluene lyser). */
    uNight: { value: 0 },
    /** Fargen på dagslyset, så dyrene blir varme i kveldssola. */
    uLight: { value: new THREE.Color(1, 1, 1) },
    uPixelRatio: { value: 1 },
  };
  private readonly butterflies: THREE.Mesh;
  private readonly fireflies: THREE.Points;
  private readonly birds: THREE.Mesh;
  private day = 1;

  constructor(groundAt: (x: number, z: number) => number) {
    this.group.name = 'critters';
    const rng = createRng(WORLD.seed + 91);
    const fog = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);

    // --- Sommerfugler: to vinger som slår, hver sin lille runde rundt et hjemsted ---
    {
      const g = new THREE.InstancedBufferGeometry();
      // To vinger: hver en firkant fra kroppen (x = 0) og ut
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (const side of [-1, 1]) {
        const b = pos.length / 3;
        pos.push(0, 0, -0.5, side, 0, -0.5, side, 0, 0.5, 0, 0, 0.5);
        uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      const home = new Float32Array(BUTTERFLIES * 3);
      const seed = new Float32Array(BUTTERFLIES * 4);
      const col = new Float32Array(BUTTERFLIES * 3);
      const colours = ['#ffd34d', '#ff9d3c', '#ffffff', '#8fc4ff', '#ff86b8', '#c9a0ff', '#fff3a8', '#ff6a55'];
      const c = new THREE.Color();
      const cottage = BUILDINGS[0]!;
      for (let i = 0; i < BUTTERFLIES; i++) {
        // Hjemsteder: hagen ved huset, lysningen, langs stien, ruinlysningen og ellers spredt i skogen
        let x = 0;
        let z = 0;
        for (let t = 0; t < 12; t++) {
          const k = i % 5;
          const a = rng() * Math.PI * 2;
          if (k === 0) {
            const r = range(rng, 3.5, PLACES.knoll.foot + 2);
            x = cottage.x + Math.cos(a) * r;
            z = cottage.z + Math.sin(a) * r;
          } else if (k === 1 || k === 2) {
            const r = Math.sqrt(rng()) * (WORLD.clearing.radius + 6);
            x = Math.cos(a) * r;
            z = Math.sin(a) * r;
          } else if (k === 3) {
            const p = pick(rng, i % 2 ? PATH.points : [[WORLD.ruinGlade.x, WORLD.ruinGlade.z] as const]);
            const r = range(rng, 0, 9);
            x = p[0] + Math.cos(a) * r;
            z = p[1] + Math.sin(a) * r;
          } else {
            const r = Math.sqrt(range(rng, 20 * 20, 105 * 105));
            x = Math.cos(a) * r;
            z = Math.sin(a) * r;
          }
          if (!isInPond(x, z, -1)) break;
        }
        home.set([x, groundAt(x, z) + range(rng, 0.45, 1.5), z], i * 3);
        seed.set([rng() * 100, range(rng, 0.55, 1.1), range(rng, 1.2, 3.4), range(rng, 0.09, 0.16)], i * 4);
        c.set(pick(rng, colours)).offsetHSL(range(rng, -0.02, 0.02), 0, range(rng, -0.05, 0.05)).toArray(col, i * 3);
      }
      g.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 3));
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
      g.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3));
      g.instanceCount = BUTTERFLIES;
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...fog(), ...this.uniforms },
        side: THREE.DoubleSide,
        fog: true,
        vertexShader: /* glsl */ `
          ${FOG_VERT}
          uniform float uTime;
          uniform float uDay;
          attribute vec3 aHome;
          attribute vec4 aSeed; // fase, fart, hvor langt den flyr, størrelse
          attribute vec3 aColor;
          varying vec2 vUv;
          varying vec3 vColor;
          varying float vUp;
          vec3 pathAt(float t) {
            float r = aSeed.z;
            return vec3(sin(t * 0.7) * r + sin(t * 1.9 + aSeed.x) * 0.35, sin(t * 1.3 + aSeed.x) * 0.35 + sin(t * 4.3) * 0.08, cos(t * 0.53 + aSeed.x) * r + cos(t * 2.3) * 0.35);
          }
          void main() {
            float t = uTime * aSeed.y + aSeed.x;
            vec3 here = pathAt(t);
            vec3 ahead = pathAt(t + 0.08) - here;
            float yaw = atan(ahead.x, ahead.z);
            // Vingene slår raskt, med små pauser der den glir
            float beat = sin(uTime * 17.0 * aSeed.y + aSeed.x * 7.0);
            float rest = smoothstep(0.75, 0.95, sin(uTime * 0.9 + aSeed.x * 3.0));
            float fold = mix(0.25 + beat * 0.95, 0.55, rest);
            vec3 p = position;
            // Forvingen er større enn bakvingen
            float span = abs(p.x) * mix(0.75, 1.0, uv.y);
            p = vec3(sign(p.x) * span * cos(fold), span * sin(fold), p.z * 0.9);
            p *= aSeed.w * smoothstep(0.0, 0.5, uDay - fract(aSeed.x) * 0.5);
            float cs = cos(yaw);
            float sn = sin(yaw);
            p = vec3(p.x * cs + p.z * sn, p.y, -p.x * sn + p.z * cs);
            vec4 mvPosition = modelViewMatrix * vec4(aHome + here + p, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            vUv = uv;
            vColor = aColor;
            vUp = 0.75 + 0.25 * cos(fold);
            #include <fog_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          #include <common>
          #include <fog_pars_fragment>
          uniform vec3 uLight;
          varying vec2 vUv;
          varying vec3 vColor;
          varying float vUp;
          void main() {
            // Vingeformen: to avrundede felt, smalere inn mot kroppen
            vec2 q = vec2(vUv.x, vUv.y - 0.5);
            float front = length((q - vec2(0.55, 0.2)) / vec2(0.5, 0.3));
            float back = length((q - vec2(0.45, -0.22)) / vec2(0.42, 0.27));
            float shape = min(front, back);
            if (shape > 1.0) discard;
            // Mørk kant og en lys flekk, som malte sommerfuglvinger
            vec3 col = mix(vColor, vColor * 0.22, smoothstep(0.72, 0.95, shape));
            col = mix(col, min(vColor * 1.25 + 0.12, vec3(1.0)), 1.0 - smoothstep(0.1, 0.35, length(q - vec2(0.62, 0.2))));
            col = mix(col, vec3(0.12, 0.09, 0.08), 1.0 - smoothstep(0.03, 0.07, vUv.x));
            gl_FragColor = vec4(col * uLight * vUp, 1.0);
            #include <fog_fragment>
          }
        `,
      });
      this.butterflies = new THREE.Mesh(g, mat);
      this.butterflies.frustumCulled = false;
      this.butterflies.name = 'butterflies';
      this.group.add(this.butterflies);
    }

    // --- Ildfluer: varme lysprikker lavt over bakken som blinker sakte i skumringen ---
    {
      const pos = new Float32Array(FIREFLIES * 3);
      const seed = new Float32Array(FIREFLIES);
      for (let i = 0; i < FIREFLIES; i++) {
        const a = rng() * Math.PI * 2;
        // Tettest i og rundt lysningen, tynnere utover i skogen
        const r = Math.pow(rng(), 0.7) * 100;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        pos.set([x, groundAt(x, z) + range(rng, 0.3, 2.6), z], i * 3);
        seed[i] = rng() * 100;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform float uTime;
          uniform float uNight;
          uniform float uPixelRatio;
          attribute float seed;
          varying float vGlow;
          void main() {
            vec3 p = position;
            float t = uTime * 0.35;
            p.x += sin(t + seed) * 1.6 + sin(t * 2.7 + seed * 1.3) * 0.4;
            p.y += sin(t * 1.4 + seed * 1.7) * 0.45;
            p.z += cos(t * 0.8 + seed * 0.7) * 1.6 + cos(t * 3.1 + seed) * 0.4;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            // Hver flue blinker i sin egen takt: lyser opp og dør sakte ut
            float blink = pow(max(sin(uTime * (0.9 + fract(seed) * 0.8) + seed * 5.0), 0.0), 2.5);
            vGlow = blink * uNight;
            gl_PointSize = (40.0 + blink * 90.0) * uNight * uPixelRatio / -mv.z;
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vGlow;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float core = smoothstep(0.16, 0.0, d);
            float halo = smoothstep(0.5, 0.0, d);
            vec3 col = mix(vec3(0.75, 1.0, 0.25), vec3(1.0, 1.0, 0.75), core);
            gl_FragColor = vec4(col * (halo * halo * 0.8 + core * 1.6) * vGlow, 1.0);
          }
        `,
      });
      this.fireflies = new THREE.Points(g, mat);
      this.fireflies.frustumCulled = false;
      this.fireflies.visible = false;
      this.fireflies.name = 'fireflies';
      this.group.add(this.fireflies);
    }

    // --- Fugler: små flokker som seiler i store sirkler høyt over trærne ---
    {
      const g = new THREE.InstancedBufferGeometry();
      // Kropp (en smal rute) og to vinger (trekanter). aPart: 0 = kropp, ±1 = vingetupp
      const pos = [0, 0, 0.5, 0.09, 0, 0, 0, 0, -0.45, -0.09, 0, 0, 0.06, 0, 0.18, 1, 0, 0.02, 0.06, 0, -0.16, -0.06, 0, 0.18, -1, 0, 0.02, -0.06, 0, -0.16];
      const part = [0, 0, 0, 0, 0, 1, 0, 0, -1, 0];
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
      g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 7, 9, 8]);
      const n = FLOCKS * BIRDS_PER_FLOCK;
      const flock = new Float32Array(n * 4);
      const seed = new Float32Array(n * 4);
      for (let f = 0; f < FLOCKS; f++) {
        const a = rng() * Math.PI * 2;
        const r = range(rng, 0, 70);
        const cx = Math.cos(a) * r;
        const cz = Math.sin(a) * r;
        const radius = range(rng, 28, 60);
        const height = range(rng, 52, 78);
        const speed = range(rng, 0.09, 0.16) * (rng() < 0.5 ? -1 : 1);
        for (let b = 0; b < BIRDS_PER_FLOCK; b++) {
          const i = f * BIRDS_PER_FLOCK + b;
          flock.set([cx, height + range(rng, -3, 3), cz, radius + range(rng, -5, 5)], i * 4);
          seed.set([f * 1.7 + b * 0.09 + rng() * 0.05, speed, rng() * 100, range(rng, 0.8, 1.25)], i * 4);
        }
      }
      g.setAttribute('aFlock', new THREE.InstancedBufferAttribute(flock, 4));
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
      g.instanceCount = n;
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...fog(), ...this.uniforms },
        side: THREE.DoubleSide,
        fog: true,
        vertexShader: /* glsl */ `
          ${FOG_VERT}
          uniform float uTime;
          uniform float uDay;
          attribute float aPart;
          attribute vec4 aFlock; // midten av sirkelen (x, høyde, z) og radius
          attribute vec4 aSeed; // plass i sirkelen, fart, fase, størrelse
          void main() {
            float a = aSeed.x * 6.2831 + uTime * aSeed.y;
            vec3 centre = vec3(aFlock.x + cos(a) * aFlock.w, aFlock.y + sin(uTime * 0.3 + aSeed.z) * 1.5, aFlock.z + sin(a) * aFlock.w);
            // Flyr langs sirkelen: noen vingeslag, så glir den
            float dir = sign(aSeed.y);
            float yaw = -a + (dir > 0.0 ? 0.0 : 3.14159);
            float glide = smoothstep(0.3, 0.8, sin(uTime * 0.5 + aSeed.z));
            float flap = mix(sin(uTime * 7.0 + aSeed.z) * 0.75, 0.12, glide);
            vec3 p = position;
            p.y += abs(aPart) * sin(flap) * 1.0;
            p.x *= mix(1.0, cos(flap), abs(aPart));
            p *= 1.5 * aSeed.w * smoothstep(0.0, 0.4, uDay);
            // Legger seg litt inn i svingen
            float bank = 0.3 * dir;
            p = vec3(p.x * cos(bank) - p.y * sin(bank), p.x * sin(bank) + p.y * cos(bank), p.z);
            float cs = cos(yaw);
            float sn = sin(yaw);
            p = vec3(p.x * cs + p.z * sn, p.y, -p.x * sn + p.z * cs);
            vec4 mvPosition = modelViewMatrix * vec4(centre + p, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }
        `,
        fragmentShader: /* glsl */ `
          #include <common>
          #include <fog_pars_fragment>
          uniform vec3 uLight;
          void main() {
            gl_FragColor = vec4(vec3(0.16, 0.17, 0.22) * uLight, 1.0);
            // Høyt oppe mot den lyse himmelen: halve tåka, så de ikke forsvinner helt
            #include <fog_fragment>
          }
        `,
      });
      this.birds = new THREE.Mesh(g, mat);
      this.birds.frustumCulled = false;
      this.birds.name = 'birds';
      this.group.add(this.birds);
    }
  }

  /** Færre smådyr på lave grafikkvalg (0–1). */
  setDensity(fraction: number): void {
    const f = Math.min(1, Math.max(0, fraction));
    (this.butterflies.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.floor(BUTTERFLIES * f);
    this.fireflies.geometry.setDrawRange(0, Math.floor(FIREFLIES * f));
  }

  /**
   * `glow` = hvor langt skumringen er kommet (0 = dag, 1 = skumring),
   * `rain` = hvor mye det regner (0–1), `light` = fargen på dagslyset.
   */
  update(time: number, dt: number, glow: number, rain: number, light: THREE.Color, pixelRatio: number): void {
    const u = this.uniforms;
    u.uTime.value = time;
    u.uPixelRatio.value = pixelRatio;
    // Sommerfugler og fugler søker ly når det regner og når det mørkner
    const day = Math.max(0, 1 - Math.max(0, glow - 0.45) / 0.4) * Math.max(0, 1 - rain * 2.5);
    this.day += (day - this.day) * Math.min(1, dt * 0.6);
    u.uDay.value = this.day;
    const night = Math.max(0, (glow - 0.5) / 0.5) * Math.max(0, 1 - rain * 1.5);
    u.uNight.value += (night - u.uNight.value) * Math.min(1, dt * 0.6);
    u.uLight.value.copy(light);
    this.butterflies.visible = this.day > 0.01;
    this.birds.visible = this.day > 0.01;
    this.fireflies.visible = u.uNight.value > 0.01;
  }
}
