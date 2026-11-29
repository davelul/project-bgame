import { describe, expect, it } from 'vitest';
import { horizontalVelocity, JumpState, jumpVelocity, MOVE } from './movement';

const dt = 1 / 60;

describe('horisontal bevegelse', () => {
  it('når gåfart på bakken etter kort tid', () => {
    let v = { x: 0, z: 0 };
    for (let i = 0; i < 12; i++) v = horizontalVelocity(v, { x: 0, z: -1 }, false, true, dt);
    expect(v.z).toBeCloseTo(-MOVE.walkSpeed);
  });

  it('løper fortere med sprint', () => {
    let v = { x: 0, z: 0 };
    for (let i = 0; i < 60; i++) v = horizontalVelocity(v, { x: 1, z: 0 }, true, true, dt);
    expect(v.x).toBeCloseTo(MOVE.sprintSpeed);
  });

  it('stopper raskt når du slipper tastene', () => {
    let v: { x: number; z: number } = { x: MOVE.walkSpeed, z: 0 };
    for (let i = 0; i < 10; i++) v = horizontalVelocity(v, { x: 0, z: 0 }, false, true, dt);
    expect(v.x).toBe(0);
  });

  it('har mindre kontroll i lufta', () => {
    const ground = horizontalVelocity({ x: 0, z: 0 }, { x: 1, z: 0 }, false, true, dt);
    const air = horizontalVelocity({ x: 0, z: 0 }, { x: 1, z: 0 }, false, false, dt);
    expect(air.x).toBeLessThan(ground.x);
  });
});

describe('hopp', () => {
  it('hopper omtrent riktig høyde', () => {
    const js = new JumpState();
    let { vy } = js.update(0, true, true, true, dt);
    let y = 0;
    let maxY = 0;
    for (let i = 0; i < 120; i++) {
      y += vy * dt;
      maxY = Math.max(maxY, y);
      vy = js.update(vy, false, false, true, dt).vy;
    }
    expect(maxY).toBeGreaterThan(MOVE.jumpHeight * 0.9);
    expect(maxY).toBeLessThan(MOVE.jumpHeight * 1.1);
  });

  it('korte trykk gir lavere hopp', () => {
    const js = new JumpState();
    let { vy } = js.update(0, true, true, false, dt);
    let y = 0;
    let maxY = 0;
    for (let i = 0; i < 120; i++) {
      y += vy * dt;
      maxY = Math.max(maxY, y);
      vy = js.update(vy, false, false, false, dt).vy;
    }
    expect(maxY).toBeLessThan(MOVE.jumpHeight * 0.75);
  });

  it('kan ikke dobbelthoppe', () => {
    const js = new JumpState();
    expect(js.update(0, true, true, true, dt).jumped).toBe(true);
    expect(js.update(jumpVelocity(), false, true, true, dt).jumped).toBe(false);
  });

  it('coyote time: kan hoppe rett etter å ha gått utfor en kant', () => {
    const js = new JumpState();
    js.update(0, true, false, false, dt);
    js.update(0, false, false, false, dt);
    expect(js.update(0, false, true, true, dt).jumped).toBe(true);
  });

  it('hopp-buffer: trykk like før landing gir hopp ved landing', () => {
    const js = new JumpState();
    js.update(-5, false, true, true, dt);
    expect(js.update(-5, true, false, true, dt).jumped).toBe(true);
  });

  it('ikke hopp lenge etter at du forlot bakken', () => {
    const js = new JumpState();
    js.update(0, true, false, false, dt);
    for (let i = 0; i < 30; i++) js.update(-1, false, false, false, dt);
    expect(js.update(-1, false, true, true, dt).jumped).toBe(false);
  });
});

describe('glatt bakke', () => {
  it('du sklir lenger før du stopper når det er vått', () => {
    const dt = 1 / 60;
    const stop = (grip: number): number => {
      let v: { x: number; z: number } = { x: MOVE.sprintSpeed, z: 0 };
      let dist = 0;
      for (let i = 0; i < 600 && v.x > 0.01; i++) {
        v = horizontalVelocity(v, { x: 0, z: 0 }, false, true, dt, grip);
        dist += v.x * dt;
      }
      return dist;
    };
    expect(stop(0.32)).toBeGreaterThan(stop(1) * 5);
  });
});
