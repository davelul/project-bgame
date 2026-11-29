/**
 * Filtrerer bort falske, enorme musehopp.
 *
 * Nettlesere (særlig Chrome på Windows) sender av og til en enkelt
 * mousemove-hendelse med en helt urealistisk stor bevegelse mens musa er
 * låst. Det får kameraet til å spinne rundt i et blunk. Vi sammenligner hver
 * hendelse med hvor fort musa nettopp har beveget seg, og kaster de som er
 * altfor store til å være ekte.
 */
export class MouseSpikeFilter {
  /** Glidende gjennomsnitt av bevegelse per hendelse (piksler). */
  private avg = 0;

  constructor(
    /** Hopp under denne grensen godtas alltid. */
    private readonly alwaysOk = 60,
    /** Hopp over denne grensen kastes alltid. */
    private readonly neverOk = 600,
    /** Hvor mange ganger større enn snittet et hopp kan være. */
    private readonly ratio = 8,
  ) {}

  /** Returnerer true hvis bevegelsen er ekte og skal brukes. */
  accept(dx: number, dy: number): boolean {
    const size = Math.hypot(dx, dy);
    const ok = size <= this.alwaysOk || (size < this.neverOk && size <= Math.max(this.alwaysOk, this.avg * this.ratio));
    if (ok) this.avg = this.avg * 0.8 + size * 0.2;
    return ok;
  }

  reset(): void {
    this.avg = 0;
  }
}
