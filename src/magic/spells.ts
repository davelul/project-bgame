/**
 * Trylleformlene og hvilken som er valgt. Tastene 1–8 velger, venstreklikk
 * kaster den valgte. Formler som ikke er laget ennå vises, men kan ikke velges.
 */
import { tune } from '../balance/tune';
export type SpellId = 'force' | 'fire' | 'shield' | 'teleport' | 'cut' | 'meteor' | 'void' | 'eclipse';

export interface SpellInfo {
  id: SpellId;
  name: string;
  /** Laget og klar til bruk. */
  ready: boolean;
  /** Tid mellom hvert kast (s). */
  cooldown: number;
}

export const SPELLS: SpellInfo[] = tune('spells', 'SPELLS', [
  { id: 'force', name: 'Force Blast', ready: true, cooldown: 0.4 },
  { id: 'fire', name: 'Fireball', ready: true, cooldown: 1.1 },
  { id: 'shield', name: 'Shield', ready: true, cooldown: 0.4 },
  { id: 'teleport', name: 'Teleport', ready: true, cooldown: 1.2 },
  { id: 'cut', name: 'Dimension Cut', ready: true, cooldown: 30 },
  { id: 'meteor', name: 'Meteor', ready: true, cooldown: 6 },
  { id: 'void', name: 'Black Hole', ready: true, cooldown: 10 },
  { id: 'eclipse', name: 'Eclipse', ready: true, cooldown: 90 },
]);

export class SpellBook {
  selected = 0;
  /** Formler du kan bruke (i overlevelse lærer du dem på valgkortene). */
  readonly known: boolean[] = SPELLS.map(() => true);
  /** Ventetiden ganges med dette (oppgraderinger). */
  readonly cooldownMul: number[] = SPELLS.map(() => 1);
  private readonly left: number[] = SPELLS.map(() => 0);
  private readonly total: number[] = SPELLS.map((s) => s.cooldown);

  get current(): SpellInfo {
    return SPELLS[this.selected];
  }

  /** Velger trylleformel nr. `index` (0–6). Returnerer false hvis den ikke finnes ennå. */
  select(index: number): boolean {
    const s = SPELLS[index];
    if (!s || !s.ready || !this.known[index]) return false;
    this.selected = index;
    return true;
  }

  update(dt: number): void {
    for (let i = 0; i < this.left.length; i++) this.left[i] = Math.max(0, this.left[i] - dt);
  }

  ready(index = this.selected): boolean {
    return this.left[index] <= 0;
  }

  /** Bruker trylleformelen hvis den er klar. */
  trigger(index = this.selected): boolean {
    if (!this.ready(index)) return false;
    const c = SPELLS[index].cooldown * this.cooldownMul[index];
    this.left[index] = c;
    this.total[index] = c;
    return true;
  }

  /** Lengre ventetid enn vanlig, f.eks. mens skjoldet lader seg opp igjen. */
  setCooldown(index: number, seconds: number): void {
    this.left[index] = seconds;
    this.total[index] = seconds;
  }

  /** 0 = klar, 1 = nettopp brukt. */
  cooldownFraction(index: number): number {
    const c = this.total[index];
    return c > 0 ? this.left[index] / c : 0;
  }
}
