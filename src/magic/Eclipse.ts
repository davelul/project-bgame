/**
 * Ultimaten Eclipse: gangen i kastet.
 *
 * Med Eclipse valgt holder du venstre museknapp for å kanalisere.
 * Lærlingen løfter seg i en gyllen aura (immun mot all skade), sola
 * formørkes, og trær og steiner rives opp og samles til en planet i lufta.
 * Når planeten er samlet går resten av seg selv: et øyeblikks stillhet, han
 * slår hånden ned, og planeten styrter. Tiden stopper i treffet, og så
 * farer sjokkbølgen ut over hele kartet: den river ned trærne, knuser alt
 * som kan knuses, dreper alle vanlige monstre og tar en stor del av livet
 * til sjefene.
 *
 * Slipper du knappen før planeten er samlet, brytes formelen: alt trekker
 * seg tilbake, og du får en kortere ventetid.
 *
 * Denne klassen holder tidslinja (`tick`), sier hvor fort verden skal gå
 * (`timeScale`), hvordan kameraet (`cam`) og skjermbildet (`screen`) skal
 * være. Det som vises i verden er i EclipseFx, bildet i render/PostFx, og
 * skaden gjør spillet (main).
 */
import { BREAK_T, ECLIPSE_T, breakFade, eclipseCam, eclipseScreen, eclipseShake, eclipseTimeScale, type EclipseCam, type EclipseScreen } from './eclipseMath';

export type EclipsePhase = 'idle' | 'channel' | 'auto' | 'broken';
export type EclipseBeat = 'release' | 'impact' | 'burst' | 'done' | null;

export class Eclipse {
  phase: EclipsePhase = 'idle';
  /** Ekte sekunder siden knappen ble trykket. */
  t = 0;
  /** Når formelen ble brutt, og hvor lenge siden. */
  private brokeAt = 0;
  private brokenT = 0;
  private readonly hint: HTMLDivElement;
  private text = '';

  constructor() {
    this.hint = document.createElement('div');
    this.hint.className = 'area-hint cut-hint hidden';
    document.body.append(this.hint);
  }

  /** Knappen trykkes: kanaliseringen begynner. */
  begin(): boolean {
    if (this.phase !== 'idle') return false;
    this.phase = 'channel';
    this.t = 0;
    return true;
  }

  /** Er kastet i gang (han svever, er immun og kan ikke gå)? */
  get active(): boolean {
    return this.phase !== 'idle';
  }

  /** Immun mot skade: hele veien til han står på bakken igjen. */
  get immune(): boolean {
    return this.phase === 'channel' || this.phase === 'auto';
  }

  /** Må knappen fortsatt holdes? */
  get channeling(): boolean {
    return this.phase === 'channel';
  }

  /** Hvor langt kanaliseringen er kommet (0–1), til hjelpeteksten. */
  get progress(): number {
    return Math.min(1, this.t / ECLIPSE_T.hold);
  }

  /** Knappen slippes. Gir true hvis formelen ble brutt (sluppet for tidlig). */
  letGo(): boolean {
    if (this.phase !== 'channel') return false;
    this.phase = 'broken';
    this.brokeAt = this.t;
    this.brokenT = 0;
    return true;
  }

  /** Stopper alt (ny runde, besvimt). */
  reset(): void {
    this.phase = 'idle';
    this.t = 0;
  }

  /** Flytter tidslinja med ekte tid. Gir «release» når planeten slippes, «impact» når den treffer, «burst» når sjokkbølgen smeller ut og «done» når alt er over. */
  tick(dt: number): EclipseBeat {
    if (this.phase === 'idle') return null;
    if (this.phase === 'broken') {
      this.brokenT += dt;
      if (this.brokenT >= BREAK_T) {
        this.phase = 'idle';
        return 'done';
      }
      return null;
    }
    const before = this.t;
    this.t += dt;
    const passed = (at: number) => before < at && this.t >= at;
    if (this.phase === 'channel' && this.t >= ECLIPSE_T.hold) this.phase = 'auto';
    if (passed(ECLIPSE_T.release)) return 'release';
    if (passed(ECLIPSE_T.impact)) return 'impact';
    if (passed(ECLIPSE_T.burst)) return 'burst';
    if (this.t >= ECLIPSE_T.end) {
      this.phase = 'idle';
      return 'done';
    }
    return null;
  }

  /** Tiden på tidslinja som skal vises (står stille mens formelen trekker seg tilbake). */
  private get shown(): number {
    return this.phase === 'broken' ? Math.min(this.brokeAt, ECLIPSE_T.darkTo) : this.t;
  }

  private get fade(): number {
    return this.phase === 'broken' ? breakFade(this.brokenT) : this.phase === 'idle' ? 0 : 1;
  }

  /** Hvor fort verden skal gå nå (1 = vanlig). */
  get timeScale(): number {
    return this.phase === 'channel' || this.phase === 'auto' ? eclipseTimeScale(this.t) : 1;
  }

  /** Hvor mye kameraet skal riste (0–1). */
  get shake(): number {
    return this.phase === 'channel' || this.phase === 'auto' ? eclipseShake(this.t) : 0;
  }

  cam(out: EclipseCam): EclipseCam {
    eclipseCam(this.shown, out);
    out.weight *= this.fade;
    return out;
  }

  screen(out: EclipseScreen): EclipseScreen {
    eclipseScreen(this.shown, out);
    const f = this.fade;
    out.sun *= f;
    out.lens *= f;
    if (this.phase === 'broken') out.lines = out.duo = out.invert = out.flash = out.aberr = out.shockAmount = 0;
    return out;
  }

  /**
   * Hver ramme. `show` = spillet er i gang og ikke dekket av hjulet eller
   * menyen, `selected` = Eclipse er valgt, `ready` = den er klar.
   */
  update(show: boolean, selected: boolean, ready: boolean): void {
    const text = !show
      ? ''
      : this.phase === 'channel'
        ? `Keep holding … ${Math.round(this.progress * 100)}%`
        : selected && ready && this.phase === 'idle'
          ? 'Hold the left mouse button to channel the Eclipse'
          : '';
    if (text !== this.text) {
      this.text = text;
      this.hint.classList.toggle('hidden', !text);
      if (text) this.hint.textContent = text;
    }
  }
}
