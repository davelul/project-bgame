import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/random';
import type { FireWeather } from '../weather/weather';
import { CellState, FIRE_GRID, FireGrid } from './FireGrid';

const full = () => 1;

function run(g: FireGrid, seconds: number, rng = createRng(7), weather?: FireWeather): void {
  for (let t = 0; t < seconds; t += 0.1) g.step(0.1, rng, weather);
}

function touched(g: FireGrid): number {
  let n = 0;
  for (let i = 0; i < g.state.length; i++) if (g.state[i] !== CellState.Fresh) n++;
  return n;
}

describe('brann i gresset', () => {
  it('tenner gress rundt et punkt', () => {
    const g = new FireGrid(20, full);
    const lit = g.ignite(0, 0, 2, createRng(1));
    expect(lit).toBeGreaterThan(4);
    expect(g.isBurning(0, 0)).toBe(true);
    expect(g.isBurning(10, 10)).toBe(false);
  });

  it('sprer seg utover over tid', () => {
    const g = new FireGrid(20, full);
    g.ignite(0, 0, 1, createRng(1));
    const before = g.burningCount;
    run(g, 6);
    let touched = 0;
    for (let i = 0; i < g.state.length; i++) if (g.state[i] !== CellState.Fresh) touched++;
    expect(touched).toBeGreaterThan(before * 3);
  });

  it('brenner ikke der det ikke er brensel (vann)', () => {
    const g = new FireGrid(20, (x) => (x > 2 ? 0 : 1));
    g.ignite(0, 0, 1, createRng(1));
    run(g, 60);
    expect(g.isBurning(8, 0)).toBe(false);
    expect(g.state[g.index(8, 0)]).toBe(CellState.Fresh);
  });

  it('sluknes, og gresset gror opp igjen', () => {
    const g = new FireGrid(6, full);
    g.ignite(0, 0, 1, createRng(1));
    run(g, 20);
    expect(g.burningCount).toBe(0);
    expect(g.state[g.index(0, 0)]).toBe(CellState.Burnt);
    expect(g.char(g.index(0, 0))).toBe(1);
    run(g, FIRE_GRID.regrowDelay + FIRE_GRID.regrowTime);
    expect(g.state[g.index(0, 0)]).toBe(CellState.Fresh);
  });

  it('nedbrent gress tar ikke fyr igjen', () => {
    const g = new FireGrid(6, full);
    const rng = createRng(3);
    g.ignite(0, 0, 1, rng);
    run(g, 20);
    expect(g.ignite(0, 0, 1, rng)).toBe(0);
  });
});

describe('brann og vær', () => {
  it('regn slokker brannen før den rekker å spre seg', () => {
    const dry = new FireGrid(20, full);
    const wet = new FireGrid(20, full);
    dry.ignite(0, 0, 1, createRng(1));
    wet.ignite(0, 0, 1, createRng(1));
    run(dry, 8);
    run(wet, 8, createRng(7), { damp: 1, windX: 0, windZ: 0 });
    expect(wet.burningCount).toBe(0);
    expect(touched(wet)).toBeLessThan(touched(dry) / 3);
  });

  it('vinden driver brannen med seg', () => {
    const g = new FireGrid(30, full);
    g.ignite(0, 0, 1, createRng(1));
    run(g, 10, createRng(7), { damp: 0, windX: 1.2, windZ: 0 });
    let down = 0;
    let up = 0;
    for (let i = 0; i < g.state.length; i++) {
      if (g.state[i] === CellState.Fresh) continue;
      const c = g.centre(i);
      if (c.x > 3) down++;
      if (c.x < -3) up++;
    }
    expect(down).toBeGreaterThan(up * 2);
  });
});

