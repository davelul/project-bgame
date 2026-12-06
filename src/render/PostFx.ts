import * as THREE from 'three';

/**
 * Etterbehandling av bildet: myk glød rundt lyse ting, solstråler mellom
 * trærne, fargegradering og mørkere hjørner.
 *
 * Verden tegnes først til et eget bilde med nøyaktig de samme fargene som
 * den ville fått rett på skjermen (lysstyrke og fargerom er allerede lagt
 * på). Derfor ser alle egne effekter (himmel, partikler, skjold, regn …)
 * ut som før, og alt her jobber med ferdige skjermfarger:
 *
 *   1. Lyse områder plukkes ut til et bilde i halv størrelse.
 *   2. Det krympes i flere trinn og legges sammen igjen (glød).
 *   3. Lyset strekkes ut fra sola (solstråler), i kvart størrelse.
 *   4. Alt legges sammen, fargene justeres og bildet vises.
 *
 * Trinnene er små og billige: det meste skjer i halv og kvart oppløsning.
 */

/** Hva som er på for hvert grafikkvalg. */
export interface PostLevel {
  /** Glød og fargegradering. Av = bildet tegnes rett på skjermen som før. */
  post: boolean;
  /** Solstråler. */
  rays: boolean;
  /** Kantutjevning: antall prøver per piksel. */
  samples: number;
}

/** Fargegraderingen akkurat nå (kommer fra stemningen, se world/mood.ts). */
export interface PostLook {
  tint: readonly [number, number, number];
  shadowTint: readonly [number, number, number];
  saturation: number;
  contrast: number;
  bloom: number;
  rays: number;
  rayColor: readonly [number, number, number];
}

const TUNING = {
  /** Hvor lyst noe må være (0–1 på skjermen) før det gløder, og hvor myk grensa er. */
  threshold: 0.8,
  knee: 0.25,
  /** Antall trinn gløden krympes i. Flere trinn = bredere glød. */
  levels: 4,
  /** Hvor mørke hjørnene blir. */
  vignette: 0.22,
  /** Antall prøver langs hver solstråle. */
  raySteps: 24,
};

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, additive = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NoBlending,
    transparent: additive,
  });
}

/**
 * Dimensjonskuttet (se magic/CutMagic): selve kuttet tegnes her, rett i
 * skjermbildet, fordi det er bildet av verden som kuttes. En sylskarp
 * strek, verden i svart-hvitt eller negativ, og en rift der de to
 * halvdelene av bildet sklir fra hverandre med tomrom imellom.
 */
export class RiftLook {
  on = false;
  /** Endene av kuttet på skjermen (midten = 0, høyden = 1, y opp). */
  readonly a = new THREE.Vector2();
  readonly b = new THREE.Vector2();
  /** Hvor sterk streken er, og hvor langt den er trukket (0–2: 1 = fram til B, 2 = helt ut). */
  line = 0;
  draw = 1;
  /** Halve bredden på riften (andel av skjermhøyden), og hvor langt halvdelene har sklidd. */
  gap = 0;
  shear = 0;
  /** Hvor langt riften rekker forbi endene av kuttet. */
  tail = 0.3;
  /** Svart-hvitt, negativ og blaff (0–1). */
  mono = 0;
  invert = 0;
  flash = 0;
  /** Trykkbølgen ut fra kuttet: hvor langt den er kommet, og styrken. */
  waveR = 0;
  waveK = 0;
  time = 0;
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Vector3();

  /**
   * Legger kuttet på skjermen: fra `eye` i retningene `a` og `b`. Gir false
   * (og skrur av) om det ligger bak kameraet.
   */
  aim(camera: THREE.PerspectiveCamera, eye: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): boolean {
    const p = this.p.copy(eye).addScaledVector(a, 30).applyMatrix4(camera.matrixWorldInverse);
    const q = this.q.copy(eye).addScaledVector(b, 30).applyMatrix4(camera.matrixWorldInverse);
    const near = -0.5;
    if (p.z > near && q.z > near) return (this.on = false);
    // Den enden som ligger bak kameraet dras fram til rett foran det
    if (p.z > near) p.lerp(q, (p.z - near) / (p.z - q.z));
    else if (q.z > near) q.lerp(p, (q.z - near) / (q.z - p.z));
    const f = 0.5 / Math.tan((camera.fov * Math.PI) / 360);
    this.a.set((p.x / -p.z) * f, (p.y / -p.z) * f);
    this.b.set((q.x / -q.z) * f, (q.y / -q.z) * f);
    return (this.on = this.a.distanceToSquared(this.b) > 1e-6);
  }
}

/**
 * Ultimaten Eclipse (se magic/Eclipse): lyset bøyes rundt den svarte sola
 * (gravitasjonsbølger som brer seg over himmelen), fartsstreker når planeten
 * styrter, og nedslaget som ett negativt bilde, en hvit-gull blits og et
 * øyeblikk der verden er tusj i indigo og gull.
 */
export class EclipseLook {
  on = false;
  /** Den svarte sola på skjermen (midten = 0, høyden = 1, y opp) og radiusen dens. */
  readonly sun = new THREE.Vector2();
  radius = 0.05;
  /** Hvor sterkt lyset bøyes, og hvor synlig sola er (0–1). */
  lens = 0;
  sunOn = 0;
  /** Fartsstrekene, og punktet de peker inn mot. */
  lines = 0;
  readonly focus = new THREE.Vector2();
  duo = 0;
  invert = 0;
  flash = 0;
  aberr = 0;
  /** Sjokkbølgen: en ring som bøyer bildet, ut fra `focus`. Radius i skjermhøyder, og styrke (0–1). */
  shock = 0;
  shockAmount = 0;
  time = 0;
  private readonly p = new THREE.Vector3();

  /** Et punkt i verden på skjermen. Gir false om det er bak kameraet. */
  private project(camera: THREE.PerspectiveCamera, at: THREE.Vector3, out: THREE.Vector2): boolean {
    const p = this.p.copy(at).applyMatrix4(camera.matrixWorldInverse);
    if (p.z > -0.1) return false;
    const f = 0.5 / Math.tan((camera.fov * Math.PI) / 360);
    out.set((p.x / -p.z) * f, (p.y / -p.z) * f);
    return true;
  }

  /** Legger sola (et punkt langt ute på himmelen, med radius `r` m) og punktet strekene peker mot. */
  aim(camera: THREE.PerspectiveCamera, sunAt: THREE.Vector3, r: number, focus: THREE.Vector3): void {
    const eye = camera.position;
    this.sunOn = this.project(camera, sunAt, this.sun) ? 1 : 0;
    const d = Math.max(1, sunAt.distanceTo(eye));
    this.radius = (r / d) * (0.5 / Math.tan((camera.fov * Math.PI) / 360));
    if (!this.project(camera, focus, this.focus)) this.focus.set(0, 0);
  }
}

/**
 * Gravity Crush (se magic/GravityCrush): lufta i søyla dirrer og bøyer
 * bildet som et glassrør mens monstrene svever. I smellet rykkes bildet
 * nedover, det blinker fiolett-hvitt, og en ring av sammenpresset luft
 * farer ut langs bakken.
 */
export class GravityLook {
  on = false;
  /** Søyla på skjermen: bunnen og toppen (midten = 0, høyden = 1, y opp) og halve bredden i hver ende. */
  readonly base = new THREE.Vector2();
  readonly top = new THREE.Vector2();
  widthBase = 0.1;
  widthTop = 0.1;
  /** Hvor mye vi ser ned på bakken (0 = langs den, 1 = rett ned): sirkler på bakken blir så flate. */
  tilt = 0.3;
  /** Lufta bøyes (0–1), strømmer opp (+1) eller ned (−1), og rykket nedover i smellet (0–1). */
  bend = 0;
  flow = 1;
  smear = 0;
  flash = 0;
  /** Trykkbølgen langs bakken: radius på skjermen (i skjermhøyder) og styrke (0–1). */
  shock = 0;
  shockAmount = 0;
  time = 0;
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Vector3();

  /**
   * Legger søyla (midt på bakken i `at`, `radius` m bred og `height` m høy)
   * på skjermen. `wave` er trykkbølgens radius i meter. Gir false (og skrur
   * av) om den er bak kameraet.
   */
  aim(camera: THREE.PerspectiveCamera, at: THREE.Vector3, radius: number, height: number, wave = 0): boolean {
    const p = this.p.copy(at).applyMatrix4(camera.matrixWorldInverse);
    const q = this.q.copy(at).setY(at.y + height).applyMatrix4(camera.matrixWorldInverse);
    if (p.z > -0.3 || q.z > -0.3) return (this.on = false);
    const f = 0.5 / Math.tan((camera.fov * Math.PI) / 360);
    this.base.set((p.x / -p.z) * f, (p.y / -p.z) * f);
    this.top.set((q.x / -q.z) * f, (q.y / -q.z) * f);
    this.widthBase = (radius / -p.z) * f;
    this.widthTop = (radius / -q.z) * f;
    this.shock = (wave / -p.z) * f;
    // Hvor bratt vi ser ned på punktet
    const dx = camera.position.x - at.x;
    const dy = camera.position.y - at.y;
    const dz = camera.position.z - at.z;
    this.tilt = Math.min(1, Math.max(0.08, Math.abs(dy) / Math.max(1e-3, Math.hypot(dx, dy, dz))));
    return (this.on = true);
  }
}

/**
 * Demon Skull (se magic/DemonSkull): under ofringen tappes fargene ut av
 * verden (blodrødt og sjelenes blågrønne beholdes), bildet mørkner et
 * øyeblikk i hvert smell, og et blodrødt blaff ligger i kantene.
 */
export class DemonLook {
  on = false;
  /** Fargene tappes ut (0–1). */
  drain = 0;
  /** Bildet mørkner (0–1). */
  dark = 0;
  /** Blodrødt blaff (0–1). */
  flash = 0;
}

export class PostFx {
  /** Gravity Crush, styrt av magien. */
  readonly gravity = new GravityLook();
  /** Demon Skull, styrt av magien. */
  readonly demon = new DemonLook();
  /** Dimensjonskuttet, styrt av magien. */
  readonly rift = new RiftLook();
  /** Ultimaten Eclipse, styrt av magien. */
  readonly eclipse = new EclipseLook();
  private level: PostLevel = { post: true, rays: true, samples: 4 };
  private sceneRT: THREE.WebGLRenderTarget | null = null;
  private chain: THREE.WebGLRenderTarget[] = [];
  private raysRT: THREE.WebGLRenderTarget | null = null;
  private readonly size = new THREE.Vector2();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly tri: THREE.Mesh;
  private readonly sunView = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private rayAmount = 0;

  private readonly bright = pass(
    /* glsl */ `
      uniform sampler2D tMap;
      uniform vec2 uTexel;
      uniform float uThreshold;
      uniform float uKnee;
      varying vec2 vUv;
      vec3 pick(vec2 uv) {
        vec3 c = texture2D(tMap, uv).rgb;
        // Lysstyrken slik øyet ser den, så blå himmel ikke gløder, men sol, ild og magi gjør det
        float b = dot(c, vec3(0.2126, 0.7152, 0.0722)) * 0.75 + max(c.r, max(c.g, c.b)) * 0.25;
        return c * smoothstep(uThreshold, uThreshold + uKnee, b);
      }
      void main() {
        vec3 c = pick(vUv + uTexel * vec2(-1.0, -1.0)) + pick(vUv + uTexel * vec2(1.0, -1.0))
               + pick(vUv + uTexel * vec2(-1.0, 1.0)) + pick(vUv + uTexel * vec2(1.0, 1.0));
        gl_FragColor = vec4(c * 0.25, 1.0);
      }
    `,
    { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: TUNING.threshold }, uKnee: { value: TUNING.knee } },
  );

  private readonly down = pass(
    /* glsl */ `
      uniform sampler2D tMap;
      uniform vec2 uTexel;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tMap, vUv).rgb * 4.0;
        c += texture2D(tMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(1.0, -1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(1.0, 1.0)).rgb;
        gl_FragColor = vec4(c * 0.125, 1.0);
      }
    `,
    { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } },
  );

  /** Forstørrer et lite glødbilde og legger det oppå det neste, større. */
  private readonly up = pass(
    /* glsl */ `
      uniform sampler2D tMap;
      uniform vec2 uTexel;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tMap, vUv + uTexel * vec2(-2.0, 0.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(2.0, 0.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(0.0, -2.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(0.0, 2.0)).rgb;
        c += texture2D(tMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb * 2.0;
        c += texture2D(tMap, vUv + uTexel * vec2(1.0, -1.0)).rgb * 2.0;
        c += texture2D(tMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb * 2.0;
        c += texture2D(tMap, vUv + uTexel * vec2(1.0, 1.0)).rgb * 2.0;
        gl_FragColor = vec4(c / 12.0, 1.0);
      }
    `,
    { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } },
    true,
  );

  private readonly rays = pass(
    /* glsl */ `
      uniform sampler2D tMap;
      uniform vec2 uSun;
      uniform float uAspect;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 toSun = uSun - vUv;
        // Litt ulik start for hver piksel, så trinnene ikke vises som striper
        float j = hash(gl_FragCoord.xy);
        vec3 sum = vec3(0.0);
        float wsum = 0.0;
        for (int i = 0; i < ${TUNING.raySteps}; i++) {
          float t = (float(i) + j) / ${TUNING.raySteps}.0;
          vec2 uv = vUv + toSun * t * 0.92;
          float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
          // Bare lys nær sola blir til stråler
          vec2 d = (uv - uSun) * vec2(uAspect, 1.0);
          float near = 1.0 - smoothstep(0.0, 0.75, length(d));
          float w = 1.0 - t * 0.55;
          sum += texture2D(tMap, uv).rgb * inside * near * near * w;
          wsum += w;
        }
        gl_FragColor = vec4(sum / wsum, 1.0);
      }
    `,
    { tMap: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } },
  );

  private readonly final = pass(
    /* glsl */ `
      uniform sampler2D tScene;
      uniform sampler2D tBloom;
      uniform sampler2D tRays;
      uniform float uBloom;
      uniform vec3 uRayColor;
      uniform vec3 uTint;
      uniform vec3 uShadowTint;
      uniform float uSaturation;
      uniform float uContrast;
      uniform float uVignette;
      // Dimensjonskuttet: endene (a, b), [strek, trukket, gap, skli], [svart-hvitt, negativ, blaff, tid],
      // [bølge-radius, bølge-styrke, bredde/høyde, på], [hale, en piksel]
      uniform vec4 uRiftSeg;
      uniform vec4 uRiftA;
      uniform vec4 uRiftB;
      uniform vec4 uRiftC;
      uniform vec4 uRiftD;
      // Eclipse: [sol x, y, radius, på], [lys bøyes, sol synlig, streker, tid], [streker mot x, y, fargekanter, -], [tusj, negativ, blits, -]
      uniform vec4 uEclA;
      uniform vec4 uEclB;
      uniform vec4 uEclC;
      uniform vec4 uEclD;
      // Gravity Crush: søyla [bunn x, y, topp x, y], [bredde nede, oppe, bøy, på], [rykk, blits, tid, strøm], [bølge-radius, styrke, helling, -]
      uniform vec4 uGravSeg;
      uniform vec4 uGravA;
      uniform vec4 uGravB;
      uniform vec4 uGravC;
      // Demon Skull: [farger tappes, mørke, blaff, på]
      uniform vec4 uDemon;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float rnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 uv = vUv;
        vec3 riftAdd = vec3(0.0);
        vec3 voidCol = vec3(0.0);
        float inVoid = 0.0;
        vec2 fringe = vec2(0.0);
        bool rift = uRiftC.w > 0.5;
        if (rift) {
          float asp = uRiftC.z;
          float px = uRiftD.y;
          float time = uRiftB.w;
          vec2 scale = vec2(asp, 1.0);
          vec2 p = (vUv - 0.5) * scale;
          vec2 ab = uRiftSeg.zw - uRiftSeg.xy;
          float len = max(length(ab), 1e-4);
          vec2 d = ab / len;
          vec2 n = vec2(-d.y, d.x);
          vec2 ap = p - uRiftSeg.xy;
          float t = dot(ap, d) / len;
          float s = dot(ap, n);
          float sg = s < 0.0 ? -1.0 : 1.0;
          float as = abs(s);
          // Formen langs kuttet: full mellom endene, og en lang, spiss hale forbi dem
          float beyond = max(max(-t, t - 1.0), 0.0) * len;
          float prof = 1.0 - smoothstep(0.0, uRiftD.x, beyond);
          prof *= prof;
          // Riften: halv bredde her, litt ujevn og levende
          float g = uRiftA.z * prof * (0.86 + 0.28 * rnoise(vec2(t * len * 9.0, time * 0.8)));
          float open = smoothstep(0.0, 0.003, g);
          // Rommet på hver side sklir langs kuttet, i skiver: mest innerst, mindre utover
          float k = floor(log2(1.0 + as * 20.0));
          float slab = k < 0.5 ? 1.0 : k < 1.5 ? 0.52 : k < 2.5 ? 0.24 : 0.08;
          slab *= 0.8 + 0.4 * hash(vec2(k, sg));
          float shear = uRiftA.w * sg * slab * sqrt(prof);
          // ... og skyves fra hverandre, mest helt inntil
          float push = g * exp(-max(as - g, 0.0) / 0.22);
          vec2 q = p - n * sg * push - d * shear;
          // Trykkbølgen: en rygg av bøyd luft som går ut fra kuttet
          float wave = uRiftC.y * exp(-pow((as - uRiftC.x) / 0.07, 2.0));
          q -= n * sg * wave;
          uv = q / scale + 0.5;
          fringe = d / scale * (abs(shear) * 0.1 + wave * 0.4 + uRiftB.y * 0.003);
          if (as < g) {
            // Tomrommet bak verden: nesten svart, med stjerner og tåke som driver forbi
            inVoid = 1.0;
            float deep = 1.0 - as / max(g, 1e-4);
            vec2 sp = vec2(t * len, s);
            vec2 st = sp * 110.0 + vec2(time * 2.0, 0.0);
            float h = hash(floor(st));
            float star = step(0.88, h) * smoothstep(0.1 + (h - 0.88) * 2.4, 0.0, length(fract(st) - 0.5)) * (0.55 + 0.45 * sin(time * 9.0 + h * 60.0));
            float neb = rnoise(sp * vec2(7.0, 34.0) + vec2(time * 0.7, 0.0)) * rnoise(sp * vec2(17.0, 60.0) - vec2(time * 1.1, 0.0));
            voidCol = mix(vec3(0.05, 0.04, 0.12), vec3(0.004, 0.002, 0.014), smoothstep(0.0, 0.7, deep));
            voidCol += vec3(0.55, 0.3, 1.0) * neb * 0.55 * deep + vec3(0.37, 0.95, 1.0) * neb * neb * neb * 1.6;
            voidCol += vec3(0.9, 0.97, 1.0) * star * deep;
          }
          // Kanten av riften: hvitglødende innerst, så cyan og fiolett
          float e = abs(as - g);
          riftAdd += open * sqrt(prof) * (vec3(1.0) * smoothstep(px * 1.6, 0.0, e) + vec3(0.37, 0.95, 1.0) * exp(-e / 0.006) * 0.9 + vec3(0.55, 0.3, 1.0) * exp(-e / 0.03) * 0.3);
          // Hårfine sprekker der skivene av rommet har forskjøvet seg
          float crack = min(min(abs(as - 0.05), abs(as - 0.15)), abs(as - 0.35));
          riftAdd += vec3(0.75, 0.93, 1.0) * smoothstep(px * 1.3, 0.0, crack) * min(1.0, abs(uRiftA.w) * 14.0) * prof * 0.55;
          // Selve streken: sylskarp, tjukkest på midten, med et kaldt skjær rundt
          float along = t <= 1.0 ? t : 1.0 + beyond / max(uRiftD.x, 1e-3);
          float shown = smoothstep(uRiftA.y + 0.015, uRiftA.y - 0.015, along);
          float lp = prof * shown * (1.0 - open);
          float lw = px + 0.0022 * prof;
          float core = smoothstep(lw, lw * 0.3, as);
          riftAdd += uRiftA.x * lp * (vec3(1.0) * core + vec3(0.45, 0.92, 1.0) * exp(-as / 0.007) * 0.6 + vec3(0.5, 0.4, 1.0) * exp(-as / 0.035) * 0.16);
          // Mens streken trekkes: et glimt i spissen
          if (uRiftA.y < 1.0) {
            vec2 hd = p - (uRiftSeg.xy + ab * uRiftA.y);
            riftAdd += uRiftA.x * vec3(0.85, 0.97, 1.0) * (exp(-length(hd) / 0.012) * 1.6 + exp(-abs(dot(hd, n)) / 0.003) * exp(-abs(dot(hd, d)) / 0.14));
          }
        }
        bool ecl = uEclA.w > 0.5;
        vec2 eclFringe = vec2(0.0);
        if (ecl) {
          float asp = uRiftC.z;
          vec2 scale = vec2(asp, 1.0);
          vec2 p = (uv - 0.5) * scale;
          vec2 d = p - uEclA.xy;
          float r = max(length(d), 1e-4);
          float R = uEclA.z;
          // Lyset bøyes inn mot den svarte sola (sterkest rett utenfor kanten), og
          // gravitasjonsbølger ruller utover himmelen
          float out1 = max(r - R, 0.0);
          float bend = uEclB.x * uEclB.y * R * R * 0.55 / max(r, R * 1.02) * exp(-out1 / (R * 6.0 + 0.05));
          float ring = sin(r * 34.0 / max(R * 6.0, 0.1) - uEclB.w * 3.2) * exp(-out1 / (R * 5.0 + 0.05)) * step(R, r);
          bend += uEclB.x * uEclB.y * ring * 0.006;
          p -= d / r * bend;
          // Sjokkbølgen: en ring av sammenpresset luft som bøyer bildet idet den farer forbi
          if (uEclD.w > 0.001) {
            vec2 sd = p - uEclC.xy;
            float sr = max(length(sd), 1e-4);
            float band = exp(-pow((sr - uEclC.w) / (0.05 + uEclC.w * 0.06), 2.0));
            p -= sd / sr * band * uEclD.w * 0.07;
          }
          // Fargekanter ut fra midten av skjermen
          vec2 cp = (uv - 0.5) * scale;
          eclFringe = cp / scale * uEclC.z * 0.012;
          uv = p / scale + 0.5;
        }
        bool grav = uGravA.w > 0.5;
        float gravIn = 0.0;
        float gravEdge = 0.0;
        vec2 gravFringe = vec2(0.0);
        if (grav) {
          float asp = uRiftC.z;
          vec2 scale = vec2(asp, 1.0);
          vec2 p = (uv - 0.5) * scale;
          vec2 ab = uGravSeg.zw - uGravSeg.xy;
          float len = max(length(ab), 1e-4);
          vec2 d = ab / len;
          vec2 n = vec2(-d.y, d.x);
          vec2 ap = p - uGravSeg.xy;
          float t = dot(ap, d) / len;
          float s = dot(ap, n);
          float hw = max(mix(uGravA.x, uGravA.y, clamp(t, 0.0, 1.0)), 1e-4);
          float x = s / hw;
          // Bunnen av søyla er en flat sirkel på bakken: den nære halvdelen henger under midten
          float low = -uGravA.x * uGravC.z * sqrt(max(1.0 - x * x, 0.0)) / len;
          gravIn = smoothstep(1.02, 0.94, abs(x)) * smoothstep(low - 0.02, low + 0.03, t) * (1.0 - smoothstep(0.82, 1.08, t));
          gravEdge = gravIn * smoothstep(0.72, 0.99, abs(x));
          float time = uGravB.z;
          float flow = uGravB.w;
          // Som å se gjennom et glassrør: bildet presses sammen ut mot kantene, og lufta dirrer oppover
          float bend = uGravA.z * gravIn;
          float h1 = rnoise(vec2(x * 5.0 + 3.0, t * len * 16.0 - time * flow * 2.6));
          float h2 = rnoise(vec2(x * 13.0 - 7.0, t * len * 40.0 - time * flow * 5.2));
          p -= n * hw * bend * (0.045 * x * abs(x) + (h1 - 0.5) * 0.022 + (h2 - 0.5) * 0.009);
          p += d * bend * ((h1 - 0.5) * 0.007 + (h2 - 0.5) * 0.003);
          // Smellet: alt i søyla rykkes ned mot bakken
          p += d * uGravB.x * gravIn * 0.014 * smoothstep(0.0, 0.25, t);
          // Trykkbølgen: en ring av sammenpresset luft som farer ut langs bakken
          if (uGravC.y > 0.001) {
            vec2 q = p - uGravSeg.xy;
            q.y /= max(uGravC.z, 0.12);
            float qr = max(length(q), 1e-4);
            float band = exp(-pow((qr - uGravC.x) / (0.035 + uGravC.x * 0.1), 2.0));
            vec2 dir = normalize(vec2(q.x, q.y * uGravC.z));
            p -= dir * band * uGravC.y * 0.028;
            gravFringe = dir / scale * band * uGravC.y * 0.006;
          }
          gravFringe += d / scale * uGravB.x * gravIn * 0.002 + n / scale * bend * x * 0.0012;
          uv = p / scale + 0.5;
        }
        vec3 col = texture2D(tScene, uv).rgb;
        if (grav) {
          col.r = texture2D(tScene, uv + gravFringe).r;
          col.b = texture2D(tScene, uv - gravFringe).b;
        }
        if (ecl && uEclC.z > 0.001) {
          col.r = texture2D(tScene, uv + eclFringe).r;
          col.b = texture2D(tScene, uv - eclFringe).b;
        }
        if (rift) {
          col.r = texture2D(tScene, uv + fringe).r;
          col.b = texture2D(tScene, uv - fringe).b;
        }
        vec3 glow = texture2D(tBloom, uv).rgb * uBloom * 0.3;
        vec3 ray = texture2D(tRays, uv).rgb * uRayColor;
        // Lyset legges på mykt, så lyse flater ikke brenner ut til hvitt
        col = 1.0 - (1.0 - col) * (1.0 - min(glow, 1.0)) * (1.0 - min(ray, 1.0));
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(lum), col, uSaturation);
        col = (col - 0.5) * uContrast + 0.5;
        col *= uTint;
        col += uShadowTint * (1.0 - smoothstep(0.0, 0.55, lum));
        vec2 p = vUv - 0.5;
        col *= 1.0 - uVignette * smoothstep(0.25, 0.95, dot(p, p) * 2.0);
        if (rift) {
          // Verden som tusjtegning: hardt svart-hvitt, og negativ i de harde bildene
          float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float mono = max(uRiftB.x, uRiftB.y);
          vec2 vp = vUv - 0.5;
          vec3 ink = vec3(clamp((l2 - 0.5) * 1.7 + 0.42, 0.0, 1.0)) * vec3(0.9, 0.94, 1.0);
          // Mørkere ut mot kantene, så riften er det lyseste i bildet
          ink *= 1.0 - 0.75 * smoothstep(0.1, 0.8, dot(vp, vp) * 2.0);
          col = mix(col, ink, mono);
          col = mix(col, 1.0 - col, uRiftB.y);
          col = mix(col, voidCol, inVoid);
          col += riftAdd + uRiftB.z * vec3(0.85, 0.95, 1.0);
        }
        if (ecl) {
          vec2 scale = vec2(uRiftC.z, 1.0);
          vec2 p = (vUv - 0.5) * scale;
          // Fartsstreker: tynne, hvite kiler langs kantene som peker inn mot planeten
          if (uEclB.z > 0.001) {
            vec2 d = p - uEclC.xy;
            float ang = atan(d.y, d.x);
            float rr = length(d);
            float slot = floor(ang * 70.0);
            float h = hash(vec2(slot, floor(uEclB.w * 18.0)));
            float w = fract(ang * 70.0);
            float thin = smoothstep(0.32, 0.0, abs(w - 0.5) - 0.08 * h) * step(0.72, h);
            float reach = 0.5 + 0.4 * hash(vec2(slot, 3.0));
            float edge = smoothstep(reach, reach + 0.3, rr);
            col = mix(col, vec3(1.0, 0.98, 0.93), thin * edge * uEclB.z * 0.55);
          }
          // Nedslaget: ett negativt bilde, så tusj i indigo og gull, og en hvit-gull blits
          col = mix(col, 1.0 - col, uEclD.y);
          float l3 = dot(col, vec3(0.2126, 0.7152, 0.0722));
          vec3 duo = mix(vec3(0.06, 0.05, 0.19), vec3(1.0, 0.93, 0.72), smoothstep(0.1, 0.42, l3));
          col = mix(col, duo, uEclD.x);
          col += uEclD.z * vec3(1.0, 0.92, 0.72);
          if (uEclD.w > 0.001) {
            // En tynn, lys kant fremst på sjokkbølgen
            float sr = length(p - uEclC.xy);
            col += exp(-pow((sr - uEclC.w) / (0.012 + uEclC.w * 0.012), 2.0)) * uEclD.w * vec3(1.0, 0.94, 0.8) * 0.35;
          }
        }
        if (grav) {
          // Lufta i søyla har et kjølig, fiolett skjær, og nedslaget blinker fiolett-hvitt fra bakken
          col = mix(col, col * vec3(0.84, 0.74, 1.08) + vec3(0.07, 0.035, 0.15), uGravA.z * gravIn * 0.6);
          col += vec3(0.42, 0.26, 0.85) * gravEdge * uGravA.z * 0.1;
          vec2 fp = ((vUv - 0.5) * vec2(uRiftC.z, 1.0) - uGravSeg.xy);
          fp.y /= max(uGravC.z, 0.12) * 2.2;
          float fr = length(fp) / max(uGravA.x, 0.02);
          col += uGravB.y * vec3(0.8, 0.66, 1.0) * (0.08 + 0.36 * exp(-fr * fr * 0.55));
        }
        if (uDemon.w > 0.5) {
          // Fargene tappes ut av verden, men det blodrøde og sjelenes blågrønne står igjen
          float l4 = dot(col, vec3(0.2126, 0.7152, 0.0722));
          float red = smoothstep(0.08, 0.32, col.r - max(col.g, col.b));
          // Himmelblått er ikke sjelefarge: grønt må veie minst like tungt som blått
          float teal = smoothstep(0.06, 0.22, min(col.g, col.b) - col.r) * smoothstep(0.25, 0.6, min(col.g, col.b))
            * smoothstep(-0.02, 0.06, col.g - col.b * 0.92);
          vec3 grey = vec3(l4) * vec3(0.86, 0.84, 0.92);
          col = mix(col, grey, uDemon.x * (1.0 - max(red, teal)));
          vec2 dv = vUv - 0.5;
          float rim = smoothstep(0.08, 0.75, dot(dv, dv) * 2.0);
          col *= 1.0 - uDemon.x * 0.45 * rim;
          // Smellet: bildet mørkner et blunk, og kantene blør rødt
          col *= 1.0 - uDemon.y * (0.3 + 0.35 * rim);
          col += uDemon.z * vec3(0.5, 0.02, 0.05) * (0.06 + 0.5 * rim);
        }
        // Ørlite støy, så himmelen ikke får striper i de myke overgangene
        col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }
    `,
    {
      tScene: { value: null },
      tBloom: { value: null },
      tRays: { value: null },
      uBloom: { value: 0.5 },
      uRayColor: { value: new THREE.Vector3() },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uShadowTint: { value: new THREE.Vector3() },
      uSaturation: { value: 1 },
      uContrast: { value: 1 },
      uVignette: { value: TUNING.vignette },
      uRiftSeg: { value: new THREE.Vector4() },
      uRiftA: { value: new THREE.Vector4() },
      uRiftB: { value: new THREE.Vector4() },
      uRiftC: { value: new THREE.Vector4() },
      uRiftD: { value: new THREE.Vector4() },
      uEclA: { value: new THREE.Vector4() },
      uEclB: { value: new THREE.Vector4() },
      uEclC: { value: new THREE.Vector4() },
      uEclD: { value: new THREE.Vector4() },
      uGravSeg: { value: new THREE.Vector4() },
      uGravA: { value: new THREE.Vector4() },
      uGravB: { value: new THREE.Vector4(0, 0, 0, 1) },
      uGravC: { value: new THREE.Vector4() },
      uDemon: { value: new THREE.Vector4() },
    },
  );

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.tri = new THREE.Mesh(geo, this.final);
    this.tri.frustumCulled = false;
  }

  setLevel(level: PostLevel): void {
    if (level.post === this.level.post && level.rays === this.level.rays && level.samples === this.level.samples) return;
    this.level = { ...level };
    this.dispose();
  }

  /** Setter fargegraderingen for dette bildet. */
  setLook(look: PostLook): void {
    const u = this.final.uniforms;
    (u.uTint.value as THREE.Vector3).fromArray(look.tint);
    (u.uShadowTint.value as THREE.Vector3).fromArray(look.shadowTint);
    u.uSaturation.value = look.saturation;
    u.uContrast.value = look.contrast;
    u.uBloom.value = look.bloom;
    this.rayAmount = look.rays;
    this.rayTint.fromArray(look.rayColor);
  }
  private readonly rayTint = new THREE.Vector3(1, 0.9, 0.7);

  private dispose(): void {
    this.sceneRT?.dispose();
    this.raysRT?.dispose();
    for (const t of this.chain) t.dispose();
    this.sceneRT = null;
    this.raysRT = null;
    this.chain = [];
  }

  private build(w: number, h: number): void {
    this.dispose();
    const scene = new THREE.WebGLRenderTarget(w, h, { samples: this.level.samples, depthBuffer: true, stencilBuffer: false, generateMipmaps: false });
    // Dette merket får three til å legge på lysstyrke og skjermfarger her,
    // akkurat som når det tegnes rett på skjermen.
    (scene as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    scene.texture.colorSpace = THREE.SRGBColorSpace;
    // Lagres som vanlige skjermfarger (ingen omregning fram og tilbake)
    scene.texture.internalFormat = 'RGBA8';
    this.sceneRT = scene;
    let cw = w;
    let ch = h;
    for (let i = 0; i < TUNING.levels; i++) {
      cw = Math.max(2, Math.round(cw / 2));
      ch = Math.max(2, Math.round(ch / 2));
      this.chain.push(new THREE.WebGLRenderTarget(cw, ch, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }));
    }
    const q = this.chain[1]!;
    this.raysRT = new THREE.WebGLRenderTarget(q.width, q.height, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false });
  }

  private draw(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.tri.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.tri, this.cam);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sunDirection: THREE.Vector3): void {
    const r = this.renderer;
    const rift = this.rift;
    const ecl = this.eclipse;
    // Kuttet tegnes i etterbehandlingen, så den kjøres så lenge det varer, også når den ellers er av
    const grav = this.gravity;
    const demon = this.demon;
    if (!this.level.post && !rift.on && !ecl.on && !grav.on && !demon.on) {
      r.setRenderTarget(null);
      r.render(scene, camera);
      return;
    }
    r.getDrawingBufferSize(this.size);
    const w = Math.max(2, Math.floor(this.size.x));
    const h = Math.max(2, Math.floor(this.size.y));
    if (!this.sceneRT || this.sceneRT.width !== w || this.sceneRT.height !== h) this.build(w, h);
    const sceneRT = this.sceneRT!;

    r.setRenderTarget(sceneRT);
    r.render(scene, camera);

    const autoClear = r.autoClear;
    r.autoClear = false;

    // 1. Lyse områder i halv størrelse
    const c = this.chain;
    this.bright.uniforms.tMap.value = sceneRT.texture;
    (this.bright.uniforms.uTexel.value as THREE.Vector2).set(1 / w, 1 / h);
    this.draw(this.bright, c[0]!);

    // 2. Krymp i trinn
    for (let i = 1; i < c.length; i++) {
      const src = c[i - 1]!;
      this.down.uniforms.tMap.value = src.texture;
      (this.down.uniforms.uTexel.value as THREE.Vector2).set(1 / src.width, 1 / src.height);
      this.draw(this.down, c[i]!);
    }

    // 3. Solstråler fra de lyse områdene (før gløden legges sammen), tegnet i kvart størrelse
    let rayOn = 0;
    if (this.level.rays && this.rayAmount > 0.001) {
      camera.getWorldDirection(this.fwd);
      const facing = this.fwd.dot(sunDirection);
      // Bare når sola er foran deg; strålene toner ut når du snur deg bort
      rayOn = THREE.MathUtils.smoothstep(facing, 0.15, 0.6) * this.rayAmount;
      if (rayOn > 0.001) {
        this.sunView.copy(camera.position).addScaledVector(sunDirection, 500).project(camera);
        (this.rays.uniforms.uSun.value as THREE.Vector2).set(this.sunView.x * 0.5 + 0.5, this.sunView.y * 0.5 + 0.5);
        this.rays.uniforms.uAspect.value = w / h;
        this.rays.uniforms.tMap.value = c[0]!.texture;
        this.draw(this.rays, this.raysRT);
      }
    }
    if (rayOn <= 0.001) {
      r.setRenderTarget(this.raysRT);
      r.clear(true, false, false);
    }

    // 4. Legg glødbildene sammen igjen, fra minst til størst
    for (let i = c.length - 1; i > 0; i--) {
      const src = c[i]!;
      this.up.uniforms.tMap.value = src.texture;
      (this.up.uniforms.uTexel.value as THREE.Vector2).set(0.5 / src.width, 0.5 / src.height);
      this.draw(this.up, c[i - 1]!);
    }

    // 5. Ferdig bilde
    const u = this.final.uniforms;
    u.tScene.value = sceneRT.texture;
    u.tBloom.value = c[0]!.texture;
    u.tRays.value = this.raysRT!.texture;
    (u.uRayColor.value as THREE.Vector3).copy(this.rayTint).multiplyScalar(rayOn * 1.3);
    (u.uRiftSeg.value as THREE.Vector4).set(rift.a.x, rift.a.y, rift.b.x, rift.b.y);
    (u.uRiftA.value as THREE.Vector4).set(rift.line, rift.draw, rift.gap, rift.shear);
    (u.uRiftB.value as THREE.Vector4).set(rift.mono, rift.invert, rift.flash, rift.time % 600);
    (u.uRiftC.value as THREE.Vector4).set(rift.waveR, rift.waveK, w / h, rift.on ? 1 : 0);
    (u.uRiftD.value as THREE.Vector4).set(rift.tail, 1 / h, 0, 0);
    (u.uEclA.value as THREE.Vector4).set(ecl.sun.x, ecl.sun.y, ecl.radius, ecl.on ? 1 : 0);
    (u.uEclB.value as THREE.Vector4).set(ecl.lens, ecl.sunOn, ecl.lines, ecl.time % 600);
    (u.uEclC.value as THREE.Vector4).set(ecl.focus.x, ecl.focus.y, ecl.aberr, ecl.shock);
    (u.uEclD.value as THREE.Vector4).set(ecl.duo, ecl.invert, ecl.flash, ecl.shockAmount);
    (u.uGravSeg.value as THREE.Vector4).set(grav.base.x, grav.base.y, grav.top.x, grav.top.y);
    (u.uGravA.value as THREE.Vector4).set(grav.widthBase, grav.widthTop, grav.bend, grav.on ? 1 : 0);
    (u.uGravB.value as THREE.Vector4).set(grav.smear, grav.flash, grav.time % 600, grav.flow);
    (u.uGravC.value as THREE.Vector4).set(grav.shock, grav.shockAmount, grav.tilt, 0);
    (u.uDemon.value as THREE.Vector4).set(demon.drain, demon.dark, demon.flash, demon.on ? 1 : 0);
    this.draw(this.final, null);
    r.autoClear = autoClear;
  }
}
