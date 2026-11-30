/**
 * Malt vann: bekken, fossen og dammen. Grønnblått vann som er lyst på
 * grunna og dypere i midten, med lange, lyse strømlinjer, skum langs
 * bredden og der det renner bratt, og himmelen som speiler seg når du ser
 * flatt utover. Alt regnes ut i skyggeleggeren, uten bilder.
 */
import * as THREE from 'three';
import { createRng } from '../../core/random';

/** Felles for alt vann: tiden, sola og lyset akkurat nå (settes hvert bilde, se main.ts og WeatherFx). */
export const waterUniforms = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.6, 0.7, 0.4).normalize() },
  /** Fargen på dagslyset (1,1,1 = klar dag). Kveld og uvær farger vannet. */
  uLight: { value: new THREE.Color(1, 1, 1) },
  /** Fargen på himmelen som speiler seg. */
  uSky: { value: new THREE.Color(0.62, 0.84, 0.95) },
  /** Hvor sterkt sola glitrer (0 når det er overskyet). */
  uGlitter: { value: 1 },
};

const COMMON = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

const VERT = /* glsl */ `
  attribute float aDepth;
  attribute float aSlope;
  varying vec2 vUv;
  varying float vDepth;
  varying float vSlope;
  varying vec3 vWorld;
  varying vec3 vView;
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vDepth = aDepth;
    vSlope = aSlope;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vView = cameraPosition - wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG_HEAD = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uLight;
  uniform vec3 uSky;
  uniform float uGlitter;
  varying vec2 vUv;
  varying float vDepth;
  varying float vSlope;
  varying vec3 vWorld;
  varying vec3 vView;
  #include <common>
  #include <fog_pars_fragment>
  ${COMMON}
  const vec3 SHALLOW = vec3(0.50, 0.80, 0.70);
  const vec3 MID = vec3(0.18, 0.60, 0.62);
  const vec3 DEEP = vec3(0.07, 0.38, 0.47);
  const vec3 FOAM = vec3(0.97, 1.0, 0.99);
`;

/**
 * Rennende vann. `uv.x` = meter ut fra midten, `uv.y` = meter nedover
 * bekken. `aDepth` = hvor dypt vannet er, `aSlope` = hvor bratt det renner.
 */
const STREAM_FRAG = /* glsl */ `
  ${FRAG_HEAD}
  uniform vec4 uImpact; // der fossen treffer (xyz) og hvor kraftig (w)
  uniform float uFlow;
  void main() {
    float depth = vDepth;
    float across = vUv.x;
    float along = vUv.y;
    float rapid = smoothstep(0.22, 0.6, vSlope);
    float t = uTime * uFlow * (1.0 + rapid * 1.6);

    vec3 col = mix(SHALLOW, MID, smoothstep(0.06, 0.4, depth));
    col = mix(col, DEEP, smoothstep(0.45, 1.1, depth));

    // Himmelen speiler seg mer jo flatere du ser på vannet
    vec3 view = normalize(vView);
    float fres = pow(1.0 - clamp(view.y, 0.0, 1.0), 3.0);
    col = mix(col, uSky, fres * 0.55);

    // Strømlinjer: lange penselstrøk som driver med vannet, raskest der det er dypt
    float speed = mix(0.55, 1.0, smoothstep(0.0, 0.3, depth));
    vec2 p = vec2(across * 1.5, along * 0.3 - t * speed);
    float lines = noise(p * vec2(1.6, 1.0)) * 0.6 + noise(p * vec2(4.0, 2.2) + 9.0) * 0.4;
    col = mix(col, vec3(0.80, 0.95, 0.94), smoothstep(0.63, 0.67, lines) * 0.6);
    col = mix(col, DEEP * 0.9, smoothstep(0.34, 0.3, lines) * 0.3);
    col *= uLight;

    // Solglitter
    vec3 refl = reflect(-view, normalize(vec3((noise(p * 6.0) - 0.5) * 0.5, 1.0, (noise(p * 6.0 + 4.0) - 0.5) * 0.5)));
    col += vec3(1.0, 0.97, 0.85) * step(0.985, dot(refl, uSunDir)) * 0.9 * uGlitter;

    // Skum langs bredden
    float edge = noise(vec2(along * 1.3 - t * 0.5, across * 2.0)) * 0.09 + noise(vec2(along * 4.0 - t, across * 5.0)) * 0.04;
    float foam = smoothstep(0.035 + edge * 0.6, 0.0 + edge * 0.3, depth);

    // Hvitt, stripete skum der vannet renner bratt
    float white = noise(vec2(across * 5.0, along * 1.1 - t * 1.4)) * 0.6 + noise(vec2(across * 11.0, along * 2.3 - t * 2.2)) * 0.4;
    foam = max(foam, rapid * smoothstep(0.32, 0.5, white));

    // Ringer og skum der fossen treffer kulpen
    float dist = length(vWorld.xz - uImpact.xz);
    float wob = noise(vWorld.xz * 1.4 + uTime * 0.3);
    float rings = smoothstep(0.55, 0.75, sin(dist * 2.6 - uTime * 3.2 + wob * 3.0) * 0.5 + 0.5) * smoothstep(7.0, 1.5, dist) * 0.6;
    float churn = smoothstep(2.4 + wob * 1.2, 0.9, dist);
    foam = max(foam, max(rings, churn) * uImpact.w);

    col = mix(col, FOAM * mix(vec3(1.0), uLight, 0.7), foam);
    float alpha = max(mix(0.62, 0.94, smoothstep(0.0, 0.45, depth)), foam) * smoothstep(-0.03, 0.02, depth);
    gl_FragColor = vec4(col, alpha);
    #include <fog_fragment>
  }
`;

/** Stille vann (dammen): rolige krusninger, speiling og en tynn, lys kant mot land. */
const STILL_FRAG = /* glsl */ `
  ${FRAG_HEAD}
  void main() {
    float depth = vDepth;
    vec3 col = mix(SHALLOW, MID, smoothstep(0.05, 0.5, depth));
    col = mix(col, DEEP, smoothstep(0.5, 1.4, depth));

    // Rolige krusninger: myke, buede strøk som sakte flytter på seg
    vec2 q = vWorld.xz;
    float wave = noise(q * vec2(0.9, 2.6) + vec2(uTime * 0.12, uTime * 0.05)) * 0.6 + noise(q * vec2(2.2, 5.5) - vec2(uTime * 0.08, 0.0) + 5.0) * 0.4;

    vec3 view = normalize(vView);
    float fres = pow(1.0 - clamp(view.y, 0.0, 1.0), 2.6);
    col = mix(col, uSky, fres * 0.55 + smoothstep(0.6, 0.7, wave) * 0.12);
    col = mix(col, DEEP * 0.85, smoothstep(0.36, 0.3, wave) * 0.22);
    col *= uLight;

    vec3 refl = reflect(-view, normalize(vec3((noise(q * 5.0 + uTime * 0.4) - 0.5) * 0.4, 1.0, (noise(q * 5.0 + 4.0 - uTime * 0.3) - 0.5) * 0.4)));
    col += vec3(1.0, 0.97, 0.85) * step(0.99, dot(refl, uSunDir)) * 0.8 * uGlitter;

    // En tynn, lys kant der vannet møter land
    float edge = noise(q * 3.0 + uTime * 0.15) * 0.035;
    float foam = smoothstep(0.045 + edge, 0.01 + edge, depth) * 0.75;
    col = mix(col, FOAM * mix(vec3(1.0), uLight, 0.7), foam);
    float alpha = max(mix(0.6, 0.93, smoothstep(0.0, 0.6, depth)), foam) * smoothstep(-0.03, 0.02, depth);
    gl_FragColor = vec4(col, alpha);
    #include <fog_fragment>
  }
`;

/** Fossen: hvite og lyseblå striper som faller, med fillete kanter. `uv` = (på tvers 0–1, nedover 0–1). */
const FALL_FRAG = /* glsl */ `
  ${FRAG_HEAD}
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
    col *= mix(vec3(1.0), uLight, 0.85);
    float edge = min(u, 1.0 - u);
    float ragged = noise(vec2(u * 30.0, fall * 1.2)) * 0.09;
    float alpha = smoothstep(0.0, 0.05 + ragged, edge) * mix(0.9, 1.0, smoothstep(0.4, 0.6, streak));
    gl_FragColor = vec4(col, alpha);
    #include <fog_fragment>
  }
`;

function material(frag: string, extra: Record<string, THREE.IUniform> = {}): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...waterUniforms, ...extra },
    vertexShader: VERT,
    fragmentShader: frag,
    transparent: true,
    depthWrite: false,
    fog: true,
    side: THREE.DoubleSide,
  });
  return mat;
}

/** Rennende vann. `impact` = der en foss treffer (ringer og skum), `flow` = hvor fort det renner. */
export function streamMaterial(flow = 1, impact?: THREE.Vector3): THREE.ShaderMaterial {
  return material(STREAM_FRAG, {
    uFlow: { value: flow },
    uImpact: { value: impact ? new THREE.Vector4(impact.x, impact.y, impact.z, 1) : new THREE.Vector4(0, 0, 0, 0) },
  });
}

export function stillMaterial(): THREE.ShaderMaterial {
  return material(STILL_FRAG);
}

export function fallMaterial(): THREE.ShaderMaterial {
  return material(FALL_FRAG);
}

/** Ett tverrsnitt av et vannbånd. */
export interface RibbonRow {
  x: number;
  y: number;
  z: number;
  /** Retningen vannet renner (trenger ikke ha lengde 1). */
  dx: number;
  dz: number;
  /** Halve bredden (m). */
  half: number;
  /** Meter nedover fra starten. */
  along: number;
  /** Hvor bratt det renner her (fall per meter). */
  slope: number;
}

/**
 * Et bånd av vann langs en rekke tverrsnitt. `groundAt` gir bakkehøyden,
 * så hvert hjørne vet hvor dypt vannet er der (til farge, skum og kant).
 */
export function ribbon(rows: RibbonRow[], cols: number, groundAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const depth: number[] = [];
  const slope: number[] = [];
  const idx: number[] = [];
  for (const r of rows) {
    const l = Math.hypot(r.dx, r.dz) || 1;
    const sx = r.dz / l;
    const sz = -r.dx / l;
    for (let c = 0; c <= cols; c++) {
      const a = (c / cols - 0.5) * 2 * r.half;
      const x = r.x + sx * a;
      const z = r.z + sz * a;
      pos.push(x, r.y, z);
      uv.push(a, r.along);
      depth.push(r.y - groundAt(x, z));
      slope.push(r.slope);
    }
  }
  const row = cols + 1;
  for (let i = 0; i < rows.length - 1; i++) {
    for (let c = 0; c < cols; c++) {
      const a = i * row + c;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
  geo.setAttribute('aSlope', new THREE.Float32BufferAttribute(slope, 1));
  geo.setIndex(idx);
  return geo;
}

/**
 * Selve fallet: en bue fra kanten (`top`) ut og ned til `reach` meter
 * bortenfor, `drop` meter lavere. `dir` = retningen vannet renner.
 */
export function fallRibbon(top: THREE.Vector3, dir: THREE.Vector2, reach: number, drop: number, half: number): THREE.BufferGeometry {
  const rows = 18;
  const cols = 8;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const d = dir.clone().normalize();
  const sx = d.y;
  const sz = -d.x;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const out = -0.4 + (reach + 0.4) * t;
    const y = top.y - drop * t * t;
    const h = half * (1 + t * 0.25);
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      // Litt buet, som en vannstråle
      const bulge = Math.cos((u - 0.5) * Math.PI) * 0.35;
      const a = (u - 0.5) * 2 * h;
      pos.push(top.x + d.x * (out + bulge) + sx * a, y, top.z + d.y * (out + bulge) + sz * a);
      uv.push(u, t);
    }
  }
  const row = cols + 1;
  for (let i = 0; i < rows; i++) {
    for (let c = 0; c < cols; c++) {
      const a = i * row + c;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  }
  const n = pos.length / 3;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1));
  geo.setAttribute('aSlope', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  geo.setIndex(idx);
  return geo;
}

/** Vannsprut: myke, hvite skyer som stiger opp der fossen treffer, og tynnes ut. */
export function createMist(impact: THREE.Vector3, dir: THREE.Vector2): THREE.Points {
  const count = 60;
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
  geo.boundingSphere = new THREE.Sphere(impact.clone(), 8);
  const d = dir.clone().normalize();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: waterUniforms.uTime, uLight: waterUniforms.uLight, uScale: { value: 800 }, uDir: { value: d } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uScale;
      uniform vec2 uDir;
      varying float vAlpha;
      void main() {
        float life = fract(uTime * (0.22 + aSeed.x * 0.2) + aSeed.y);
        float a = aSeed.z * 6.2831;
        float r = (0.4 + aSeed.w * 1.6) * (0.35 + life);
        vec3 p = position + vec3(cos(a) * r, life * (1.0 + aSeed.x * 2.2), sin(a) * r);
        p.xz += uDir * life * 0.9;
        vAlpha = smoothstep(0.0, 0.15, life) * (1.0 - life) * 0.42;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (1.2 + life * 2.6 + aSeed.w) * uScale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(mix(vec3(1.0), uLight, 0.7), smoothstep(1.0, 0.25, d) * vAlpha);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'mist';
  return points;
}

/** Størrelsen på spruten følger skjermen (kalles når vinduet endrer størrelse eller hvert bilde). */
export function setMistScale(mist: THREE.Points, viewportHeight: number, fovDeg: number): void {
  (mist.material as THREE.ShaderMaterial).uniforms.uScale!.value = viewportHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
}
