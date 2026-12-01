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

export class PostFx {
  /** Dimensjonskuttet, styrt av magien. */
  readonly rift = new RiftLook();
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
        vec3 col = texture2D(tScene, uv).rgb;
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
    // Kuttet tegnes i etterbehandlingen, så den kjøres så lenge det varer, også når den ellers er av
    if (!this.level.post && !rift.on) {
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
    this.draw(this.final, null);
    r.autoClear = autoClear;
  }
}
