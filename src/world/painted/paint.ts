import * as THREE from 'three';

/**
 * «Malt» lys: i stedet for jevn, realistisk skyggelegging deles lyset i noen
 * få fargetoner (skygge, mellomtone, lys, høylys), som i en håndmalt
 * bakgrunn. Bygger på Three sitt vanlige materiale, så skygger, tåke og
 * lysene fra magien virker som før.
 *
 * Kan også gjøre hver firkant om til en «pensel-dott» som alltid vender mot
 * kameraet (løv), og la ting svaie i vinden.
 */
export interface PaintPalette {
  /** Fargen i skyggen. */
  shadow: string;
  /** Mellomtonen. */
  mid: string;
  /** Der sola treffer. */
  light: string;
  /** De aller lyseste flekkene. */
  highlight: string;
}

export interface PaintOptions {
  palette: PaintPalette;
  /** Hvor mykt lyset bøyer seg rundt formen (0 = hard kant, 1 = helt rundt). */
  wrap?: number;
  /** Hvor myk overgangen mellom fargetonene er. */
  soft?: number;
  /** Firkantene vender mot kameraet (løvdotter). Krever `aCard` og `aLeaf`. */
  billboard?: boolean;
  /** Sola lyser gjennom (løv og gress sett mot lyset). */
  translucency?: number;
  /** Svaier i vinden: 'leaf' = hele kronen, 'grass' = strå som bøyer seg fra rota. */
  wind?: 'leaf' | 'grass';
  /** Bruker teksturens lyshet til å lage ujevne penselstrøk (0 = av). */
  strokes?: number;
  /** Mose på oversiden (stammer og stein): farge og styrke. */
  moss?: { color: string; amount: number };
  /** Gjør alt litt mørkere (kjernen inne i løvklasene). */
  toneScale?: number;
  /** Hvor mørkt det blir i skyggen (0 = helt mørkt, 1 = ingen skygge). Standard 0.36. */
  shade?: number;
  /** Bredden på teksturen i piksler. Med `billboard` glir bladene over i hele, myke flekker på avstand. */
  mapSize?: number;
  /** Lyset regnes rett opp fra bakken i stedet for fra flaten (gress). */
  upNormal?: boolean;
}

/** Felles klokke og vind for alt som er malt, så alt svaier i takt. */
export const paintUniforms = {
  uTime: { value: 0 },
  /** Vindretning (x, z) og styrke 0–1. */
  uWind: { value: new THREE.Vector3(0.8, 0.6, 0.5) },
  /** Sollysets styrke på en vanlig dag. Brukes til å finne ut hvor mye som er skygge. */
  uSunRef: { value: 2.6 },
  /** Himmellysets styrke på en vanlig dag. */
  uAmbRef: { value: 1.0 },
};

const VERT_PARS = /* glsl */ `
  uniform float uTime;
  uniform vec3 uWind;
  #ifdef PAINT_BILLBOARD
    attribute vec4 aCard;
    attribute vec3 aLeaf;
  #endif
  #ifdef PAINT_GRASS
    attribute vec3 aBlade;
    varying float vBladeY;
    varying vec2 vPatch;
  #endif
  varying float vPaintDepth;
  varying float vPaintRand;
  varying vec3 vPaintWorld;
  vec3 paintOffset;

  // To bølger oppå hverandre: store, rolige kast og små, raske blaff
  float paintGust(vec2 p, float phase) {
    float along = dot(p, uWind.xy);
    float big = sin(along * 0.16 - uTime * 1.1 + sin(p.x * 0.07 + p.y * 0.05) * 2.0);
    float small = sin(along * 0.9 - uTime * 2.6 + phase * 6.2831);
    return big * 0.7 + small * 0.3;
  }
`;

const VERT_BEGIN = /* glsl */ `
  vPaintDepth = 1.0;
  vPaintRand = 0.5;
  paintOffset = vec3(0.0);
  {
    vec4 paintWp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      paintWp = instanceMatrix * paintWp;
    #endif
    paintWp = modelMatrix * paintWp;
    #ifdef PAINT_BILLBOARD
      vPaintDepth = aLeaf.x;
      vPaintRand = aLeaf.y;
      #ifdef PAINT_WIND_LEAF
        float g = paintGust(paintWp.xz, aLeaf.y);
        float sway = uWind.z * aLeaf.z;
        paintOffset.xz = uWind.xy * g * sway * 0.22;
        paintOffset.y = sin(uTime * 3.1 + aLeaf.y * 40.0) * sway * 0.04;
      #endif
    #endif
    #ifdef PAINT_GRASS
      vBladeY = aBlade.x;
      vPaintRand = aBlade.y;
      vPatch = paintWp.xz;
      float g = paintGust(paintWp.xz, aBlade.y) * 0.5 + 0.35;
      float bend = aBlade.x * aBlade.x * aBlade.z * uWind.z;
      paintOffset.xz = uWind.xy * g * bend * 1.4;
      paintOffset.y = -abs(g) * bend * 0.35;
    #endif
    vPaintWorld = paintWp.xyz;
  }
`;

const VERT_PROJECT = /* glsl */ `
  vec4 mvPosition = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    mvPosition = batchingMatrix * mvPosition;
  #endif
  #ifdef USE_INSTANCING
    mvPosition = instanceMatrix * mvPosition;
  #endif
  mvPosition = modelViewMatrix * mvPosition;
  mvPosition.xyz += (viewMatrix * vec4(paintOffset, 0.0)).xyz;
  #ifdef PAINT_BILLBOARD
  {
    // Firkanten brettes ut mot kameraet, litt vridd, og «puster» svakt i vinden
    float rot = aCard.w + sin(uTime * 1.7 + aLeaf.y * 30.0) * 0.06 * uWind.z;
    float cs = cos(rot);
    float sn = sin(rot);
    vec2 corner = vec2(aCard.x * cs - aCard.y * sn, aCard.x * sn + aCard.y * cs);
    mvPosition.xy += corner * aCard.z;
  }
  #endif
  gl_Position = projectionMatrix * mvPosition;
`;

const FRAG_PARS = /* glsl */ `
  uniform vec3 uPaintShadow;
  uniform vec3 uPaintMid;
  uniform vec3 uPaintLight;
  uniform vec3 uPaintHigh;
  uniform vec3 uPaintMoss;
  uniform vec4 uPaintParams; // wrap, soft, translucency, strokes
  uniform vec3 uPaintExtra; // moss, toneScale, shade
  uniform float uPaintMapSize;
  uniform float uSunRef;
  uniform float uAmbRef;
  varying float vPaintDepth;
  varying float vPaintRand;
  varying vec3 vPaintWorld;
  #ifdef PAINT_GRASS
    varying float vBladeY;
    varying vec2 vPatch;
  #endif

  float paintHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float paintNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(paintHash(i), paintHash(i + vec2(1.0, 0.0)), f.x), mix(paintHash(i + vec2(0.0, 1.0)), paintHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

/**
 * Når et blad blir mindre enn et par piksler på skjermen, flimrer det. Da
 * bytter vi gradvis til det hele omrisset av klasen (grønn kanal), så krona
 * blir rolige, malte flekker på avstand og enkeltblader på nært hold.
 */
const FRAG_AFTER_MAP = /* glsl */ `
  float paintFar = 0.0;
  #if defined(PAINT_BILLBOARD) && defined(USE_MAP)
  {
    float texelsPerPixel = max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * uPaintMapSize;
    paintFar = smoothstep(6.0, 16.0, texelsPerPixel);
    diffuseColor.a = mix(diffuseColor.a, diffuseColor.g, paintFar);
  }
  #endif
`;

/** Rett før lyset regnes ut: husk den ekte flaten, og pek normalen mot sola så vi får ren skygge ut. */
const FRAG_BEFORE_LIGHTS = /* glsl */ `
  vec4 paintTex = diffuseColor;
  #ifdef PAINT_BILLBOARD
    paintTex.r = mix(paintTex.r, 0.5, paintFar);
  #endif
  diffuseColor.rgb = vec3(1.0);
  vec3 paintNormal = normal;
  #ifdef PAINT_UP_NORMAL
    paintNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  #endif
  vec3 paintSunDir = vec3(0.0, 1.0, 0.0);
  vec3 paintSunCol = vec3(1.0);
  #if NUM_DIR_LIGHTS > 0
    paintSunDir = directionalLights[0].direction;
    paintSunCol = directionalLights[0].color;
    normal = paintSunDir;
  #endif
`;

const FRAG_OUT = /* glsl */ `
  vec3 paintDirect = reflectedLight.directDiffuse * PI;
  float paintSunLum = max(dot(paintSunCol, vec3(0.3333)), 0.001);
  // 0 = i skygge, 1 = i sol
  float paintLit = clamp(dot(paintDirect, vec3(0.3333)) / paintSunLum, 0.0, 1.0);
  // Lys fra magi og flammer kommer i tillegg
  vec3 paintExtra = max(paintDirect - paintSunCol, vec3(0.0));

  float wrap = uPaintParams.x;
  float ndl = dot(paintNormal, paintSunDir);
  float tone = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  tone *= mix(uPaintExtra.z, 1.0, paintLit);
  tone *= mix(0.45, 1.0, vPaintDepth);

  // Ujevne penselstrøk: litt tilfeldig lyshet per dott og fra teksturen
  tone += (vPaintRand - 0.5) * 0.16;
  tone += (paintTex.r - 0.5) * uPaintParams.w;

  #ifdef PAINT_GRASS
    // Mørkt nede ved rota, lyst i tuppen, og store flekker i enga
    float patchN = paintNoise(vPatch * 0.09) * 0.6 + paintNoise(vPatch * 0.31) * 0.4;
    tone = tone * mix(0.55, 1.0, vBladeY) + (patchN - 0.5) * 0.34;
  #endif

  // Sola skinner gjennom når vi ser mot lyset
  vec3 paintView = normalize(vViewPosition);
  float back = pow(max(dot(-paintView, paintSunDir), 0.0), 3.0);
  tone += back * uPaintParams.z * mix(0.45, 1.0, paintLit) * vPaintDepth;
  tone *= uPaintExtra.y;

  float s = uPaintParams.y;
  vec3 col = mix(uPaintShadow * 0.84, uPaintShadow, smoothstep(0.07, 0.15, tone));
  col = mix(col, uPaintMid, smoothstep(0.26 - s, 0.26 + s, tone));
  col = mix(col, uPaintLight, smoothstep(0.6 - s, 0.6 + s, tone));
  col = mix(col, uPaintHigh, smoothstep(0.92 - s, 0.92 + s, tone));

  #ifdef PAINT_MOSS
    // Mose legger seg der flaten vender opp, i ujevne flekker
    vec3 worldN = normalize((vec4(paintNormal, 0.0) * viewMatrix).xyz);
    float mossN = paintNoise(vPaintWorld.xz * 1.7 + vPaintWorld.y * 0.9) * 0.6 + paintNoise(vPaintWorld.xy * 4.0) * 0.4;
    float moss = smoothstep(0.45, 0.6, worldN.y * 0.5 + mossN * 0.6) * uPaintExtra.x;
    col = mix(col, uPaintMoss * (0.55 + tone * 0.75), moss);
  #endif

  // Fargen på dagslyset: sol der det er lyst, himmel der det er skygge
  vec3 sunTint = paintSunCol / uSunRef;
  vec3 ambTint = reflectedLight.indirectDiffuse * PI / uAmbRef;
  vec3 tint = mix(ambTint, sunTint, clamp(tone * 1.2, 0.0, 1.0) * paintLit);
  vec3 outgoingLight = col * tint + uPaintMid * paintExtra * 0.6 + totalEmissiveRadiance;
`;

function patchVertex(shader: { vertexShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BEGIN}`)
    .replace('#include <project_vertex>', VERT_PROJECT);
}

function defines(o: PaintOptions): Record<string, string> {
  const d: Record<string, string> = {};
  if (o.billboard) d.PAINT_BILLBOARD = '';
  if (o.wind === 'leaf') d.PAINT_WIND_LEAF = '';
  if (o.wind === 'grass') d.PAINT_GRASS = '';
  if (o.moss) d.PAINT_MOSS = '';
  if (o.upNormal) d.PAINT_UP_NORMAL = '';
  return d;
}

/** Lager et malt materiale. `map` brukes til form (gjennomsiktighet) og penselstrøk. */
export function paintedMaterial(o: PaintOptions, params: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial(params);
  const d = defines(o);
  mat.defines = { ...(mat.defines ?? {}), ...d };
  const u = {
    uPaintShadow: { value: new THREE.Color(o.palette.shadow) },
    uPaintMid: { value: new THREE.Color(o.palette.mid) },
    uPaintLight: { value: new THREE.Color(o.palette.light) },
    uPaintHigh: { value: new THREE.Color(o.palette.highlight) },
    uPaintMoss: { value: new THREE.Color(o.moss?.color ?? '#000000') },
    uPaintParams: { value: new THREE.Vector4(o.wrap ?? 0.5, o.soft ?? 0.05, o.translucency ?? 0, o.strokes ?? 0) },
    uPaintMapSize: { value: o.mapSize ?? 1024 },
    uPaintExtra: { value: new THREE.Vector3(o.moss?.amount ?? 0, o.toneScale ?? 1, o.shade ?? 0.36) },
  };
  mat.userData.paint = u;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, paintUniforms, u);
    patchVertex(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${FRAG_AFTER_MAP}`)
      .replace('#include <lights_lambert_fragment>', `${FRAG_BEFORE_LIGHTS}\n#include <lights_lambert_fragment>`)
      .replace('vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;', FRAG_OUT);
  };
  mat.customProgramCacheKey = () => `paint-${Object.keys(d).join('-')}`;
  return mat;
}

/** Skyggen til noe som er malt med `billboard` eller vind, så skyggen får samme form som det du ser. */
export function paintedDepthMaterial(o: PaintOptions, params: THREE.MeshDepthMaterialParameters = {}): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, ...params });
  const d = defines(o);
  mat.defines = { ...(mat.defines ?? {}), ...d };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, paintUniforms);
    patchVertex(shader);
  };
  mat.customProgramCacheKey = () => `paint-depth-${Object.keys(d).join('-')}`;
  return mat;
}
