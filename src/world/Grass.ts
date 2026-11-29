import * as THREE from 'three';
import { createRng, pick, range } from '../core/random';
import { BROOK, isInBuilding, nearestOnLine, PATH, WORLD } from './layout';
import type { Terrain } from './Terrain';
import { isInPond } from './terrainHeight';

/**
 * Gresstuster og blomster som instanser (tusenvis tegnes med ett kall).
 * Gresset svaier i vinden via en liten tillegg i shaderen.
 */
export interface WindUniforms {
  uTime: { value: number };
  uWind: { value: number };
  /** Vinden som vektor (x, z): gresset lener seg med den. */
  uLean: { value: THREE.Vector2 };
}

export function windMaterial(base: THREE.MeshStandardMaterial, uniforms: WindUniforms, bendy: number): THREE.MeshStandardMaterial {
  base.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.uniforms.uLean = uniforms.uLean;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;\nuniform vec2 uLean;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(uTime * 1.7 + wp.x * 0.35 + wp.z * 0.25) * 0.6
                   + sin(uTime * 3.1 + wp.x * 0.9) * 0.25;
        float bend = max(position.y, 0.0) * ${bendy.toFixed(2)} * uWind;
        float lean = max(position.y, 0.0) * ${bendy.toFixed(2)};
        transformed.x += sway * bend + uLean.x * lean;
        transformed.z += sway * bend * 0.5 + uLean.y * lean;`,
      );
  };
  return base;
}

/**
 * Et tilfeldig sted for gress: mest i den store lysningen (innenfor `r`),
 * men også i ruinlysningen og langs stien og bekken. `home` er andelen
 * i den store lysningen. Stedene blandes, så lavere gresstetthet tynner
 * ut alle stedene likt.
 */
function spot(rng: () => number, r: number, home: number): [number, number] {
  const u = rng();
  if (u < home) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * r;
    return [Math.cos(a) * d, Math.sin(a) * d];
  }
  if (u < home + (1 - home) * 0.65) {
    const g = WORLD.ruinGlade;
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * g.radius * 1.4;
    return [g.x + Math.cos(a) * d, g.z + Math.sin(a) * d];
  }
  // Langs stien eller bekken, et stykke ut fra midten
  const line = rng() < 0.5 ? PATH.points : BROOK.points;
  const i = Math.floor(rng() * (line.length - 1));
  const k = rng();
  const [ax, az] = line[i]!;
  const [bx, bz] = line[i + 1]!;
  const off = (rng() < 0.5 ? -1 : 1) * range(rng, 1.4, 4);
  const len = Math.hypot(bx - ax, bz - az) || 1;
  return [ax + (bx - ax) * k + (-(bz - az) / len) * off, az + (bz - az) * k + ((bx - ax) / len) * off];
}

/** I bekken eller midt på stien? Der vokser det ikke gress. */
function inWater(x: number, z: number): boolean {
  return nearestOnLine(x, z, BROOK.points).d < BROOK.width * 0.9 || nearestOnLine(x, z, PATH.points).d < PATH.width * 0.45;
}

export class Grass {
  readonly group = new THREE.Group();
  readonly uniforms: WindUniforms = { uTime: { value: 0 }, uWind: { value: 1 }, uLean: { value: new THREE.Vector2() } };
  private readonly meshes: { mesh: THREE.InstancedMesh; full: number }[] = [];
  /** Gress og blomster som kan brenne (se fire/Wildfire.ts). */
  readonly burnables: THREE.InstancedMesh[] = [];

  constructor(terrain: Terrain, density = 1) {
    const rng = createRng(WORLD.seed + 3);

    // Én gresstust = tre skrå strå
    const blade = new THREE.BufferGeometry();
    const verts: number[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const ox = Math.cos(a) * 0.08;
      const oz = Math.sin(a) * 0.08;
      const lean = 0.12;
      verts.push(
        ox - 0.05, 0, oz,
        ox + 0.05, 0, oz,
        ox + Math.cos(a) * lean, 0.55, oz + Math.sin(a) * lean,
      );
    }
    blade.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    blade.computeVertexNormals();

    const grassMat = windMaterial(
      new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 1, flatShading: true }),
      this.uniforms,
      0.35,
    );
    const count = Math.floor(8800 * density);
    const grass = new THREE.InstancedMesh(blade, grassMat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    const greens = ['#6fcf4f', '#8bdc5a', '#58b84a', '#a4e06a'];
    let i = 0;
    while (i < count) {
      const [x, z] = spot(rng, 42, 0.8);
      if (isInPond(x, z, 0.3) || isInBuilding(x, z, 0.05) || inWater(x, z)) continue;
      p.set(x, terrain.heightAt(x, z) - 0.03, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI);
      const sc = range(rng, 0.7, 1.5);
      s.set(sc, sc * range(rng, 0.8, 1.4), sc);
      grass.setMatrixAt(i, m.compose(p, q, s));
      grass.setColorAt(i, c.set(pick(rng, greens)).offsetHSL(0, 0, range(rng, -0.05, 0.05)));
      i++;
    }
    grass.receiveShadow = true;
    grass.frustumCulled = false;
    this.group.add(grass);

    // Blomster: en liten stilk og et fargerikt hode
    const flowerGeo = new THREE.OctahedronGeometry(0.15, 0);
    flowerGeo.scale(1, 0.6, 1);
    flowerGeo.translate(0, 0.38, 0);
    const stem = new THREE.CylinderGeometry(0.012, 0.012, 0.38, 3);
    stem.translate(0, 0.19, 0);
    const flowerMat = windMaterial(
      new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.6, emissive: '#221122' }),
      this.uniforms,
      0.25,
    );
    const stemMat = windMaterial(new THREE.MeshStandardMaterial({ color: '#4f9a3f' }), this.uniforms, 0.25);
    const fCount = Math.floor(450 * density);
    const heads = new THREE.InstancedMesh(flowerGeo, flowerMat, fCount);
    const stems = new THREE.InstancedMesh(stem, stemMat, fCount);
    const petals = ['#ff7eb6', '#ffd34d', '#ffffff', '#8fb4ff', '#c38cff', '#ff9d5c'];
    i = 0;
    while (i < fCount) {
      // Blomster i små klynger
      const [cx, cz] = spot(rng, 30, 0.75);
      const color = pick(rng, petals);
      const cluster = 3 + Math.floor(rng() * 6);
      for (let k = 0; k < cluster && i < fCount; k++) {
        const x = cx + range(rng, -1.2, 1.2);
        const z = cz + range(rng, -1.2, 1.2);
        if (isInPond(x, z, 0.6) || isInBuilding(x, z, 0.3) || inWater(x, z)) continue;
        p.set(x, terrain.heightAt(x, z) - 0.02, z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * Math.PI);
        const sc = range(rng, 0.8, 1.3);
        s.set(sc, sc, sc);
        m.compose(p, q, s);
        heads.setMatrixAt(i, m);
        stems.setMatrixAt(i, m);
        heads.setColorAt(i, c.set(color));
        stems.setColorAt(i, c.set('#ffffff'));
        i++;
      }
    }
    heads.frustumCulled = false;
    stems.frustumCulled = false;
    this.group.add(heads, stems);
    this.group.name = 'grass';
    this.meshes.push({ mesh: grass, full: count }, { mesh: heads, full: fCount }, { mesh: stems, full: fCount });
    this.burnables.push(grass, heads, stems);
  }

  /** Viser bare en andel (0–1) av gresset og blomstene, for bedre ytelse. */
  setDensity(fraction: number): void {
    for (const { mesh, full } of this.meshes) mesh.count = Math.floor(full * Math.min(1, Math.max(0, fraction)));
  }

  update(time: number): void {
    this.uniforms.uTime.value = time;
  }
}
