import * as THREE from 'three';
import { createRng, range } from '../core/random';
import { WORLD } from './layout';
import { baseHeight } from './terrainHeight';

/** Små glødende magiske lyspartikler som svever rolig rundt i lysningen. */
export class MagicMotes {
  readonly points: THREE.Points;
  private readonly uniforms = { uTime: { value: 0 }, uGlow: { value: 0 } };
  private readonly full: number;

  constructor(count = 280) {
    this.full = count;
    const rng = createRng(WORLD.seed + 4);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const palette = [new THREE.Color('#fff3a0'), new THREE.Color('#a8f0ff'), new THREE.Color('#ffb3e6'), new THREE.Color('#c9b3ff')];
    for (let i = 0; i < count; i++) {
      // Hver fjerde svever i ruinlysningen, rundt steinene
      const ruin = i % 4 === 3;
      const g = WORLD.ruinGlade;
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * (ruin ? g.radius * 1.1 : 34);
      const x = (ruin ? g.x : 0) + Math.cos(a) * r;
      const z = (ruin ? g.z : 0) + Math.sin(a) * r;
      positions[i * 3] = x;
      positions[i * 3 + 1] = (ruin ? baseHeight(x, z) : 0) + range(rng, 0.4, 6);
      positions[i * 3 + 2] = z;
      seeds[i] = rng() * 100;
      palette[Math.floor(rng() * palette.length)]!.toArray(colors, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uGlow;
        attribute float seed;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.3 + seed) * 1.5;
          p.y += sin(uTime * 0.5 + seed * 1.7) * 0.6;
          p.z += cos(uTime * 0.25 + seed * 0.7) * 1.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vTwinkle = (0.55 + 0.45 * sin(uTime * 2.0 + seed * 3.0)) * (1.0 + uGlow * 0.9);
          gl_PointSize = 150.0 * (1.0 + uGlow * 0.35) * uPixelRatio / -mv.z;
          vColor = color;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float glow = smoothstep(0.5, 0.0, d);
          glow = glow * glow;
          gl_FragColor = vec4(vColor * glow * vTwinkle * 1.6, min(1.0, glow * vTwinkle));
        }
      `,
    });
    this.points = new THREE.Points(geo, material);
    this.points.frustumCulled = false;
    this.points.name = 'magic-motes';
  }

  /** Viser bare en andel (0–1) av lysprikkene. */
  setDensity(fraction: number): void {
    this.points.geometry.setDrawRange(0, Math.floor(this.full * Math.min(1, Math.max(0, fraction))));
  }

  /** Lysprikkene gløder sterkere i skumringen (0 = dag, 1 = skumring). */
  setGlow(glow: number): void {
    this.uniforms.uGlow.value = glow;
  }

  update(time: number): void {
    this.uniforms.uTime.value = time;
  }
}
