/**
 * Regnestykkene bak Phase Blink (reworket teleportering), uten grafikk og
 * fysikkmotor, så de kan testes.
 */
import type { Vec3 } from './blast';
import { tune } from '../balance/tune';

export const TELEPORT = tune('spells', 'TELEPORT', {
  /** Hvor langt du kan blinke (m) — balansert mot stamina. */
  range: 14,
  /** Ventetid per Blink-ladning (s). */
  cooldown: 6.5,
  /** Nærmere enn dette er ikke verdt det (m). */
  minDistance: 1.5,
  /** Bakker brattere enn dette kan du ikke stå på (y-delen av normalen). */
  walkable: 0.6,
  /** Hvor langt unna en vegg du havner (m). */
  wallGap: 0.55,
  /** Hvor mange steg tilbake mot deg vi prøver hvis det ikke er plass (og hvor lange). */
  retries: 8,
  retryStep: 0.6,
  /** Hvor langt ned vi leter etter bakken under et punkt i lufta (m). */
  dropDepth: 40,
  /** Hvor mye synsfeltet hopper når du blinker (grader). */
  fovKick: 14,
  /** Kort usårbarhet (i-frames) ved landing (s). */
  iframeDuration: 0.35,
  /** Fartboost ved landing (1.25 = +25% fart) og varighet (s). */
  speedBoost: 1.25,
  speedBoostDuration: 1.5,
  /** Lett trykkbølge ved landing (radius og styrke). */
  landingPushRadius: 2.8,
  landingPushStrength: 8,
  /** Tid avreise-etterbildet står før det imploderer (s). */
  afterimageDelay: 0.85,
  /** Radius og grunnskade på implosjonen der du blinket fra. */
  afterimageRadius: 3.6,
  afterimageDamage: 60,
} as const);

/** Holder styr på Blink-ladninger (1 fra start, opptil 3 med Epic-kort). */
export class ChargePool {
  charges = 1;
  maxCharges = 1;
  /** Tid igjen til neste ladning er ferdig (s). */
  private timer = 0;
  private total: number = TELEPORT.cooldown;

  setMax(max: number): void {
    const safe = Math.max(1, Math.floor(max));
    if (safe > this.maxCharges) this.charges += safe - this.maxCharges;
    this.maxCharges = safe;
    this.charges = Math.min(this.charges, this.maxCharges);
    if (this.charges >= this.maxCharges) this.timer = 0;
  }

  get ready(): boolean {
    return this.charges > 0;
  }

  /** Andel (0–1) igjen av nedkjølingen til neste ladning (0 = full). */
  get cooldownFraction(): number {
    if (this.charges >= this.maxCharges || this.total <= 0) return 0;
    return Math.max(0, Math.min(1, this.timer / this.total));
  }

  /** Bruker én ladning. `cooldownSeconds` er gjeldende ventetid (med oppgraderinger). */
  spend(cooldownSeconds: number): boolean {
    if (this.charges <= 0) return false;
    const wasFull = this.charges >= this.maxCharges;
    this.charges--;
    if (wasFull || this.timer <= 0) {
      this.total = Math.max(0.2, cooldownSeconds);
      this.timer = this.total;
    }
    return true;
  }

  update(dt: number, cooldownSeconds: number): void {
    if (this.charges >= this.maxCharges) {
      this.timer = 0;
      return;
    }
    this.timer -= dt;
    while (this.timer <= 0 && this.charges < this.maxCharges) {
      this.charges++;
      if (this.charges < this.maxCharges) {
        this.total = Math.max(0.2, cooldownSeconds);
        this.timer += this.total;
      } else {
        this.timer = 0;
      }
    }
  }

  reset(): void {
    this.charges = this.maxCharges;
    this.timer = 0;
  }
}

/** Flytting av et merket område gjennom portaler (sandkasse). */
export const AREA = tune('spells', 'AREA', {
  /** Radius på området: start, minst, størst, og endring per hakk på hjulet (m). */
  radius: 2.5,
  minRadius: 1,
  maxRadius: 6,
  radiusStep: 0.25,
  /** Hvor høyt over bakken midten av området er, som andel av radius. */
  centerUp: 0.35,
  /** Hvor høyt over området portalen henger (m over toppen av kula). */
  portalGap: 1.2,
  /** Ekstra høyde der tingene spyttes ut, så de faller ned på bakken (m). */
  lift: 2.2,
  /** Tidslinje (s): suges inn, portalen lukkes, ny portal åpnes, spyttes ut og lukkes. */
  suckStart: 0.35,
  suckEnd: 1.5,
  closeSource: 1.8,
  openTarget: 2.6,
  spitStart: 3.0,
  spitEnd: 3.8,
  closeTarget: 4.6,
  /** Ventetid etter en flytting (s). */
  cooldown: 3,
} as const);

/** Ny radius etter `steps` hakk på hjulet (opp = større). */
export function stepRadius(r: number, steps: number): number {
  const n = Math.round((r - steps * AREA.radiusStep) / AREA.radiusStep) * AREA.radiusStep;
  return Math.min(AREA.maxRadius, Math.max(AREA.minRadius, n));
}

/**
 * Hvor en ting havner når området flyttes: samme plass i forhold til
 * midten av området, pluss litt løft.
 */
export function movedPosition(pos: Vec3, from: Vec3, to: Vec3): Vec3 {
  return { x: to.x + pos.x - from.x, y: to.y + pos.y - from.y + AREA.lift, z: to.z + pos.z - from.z };
}

/** Kan man stå på en flate med denne normalen? */
export function walkable(normalY: number): boolean {
  return normalY >= TELEPORT.walkable;
}

/**
 * Punkter vi prøver å lande ved, fra treffet og tilbake mot deg: først
 * selve treffet (litt ut fra veggen), så et stykke tilbake langs siktelinja
 * for hvert forsøk. Stopper før det blir for nært.
 */
export function candidates(from: Vec3, dir: Vec3, dist: number, normal: Vec3 | null): Vec3[] {
  const out: Vec3[] = [];
  const nx = normal ? normal.x * TELEPORT.wallGap : 0;
  const nz = normal ? normal.z * TELEPORT.wallGap : 0;
  for (let i = 0; i <= TELEPORT.retries; i++) {
    const d = dist - (normal && !walkable(normal.y) ? TELEPORT.wallGap : 0) - i * TELEPORT.retryStep;
    if (d < TELEPORT.minDistance) break;
    out.push({
      x: from.x + dir.x * d + (i === 0 ? nx : 0),
      y: from.y + dir.y * d,
      z: from.z + dir.z * d + (i === 0 ? nz : 0),
    });
  }
  return out;
}
