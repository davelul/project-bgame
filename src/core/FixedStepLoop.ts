/**
 * Spill-løkke med fast fysikk-steg.
 *
 * Fysikken kjører alltid i like store steg (standard 60 Hz), uansett hvor
 * mange bilder i sekundet skjermen klarer. Da oppfører fysikken seg likt på
 * treg laptop og rask gaming-PC. Grafikken tegnes én gang per bilde, med en
 * `alpha` (0–1) som sier hvor langt vi er mellom to fysikk-steg, så bevegelser
 * kan glattes ut.
 */
export interface LoopCallbacks {
  /** Kalles med fast steglengde (sekunder). */
  fixedUpdate: (dt: number) => void;
  /**
   * Kalles én gang per bilde. `frameDt` er tiden som gikk i spillet siden
   * forrige bilde, og `realDt` den ekte tiden (de er like når `timeScale` er 1).
   */
  render: (alpha: number, frameDt: number, realDt: number) => void;
}

export class FixedStepLoop {
  readonly step: number;
  /** Maks antall fysikk-steg per bilde, så spillet ikke «spiraler» ved lag. */
  readonly maxStepsPerFrame: number;
  /** Hvor fort tiden går i spillet (1 = vanlig, 0.05 = sakte film). */
  timeScale = 1;
  private accumulator = 0;

  constructor(
    private readonly callbacks: LoopCallbacks,
    hz = 60,
    maxStepsPerFrame = 5,
  ) {
    this.step = 1 / hz;
    this.maxStepsPerFrame = maxStepsPerFrame;
  }

  /**
   * Avanser løkka med `frameDt` sekunder. Returnerer antall fysikk-steg som ble kjørt.
   * Ren funksjon av tid, så den kan testes uten nettleser.
   */
  advance(frameDt: number): number {
    // Ignorer negative/ugyldige verdier og kapp ekstreme hopp (f.eks. når fanen var skjult).
    const real = Number.isFinite(frameDt) && frameDt > 0 ? Math.min(frameDt, 0.25) : 0;
    const dt = real * this.timeScale;
    this.accumulator += dt;

    let steps = 0;
    while (this.accumulator >= this.step && steps < this.maxStepsPerFrame) {
      this.callbacks.fixedUpdate(this.step);
      this.accumulator -= this.step;
      steps++;
    }
    // Hvis vi traff taket, kast resten så vi ikke henger etter for alltid.
    if (steps === this.maxStepsPerFrame && this.accumulator >= this.step) {
      this.accumulator = 0;
    }

    this.callbacks.render(this.accumulator / this.step, dt, real);
    return steps;
  }

  /** Starter løkka med requestAnimationFrame. Returnerer en stopp-funksjon. */
  start(): () => void {
    let last = performance.now();
    let handle = 0;
    const tick = (now: number) => {
      const frameDt = (now - last) / 1000;
      last = now;
      this.advance(frameDt);
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }
}
