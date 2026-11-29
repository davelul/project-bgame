/**
 * Regnestykkene bak kraftstøtet, uten grafikk og fysikkmotor, så de kan testes.
 */
export const BLAST = {
  /** Fart på kulen (m/s). */
  speed: 34,
  /** Hvor langt kulen kan fly før den løser seg opp (m). */
  range: 70,
  /** Radius på trykkbølgen (m). */
  radius: 3.6,
  /** Hvor hardt den dytter, i m/s fart gitt til en ting rett ved treffet. */
  strength: 10,
  /** Ekstra løft oppover, så ting spretter i stedet for å skli. */
  lift: 0.8,
  /** Tid mellom hvert kraftstøt (s). */
  cooldown: 0.4,
} as const;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Dytt (impuls) som gis til en ting med massen `mass` som står i `pos`, når
 * trykkbølgen smeller i `center`. Myk kurve: fullt dytt nær midten, null ved
 * kanten. Returnerer null hvis tingen er utenfor rekkevidde.
 */
export function blastImpulse(center: Vec3, pos: Vec3, mass: number): Vec3 | null {
  const dx = pos.x - center.x;
  const dy = pos.y - center.y;
  const dz = pos.z - center.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist >= BLAST.radius) return null;
  const falloff = 1 - dist / BLAST.radius;
  const k = falloff * falloff * (3 - 2 * falloff); // smoothstep
  // Retning ut fra treffpunktet. Rett oppå: rett opp.
  let nx = 0;
  let ny = 1;
  let nz = 0;
  if (dist > 1e-4) {
    nx = dx / dist;
    ny = dy / dist;
    nz = dz / dist;
  }
  ny = Math.max(ny, 0) + BLAST.lift;
  const len = Math.hypot(nx, ny, nz);
  const dv = BLAST.strength * k; // fartsendring
  return { x: (nx / len) * dv * mass, y: (ny / len) * dv * mass, z: (nz / len) * dv * mass };
}

/** Enkel nedtelling for hvor ofte man kan skyte. */
export class Cooldown {
  private left = 0;
  constructor(private readonly duration: number) {}
  update(dt: number): void {
    this.left = Math.max(0, this.left - dt);
  }
  get ready(): boolean {
    return this.left <= 0;
  }
  /** Prøver å bruke den. Returnerer true hvis det gikk. */
  trigger(): boolean {
    if (this.left > 0) return false;
    this.left = this.duration;
    return true;
  }
}
