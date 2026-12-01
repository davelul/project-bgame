import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import { gaitFor, paceFor, Wizard, type Foot } from './Wizard';

const feet = new THREE.Vector3();
function run(w: Wizard, vel: THREE.Vector3, seconds: number, grounded = true): void {
  for (let t = 0; t < seconds; t += 1 / 60) {
    feet.addScaledVector(vel, 1 / 60);
    w.update(feet, vel, grounded, 1, 1 / 60);
  }
}

describe('magikeren i spillet', () => {
  it('velger gangart etter farten', () => {
    expect(gaitFor(0, 'idle')).toBe('idle');
    expect(gaitFor(1.2, 'idle')).toBe('walk');
    expect(gaitFor(4.6, 'walk')).toBe('run');
    expect(gaitFor(8.2, 'run')).toBe('sprint');
    // Vipper ikke mellom to gangarter rett ved grensen
    expect(gaitFor(2.3, 'run')).toBe('run');
    expect(gaitFor(2.1, 'walk')).toBe('walk');
  });

  it('holder stegene i et rolig tempo selv i full fart', () => {
    expect(paceFor(4.6, 'run')).toBeGreaterThan(1);
    expect(paceFor(4.6, 'run')).toBeLessThan(1.5);
    expect(paceFor(8.2, 'sprint')).toBeLessThan(1.5);
  });

  it('løper, sprinter, hopper og står stille igjen', () => {
    const w = new Wizard();
    run(w, new THREE.Vector3(0, 0, -4.6), 0.5);
    expect(w.who.clip).toBe('run');
    run(w, new THREE.Vector3(0, 0, -8.2), 0.5);
    expect(w.who.clip).toBe('sprint');
    run(w, new THREE.Vector3(0, 5, -4), 0.3, false);
    expect(w.who.clip).toBe('rise');
    run(w, new THREE.Vector3(0, -6, -4), 0.3, false);
    expect(w.who.clip).toBe('fall');
    run(w, new THREE.Vector3(), 0.5);
    expect(w.who.clip).toBe('idle');
  });

  it('gir fottrinn annenhver fot mens han løper, og ingen i lufta', () => {
    const w = new Wizard();
    const steps: Foot[] = [];
    w.onFootstep = (foot) => steps.push(foot);
    run(w, new THREE.Vector3(0, 0, -4.6), 2);
    expect(steps.length).toBeGreaterThan(4);
    expect(steps.length).toBeLessThan(10);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).not.toBe(steps[i - 1]);
    const before = steps.length;
    run(w, new THREE.Vector3(0, 2, -4.6), 1, false);
    expect(steps.length).toBe(before);
  });

  it('snur seg mot retningen han går', () => {
    const w = new Wizard();
    run(w, new THREE.Vector3(4.6, 0, 0), 1);
    expect(w.group.rotation.y).toBeCloseTo(-Math.PI / 2, 1);
  });

  it('tar staven med seg i hånden når han besvimer, og får den tilbake når han våkner', () => {
    const w = new Wizard();
    const { staff, handR } = w.who.model.joints;
    run(w, new THREE.Vector3(), 0.3);
    const tip = w.tipWorld(new THREE.Vector3());
    w.limp = true;
    expect(staff.parent).toBe(handR);
    expect(w.tipWorld(new THREE.Vector3()).distanceTo(tip)).toBeLessThan(1e-4);
    run(w, new THREE.Vector3(), 0.2);
    w.limp = false;
    expect(staff.parent).toBe(w.who.model.root);
    run(w, new THREE.Vector3(), 0.5);
    expect(w.tipWorld(new THREE.Vector3()).distanceTo(tip)).toBeLessThan(0.1);
  });

  it('svever når noe holder ham', () => {
    const w = new Wizard();
    w.floating = true;
    run(w, new THREE.Vector3(), 0.2);
    expect(w.who.clip).toBe('hover');
  });

  it('backpeddler og ser mot siktet når han går bakover, men snur seg når han sprinter bakover', () => {
    const w = new Wizard();
    const aimYaw = 0; // ser langs -Z
    // Går bakover (+Z) uten sprint: skal backpeddle og beholde blikket langs aimYaw (0)
    for (let t = 0; t < 0.8; t += 1 / 60) {
      feet.addScaledVector(new THREE.Vector3(0, 0, 4.5), 1 / 60);
      w.update(feet, new THREE.Vector3(0, 0, 4.5), true, 1, 1 / 60, true, aimYaw);
    }
    expect(w.who.clip).toBe('backpedal');
    expect(Math.abs(w.group.rotation.y)).toBeLessThan(0.05);

    // Sprinter bakover (+Z, backpedal = false): skal snu seg mot fartsretningen (π) og sprinte!
    for (let t = 0; t < 0.8; t += 1 / 60) {
      feet.addScaledVector(new THREE.Vector3(0, 0, 8.2), 1 / 60);
      w.update(feet, new THREE.Vector3(0, 0, 8.2), true, 1, 1 / 60, false, aimYaw);
    }
    expect(w.who.clip).toBe('sprint');
    expect(Math.abs(Math.abs(w.group.rotation.y) - Math.PI)).toBeLessThan(0.12);
  });
});
