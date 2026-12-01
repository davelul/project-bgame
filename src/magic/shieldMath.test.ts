import { describe, expect, it } from 'vitest';
import { reflect, shatterDamage, SHIELD, shieldVelocity, sphereEntry } from './shieldMath';

const c = { x: 0, y: 0, z: 0 };

describe('sphereEntry', () => {
  it('treffer kula utenfra', () => {
    const t = sphereEntry({ x: -5, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 10, c, 2);
    expect(t).toBeCloseTo(3);
  });
  it('slipper gjennom det som skytes ut innenfra', () => {
    expect(sphereEntry({ x: 0.5, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 10, c, 2)).toBeNull();
  });
  it('bryr seg ikke om det som flyr forbi eller bort', () => {
    expect(sphereEntry({ x: -5, y: 3, z: 0 }, { x: 1, y: 0, z: 0 }, 10, c, 2)).toBeNull();
    expect(sphereEntry({ x: -5, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, 10, c, 2)).toBeNull();
  });
  it('treffer bare innen steglengden', () => {
    expect(sphereEntry({ x: -5, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 2.5, c, 2)).toBeNull();
  });
});

describe('reflect', () => {
  it('speiler rett tilbake når den treffer midt på', () => {
    const r = reflect({ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 });
    expect(r.x).toBeCloseTo(-1);
  });
  it('beholder farten langs flaten', () => {
    const s = Math.SQRT1_2;
    const r = reflect({ x: s, y: -s, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(r.x).toBeCloseTo(s);
    expect(r.y).toBeCloseTo(s);
  });
});

describe('shieldVelocity', () => {
  const n = { x: 1, y: 0, z: 0 };
  it('snur det som flyr inn mot midten', () => {
    const v = shieldVelocity({ x: -10, y: 0, z: 0 }, n, 0, 1);
    expect(v.x).toBeGreaterThan(0);
    expect(v.x).toBeLessThan(10);
  });
  it('skyver ikke fortere ut enn grensen', () => {
    expect(shieldVelocity({ x: 0, y: 0, z: 0 }, n, 5, 1).x).toBeCloseTo(SHIELD.maxPushSpeed);
  });
  it('dytter det som står stille utover', () => {
    expect(shieldVelocity({ x: 0, y: 0, z: 0 }, n, 0.5, 1).x).toBeGreaterThan(0);
  });
  it('dytter tunge ting mindre', () => {
    const light = shieldVelocity({ x: 0, y: 0, z: 0 }, n, 0.5, 5).x;
    const heavy = shieldVelocity({ x: 0, y: 0, z: 0 }, n, 0.5, SHIELD.heavy * 4).x;
    expect(heavy).toBeLessThan(light);
  });
  it('rører ikke farten langs boblen', () => {
    expect(shieldVelocity({ x: 0, y: 0, z: 3 }, n, 0, 1).z).toBe(3);
  });
});

describe('shatterDamage', () => {
  it('legger absorbert skade oppå grunnskaden og skalerer med pulseMul', () => {
    expect(shatterDamage(0, 1)).toBe(SHIELD.shatterBaseDamage);
    expect(shatterDamage(40, 1)).toBe(SHIELD.shatterBaseDamage + 40);
    expect(shatterDamage(40, 1.5)).toBeCloseTo((SHIELD.shatterBaseDamage + 40) * 1.5);
  });
});
