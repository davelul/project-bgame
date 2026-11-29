/**
 * Trylleformlene og hvilken som er valgt. Tastene 1–7 velger, venstreklikk
 * kaster den valgte. Formler som ikke er laget ennå vises, men kan ikke velges.
 */
export type SpellId = 'force' | 'fire' | 'shield' | 'teleport' | 'cut' | 'meteor' | 'void';

export interface SpellInfo {
  id: SpellId;
  name: string;
  /** Laget og klar til bruk. */
  ready: boolean;
  /** Tid mellom hvert kast (s). */
  cooldown: number;
}

export const SPELLS: SpellInfo[] = [
  { id: 'force', name: 'Kraftstøt', ready: true, cooldown: 0.4 },
  { id: 'fire', name: 'Ildkule', ready: true, cooldown: 1.1 },
  { id: 'shield', name: 'Skjold', ready: false, cooldown: 0 },
  { id: 'teleport', name: 'Teleport', ready: false, cooldown: 0 },
  { id: 'cut', name: 'Kutt', ready: false, cooldown: 0 },
  { id: 'meteor', name: 'Meteor', ready: false, cooldown: 0 },
  { id: 'void', name: 'Svart hull', ready: false, cooldown: 0 },
];

export class SpellBook {
  selected = 0;
  private readonly left: number[] = SPELLS.map(() => 0);

  get current(): SpellInfo {
    return SPELLS[this.selected];
  }

  /** Velger trylleformel nr. `index` (0–6). Returnerer false hvis den ikke finnes ennå. */
  select(index: number): boolean {
    const s = SPELLS[index];
    if (!s || !s.ready) return false;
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
    this.left[index] = SPELLS[index].cooldown;
    return true;
  }

  /** 0 = klar, 1 = nettopp brukt. */
  cooldownFraction(index: number): number {
    const c = SPELLS[index].cooldown;
    return c > 0 ? this.left[index] / c : 0;
  }
}
