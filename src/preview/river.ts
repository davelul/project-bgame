/**
 * Landskapet i forhåndsvisningen: en fjellknaus med foss, en kulp, og en elv
 * som slynger seg forbi treet. Alt er laget i kode. Dette er et utkast for å
 * vise stilen: i spillet skal vannet følge den ekte bekken og tjernet.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range, valueNoise2D } from '../core/random';
import { paintedMaterial, type PaintPalette } from '../world/painted/paint';

const ROCK_PALETTE: PaintPalette = { shadow: '#474c5e', mid: '#777c88', light: '#aeada3', highlight: '#e4dfca' };

/** Hvor fossen kommer ut (x), hvor høyt platået er, og hvor kanten går (z). */
const FALL_X = -14;
const PLATEAU = 7.6;
const LIP_Z = -31.5;
const FALL_REACH = 3.9;

// --- Elveløpet ------------------------------------------------------------------
const curve = new THREE.CatmullRomCurve3(
  [[-14, -27.5], [-14, -21], [-10, -10], [-13.5, 2], [-8, 14], [-12.5, 28], [-6, 44], [-10, 70], [-8, 120]].map(([x, z]) => new THREE.Vector3(x, 0, z)),
);
const PATH = curve.getSpacedPoints(190);
const STEP = curve.getLength() / 190;

const smoothstep = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Halve bredden på elva `s` meter nedenfor fossen: bred kulp først, så smalere. */
const halfWidth = (s: number): number => 6.2 + (2.3 - 6.2) * smoothstep(5, 17, s);
/** Vannflaten synker sakte nedover elva. */
const waterLevel = (s: number): number => -0.3 - 0.004 * s;

/** Nærmeste punkt på elva: avstand dit og hvor langt nedover elva det er. */
function riverAt(x: number, z: number): { d: number; s: number } {
  let best = Infinity;
  let bi = 0;
  for (let i = 0; i < PATH.length; i++) {
    const p = PATH[i]!;
    const dx = p.x - x;
    const dz = p.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      bi = i;
    }
  }
  return { d: Math.sqrt(best), s: bi * STEP };
}

/** Høyden på bakken, med elveleie, kulp og platået fossen kommer fra. */
export function groundAt(x: number, z: number): number {
  const base = (valueNoise2D(x * 0.02, z * 0.02, 3) - 0.5) * 5 * Math.min(1, Math.hypot(x, z) / 40) + (valueNoise2D(x * 0.07, z * 0.07, 5) - 0.5) * 0.5;
  const { d, s } = riverAt(x, z);
  const hw = halfWidth(s);
  // Bakken flater ut mot elva, og selve løpet graves ned
  let y = base + (waterLevel(s) + 0.35 - base) * smoothstep(17, 6, d - hw * 0.5);
  y -= 1.2 * smoothstep(hw + 1.0, hw - 1.0, d);
  // Platået bak fossen
  const p = smoothstep(LIP_Z - 1.5, LIP_Z - 6, z) * smoothstep(44, 24, Math.abs(x - FALL_X));
  y += (PLATEAU + base * 0.15 - y) * p;
  // Bekken oppå platået
  y -= 0.9 * smoothstep(2.8, 1.1, Math.abs(x - FALL_X)) * smoothstep(LIP_Z - 3, LIP_Z - 6, z);
  return y;
}

/** Steder der det ikke skal vokse gress eller trær: i vannet og i fjellveggen. */
export function isBlocked(x: number, z: number, margin = 0): boolean {
  const { d, s } = riverAt(x, z);
  if (d < halfWidth(s) + 0.45 + margin) return true;
  if (z < LIP_Z + 4 + margin && z > LIP_Z - 9 - margin && Math.abs(x - FALL_X) < 27 + margin) return true;
  return z < LIP_Z && Math.abs(x - FALL_X) < 2.6 + margin;
}

// --- Stein ----------------------------------------------------------------------
/** En rund, ujevn kampestein med myke former. */
function rock(rng: () => number, r: number, squash: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 4);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g);
  const pos = g.getAttribute('position');
  const seed = Math.floor(rng() * 1000);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Store buler og små søkk, og litt flatere sider enn en kule
    const n = valueNoise2D(v.x * 1.3 + v.y * 0.7, v.z * 1.3 - v.y * 0.5, seed) * 0.5 + valueNoise2D(v.x * 3.1 - v.z, v.y * 3.1 + v.z, seed + 7) * 0.2;
    const k = 0.72 + n * 0.62;
    const box = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z));
    v.multiplyScalar(k * (0.82 + 0.18 / box));
    pos.setXYZ(i, v.x * r, v.y * r * squash, v.z * r);
  }
  g.computeVertexNormals();
  return g;
}

function createRocks(): THREE.Mesh {
  const rng = createRng(51);
  const parts: THREE.BufferGeometry[] = [];
  const put = (x: number, y: number, z: number, r: number, squash = 1) => {
    const g = rock(rng, r, squash);
    g.rotateY(rng() * Math.PI * 2);
    g.translate(x, y, z);
    parts.push(g);
  };
  // Fjellveggen: tre rader store steiner som overlapper, i en bue rundt kulpen
  for (let i = -8; i <= 8; i++) {
    const side = Math.abs(i) / 8;
    const bow = side * side * 5;
    const shrink = 1 - side * side * 0.55;
    for (let tier = 0; tier < 3; tier++) {
      const x = FALL_X + i * 2.7 + range(rng, -0.7, 0.7) + (tier === 1 ? 1.3 : 0);
      const r = range(rng, 3.0, 3.9) * shrink;
      const z = LIP_Z - 1.2 - tier * 1.5 + bow + range(rng, -0.5, 0.5);
      let y = (0.6 + tier * 2.7) * shrink;
      // Rett bak fossen ligger de øverste steinene lavere, så vannet renner over kanten
      if (tier === 2 && Math.abs(x - FALL_X) < 3.4) y = PLATEAU - 0.5 - r * 0.95;
      put(x, y, z, r, tier === 2 ? 0.98 : 1.1);
    }
  }
  // To steiner som holder vannet på plass ved kanten
  put(FALL_X - 3.6, PLATEAU - 0.3, LIP_Z - 1.6, 1.8, 0.9);
  put(FALL_X + 3.7, PLATEAU - 0.4, LIP_Z - 1.4, 2.0, 0.85);
  // Steiner rundt kulpen og nedover elva
  for (let i = 0; i < 46; i++) {
    const p = PATH[Math.floor(range(rng, 0, 0.62) * PATH.length)]!;
    const { s } = riverAt(p.x, p.z);
    const hw = halfWidth(s);
    const a = rng() * Math.PI * 2;
    // De fleste ligger i vannkanten, noen midt i strømmen
    const d = rng() < 0.72 ? hw + range(rng, -0.5, 0.9) : range(rng, 0, hw * 0.7);
    const x = p.x + Math.cos(a) * d;
    const z = p.z + Math.sin(a) * d;
    if (z < LIP_Z + 3.5) continue;
    const r = range(rng, 0.3, 1.05);
    put(x, groundAt(x, z) + r * 0.25, z, r, range(rng, 0.6, 0.85));
  }
  const geo = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(geo, paintedMaterial({ palette: ROCK_PALETTE, wrap: 0.45, soft: 0.07, shade: 0.45, moss: { color: '#5f9a3a', amount: 1 } }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'rocks';
  return mesh;
}

// --- Vann -----------------------------------------------------------------------
const WATER_COMMON = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

const WATER_VERT = /* glsl */ `
  attribute float aHalf;
  varying vec2 vUv;
  varying float vHalf;
  varying vec3 vWorld;
  varying vec3 vView;
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vHalf = aHalf;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vView = cameraPosition - wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

/** Elva: grønnblått vann som er lyst på grunna, med lange, lyse strømlinjer og skum langs bredden. */
const RIVER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uImpact;
  uniform float uFlow;
  varying vec2 vUv;
  varying float vHalf;
  varying vec3 vWorld;
  varying vec3 vView;
  #include <common>
  #include <fog_pars_fragment>
  ${WATER_COMMON}
  void main() {
    float across = (vUv.x - 0.5) * 2.0 * vHalf;
    float bank = vHalf - abs(across);
    float along = vUv.y;
    float t = uTime * uFlow;

    vec3 shallow = vec3(0.50, 0.80, 0.70);
    vec3 mid = vec3(0.18, 0.60, 0.62);
    vec3 deep = vec3(0.07, 0.38, 0.47);
    vec3 col = mix(shallow, mid, smoothstep(0.25, 1.3, bank));
    col = mix(col, deep, smoothstep(1.1, 3.0, bank));

    // Himmelen speiler seg mer jo flatere du ser på vannet
    vec3 view = normalize(vView);
    float fres = pow(1.0 - clamp(view.y, 0.0, 1.0), 3.0);
    col = mix(col, vec3(0.62, 0.84, 0.95), fres * 0.55);

    // Strømlinjer: lange penselstrøk som driver med vannet, raskest i midten
    float speed = mix(0.55, 1.0, smoothstep(0.0, 1.5, bank));
    vec2 p = vec2(across * 1.5, along * 0.3 - t * speed);
    float lines = noise(p * vec2(1.6, 1.0)) * 0.6 + noise(p * vec2(4.0, 2.2) + 9.0) * 0.4;
    col = mix(col, vec3(0.80, 0.95, 0.94), smoothstep(0.63, 0.67, lines) * 0.6);
    col = mix(col, deep * 0.9, smoothstep(0.34, 0.3, lines) * 0.3);

    // Solglitter
    vec3 refl = reflect(-view, normalize(vec3((noise(p * 6.0) - 0.5) * 0.5, 1.0, (noise(p * 6.0 + 4.0) - 0.5) * 0.5)));
    col += vec3(1.0, 0.97, 0.85) * step(0.985, dot(refl, uSunDir)) * 0.9;

    // Skum langs bredden
    float edge = noise(vec2(along * 1.3 - t * 0.5, across * 2.0)) * 0.3 + noise(vec2(along * 4.0 - t, across * 5.0)) * 0.12;
    float foam = smoothstep(0.12 + edge, 0.02 + edge * 0.5, bank);

    // Ringer og skum der fossen treffer kulpen
    float dist = length(vWorld.xz - uImpact.xz);
    float wob = noise(vWorld.xz * 1.4 + uTime * 0.3);
    float rings = smoothstep(0.55, 0.75, sin(dist * 2.6 - uTime * 3.2 + wob * 3.0) * 0.5 + 0.5) * smoothstep(9.0, 2.0, dist) * 0.6;
    float churn = smoothstep(3.6 + wob * 1.5, 1.4, dist);
    foam = max(foam, max(rings, churn));

    col = mix(col, vec3(0.97, 1.0, 0.99), foam);
    float alpha = max(mix(0.62, 0.94, smoothstep(0.0, 1.4, bank)), foam);
    gl_FragColor = vec4(col, alpha);
    #include <fog_fragment>
  }
`;

/** Fossen: hvite og lyseblå striper som faller, med fillete kanter. */
const FALL_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vHalf;
  varying vec3 vWorld;
  varying vec3 vView;
  #include <common>
  #include <fog_pars_fragment>
  ${WATER_COMMON}
  void main() {
    float u = vUv.x;
    float v = vUv.y;
    // Vannet faller fortere og fortere
    float fall = v * (1.0 + v * 0.8) * 3.2 - uTime * 2.4;
    float streak = noise(vec2(u * 16.0, fall * 0.9)) * 0.55 + noise(vec2(u * 38.0, fall * 1.7)) * 0.3 + noise(vec2(u * 6.0, fall * 0.4)) * 0.25;
    vec3 col = mix(vec3(0.50, 0.78, 0.88), vec3(0.80, 0.94, 0.97), smoothstep(0.38, 0.5, streak));
    col = mix(col, vec3(1.0), smoothstep(0.58, 0.66, streak));
    // Øverst er vannet glatt og grønnblått før det brytes opp
    col = mix(vec3(0.30, 0.68, 0.70), col, smoothstep(0.0, 0.16, v));
    // Hvitt skum nederst
    col = mix(col, vec3(1.0), smoothstep(0.82, 1.0, v));
    float edge = min(u, 1.0 - u);
    float ragged = noise(vec2(u * 30.0, fall * 1.2)) * 0.09;
    float alpha = smoothstep(0.0, 0.05 + ragged, edge) * mix(0.9, 1.0, smoothstep(0.4, 0.6, streak));
    gl_FragColor = vec4(col, alpha);
    #include <fog_fragment>
  }
`;

function waterMaterial(frag: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, uniforms]),
    vertexShader: WATER_VERT,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    fog: true,
    side: THREE.DoubleSide,
  });
}

/** Et bånd av vann langs en rekke punkter. `half` er halve bredden i hvert punkt. */
function ribbon(points: THREE.Vector3[], half: number[], lengthUv: boolean): THREE.BufferGeometry {
  const cols = 8;
  const pos: number[] = [];
  const uv: number[] = [];
  const halfAttr: number[] = [];
  const idx: number[] = [];
  const side = new THREE.Vector3();
  const dir = new THREE.Vector3();
  let along = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(points.length - 1, i + 1)]!;
    dir.subVectors(b, a);
    side.set(dir.z, 0, -dir.x).normalize();
    if (i > 0) along += points[i]!.distanceTo(points[i - 1]!);
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const p = points[i]!;
      pos.push(p.x + side.x * (u - 0.5) * 2 * half[i]!, p.y, p.z + side.z * (u - 0.5) * 2 * half[i]!);
      uv.push(u, lengthUv ? along : i / (points.length - 1));
      halfAttr.push(half[i]!);
    }
  }
  const row = cols + 1;
  for (let i = 0; i < points.length - 1; i++) {
    for (let c = 0; c < cols; c++) {
      const a = i * row + c;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aHalf', new THREE.Float32BufferAttribute(halfAttr, 1));
  geo.setIndex(idx);
  return geo;
}

/** Vannsprut: myke, hvite skyer som stiger opp der fossen treffer, og tynnes ut. */
function createMist(impact: THREE.Vector3): THREE.Points {
  const count = 70;
  const rng = createRng(5);
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos.set([impact.x, impact.y, impact.z], i * 3);
    seed.set([rng(), rng(), rng(), rng()], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 800 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uScale;
      varying float vAlpha;
      void main() {
        float life = fract(uTime * (0.22 + aSeed.x * 0.2) + aSeed.y);
        float a = aSeed.z * 6.2831;
        float r = (0.6 + aSeed.w * 2.4) * (0.35 + life);
        vec3 p = position + vec3(cos(a) * r * 1.3, life * (1.2 + aSeed.x * 2.6), sin(a) * r * 0.8 + life * 1.2);
        vAlpha = smoothstep(0.0, 0.15, life) * (1.0 - life) * 0.42;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (1.4 + life * 3.2 + aSeed.w) * uScale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(1.0), smoothstep(1.0, 0.25, d) * vAlpha);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.name = 'mist';
  return points;
}

export interface RiverScene {
  group: THREE.Group;
  update(dt: number, viewportHeight: number, fovDeg: number): void;
}

export function createRiver(sunDirection: THREE.Vector3): RiverScene {
  const group = new THREE.Group();
  group.add(createRocks());

  const impact = new THREE.Vector3(FALL_X, waterLevel(0), LIP_Z + FALL_REACH);
  const riverMat = waterMaterial(RIVER_FRAG, { uTime: { value: 0 }, uSunDir: { value: sunDirection.clone() }, uImpact: { value: impact }, uFlow: { value: 1 } });
  // Elva nedenfor fossen
  const pts = PATH.map((p, i) => new THREE.Vector3(p.x, waterLevel(i * STEP), p.z));
  const river = new THREE.Mesh(ribbon(pts, pts.map((_, i) => halfWidth(i * STEP) + 0.9), true), riverMat);
  river.renderOrder = 1;
  // Bekken oppå platået, frem til kanten
  const upper: THREE.Vector3[] = [];
  for (let z = -150; z <= LIP_Z + 0.01; z += (LIP_Z + 150) / 30) upper.push(new THREE.Vector3(FALL_X, PLATEAU - 0.28, z));
  const upperMat = riverMat.clone();
  upperMat.uniforms.uImpact!.value = new THREE.Vector3(0, 0, 9999);
  upperMat.uniforms.uFlow!.value = 1.5;
  const stream = new THREE.Mesh(ribbon(upper, upper.map(() => 2.5), true), upperMat);
  stream.renderOrder = 1;

  // Selve fallet: en bue fra kanten og ned i kulpen
  const fallPts: THREE.Vector3[] = [];
  const fallHalf: number[] = [];
  const top = PLATEAU - 0.28;
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    fallPts.push(new THREE.Vector3(FALL_X, top - (top - impact.y + 0.15) * t * t, LIP_Z - 0.4 + (FALL_REACH + 0.4) * t));
    fallHalf.push(2.2 + t * 0.5);
  }
  const fallGeo = ribbon(fallPts, fallHalf, false);
  // Båndet bygges flatt og reises opp her, siden fallet går nedover og ikke bortover
  {
    const p = fallGeo.getAttribute('position');
    const cols = 9;
    for (let i = 0; i < fallPts.length; i++) {
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        // Litt buet, som en vannstråle
        p.setXYZ(i * cols + c, FALL_X + (u - 0.5) * 2 * fallHalf[i]!, fallPts[i]!.y, fallPts[i]!.z + Math.cos((u - 0.5) * Math.PI) * 0.35);
      }
    }
  }
  const fallMat = waterMaterial(FALL_FRAG, { uTime: { value: 0 } });
  const fall = new THREE.Mesh(fallGeo, fallMat);
  fall.renderOrder = 2;

  const mist = createMist(impact);
  mist.renderOrder = 3;
  group.add(river, stream, fall, mist);
  group.name = 'river';

  let time = 0;
  return {
    group,
    update(dt, viewportHeight, fovDeg) {
      time += dt;
      riverMat.uniforms.uTime!.value = time;
      upperMat.uniforms.uTime!.value = time;
      fallMat.uniforms.uTime!.value = time;
      const m = mist.material as THREE.ShaderMaterial;
      m.uniforms.uTime!.value = time;
      m.uniforms.uScale!.value = viewportHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
    },
  };
}
