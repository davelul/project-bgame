import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { DrivenTroll } from './DrivenTroll';
import { DEATH } from './ForestTroll';
import { forestTrollModel } from './TrollModel';

describe('trollet slik det går i spillet', () => {
  const a = forestTrollModel();
  const b = forestTrollModel();

  it('deler formen mellom alle troll, men hvert troll har sitt eget skjelett og sin egen farge', () => {
    expect(a).not.toBe(b);
    const skin = (m: typeof a) => {
      let found: THREE.SkinnedMesh | null = null;
      m.root.traverse((o) => {
        if (!found && (o as THREE.SkinnedMesh).isSkinnedMesh) found = o as THREE.SkinnedMesh;
      });
      return found! as THREE.SkinnedMesh;
    };
    expect(skin(a).geometry).toBe(skin(b).geometry);
    expect(skin(a).skeleton).not.toBe(skin(b).skeleton);
    expect(a.joints.pelvis).not.toBe(b.joints.pelvis);
    expect(a.bodyMaterial).not.toBe(b.bodyMaterial);
    expect(a.uniforms.petrify).not.toBe(b.uniforms.petrify);
    a.uniforms.petrify.value = 1;
    expect(b.uniforms.petrify.value).toBe(0);
    a.uniforms.petrify.value = 0;
  });

  const troll = new DrivenTroll(a, 2.25);
  const finite = () => {
    for (const v of Object.values(troll.pose)) expect(Number.isFinite(v)).toBe(true);
  };

  it('går i takt med farten og sier fra for hvert steg', () => {
    troll.walkK = 1;
    troll.hurry = 1;
    expect(troll.pace).toBeGreaterThan(1.5);
    let steps = 0;
    for (let i = 0; i < 240; i++) {
      const before = troll.walkT;
      troll.walkT += (3.3 / troll.pace) / 60;
      if (troll.stepped(before) !== 0) steps++;
      troll.update(1 / 60);
    }
    finite();
    // Lange, tunge steg: ikke tripping
    expect(steps).toBeGreaterThan(3);
    expect(steps).toBeLessThan(12);
  });

  it('løfter nevene i opptakten og har dem nede når slaget treffer', () => {
    const fist = () => troll.model.joints.handL.getWorldPosition(troll.group.position.clone()).y;
    troll.walkK = 0;
    troll.setPhase('windup');
    let top = 0;
    for (let i = 0; i < 48; i++) {
      troll.phaseK = i / 48;
      troll.update(1 / 60);
      troll.group.updateMatrixWorld(true);
      top = Math.max(top, fist());
    }
    troll.setPhase('recover');
    for (let i = 0; i < 12; i++) {
      troll.phaseK = i / 54;
      troll.update(1 / 60);
    }
    troll.group.updateMatrixWorld(true);
    finite();
    expect(top).toBeGreaterThan(3.6);
    expect(fist()).toBeLessThan(1.2);
  });

  it('blir til stein og knuses når det dør', () => {
    troll.die();
    for (let i = 0; i < (DEATH.shatter + 0.2) * 60; i++) troll.update(1 / 60);
    expect(troll.broken).toBe(true);
    expect(a.uniforms.petrify.value).toBeGreaterThan(0.9);
    expect(b.uniforms.petrify.value).toBe(0);
  });
});
