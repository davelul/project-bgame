import * as THREE from 'three';

/**
 * Malt himmel til forhåndsvisningen: dyp blå øverst, lys ved horisonten, og
 * store cumulusskyer med lys topp og blågrå underside som driver sakte.
 */
export function createPaintedSky(sunDirection: THREE.Vector3): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      /** Formørkelse (Eclipse): himmelen blir dyp indigo med stjerner midt på dagen. */
      uDark: { value: 0 },
      sunDir: { value: sunDirection.clone().normalize() },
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
      uniform float uTime;
      uniform float uDark;
      uniform vec3 sunDir;
      varying vec3 vDir;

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

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 top = vec3(0.13, 0.40, 0.82);
        vec3 mid = vec3(0.30, 0.62, 0.93);
        vec3 horizon = vec3(0.74, 0.89, 0.97);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.3, h));
        col = mix(col, top, smoothstep(0.22, 0.95, h));

        // Varm dis rundt sola
        float sun = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.93, 0.75) * (pow(sun, 8.0) * 0.14 + pow(sun, 700.0) * 1.5);

        if (dir.y > -0.02) {
          float el = asin(clamp(dir.y, -1.0, 1.0));
          vec3 flat3 = normalize(vec3(dir.x, 0.0, dir.z));
          vec3 drift = vec3(uTime * 0.004, 0.0, uTime * 0.002);

          // Store skytårn som reiser seg fra horisonten, med flat bunn
          float base = 0.045 + noise(flat3 * 1.3 + 5.0) * 0.05;
          float bank = noise(flat3 * 1.7 + drift * 3.0) * 0.6 + noise(flat3 * 4.1 + 9.0 + drift * 3.0) * 0.4;
          float heap = billow(flat3 * 2.6 + 2.0 + drift * 3.0);
          float tall = smoothstep(0.4, 0.75, bank) * (0.12 + heap * 0.55) * 0.62;
          float puff = billow(dir * 5.0 + drift * 6.0);
          float topEdge = base + tall * 0.8 + (puff - 0.45) * 0.11 * smoothstep(0.0, 0.1, tall);
          float wob = (billow(dir * 5.0 + 31.0) - 0.5) * 0.03;
          float inside = smoothstep(0.0, 0.012, topEdge - el) * smoothstep(-0.02, 0.012, el - base - wob) * smoothstep(0.012, 0.05, topEdge - base);
          // Lyst øverst og mot sola, blågrått nederst
          float up = clamp((el - base) / max(tall, 0.001), 0.0, 1.0);
          float towardSun = dot(flat3, normalize(vec3(sunDir.x, 0.0, sunDir.z))) * 0.5 + 0.5;
          float lit = up * 1.1 + (billow(dir * 9.0 + 3.0 + drift * 6.0) - 0.5) * 0.9 + towardSun * 0.25 - 0.1;
          lit = smoothstep(0.22, 0.5, lit);
          vec3 shade = mix(vec3(0.50, 0.60, 0.80), vec3(0.66, 0.76, 0.90), up);
          vec3 c = mix(shade, vec3(1.0, 0.99, 0.95), lit);
          col = mix(col, c, inside);

          // Små, lette skyer høyere oppe
          vec3 p = dir * 2.6 + drift * 8.0;
          float d = noise(p) * 0.6 + noise(p * 2.2 + 4.0) * 0.25 + billow(p * 2.5) * 0.22;
          float small = smoothstep(0.66, 0.71, d) * smoothstep(0.25, 0.5, dir.y);
          float d2 = noise(p + sunDir * 0.14) * 0.6 + noise((p + sunDir * 0.14) * 2.2 + 4.0) * 0.25 + billow((p + sunDir * 0.14) * 2.5) * 0.22;
          float lit2 = smoothstep(0.3, 0.75, (d - d2) * 6.0 + 0.6);
          col = mix(col, mix(vec3(0.62, 0.72, 0.88), vec3(1.0, 0.99, 0.96), lit2), small);
        }
        if (dir.y < 0.0) col = mix(col, vec3(0.62, 0.80, 0.70), smoothstep(0.0, -0.2, dir.y));
        if (uDark > 0.001) {
          // Formørkelses-skumring: skyene blir mørke silhuetter med fiolett kant, og stjernene kommer fram
          float lum = dot(col, vec3(0.3, 0.5, 0.2));
          vec3 night = mix(vec3(0.16, 0.13, 0.34), vec3(0.04, 0.04, 0.13), smoothstep(0.0, 0.7, h)) + vec3(0.2, 0.14, 0.4) * smoothstep(0.55, 1.0, lum) * 0.6;
          vec2 g = vec2(atan(dir.z, dir.x) * 70.0, asin(clamp(dir.y, -1.0, 1.0)) * 110.0);
          vec2 cell = floor(g);
          float r = hash(vec3(cell, 1.0));
          float star = step(0.94, r) * smoothstep(0.1, 0.0, length(fract(g) - 0.5)) * smoothstep(0.08, 0.4, dir.y) * (0.6 + 0.4 * sin(uTime * 3.0 + r * 50.0));
          night += vec3(1.0, 0.95, 0.88) * star;
          col = mix(col, night, uDark);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'painted-sky';
  return mesh;
}
