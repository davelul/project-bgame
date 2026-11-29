import * as THREE from 'three';
import { BROOK, WORLD } from './layout';
import { brookBed } from './terrainHeight';

/**
 * Bekken: et smalt bånd av vann som følger bekkefaret fra kilden i åsene
 * og ned i dammen. Vannet glitrer og strømmer nedover (i shaderen), og
 * det er små kvitre-hvite skumflekker der det renner fort.
 */
export class Brook {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = { uTime: { value: 0 } };

  constructor() {
    const pts = BROOK.points;
    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    // Hele lengden, så vi vet hvor langt ned (t) hvert punkt er
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    const pointAt = (dist: number): [number, number] => {
      let left = Math.max(0, Math.min(total, dist));
      for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
        if (left <= l || i === pts.length - 1) {
          const k = Math.min(1, left / l);
          return [pts[i - 1]![0] + (pts[i]![0] - pts[i - 1]![0]) * k, pts[i - 1]![1] + (pts[i]![1] - pts[i - 1]![1]) * k];
        }
        left -= l;
      }
      return [pts[0]![0], pts[0]![1]];
    };
    const step = 0.8;
    const half = BROOK.width * 0.85;
    const { pond } = WORLD;
    let run = 0;
    let rows = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1]!;
      const [bx, bz] = pts[i]!;
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.ceil(len / step));
      for (let s = 0; s < n; s++) {
        const k = s / n;
        const x = ax + (bx - ax) * k;
        const z = az + (bz - az) * k;
        const d = run + len * k;
        const t = d / total;
        // Litt bredere og smalere her og der
        const w = half * (0.85 + Math.sin(d * 0.37) * 0.12 + Math.sin(d * 0.11) * 0.08);
        // Retningen over et par meter, så svingene blir myke
        const p0 = pointAt(d - 2);
        const p1 = pointAt(d + 2);
        const tl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
        const nx = -(p1[1] - p0[1]) / tl;
        const nz = (p1[0] - p0[0]) / tl;
        const y = brookBed(t) + BROOK.water;
        positions.push(x + nx * w, y, z + nz * w, x - nx * w, y, z - nz * w);
        uvs.push(0, d, 1, d);
        if (rows > 0) {
          const a = (rows - 1) * 2;
          index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
        rows++;
        // Stopp når bekken er godt ute i dammen
        if (Math.hypot(x - pond.x, z - pond.z) < pond.radius * 0.6) break;
      }
      run += len;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(index);
    geo.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      color: '#4cc0ea',
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.8,
      emissive: '#0b3a55',
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vFlow;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vFlow = uv;
          transformed.y += sin(uv.y * 2.1 - uTime * 4.0) * 0.025;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vFlow;')
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
          // Strømmen: striper som renner nedover, og glitter
          float along = vFlow.y * 1.6 - uTime * 2.4;
          float across = (vFlow.x - 0.5) * 6.0;
          float ripple = sin(along * 2.0 + sin(across * 1.3 + vFlow.y * 0.7) * 1.5) * sin(across * 2.2 + along * 0.6);
          float foam = smoothstep(0.82, 1.0, ripple);
          float edge = smoothstep(0.38, 0.5, abs(vFlow.x - 0.5));
          gl_FragColor.rgb += vec3(0.85, 0.97, 1.0) * (foam * 0.35 + pow(max(0.0, ripple), 30.0) * 0.6);
          gl_FragColor.a *= 1.0 - edge * 0.7;`,
        );
    };
    material.customProgramCacheKey = () => 'brook-water';
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'brook';
  }

  update(time: number): void {
    this.uniforms.uTime.value = time;
  }
}
