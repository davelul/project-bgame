import { describe, expect, it } from 'vitest';
import { FORCE_EXPLOSION } from '../../magic/blast';
import { BLAST_DAMAGE, blastDamage, impactDamage, MAX_HP } from './damage';

describe('skade', () => {
  it('kraftstøt rett på knuser kasser, men ikke tønner og steiner', () => {
    const hit = blastDamage(0.3, 0.45);
    expect(hit).toBeGreaterThan(MAX_HP.crate);
    expect(hit).toBeGreaterThan(MAX_HP.fence);
    expect(hit).toBeLessThan(MAX_HP.barrel + 5);
    expect(hit).toBeLessThan(MAX_HP.rock);
    expect(blastDamage(0, 0.4)).toBeCloseTo(BLAST_DAMAGE);
  });

  it('kassen ved siden av (0.9 m unna) tåler ett støt', () => {
    expect(blastDamage(0.9, 0.42)).toBeLessThan(MAX_HP.crate);
    expect(blastDamage(0.9, 0.42)).toBeGreaterThan(MAX_HP.crate * 0.5);
  });

  it('svakere lenger unna, null utenfor', () => {
    expect(blastDamage(1, 0.4)).toBeGreaterThan(blastDamage(2.5, 0.4));
    expect(blastDamage(FORCE_EXPLOSION.radius + 0.5, 0.4)).toBe(0);
  });

  it('ingen skade av å ligge stille eller bli dyttet', () => {
    const mass = 30;
    expect(impactDamage(mass * 9.81 * 1.6, mass)).toBe(0); // hviler på bakken
    expect(impactDamage(mass * 150, mass)).toBe(0); // dyttet
  });

  it('en kasse som blåses i bakken i 10 m/s knuses', () => {
    const mass = 30;
    const force = (mass * 10) / (1 / 60); // stoppet på ett steg
    expect(impactDamage(force, mass)).toBeGreaterThan(MAX_HP.crate);
  });

  it('et lite fall (1 m) skader litt, men knuser ikke', () => {
    const mass = 30;
    const v = Math.sqrt(2 * 9.81 * 1.6 * 1);
    const d = impactDamage((mass * v) / (1 / 60), mass);
    expect(d).toBeGreaterThan(0);
    expect(d).toBeLessThan(MAX_HP.smallCrate);
  });
});
