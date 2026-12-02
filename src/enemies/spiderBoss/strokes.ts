/**
 * Malte effekter til sjefene: tegnede skyer, dråper og jordklumper med mørk
 * kontur (alle i ett tegnekall), og penselstrøk som sveiper gjennom lufta
 * (bitt-buer, fartsstriper).
 *
 * Skyene er ikke gjennomsiktige. De har harde kanter og tæres bort fra
 * kanten og innover når de dør, slik en tegnet røyksky gjør.
 */
import * as THREE from 'three';

const F = 256;

/** Fire former i ett lerret. Rødt = høyde (kanten tæres etter den), grønt = der lyset treffer. */
function atlas(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = F * 2;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, F * 2, F * 2);
  // «lighten» gir den høyeste av formene, så skyene får tydelige buer i kanten
  g.globalCompositeOperation = 'lighten';
  const lump = (x: number, y: number, r: number, peak = 1) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgb(${Math.round(255 * peak)},0,0)`);
    gr.addColorStop(0.7, `rgb(${Math.round(150 * peak)},0,0)`);
    gr.addColorStop(1, 'rgb(0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  const light = (x: number, y: number, rx: number, ry: number, rot = 0) => {
    g.fillStyle = 'rgb(0,255,0)';
    g.beginPath();
    g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
    g.fill();
  };

  // 0: en bollete sky
  lump(128, 132, 84);
  const around = [0.3, 1.25, 2.1, 3.0, 3.9, 4.75, 5.6];
  around.forEach((a, i) => lump(128 + Math.cos(a) * 66, 130 + Math.sin(a) * 60, 40 + ((i * 37) % 19), 0.95));
  light(104, 100, 84, 70, -0.5);

  // 1: en dråpe med hodet opp og halen ned
  g.save();
  g.translate(F, 0);
  lump(128, 86, 76);
  [
    [132, 54, 0.8],
    [168, 40, 0.8],
    [198, 28, 0.8],
    [222, 19, 0.8],
    [240, 11, 0.8],
  ].forEach(([y, r, p]) => lump(128, y!, r!, p));
  light(108, 66, 15, 24, 0.5);
  g.restore();

  // 2: en kantete jordklump (trappetrinn innover gir en jevn kontur)
  g.save();
  g.translate(0, F);
  const pts = [
    [-0.82, -0.3],
    [-0.25, -0.86],
    [0.62, -0.62],
    [0.88, 0.18],
    [0.2, 0.84],
    [-0.66, 0.56],
  ];
  g.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 9; k++) {
    const s = 112 * (1 - k * 0.075);
    g.fillStyle = 'rgb(28,0,0)';
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(128 + x! * s, 128 + y! * s) : g.moveTo(128 + x! * s, 128 + y! * s)));
    g.closePath();
    g.fill();
  }
  g.globalCompositeOperation = 'lighten';
  g.fillStyle = 'rgb(0,255,0)';
  g.beginPath();
  g.moveTo(128 - 0.82 * 112, 128 - 0.3 * 112);
  g.lineTo(128 - 0.25 * 112, 128 - 0.86 * 112);
  g.lineTo(128 + 0.62 * 112, 128 - 0.62 * 112);
  g.lineTo(128 + 6, 128 - 4);
  g.closePath();
  g.fill();
  g.restore();

  // 3: en rund klatt
  g.save();
  g.translate(F, F);
  lump(128, 128, 122);
  light(128, 128, 128, 128);
  g.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

export const PUFF = 0;
export const DROP = 1;
export const CHUNK = 2;
export const BLOB = 3;

export interface Stroke {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity?: number;
  drag?: number;
  life: number;
  /** Størrelsen (m) når den blir til, og når den dør. */
  size: number;
  grow?: number;
  color: THREE.Color;
  /** Konturen (og skyggesiden blandes litt mot den). */
  edge: THREE.Color;
  shape: number;
  /** Større enn 0: pekes i fartsretningen og strekkes så mye. */
  stretch?: number;
  rot?: number;
  spin?: number;
  /** Tæres bort fra kanten (skyer). Ellers krymper den til slutt. */
  erode?: boolean;
}

interface Live extends Required<Stroke> {
  age: number;
}

const VERT = /* glsl */ `
attribute vec4 aPos;
attribute vec4 aCol;
attribute vec4 aEdge;
attribute vec4 aDir;
attribute float aRot;
uniform vec3 uShift;
varying vec2 vUv;
varying vec4 vCol;
varying vec3 vEdge;
void main() {
  vec4 mv = viewMatrix * vec4(aPos.xyz + uShift, 1.0);
  vec2 ax = vec2(cos(aRot), sin(aRot));
  float st = 1.0;
  if (aDir.w > 0.0) {
    vec3 dv = (viewMatrix * vec4(aDir.xyz, 0.0)).xyz;
    float l = length(dv.xy);
    if (l > 1e-4) ax = vec2(dv.y, -dv.x) / l;
    st = aDir.w;
  }
  vec2 ay = vec2(-ax.y, ax.x);
  mv.xy += (ax * position.x + ay * position.y * st) * aPos.w;
  gl_Position = projectionMatrix * mv;
  float f = aEdge.w;
  vUv = vec2((uv.x + mod(f, 2.0)) * 0.5, (uv.y + 1.0 - floor(f * 0.5)) * 0.5);
  vCol = aCol;
  vEdge = aEdge.rgb;
}`;

const FRAG = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv;
varying vec4 vCol;
varying vec3 vEdge;
void main() {
  vec4 t = texture2D(map, vUv);
  if (t.r < vCol.a) discard;
  vec3 c = mix(mix(vCol.rgb, vEdge, 0.32), vCol.rgb, step(0.5, t.g));
  // Konturen blir tynnere etter hvert som skyen tæres bort, så den ikke ender som en tykk ring
  float band = 0.03 + 0.08 * (1.0 - smoothstep(0.25, 0.8, vCol.a));
  c = mix(vEdge, c, step(vCol.a + band, t.r));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** Alle skyene, dråpene og klumpene til én sjef, i ett tegnekall. */
export class Strokes {
  readonly mesh: THREE.Mesh;
  private readonly live: Live[] = [];
  private readonly spare: Live[] = [];
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aCol: THREE.InstancedBufferAttribute;
  private readonly aEdge: THREE.InstancedBufferAttribute;
  private readonly aDir: THREE.InstancedBufferAttribute;
  private readonly aRot: THREE.InstancedBufferAttribute;
  private readonly map = atlas();
  /** Flytter alt som tegnes (f.eks. når bakken glir under figuren i en forhåndsvisning). */
  readonly shift = new THREE.Vector3();

  constructor(private readonly max = 320) {
    const g = this.geo;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const attr = (name: string, n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.aPos = attr('aPos', 4);
    this.aCol = attr('aCol', 4);
    this.aEdge = attr('aEdge', 4);
    this.aDir = attr('aDir', 4);
    this.aRot = attr('aRot', 1);
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: this.map }, uShift: { value: this.shift } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'strokes';
  }

  get count(): number {
    return this.live.length;
  }

  spawn(s: Stroke): void {
    if (this.live.length >= this.max) return;
    const p = this.spare.pop() ?? ({ color: new THREE.Color(), edge: new THREE.Color() } as Live);
    const { color, edge } = p;
    Object.assign(p, s);
    p.color = color.copy(s.color);
    p.edge = edge.copy(s.edge);
    p.gravity = s.gravity ?? 0;
    p.drag = s.drag ?? 0;
    p.grow = s.grow ?? s.size;
    p.stretch = s.stretch ?? 0;
    p.rot = s.rot ?? 0;
    p.spin = s.spin ?? 0;
    p.erode = s.erode ?? false;
    p.age = 0;
    this.live.push(p);
  }

  clear(): void {
    while (this.live.length) this.spare.push(this.live.pop()!);
    this.geo.instanceCount = 0;
  }

  update(dt: number): void {
    const pos = this.aPos.array as Float32Array;
    const col = this.aCol.array as Float32Array;
    const edge = this.aEdge.array as Float32Array;
    const dir = this.aDir.array as Float32Array;
    const rot = this.aRot.array as Float32Array;
    let n = 0;
    for (let i = 0; i < this.live.length; i++) {
      const p = this.live[i]!;
      p.age += dt;
      if (p.age >= p.life) {
        this.spare.push(p);
        this.live[i] = this.live[this.live.length - 1]!;
        this.live.pop();
        i--;
        continue;
      }
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp - p.gravity * dt;
      p.vz *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      const k = p.age / p.life;
      // Spretter fram: fort først, så roligere
      const pop = Math.min(1, p.age / 0.06);
      let size = (p.size + (p.grow - p.size) * (1 - (1 - k) * (1 - k))) * pop;
      let thr = 0.12;
      if (p.erode) thr = 0.12 + 0.8 * k * k * Math.sqrt(k);
      else if (k > 0.7) size *= 1 - (k - 0.7) / 0.3;
      const o = n * 4;
      pos[o] = p.x;
      pos[o + 1] = p.y;
      pos[o + 2] = p.z;
      pos[o + 3] = size;
      col[o] = p.color.r;
      col[o + 1] = p.color.g;
      col[o + 2] = p.color.b;
      col[o + 3] = thr;
      edge[o] = p.edge.r;
      edge[o + 1] = p.edge.g;
      edge[o + 2] = p.edge.b;
      edge[o + 3] = p.shape;
      dir[o] = p.vx;
      dir[o + 1] = p.vy;
      dir[o + 2] = p.vz;
      dir[o + 3] = p.stretch;
      rot[n] = p.rot;
      n++;
    }
    this.geo.instanceCount = n;
    if (n > 0) {
      for (const a of [this.aPos, this.aCol, this.aEdge, this.aDir, this.aRot]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.map?.dispose();
  }
}

/** En halvmåne i xz-planet som buer mot +z: radius 1, spisse ender. `u` går langs buen. */
export function arcGeometry(span: number, thick = 0.3, segments = 28): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const a = (u - 0.5) * span;
    const w = thick * Math.sin(Math.PI * u) ** 0.7;
    // Halvmånen er tykkest utover: innerkanten er flatere enn ytterkanten
    pos.push(Math.sin(a) * (1 - w * 0.35), 0, Math.cos(a) * (1 - w * 0.35), Math.sin(a) * (1 + w * 0.65), 0, Math.cos(a) * (1 + w * 0.65));
    uv.push(u, 0, u, 1);
    if (i < segments) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** En loddrett stripe fra bakken (y = 0) og opp til en spiss (y = 1). Strøket går ovenfra og ned. */
export function bladeGeometry(segments = 10): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const y = i / segments;
    const w = 0.5 * (1 - y) ** 0.6;
    pos.push(-w, y, 0, w, y, 0);
    uv.push(1 - y, 0, 1 - y, 1);
    if (i < segments) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const SWEEP_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SWEEP_FRAG = /* glsl */ `
uniform float uT;
uniform float uAlpha;
uniform float uSeed;
uniform vec3 uCore;
uniform vec3 uEdge;
varying vec2 vUv;
float hash(float n) { return fract(sin(n * 91.7 + uSeed) * 43758.5453); }
void main() {
  float u = vUv.x;
  float v = vUv.y;
  // Penselen har hår: hver stripe på tvers starter og slutter litt for seg
  float lane = floor(v * 11.0);
  float j = hash(lane);
  float head = uT * 1.7 - j * 0.1;
  float tail = head - (0.5 + j * 0.45);
  float a = step(u, head) * step(tail, u);
  float c = abs(v - 0.42) * 2.0;
  // Tørr pensel ytterst: noen striper mangler
  a *= 1.0 - step(0.72, hash(lane * 7.3 + 2.0)) * step(0.55, c);
  if (a * uAlpha < 0.01) discard;
  vec3 col = mix(uCore, uEdge, step(0.5, c + (j - 0.5) * 0.25));
  gl_FragColor = vec4(col, a * uAlpha);
  #include <colorspace_fragment>
}`;

/** Et penselstrøk som sveiper langs `u` på formen sin. `t` 0–1 styres av den som eier det. */
export function sweepMaterial(core: THREE.ColorRepresentation, edge: THREE.ColorRepresentation, seed = 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uAlpha: { value: 1 }, uSeed: { value: seed }, uCore: { value: new THREE.Color(core) }, uEdge: { value: new THREE.Color(edge) } },
    vertexShader: SWEEP_VERT,
    fragmentShader: SWEEP_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
