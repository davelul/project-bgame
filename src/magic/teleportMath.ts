/**
 * Regnestykkene bak teleporteringen, uten grafikk og fysikkmotor, så de kan testes.
 */
import type { Vec3 } from './blast';

export const TELEPORT = {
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
} as const;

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
