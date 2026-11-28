import * as THREE from 'three';
import { WORLD } from './layout';

/**
 * Dammen: en lavpoly vannflate som bølger forsiktig og glitrer i sola.
 * Bølgene regnes ut i shaderen, og flat shading gir glitrende fasetter.
 */
export class Pond {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = { uTime: { value: 0 } };
  private readonly floaters: { obj: THREE.Object3D; baseY: number }[] = [];

  constructor() {
    const { pond } = WORLD;
    const size = pond.radius * 2.6;
    const geo = new THREE.PlaneGeometry(size, size, 36, 36);
    geo.rotateX(-Math.PI / 2);

    const material = new THREE.MeshStandardMaterial({
      color: '#3fb6e8',
      roughness: 0.08,
      metalness: 0.15,
      transparent: true,
      opacity: 0.82,
      flatShading: true,
      emissive: '#0a3550',
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.uniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec2 vLocal;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vLocal = position.xz;
          transformed.y += sin(position.x * 1.3 + uTime * 1.4) * 0.04
                         + sin(position.z * 1.7 - uTime * 1.1) * 0.035
                         + sin((position.x + position.z) * 2.6 + uTime * 2.3) * 0.015;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vLocal;\nuniform float uTime;`)
        .replace(
          '#include <dithering_fragment>',
          `#include <dithering_fragment>
          vec2 q = vLocal * 3.1;
          float n = sin(q.x * 1.7 + sin(q.y * 1.3 + uTime * 0.7) * 2.0 + uTime * 1.3)
                  * sin(q.y * 2.3 + sin(q.x * 0.9 - uTime * 0.5) * 2.0 - uTime * 0.9);
          float sparkle = pow(max(0.0, n), 40.0);
          gl_FragColor.rgb += vec3(0.9, 1.0, 1.0) * sparkle * 0.7;`,
        );
    };
    material.customProgramCacheKey = () => 'pond-water';

    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.position.set(pond.x, pond.waterLevel, pond.z);
    this.mesh.receiveShadow = true;
    this.mesh.name = 'pond';

    // Små vannliljer
    const padGeo = new THREE.CircleGeometry(0.35, 7);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshStandardMaterial({ color: '#4fae4a', flatShading: true, roughness: 0.7 });
    const flowerMat = new THREE.MeshStandardMaterial({ color: '#ffc0e0', flatShading: true, emissive: '#331122' });
    const pads: [number, number][] = [[-2, 1.2], [1.5, -1.8], [2.4, 1.6], [-0.6, -2.6], [0.4, 0.4]];
    for (const [px, pz] of pads) {
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(px, 0.03, pz);
      pad.rotation.y = px * 3;
      this.mesh.add(pad);
      this.floaters.push({ obj: pad, baseY: 0.03 });
      if (px > 0) {
        const flower = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), flowerMat);
        flower.position.set(px + 0.05, 0.12, pz);
        this.mesh.add(flower);
        this.floaters.push({ obj: flower, baseY: 0.13 });
      }
    }
  }

  update(time: number): void {
    this.uniforms.uTime.value = time;
    // Vannliljene vugger litt med bølgene
    for (const f of this.floaters) {
      f.obj.position.y = f.baseY + Math.sin(f.obj.position.x * 1.3 + time * 1.4) * 0.04;
    }
  }
}
