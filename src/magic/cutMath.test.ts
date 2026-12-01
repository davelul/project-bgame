import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bakeMesh, ConvexCutter } from '../world/cut/sphereCut';
import { CUT_SLOW, CUT_T, cutLook, cutTimeScale, rayThrough, strokeDistance, strokeWedge, type CutLook } from './cutMath';

const mat = new THREE.MeshStandardMaterial({ color: '#a9713f' });
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.updateMatrixWorld();
  return bakeMesh(m);
};
const eye = new THREE.Vector3(0, 0, 10);
/** En vannrett strek fra venstre til høyre, rett frem fra øyet (mot -z). */
const horizontal = () => strokeWedge(eye, new THREE.Vector3(-1, 0, -5), new THREE.Vector3(1, 0, -5))!;

describe('strokeWedge', () => {
  it('gir ingen kile for en strek uten lengde', () => {
    const d = new THREE.Vector3(0, 0, -1);
    expect(strokeWedge(eye, d, d.clone())).toBeNull();
  });

  it('har kuttplanet gjennom øyet og begge endene av streken', () => {
    const w = horizontal();
    // Vannrett strek: planet er vannrett, normalen peker opp eller ned
    expect(Math.abs(w.normal.y)).toBeCloseTo(1, 5);
    const c = new ConvexCutter();
    c.setBrush(w.geometry);
    const side = Math.sign(w.normal.y);
    // Rett bak streken, på kilens side av planet: inni
    expect(c.contains(new THREE.Vector3(0, 0.5 * side, 0))).toBe(true);
    // Andre siden av planet: utenfor
    expect(c.contains(new THREE.Vector3(0, -0.5 * side, 0))).toBe(false);
    // Langt til siden av streken: utenfor (streken gikk ikke dit)
    expect(c.contains(new THREE.Vector3(8, 0.5 * side, 0))).toBe(false);
  });
});

describe('kutt langs en strek', () => {
  it('deler en kasse i to nøyaktig langs planet', () => {
    const w = horizontal();
    const c = new ConvexCutter();
    c.setBrush(w.geometry);
    const r = c.cut([box(1, 1, 1, 0, 0.2, 0)])!;
    expect(r.inside).toHaveLength(1);
    expect(r.outside).toHaveLength(1);
    const a = r.inside[0].clone();
    const b = r.outside[0].clone();
    a.computeBoundingBox();
    b.computeBoundingBox();
    // Kuttet går ved y = 0 (planet gjennom øyet, som står i y = 0)
    const top = w.normal.y > 0 ? a : b;
    const low = w.normal.y > 0 ? b : a;
    expect(top.boundingBox!.min.y).toBeCloseTo(0, 3);
    expect(top.boundingBox!.max.y).toBeCloseTo(0.7, 3);
    expect(low.boundingBox!.max.y).toBeCloseTo(0, 3);
    expect(low.boundingBox!.min.y).toBeCloseTo(-0.3, 3);
    expect(r.cutPoints.length).toBeGreaterThan(0);
  });

  it('lar ting streken ikke går over være i fred', () => {
    const c = new ConvexCutter();
    c.setBrush(horizontal().geometry);
    // Langt til siden
    expect(c.cut([box(1, 1, 1, 12, 0, 0)])).toBeNull();
    // Helt på den andre siden av planet
    const side = Math.sign(horizontal().normal.y);
    expect(c.cut([box(1, 1, 1, 0, -2 * side, 0)])).toBeNull();
  });

  it('kutter skrått når streken er skrå', () => {
    const w = strokeWedge(eye, new THREE.Vector3(-1, -1, -5), new THREE.Vector3(1, 1, -5))!;
    // Planet inneholder x = y-linja gjennom øyet
    expect(Math.abs(w.normal.dot(new THREE.Vector3(1, 1, 0).normalize()))).toBeLessThan(1e-6);
    expect(Math.abs(w.normal.dot(new THREE.Vector3(0, 0, 1)))).toBeLessThan(1e-6);
  });
});

describe('rayThrough', () => {
  it('peker rett frem fra midten av skjermen', () => {
    const cam = new THREE.PerspectiveCamera(70, 1.5, 0.1, 100);
    cam.position.set(1, 2, 3);
    cam.updateMatrixWorld();
    const d = rayThrough(cam, 0, 0, cam.position.clone());
    expect(d.z).toBeCloseTo(-1, 5);
    const left = rayThrough(cam, -1, 0, cam.position.clone());
    expect(left.x).toBeLessThan(0);
  });
});

describe('strokeDistance', () => {
  // Vannrett vifte fra origo mot -z, 45° til hver side, 10 m lang
  const o = { x: 0, y: 0, z: 0 };
  const a = { x: -Math.SQRT1_2, y: 0, z: -Math.SQRT1_2 };
  const b = { x: Math.SQRT1_2, y: 0, z: -Math.SQRT1_2 };
  const at = (x: number, y: number, z: number) => strokeDistance(o, a, b, 10, { x, y, z }, { dist: 0, side: 0 });

  it('måler høyden over flaten inne i vifta, og sier hvilken side', () => {
    const up = at(0, 2, -5);
    const down = at(0, -3, -5);
    expect(up.dist).toBeCloseTo(2, 5);
    expect(down.dist).toBeCloseTo(3, 5);
    expect(up.side).toBe(-down.side);
  });

  it('måler fra enden når punktet ligger lenger ut enn kuttet rekker', () => {
    expect(at(0, 0, -14).dist).toBeCloseTo(4, 5);
    expect(at(0, 3, -14).dist).toBeCloseTo(5, 5);
  });

  it('måler fra den nærmeste kanten når punktet ligger utenfor vifta', () => {
    // Rett til høyre for øyet: nærmeste punkt på kanten b er 45° unna
    expect(at(4, 0, 0).dist).toBeCloseTo(4 * Math.SQRT1_2, 5);
    // Bak øyet: nærmest selve øyet
    expect(at(0, 0, 6).dist).toBeCloseTo(6, 5);
  });
});

describe('tidslinja i kuttet', () => {
  const look = (t: number) => cutLook(t, {} as CutLook);

  it('lar tiden gå som vanlig i hugget, nesten stå mens kuttet henger, og slippe taket etter smellet', () => {
    expect(cutTimeScale(0)).toBe(1);
    expect(cutTimeScale(CUT_T.frozen + 0.01)).toBe(CUT_SLOW);
    expect(cutTimeScale(CUT_T.impact - 0.01)).toBe(CUT_SLOW);
    expect(cutTimeScale(CUT_T.impact + 0.2)).toBe(1);
  });

  it('holder rommet helt til det revner, og åpent til tiden slipper taket', () => {
    expect(look(CUT_T.split - 0.01).gap).toBe(0);
    expect(look(CUT_T.split + 0.2).gap).toBeGreaterThan(0.03);
    expect(look(CUT_T.impact - 0.01).shear).toBeGreaterThan(0.05);
    expect(look(CUT_T.impact + 0.3).gap).toBe(0);
    expect(look(CUT_T.impact + 0.3).shear).toBeCloseTo(0, 5);
  });

  it('gjør verden svart-hvit mens tiden henger og negativ i de tre harde slagene', () => {
    expect(look((CUT_T.frozen + CUT_T.split) / 2).mono).toBe(1);
    for (const at of [CUT_T.draw, CUT_T.split, CUT_T.impact]) expect(look(at + 0.01).invert).toBe(1);
    expect(look((CUT_T.split + CUT_T.impact) / 2).invert).toBe(0);
    expect(look(CUT_T.end).mono).toBe(0);
    expect(look(CUT_T.end).line).toBeCloseTo(0, 5);
  });
});
