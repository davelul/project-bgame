/**
 * HUD: livsmåleren nede til venstre, rødt blink i kantene når du blir
 * skadet, og mørket når magikeren besvimer.
 */
import type { Health } from '../player/health';

const HEART = `<svg viewBox="0 0 32 30" aria-hidden="true">
  <polygon points="16,29 2,15 1,8 5,2 11,1 16,6" fill="#e8455f"/>
  <polygon points="16,29 30,15 31,8 27,2 21,1 16,6" fill="#ff6b81"/>
  <polygon points="16,6 11,1 5,2 9,9" fill="#ff8fa0"/>
  <polygon points="16,6 9,9 2,15 16,29" fill="#d63a55"/>
  <polygon points="16,6 23,10 30,15 16,29" fill="#f2566f"/>
  <polygon points="7,5 10,4 8,8" fill="#ffd3da"/>
</svg>`;

export class Hud {
  private readonly root: HTMLDivElement;
  private readonly fill: HTMLDivElement;
  private readonly trail: HTMLDivElement;
  private readonly text: HTMLSpanElement;
  private readonly heart: HTMLDivElement;
  private readonly vignette: HTMLDivElement;
  private readonly faintEl: HTMLDivElement;
  /** Det som vises (glir mot det ekte livet). */
  private shown = 1;
  /** Den lyse «hale»-delen som viser hvor mye du nettopp mistet. */
  private trailValue = 1;
  private trailHold = 0;
  private hurtPulse = 0;
  private healGlow = 0;
  private time = 0;
  private lastHp = -1;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'hud hidden';
    this.root.innerHTML = `
      <div class="hp">
        <div class="hp-heart">${HEART}</div>
        <div class="hp-bar">
          <div class="hp-trail"></div>
          <div class="hp-fill"></div>
          <div class="hp-ticks"></div>
        </div>
        <span class="hp-text"></span>
      </div>`;
    this.fill = this.root.querySelector('.hp-fill')!;
    this.trail = this.root.querySelector('.hp-trail')!;
    this.text = this.root.querySelector('.hp-text')!;
    this.heart = this.root.querySelector('.hp-heart')!;

    this.vignette = document.createElement('div');
    this.vignette.className = 'hurt-vignette';
    this.faintEl = document.createElement('div');
    this.faintEl.className = 'faint';
    this.faintEl.innerHTML = '<div class="faint-text">Du besvimte …</div>';
    document.body.append(this.vignette, this.root, this.faintEl);
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
    if (!v) this.vignette.style.opacity = '0';
  }

  /** Kalles når du blir skadet: rødt blink i kantene og hjertet rister. */
  hurt(amount: number): void {
    this.hurtPulse = Math.min(1, this.hurtPulse + 0.35 + amount / 40);
    this.trailHold = 0.6;
    this.heart.classList.remove('hit');
    void this.heart.offsetWidth; // start animasjonen på nytt
    this.heart.classList.add('hit');
  }

  /** Teksten som vises mens skjermen er mørk (f.eks. hvor lenge du holdt ut). */
  setFaintText(text: string): void {
    this.faintEl.querySelector('.faint-text')!.textContent = text;
  }

  /** 0 = vanlig, 1 = helt svart (besvimt). */
  faint(k: number, showText: boolean): void {
    this.faintEl.style.opacity = String(k);
    this.faintEl.classList.toggle('show-text', showText);
  }

  update(dt: number, health: Health): void {
    this.time += dt;
    const target = health.fraction;
    // Fyllet glir raskt ned og rolig opp
    const rate = target < this.shown ? 14 : 3;
    this.shown += (target - this.shown) * Math.min(1, rate * dt);
    if (target > this.trailValue) this.trailValue = target;
    if (this.trailHold > 0) this.trailHold -= dt;
    else this.trailValue += (this.shown - this.trailValue) * Math.min(1, 4 * dt);
    if (health.hp > this.lastHp && this.lastHp >= 0 && health.sinceHurt > 0) this.healGlow = Math.min(1, this.healGlow + dt * 4);
    else this.healGlow = Math.max(0, this.healGlow - dt * 2);
    this.lastHp = health.hp;

    this.fill.style.width = `${(this.shown * 100).toFixed(2)}%`;
    this.trail.style.width = `${(this.trailValue * 100).toFixed(2)}%`;
    this.text.textContent = `${Math.ceil(Math.max(0, health.hp))}`;
    const low = target > 0 && target < 0.3;
    this.root.classList.toggle('low', low);
    this.root.classList.toggle('healing', this.healGlow > 0.3 && target < 1);

    // Rødt i kantene: blink ved skade, og svak puls når livet er lavt
    this.hurtPulse = Math.max(0, this.hurtPulse - dt * 1.6);
    const pulse = low ? (0.4 + 0.15 * Math.sin(this.time * 5)) * (1.6 - target / 0.3) : 0;
    this.vignette.style.opacity = Math.min(1, this.hurtPulse * 0.9 + pulse).toFixed(3);
  }
}
