import * as THREE from 'three';
import { CHUNK, Strokes } from '../enemies/spiderBoss/strokes';
import { glowTexture } from '../player/apprentice/textures';
import { Glints, tailGeometry } from './paintFx';

/**
 * Det Dimensjonskuttet etterlater i verden når tiden slipper taket.
 *
 * Selve kuttet (streken, riften, svart-hvitt) tegnes i skjermbildet, se
 * render/PostFx og CutMagic. Her er det som skjer i skogen i det skaden
 * kommer: et slør av lys i kuttflaten, gnister og vind som kastes ut til
 * begge sider, løv og jord fra det som ble kløyvd, og en glødende, svidd
 * fuge der flaten rispet bakken.
 */
const WHITE = new THREE.Color('#ffffff');
const CYAN = new THREE.Color('#5ef2ff');
const VIOLET = new THREE.Color('#8c4dff');
const EMBER = new THREE.Color('#ff8c38');
const LEAF = [new THREE.Color('#5d9a3c'), new THREE.Color('#3f7a34'), new THREE.Color('#8fb84a')];
const LEAF_EDGE = new THREE.Color('#2c5527');
const EARTH = new THREE.Color('#6b4a30');
const EARTH_EDGE = new THREE.Color('#3a2619');
const SPARKS = [WHITE, CYAN, CYAN, VIOLET];

const SEG = 40;
const WINDS = 14;
const SCARS = 3;
const SCAR_PTS = 48;
/** Så lenge gløder fugen i bakken, og så lenge ligger det svidde sporet (s). */
const SCAR_GLOW = 4.5;
const SCAR_LIFE = 26;
/** Så lenge står sløret av lys i kuttflaten (s). */
const SHEET = 0.5;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Et vindbånd: en myk, lys stripe med fine linjer på langs, som tynnes ut bakover. */
function windMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      varying vec2 vUv;
      void main() {
        float c = abs(vUv.y - 0.5) * 2.0;
        float lines = 0.72 + 0.28 * sin((vUv.y * 5.0 + vUv.x * 0.7) * 6.2832);
        float a = (1.0 - c * c) * (1.0 - vUv.x) * smoothstep(0.0, 0.08, vUv.x) * lines * uAlpha;
        gl_FragColor = vec4(mix(vec3(0.37, 0.95, 1.0), vec3(1.0), 1.0 - c) * a, 0.0);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    toneMapped: false,
  });
}

/** Den svidde fugen i bakken: mørk og sprukket, med glør i midten som dør ut. */
function scarMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uHeat: { value: 1 }, uFade: { value: 1 }, uSeed: { value: 0 } },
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
      float hash(float n) { return fract(sin(n * 91.7 + uSeed) * 43758.5453); }
      float wob(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main() {
        float v = abs(vUv.y - 0.5) * 2.0;
        float ends = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        // Ujevn kant, og en smal sprekk i midten som slynger seg
        float edge = (0.55 + 0.45 * wob(vUv.x * 46.0)) * ends;
        if (v > edge) discard;
        float crack = abs(vUv.y - 0.5 - (wob(vUv.x * 31.0 + 7.0) - 0.5) * 0.22) * 2.0;
        vec3 col = mix(vec3(0.055, 0.04, 0.035), vec3(0.29, 0.18, 0.12), smoothstep(0.35, 0.95, v / edge));
        float hot = (1.0 - smoothstep(0.0, 0.2 * uHeat + 0.02, crack)) * uHeat;
        col = mix(col, vec3(1.0, 0.55, 0.22), hot);
        col = mix(col, vec3(1.0, 0.93, 0.7), hot * hot * step(crack, 0.05 * uHeat));
        gl_FragColor = vec4(col, uFade * (0.9 - 0.25 * smoothstep(0.6, 1.0, v / edge)));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    toneMapped: false,
  });
}

interface Wind {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  vel: THREE.Vector3;
  age: number;
  life: number;
  len: number;
}

interface Scar {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
  live: boolean;
  /** Punktene langs fugen (til glør). */
  pts: THREE.Vector3[];
  count: number;
}

export class CutEffects {
  readonly group = new THREE.Group();
  private readonly fan: THREE.Mesh;
  private readonly fanMat: THREE.ShaderMaterial;
  private readonly glints = new Glints(900, glowTexture());
  private readonly bits = new Strokes(260);
  private readonly winds: Wind[] = [];
  private readonly scars: Scar[] = [];
  // Lyset står rett i scenen, så LightPool henter det inn (se render/LightPool)
  private readonly light = new THREE.PointLight('#9fd8ff', 0, 60, 1.2);
  private readonly eye = new THREE.Vector3();
  private readonly dirA = new THREE.Vector3();
  private readonly dirB = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private reach = 35;
  private near = 6;
  /** Tiden siden smellet (s). */
  private t = 99;
  private time = 0;
  private emberT = 0;

  /** `groundAt` gir høyden på bakken (for den svidde fugen). */
  constructor(private readonly groundAt: (x: number, z: number) => number) {
    this.group.name = 'cut-effects';
    // Selve kuttflaten: et slør av lys innover i skogen, som synes best fra siden
    const fg = new THREE.BufferGeometry();
    const fpos = new THREE.BufferAttribute(new Float32Array((SEG + 2) * 3), 3);
    fpos.setUsage(THREE.DynamicDrawUsage);
    const fuv: number[] = [0.5, 0];
    const fidx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      fuv.push(i / SEG, 1);
      if (i < SEG) fidx.push(0, i + 1, i + 2);
    }
    fg.setAttribute('position', fpos);
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2));
    fg.setIndex(fidx);
    this.fanMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        varying vec2 vUv;
        float hash(float n) { return fract(sin(n * 91.7) * 43758.5453); }
        float wob(float x) { float i = floor(x); float f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
        void main() {
          // Myke stråler av lys som skyter utover fra den som kuttet
          float lanes = wob(vUv.x * 46.0) * wob(vUv.x * 17.0 + 3.0);
          float run = wob(vUv.y * 5.0 - uTime * 9.0 + vUv.x * 40.0);
          float a = (0.1 + 0.9 * lanes * run) * uAlpha * smoothstep(0.03, 0.25, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
          gl_FragColor = vec4(mix(vec3(0.55, 0.3, 1.0), vec3(0.6, 0.97, 1.0), lanes) * a, 0.0);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      toneMapped: false,
    });
    this.fan = new THREE.Mesh(fg, this.fanMat);
    this.fan.frustumCulled = false;
    this.fan.visible = false;
    this.fan.renderOrder = 19;
    this.group.add(this.fan);

    // Vindbånd som feier ut til sidene
    const wg = tailGeometry(2, 16, 0.5);
    for (let i = 0; i < WINDS; i++) {
      const mat = windMaterial();
      const mesh = new THREE.Mesh(wg, mat);
      mesh.visible = false;
      mesh.renderOrder = 18;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.winds.push({ mesh, mat, vel: new THREE.Vector3(), age: 1, life: 1, len: 1 });
    }

    for (let i = 0; i < SCARS; i++) {
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(SCAR_PTS * 6), 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      const uv = new Float32Array(SCAR_PTS * 4);
      const idx: number[] = [];
      for (let k = 0; k < SCAR_PTS - 1; k++) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
      g.setAttribute('position', pos);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      const mat = scarMaterial();
      mat.uniforms.uSeed!.value = i * 3.7;
      const mesh = new THREE.Mesh(g, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.group.add(mesh);
      this.scars.push({ mesh, mat, age: 0, live: false, pts: Array.from({ length: SCAR_PTS }, () => new THREE.Vector3()), count: 0 });
    }
    this.group.add(this.light, this.bits.mesh, this.glints.mesh);
  }

  /** Retningen et stykke `s` (0–1) på vei fra A til B. */
  private dirAt(s: number, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.dirA).lerp(this.dirB, s).normalize();
  }

  /**
   * Tiden slipper taket: alt langs kuttflaten (vifta fra `eye` mellom `a`
   * og `b`) kastes ut til sidene. `points` er der noe ble kløyvd.
   */
  detonate(eye: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, reach: number, near = 6, points: THREE.Vector3[] = []): void {
    this.eye.copy(eye);
    this.dirA.copy(a).normalize();
    this.dirB.copy(b).normalize();
    this.normal.crossVectors(this.dirA, this.dirB);
    if (this.normal.lengthSq() < 1e-8) return;
    this.normal.normalize();
    this.reach = reach;
    this.near = near;
    this.t = 0;
    const n = this.normal;
    this.dirAt(0.5, this.mid).multiplyScalar(near + (reach - near) * 0.35).add(eye);
    const fp = this.fan.geometry.getAttribute('position') as THREE.BufferAttribute;
    fp.setXYZ(0, eye.x, eye.y, eye.z);
    for (let i = 0; i <= SEG; i++) {
      this.dirAt(i / SEG, _a).multiplyScalar(reach).add(eye);
      fp.setXYZ(i + 1, _a.x, _a.y, _a.z);
    }
    fp.needsUpdate = true;
    // Vindbånd som feier vinkelrett ut
    this.winds.forEach((w, i) => {
      const side = i % 2 ? 1 : -1;
      const d = near + (reach - near) * rnd(0.05, 0.7);
      this.dirAt(rnd(0.1, 0.9), _a);
      w.mesh.position.copy(_a).multiplyScalar(d).add(eye).addScaledVector(n, side * 0.6);
      w.vel.copy(n).multiplyScalar(side * rnd(18, 30)).addScaledVector(_a, rnd(2, 8));
      w.vel.y += rnd(-1, 3);
      w.age = -rnd(0, 0.06);
      w.life = rnd(0.34, 0.55);
      w.len = rnd(3.5, 7) * (0.7 + d / 30);
      w.mesh.visible = false;
    });
    // Lysstriper som skyter ut langs hele kuttet
    for (let i = 0; i < 160; i++) {
      const side = i % 2 ? 1 : -1;
      const d = near + (reach - near) * Math.random() * 0.9;
      this.dirAt(Math.random(), _a);
      _b.copy(_a).multiplyScalar(d).add(eye);
      _c.copy(n).multiplyScalar(side * rnd(6, 30)).addScaledVector(_a, rnd(-3, 10));
      this.glints.spawn({ x: _b.x, y: _b.y, z: _b.z, vx: _c.x, vy: _c.y + rnd(-2, 4), vz: _c.z, drag: 4, life: rnd(0.2, 0.6), size: rnd(0.05, 0.13) * (0.6 + d / 20), color: SPARKS[Math.floor(Math.random() * SPARKS.length)]!, streak: rnd(8, 16) });
    }
    // Der noe ble kløyvd: løv og flis
    const step = Math.max(1, Math.floor(points.length / 60));
    for (let i = 0; i < points.length; i += step) {
      const p = points[i]!;
      for (let k = 0; k < 2; k++) {
        const side = Math.random() < 0.5 ? 1 : -1;
        this.bits.spawn({ x: p.x, y: p.y, z: p.z, vx: n.x * side * rnd(2, 7) + rnd(-2, 2), vy: rnd(1, 6), vz: n.z * side * rnd(2, 7) + rnd(-2, 2), gravity: rnd(3, 7), drag: 1.4, life: rnd(1, 2.2), size: rnd(0.08, 0.16), color: LEAF[Math.floor(Math.random() * 3)]!, edge: LEAF_EDGE, shape: CHUNK, rot: rnd(0, 6), spin: rnd(-9, 9) });
      }
    }
    this.scar();
  }

  /** Den svidde fugen: der kuttflaten skjærer bakken innenfor vifta. */
  private scar(): void {
    let sc = this.scars.find((q) => !q.live);
    if (!sc) sc = this.scars.reduce((x, y) => (x.age > y.age ? x : y));
    const over = (s: number, d: number) => {
      this.dirAt(s, _a).multiplyScalar(d).add(this.eye);
      return _a.y - this.groundAt(_a.x, _a.z);
    };
    let count = 0;
    const from = Math.max(2.5, this.near * 0.5);
    for (let k = 0; k < SCAR_PTS; k++) {
      const d = from + ((this.reach - from) * k) / (SCAR_PTS - 1);
      let lo = 0;
      let hi = 1;
      const f0 = over(0, d);
      const f1 = over(1, d);
      if (f0 > 0 === f1 > 0) {
        if (count > 1) break;
        count = 0;
        continue;
      }
      for (let it = 0; it < 14; it++) {
        const m = (lo + hi) / 2;
        if (over(m, d) > 0 === f0 > 0) lo = m;
        else hi = m;
      }
      over((lo + hi) / 2, d);
      sc.pts[count]!.set(_a.x, this.groundAt(_a.x, _a.z) + 0.04, _a.z);
      count++;
    }
    sc.count = count;
    if (count < 3) {
      sc.live = false;
      sc.mesh.visible = false;
      return;
    }
    const pos = sc.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const uv = sc.mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let k = 0; k < SCAR_PTS; k++) {
      const i = Math.min(k, count - 1);
      const p = sc.pts[i]!;
      const q = sc.pts[Math.min(count - 1, i + 1)]!;
      const o = sc.pts[Math.max(0, i - 1)]!;
      // På tvers av fugen, langs bakken
      _b.set(q.z - o.z, 0, -(q.x - o.x)).normalize().multiplyScalar(0.42);
      const l = _a.set(p.x - _b.x, 0, p.z - _b.z);
      pos.setXYZ(k * 2, l.x, this.groundAt(l.x, l.z) + 0.05, l.z);
      const r = _a.set(p.x + _b.x, 0, p.z + _b.z);
      pos.setXYZ(k * 2 + 1, r.x, this.groundAt(r.x, r.z) + 0.05, r.z);
      uv.setXY(k * 2, i / (count - 1), 0);
      uv.setXY(k * 2 + 1, i / (count - 1), 1);
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    sc.live = true;
    sc.age = 0;
    sc.mesh.visible = true;
    // Jord og løv spruter opp langs fugen
    for (let i = 0; i < count; i++) {
      const p = sc.pts[i]!;
      for (let k = 0; k < 3; k++) {
        const side = Math.random() < 0.5 ? 1 : -1;
        const leaf = k === 0;
        this.bits.spawn({ x: p.x, y: p.y + 0.1, z: p.z, vx: this.normal.x * side * rnd(1, 5) + rnd(-1, 1), vy: rnd(2.5, 7.5), vz: this.normal.z * side * rnd(1, 5) + rnd(-1, 1), gravity: leaf ? 4 : 13, drag: leaf ? 1.6 : 0.5, life: leaf ? rnd(1.2, 2.4) : rnd(0.6, 1.1), size: leaf ? rnd(0.08, 0.15) : rnd(0.07, 0.2), color: leaf ? LEAF[Math.floor(Math.random() * 3)]! : EARTH, edge: leaf ? LEAF_EDGE : EARTH_EDGE, shape: CHUNK, rot: rnd(0, 6), spin: rnd(-10, 10) });
      }
    }
  }

  /** Står lyset fra kuttet fortsatt i lufta? */
  get busy(): boolean {
    return this.t < SHEET;
  }

  update(dt: number): void {
    this.time += dt;
    const time = this.time;
    this.t += dt;
    const k = Math.min(1, this.t / SHEET);
    this.fan.visible = k < 1;
    this.fanMat.uniforms.uTime!.value = time;
    this.fanMat.uniforms.uAlpha!.value = (1 - k) * (1 - k) * 0.4;
    this.light.intensity = k < 1 ? 110 * Math.pow(1 - k, 3) : 0;
    if (k < 1) this.light.position.copy(this.mid);

    for (const w of this.winds) {
      if (w.age >= w.life) {
        w.mesh.visible = false;
        continue;
      }
      w.age += dt;
      if (w.age < 0) continue;
      const q = Math.min(1, w.age / w.life);
      w.mesh.visible = q < 1;
      w.vel.multiplyScalar(Math.max(0, 1 - 3.2 * dt));
      w.mesh.position.addScaledVector(w.vel, dt);
      w.mesh.lookAt(_a.copy(w.mesh.position).add(w.vel));
      const wd = 0.5 + 0.9 * Math.sin(Math.PI * Math.min(1, q * 1.3));
      w.mesh.scale.set(wd * 1.6, wd * 1.6, w.len * Math.min(1, q * 4));
      w.mat.uniforms.uTime!.value = time;
      w.mat.uniforms.uAlpha!.value = (1 - q * q) * 0.5;
    }

    // Fugen gløder, slipper noen glør, og blekner til slutt
    this.emberT -= dt;
    const drop = this.emberT <= 0;
    if (drop) this.emberT = 0.05;
    for (const sc of this.scars) {
      if (!sc.live) continue;
      sc.age += dt;
      const heat = Math.max(0, 1 - sc.age / SCAR_GLOW);
      sc.mat.uniforms.uHeat!.value = heat * heat;
      sc.mat.uniforms.uFade!.value = Math.min(1, (SCAR_LIFE - sc.age) / 6);
      if (drop && heat > 0.1 && Math.random() < heat) {
        const p = sc.pts[Math.floor(Math.random() * sc.count)]!;
        this.glints.spawn({ x: p.x + rnd(-0.15, 0.15), y: p.y + 0.05, z: p.z + rnd(-0.15, 0.15), vx: rnd(-0.3, 0.3), vy: rnd(0.6, 1.8), vz: rnd(-0.3, 0.3), gravity: -0.3, drag: 0.8, life: rnd(0.6, 1.3), size: rnd(0.04, 0.08), color: EMBER });
      }
      if (sc.age >= SCAR_LIFE) {
        sc.live = false;
        sc.mesh.visible = false;
      }
    }
    this.bits.update(dt);
    this.glints.update(dt);
  }
}
