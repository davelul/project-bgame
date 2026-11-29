import { describe, expect, it } from 'vitest';
import { createRng } from '../../core/random';
import { CellState, FIRE_GRID, FireGrid } from './FireGrid';

const full = () => 1;

function run(g: FireGrid, seconds: number, rng = createRng(7)): void {
  for (let t = 0; t < seconds; t += 0.1) g.step(0.1, rng);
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
