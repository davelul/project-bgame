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
  /**
   * Løvdottene tegnes som kopier av én firkant (se TreeLeaves): mye mindre
   * minne for en hel skog. Krever `billboard`, og gir færre og større dotter
   * på avstand, egne farger per tre og løv som brenner opp.
   */
  cards?: { atlas: number; palettes: PaintPalette[]; treeState: THREE.Texture; /** Løv som har mistet greina si og daler mot bakken (se TreeLeaves). */ falling?: boolean };
  /**
   * Fargene hentes fra fargen i hjørnene (eller per kopi) i stedet for fra
   * paletten: skygge, mellomtone, lys og høylys lages ut fra den. Brukes av
   * bakken, gresset og blomstene, så de glir over i hverandre og kan svis
   * av brannen ved å endre fargen.
   */
  fromColor?: boolean;
  /** Med `wind: 'grass'`: ikke mørkere nederst og ingen flekker (kronblader på blomster). */
  flatBlade?: boolean;
  /** Store, myke lyse og mørke flekker over bakken (0 = av). Gresset har dette alltid. */
  patches?: number;
  /** Bare i skyggematerialet til løvdotter: andel av dottene som kaster skygge (de blir tilsvarende større). */
  shadowKeep?: number;
  /** Penselstrøk regnet ut fra hvor flaten er i verden, i stedet for fra teksturen (stammer i spillet). */
  strokes3d?: boolean;
  /** Der fargen i hjørnene er lysere enn denne (kuttflater), vises hjørnefargen i stedet for barken. */
  cutRef?: string;
  /**
   * Mønsteret (strøk og mose) følger flaten i stedet for verden: hjørnene har
   * `aRest` (der de var da mønsteret ble «malt») og `aRestN`. Til løse biter
   * av et kuttet tre, så barken ikke flyter over biten mens den triller.
   */
  rest?: boolean;
  /**
   * Mønsteret (strøk og mose) regnes ut fra tingens egne koordinater, så det
   * følger med når tingen flytter seg (kasser, biter, figurer).
   */
  local?: boolean;
  /** Blankt: et hvitt glimt der sola speiler seg (slim, skall, øyne), 0 = av. */
  gloss?: number;
  /** Tynn lys kant mot lyset bak (figurer og monstre), 0 = av. */
  rim?: number;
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
  /** Hvor kameraet er (også når skyggene tegnes), så løvet kan tynnes ut på avstand. */
  uPaintEye: { value: new THREE.Vector3() },
  /** Løv: andel dotter (grafikkvalg), andel langt unna, og avstandene der uttynningen starter og er ferdig (m). */
  uLeafLod: { value: new THREE.Vector4(1, 0.32, 28, 95) },
  /** Der bakken brenner eller er svidd (FireGround): x, z, radius og hvor svidd (0–1). Gresset der er svart og kort. */
  uGrassBurn: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  /** Hvor mange av plassene over som er i bruk (0 = gresset slipper å regne på det). */
  uGrassBurnCount: { value: 0 },
  /** Gravity Crush: sonen på bakken (x, z, radius) og hvor sterkt gresset i den lyser fiolett (0–1). */
  uGrassGrav: { value: new THREE.Vector4(0, 0, 1, 0) },
  /**
   * Gravity Crush: hvor mye stråene i sonen strekker seg mot himmelen (0–1), hvor flatt de er
   * knust i krateret (0–1), og trykkbølgen som legger gresset flatt: radius (m) og styrke (0–1).
   */
  uGrassGravB: { value: new THREE.Vector4() },
};

const VERT_PARS = /* glsl */ `
  uniform float uTime;
  uniform vec3 uWind;
  #ifdef PAINT_BILLBOARD
    #ifdef PAINT_CARDS
      // Én firkant tegnes mange ganger: disse er per dott
      attribute vec3 aPos;
      attribute vec4 aNrm; // normal, fargepalett
      attribute vec4 aCardI; // størrelse, vridning, rute i bladarket, tre
      attribute vec4 aLeafI; // dybde, tilfeldig, svai, rang
      uniform sampler2D uTreeState;
      uniform vec3 uPaintEye;
      uniform vec4 uLeafLod;
      varying float vPaintPal;
      varying float vPaintBurn;
      #ifdef PAINT_FALL
        attribute vec2 aFall; // bakken under dotten, og hvor lenge den venter før den slipper
        uniform float uFall;
        uniform vec4 uPull; // w > 0: løvet suges mot xyz. w < 0: det blåses bort fra xyz. w = 0: det daler

      #endif
    #else
      attribute vec4 aCard;
      attribute vec3 aLeaf;
    #endif
    vec4 pCard;
    vec3 pLeaf;
  #endif
  #ifdef PAINT_GRASS
    attribute vec3 aBlade;
    varying float vBladeY;
    varying vec2 vPatch;
    varying float vPaintGust;
    varying float vGrassBurn;
    varying float vGrassGlow;
    uniform vec3 uPaintEye;
    uniform vec4 uGrassBurn[8];
    uniform int uGrassBurnCount;
    uniform vec4 uGrassGrav;
    uniform vec4 uGrassGravB;
  #endif
  varying float vPaintDepth;
  varying float vPaintRand;
  varying vec3 vPaintWorld;
  #ifdef PAINT_REST
    attribute vec3 aRest;
    attribute vec3 aRestN;
    varying vec3 vPaintRestN;
  #endif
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
  #ifdef PAINT_BILLBOARD
    #ifdef PAINT_CARDS
      pCard = vec4(position.xy, aCardI.x, aCardI.y);
      pLeaf = vec3(aLeafI.x, aLeafI.y, aLeafI.z * 1.3);
      transformed = aPos;
      vPaintPal = aNrm.w * 127.0;
      #ifdef USE_MAP
        vMapUv = (vec2(mod(aCardI.z, PAINT_ATLAS), floor(aCardI.z / PAINT_ATLAS)) + uv) / PAINT_ATLAS;
      #endif
      {
        // Langt unna tegnes færre, men større dotter: krona ser like full ut
        float dist = distance(aPos, uPaintEye);
        float keep = mix(1.0, uLeafLod.y, smoothstep(uLeafLod.z, uLeafLod.w, dist)) * uLeafLod.x;
        #ifdef PAINT_SHADOW_KEEP
          keep *= PAINT_SHADOW_KEEP;
        #endif
        pCard.z *= (1.0 - smoothstep(keep - 0.05, keep + 0.02, aLeafI.w)) / sqrt(max(keep, 0.12));
        // Løvet på et tre som brenner krymper bort, litt i utakt
        float burn = texelFetch(uTreeState, ivec2(int(aCardI.w + 0.5), 0), 0).r;
        vPaintBurn = burn;
        pCard.z *= 1.0 - smoothstep(0.25, 0.9, burn + (aLeafI.y - 0.5) * 0.3);
      }
      #ifdef PAINT_FALL
      {
        float ground = aFall.x + 0.08;
        if (uPull.w > 0.5) {
          // Sugd opp (Eclipse): dotten rives løs, virvler rundt og forsvinner inn i punktet
          float ft = max(uFall - aFall.y * 0.7, 0.0);
          float k = clamp(ft / 1.5, 0.0, 1.0);
          k = k * k * (3.0 - 2.0 * k);
          float kk = k * k;
          vec3 rel = aPos - uPull.xyz;
          float ang = kk * (2.0 + aLeafI.y * 3.0);
          float ca = cos(ang);
          float sa = sin(ang);
          rel.xz = vec2(ca * rel.x - sa * rel.z, sa * rel.x + ca * rel.z);
          transformed = uPull.xyz + rel * (1.0 - kk);
          transformed.y += sin(k * 3.14159) * (2.0 + aLeafI.y * 5.0);
          pCard.w += ft * (aLeafI.y - 0.5) * 11.0;
          pCard.z *= 1.0 - smoothstep(0.82, 1.0, kk);
          pLeaf.z *= 1.0 - min(ft * 2.0, 1.0);
        } else if (uPull.w < -0.5) {
          // Blåst av gårde av sjokkbølgen: rett ut fra smellet, så daler det ned langt borte
          float ft = max(uFall - aFall.y * 0.12, 0.0);
          vec2 away = aPos.xz - uPull.xz;
          away /= max(length(away), 1e-3);
          float sp = 30.0 + aLeafI.y * 34.0;
          float far = sp * (1.0 - exp(-ft * 1.1)) / 1.1;
          transformed.xz = aPos.xz + away * far + vec2(sin(ft * 5.0 + aLeafI.y * 40.0), cos(ft * 4.3 + aLeafI.y * 23.0)) * 0.6 * min(ft, 1.0);
          transformed.y = max(ground, aPos.y + (3.0 + aLeafI.y * 9.0) * ft - 3.2 * ft * ft);
          pCard.w += ft * (aLeafI.y - 0.5) * 16.0;
          pCard.z *= 1.0 - smoothstep(2.4, 3.6, ft);
          pLeaf.z *= 1.0 - min(ft * 3.0, 1.0);
        } else {
        // Dotten slipper taket, daler og flagrer ned, og blir liggende litt før den visner bort
        float h = max(aPos.y - ground, 0.0);
        float landAt = (-1.4 + sqrt(1.96 + 6.4 * h)) / 3.2;
        float ft = min(max(uFall - aFall.y, 0.0), landAt);
        transformed.y = aPos.y - (ft * 1.4 + ft * ft * 1.6);
        float drift = min(ft, 1.4);
        transformed.x += sin(ft * 2.4 + aLeafI.y * 40.0) * 0.55 * drift + uWind.x * uWind.z * ft * 0.7;
        transformed.z += cos(ft * 2.1 + aLeafI.y * 23.0) * 0.55 * drift + uWind.y * uWind.z * ft * 0.7;
        pCard.w += ft * (aLeafI.y - 0.5) * 7.0;
        pCard.z *= mix(1.0, 0.7, min(ft, 1.0)) * (1.0 - smoothstep(5.0, 7.0, uFall));
        pLeaf.z *= 1.0 - min(ft * 2.0, 1.0);
        }
      }
      #endif
    #else
      pCard = aCard;
      pLeaf = aLeaf;
    #endif
  #endif
  {
    vec4 paintWp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      paintWp = instanceMatrix * paintWp;
    #endif
    paintWp = modelMatrix * paintWp;
    #ifdef PAINT_BILLBOARD
      vPaintDepth = pLeaf.x;
      vPaintRand = pLeaf.y;
      #ifdef PAINT_WIND_LEAF
        float g = paintGust(paintWp.xz, pLeaf.y);
        float sway = uWind.z * pLeaf.z;
        paintOffset.xz = uWind.xy * g * sway * 0.22;
        paintOffset.y = sin(uTime * 3.1 + pLeaf.y * 40.0) * sway * 0.04;
      #endif
    #endif
    #ifdef PAINT_GRASS
      vBladeY = aBlade.x;
      vPaintRand = aBlade.y;
      #ifdef USE_INSTANCING
      {
        // Langt unna tegnes færre tuster (se Grass.cull), så hver tust er bredere der
        float gd = distance(instanceMatrix[3].xyz, uPaintEye);
        transformed.xz *= 1.0 + smoothstep(22.0, 85.0, gd) * 1.3;
      }
      #endif
      vPatch = paintWp.xz;
      // Brennende bakke: gresset svis svart og brenner ned, med en ujevn kant
      vGrassBurn = 0.0;
      for (int bi = 0; bi < 8; bi++) {
        if (bi >= uGrassBurnCount) break;
        vec4 fb = uGrassBurn[bi];
        float fd = distance(paintWp.xz, fb.xy) / max(fb.z, 0.01) + (aBlade.y - 0.5) * 0.12;
        vGrassBurn = max(vGrassBurn, fb.w * (1.0 - smoothstep(0.84, 0.98, fd)));
      }
      transformed.y *= 1.0 - 0.68 * vGrassBurn;
      float g = paintGust(paintWp.xz, aBlade.y) * 0.5 + 0.35;
      vPaintGust = g;
      float bend = aBlade.x * aBlade.x * aBlade.z * uWind.z;
      vGrassGlow = 0.0;
      vec2 gravPush = vec2(0.0);
      float gravDown = 0.0;
      if (uGrassGrav.w + uGrassGravB.x + uGrassGravB.y + uGrassGravB.w > 0.001) {
        // Gravity Crush: gresset i sonen lyser nedenfra og strekker seg vektløst mot himmelen,
        // knuses flatt i krateret, og legges ned av trykkbølgen som farer utover
        vec2 gd = paintWp.xz - uGrassGrav.xy;
        float gl = max(length(gd), 1e-3);
        float gr = gl / max(uGrassGrav.z, 0.01) + (aBlade.y - 0.5) * 0.05;
        float inside = 1.0 - smoothstep(0.94, 1.03, gr);
        float rim = exp(-pow((gr - 1.0) / 0.05, 2.0)) + 0.5 * exp(-pow((gr - 0.64) / 0.03, 2.0));
        vGrassGlow = uGrassGrav.w * (inside * (0.3 + 0.25 * gr) + rim);
        float lift = uGrassGravB.x * inside;
        transformed.y *= 1.0 + lift * (0.3 + 0.5 * aBlade.y);
        transformed.xz *= 1.0 - lift * 0.35 * aBlade.x;
        bend *= 1.0 - lift * 0.85;
        paintOffset.x += sin(uTime * 9.0 + aBlade.y * 50.0) * lift * aBlade.x * 0.012;
        float press = uGrassGravB.y * (1.0 - smoothstep(0.82, 1.0, gr + (aBlade.y - 0.5) * 0.2));
        transformed.y *= 1.0 - 0.93 * press;
        float sd = gl - uGrassGravB.z;
        float band = uGrassGravB.w * (sd < 0.0 ? exp(sd / 2.6) : exp(-sd * sd / 0.9)) * (1.0 - press);
        gravPush = gd / gl * band * aBlade.x * aBlade.x * (0.22 + 0.2 * aBlade.y);
        gravDown = band * aBlade.x * 0.16;
        transformed.y *= 1.0 - 0.55 * band;
      }
      paintOffset.xz = uWind.xy * g * bend * 1.4 + gravPush;
      paintOffset.y = -abs(g) * bend * 0.35 - gravDown;
    #endif
    vPaintWorld = paintWp.xyz;
    #ifdef PAINT_LOCAL
      vPaintWorld = transformed;
    #endif
    #ifdef PAINT_REST
      vPaintWorld = aRest;
      vPaintRestN = aRestN;
    #endif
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
    float rot = pCard.w + sin(uTime * 1.7 + pLeaf.y * 30.0) * 0.06 * uWind.z;
    float cs = cos(rot);
    float sn = sin(rot);
    vec2 corner = vec2(pCard.x * cs - pCard.y * sn, pCard.x * sn + pCard.y * cs);
    mvPosition.xy += corner * pCard.z;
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
  uniform float uPaintChar;
  uniform vec3 uPaintRef;
  #ifdef PAINT_CARDS
    uniform vec3 uPalettes[PAINT_PALETTES * 4];
    varying float vPaintPal;
    varying float vPaintBurn;
  #endif
  varying float vPaintDepth;
  varying float vPaintRand;
  varying vec3 vPaintWorld;
  #ifdef PAINT_REST
    varying vec3 vPaintRestN;
  #endif
  #ifdef PAINT_GRASS
    varying float vBladeY;
    varying vec2 vPatch;
    varying float vPaintGust;
    varying float vGrassBurn;
    varying float vGrassGlow;
  #endif
  uniform float uTime;
  uniform vec3 uWind;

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
  #ifdef PAINT_GRASS
    tone += (vPaintRand - 0.5) * 0.34;
  #else
    tone += (vPaintRand - 0.5) * 0.16;
  #endif
  #ifdef PAINT_STROKES3D
    // Lange strøk oppover stammen, regnet ut fra hvor flaten er
    float strokeN = paintNoise(vec2((vPaintWorld.x + vPaintWorld.z) * 7.0, vPaintWorld.y * 1.1)) * 0.6
                  + paintNoise(vec2((vPaintWorld.x - vPaintWorld.z) * 13.0, vPaintWorld.y * 2.3)) * 0.4;
    tone += (strokeN - 0.5) * uPaintParams.w;
  #else
    tone += (paintTex.r - 0.5) * uPaintParams.w;
  #endif

  #ifdef PAINT_PATCHES
    tone += (paintNoise(vPaintWorld.xz * 0.09) * 0.6 + paintNoise(vPaintWorld.xz * 0.31) * 0.4 - 0.5) * PAINT_PATCHES;
  #endif
  #if defined(PAINT_GRASS) && !defined(PAINT_FLAT_BLADE)
    // Mørkt nede ved rota, lyst i tuppen, og store flekker i enga
    float patchN = paintNoise(vPatch * 0.09) * 0.6 + paintNoise(vPatch * 0.31) * 0.4;
    tone = tone * mix(0.34, 1.0, vBladeY * vBladeY) + (patchN - 0.5) * 0.4;
    // Lyse bølger som ruller over enga når vinden tar tak i tuppene
    tone += max(vPaintGust - 0.3, 0.0) * 0.3 * vBladeY * uWind.z;
  #endif
  #if defined(PAINT_GRASS) || defined(PAINT_PATCHES)
  {
    // Skyggene av skyene driver sakte over bakken og gresset
    vec2 cp = vPaintWorld.xz * 0.021 - uWind.xy * uTime * 0.035;
    float cloud = paintNoise(cp) * 0.65 + paintNoise(cp * 2.3 + 7.0) * 0.35;
    tone *= mix(0.74, 1.0, smoothstep(0.34, 0.62, cloud));
  }
  #endif

  // Sola skinner gjennom når vi ser mot lyset
  vec3 paintView = normalize(vViewPosition);
  float back = pow(max(dot(-paintView, paintSunDir), 0.0), 3.0);
  tone += back * uPaintParams.z * mix(0.45, 1.0, paintLit) * vPaintDepth;
  tone *= uPaintExtra.y;
  #ifdef PAINT_RIM
    // En tynn lys kant rundt figuren, så den skiller seg fra bakgrunnen
    tone += pow(1.0 - max(dot(paintNormal, paintView), 0.0), 3.0) * PAINT_RIM * mix(0.35, 1.0, paintLit);
  #endif

  float s = uPaintParams.y;
  #ifdef PAINT_CARDS
    int paintPi = int(vPaintPal + 0.5) * 4;
    vec3 palShadow = uPalettes[paintPi];
    vec3 palMid = uPalettes[paintPi + 1];
    vec3 palLight = uPalettes[paintPi + 2];
    vec3 palHigh = uPalettes[paintPi + 3];
  #elif defined(PAINT_FROM_COLOR)
    // Paletten lages av fargen på flaten: kjølige skygger, varme høylys
    vec3 palLight = paintTex.rgb;
    vec3 palShadow = palLight * vec3(0.36, 0.5, 0.58);
    vec3 palMid = palLight * vec3(0.7, 0.8, 0.74);
    vec3 palHigh = min(palLight * vec3(1.2, 1.18, 0.95) + vec3(0.05, 0.06, 0.0), vec3(1.0));
  #else
    vec3 palShadow = uPaintShadow;
    vec3 palMid = uPaintMid;
    vec3 palLight = uPaintLight;
    vec3 palHigh = uPaintHigh;
  #endif
  vec3 col = mix(palShadow * 0.84, palShadow, smoothstep(0.07, 0.15, tone));
  col = mix(col, palMid, smoothstep(0.26 - s, 0.26 + s, tone));
  col = mix(col, palLight, smoothstep(0.6 - s, 0.6 + s, tone));
  col = mix(col, palHigh, smoothstep(0.92 - s, 0.92 + s, tone));

  float cutK = 0.0;
  #ifdef PAINT_CUTREF
    // Kuttflater (lysere hjørnefarge enn barken) viser treverket inni
    cutK = smoothstep(0.03, 0.1, dot(paintTex.rgb - uPaintRef, vec3(0.3333)));
    col = mix(col, paintTex.rgb * (0.55 + tone * 0.7), cutK);
  #endif

  #ifdef PAINT_MOSS
    // Mose legger seg der flaten vender opp, i ujevne flekker
    vec3 worldN = normalize((vec4(paintNormal, 0.0) * viewMatrix).xyz);
    #ifdef PAINT_REST
      worldN = normalize(vPaintRestN);
    #endif
    float mossN = paintNoise(vPaintWorld.xz * 1.7 + vPaintWorld.y * 0.9) * 0.6 + paintNoise(vPaintWorld.xy * 4.0) * 0.4;
    float moss = smoothstep(0.45, 0.6, worldN.y * 0.5 + mossN * 0.6) * uPaintExtra.x;
    // Ferskt treverk i en kuttflate har ingen mose
    col = mix(col, uPaintMoss * (0.55 + tone * 0.75), moss * (1.0 - cutK));
  #endif

  // Fargen på dagslyset: sol der det er lyst, himmel der det er skygge
  vec3 sunTint = paintSunCol / uSunRef;
  vec3 ambTint = reflectedLight.indirectDiffuse * PI / uAmbRef;
  vec3 tint = mix(ambTint, sunTint, clamp(tone * 1.2, 0.0, 1.0) * paintLit);
  // Brent: svart og sotete
  col = mix(col, vec3(0.085, 0.075, 0.07) * (0.55 + tone * 0.9), uPaintChar);
  #ifdef PAINT_GRASS
    // Svidd av den brennende bakken
    col = mix(col, vec3(0.085, 0.07, 0.06) * (0.6 + tone * 0.8), min(1.0, vGrassBurn * 1.2));
  #endif
  vec3 outgoingLight = col * tint + palMid * paintExtra * 0.6 + totalEmissiveRadiance;
  #ifdef PAINT_GRASS
  {
    // Gravity Crush: gresset i sonen får et fiolett skjær, sterkest i tuppene
    float gg = clamp(vGrassGlow, 0.0, 1.6);
    float gl = dot(outgoingLight, vec3(0.3, 0.55, 0.15));
    outgoingLight = mix(outgoingLight, vec3(0.47, 0.32, 0.88) * (0.35 + 0.9 * gl), min(gg, 1.0) * 0.6);
    outgoingLight += vec3(0.5, 0.3, 0.95) * gg * 0.22 * vBladeY * vBladeY;
  }
  #endif
  #ifdef PAINT_GLOSS
  {
    // Et tydelig, malt glimt med skarp kant, og litt mykt lys rundt
    vec3 halfDir = normalize(paintSunDir + paintView);
    float spec = pow(max(dot(paintNormal, halfDir), 0.0), 48.0);
    outgoingLight += sunTint * (smoothstep(0.3, 0.5, spec) * 0.85 + spec * 0.25) * PAINT_GLOSS * mix(0.25, 1.0, paintLit);
  }
  #endif
  #ifdef PAINT_CARDS
  {
    // Løv som brenner: gulner, gløder og svartner før det er borte
    float b = vPaintBurn;
    vec3 scorched = mix(vec3(0.62, 0.36, 0.1), vec3(0.1, 0.07, 0.05), smoothstep(0.25, 0.7, b));
    outgoingLight = mix(outgoingLight, scorched * tint, smoothstep(0.02, 0.3, b));
    outgoingLight += vec3(1.0, 0.36, 0.06) * smoothstep(0.1, 0.4, b) * (1.0 - smoothstep(0.5, 0.9, b)) * (0.35 + vPaintRand * 0.9);
  }
  #endif
`;

function patchVertex(shader: { vertexShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n#ifdef PAINT_CARDS\n  objectNormal = aNrm.xyz;\n#endif`)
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
  if (o.cards) {
    d.PAINT_CARDS = '';
    d.PAINT_ATLAS = `${o.cards.atlas}.0`;
    d.PAINT_PALETTES = String(o.cards.palettes.length);
    if (o.cards.falling) d.PAINT_FALL = '';
  }
  if (o.strokes3d) d.PAINT_STROKES3D = '';
  if (o.shadowKeep) d.PAINT_SHADOW_KEEP = o.shadowKeep.toFixed(3);
  if (o.fromColor) d.PAINT_FROM_COLOR = '';
  if (o.flatBlade) d.PAINT_FLAT_BLADE = '';
  if (o.patches) d.PAINT_PATCHES = o.patches.toFixed(3);
  if (o.cutRef) d.PAINT_CUTREF = '';
  if (o.rest) d.PAINT_REST = '';
  if (o.local) d.PAINT_LOCAL = '';
  if (o.rim) d.PAINT_RIM = o.rim.toFixed(3);
  if (o.gloss) d.PAINT_GLOSS = o.gloss.toFixed(3);
  return d;
}

function cardUniforms(o: PaintOptions): Record<string, THREE.IUniform> {
  if (!o.cards) return {};
  const flat: THREE.Color[] = [];
  for (const p of o.cards.palettes) flat.push(new THREE.Color(p.shadow), new THREE.Color(p.mid), new THREE.Color(p.light), new THREE.Color(p.highlight));
  return { uPalettes: { value: flat }, uTreeState: { value: o.cards.treeState } };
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
    /** 0 = frisk, 1 = svidd svart (trær som har brent). */
    uPaintChar: { value: 0 },
    uPaintRef: { value: new THREE.Color(o.cutRef ?? '#000000') },
    /** Sekunder siden løvet slapp taket (bare løv som daler). */
    uFall: { value: 0 },
    /** Løv som suges mot (w = 1) eller blåses bort fra (w = -1) et punkt, i stedet for å dale (w = 0). */
    uPull: { value: new THREE.Vector4() },
    ...cardUniforms(o),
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
  mat.customProgramCacheKey = () => `paint-${Object.entries(d).join('-')}`;
  return mat;
}

const NO_PALETTE: PaintPalette = { shadow: '#000000', mid: '#000000', light: '#000000', highlight: '#000000' };

/**
 * Ensfarget malt materiale: skygge, mellomtone og høylys lages av `color`
 * (eller fargen i hjørnene). `color`, `emissive` og `emissiveIntensity` kan
 * endres etterpå som på et vanlig materiale.
 */
export function solidPaint(color: THREE.ColorRepresentation, o: Partial<PaintOptions> = {}, params: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
  return paintedMaterial({ palette: NO_PALETTE, fromColor: true, local: true, wrap: 0.4, soft: 0.06, shade: 0.42, ...o }, { color, ...params });
}

/** Skyggen til noe som er malt med `billboard` eller vind, så skyggen får samme form som det du ser. */
export function paintedDepthMaterial(o: PaintOptions, params: THREE.MeshDepthMaterialParameters = {}): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, ...params });
  const d = defines(o);
  mat.defines = { ...(mat.defines ?? {}), ...d };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, paintUniforms, cardUniforms(o));
    patchVertex(shader);
  };
  mat.customProgramCacheKey = () => `paint-depth-${Object.entries(d).join('-')}`;
  return mat;
}
