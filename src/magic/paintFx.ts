/**
 * Malte trylleeffekter: byggeklosser som formlene deler.
 *
 * - `Glints`: små lysende stjerner og glør (alle i ett tegnekall).
 * - `orbMaterial`: en lysende kule med farget kant.
 * - `waveGeometry` + `waveMaterial`: en trykkbølge-ring malt med penselstrøk og bølget kant.
 * - `tailGeometry` + `tailMaterial`: en hale som pisker bak et prosjektil.
 * - `domeMaterial`: en gjennomsiktig kuppel som blinker til.
 *
 * Sammen med skyene og dråpene i enemies/spiderBoss/strokes gir de samme
 * tegnede stil som sjefenes effekter.
 */
import * as THREE from 'three';

export interface Glint {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity?: number;
  drag?: number;
  life: number;
  size: number;
  color: THREE.Color;
  spin?: number;
  /** Større enn 0: en lysstripe som peker i fartsretningen og strekkes så mye. */
  streak?: number;
}

interface LiveGlint extends Required<Glint> {
  age: number;
  rot: number;
}

const GLINT_VERT = /* glsl */ `
attribute vec4 aPos;
attribute vec4 aCol;
attribute float aRot;
attribute vec4 aDir;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
  vec2 ax = vec2(cos(aRot), sin(aRot));
  float st = 1.0;
  if (aDir.w > 0.0) {
    vec3 dv = (viewMatrix * vec4(aDir.xyz, 0.0)).xyz;
    float l = length(dv.xy);
    if (l > 1e-4) ax = vec2(dv.y, -dv.x) / l;
    st = aDir.w;
  }
  mv.xy += (ax * position.x + vec2(-ax.y, ax.x) * position.y * st) * aPos.w;
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vCol = aCol;
}`;

const GLINT_FRAG = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  float a = texture2D(map, vUv).a * vCol.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol.rgb * a, a);
}`;

/** Lysende småting som svever og slukner: stjernegnister, glør. Ett tegnekall. */
export class Glints {
  readonly mesh: THREE.Mesh;
  private readonly live: LiveGlint[] = [];
  private readonly spare: LiveGlint[] = [];
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aCol: THREE.InstancedBufferAttribute;
  private readonly aRot: THREE.InstancedBufferAttribute;
  private readonly aDir: THREE.InstancedBufferAttribute;

  constructor(private readonly max: number, map: THREE.Texture | null) {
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
    this.aRot = attr('aRot', 1);
    this.aDir = attr('aDir', 4);
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map } },
      vertexShader: GLINT_VERT,
      fragmentShader: GLINT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.name = 'glints';
  }

  spawn(s: Glint): void {
    if (this.live.length >= this.max) return;
    const p = this.spare.pop() ?? ({ color: new THREE.Color() } as LiveGlint);
    const color = p.color;
    Object.assign(p, s);
    p.color = color.copy(s.color);
    p.gravity = s.gravity ?? 0;
    p.drag = s.drag ?? 0;
    p.spin = s.spin ?? 0;
    p.streak = s.streak ?? 0;
    p.rot = s.x * 7 + s.z * 3;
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
    const rot = this.aRot.array as Float32Array;
    const dir = this.aDir.array as Float32Array;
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
      dir[n * 4] = p.vx;
      dir[n * 4 + 1] = p.vy;
      dir[n * 4 + 2] = p.vz;
      dir[n * 4 + 3] = p.streak;
      // Blinker til, og krymper mens den slukner
      const o = n * 4;
      pos[o] = p.x;
      pos[o + 1] = p.y;
      pos[o + 2] = p.z;
      pos[o + 3] = p.size * Math.min(1, p.age / 0.04) * (1 - k * k * 0.7);
      col[o] = p.color.r;
      col[o + 1] = p.color.g;
      col[o + 2] = p.color.b;
      col[o + 3] = 1 - k * k;
      rot[n] = p.rot;
      n++;
    }
    this.geo.instanceCount = n;
    if (n > 0) {
      for (const a of [this.aPos, this.aCol, this.aRot, this.aDir]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const BASIC_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

/** En lysende kule: `core` i midten, `rim` i en tydelig stripe langs kanten (tegnet, ikke myk). */
export function orbMaterial(core: THREE.ColorRepresentation, rim: THREE.ColorRepresentation, edge = 0.45): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uCore: { value: new THREE.Color(core) }, uRim: { value: new THREE.Color(rim) }, uEdge: { value: edge } },
    vertexShader: BASIC_VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uCore;
      uniform vec3 uRim;
      uniform float uEdge;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(mix(uCore, uRim, smoothstep(uEdge, uEdge + 0.12, f)), 1.0);
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
  });
}

/** En gjennomsiktig kuppel som bare synes langs kanten (trykket i treffet). `uAlpha` styres utenfra. */
export function domeMaterial(color: THREE.ColorRepresentation): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 } },
    vertexShader: BASIC_VERT,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uAlpha;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        // En tydelig lys kant, og et svakt slør innenfor
        float a = (0.1 + 0.9 * smoothstep(0.55, 0.7, f)) * uAlpha;
        gl_FragColor = vec4(uColor * a, a);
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

/** En flat ring i xz-planet (ytterkant radius 1). `u` går rundt, `v` fra innerkant til ytterkant. */
export function waveGeometry(inner = 0.6, segments = 72): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const a = u * Math.PI * 2;
    pos.push(Math.cos(a) * inner, 0, Math.sin(a) * inner, Math.cos(a), 0, Math.sin(a));
    uv.push(u, 0, u, 1);
    if (i < segments) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Trykkbølge malt med pensel: bølget ytterkant, striper som slipper taket
 * hver for seg, og en mørkere kontur ytterst. `uT` (0–1) er hvor langt i
 * livet den er: stripene tynnes ut og ringen blir smalere mot slutten.
 * `uThin` større enn 0 gir en tynn, hel lysring med den bredden i stedet.
 */
export function waveMaterial(core: THREE.ColorRepresentation, edge: THREE.ColorRepresentation, seed = 1, additive = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uAlpha: { value: 1 }, uSeed: { value: seed }, uSpin: { value: 0 }, uThin: { value: 0 }, uCore: { value: new THREE.Color(core) }, uEdge: { value: new THREE.Color(edge) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uT;
      uniform float uAlpha;
      uniform float uSeed;
      uniform float uSpin;
      uniform float uThin;
      uniform vec3 uCore;
      uniform vec3 uEdge;
      varying vec2 vUv;
      float hash(float n) { return fract(sin(n * 91.7 + uSeed) * 43758.5453); }
      void main() {
        float u = fract(vUv.x + uSpin);
        float v = vUv.y;
        // Ytterkanten bølger som en håndtegnet strek
        float wob = 0.08 * sin(u * 6.2832 * 5.0 + uSeed) + 0.05 * sin(u * 6.2832 * 11.0 + uSeed * 2.3);
        float outer = 0.93 + wob * 0.6;
        // Penselen har hår: hver stripe rundt ringen er litt ulik, og de slipper taket etter tur
        float lane = floor(u * 46.0);
        float j = hash(lane);
        float innerEdge = mix(0.62, 0.9, uT) + (j - 0.5) * 0.16 + wob * 0.6;
        float a = step(innerEdge, v) * step(v, outer);
        a *= step(uT * 1.25 - 0.25, hash(lane * 3.7 + 1.0));
        // Tynn, hel strek (en lysring) i stedet for penselstriper
        if (uThin > 0.0) a = step(outer - uThin * (1.0 - uT * 0.7), v) * step(v, outer);
        if (a * uAlpha < 0.01) discard;
        vec3 col = mix(uCore, uEdge, step(outer - 0.05, v));
        gl_FragColor = vec4(col * a * uAlpha, a * uAlpha ${additive ? '* 0.0' : ''});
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
 * En hale langs −z (fra 0 til −1): `blades` flate bånd i kryss som smalner
 * mot enden. `u` går langs halen, `v` på tvers.
 */
export function tailGeometry(blades = 2, segments = 14, width = 0.5): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI;
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    const base = pos.length / 3;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const w = width * (1 - u) ** 0.8;
      pos.push(-cx * w, -cy * w, -u, cx * w, cy * w, -u);
      uv.push(u, 0, u, 1);
      if (i < segments) idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Halen bak et prosjektil: tre fargetrinn fra midten og ut (tegnet, ikke
 * myk overgang), tunger som pisker, og en ende som rives opp. `uTime`
 * driver bevegelsen, `uWave` hvor mye den slår.
 */
export function tailMaterial(core: THREE.ColorRepresentation, mid: THREE.ColorRepresentation, edge: THREE.ColorRepresentation, wave = 0.12, additive = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 1 }, uWave: { value: wave }, uCore: { value: new THREE.Color(core) }, uMid: { value: new THREE.Color(mid) }, uEdge: { value: new THREE.Color(edge) } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWave;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        // Pisker mer jo lenger bak
        float k = uv.x * uv.x;
        p.x += sin(uTime * 18.0 + uv.x * 9.0) * uWave * k;
        p.y += cos(uTime * 15.0 + uv.x * 7.0) * uWave * k;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uEdge;
      varying vec2 vUv;
      void main() {
        float u = vUv.x;
        float c = abs(vUv.y - 0.5) * 2.0;
        // Tunger langs kanten som vandrer bakover
        float lick = 0.16 * sin(u * 26.0 - uTime * 30.0) + 0.1 * sin(u * 57.0 - uTime * 44.0 + 1.3);
        float body = 1.0 - c - lick * (0.3 + u);
        float torn = step(u * u * 1.15, 0.55 + 0.45 * sin(vUv.y * 23.0 + uTime * 9.0) * sin(u * 31.0 - uTime * 25.0));
        float a = step(0.05, body) * torn * step(u, 0.985) * uAlpha;
        if (a < 0.01) discard;
        vec3 col = body > 0.62 - u * 0.3 ? uCore : body > 0.3 - u * 0.1 ? uMid : uEdge;
        gl_FragColor = vec4(col * a, a ${additive ? '* 0.0' : ''});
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

/** Støy i rommet (verdistøy i tre oktaver) til ild og energi som lever. */
const NOISE = /* glsl */ `
float hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p) {
  return noise3(p) * 0.55 + noise3(p * 2.1 + 3.7) * 0.3 + noise3(p * 4.3 + 9.1) * 0.15;
}`;

/**
 * En ildsky (eller et energismell) som lever: en kule som bulker ut av
 * støy, med farger i tydelige trinn fra glohet kjerne til mørk kant som
 * strømmer over flaten. `uBurn` (0–1) er hvor utbrent den er: fargene går
 * mot de kalde trinnene, og til slutt (`uErode` 0–1) rives skyen opp i
 * hull og forsvinner. `ramp` er seks farger fra varmest til kaldest.
 */
export function blazeMaterial(ramp: THREE.ColorRepresentation[], seed = 0, additive = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uBurn: { value: 0 }, uErode: { value: 0 }, uSeed: { value: seed }, uDisp: { value: 0.35 }, uRise: { value: 1.2 }, uRamp: { value: ramp.map((c) => new THREE.Color(c)) } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      uniform float uDisp;
      uniform float uRise;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      ${NOISE}
      void main() {
        vP = position;
        float n = fbm(position * 1.5 + vec3(uSeed, -uTime * uRise, uSeed * 1.3));
        vec3 p = position * (1.0 + uDisp * (n - 0.45) * 2.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      uniform float uBurn;
      uniform float uErode;
      uniform float uRise;
      uniform vec3 uRamp[6];
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      ${NOISE}
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float n = fbm(vP * 2.4 + vec3(uSeed, -uTime * uRise * 1.6, uSeed * 1.3));
        float fine = noise3(vP * 7.0 + vec3(0.0, -uTime * uRise * 2.4, uSeed));
        // Rives opp fra kanten og i hull der støyen er svak
        if (n * 0.75 + (1.0 - f) * 0.35 + fine * 0.1 < uErode * 1.15) discard;
        float heat = n * 0.8 + (1.0 - f) * 0.5 + fine * 0.12 - uBurn * 1.25 + 0.2;
        vec3 col = heat > 0.95 ? uRamp[0] : heat > 0.74 ? uRamp[1] : heat > 0.54 ? uRamp[2] : heat > 0.36 ? uRamp[3] : heat > 0.2 ? uRamp[4] : uRamp[5];
        gl_FragColor = vec4(col, ${additive ? '0.0' : '1.0'});
        #include <colorspace_fragment>
      }`,
    transparent: additive,
    depthWrite: !additive,
    blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
    blendSrc: THREE.OneFactor,
    blendDst: additive ? THREE.OneFactor : THREE.ZeroFactor,
    toneMapped: false,
  });
}

/** Kula ildskyene formes av (jevnt fordelte hjørner, så bulkene blir runde). */
export function blazeGeometry(detail = 4): THREE.BufferGeometry {
  return new THREE.IcosahedronGeometry(1, detail);
}

/**
 * En tegnet flamme: en kule der toppen (+y) dras ut i tunger som slikker
 * oppover. `uWild` (0–1) er hvor vill den er: 1 = høye, urolige tunger,
 * 0 = en tett, rund ball som virvler. Flere lag i ulike farger og
 * størrelser utenpå hverandre gir flammen dybde (rødt ytterst, gult innerst):
 * lagene skriver ikke dybde, så de indre tegnes oppå de ytre (`renderOrder`).
 */
export function flameMaterial(color: THREE.ColorRepresentation, edge: THREE.ColorRepresentation, seed = 0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uWild: { value: 1 }, uSeed: { value: seed }, uTall: { value: 1 }, uColor: { value: new THREE.Color(color) }, uEdge: { value: new THREE.Color(edge) } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWild;
      uniform float uSeed;
      uniform float uTall;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      void main() {
        vec3 p = position;
        vP = position;
        float up = max(0.0, p.y);
        float a = atan(p.z, p.x);
        // Tunger: noen retninger rundt toppen strekker seg høyere, og de vandrer
        float tongue = (0.55 + 0.45 * sin(a * 3.0 + uTime * 6.0 + uSeed)) * (0.6 + 0.4 * sin(a * 5.0 - uTime * 9.5 + uSeed * 1.7));
        float lick = up * up * (0.9 + 1.5 * tongue) * uTall;
        p.y += uWild * lick;
        p.xz *= 1.0 - uWild * 0.5 * up * up;
        // Flakker fra side til side, mest øverst
        p.x += uWild * 0.2 * up * sin(uTime * 8.3 + p.y * 3.5 + uSeed);
        p.z += uWild * 0.2 * up * cos(uTime * 7.1 + p.y * 3.1 + uSeed * 2.1);
        // Under kontroll: en tett ball med slør som virvler rundt
        p *= 1.0 + (1.0 - uWild) * 0.07 * sin(a * 4.0 + position.y * 6.0 - uTime * 13.0 + uSeed);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uEdge;
      uniform float uTime;
      uniform float uSeed;
      uniform float uWild;
      varying vec3 vN;
      varying vec3 vV;
      varying vec3 vP;
      ${NOISE}
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        // Ilden lever: flak av farge strømmer oppover, og kanten er revet opp
        float n = fbm(vP * 2.6 + vec3(uSeed, -uTime * (2.2 + uWild * 1.6), uSeed * 0.7));
        float g = f + (n - 0.5) * (0.55 + 0.35 * uWild);
        if (g > 0.92) discard;
        gl_FragColor = vec4(mix(uColor, uEdge, step(0.6, g)), 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

/** Kula flammelagene formes av. */
export function flameGeometry(): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, 20, 14);
}

export const FIRE_COLORS = {
  core: new THREE.Color('#fff7c8'),
  yellow: new THREE.Color('#ffd43b'),
  orange: new THREE.Color('#ff7b1a'),
  red: new THREE.Color('#d92b1a'),
  crimson: new THREE.Color('#7a1410'),
  smoke: new THREE.Color('#6e665f'),
  soot: new THREE.Color('#4d4642'),
  dark: new THREE.Color('#2b2523'),
};

/**
 * Flammelagene til en ildkule eller en flamme i hånden: rødt ytterst, så
 * oransje, gult og en hvitgul kjerne. Returnerer gruppa og materialene (for
 * `uTime`, `uWild`). `shared` = bruk disse materialene om igjen (flere like flammer).
 */
export function flameLayers(geo: THREE.BufferGeometry, seed = 0, shared?: THREE.ShaderMaterial[]): { group: THREE.Group; mats: THREE.ShaderMaterial[] } {
  const C = FIRE_COLORS;
  const spec: [color: THREE.Color, edge: THREE.Color, size: number, tall: number][] = [
    [C.red, C.crimson, 1, 1],
    [C.orange, C.red, 0.8, 0.86],
    [C.yellow, C.orange, 0.58, 0.7],
    [C.core, C.yellow, 0.36, 0.45],
  ];
  const group = new THREE.Group();
  const mats: THREE.ShaderMaterial[] = [];
  spec.forEach(([color, edge, size, tall], i) => {
    const mat = shared?.[i] ?? flameMaterial(color, edge, seed + i * 1.9);
    mat.uniforms.uTall!.value = tall;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.setScalar(size);
    mesh.renderOrder = 6 + i;
    mesh.frustumCulled = false;
    group.add(mesh);
    mats.push(mat);
  });
  return { group, mats };
}
