import * as THREE from 'three';

/**
 * Et enkelt partikkelsystem: gnister, glitter og (senere) støv og røyk.
 * Alle partikler ligger i én buffer og tegnes med ett kall. Gamle partikler
 * gjenbrukes, så det blir aldri flere enn `max`.
 */
export interface ParticleSpawn {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  color: THREE.Color;
  /** Levetid i sekunder. */
  life: number;
  /** Størrelse i meter. */
  size: number;
  /** Tyngdekraft (m/s², 0 = svever). */
  gravity?: number;
  /** Luftmotstand per sekund (0–1). */
  drag?: number;
}

export class Particles {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly baseSize: Float32Array;
  private readonly gravity: Float32Array;
  private readonly drag: Float32Array;
  private next = 0;
  private alive = 0;

  constructor(private readonly max = 1500, additive = true) {
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.baseSize = new Float32Array(max);
    this.gravity = new Float32Array(max);
    this.drag = new Float32Array(max);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);

    const material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute float size;
        attribute float alpha;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uScale;
        void main() {
          vColor = color;
          vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vColor * (0.6 + soft * 0.8), vAlpha * soft);
        }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, material);
    this.points.frustumCulled = false;
    this.points.name = 'particles';
  }

  /** Skalering slik at `size` blir omtrent meter på skjermen. */
  setViewportHeight(px: number, fovDeg: number): void {
    (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = px / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  spawn(p: ParticleSpawn): void {
    let i: number;
    if (this.alive < this.max) {
      i = this.alive++;
    } else {
      i = this.next;
      this.next = (this.next + 1) % this.max;
    }
    const k = i * 3;
    this.pos[k] = p.x;
    this.pos[k + 1] = p.y;
    this.pos[k + 2] = p.z;
    this.vel[k] = p.vx;
    this.vel[k + 1] = p.vy;
    this.vel[k + 2] = p.vz;
    this.col[k] = p.color.r;
    this.col[k + 1] = p.color.g;
    this.col[k + 2] = p.color.b;
    this.age[i] = 0;
    this.life[i] = p.life;
    this.baseSize[i] = p.size;
    this.gravity[i] = p.gravity ?? 0;
    this.drag[i] = p.drag ?? 0;
    this.size[i] = p.size;
    this.alpha[i] = 1;
  }

  update(dt: number): void {
    const g = this.points.geometry;
    if (this.alive <= 0) {
      if (g.drawRange.count !== 0) g.setDrawRange(0, 0);
      return;
    }
    let i = 0;
    while (i < this.alive) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        const last = --this.alive;
        if (i < last) {
          const ik = i * 3;
          const lk = last * 3;
          this.pos[ik] = this.pos[lk]!;
          this.pos[ik + 1] = this.pos[lk + 1]!;
          this.pos[ik + 2] = this.pos[lk + 2]!;
          this.vel[ik] = this.vel[lk]!;
          this.vel[ik + 1] = this.vel[lk + 1]!;
          this.vel[ik + 2] = this.vel[lk + 2]!;
          this.col[ik] = this.col[lk]!;
          this.col[ik + 1] = this.col[lk + 1]!;
          this.col[ik + 2] = this.col[lk + 2]!;
          this.age[i] = this.age[last]!;
          this.life[i] = this.life[last]!;
          this.baseSize[i] = this.baseSize[last]!;
          this.gravity[i] = this.gravity[last]!;
          this.drag[i] = this.drag[last]!;
          this.size[i] = this.size[last]!;
          this.alpha[i] = this.alpha[last]!;
        }
        continue;
      }
      const k = i * 3;
      const damp = Math.max(0, 1 - this.drag[i]! * dt);
      this.vel[k] *= damp;
      this.vel[k + 1] = this.vel[k + 1]! * damp - this.gravity[i]! * dt;
      this.vel[k + 2] *= damp;
      this.pos[k] += this.vel[k]! * dt;
      this.pos[k + 1] += this.vel[k + 1]! * dt;
      this.pos[k + 2] += this.vel[k + 2]! * dt;
      const t = this.age[i]! / this.life[i]!;
      this.alpha[i] = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      this.size[i] = this.baseSize[i]! * (1 - t * 0.5);
      i++;
    }
    const n = this.alive;
    g.setDrawRange(0, n);
    if (n > 0) {
      const posAttr = g.attributes.position as THREE.BufferAttribute;
      const colAttr = g.attributes.color as THREE.BufferAttribute;
      const sizeAttr = g.attributes.size as THREE.BufferAttribute;
      const alphaAttr = g.attributes.alpha as THREE.BufferAttribute;
      posAttr.clearUpdateRanges();
      posAttr.addUpdateRange(0, n * 3);
      posAttr.needsUpdate = true;
      colAttr.clearUpdateRanges();
      colAttr.addUpdateRange(0, n * 3);
      colAttr.needsUpdate = true;
      sizeAttr.clearUpdateRanges();
      sizeAttr.addUpdateRange(0, n);
      sizeAttr.needsUpdate = true;
      alphaAttr.clearUpdateRanges();
      alphaAttr.addUpdateRange(0, n);
      alphaAttr.needsUpdate = true;
    }
  }

  get count(): number {
    return this.alive;
  }
}
