import { describe, expect, it, vi } from 'vitest';
import { GameStateMachine } from './GameState';

describe('GameStateMachine', () => {
  it('starter i menyen', () => {
    expect(new GameStateMachine().state).toBe('menu');
  });

  it('meny → spill → pause → spill', () => {
    const g = new GameStateMachine();
    expect(g.go('playing')).toBe(true);
    expect(g.go('paused')).toBe(true);
    expect(g.go('playing')).toBe(true);
  });

  it('pause → meny er lov, men ikke spill → meny direkte', () => {
    const g = new GameStateMachine();
    g.go('playing');
    expect(g.go('menu')).toBe(false);
    g.go('paused');
    expect(g.go('menu')).toBe(true);
  });

  it('varsler lyttere med ny og gammel tilstand', () => {
    const g = new GameStateMachine();
    const fn = vi.fn();
    g.onChange(fn);
    g.go('playing');
    expect(fn).toHaveBeenCalledWith('playing', 'menu');
  });

  it('varsler ikke ved ulovlig overgang', () => {
    const g = new GameStateMachine();
    const fn = vi.fn();
    g.onChange(fn);
    g.go('paused');
    expect(fn).not.toHaveBeenCalled();
  });
});
