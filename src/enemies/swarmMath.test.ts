import { describe, expect, it } from 'vitest';
import { createRng } from '../core/random';
import { formatTime, pickKind, rayHitsSphere, ringSpot, SpatialHash, SURVIVAL, SWARM, waveAt } from './swarmMath';

describe('SpatialHash', () => {
  it('finner alle innenfor sirkelen (og ingen som er langt unna)', () => {
    const h = new SpatialHash(1.2, 4);
    const pts: [number, number][] = [];
    const rng = createRng(3);
    for (let i = 0; i < 500; i++) pts.push([rng() * 60 - 30, rng() * 60 - 30]);
    pts.forEach(([x, z], i) => h.insert(i, x, z));
    const found = new Set<number>();
    h.query(2, -3, 2.5, (i) => found.add(i));
    pts.forEach(([x, z], i) => {
      if (Math.hypot(x - 2, z + 3) <= 2.5) expect(found.has(i)).toBe(true);
    });
    // Rutene dekker litt mer enn sirkelen (og noen deler bøtte), men langt fra alle
    expect(found.size).toBeLessThan(60);
  });

  it('gir hver ting bare én gang, også for store sirkler', () => {
    const h = new SpatialHash(1, 8, 16);
    for (let i = 0; i < 8; i++) h.insert(i, i * 3, 0);
    const seen: number[] = [];
    h.query(10, 0, 20, (i) => seen.push(i));
    expect(seen.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('tømmes', () => {
    const h = new SpatialHash(1, 2);
    h.insert(0, 0, 0);
    h.clear();
    let n = 0;
    h.query(0, 0, 1, () => n++);
    expect(n).toBe(0);
  });
});

describe('bølgene', () => {
  it('blir tettere og tøffere over tid', () => {
    const a = waveAt(0, 700);
    const b = waveAt(180, 700);
    const c = waveAt(600, 700);
    expect(b.rate).toBeGreaterThan(a.rate);
    expect(b.maxAlive).toBeGreaterThan(a.maxAlive);
    expect(c.hp).toBeGreaterThan(b.hp);
    expect(c.rate).toBeLessThanOrEqual(SURVIVAL.rateMax);
  });

  it('holder seg under taket fra grafikkinnstillingen', () => {
    expect(waveAt(3600, 240).maxAlive).toBe(240);
  });

  it('starter med bare slim, og billene kommer senere', () => {
    expect(waveAt(0, 700).mix.beetle).toBe(0);
    expect(waveAt(300, 700).mix.beetle).toBeGreaterThan(0.3);
  });

  it('trekker typer etter vektene', () => {
    const mix = { slimeling: 1, spiderling: 1, beetle: 0 };
    expect(pickKind(mix, 0.1)).toBe('slimeling');
    expect(pickKind(mix, 0.9)).toBe('spiderling');
    expect(pickKind({ slimeling: 0, spiderling: 0, beetle: 1 }, 0.5)).toBe('beetle');
  });
});

describe('ringSpot', () => {
  it('legger monstre på ringen rundt magikeren, innenfor kartet', () => {
    const rng = createRng(9);
    for (let i = 0; i < 50; i++) {
      const p = ringSpot(rng, { x: 10, z: -5 }, () => true)!;
      const d = Math.hypot(p.x - 10, p.z + 5);
      expect(d).toBeGreaterThanOrEqual(SURVIVAL.ringMin - 1e-6);
      expect(d).toBeLessThanOrEqual(SURVIVAL.ringMax + 1e-6);
    }
  });

  it('holder en flokk til én kant', () => {
    const rng = createRng(2);
    for (let i = 0; i < 30; i++) {
      const p = ringSpot(rng, { x: 0, z: 0 }, () => true, 0, 0.3)!;
      expect(Math.abs(Math.atan2(p.z, p.x))).toBeLessThanOrEqual(0.3 + 1e-6);
    }
  });

  it('gir null når ingen plass er ledig', () => {
    expect(ringSpot(createRng(1), { x: 0, z: 0 }, () => false)).toBeNull();
  });
});

describe('rayHitsSphere', () => {
  it('treffer en kule rett fram, og bommer ved siden av', () => {
    expect(rayHitsSphere(0, 0, 0, 0, 0, 1, 10, 0, 0, 5, 1)).toBeCloseTo(4);
    expect(rayHitsSphere(0, 0, 0, 0, 0, 1, 10, 3, 0, 5, 1)).toBeNull();
    expect(rayHitsSphere(0, 0, 0, 0, 0, 1, 3, 0, 0, 5, 1)).toBeNull();
    expect(rayHitsSphere(0, 0, 0, 0, 0, -1, 10, 0, 0, 5, 1)).toBeNull();
    expect(rayHitsSphere(0, 0, 5, 0, 0, 1, 10, 0, 0, 5, 1)).toBe(0);
  });
});

describe('typene', () => {
  it('billen er treg og seig, edderkoppen rask og skjør', () => {
    expect(SWARM.beetle.hp).toBeGreaterThan(SWARM.slimeling.hp);
    expect(SWARM.beetle.speed).toBeLessThan(SWARM.slimeling.speed);
    expect(SWARM.spiderling.speed).toBeGreaterThan(SWARM.slimeling.speed);
    expect(SWARM.spiderling.hp).toBeLessThan(SWARM.slimeling.hp);
  });
});

describe('formatTime', () => {
  it('viser minutter og sekunder', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65.9)).toBe('1:05');
    expect(formatTime(600)).toBe('10:00');
  });
});
