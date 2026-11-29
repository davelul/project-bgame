/**
 * Hjulet for å velge trylleformel: hold høyre museknapp og dra musa mot
 * formelen. Musebevegelsen samles i en liten «pekepinne» midt på skjermen;
 * retningen den peker bestemmer hvilken formel som er markert.
 * Ren logikk, så den kan testes.
 */
export const RADIAL = {
  /** Hvor langt (px musebevegelse) pekeren kan gå ut fra midten. */
  reach: 90,
  /** Hvor langt ut pekeren må før noe markeres (0–1). */
  deadzone: 0.3,
} as const;

export class RadialPicker {
  x = 0;
  y = 0;

  constructor(readonly slots: number) {}

  reset(): void {
    this.x = 0;
    this.y = 0;
  }

  /** Legger til musebevegelse (px). Pekeren holdes innenfor sirkelen. */
  move(dx: number, dy: number): void {
    this.x += dx / RADIAL.reach;
    this.y += dy / RADIAL.reach;
    const len = Math.hypot(this.x, this.y);
    if (len > 1) {
      this.x /= len;
      this.y /= len;
    }
  }

  /** Markert plass (0 er rett opp, så med klokka), eller null midt i. */
  get hovered(): number | null {
    if (Math.hypot(this.x, this.y) < RADIAL.deadzone) return null;
    return slotAt(Math.atan2(this.x, -this.y), this.slots);
  }
}

/** Hvilken plass en vinkel (0 = opp, med klokka, radianer) hører til. */
export function slotAt(angle: number, slots: number): number {
  const step = (Math.PI * 2) / slots;
  let a = angle + step / 2;
  a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.floor(a / step) % slots;
}

/** Vinkelen (0 = opp, med klokka) til midten av en plass. */
export function slotAngle(index: number, slots: number): number {
  return (index / slots) * Math.PI * 2;
}
