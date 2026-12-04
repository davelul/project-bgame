/**
 * Det du ser av Gravity Crush (se concept-art/spells/gravity-crush.jpg):
 *
 *   AIM         tynne fiolette lysringer med runer ligger på gresset der formelen vil treffe
 *   CAST        ringen blusser hvit-fiolett med en krans av gnister, og en søyle av dirrende
 *               luft reiser seg (som et glassrør av lys)
 *   WEIGHTLESS  stein, torv og gress stiger og tumler i søyla sammen med monstrene, lysstriper
 *               siver oppover, og tynne ringer svever øverst
 *   SLAM        loddrette lysstriper hamrer ned, bakken sprekker til et krater, slimet ligger
 *               igjen som blanke klatter, og en støvbølge farer utover
 *
 * Alt lys er additivt og drevet av støy (ingen tegneserie-skyer). Bøyingen av
 * lufta, rykket og blitsen tegnes i etterbehandlingen (render/PostFx `gravity`),
 * og gresset lyser og legges flatt av `paintUniforms.uGrassGrav`.
 */
import * as THREE from 'three';
import { ramp } from '../player/apprentice/build';
import { glowTexture, starTexture } from '../player/apprentice/textures';
import { boulder } from '../world/painted/boulder';
import { createRng } from '../core/random';
import { floatHeight, GRAVITY, GRAVITY_T, type GravityLook } from './gravityMath';
import { Glints } from './paintFx';

const C = {
  violet: new THREE.Color('#9d6bff'),
  lilac: new THREE.Color('#cdb4ff'),
  pale: new THREE.Color('#efe6ff'),
  cyan: new THREE.Color('#a8ecff'),
  pink: new THREE.Color('#ffb3ec'),
  white: new THREE.Color('#ffffff'),
  dust: new THREE.Color('#e6dcc6'),
  dustDark: new THREE.Color('#a39274'),
  earth: new THREE.Color('#6b5237'),
};
const SPARKS = [C.pale, C.lilac, C.violet, C.cyan, C.white];
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;

/** Hvor langt ut bakkeskiva rekker, i sone-radier (støvstripene farer forbi sonen). */
const REACH = 2.6;
/** Så høy er søyla (m). */
export const COLUMN_HEIGHT = 9.5;
/** Flater på bakken tegnes som om de lå så høyt over den (m), så gresset ikke skjuler dem. */
const PULL = 0.42;

const NOISE = /* glsl */ `
  float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float gNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float gFbm(vec2 p) {
    return gNoise(p) * 0.55 + gNoise(p * 2.13 + 5.1) * 0.3 + gNoise(p * 4.37 + 11.7) * 0.15;
  }
`;

/**
 * Flater på bakken trekkes mot kameraet langs synslinja, akkurat så langt at
 * de ligger `uPull` m over bakken i dybden. De står på samme sted i bildet,
 * men gresset (som er lavere enn det) skjuler dem ikke.
 */
const LIFT = /* glsl */ `
  uniform float uPull;
  vec4 liftToCamera(vec4 mv) {
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float len = length(mv.xyz);
    float steep = max(abs(dot(mv.xyz / len, up)), 0.05);
    mv.xyz *= 1.0 - min(uPull / steep, len * 0.6) / len;
    return mv;
  }
`;

/** Felles for flatene på bakken: `aP` er plassen i sonen (1 = kanten). */
const GROUND_VERT = /* glsl */ `
  attribute vec2 aP;
  varying vec2 vP;
  ${LIFT}
  void main() {
    vP = aP;
    gl_Position = projectionMatrix * liftToCamera(modelViewMatrix * vec4(position, 1.0));
  }
`;

const additive = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false } as const;
const premultiplied = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false } as const;

/** Sikteringen: tre tynne ringer, et bånd med runer, og levende lys inni. */
function sigilMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uRing: { value: 0 }, uFlare: { value: 0 }, uAim: { value: 1 }, uPull: { value: PULL } },
    vertexShader: GROUND_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uRing;
      uniform float uFlare;
      uniform float uAim;
      varying vec2 vP;
      ${NOISE}
      float seg(vec2 p, vec2 a, vec2 b) {
        vec2 pa = p - a;
        vec2 ba = b - a;
        return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
      }
      // Et tegn satt sammen av rette streker, forskjellig for hver plass i båndet
      float rune(vec2 g, float id) {
        vec2 p = vec2((g.x - 0.5) * 1.5 + 0.5, g.y);
        float d = 9.0;
        if (gHash(vec2(id, 1.0)) > 0.25) d = min(d, seg(p, vec2(0.2, 0.08), vec2(0.2, 0.92)));
        if (gHash(vec2(id, 2.0)) > 0.55) d = min(d, seg(p, vec2(0.8, 0.08), vec2(0.8, 0.92)));
        if (gHash(vec2(id, 3.0)) > 0.5) d = min(d, seg(p, vec2(0.2, 0.92), vec2(0.8, 0.6)));
        if (gHash(vec2(id, 4.0)) > 0.5) d = min(d, seg(p, vec2(0.2, 0.5), vec2(0.8, 0.2)));
        if (gHash(vec2(id, 5.0)) > 0.6) d = min(d, seg(p, vec2(0.2, 0.08), vec2(0.8, 0.5)));
        if (gHash(vec2(id, 6.0)) > 0.65) d = min(d, seg(p, vec2(0.5, 0.3), vec2(0.5, 0.92)));
        if (gHash(vec2(id, 7.0)) > 0.7) d = min(d, seg(p, vec2(0.2, 0.92), vec2(0.8, 0.92)));
        return smoothstep(0.075, 0.02, d);
      }
      void main() {
        float r = length(vP);
        if (r > 1.5) discard;
        float a = atan(vP.y, vP.x);
        float turn = a / 6.2831853 + 0.5;
        float px = fwidth(r) * 1.2;
        // Ringene: en tydelig ytterst, en tynn rett innenfor, og to lenger inn
        float l1 = smoothstep(0.011 + px, 0.0, abs(r - 1.0));
        float l2 = smoothstep(0.005 + px, 0.0, abs(r - 0.895));
        float l3 = smoothstep(0.006 + px, 0.0, abs(r - 0.64));
        float l4 = smoothstep(0.004 + px, 0.0, abs(r - 0.6)) * 0.5;
        float l5 = smoothstep(0.004 + px, 0.0, abs(r - 0.3)) * 0.4;
        // Ringene «tegnes» litt ujevnt, som lys som løper rundt
        float run = 0.72 + 0.28 * sin(a * 3.0 - uTime * 1.7) * sin(a * 7.0 + uTime * 0.9);
        float lines = (l1 + l2 * 0.75 + l3 * 0.85 + l4 + l5) * run;
        float halo = exp(-pow((r - 1.0) / 0.05, 2.0)) * 0.45 + exp(-pow((r - 0.64) / 0.035, 2.0)) * 0.16;
        // Runene: grupper på tre tegn i båndet mellom de to ytterste ringene, sakte rundt
        float cells = 54.0;
        float ca = fract(turn + uTime * 0.006) * cells;
        float id = floor(ca);
        float inBand = step(0.908, r) * step(r, 0.988);
        float glyph = rune(vec2(fract(ca), (r - 0.908) / 0.08), id) * inBand * step(mod(id, 6.0), 2.5);
        // Små merker mellom gruppene
        float tick = smoothstep(0.012, 0.0, abs(r - 0.948)) * smoothstep(0.22, 0.1, abs(fract(ca) - 0.5)) * step(3.5, mod(id, 6.0)) * step(mod(id, 6.0), 4.5);
        // Levende lys inni sonen: driver i ring, tettest ut mot kanten
        float inside = 1.0 - smoothstep(0.985, 1.0, r);
        float n = gFbm(vec2(a * 2.2 + uTime * 0.12, r * 5.0 - uTime * 0.35)) * 0.6 + gFbm(vP * 3.4 + vec2(uTime * 0.2, -uTime * 0.13)) * 0.4;
        float fill = inside * (0.07 + 0.2 * smoothstep(0.15, 1.0, r)) * (0.45 + 1.1 * n);
        // En tynn ring som trekker seg innover mens du sikter
        float sweepR = 1.0 - fract(uTime * 0.45);
        float sweep = smoothstep(0.02, 0.0, abs(r - sweepR)) * sweepR * 0.5 * uAim * inside;
        // Blusset: ringen blir hvit, gnister står som en krans ut fra den, og sonen flommer av lys
        float sp = gNoise(vec2(a * 22.0, 3.0 + floor(uTime * 14.0))) * gNoise(vec2(a * 61.0, 7.0));
        float spikes = pow(sp, 2.2) * exp(-abs(r - 1.0) / 0.2) * 5.0;
        float flood = inside * (0.3 + 0.7 * exp(-(1.0 - r) * 3.0)) + exp(-pow((r - 1.0) / 0.14, 2.0));
        vec3 violet = vec3(0.56, 0.36, 1.0);
        vec3 lilac = vec3(0.8, 0.7, 1.0);
        vec3 col = mix(violet, lilac, 0.55) * lines * 0.95 + violet * (halo * 0.8 + fill) + lilac * (glyph * 0.8 + tick * 0.6) + violet * sweep;
        col *= uRing * (0.9 + 0.1 * sin(uTime * 2.3));
        col += (vec3(0.95, 0.88, 1.0) * (l1 * 1.5 + spikes * 0.8) + vec3(0.6, 0.4, 1.0) * flood * 0.42) * uFlare * step(0.001, uRing);
        col *= 1.0 - smoothstep(1.25, 1.5, r);
        gl_FragColor = vec4(col, 1.0);
      }`,
    ...additive,
  });
}

/** Krateret: sprukken, bar jord med glød i sprekkene, og støvstriper som farer ut over gresset. */
function craterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCrater: { value: 0 },
      uEmber: { value: 0 },
      uDustR: { value: 0 },
      uDust: { value: 0 },
      uSeed: { value: 0 },
      uLight: { value: new THREE.Color(1, 1, 1) },
      uPull: { value: PULL * 0.8 },
    },
    vertexShader: GROUND_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCrater;
      uniform float uEmber;
      uniform float uDustR;
      uniform float uDust;
      uniform float uSeed;
      uniform vec3 uLight;
      varying vec2 vP;
      ${NOISE}
      // Avstand til nærmeste sprekk mellom steinflakene, og hvilket flak vi er på
      vec3 plates(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        float d1 = 9.0;
        float d2 = 9.0;
        float id = 0.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 o = vec2(float(x), float(y));
            vec2 c = o + vec2(gHash(i + o + uSeed), gHash(i + o + uSeed + 17.3)) * 0.8 + 0.1;
            float d = length(c - f);
            if (d < d1) { d2 = d1; d1 = d; id = gHash(i + o + 3.7); } else if (d < d2) d2 = d;
          }
        }
        return vec3(d2 - d1, id, d1);
      }
      void main() {
        float r = length(vP);
        float a = atan(vP.y, vP.x);
        vec2 dir = vP / max(r, 1e-4);
        // Kanten av krateret er revet og ujevn
        float edge = 0.93 + (gNoise(vec2(a * 5.0, uSeed)) - 0.5) * 0.14 + (gNoise(vec2(a * 17.0, uSeed + 4.0)) - 0.5) * 0.06;
        float inCrater = (1.0 - smoothstep(edge - 0.035, edge + 0.02, r)) * uCrater;
        // Flakene blir større ut mot kanten, og sprekkene stråler ut fra midten
        vec2 pp = vec2(a * 2.4, pow(r, 0.7) * 5.2);
        vec3 pl = plates(vP * 3.4 + dir * gNoise(vP * 2.0) * 0.3);
        vec3 pr = plates(pp);
        float crack = min(pl.x, pr.x * 1.3);
        float line = 1.0 - smoothstep(0.012, 0.07, crack);
        float grain = gFbm(vP * 9.0 + uSeed);
        vec3 earth = mix(vec3(0.34, 0.26, 0.18), vec3(0.6, 0.5, 0.37), pl.y * 0.6 + grain * 0.5);
        // Flakene heller litt hver sin vei: noen tar sola, andre ligger i skygge
        earth *= 0.82 + 0.3 * pl.y;
        earth = mix(earth, vec3(0.12, 0.085, 0.07), line * 0.9);
        // Skåla: mørkere inn mot kanten på den ene siden, lysere på den andre
        earth *= 0.86 + 0.2 * smoothstep(1.0, 0.2, r) + 0.12 * dot(dir, vec2(0.7, 0.3)) * smoothstep(0.4, 1.0, r);
        earth *= uLight;
        // Gløden som sitter igjen i sprekkene, sterkest i midten og langs kanten
        float glow = line * uEmber * (0.35 + 0.65 * gNoise(vP * 4.0 + uTime * 0.6)) * (0.5 + 0.5 * exp(-r * 1.6) + 0.6 * exp(-pow((r - 0.9) / 0.12, 2.0)));
        vec3 col = earth * inCrater + vec3(0.72, 0.42, 1.0) * glow * inCrater * 1.3;
        float alpha = inCrater;
        // Løs jord kastet ut rundt kanten
        float spill = smoothstep(0.52, 0.8, gFbm(vec2(a * 9.0, r * 7.0) + uSeed)) * exp(-pow((r - edge - 0.06) / 0.1, 2.0)) * uCrater;
        col += vec3(0.4, 0.31, 0.22) * uLight * spill * (1.0 - alpha);
        alpha += spill * (1.0 - alpha);
        // Støvstripene: lyse streker som farer utover like over gresset, tettest rett bak fronten
        float behind = r - uDustR;
        float front = behind < 0.0 ? exp(behind * 2.2) : exp(-behind * behind / 0.01);
        float streak = pow(gNoise(vec2(a * 34.0 + uSeed, r * 1.6 - uTime * 3.0)), 2.0) * 0.8 + pow(gNoise(vec2(a * 90.0, r * 4.0 - uTime * 6.0)), 3.0) * 0.6;
        float dustA = uDust * front * (0.25 + streak) * smoothstep(0.75, 1.0, r) * 0.5;
        col = col * (1.0 - dustA) + vec3(0.9, 0.84, 0.7) * uLight * dustA;
        alpha = alpha + dustA * (1.0 - alpha);
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }`,
    ...premultiplied,
  });
}

/** Søyla: et rør av lys med klare kanter, myke lysbånd og tynne striper som strømmer opp eller ned. */
function columnMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uFlow: { value: 1 }, uStreaks: { value: 0 }, uHeight: { value: COLUMN_HEIGHT } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform float uFlow;
      uniform float uStreaks;
      uniform float uHeight;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      ${NOISE}
      void main() {
        float u = vUv.x;
        float v = vUv.y;
        float y = v * uHeight;
        float facing = abs(dot(normalize(vN), normalize(vV)));
        // Kanten av røret fanger lyset, som glass
        float rim = pow(1.0 - facing, 3.0);
        float flow = uTime * uFlow;
        // Brede, myke lysbånd som står i søyla
        float wide = gNoise(vec2(u * 26.0, y * 0.12 - flow * 0.25)) * gNoise(vec2(u * 9.0 + 4.0, 1.5));
        wide = smoothstep(0.18, 0.7, wide);
        // Smalere stråler, og hårfine striper med lyspunkter som vandrer
        float mid = pow(gNoise(vec2(u * 84.0, y * 0.25 - flow * 0.9)), 3.0);
        float cell = floor(u * 260.0);
        float h = gHash(vec2(cell, 9.0));
        float thin = step(0.8, h) * smoothstep(0.5, 0.05, abs(fract(u * 260.0) - 0.5));
        thin *= 0.25 + 0.75 * pow(gNoise(vec2(cell, y * (0.5 + h) - flow * (2.5 + 5.0 * h))), 2.0);
        float low = mix(1.0, 0.4, smoothstep(0.0, 0.7, v));
        float top = 1.0 - smoothstep(0.55, 1.0, v);
        float foot = exp(-y * 1.5);
        float a = (rim * 0.2 + wide * 0.2 + mid * 0.22 + thin * 0.3) * low * top + foot * 0.2;
        // I smellet tennes hele røret et øyeblikk
        a *= 1.0 + uStreaks * 0.6;
        vec3 violet = vec3(0.5, 0.3, 1.0);
        vec3 pale = vec3(0.82, 0.72, 1.0);
        vec3 col = mix(violet, pale, clamp(mid * 1.2 + thin + foot * 0.5, 0.0, 1.0));
        // Et svakt skjær av cyan og rosa i kanten, som i såpebobler
        col += vec3(0.08, 0.3, 0.4) * rim * (0.5 + 0.5 * sin(u * 31.0 + v * 5.0 + uTime * 0.7)) * 0.3;
        col += vec3(0.4, 0.1, 0.3) * rim * (0.5 + 0.5 * sin(u * 19.0 - v * 7.0 - uTime * 0.5)) * 0.2;
        gl_FragColor = vec4(col * a * uAlpha, 1.0);
      }`,
    side: THREE.DoubleSide,
    ...additive,
  });
}

/** En tynn lysring som svever i søyla, tegnet i buer som løper rundt. */
function haloMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uSeed: { value: seed } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform float uSeed;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        float across = abs(vUv.y - 0.5) * 2.0;
        float core = smoothstep(0.5, 0.0, across);
        float soft = (1.0 - across) * (1.0 - across);
        float arc = smoothstep(0.25, 0.7, gNoise(vec2(vUv.x * 9.0 - uTime * (0.5 + uSeed * 0.4), uSeed * 13.0)));
        float a = (core * (0.3 + 0.7 * arc) + soft * 0.2) * uAlpha * 0.8;
        gl_FragColor = vec4(mix(vec3(0.5, 0.3, 1.0), vec3(0.85, 0.76, 1.0), core * arc) * a, 1.0);
      }`,
    side: THREE.DoubleSide,
    ...additive,
  });
}

/** Lysstripene som hamrer ned i smellet: lange, loddrette og sylskarpe. */
function streakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uRadius: { value: GRAVITY.radius }, uHeight: { value: COLUMN_HEIGHT } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; // plass i sonen (x, z), takt, lengde
      attribute float aTint;
      uniform float uTime;
      uniform float uRadius;
      uniform float uHeight;
      varying vec2 vUv;
      varying float vTint;
      varying float vFade;
      void main() {
        vUv = uv;
        vTint = aTint;
        float period = 0.16 + aSeed.z * 0.2;
        float lt = fract(uTime / period + aSeed.z * 7.31);
        float len = 4.5 + aSeed.w * 8.0;
        float top = uHeight * 1.25;
        // Hodet faller fra over søyla og ned i bakken
        float head = top - lt * (top + len * 0.3);
        vec3 centre = (modelMatrix * vec4(aSeed.x * uRadius, 0.0, aSeed.y * uRadius, 1.0)).xyz;
        vec3 toCam = cameraPosition - centre;
        vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x));
        float width = 0.05 + 0.13 * aSeed.w * aSeed.w;
        float y = max(head + position.y * len, 0.0);
        vec3 wp = centre + right * position.x * width + vec3(0.0, y, 0.0);
        vFade = smoothstep(0.0, 0.08, lt) * (1.0 - smoothstep(0.82, 1.0, lt)) * (0.45 + 0.55 * fract(aSeed.z * 13.7 + floor(uTime / period) * 0.37));
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      varying vec2 vUv;
      varying float vTint;
      varying float vFade;
      void main() {
        float x = abs(vUv.x - 0.5) * 2.0;
        float core = smoothstep(0.35, 0.0, x);
        float soft = (1.0 - x) * (1.0 - x);
        // Lysest i hodet (nederst), med en lang hale oppover
        float along = pow(1.0 - vUv.y, 1.4) * smoothstep(0.0, 0.03, vUv.y);
        vec3 tint = vTint < 0.5 ? vec3(0.74, 0.6, 1.0) : vTint < 0.72 ? vec3(1.0, 0.72, 0.94) : vTint < 0.88 ? vec3(0.68, 0.93, 1.0) : vec3(1.0);
        vec3 col = mix(tint, vec3(1.0), core * 0.85);
        gl_FragColor = vec4(col * (core * 1.1 + soft * 0.4) * along * vFade * uAlpha, 1.0);
      }`,
    side: THREE.DoubleSide,
    ...additive,
  });
}

/** Lynet fra stavtuppen til ringen idet formelen kastes. */
function boltMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      uniform float uTime;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        float x = abs(vUv.y - 0.5) * 2.0;
        float core = smoothstep(0.22, 0.0, x);
        float soft = (1.0 - x) * (1.0 - x);
        float run = 0.6 + 0.4 * gNoise(vec2(vUv.x * 14.0 - uTime * 30.0, 2.0));
        float ends = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
        gl_FragColor = vec4((vec3(1.0, 0.97, 1.0) * core + vec3(0.62, 0.42, 1.0) * soft * 0.7) * run * ends * uAlpha, 1.0);
      }`,
    side: THREE.DoubleSide,
    ...additive,
  });
}

/** Slimklattene som ligger igjen i krateret: flate, blanke og takkete i kanten. */
function splatMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uPull: { value: PULL * 0.9 }, uLight: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: /* glsl */ `
      attribute vec4 aSplat; // x, y, z, størrelse
      attribute vec4 aLook; // farge, hvor synlig
      attribute float aSeed;
      varying vec2 vUv;
      varying vec4 vLook;
      varying float vSeed;
      ${LIFT}
      void main() {
        vUv = uv * 2.0 - 1.0;
        vLook = aLook;
        vSeed = aSeed;
        vec3 wp = aSplat.xyz + vec3(position.x, 0.0, position.y) * aSplat.w;
        gl_Position = projectionMatrix * liftToCamera(viewMatrix * vec4(wp, 1.0));
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uLight;
      varying vec2 vUv;
      varying vec4 vLook;
      varying float vSeed;
      ${NOISE}
      void main() {
        float r = length(vUv);
        float a = atan(vUv.y, vUv.x);
        // Klatten: en ujevn dam med armer som spruter ut, og løse dråper rundt
        float arms = pow(gNoise(vec2(a * 2.6 + vSeed * 9.0, vSeed * 3.0)), 1.6) * 0.5 + gNoise(vec2(a * 7.0, vSeed * 5.0)) * 0.14;
        float body = 0.36 + arms;
        float drops = smoothstep(0.62, 0.8, gNoise(vUv * 6.5 + vSeed * 20.0)) * step(r, 0.95) * step(body, r);
        float inside = smoothstep(body, body - 0.05, r);
        float m = max(inside, drops);
        if (m < 0.02) discard;
        float rimK = inside * smoothstep(body - 0.18, body - 0.02, r);
        vec3 base = vLook.rgb;
        vec3 col = base * (0.78 + 0.3 * gNoise(vUv * 3.0 + vSeed)) * uLight;
        col = mix(col, base * 0.5 * uLight, rimK * 0.7);
        // Blankt: lyse glimt som på vått slim, og et svakt lys innenfra
        float gl = smoothstep(0.72, 0.86, gNoise(vUv * 4.2 + vSeed * 7.0 + 3.0)) * inside * (1.0 - rimK);
        col += vec3(1.0) * gl * 0.55 + base * 0.25;
        float alpha = m * vLook.a * 0.94;
        gl_FragColor = vec4(col * alpha, alpha);
      }`,
    ...premultiplied,
  });
}

/** Et mykt, klumpete støvdott-bilde, lyst øverst og mørkere under. */
function billowTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  const rng = createRng(77);
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * 30;
    const x = 64 + Math.cos(a) * d * 1.15;
    const y = 66 + Math.sin(a) * d * 0.8;
    const r = 16 + rng() * 22;
    const light = Math.round(150 + 105 * Math.min(1, Math.max(0, 0.5 - (y - 64) / 60 + rng() * 0.2)));
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${light},${light},${light},0.5)`);
    grad.addColorStop(0.55, `rgba(${light},${light},${light},0.22)`);
    grad.addColorStop(1, `rgba(${light},${light},${light},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

interface Billow {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  life: number;
  age: number;
  size: number;
  grow: number;
  rot: number;
  spin: number;
  shade: number;
}

/** Støvet i trykkbølgen: myke dotter som velter utover og løser seg opp. Ett tegnekall. */
class Billows {
  readonly mesh: THREE.Mesh;
  private readonly live: Billow[] = [];
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aLook: THREE.InstancedBufferAttribute;
  readonly light = new THREE.Color(1, 1, 1);

  constructor(private readonly max: number) {
    const g = this.geo;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aLook = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.aPos);
    g.setAttribute('aLook', this.aLook);
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: billowTexture() }, uLight: { value: this.light }, uPale: { value: C.dust.clone() }, uDark: { value: C.dustDark.clone() } },
      vertexShader: /* glsl */ `
        attribute vec4 aPos;
        attribute vec3 aLook; // vridning, hvor synlig, skygge
        varying vec2 vUv;
        varying vec2 vLook;
        void main() {
          vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
          float cs = cos(aLook.x);
          float sn = sin(aLook.x);
          mv.xy += vec2(position.x * cs - position.y * sn, position.x * sn + position.y * cs) * aPos.w;
          gl_Position = projectionMatrix * mv;
          vUv = uv;
          vLook = aLook.yz;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform vec3 uLight;
        uniform vec3 uPale;
        uniform vec3 uDark;
        varying vec2 vUv;
        varying vec2 vLook;
        void main() {
          vec4 t = texture2D(map, vUv);
          // Dotten tæres opp innenfra kanten mens den løser seg opp
          float a = smoothstep(0.02, 0.7, t.a) * vLook.x * 0.7;
          if (a < 0.004) discard;
          float lit = t.r / max(t.a, 0.05);
          vec3 col = mix(uDark, uPale, clamp(lit * 1.15 - 0.25 + vLook.y * 0.3, 0.0, 1.0)) * uLight;
          gl_FragColor = vec4(col * a, a);
        }`,
      ...premultiplied,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'gravity-dust';
  }

  spawn(b: Omit<Billow, 'age'>): void {
    if (this.live.length >= this.max) return;
    this.live.push({ ...b, age: 0 });
  }

  clear(): void {
    this.live.length = 0;
    this.geo.instanceCount = 0;
  }

  update(dt: number): void {
    const pos = this.aPos.array as Float32Array;
    const look = this.aLook.array as Float32Array;
    let n = 0;
    for (let i = 0; i < this.live.length; i++) {
      const b = this.live[i]!;
      b.age += dt;
      if (b.age >= b.life) {
        this.live[i] = this.live[this.live.length - 1]!;
        this.live.pop();
        i--;
        continue;
      }
      const damp = Math.exp(-b.drag * dt);
      b.vx *= damp;
      b.vy *= damp;
      b.vz *= damp;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.rot += b.spin * dt;
      const k = b.age / b.life;
      pos[n * 4] = b.x;
      pos[n * 4 + 1] = b.y;
      pos[n * 4 + 2] = b.z;
      pos[n * 4 + 3] = b.size * (1 + b.grow * (1 - Math.exp(-b.age * 2.4)));
      look[n * 3] = b.rot;
      look[n * 3 + 1] = Math.min(1, b.age / 0.08) * (1 - k * k);
      look[n * 3 + 2] = b.shade;
      n++;
    }
    this.geo.instanceCount = n;
    if (n > 0) {
      for (const a of [this.aPos, this.aLook]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * a.itemSize);
        a.needsUpdate = true;
      }
    }
  }
}

/** En torv revet opp av bakken: en jordklump med røtter under og gresstrå oppå. */
function clodGeometry(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const earth = new THREE.Color('#5d4630');
  const dark = new THREE.Color('#3b2b1f');
  const lump = boulder(rng, 0.5, 0.55, 1);
  const lp = lump.getAttribute('position');
  for (let i = 0; i < lp.count; i++) {
    const y = lp.getY(i);
    // Flat oppå (der gresset sto), og smalere og mørkere nedover
    const k = y > 0 ? 1 : 1 + y * 1.1;
    pos.push(lp.getX(i) * k, y > 0.08 ? 0.08 : y * 1.4, lp.getZ(i) * k);
    const c = earth.clone().lerp(dark, Math.min(1, Math.max(0, -y * 2.2)) + rng() * 0.15);
    col.push(c.r, c.g, c.b);
  }
  const li = lump.getIndex()!;
  for (let i = 0; i < li.count; i++) idx.push(li.getX(i));
  lump.dispose();
  const tri = (a: [number, number, number], b: [number, number, number], c: [number, number, number], ca: THREE.Color, cc: THREE.Color) => {
    const base = pos.length / 3;
    pos.push(...a, ...b, ...c);
    col.push(ca.r, ca.g, ca.b, ca.r, ca.g, ca.b, cc.r, cc.g, cc.b);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 1);
  };
  // Gresstrå oppå
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * 0.36;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const h = 0.28 + rng() * 0.3;
    const f = rng() * Math.PI;
    const w = 0.035;
    const lean = 0.14;
    const low = new THREE.Color('#3f7d3a').offsetHSL(0, 0, (rng() - 0.5) * 0.08);
    const tip = new THREE.Color('#9fd65c').offsetHSL(0, 0, (rng() - 0.5) * 0.1);
    tri([x - Math.cos(f) * w, 0.06, z - Math.sin(f) * w], [x + Math.cos(f) * w, 0.06, z + Math.sin(f) * w], [x + Math.cos(a) * lean, 0.06 + h, z + Math.sin(a) * lean], low, tip);
  }
  // Røtter som henger under
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2;
    const d = rng() * 0.22;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const h = 0.25 + rng() * 0.4;
    const root = new THREE.Color('#4a3524');
    tri([x - 0.022, -0.3, z], [x + 0.022, -0.3, z], [x + (rng() - 0.5) * 0.2, -0.3 - h, z + (rng() - 0.5) * 0.2], root, root.clone().multiplyScalar(0.7));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** En grå stein med farge i hjørnene (lysere oppå). */
function stoneGeometry(seed: number, detail: number): THREE.BufferGeometry {
  const g = boulder(createRng(seed), 0.5, 0.8, detail);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const a = new THREE.Color('#77736c');
  const b = new THREE.Color('#aaa598');
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    c.copy(a).lerp(b, Math.min(1, Math.max(0, p.getY(i) * 1.6 + 0.5)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

interface Debris {
  kind: 0 | 1 | 2;
  /** Der den lå på bakken. */
  x: number;
  y: number;
  z: number;
  /** Hvor den er nå. */
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  delay: number;
  seed: number;
  size: number;
  axis: THREE.Vector3;
  spin: number;
  angle: number;
  /** 0 = venter/svever, 1 = smelles ned, 2 = kastet ut etter smellet, 3 = ligger. */
  state: 0 | 1 | 2 | 3;
  rest: number;
}

interface Splat {
  x: number;
  y: number;
  z: number;
  size: number;
  color: THREE.Color;
  seed: number;
  age: number;
}

const SPLAT_LIFE = 6.5;
const MAX_SPLATS = 48;
const STREAKS = 110;
/** Hvor lenge krateret ligger igjen etter smellet før det gror igjen (s). */
const CRATER_LIFE = 9;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _side = new THREE.Vector3();

export class GravityFx {
  readonly group = new THREE.Group();
  /** Midten av sonen på bakken, og radiusen. */
  readonly at = new THREE.Vector3();
  radius: number = GRAVITY.radius;
  /** Fargen på dagslyset akkurat nå (krateret og støvet skal ikke lyse i skumringen). */
  readonly daylight = new THREE.Color(1, 1, 1);
  /** Det gresset skal gjøre nå: lyse, strekke seg, ligge flatt, og trykkbølgen (til `paintUniforms`). */
  readonly grass = { glow: 0, lift: 0, press: 0, shockR: 0, shock: 0 };

  private readonly discGeo: THREE.BufferGeometry;
  private readonly sigil: THREE.Mesh;
  private readonly sigilMat = sigilMaterial();
  private readonly crater: THREE.Mesh;
  private readonly craterMat = craterMaterial();
  private readonly column: THREE.Mesh;
  private readonly columnMat = columnMaterial();
  private readonly halos: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; h: number; r: number; tilt: number }[] = [];
  private readonly streaks: THREE.Mesh;
  private readonly streakMat = streakMaterial();
  private readonly bolt: THREE.Mesh;
  private readonly boltMat = boltMaterial();
  private readonly glints: Glints;
  private readonly stars: Glints;
  private readonly billows = new Billows(220);
  private readonly debris: Debris[] = [];
  private readonly debrisMeshes: THREE.InstancedMesh[] = [];
  private readonly splats: Splat[] = [];
  private readonly splatMesh: THREE.Mesh;
  private readonly splatGeo = new THREE.InstancedBufferGeometry();
  private readonly aSplat: THREE.InstancedBufferAttribute;
  private readonly aSplatLook: THREE.InstancedBufferAttribute;
  private readonly aSplatSeed: THREE.InstancedBufferAttribute;
  private readonly discAt = new THREE.Vector3(1e9, 0, 0);
  private discR = 0;
  private time = 0;
  /** Sekunder siden smellet (krateret og klattene blir liggende etter at formelen er ferdig), eller −1. */
  private craterAge = -1;
  private aimK = 0;
  private boltT = -1;
  private readonly boltFrom = new THREE.Vector3();
  private readonly boltTo = new THREE.Vector3();
  private sparkT = 0;
  private slammed = false;

  constructor(private readonly groundAt: (x: number, z: number) => number) {
    // Én skive som følger bakken, delt av ringen og krateret
    const rings = 22;
    const segs = 80;
    const aP: number[] = [];
    const idx: number[] = [];
    for (let r = 0; r <= rings; r++) {
      const rr = Math.pow(r / rings, 0.85) * REACH;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        aP.push(Math.cos(a) * rr, Math.sin(a) * rr);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < segs; s++) {
        const a = r * (segs + 1) + s;
        const b = a + segs + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const disc = new THREE.BufferGeometry();
    disc.setAttribute('position', new THREE.BufferAttribute(new Float32Array((aP.length / 2) * 3), 3).setUsage(THREE.DynamicDrawUsage));
    disc.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 2));
    disc.setIndex(idx);
    this.discGeo = disc;
    this.crater = new THREE.Mesh(disc, this.craterMat);
    this.crater.renderOrder = 1;
    this.sigil = new THREE.Mesh(disc, this.sigilMat);
    this.sigil.renderOrder = 2;
    this.crater.frustumCulled = this.sigil.frustumCulled = false;
    this.crater.name = 'gravity-crater';
    this.sigil.name = 'gravity-sigil';

    // Søyla og ringene som svever i den
    this.column = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 96, 1, true).translate(0, 0.5, 0), this.columnMat);
    this.column.renderOrder = 4;
    this.column.frustumCulled = false;
    this.column.name = 'gravity-column';
    const haloGeo = new THREE.BufferGeometry();
    {
      const pos: number[] = [];
      const uv: number[] = [];
      const ix: number[] = [];
      const n = 128;
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        for (const side of [0, 1]) {
          const r = side ? 1.012 : 0.988;
          pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
          uv.push(i / n, side);
        }
        if (i < n) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
      }
      haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      haloGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      haloGeo.setIndex(ix);
    }
    for (const [h, r, tilt] of [[0.86, 1.0, 0.0], [0.9, 0.84, 0.03], [0.93, 0.6, -0.04], [0.52, 1.03, 0.05], [0.26, 1.01, -0.03]] as const) {
      const mat = haloMaterial(this.halos.length * 0.37 + 0.1);
      const mesh = new THREE.Mesh(haloGeo, mat);
      mesh.renderOrder = 4;
      mesh.frustumCulled = false;
      this.halos.push({ mesh, mat, h, r, tilt });
    }

    // Lysstripene i smellet
    const sg = new THREE.InstancedBufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    sg.setIndex([0, 1, 2, 2, 1, 3]);
    const seeds = new Float32Array(STREAKS * 4);
    const tints = new Float32Array(STREAKS);
    const rng = createRng(1234);
    for (let i = 0; i < STREAKS; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * 0.98;
      seeds.set([Math.cos(a) * d, Math.sin(a) * d, rng(), rng()], i * 4);
      tints[i] = rng();
    }
    sg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    sg.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 1));
    sg.instanceCount = STREAKS;
    this.streaks = new THREE.Mesh(sg, this.streakMat);
    this.streaks.renderOrder = 5;
    this.streaks.frustumCulled = false;
    this.streaks.name = 'gravity-streaks';

    // Lynet fra staven
    const bg = new THREE.BufferGeometry();
    const BN = 14;
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array((BN + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const buv: number[] = [];
    const bix: number[] = [];
    for (let i = 0; i <= BN; i++) {
      buv.push(i / BN, 0, i / BN, 1);
      if (i < BN) bix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    bg.setAttribute('uv', new THREE.Float32BufferAttribute(buv, 2));
    bg.setIndex(bix);
    this.bolt = new THREE.Mesh(bg, this.boltMat);
    this.bolt.renderOrder = 5;
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;

    this.glints = new Glints(500, glowTexture());
    this.stars = new Glints(160, starTexture());

    // Stein, torv og småstein som løftes med
    const toonV = () => new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
    const geos = [stoneGeometry(11, 1), clodGeometry(5), stoneGeometry(23, 0)];
    const counts = [9, 10, 30];
    const dr = createRng(4242);
    geos.forEach((geo, k) => {
      const mesh = new THREE.InstancedMesh(geo, toonV(), counts[k]!);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.name = `gravity-debris-${k}`;
      this.debrisMeshes.push(mesh);
      for (let i = 0; i < counts[k]!; i++) {
        const a = dr() * Math.PI * 2;
        const d = Math.sqrt(dr()) * 0.92;
        this.debris.push({
          kind: k as 0 | 1 | 2,
          x: Math.cos(a) * d,
          y: 0,
          z: Math.sin(a) * d,
          px: 0,
          py: 0,
          pz: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          delay: dr() * 0.55,
          seed: dr(),
          size: k === 0 ? 0.3 + dr() * 0.4 : k === 1 ? 0.45 + dr() * 0.45 : 0.1 + dr() * 0.16,
          axis: new THREE.Vector3(dr() - 0.5, dr() - 0.5, dr() - 0.5).normalize(),
          spin: (0.4 + dr() * 1.4) * (dr() < 0.5 ? -1 : 1),
          angle: dr() * 6,
          state: 0,
          rest: 0,
        });
      }
    });

    // Slimklattene
    const sp = this.splatGeo;
    sp.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    sp.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    sp.setIndex([0, 2, 1, 2, 3, 1]);
    this.aSplat = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSplatLook = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSplatSeed = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS), 1).setUsage(THREE.DynamicDrawUsage);
    sp.setAttribute('aSplat', this.aSplat);
    sp.setAttribute('aLook', this.aSplatLook);
    sp.setAttribute('aSeed', this.aSplatSeed);
    sp.instanceCount = 0;
    this.splatMesh = new THREE.Mesh(sp, splatMaterial());
    this.splatMesh.renderOrder = 2;
    this.splatMesh.frustumCulled = false;
    this.splatMesh.name = 'gravity-splats';

    this.group.add(this.crater, this.splatMesh, this.sigil, ...this.debrisMeshes, this.column, ...this.halos.map((h) => h.mesh), this.streaks, this.bolt, this.billows.mesh, this.glints.mesh, this.stars.mesh);
    this.group.name = 'gravity-crush';
    this.sigil.visible = this.crater.visible = this.column.visible = this.streaks.visible = false;
    for (const h of this.halos) h.mesh.visible = false;
  }

  /** Legger sonen her. Flatene på bakken formes etter terrenget (bare når den har flyttet seg). */
  place(x: number, z: number, radius: number = GRAVITY.radius): void {
    this.radius = radius;
    this.at.set(x, this.groundAt(x, z), z);
    if (Math.hypot(x - this.discAt.x, z - this.discAt.z) < 0.03 && radius === this.discR) return;
    this.discAt.copy(this.at);
    this.discR = radius;
    const pos = this.discGeo.getAttribute('position') as THREE.BufferAttribute;
    const aP = this.discGeo.getAttribute('aP');
    for (let i = 0; i < pos.count; i++) {
      const wx = x + aP.getX(i) * radius;
      const wz = z + aP.getY(i) * radius;
      pos.setXYZ(i, wx, this.groundAt(wx, wz) + 0.04, wz);
    }
    pos.needsUpdate = true;
  }

  /** Formelen kastes: lynet går fra stavtuppen (`from`) til ringen, og stein og torv gjør seg klare. */
  begin(from?: THREE.Vector3): void {
    this.slammed = false;
    this.craterAge = -1;
    this.craterMat.uniforms.uSeed!.value = Math.random() * 50;
    for (const d of this.debris) {
      d.state = 0;
      d.rest = 0;
      d.angle = d.seed * 6;
      const wx = this.at.x + d.x * this.radius;
      const wz = this.at.z + d.z * this.radius;
      d.px = wx;
      d.pz = wz;
      d.py = d.y = this.groundAt(wx, wz);
    }
    if (from) {
      this.boltFrom.copy(from);
      // Lynet slår ned i den nærmeste kanten av ringen
      _a.set(from.x - this.at.x, 0, from.z - this.at.z);
      const l = _a.length() || 1;
      this.boltTo.copy(this.at).addScaledVector(_a, Math.min(1, this.radius / l) * 0.96);
      this.boltTo.y = this.groundAt(this.boltTo.x, this.boltTo.z) + 0.15;
      this.boltT = 0;
    }
    // Gnister farer ut langs ringen idet den tennes
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      const x = this.at.x + Math.cos(a) * this.radius;
      const z = this.at.z + Math.sin(a) * this.radius;
      const out = (Math.random() - 0.3) * 5;
      this.glints.spawn({ x, y: this.groundAt(x, z) + 0.15, z, vx: Math.cos(a) * out, vy: 2 + Math.random() * 7, vz: Math.sin(a) * out, drag: 2.2, life: 0.35 + Math.random() * 0.5, size: 0.16 + Math.random() * 0.2, color: pick(SPARKS), streak: 3 + Math.random() * 4 });
    }
  }

  /** Smellet: støvbølgen velter ut, jord og stein kastes opp, og gnistene spruter. */
  private impact(): void {
    this.slammed = true;
    this.craterAge = 0;
    const R = this.radius;
    const c = this.at;
    // Støvet: en lav krans som farer ut langs bakken fra kanten av krateret (midten skal stå fri)
    for (let i = 0; i < 84; i++) {
      const a = (i / 84) * Math.PI * 2 + Math.random() * 0.1;
      const fast = i % 3 !== 0;
      const d = R * (0.98 + Math.random() * 0.2);
      const x = c.x + Math.cos(a) * d;
      const z = c.z + Math.sin(a) * d;
      const sp = fast ? 9 + Math.random() * 9 : 3 + Math.random() * 4;
      this.billows.spawn({
        x,
        y: this.groundAt(x, z) + 0.25 + Math.random() * 0.35,
        z,
        vx: Math.cos(a) * sp,
        vy: fast ? 0.4 + Math.random() * 1.1 : 1.4 + Math.random() * 1.8,
        vz: Math.sin(a) * sp,
        drag: fast ? 2.6 : 1.9,
        life: 0.9 + Math.random() * 0.9,
        size: fast ? 0.9 + Math.random() * 0.7 : 1.2 + Math.random() * 0.9,
        grow: 0.7 + Math.random() * 0.6,
        rot: (Math.random() - 0.5) * 1.2,
        spin: (Math.random() - 0.5) * 0.8,
        shade: Math.random(),
      });
    }
    // Gnister langs bakken og rett opp
    for (let i = 0; i < 140; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * R;
      const out = 4 + Math.random() * 14;
      const up = Math.random() < 0.4;
      this.glints.spawn({ x: c.x + Math.cos(a) * d, y: c.y + 0.2, z: c.z + Math.sin(a) * d, vx: Math.cos(a) * (up ? 1 : out), vy: up ? 5 + Math.random() * 12 : 1 + Math.random() * 4, vz: Math.sin(a) * (up ? 1 : out), gravity: 9, drag: 1.6, life: 0.4 + Math.random() * 0.7, size: 0.14 + Math.random() * 0.2, color: pick(SPARKS), streak: 3 + Math.random() * 5 });
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * R * 1.1;
      this.stars.spawn({ x: c.x + Math.cos(a) * d, y: c.y + 0.3 + Math.random() * 2.5, z: c.z + Math.sin(a) * d, vx: 0, vy: 0.6, vz: 0, life: 0.35 + Math.random() * 0.5, size: 0.35 + Math.random() * 0.5, color: pick(SPARKS), spin: (Math.random() - 0.5) * 3 });
    }
    // Stein og torv spretter ut av krateret
    for (const d of this.debris) {
      if (d.state === 3) continue;
      d.state = 2;
      const dx = d.px - c.x;
      const dz = d.pz - c.z;
      const l = Math.hypot(dx, dz) || 1;
      const sp = 2.5 + d.seed * 7;
      d.vx = (dx / l) * sp;
      d.vz = (dz / l) * sp;
      d.vy = 3 + d.seed * 6 + (d.kind === 2 ? 4 : 0);
      d.py = Math.max(d.py, d.y + 0.1);
      d.spin *= 3;
    }
  }

  /** En slimklatt som ligger igjen der et slim ble knust. */
  splat(x: number, z: number, color: THREE.Color, size: number): void {
    if (this.splats.length >= MAX_SPLATS) this.splats.shift();
    this.splats.push({ x, y: this.groundAt(x, z) + 0.05, z, size, color: color.clone(), seed: Math.random(), age: 0 });
  }

  /** Tar bort alt (ny runde, eller formelen byttes i forhåndsvisningen). */
  reset(): void {
    this.splats.length = 0;
    this.billows.clear();
    this.glints.clear();
    this.stars.clear();
    this.craterAge = -1;
    this.slammed = false;
    this.aimK = 0;
    this.boltT = -1;
    this.bolt.visible = false;
    for (const m of this.debrisMeshes) m.count = 0;
    Object.assign(this.grass, { glow: 0, lift: 0, press: 0, shockR: 0, shock: 0 });
    this.sigil.visible = this.crater.visible = this.column.visible = this.streaks.visible = false;
    for (const h of this.halos) h.mesh.visible = false;
    this.splatGeo.instanceCount = 0;
  }

  /**
   * Hver frame. `look` er utseendet akkurat nå (se `gravityLook` / `aimLook`),
   * og `t` er sekunder siden klikket (−1 mens du bare sikter eller ingenting skjer).
   */
  update(dt: number, look: GravityLook, t: number, camera: THREE.Camera): void {
    this.time += dt;
    const R = this.radius;
    const c = this.at;
    const active = t >= 0;
    if (active && !this.slammed && t >= GRAVITY_T.impact) this.impact();
    if (this.craterAge >= 0) this.craterAge += dt;

    // Ringen vokser fram når du begynner å sikte
    this.aimK = look.ring > 0 ? Math.min(1, this.aimK + dt * 5) : 0;
    const ringOn = look.ring * (active ? 1 : this.aimK);
    const su = this.sigilMat.uniforms;
    su.uTime!.value = this.time;
    su.uRing!.value = ringOn;
    su.uFlare!.value = look.flare * (active ? 1 : 0);
    su.uAim!.value = active ? 0 : 1;
    this.sigil.visible = ringOn > 0.002;

    // Krateret blir liggende en stund etter at formelen er over, og gror så igjen
    const craterK = this.craterAge < 0 ? 0 : 1 - THREE.MathUtils.smoothstep(this.craterAge, CRATER_LIFE - 2.5, CRATER_LIFE);
    const cu = this.craterMat.uniforms;
    cu.uTime!.value = this.time;
    cu.uCrater!.value = craterK;
    cu.uEmber!.value = look.ember * (active ? 1 : 0);
    cu.uDustR!.value = look.dustR / R;
    cu.uDust!.value = active ? look.dust : 0;
    (cu.uLight!.value as THREE.Color).copy(this.daylight);
    this.crater.visible = craterK > 0.002 || (active && look.dust > 0.002);
    if (this.craterAge > CRATER_LIFE) this.craterAge = -1;

    // Gresset
    const g = this.grass;
    g.glow = ringOn * (0.45 + 0.6 * look.flare) * (this.craterAge >= 0 ? 0.4 : 1);
    g.lift = active && t < GRAVITY_T.slam ? THREE.MathUtils.smoothstep(t, GRAVITY_T.lift, GRAVITY_T.lift + 0.5) : 0;
    g.press = craterK;
    g.shockR = look.dustR;
    g.shock = active ? Math.max(0, 1 - Math.max(0, t - GRAVITY_T.impact) / 2.4) * look.crater : 0;

    // Søyla
    const colOn = active ? look.column : 0;
    this.column.visible = colOn > 0.002;
    if (this.column.visible) {
      const h = COLUMN_HEIGHT * (0.15 + 0.85 * look.rise);
      this.column.position.set(c.x, c.y - 0.3, c.z);
      this.column.scale.set(R, h, R);
      const u = this.columnMat.uniforms;
      u.uTime!.value = this.time;
      u.uAlpha!.value = colOn;
      u.uFlow!.value = look.flow;
      u.uStreaks!.value = look.streaks;
      u.uHeight!.value = h;
    }
    for (const [i, hl] of this.halos.entries()) {
      hl.mesh.visible = colOn > 0.002;
      if (!hl.mesh.visible) continue;
      const bob = Math.sin(this.time * (0.7 + i * 0.23) + i * 2.1) * 0.12;
      const drop = look.flow < 0 ? 1 - look.column : 0;
      hl.mesh.position.set(c.x, c.y + (COLUMN_HEIGHT * hl.h * look.rise + bob) * (1 - drop * 0.9), c.z);
      hl.mesh.scale.set(R * hl.r, 1, R * hl.r);
      hl.mesh.scale.y = 1;
      hl.mesh.rotation.set(hl.tilt + Math.sin(this.time * 0.6 + i) * 0.02, this.time * (0.25 + i * 0.07) * (i % 2 ? -1 : 1), Math.cos(this.time * 0.5 + i * 1.7) * 0.025);
      // Ringen er et flatt bånd: gjør det tykt nok til å synes
      (hl.mesh.geometry as THREE.BufferGeometry).boundingSphere = null;
      hl.mat.uniforms.uTime!.value = this.time;
      hl.mat.uniforms.uAlpha!.value = colOn * (0.55 + 0.45 * look.rise) * (i < 3 ? 1 : 0.6);
    }

    // Lysstripene
    this.streaks.visible = active && look.streaks > 0.002;
    if (this.streaks.visible) {
      this.streaks.position.copy(c);
      const u = this.streakMat.uniforms;
      u.uTime!.value = this.time;
      u.uAlpha!.value = look.streaks;
      u.uRadius!.value = R;
    }

    this.updateBolt(dt, camera);
    this.updateDebris(dt, t, active);
    this.updateSplats(dt);
    if (active) this.motes(dt, look, t);
    (this.billows.light as THREE.Color).copy(this.daylight);
    this.billows.update(dt);
    this.glints.update(dt);
    this.stars.update(dt);
  }

  /** Gnister som siver opp i søyla mens de svever, stjerneglimt i veggen, og gnister som rives ned i smellet. */
  private motes(dt: number, look: GravityLook, t: number): void {
    if (look.column < 0.05) return;
    const R = this.radius;
    const c = this.at;
    this.sparkT += dt;
    const every = t < GRAVITY_T.slam ? 0.012 : 0.006;
    let guard = 0;
    while (this.sparkT > every && guard++ < 12) {
      this.sparkT -= every;
      const a = Math.random() * Math.PI * 2;
      const wall = Math.random() < 0.45;
      const d = (wall ? 1 : Math.sqrt(Math.random()) * 0.95) * R;
      const x = c.x + Math.cos(a) * d;
      const z = c.z + Math.sin(a) * d;
      if (t < GRAVITY_T.slam) {
        const y = c.y + Math.random() * COLUMN_HEIGHT * 0.7 * look.rise;
        this.glints.spawn({ x, y, z, vx: 0, vy: 1.2 + Math.random() * 3.2, vz: 0, drag: 0.2, life: 0.6 + Math.random() * 0.9, size: 0.07 + Math.random() * 0.1, color: pick(SPARKS), streak: 2 + Math.random() * 5 });
        if (wall && Math.random() < 0.12) this.stars.spawn({ x, y, z, vx: 0, vy: 0.3, vz: 0, life: 0.3 + Math.random() * 0.45, size: 0.22 + Math.random() * 0.4, color: pick(SPARKS), spin: (Math.random() - 0.5) * 2 });
      } else if (t < GRAVITY_T.impact + 0.25) {
        this.glints.spawn({ x, y: c.y + 1 + Math.random() * COLUMN_HEIGHT, z, vx: 0, vy: -30 - Math.random() * 30, vz: 0, life: 0.18 + Math.random() * 0.2, size: 0.08 + Math.random() * 0.1, color: pick(SPARKS), streak: 8 + Math.random() * 8 });
      }
    }
  }

  private updateBolt(dt: number, camera: THREE.Camera): void {
    if (this.boltT < 0) return;
    this.boltT += dt;
    const life = 0.32;
    if (this.boltT > life) {
      this.boltT = -1;
      this.bolt.visible = false;
      return;
    }
    this.bolt.visible = true;
    const pos = this.bolt.geometry.getAttribute('position') as THREE.BufferAttribute;
    const n = pos.count / 2 - 1;
    _a.copy(this.boltTo).sub(this.boltFrom);
    _side.crossVectors(_a, _b.copy(camera.position).sub(this.boltFrom)).normalize();
    const k = this.boltT / life;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      _p.copy(this.boltFrom).addScaledVector(_a, u);
      // Lynet står ikke stille: det slår seg litt fram og tilbake underveis
      const wob = Math.sin(u * Math.PI) * (Math.sin(u * 23 + this.time * 60) * 0.1 + Math.sin(u * 9 - this.time * 34) * 0.14);
      _p.addScaledVector(_side, wob);
      _p.y += Math.sin(u * Math.PI) * 0.5;
      const w = (0.1 + 0.16 * Math.sin(u * Math.PI)) * (1 - k * 0.5);
      pos.setXYZ(i * 2, _p.x - _side.x * w, _p.y - _side.y * w, _p.z - _side.z * w);
      pos.setXYZ(i * 2 + 1, _p.x + _side.x * w, _p.y + _side.y * w, _p.z + _side.z * w);
    }
    pos.needsUpdate = true;
    this.boltMat.uniforms.uAlpha!.value = Math.min(1, this.boltT / 0.03) * (1 - k * k);
    this.boltMat.uniforms.uTime!.value = this.time;
  }

  private updateDebris(dt: number, t: number, active: boolean): void {
    const n = [0, 0, 0];
    const lifting = active && t >= GRAVITY_T.lift;
    for (const d of this.debris) {
      let scale = d.size;
      if (!lifting && d.state < 2) continue;
      if (d.state === 0) {
        const ft = t - GRAVITY_T.lift - d.delay;
        if (ft <= 0) continue;
        if (t >= GRAVITY_T.slam) d.state = 1;
        d.py = d.y + floatHeight(ft, GRAVITY.height * 1.15, d.seed) * 1.05 + 0.15;
        d.angle += d.spin * dt;
        // Driver sakte rundt i søyla
        const turn = (d.seed < 0.5 ? -1 : 1) * 0.25 * dt;
        const dx = d.px - this.at.x;
        const dz = d.pz - this.at.z;
        d.px += -dz * turn * 0.2;
        d.pz += dx * turn * 0.2;
        scale *= Math.min(1, ft / 0.25);
      } else if (d.state === 1) {
        d.py -= Math.max(18, (GRAVITY.height * 1.2) / GRAVITY.fall) * dt;
        if (d.py < d.y) d.py = d.y;
      } else if (d.state === 2) {
        d.vy -= 22 * dt;
        d.px += d.vx * dt;
        d.py += d.vy * dt;
        d.pz += d.vz * dt;
        d.angle += d.spin * dt;
        const floor = this.groundAt(d.px, d.pz) + d.size * 0.2;
        if (d.py < floor && d.vy < 0) {
          d.py = floor;
          if (d.vy < -4) {
            d.vy *= -0.3;
            d.vx *= 0.5;
            d.vz *= 0.5;
            d.spin *= 0.4;
          } else {
            d.state = 3;
            d.rest = 0;
          }
        }
      } else {
        // Ligger en stund, og synker så bort
        d.rest += dt;
        const left = 2.2 + d.seed * 2.5 - d.rest;
        if (left <= 0) continue;
        scale *= Math.min(1, left / 0.6);
      }
      const mesh = this.debrisMeshes[d.kind]!;
      _q.setFromAxisAngle(d.axis, d.angle);
      _m.compose(_p.set(d.px, d.py, d.pz), _q, _s.setScalar(scale));
      mesh.setMatrixAt(n[d.kind]!++, _m);
    }
    this.debrisMeshes.forEach((mesh, k) => {
      mesh.count = n[k]!;
      if (n[k]) mesh.instanceMatrix.needsUpdate = true;
    });
  }

  private updateSplats(dt: number): void {
    const a = this.aSplat.array as Float32Array;
    const l = this.aSplatLook.array as Float32Array;
    const s = this.aSplatSeed.array as Float32Array;
    let n = 0;
    for (let i = 0; i < this.splats.length; i++) {
      const sp = this.splats[i]!;
      sp.age += dt;
      if (sp.age > SPLAT_LIFE) {
        this.splats.splice(i--, 1);
        continue;
      }
      // Klaskes ut på et øyeblikk, ligger og glinser, og trekker seg så ned i jorda
      const out = 1 - Math.exp(-sp.age * 16);
      a.set([sp.x, sp.y, sp.z, sp.size * (0.35 + 0.65 * out)], n * 4);
      l.set([sp.color.r, sp.color.g, sp.color.b, 1 - THREE.MathUtils.smoothstep(sp.age, SPLAT_LIFE - 1.6, SPLAT_LIFE)], n * 4);
      s[n] = sp.seed;
      n++;
    }
    this.splatGeo.instanceCount = n;
    if (n) {
      this.aSplat.needsUpdate = this.aSplatLook.needsUpdate = this.aSplatSeed.needsUpdate = true;
      ((this.splatMesh.material as THREE.ShaderMaterial).uniforms.uLight!.value as THREE.Color).copy(this.daylight);
    }
  }

  /** Ligger det fortsatt noe igjen å tegne (krater, støv, klatter)? */
  get busy(): boolean {
    return this.craterAge >= 0 || this.splats.length > 0;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    });
  }
}
