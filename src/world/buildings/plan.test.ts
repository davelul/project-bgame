import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { PieceSpec } from '../destruction/pieces';
import { isInBuilding, BUILDINGS, buildingYaw } from '../layout';
import { planBuilding, wallSpans, type PartPlan } from './plan';

/** Boksen rundt en bit i husets koordinater (krympet litt, så det som bare rører hverandre er greit). */
function pieceBox(part: PartPlan, p: PieceSpec): THREE.Box3 {
  const half =
    p.shape === 'box' ? new THREE.Vector3(...p.half) : p.shape === 'cylinder' ? new THREE.Vector3(p.radius, p.halfHeight, p.radius) : p.shape === 'ring' ? new THREE.Vector3(p.radius + p.tube, p.tube, p.radius + p.tube) : null;
  const box = new THREE.Box3();
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p.pos).add(part.origin), new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rot)), new THREE.Vector3(1, 1, 1));
  if (half) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) box.expandByPoint(new THREE.Vector3(sx * half.x, sy * half.y, sz * half.z).applyMatrix4(m));
  } else {
    const pts = (p as Extract<PieceSpec, { shape: 'hull' }>).points;
    for (let i = 0; i < pts.length; i += 3) box.expandByPoint(new THREE.Vector3(pts[i], pts[i + 1], pts[i + 2]).applyMatrix4(m));
  }
  return box.expandByScalar(-0.012);
}

describe('wallSpans', () => {
  it('gir åpningene egne felt og deler lange vegger', () => {
    const spans = wallSpans(6, [{ kind: 'door', u0: 0.5, u1: 1.45, y0: 0, y1: 2 }]);
    expect(spans.filter((s) => s.opening)).toHaveLength(1);
    for (const s of spans) expect(s.u1 - s.u0).toBeLessThanOrEqual(1.5 + 1e-9);
    // Feltene dekker hele veggen uten hull
    expect(spans[0].u0).toBeCloseTo(-3);
    expect(spans[spans.length - 1].u1).toBeCloseTo(3);
    for (let i = 1; i < spans.length; i++) expect(spans[i].u0).toBeCloseTo(spans[i - 1].u1);
  });
});

describe('planBuilding', () => {
  for (const type of ['cottage', 'hut'] as const) {
    const plan = planBuilding(type, type === 'hut' ? 4.2 : 6, type === 'hut' ? 3.6 : 4.6, 0.6, 0.3);
    const ids = new Set(plan.parts.map((p) => p.id));

    it(`${type}: har mur, gulv, vegger, gavler, fire takflater og en dør`, () => {
      for (const id of ['foundation', 'floor', 'gableL', 'gableR', 'roofFL', 'roofFR', 'roofBL', 'roofBR', 'door']) expect(ids.has(id)).toBe(true);
      expect(plan.parts.filter((p) => p.kind === 'wall' || p.kind === 'logWall').length).toBeGreaterThan(8);
      expect(plan.doors).toHaveLength(1);
    });

    it(`${type}: alt hviler på deler som finnes`, () => {
      for (const p of plan.parts) for (const s of p.supports) expect(ids.has(s)).toBe(true);
      // Takflatene hviler på noe
      for (const p of plan.parts.filter((pp) => pp.kind === 'roof')) expect(p.supports.length).toBeGreaterThan(1);
      expect(plan.parts.find((p) => p.id === 'door')!.supports).toHaveLength(1);
    });

    it(`${type}: døråpningen er fri, så du kan gå inn`, () => {
      const d = plan.doors[0].centre;
      for (const p of plan.parts) {
        if (p.id === 'door' || p.kind === 'foundation' || p.kind === 'floor') continue;
        for (const piece of p.pieces) {
          if (piece.shape !== 'box' && piece.shape !== 'cylinder') continue;
          const x = p.origin.x + piece.pos[0];
          const y = p.origin.y + piece.pos[1];
          const z = p.origin.z + piece.pos[2];
          // Ingen bit midt i åpningen (mellom karmene, under overliggeren)
          const inside = Math.abs(x - d.x) < 0.3 && y > 0.2 && y < 1.7 && Math.abs(z - d.z) < 0.3;
          expect(inside, `${p.id} sperrer døra`).toBe(false);
        }
      }
    });

    it(`${type}: møblene står ikke i hverandre eller i veggene (da spretter de ut når fysikken starter)`, () => {
      const loose = plan.parts.filter((p) => p.body === 'dynamic');
      const solid = plan.parts.filter((p) => p.body !== 'dynamic' && p.kind !== 'roof' && p.kind !== 'foundation' && p.kind !== 'floor');
      const boxes = (p: PartPlan) => p.pieces.filter((pc) => pc.material !== 'ember').map((pc) => pieceBox(p, pc));
      for (const a of loose) {
        const ab = boxes(a);
        for (const b of [...loose, ...solid]) {
          if (a === b) continue;
          const bb = boxes(b);
          const hit = ab.some((x) => bb.some((y) => x.intersectsBox(y)));
          expect(hit, `${a.id} står i ${b.id}`).toBe(false);
        }
      }
    });

    it(`${type}: møblene står inne i huset`, () => {
      for (const p of plan.parts.filter((pp) => pp.body === 'dynamic' && !pp.id.startsWith('yard'))) {
        expect(Math.abs(p.origin.x)).toBeLessThan(plan.parts.find((pp) => pp.id === 'floor')!.size * 2);
        expect(p.origin.y).toBeGreaterThan(0);
        expect(p.origin.y).toBeLessThan(plan.wallHeight);
      }
    });
  }
});

describe('hovedhytta', () => {
  const plan = planBuilding('cottage', 6, 4.6, 0.6, 0.3, 1, () => -0.3);

  it('har vedstabel og tønne ute, på bakken foran huset', () => {
    for (const id of ['yardWood', 'yardBarrel']) {
      const p = plan.parts.find((pp) => pp.id === id)!;
      expect(p.origin.z).toBeGreaterThan(2.3);
      expect(p.origin.y).toBeLessThan(0.6);
      expect(p.origin.y).toBeGreaterThan(-0.3);
    }
  });

  it('har lykt ved døra, pipe med røyk og lyse vinduer', () => {
    expect(plan.parts.some((p) => p.id === 'porchLamp')).toBe(true);
    expect(plan.lights.some((l) => l.part === 'porchLamp')).toBe(true);
    expect(plan.smoke).toHaveLength(1);
    expect(plan.smoke[0]!.at.y).toBeGreaterThan(plan.ridge);
    expect(plan.parts.some((p) => p.pieces.some((pc) => pc.material === 'glassWarm'))).toBe(true);
  });

  it('lafteknutene stikker ut forbi hjørnene', () => {
    let maxX = 0;
    for (const p of plan.parts.filter((pp) => pp.kind === 'logWall')) {
      for (const pc of p.pieces) if (pc.shape === 'cylinder') maxX = Math.max(maxX, Math.abs(p.origin.x + pc.pos[0]) + pc.halfHeight * 0.999);
    }
    expect(maxX).toBeGreaterThan(3.15);
  });
});

describe('husene i lysningen', () => {
  it('vender døra mot midten og vet hvor de står', () => {
    for (const b of BUILDINGS) {
      const yaw = buildingYaw(b);
      // Fronten (+z) peker mot origo
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      expect(fx * -b.x + fz * -b.z).toBeGreaterThan(0.99 * Math.hypot(b.x, b.z));
      expect(isInBuilding(b.x, b.z)).toBe(true);
      expect(isInBuilding(b.x + 20, b.z)).toBe(false);
    }
  });
});
