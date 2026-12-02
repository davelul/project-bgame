/**
 * Livet til magikeren. Ren logikk uten grafikk, så den kan testes.
 * Monstrene bruker samme system senere.
 */
import { FORCE_EXPLOSION, type Explosion } from '../magic/blast';
import { tune } from '../balance/tune';

export const HEALTH = tune('player', 'HEALTH', {
  /** Maks liv ved start av en runde. */
  max: 100,
  /** Hvor lenge etter siste skade før livet begynner å fylles opp igjen (s). */
  regenDelay: 5,
  /** Hvor fort livet fylles opp igjen (liv/s). */
  regenRate: 8,
  /** Hvor lenge du er usårbar etter å ha våknet igjen (s). */
  spawnProtection: 2,
} as const);

export class Health {
  hp: number = HEALTH.max;
  max: number = HEALTH.max;
  /** Fylles livet opp av seg selv etter en stund uten skade? (Av i overlevelse.) */
  naturalRegen = true;
  /** Sekunder siden sist skade. */
  sinceHurt = Infinity;
  /** Usårbar så lenge denne er > 0 (s). */
  protection = 0;

  get dead(): boolean {
    return this.hp <= 0;
  }

  get fraction(): number {
    return Math.max(0, this.hp) / this.max;
  }

  /** Gir skade. Returnerer hvor mye som faktisk ble trukket fra. */
  damage(amount: number): number {
    if (amount <= 0 || this.dead || this.protection > 0) return 0;
    const before = this.hp;
    this.hp = Math.max(0, this.hp - amount);
    this.sinceHurt = 0;
    return before - this.hp;
  }

  heal(amount: number): void {
    if (this.dead) return;
    this.hp = Math.min(this.max, this.hp + amount);
  }

  update(dt: number): void {
    this.protection = Math.max(0, this.protection - dt);
    if (this.dead) return;
    this.sinceHurt += dt;
    if (this.naturalRegen && this.sinceHurt >= HEALTH.regenDelay) this.heal(HEALTH.regenRate * dt);
  }

  /** Full helse igjen (når du våkner ved startpunktet). */
  reset(): void {
    this.hp = this.max;
    this.sinceHurt = Infinity;
    this.protection = HEALTH.spawnProtection;
  }
}

/**
 * Fallskade fra hvor fort du traff bakken (m/s). Vanlige hopp og små fall
 * gjør ingenting; omtrent 4 m fall begynner å gjøre vondt.
 */
export const FALL = tune('player', 'FALL', {
  /** Fart (m/s) du tåler å treffe bakken med uten skade. */
  safeSpeed: 14,
  /** Skade per m/s over det. */
  perMs: 5.5,
} as const);
export function fallDamage(speed: number): number {
  return Math.max(0, (speed - FALL.safeSpeed) * FALL.perMs);
}

/**
 * Skade fra ditt eget smell hvis det går av rett ved deg. Force Blast skader
 * deg ikke lenger (selvskaden er 0), men ildkula gjør det fortsatt.
 */
export const SELF_BLAST = { max: FORCE_EXPLOSION.selfDamage, reach: FORCE_EXPLOSION.selfReach } as const;
export function selfBlastDamage(dist: number, e: Pick<Explosion, 'selfDamage' | 'selfReach'> = FORCE_EXPLOSION): number {
  if (dist >= e.selfReach) return 0;
  const f = 1 - dist / e.selfReach;
  return e.selfDamage * f;
}
