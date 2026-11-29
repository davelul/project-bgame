import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bakeMesh, cutColor, mergeTouching, splitConnected, SphereCutter } from './sphereCut';

const mat = new THREE.MeshStandardMaterial({ color: '#a9713f' });
const part = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.updateMatrixWorld();
  return bakeMesh(m);
};
const cutter = (r = 1.5) => {
  const c = new SphereCutter();
  c.set(new THREE.Vector3(0, 0, 0), r, new THREE.Quaternion());
  return c;
};

describe('SphereCutter', () => {
  it('lar ting langt unna være i fred', () => {
    expect(cutter().cut([part(new THREE.BoxGeometry(1, 1, 1), 10)])).toBeNull();
  });

  it('tar med ting som er helt inni uten å kutte dem', () => {
    const p = part(new THREE.BoxGeometry(0.5, 0.5, 0.5));
    const r = cutter().cut([p])!;
    expect(r.inside).toEqual([p]);
    expect(r.outside).toHaveLength(0);
  });

  it('kutter en lang stokk i tre: midten inni, to ender utenfor', () => {
    const r = cutter().cut([part(new THREE.BoxGeometry(0.4, 6, 0.4))])!;
    expect(r.inside).toHaveLength(1);
    expect(r.outside).toHaveLength(2);
    r.inside[0].computeBoundingBox();
    // Midten går ikke lenger enn kula
    expect(r.inside[0].boundingBox!.max.y).toBeLessThanOrEqual(1.5 + 1e-4);
    for (const o of r.outside) {
      o.computeBoundingBox();
      const b = o.boundingBox!;
      expect(Math.min(Math.abs(b.min.y), Math.abs(b.max.y))).toBeGreaterThan(1.1);
    }
    expect(r.cutPoints.length).toBeGreaterThan(0);
  });

  it('farger kuttflaten lysere enn treverket', () => {
    const r = cutter().cut([part(new THREE.BoxGeometry(0.4, 6, 0.4))])!;
    const c = r.inside[0].getAttribute('color');
    let lightest = 0;
    for (let i = 0; i < c.count; i++) lightest = Math.max(lightest, c.getX(i));
    expect(lightest).toBeGreaterThan(mat.color.r);
    expect(cutColor(mat.color).getHSL({ h: 0, s: 0, l: 0 }).l).toBeGreaterThan(mat.color.getHSL({ h: 0, s: 0, l: 0 }).l);
  });

  it('kutter etter mangekanten, ikke en perfekt kule', () => {
    const c = cutter(2);
    // Hjørnene til ikosaederet ligger på kula, midten av flatene litt innenfor
    expect(c.contains(new THREE.Vector3(0, 0, 0))).toBe(true);
    expect(c.contains(new THREE.Vector3(0, 2.1, 0))).toBe(false);
  });
});

describe('splitConnected', () => {
  it('holder én lukket boks samlet, og deler to boker som ligger hver for seg', () => {
    expect(splitConnected(part(new THREE.BoxGeometry(1, 1, 1)))).toHaveLength(1);
    const two = new THREE.BufferGeometry();
    const a = part(new THREE.BoxGeometry(1, 1, 1));
    const b = part(new THREE.BoxGeometry(1, 1, 1), 3);
    const pa = a.getAttribute('position').array as Float32Array;
    const pb = b.getAttribute('position').array as Float32Array;
    const p = new Float32Array(pa.length + pb.length);
    p.set(pa);
    p.set(pb, pa.length);
    two.setAttribute('position', new THREE.BufferAttribute(p, 3));
    two.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.length).fill(0.5), 3));
    expect(splitConnected(two)).toHaveLength(2);
  });

  it('regner deler som overlapper som én ting', () => {
    const groups = mergeTouching([part(new THREE.BoxGeometry(1, 1, 1)), part(new THREE.BoxGeometry(1, 1, 1), 0.9), part(new THREE.BoxGeometry(1, 1, 1), 5)]);
    expect(groups.map((g) => g.length).sort()).toEqual([1, 2]);
  });
});
