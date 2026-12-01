import * as THREE from 'three';

const cache = new Map<string, THREE.MeshBasicMaterial>();

/**
 * Mørk kontur rundt en figur, som i en tegnefilm: den samme formen tegnes
 * én gang til, litt større og vrengt, så bare kanten stikker frem bak
 * figuren. `thickness` er i meter (i figurens egen målestokk).
 */
export function outlineMaterial(thickness = 0.012, color = '#2b1d26'): THREE.MeshBasicMaterial {
  const key = `${thickness}|${color}`;
  let m = cache.get(key);
  if (m) return m;
  m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${thickness.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => `outline-${thickness.toFixed(4)}`;
  cache.set(key, m);
  return m;
}

/** Gir meshen en kontur (et barn med samme form). Trenger myke normaler for å bli hel. */
export function addOutline<T extends THREE.Mesh>(mesh: T, thickness = 0.012, color?: string): T {
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial(thickness, color));
  o.name = 'outline';
  o.castShadow = false;
  o.receiveShadow = false;
  o.raycast = () => {};
  mesh.add(o);
  return mesh;
}
