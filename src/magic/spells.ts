/**
 * Trylleformlene og hvilken som er valgt.
 * - Offensive hovedformler (`force`, `fire`, `solarBeam`, `gravityCrush`, `demonSkull`) velges med
 *   talltastene / formelhjulet og kastes med venstreklikk.
 * - Hurtigkast-formler (`shield` på Q, `teleport` hold-og-slipp på E) har egne
 *   taster og HUD-ikoner så du aldri trenger å bytte bort fra hovedformelen!
 * - Passive formler (`slimePulse`, `arcaneOrbs`, `chainSpark`, `rootSpikes`) virker av seg selv.
 * - Formler merket `enabled: false` er satt på pause for fremtidige kart.
 */
import { tune } from '../balance/tune';

export type SpellId = 'force' | 'fire' | 'solarBeam' | 'gravityCrush' | 'demonSkull' | 'shield' | 'teleport' | 'slimePulse' | 'arcaneOrbs' | 'chainSpark' | 'rootSpikes' | 'cut' | 'meteor' | 'void' | 'eclipse';

export interface SpellInfo {
  id: SpellId;
  name: string;
  /** Laget og klar til bruk. */
  ready: boolean;
  /** Aktiv i Skogen (Kart 1). False = satt på pause for fremtidige kart. */
  enabled: boolean;
  /** Passiv formel (utløses automatisk, velges ikke i formelhjulet). */
  passive?: boolean;
  /** Dedikert hurtigkast-handling (Q/E) — brukes rett på tasten utenfor hjulet. */
  hotkey?: 'castShield' | 'castTeleport';
  /** Tid mellom hvert kast (s). */
  cooldown: number;
}

export const SPELLS: SpellInfo[] = tune('spells', 'SPELLS', [
  { id: 'force', name: 'Force Blast', ready: true, enabled: true, cooldown: 1.4 },
  { id: 'fire', name: 'Fireball', ready: true, enabled: true, cooldown: 2 },
  { id: 'solarBeam', name: 'Solar Beam', ready: true, enabled: true, cooldown: 7.5 },
  // Sonen lyser der du sikter; klikk, og alt i den løftes og smelles i bakken
  { id: 'gravityCrush', name: 'Gravity Crush', ready: true, enabled: true, cooldown: 12 },
  // Sikt på et monster og klikk: det ofres, og en demonskalle som sprenger monstre følger deg resten av runden.
  // Ventetiden er hvor lenge det går før du kan ofre på nytt (den nye skallen erstatter den gamle).
  { id: 'demonSkull', name: 'Demon Skull', ready: true, enabled: true, cooldown: 45 },
  { id: 'shield', name: 'Shield', ready: true, enabled: true, hotkey: 'castShield', cooldown: 10 },
  { id: 'teleport', name: 'Teleport', ready: true, enabled: true, hotkey: 'castTeleport', cooldown: 6.5 },
  { id: 'slimePulse', name: 'Slime Pulse', ready: true, enabled: true, passive: true, cooldown: 5 },
  // Kulene går i bane hele tiden, så de har ingen ventetid
  { id: 'arcaneOrbs', name: 'Arcane Orbs', ready: true, enabled: true, passive: true, cooldown: 0 },
  // Ventetiden er hvor ofte lynet slår
  { id: 'chainSpark', name: 'Chain Spark', ready: true, enabled: true, passive: true, cooldown: 3 },
  // Ventetiden er hvor ofte røttene bryter opp
  { id: 'rootSpikes', name: 'Root Spikes', ready: true, enabled: true, passive: true, cooldown: 4 },
  // Satt på pause for fremtidige kart / senere rework
  { id: 'cut', name: 'Dimension Cut', ready: true, enabled: false, cooldown: 30 },
  { id: 'meteor', name: 'Meteor', ready: true, enabled: false, cooldown: 6 },
  { id: 'void', name: 'Black Hole', ready: true, enabled: false, cooldown: 10 },
  { id: 'eclipse', name: 'Eclipse', ready: true, enabled: false, cooldown: 90 },
]);

/** Alle formler som er aktive i Skogen (hovedformler, hurtigkast og passive). */
export const FOREST_SPELLS: readonly SpellId[] = SPELLS.filter((s) => s.enabled).map((s) => s.id);

/** Indeksene i `SPELLS` som vises i formelhjulet (kun aktive offensive hovedformler). */
export const WHEEL_SPELL_INDICES: readonly number[] = SPELLS.reduce<number[]>((acc, s, i) => {
  if (s.enabled && !s.passive && !s.hotkey) acc.push(i);
  return acc;
}, []);

export class SpellBook {
  selected = 0;
  /** Formler du kan bruke (i overlevelse lærer du dem på valgkortene). */
  readonly known: boolean[] = SPELLS.map((s) => s.enabled);
  /** Ventetiden ganges med dette (oppgraderinger). */
  readonly cooldownMul: number[] = SPELLS.map(() => 1);
  private readonly left: number[] = SPELLS.map(() => 0);
  private readonly total: number[] = SPELLS.map((s) => s.cooldown);

  get current(): SpellInfo {
    return SPELLS[this.selected]!;
  }

  /** Velger hovedformel nr. `index` i `SPELLS`. Hurtigkast (Q/E), passive eller pausede velges ikke. */
  select(index: number): boolean {
    const s = SPELLS[index];
    if (!s || !s.ready || !s.enabled || s.passive || s.hotkey || !this.known[index]) return false;
    this.selected = index;
    return true;
  }

  /** Velger plass nr. `slot` (0..n-1) i det aktive formelhjulet. */
  selectWheel(slot: number): boolean {
    const idx = WHEEL_SPELL_INDICES[slot];
    return idx !== undefined ? this.select(idx) : false;
  }

  update(dt: number): void {
    for (let i = 0; i < this.left.length; i++) this.left[i] = Math.max(0, this.left[i]! - dt);
  }

  ready(index = this.selected): boolean {
    return this.left[index]! <= 0;
  }

  /** Bruker trylleformelen hvis den er klar. */
  trigger(index = this.selected): boolean {
    if (!this.ready(index)) return false;
    const c = SPELLS[index]!.cooldown * this.cooldownMul[index]!;
    this.left[index] = c;
    this.total[index] = c;
    return true;
  }

  /** Lengre eller kortere ventetid (f.eks. skjoldet etter Perfect Parry). */
  setCooldown(index: number, seconds: number): void {
    this.left[index] = seconds;
    this.total[index] = seconds;
  }

  /** 0 = klar, 1 = nettopp brukt. */
  cooldownFraction(index: number): number {
    const c = this.total[index]!;
    return c > 0 ? this.left[index]! / c : 0;
  }
}

/** Er formelen passiv (virker av seg selv)? */
export function isPassive(id: SpellId): boolean {
  return !!SPELLS.find((s) => s.id === id)?.passive;
}
