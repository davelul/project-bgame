import * as THREE from 'three';
import { createRng } from '../core/random';
import { WORLD } from './layout';

const LEAF_COLORS = ['#4fa64e', '#6cc46a', '#8fbf4a', '#c9c24a', '#e0a040', '#d8743a'];
/** Boksen rundt kameraet der bladene faller (m). */
const BOX = new THREE.Vector3(46, 15, 46);

/**
 * Blader som daler rolig ned inne i skogen. De ligger i en boks som følger
 * kameraet, men hvert blad har sin egen plass i verden: når det driver ut
 * av boksen, kommer det inn igjen på den andre siden. Alt regnes ut på
 * skjermkortet, så det koster nesten ingenting. Det er nesten ingen blader
 * midt i lysningen, og flere når det blåser.
 */
export class FallingLeaves {
  readonly points: THREE.Points;
  private readonly uniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uDrift: { value: new THREE.Vector2() },
    uAmount: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
  };
  private readonly full: number;
  private density = 1;
  private amount = 0;

  constructor(count = 700) {
    this.full = count;
    const rng = createRng(WORLD.seed + 61);
    const seeds = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) seeds[i * 4 + k] = rng();
      c.set(LEAF_COLORS[Math.floor(rng() * LEAF_COLORS.length)]!).offsetHSL(0, 0, (rng() - 0.5) * 0.08);
      c.toArray(colors, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    // Selve plassen regnes ut i shaderen; posisjonen er bare med for formens skyld
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsLib.fog, ...this.uniforms, uBox: { value: BOX } },
      vertexColors: true,
      fog: true,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uCenter;
        uniform vec2 uDrift;
        uniform vec3 uBox;
        uniform float uAmount;
        uniform float uPixelRatio;
        attribute vec4 seed;
        varying vec3 vColor;
        varying float vSpin;
        varying float vFlip;
        #include <fog_pars_vertex>
        void main() {
          float fall = 0.55 + seed.w * 0.6;
          vec3 p = seed.xyz * uBox;
          p.y -= uTime * fall;
          p.xz += uDrift * (0.7 + seed.w * 0.6);
          // Bladet svinger fram og tilbake mens det faller
          float t = uTime * (0.9 + seed.x * 0.8) + seed.y * 40.0;
          p.x += sin(t) * 0.7;
          p.z += cos(t * 0.8) * 0.5;
          vec3 origin = uCenter - vec3(0.5, 0.2, 0.5) * uBox;
          vec3 local = mod(p - origin, uBox);
          vec3 world = origin + local;
          // Tones ut ved kantene av boksen, så ingen blader dukker opp ut av løse lufta
          vec3 edge = min(local, uBox - local) / vec3(4.0, 2.0, 4.0);
          float fade = clamp(min(edge.x, min(edge.y, edge.z)), 0.0, 1.0);
          float on = step(seed.w, uAmount);
          vec4 mvPosition = modelViewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = on * fade * min((5.5 + seed.z * 3.0) * 34.0 / -mvPosition.z, 36.0) * uPixelRatio;
          vSpin = t * 1.3;
          vFlip = cos(t * 1.7);
          vColor = color;
          #include <fog_vertex>
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vSpin;
        varying float vFlip;
        #include <fog_pars_fragment>
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float s = sin(vSpin);
          float c = cos(vSpin);
          q = mat2(c, -s, s, c) * q;
          // Flipper rundt: bladet blir smalere når det snur kanten mot deg
          float w = 0.2 * max(abs(vFlip), 0.25);
          vec2 e = q / vec2(0.46, w);
          if (dot(e, e) > 1.0) discard;
          // Litt lysere midtnerve og mørkere bakside
          float vein = 1.0 - smoothstep(0.0, 0.05, abs(q.y)) * 0.12;
          float side = vFlip > 0.0 ? 1.0 : 0.72;
          gl_FragColor = vec4(vColor * side * vein, 1.0);
          #include <fog_fragment>
        }
      `,
    });
    this.points = new THREE.Points(geo, material);
    this.points.frustumCulled = false;
    this.points.name = 'falling-leaves';
  }

  /** Viser bare en andel (0–1) av bladene, for bedre ytelse. */
  setDensity(fraction: number): void {
    this.density = Math.min(1, Math.max(0, fraction));
    this.points.geometry.setDrawRange(0, Math.ceil(this.full * this.density));
  }

  /**
   * Følger kameraet. `wind` er vindretningen og -styrken (m/s, xz), `windy`
   * hvor mye det blåser (0–1). Midt i lysningen er det nesten ingen blader.
   */
  update(time: number, dt: number, camera: THREE.Vector3, wind: { x: number; z: number }, windy: number): void {
    const u = this.uniforms;
    u.uTime.value = time;
    u.uCenter.value.copy(camera);
    // Bladene driver med vinden (og litt av seg selv når det er stille)
    u.uDrift.value.x += (wind.x * 1.6 + 0.12) * dt;
    u.uDrift.value.y += (wind.z * 1.6 + 0.05) * dt;
    const d = Math.hypot(camera.x - WORLD.clearing.x, camera.z - WORLD.clearing.z);
    const forest = THREE.MathUtils.smoothstep(d, WORLD.clearing.radius - 4, WORLD.clearing.radius + 16);
    const target = (0.08 + forest * 0.52) * (0.55 + windy * 0.9);
    this.amount += (Math.min(1, target) - this.amount) * Math.min(1, dt * 0.5);
    u.uAmount.value = this.amount;
  }
}
