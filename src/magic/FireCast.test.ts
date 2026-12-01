import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FIRE_T } from '../player/apprentice/poses';
import { FIRE_CHARGE } from './blast';
import { FireCast } from './FireCast';

const palm = new THREE.Vector3(-0.3, 1.3, -0.4);
const tip = new THREE.Vector3(0.2, 2, -0.6);
const run = (f: FireCast, seconds: number): number => {
  let launches = 0;
  for (let t = 0; t < seconds - 1e-9; t += 1 / 120) if (f.update(1 / 120, palm, tip)) launches++;
  return launches;
};

describe('FireCast', () => {
  it('flammen er ikke under kontroll før ladetiden er gått', () => {
    const f = new FireCast();
    f.begin();
    run(f, FIRE_CHARGE.time - 0.1);
    expect(f.ready).toBe(false);
    run(f, 0.15);
    expect(f.ready).toBe(true);
    expect(f.level).toBe(1);
  });

  it('slukner uten å skyte når den slippes for tidlig', () => {
    const f = new FireCast();
    f.begin();
    run(f, 0.3);
    f.fizzle();
    expect(f.phase).toBe('idle');
    expect(run(f, 1)).toBe(0);
  });

  it('skyter nøyaktig én gang, når flammen har nådd staven', () => {
    const f = new FireCast();
    f.begin();
    run(f, FIRE_CHARGE.time + 0.3);
    f.release();
    expect(run(f, FIRE_T.launch - 0.03)).toBe(0);
    expect(run(f, 0.06)).toBe(1);
    expect(f.busy).toBe(false);
    expect(run(f, 2)).toBe(0);
    expect(f.phase).toBe('idle');
  });
});
