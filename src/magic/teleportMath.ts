/**
 * Regnestykkene bak teleporteringen, uten grafikk og fysikkmotor, så de kan testes.
 */
import type { Vec3 } from './blast';
import { tune } from '../balance/tune';

export const TELEPORT = tune('spells', 'TELEPORT', {
  /** Hvor langt du kan teleportere (m). */
  range: 32,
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
  /** Hvor mye synsfeltet hopper når du teleporterer (grader). */
  fovKick: 16,
} as const);

/** Flytting av et merket område gjennom portaler. */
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
