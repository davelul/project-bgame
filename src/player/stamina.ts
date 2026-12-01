/**
 * Stamina for nød-sprint: tømmes mens du sprinter, har en kort pause før
 * den lader opp igjen, og lader sakte. Tømmer du den helt til null, må du
 * vente litt ekstra (utmattet) før du kan sprinte igjen.
 *
 * Ren logikk uten grafikk, så den kan testes.
 */
import { tune } from '../balance/tune';

export const STAMINA = tune('player', 'STAMINA', {
  /** Maks stamina ved start av en runde. */
  max: 100,
  /** Forbruk per sekund mens du sprinter og beveger deg. */
  drain: 35,
  /** Hvor fort stamina lader opp igjen per sekund (seint). */
  regen: 11,
  /** Kort pause etter sprint før stamina begynner å lade (s). */
  regenDelay: 1.6,
  /** Lengre pause før lading hvis du tømte hele baren til 0 (s). */
  exhaustedDelay: 2.4,
  /** Andel (0–1) stamina må nå før du kan sprinte igjen etter utmattelse. */
  exhaustedThreshold: 0.2,
} as const);

export class Stamina {
  value: number = STAMINA.max;
  max: number = STAMINA.max;
  /** Multiplikator for lading (oppgraderinger / Spider Silk). */
  regenMul = 1;
  /** Sann når baren er tømt helt til 0, til den har ladet over terskelen. */
  exhausted = false;
  /** Om spilleren faktisk sprintet i forrige steg. */
  sprinting = false;
  /** Sekunder siden sist du sprintet. */
  sinceSprint = Infinity;
  /** Kort puls når spilleren prøver å sprinte uten stamina (til HUD). */
  depletedPulse = 0;

  get fraction(): number {
    return this.max > 0 ? Math.max(0, Math.min(1, this.value / this.max)) : 0;
  }

  get full(): boolean {
    return this.value >= this.max - 1e-4;
  }

  /**
   * Ett fysikk-steg. Returnerer `true` hvis spilleren faktisk får sprinte.
   * `wantSprint` = Shift holdes, `moving` = spilleren har bevegelsesinput.
   */
  step(wantSprint: boolean, moving: boolean, dt: number): boolean {
    this.depletedPulse = Math.max(0, this.depletedPulse - dt);
    if (wantSprint && moving) {
      if (!this.exhausted && this.value > 0) {
        this.sprinting = true;
        this.sinceSprint = 0;
        this.value = Math.max(0, this.value - STAMINA.drain * dt);
        if (this.value <= 0) {
          this.exhausted = true;
          this.depletedPulse = 0.45;
        }
        return true;
      }
      this.depletedPulse = 0.35;
    }
    this.sprinting = false;
    this.sinceSprint += dt;
    const delay = this.exhausted ? STAMINA.exhaustedDelay : STAMINA.regenDelay;
    if (this.sinceSprint > delay && this.value < this.max) {
      const regenDt = Math.min(dt, this.sinceSprint - delay);
      this.value = Math.min(this.max, this.value + STAMINA.regen * this.regenMul * regenDt);
      if (this.exhausted && this.fraction >= STAMINA.exhaustedThreshold) this.exhausted = false;
    }
    return false;
  }

  /** Oppdaterer maks stamina ved oppgraderinger (gir også den ekstra delen). */
  setMax(nextMax: number): void {
    const safe = Math.max(1, nextMax);
    if (safe > this.max) this.value += safe - this.max;
    this.max = safe;
    this.value = Math.min(this.value, this.max);
  }

  /** Full stamina igjen (ny runde / oppvåkning). */
  reset(): void {
    this.value = this.max;
    this.exhausted = false;
    this.sprinting = false;
    this.sinceSprint = Infinity;
    this.depletedPulse = 0;
  }
}
