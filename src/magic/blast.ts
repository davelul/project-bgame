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

/**
 * Et smell: hvor langt det når, hvor hardt det dytter og hvor mye vondt det
 * gjør. Kraftstøtet og ildkula bruker samme regnestykker med ulike tall.
 */
export interface Explosion {
  /** Radius på trykkbølgen (m). */
  radius: number;
  /** Fartsendring (m/s) for en ting rett ved treffet. */
  strength: number;
  /** Ekstra løft oppover. */
  lift: number;
  /** Skade på ting (tønner, kasser …) rett ved treffet. */
  damage: number;
  /** Hvor langt skaden når, i tillegg til tingens størrelse (m). */
  damageReach: number;
  /** Skade på magikeren selv rett ved treffet. */
  selfDamage: number;
  /** Hvor langt skaden på magikeren selv når (m). */
  selfReach: number;
}

export const FORCE_EXPLOSION: Explosion = {
  radius: BLAST.radius,
  strength: BLAST.strength,
  lift: BLAST.lift,
  damage: 50,
  damageReach: BLAST.radius * 0.55,
  selfDamage: 25,
  selfReach: BLAST.radius * 0.7,
};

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
export function blastImpulse(center: Vec3, pos: Vec3, mass: number, e: Pick<Explosion, 'radius' | 'strength' | 'lift'> = FORCE_EXPLOSION): Vec3 | null {
  const dx = pos.x - center.x;
  const dy = pos.y - center.y;
  const dz = pos.z - center.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist >= e.radius) return null;
  const falloff = 1 - dist / e.radius;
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
  ny = Math.max(ny, 0) + e.lift;
  const len = Math.hypot(nx, ny, nz);
  const dv = e.strength * k; // fartsendring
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

/** Ildkula: tregere enn kraftstøtet, men smeller mye kraftigere. */
export const FIRE = {
  speed: 26,
  range: 80,
} as const;

export const FIRE_EXPLOSION: Explosion = {
  radius: 5,
  strength: 13,
  lift: 1.1,
  damage: 85,
  damageReach: 3.2,
  selfDamage: 45,
  selfReach: 3.8,
};
