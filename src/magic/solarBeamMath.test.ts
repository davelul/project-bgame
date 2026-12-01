import { describe, expect, it } from 'vitest';
import { segmentPointDistanceSq, SOLAR_BEAM, solarCooldown, solarTickDamage } from './solarBeamMath';

describe('Solstråle (solarBeamMath)', () => {
  it('finner eksakt avstand til punkt midt på, før og etter strålesegmentet', () => {
    // Segment langs +X fra (0,0,0) til (10,0,0)
    const mid = segmentPointDistanceSq(5, 3, 4, 0, 0, 0, 10, 0, 0);
    expect(mid.t).toBeCloseTo(0.5);
    expect(Math.sqrt(mid.distSq)).toBeCloseTo(5);

    const before = segmentPointDistanceSq(-2, 0, 0, 0, 0, 0, 10, 0, 0);
    expect(before.t).toBe(0);
    expect(Math.sqrt(before.distSq)).toBeCloseTo(2);

    const after = segmentPointDistanceSq(14, 3, 0, 0, 0, 0, 10, 0, 0);
    expect(after.t).toBe(1);
    expect(Math.sqrt(after.distSq)).toBeCloseTo(5);
  });

  it('skalerer cooldown proporsjonalt med kanalisert tid', () => {
    expect(solarCooldown(0, SOLAR_BEAM.duration)).toBeCloseTo(SOLAR_BEAM.minCooldown);
    expect(solarCooldown(SOLAR_BEAM.duration, SOLAR_BEAM.duration)).toBeCloseTo(SOLAR_BEAM.cooldown);
    const half = solarCooldown(SOLAR_BEAM.duration * 0.5, SOLAR_BEAM.duration);
    expect(half).toBeCloseTo((SOLAR_BEAM.minCooldown + SOLAR_BEAM.cooldown) * 0.5);
    expect(solarCooldown(99, SOLAR_BEAM.duration)).toBeCloseTo(SOLAR_BEAM.cooldown);
  });

  it('regner ut skade per tick fra DPS og tick-intervall', () => {
    expect(solarTickDamage(180, 0.1)).toBeCloseTo(18);
    expect(solarTickDamage()).toBeCloseTo(SOLAR_BEAM.dps * SOLAR_BEAM.tickEvery);
  });
});
