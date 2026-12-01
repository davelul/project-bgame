import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Cleaved } from './Cleaved';

function monster(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshLambertMaterial({ color: '#6fd36a' })));
  g.position.set(3, 1, -2);
  return g;
}

describe('Cleaved', () => {
  it('deler et monster i to halvdeler med hvert sitt kuttplan, vendt hver sin vei', () => {
    const c = new Cleaved();
    const m = monster();
    c.split(m, new THREE.Vector3(3, 1, -2), 1, 'slime', new THREE.Color('#6fd36a'), new THREE.Vector3());
    expect(c.count).toBe(2);
    const planes: THREE.Plane[] = [];
    c.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const plane = mesh.isMesh ? (mesh.material as THREE.Material).clippingPlanes?.[0] : null;
      if (plane) planes.push(plane);
    });
    expect(planes.length).toBe(2);
    expect(planes[0]!.normal.dot(planes[1]!.normal)).toBeCloseTo(-1, 5);
    // Begge planene går gjennom midten av monsteret
    for (const p of planes) expect(p.distanceToPoint(new THREE.Vector3(3, 1, -2))).toBeCloseTo(0, 5);
  });

  it('lar halvdelene falle fra hverandre, lande og til slutt forsvinne', () => {
    const c = new Cleaved();
    c.split(monster(), new THREE.Vector3(3, 1, -2), 1, 'stone', new THREE.Color('#888888'), new THREE.Vector3());
    for (let i = 0; i < 120; i++) c.update(1 / 60);
    const roots = c.group.children.filter((o) => (o as THREE.Group).isGroup);
    expect(roots.length).toBe(2);
    expect(roots[0]!.position.distanceTo(roots[1]!.position)).toBeGreaterThan(0.5);
    for (const r of roots) expect(r.position.y).toBeGreaterThanOrEqual(0.39);
    for (let i = 0; i < 400; i++) c.update(1 / 60);
    expect(c.count).toBe(0);
  });

  it('fjerner dispose-lyttere fra delte geometrier når halvdelene ryddes bort', () => {
    const sharedGeo = new THREE.SphereGeometry(1);
    const c = new Cleaved();
    const g = new THREE.Group();
    g.add(new THREE.Mesh(sharedGeo, new THREE.MeshLambertMaterial({ color: '#6fd36a' })));
    c.split(g, new THREE.Vector3(0, 1, 0), 1, 'stone', new THREE.Color('#888888'), new THREE.Vector3());
    c.clear();
    // Ingen hengende lyttere på den delte geometrien
    const listeners = (sharedGeo as unknown as { _listeners?: Record<string, unknown[]> })._listeners?.dispose ?? [];
    expect(listeners).toHaveLength(0);
    sharedGeo.dispose();
  });
});
