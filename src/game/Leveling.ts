/**
 * Nivåene i overlevelses-modus: exp-linja øverst på skjermen, tallet for
 * nivået, og et lite øyeblikk med lys og lyd når du går opp et nivå.
 * Hvor mange nivåer du har til gode (`pending`) brukes av valgkortene som
 * kommer i neste milepæl.
 */
import { addExp, expForLevel, levelProgress, newLevelState, type LevelState } from './expMath';

export class Leveling {
  state: LevelState = newLevelState();
  /** Nivåer du har gått opp, men ikke valgt noe for ennå. */
  pending = 0;
  /** Kalles hver gang du går opp et nivå. */
  onLevelUp?: (level: number) => void;

  private readonly el: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly levelEl: HTMLSpanElement;
  private readonly popEl: HTMLDivElement;
  private shown = 0;
  private shownLevel = -1;
  private flash = 0;
  private visible = false;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'exp-bar hidden';
    this.el.innerHTML = `
      <div class="exp-track"><div class="exp-fill"></div><div class="exp-shine"></div></div>
      <span class="exp-level"></span>`;
    this.fill = this.el.querySelector('.exp-fill')!;
    this.levelEl = this.el.querySelector('.exp-level')!;
    this.popEl = document.createElement('div');
    this.popEl.className = 'level-pop';
    document.body.append(this.el, this.popEl);
  }

  get level(): number {
    return this.state.level;
  }

  reset(): void {
    this.state = newLevelState();
    this.pending = 0;
    this.shown = 0;
    this.shownLevel = -1;
    this.flash = 0;
    this.popEl.classList.remove('show');
  }

  add(amount: number): void {
    const ups = addExp(this.state, amount);
    if (ups <= 0) return;
    this.pending += ups;
    // Linja går helt fullt før den starter på nytt
    this.shown = 0;
    this.flash = 1;
    this.popEl.textContent = `Level ${this.state.level}!`;
    this.popEl.classList.remove('show');
    void this.popEl.offsetWidth; // start animasjonen på nytt
    this.popEl.classList.add('show');
    this.el.classList.remove('up');
    void this.el.offsetWidth;
    this.el.classList.add('up');
    for (let i = 0; i < ups; i++) this.onLevelUp?.(this.state.level - ups + 1 + i);
  }

  /** Stor tekst midt på skjermen et øyeblikk (f.eks. når en sjef kommer). */
  announce(text: string): void {
    this.popEl.textContent = text;
    this.popEl.classList.remove('show');
    void this.popEl.offsetWidth;
    this.popEl.classList.add('show');
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.el.classList.toggle('hidden', !v);
    if (!v) this.popEl.classList.remove('show');
  }

  update(dt: number): void {
    if (!this.visible) return;
    const target = levelProgress(this.state);
    this.shown += (target - this.shown) * Math.min(1, dt * 10);
    this.fill.style.width = `${(this.shown * 100).toFixed(2)}%`;
    if (this.state.level !== this.shownLevel) {
      this.shownLevel = this.state.level;
      this.levelEl.textContent = `Lv. ${this.state.level}`;
      this.el.title = `${Math.floor(this.state.exp)} / ${expForLevel(this.state.level)}`;
    }
    this.flash = Math.max(0, this.flash - dt * 1.5);
  }
}
