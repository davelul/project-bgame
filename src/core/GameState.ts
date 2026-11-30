/**
 * Hvilken tilstand spillet er i. Bare lovlige overganger tillates, så vi
 * ikke havner i rare kombinasjoner (f.eks. pause mens hovedmenyen vises).
 */
/** `choosing` = valgkortene er fremme etter et nytt nivå (spillet står stille). `over` = runden er over (resultatskjermen). `intro` = en sjef presenteres (spillet står stille, kameraet viser sjefen). */
export type GameState = 'menu' | 'playing' | 'paused' | 'choosing' | 'over' | 'intro';

const ALLOWED: Record<GameState, GameState[]> = {
  menu: ['playing'],
  playing: ['paused', 'choosing', 'over', 'intro'],
  intro: ['playing', 'paused'],
  choosing: ['playing'],
  over: ['playing', 'menu'],
  paused: ['playing', 'menu'],
};

export class GameStateMachine {
  private listeners = new Set<(to: GameState, from: GameState) => void>();

  constructor(private current: GameState = 'menu') {}

  get state(): GameState {
    return this.current;
  }

  can(to: GameState): boolean {
    return ALLOWED[this.current].includes(to);
  }

  /** Bytter tilstand. Returnerer false hvis overgangen ikke er lov. */
  go(to: GameState): boolean {
    if (!this.can(to)) return false;
    const from = this.current;
    this.current = to;
    for (const l of this.listeners) l(to, from);
    return true;
  }

  onChange(listener: (to: GameState, from: GameState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
