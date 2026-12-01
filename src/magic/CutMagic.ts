/**
 * Dimensjonskuttet (ultimatet): gangen i kastet.
 *
 * Med Kutt valgt holder du venstre museknapp og sveiper siktet over det du
 * vil kutte. Kameraet snur som vanlig; kuttet går fra der siktet pekte da
 * du trykket til der det peker når du slipper.
 *
 * Når du slipper kutter magikeren lufta: en sylskarp strek. Tiden bremser
 * til den nesten står, og verden blir svart-hvit. Så revner rommet langs
 * streken, og de to halvdelene av bildet sklir fra hverandre med tomrom
 * imellom. Tiden henger fortsatt. Først når den slipper taket kommer
 * skaden, vinden og alt det andre.
 *
 * Denne klassen holder tidslinja (`tick`), sier hvor fort verden skal gå
 * (`timeScale`) og hvordan kuttet ser ut på skjermen (`apply`). Bildet
 * tegnes av render/PostFx, det som skjer i skogen av CutEffects, og selve
 * kuttingen gjør spillet (main).
 */
import { CUT_T, cutLook, cutTimeScale, type CutLook } from './cutMath';

export type CutPhase = 'idle' | 'mark' | 'hang' | 'after';
export type CutBeat = 'slow' | 'split' | 'impact' | null;

export class CutMagic {
  phase: CutPhase = 'idle';
  /** Tiden siden knappen ble sluppet (ekte sekunder). */
  t = 0;
  /** Teksten nederst (tom = ingen). */
  private text = '';
  private readonly hint: HTMLDivElement;
  private focus = 0;
  private time = 0;
  private readonly look: CutLook = { line: 0, draw: 2, gap: 0, shear: 0, tail: 0.22, mono: 0, invert: 0, flash: 0, waveR: 0, waveK: 0 };

  constructor() {
    this.hint = document.createElement('div');
    this.hint.className = 'area-hint cut-hint hidden';
    document.body.append(this.hint);
  }

  /** Knappen trykkes: du begynner å merke av kuttet. */
  begin(): void {
    if (this.phase !== 'idle') return;
    this.phase = 'mark';
  }

  /** Merker du av et kutt nå? */
  get marking(): boolean {
    return this.phase === 'mark';
  }

  /** Er et kutt på gang (merkes av, eller tiden henger)? */
  get active(): boolean {
    return this.phase === 'mark' || this.phase === 'hang';
  }

  /** Skal kuttet tegnes på skjermen nå? */
  get visible(): boolean {
    return this.phase !== 'idle' || this.focus > 0;
  }

  /** Knappen slippes med en lang nok strek: lufta kuttes. */
  release(): void {
    if (this.phase !== 'mark') return;
    this.phase = 'hang';
    this.t = 0;
  }

  /** Avbryter mens du merker av (byttet formel, hjulet, besvimt). */
  cancel(): void {
    if (this.phase === 'mark') this.phase = 'idle';
  }

  /** Stopper alt (ny runde). */
  reset(): void {
    this.phase = 'idle';
    this.focus = 0;
  }

  /** Hvor fort verden skal gå nå (1 = vanlig). */
  get timeScale(): number {
    return this.phase === 'hang' || this.phase === 'after' ? cutTimeScale(this.t) : 1;
  }

  /**
   * Flytter tidslinja med ekte tid. Gir «slow» når tiden bremser, «split»
   * når rommet revner og «impact» når tiden slipper taket og skaden kommer.
   */
  tick(dt: number): CutBeat {
    if (this.phase !== 'hang' && this.phase !== 'after') return null;
    const before = this.t;
    this.t += dt;
    const passed = (at: number) => before < at && this.t >= at;
    if (this.phase === 'hang') {
      if (this.t >= CUT_T.impact) {
        this.phase = 'after';
        return 'impact';
      }
      if (passed(CUT_T.split)) return 'split';
      if (passed(CUT_T.slow)) return 'slow';
    } else if (this.t >= CUT_T.end) this.phase = 'idle';
    return null;
  }

  /**
   * Hver ramme, med ekte tid. `show` = spillet er i gang og ikke dekket av
   * hjulet eller menyen, `selected` = Kutt er valgt, `ready` = det er klart.
   */
  update(dt: number, show: boolean, selected: boolean, ready: boolean): void {
    this.time += dt;
    const want = this.phase === 'mark' ? 1 : 0;
    this.focus += (want - this.focus) * Math.min(1, dt * (want ? 9 : 14));
    if (this.focus < 0.004) this.focus = 0;
    const text = !show ? '' : this.phase === 'mark' ? 'Release to cut' : selected && ready && this.phase === 'idle' ? 'Hold the left mouse button and sweep the crosshair across what you want to cut' : '';
    if (text !== this.text) {
      this.text = text;
      this.hint.classList.toggle('hidden', !text);
      if (text) this.hint.textContent = text;
    }
  }

  /** Skriver utseendet akkurat nå til skjermbildet (RiftLook i render/PostFx). */
  apply(rift: CutLook & { time: number }): void {
    const l = this.look;
    if (this.phase === 'hang' || this.phase === 'after') cutLook(this.t, l);
    else {
      // Mens du sikter: en tynn, dirrende strek, og verden mister litt farge
      l.line = this.focus * (0.5 + 0.08 * Math.sin(this.time * 31));
      l.draw = 2;
      l.gap = l.shear = l.invert = l.flash = l.waveK = l.waveR = 0;
      l.tail = 0.1;
      l.mono = this.focus * 0.3;
    }
    Object.assign(rift, l);
    rift.time = this.time;
  }
}
