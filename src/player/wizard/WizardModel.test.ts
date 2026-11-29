import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Wizard } from './Wizard';
import { WizardModel } from './WizardModel';

describe('magikeren', () => {
  for (const gender of ['boy', 'girl'] as const) {
    for (const weapon of ['staff', 'wand'] as const) {
      it(`bygger ${gender} med ${weapon}`, () => {
        const m = new WizardModel({ gender, weapon });
        m.root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(m.root);
        // Føttene på bakken
        expect(box.min.y).toBeGreaterThan(-0.12);
        expect(box.min.y).toBeLessThan(0.05);
        // Hodet (uten hatt) rundt øyehøyde 1,6 m
        const head = m.joints.head.getWorldPosition(new THREE.Vector3());
        expect(head.y).toBeGreaterThan(1.3);
        expect(head.y).toBeLessThan(1.6);
        // Hatten stikker over hodet
        expect(box.max.y).toBeGreaterThan(1.9);
        // Våpenet finnes, og tuppen er satt
        expect(m.weaponTip.parent).not.toBeNull();
        expect(!!m.joints.hairBack).toBe(gender === 'girl');
      });
    }
  }

  it('snur seg mot retningen den går', () => {
    const w = new Wizard({ gender: 'boy', weapon: 'staff' });
    const vel = new THREE.Vector3(4, 0, 0);
    for (let i = 0; i < 60; i++) w.update(new THREE.Vector3(), vel, true, 1, 1 / 60);
    const front = new THREE.Vector3(0, 0, -1).applyQuaternion(w.group.quaternion);
    expect(front.x).toBeGreaterThan(0.95);
  });

  it('kan bytte figur uten å krasje', () => {
    const w = new Wizard({ gender: 'boy', weapon: 'staff' });
    w.setOptions({ gender: 'girl', weapon: 'wand' });
    w.update(new THREE.Vector3(), new THREE.Vector3(), false, 1, 1 / 60);
    expect(w.model.options.gender).toBe('girl');
  });
});
