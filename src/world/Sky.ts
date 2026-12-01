import * as THREE from 'three';

const NOISE = /* glsl */ `
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y);
    float b = mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y);
    return mix(a, b, f.z);
  }
  // «Blomkål»: runde puffer i flere størrelser
  float billow(vec3 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += (1.0 - abs(noise(p) * 2.0 - 1.0)) * amp;
      p = p * 2.03 + 17.0;
      amp *= 0.5;
    }
    return v;
  }
`;

/** Så lavt under horisonten og helt opp til toppen dekker skybildet. */
const EL_MIN = -0.06;
const EL_MAX = Math.PI / 2;

/**
 * Skyene males til et eget bilde (hele himmelen brettet ut), og himmelen
 * leser fra det. Skyene driver sakte, så bildet trenger bare å males på
 * nytt noen ganger i sekundet, og himmelen koster nesten ingenting å tegne.
 */
export class CloudLayer {
  readonly target: THREE.WebGLRenderTarget;
  readonly uniforms = {
    uDrift: { value: new THREE.Vector3() },
    sunDir: { value: new THREE.Vector3(0.6, 0.7, 0.4).normalize() },
    /** Hvor mye av himmelen som er dekket (0 = noen få godværsskyer, 1 = helt overskyet). */
    uCover: { value: 0.2 },
    /** Fargen der sola treffer skyene, og i skyggen under dem. */
    uLit: { value: new THREE.Color(1, 0.99, 0.95) },
    uShade: { value: new THREE.Color(0.5, 0.6, 0.8) },
  };
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly prevScissor = new THREE.Vector4();
  private slice = 0;
  private initialized = false;

  constructor(width = 1024, height = 384) {
    this.target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.target.texture.wrapS = THREE.RepeatWrapping;
    this.target.texture.wrapT = THREE.ClampToEdgeWrapping;
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uDrift;
        uniform vec3 sunDir;
        uniform float uCover;
        uniform vec3 uLit;
        uniform vec3 uShade;
        varying vec2 vUv;
        ${NOISE}
        void main() {
          float az = (vUv.x - 0.5) * 6.28318530718;
          float el = mix(${EL_MIN.toFixed(4)}, ${EL_MAX.toFixed(4)}, vUv.y);
          vec3 dir = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
          vec3 flat3 = vec3(cos(az), 0.0, sin(az));
          vec3 drift = uDrift;
          float c = uCover;

          // Store skytårn som reiser seg fra horisonten, med flat bunn. Flere og høyere jo mer overskyet.
          float base = 0.045 + noise(flat3 * 1.3 + 5.0) * 0.05;
          float bank = noise(flat3 * 1.7 + drift * 3.0) * 0.6 + noise(flat3 * 4.1 + 9.0 + drift * 3.0) * 0.4;
          float heap = billow(flat3 * 2.6 + 2.0 + drift * 3.0);
          float tall = smoothstep(0.4 - c * 0.4, 0.75 - c * 0.35, bank) * (0.12 + heap * 0.55) * (0.62 + c * 0.5);
          float puff = billow(dir * 5.0 + drift * 6.0);
          float topEdge = base + tall * 0.8 + (puff - 0.45) * 0.11 * smoothstep(0.0, 0.1, tall);
          float wob = (billow(dir * 5.0 + 31.0) - 0.5) * 0.03;
          float inside = smoothstep(0.0, 0.012, topEdge - el) * smoothstep(-0.02, 0.012, el - base - wob) * smoothstep(0.012, 0.05, topEdge - base);
          // Lyst øverst og mot sola, blågrått nederst
          float up = clamp((el - base) / max(tall, 0.001), 0.0, 1.0);
          float towardSun = dot(flat3, normalize(vec3(sunDir.x, 0.0001, sunDir.z))) * 0.5 + 0.5;
          float lit = up * 1.1 + (billow(dir * 9.0 + 3.0 + drift * 6.0) - 0.5) * 0.9 + towardSun * 0.25 - 0.1;
          lit = smoothstep(0.22, 0.5, lit);
          vec3 col = mix(mix(uShade, mix(uShade, uLit, 0.45), up), uLit, lit);
          float alpha = inside;

          // Lette skyer høyere oppe. Når det skyer til, vokser de sammen til et dekke.
          vec3 p = dir * 2.6 + drift * 8.0;
          float d = noise(p) * 0.6 + noise(p * 2.2 + 4.0) * 0.25 + billow(p * 2.5) * 0.22;
          float edge = mix(0.67, 0.3, c);
          float low = mix(0.25, 0.02, c);
          float small = smoothstep(edge, edge + 0.05, d) * smoothstep(low, low + 0.25, dir.y);
          vec3 q = p + sunDir * 0.14;
          float d2 = noise(q) * 0.6 + noise(q * 2.2 + 4.0) * 0.25 + billow(q * 2.5) * 0.22;
          float lit2 = smoothstep(0.3, 0.75, (d - d2) * 6.0 + 0.6 - c * 0.25);
          vec3 smallCol = mix(mix(uShade, uLit, 0.3), uLit, lit2);
          col = mix(col, smallCol, small * (1.0 - alpha * 0.6));
          alpha = max(alpha, small);

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  /**
   * Maler skyene på nytt i striper fordelt over `slices` bilder, så det ikke blir
   * et tungt GPU-hopp hvert sjette bilde. Første gang tegnes hele himmelen med én gang.
   */
  render(gl: THREE.WebGLRenderer, slices = 8): void {
    const prev = gl.getRenderTarget();
    const prevAutoClear = gl.autoClear;
    gl.setRenderTarget(this.target);
    if (!this.initialized || slices <= 1) {
      this.initialized = true;
      gl.render(this.scene, this.camera);
      gl.setRenderTarget(prev);
      return;
    }
    const prevScissorTest = gl.getScissorTest();
    gl.getScissor(this.prevScissor);
    const w = this.target.width;
    const h = this.target.height;
    const x0 = Math.floor((this.slice * w) / slices);
    const x1 = Math.floor(((this.slice + 1) * w) / slices);
    this.slice = (this.slice + 1) % slices;
    gl.autoClear = false;
    gl.setScissorTest(true);
    gl.setScissor(x0, 0, x1 - x0, h);
    gl.render(this.scene, this.camera);
    gl.setScissor(this.prevScissor);
    gl.setScissorTest(prevScissorTest);
    gl.autoClear = prevAutoClear;
    gl.setRenderTarget(prev);
  }
}

/**
 * Malt himmel: dyp blå øverst og lys ved horisonten, store cumulusskyer med
 * lys topp og blågrå underside som driver med vinden, en myk sol med varm
 * dis rundt, og de første stjernene når det skumrer.
 */
export function createSky(sunDirection: THREE.Vector3): THREE.Mesh {
  const clouds = new CloudLayer();
  clouds.uniforms.sunDir.value.copy(sunDirection).normalize();
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color('#2166d1') },
      horizonColor: { value: new THREE.Color('#bde3f8') },
      bottomColor: { value: new THREE.Color('#9eccb3') },
      sunDir: clouds.uniforms.sunDir,
      sunColor: { value: new THREE.Color('#fff2c4') },
      uClouds: { value: clouds.target.texture },
      /** Hvor godt skyene synes (tåka visker dem ut). */
      uCloudAlpha: { value: 1 },
      /** Hvor godt stjernene synes (0 om dagen). */
      uStars: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform sampler2D uClouds;
      uniform float uCloudAlpha;
      uniform float uStars;
      varying vec3 vDir;
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        // Lys ved horisonten, midtblå et stykke opp, dyp blå i toppen
        vec3 mid = mix(horizonColor, topColor, 0.62);
        vec3 col = mix(horizonColor, mid, smoothstep(0.0, 0.3, h));
        col = mix(col, topColor, smoothstep(0.22, 0.95, h));
        col = mix(col, bottomColor, clamp(-dir.y * 4.0, 0.0, 1.0));

        float el = asin(clamp(dir.y, -1.0, 1.0));
        vec2 uv = vec2(atan(dir.z, dir.x) / 6.28318530718 + 0.5, (el - ${EL_MIN.toFixed(4)}) / ${(EL_MAX - EL_MIN).toFixed(4)});
        vec4 cloud = uv.y > 0.0 ? texture2D(uClouds, uv) : vec4(0.0);
        float ca = cloud.a * uCloudAlpha;

        // De første stjernene, øverst på himmelen
        if (uStars > 0.01) {
          vec2 g = vec2(atan(dir.z, dir.x) * 60.0, el * 95.0);
          vec2 cell = floor(g);
          float r = hash2(cell);
          vec2 at = fract(g) - 0.5 - (vec2(hash2(cell + 3.0), hash2(cell + 7.0)) - 0.5) * 0.6;
          float star = step(0.93, r) * smoothstep(0.09, 0.0, length(at)) * smoothstep(0.25, 0.7, dir.y);
          col += vec3(1.0, 0.97, 0.9) * star * uStars * (1.0 - ca);
        }

        // Sola: varm dis rundt og en lys skive, gjemt bak skyene
        float s = max(dot(dir, sunDir), 0.0);
        col += sunColor * (pow(s, 700.0) * 1.5 * (1.0 - ca) + pow(s, 8.0) * 0.14 * (1.0 - ca * 0.5));
        // Skyene foran sola får en lys kant
        vec3 cc = cloud.rgb + sunColor * pow(s, 24.0) * 0.18;
        col = mix(col, cc, ca);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), material);
  sky.name = 'sky';
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  sky.userData.clouds = clouds;
  return sky;
}
