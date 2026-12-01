/**
 * Valgkortene når du går opp et nivå: tre kort midt på skjermen, og spillet
 * står stille til du har valgt (klikk, eller 1/2/3). Kortene tar ikke imot
 * valg det første lille øyeblikket, så et klikk du allerede var i gang med
 * (for å kaste en formel) ikke velger et kort ved et uhell.
 */
import { SPELLS, type SpellId } from '../magic/spells';
import { HEAL_AMOUNT, MAX_LEVEL, STAT_INFO, upgradeText, type Card, type StatId } from '../game/upgrades';
import { SPELL_ICONS } from './spellIcons';

/** Kort forklaring på kortet som lærer deg en ny formel. */
const SPELL_TEXT: Record<SpellId, string> = {
  force: 'A blast that pushes and hurts everything it hits',
  fire: 'A fireball that explodes hard and sets the grass on fire',
  shield: 'A bubble around you that keeps monsters out',
  teleport: 'Jump to where you aim, straight past the monsters',
  cut: 'Draw a line, and everything it crosses is cut in two',
  meteor: 'Call down a meteor from the sky where you aim',
  void: 'A black hole that sucks in everything around it',
  eclipse: 'Ultimate: eclipse the sun and drop a planet that wipes out every monster on the map',
};

const STAT_ICONS: Record<StatId, string> = {
  vitality: `<svg viewBox="0 0 48 48"><polygon points="24,42 6,24 5,14 11,7 18,6 24,12" fill="#e8455f"/><polygon points="24,42 42,24 43,14 37,7 30,6 24,12" fill="#ff6b81"/><rect x="21" y="16" width="6" height="18" rx="1" fill="#fff"/><rect x="15" y="22" width="18" height="6" rx="1" fill="#fff"/></svg>`,
  swift: `<svg viewBox="0 0 48 48"><polygon points="14,10 26,10 26,30 40,34 40,40 12,40" fill="#7fd0ff"/><polygon points="14,10 20,10 20,40 12,40" fill="#4fa6e0"/><g stroke="#e9fbff" stroke-width="3" stroke-linecap="round"><path d="M2 20h8M4 28h7M2 36h8"/></g></svg>`,
  magnet: `<svg viewBox="0 0 48 48"><path d="M10 8v16a14 14 0 0 0 28 0V8h-9v16a5 5 0 0 1-10 0V8z" fill="#ff5a6e"/><rect x="10" y="6" width="9" height="7" fill="#e8f2ff"/><rect x="29" y="6" width="9" height="7" fill="#e8f2ff"/><polygon points="24,36 28,40 24,46 20,40" fill="#5fe8b0"/></svg>`,
  focus: `<svg viewBox="0 0 48 48"><polygon points="12,4 36,4 36,8 28,22 36,38 36,44 12,44 12,38 20,22 12,8" fill="#ffd166"/><polygon points="16,10 32,10 24,21" fill="#fff4cc"/><polygon points="24,28 32,40 16,40" fill="#fff4cc"/></svg>`,
};

const HEAL_ICON = `<svg viewBox="0 0 48 48"><polygon points="24,42 6,24 5,14 11,7 18,6 24,12" fill="#e8455f"/><polygon points="24,42 42,24 43,14 37,7 30,6 24,12" fill="#ff6b81"/></svg>`;

const KEYS: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 };

function spellName(id: SpellId): string {
  return SPELLS.find((s) => s.id === id)?.name ?? id;
}

export class LevelUpCards {
  /** Er kortene fremme? */
  open = false;
  /** Kalles med kortet du valgte. */
  onPick?: (card: Card) => void;
  /** Lyd når musa går over et kort, og når et kort velges. */
  onHover?: () => void;

  private readonly root: HTMLDivElement;
  private readonly title: HTMLDivElement;
  private readonly row: HTMLDivElement;
  private cards: Card[] = [];
  private lockedUntil = 0;
  private picked = false;
  /** Trekk nye kort / forvis et kort (fra talentene). */
  onReroll?: () => void;
  onBanish?: (card: Card) => void;
  private readonly tools: HTMLDivElement;
  private readonly rerollBtn: HTMLButtonElement;
  private readonly banishBtn: HTMLButtonElement;
  private banishing = false;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'levelup hidden';
    this.root.innerHTML = `
      <div class="levelup-title"></div>
      <div class="levelup-sub">Choose one</div>
      <div class="levelup-row"></div>
      <div class="levelup-tools">
        <button type="button" class="levelup-tool reroll"></button>
        <button type="button" class="levelup-tool banish"></button>
      </div>`;
    this.title = this.root.querySelector('.levelup-title')!;
    this.row = this.root.querySelector('.levelup-row')!;
    this.tools = this.root.querySelector('.levelup-tools')!;
    this.rerollBtn = this.root.querySelector('.levelup-tool.reroll')!;
    this.banishBtn = this.root.querySelector('.levelup-tool.banish')!;
    this.rerollBtn.addEventListener('click', () => this.reroll());
    this.banishBtn.addEventListener('click', () => this.toggleBanish());
    document.body.append(this.root);
    document.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'KeyR') return this.reroll();
      if (e.code === 'KeyF') return this.toggleBanish();
      const n = KEYS[e.code];
      if (n === undefined) return;
      e.preventDefault();
      this.choose(n);
    });
  }

  show(title: string, cards: Card[], rerolls = 0, banishes = 0): void {
    this.cards = cards;
    this.open = true;
    this.picked = false;
    this.banishing = false;
    this.root.classList.remove('banishing');
    this.rerollBtn.innerHTML = `Reroll <kbd>R</kbd> <span>${rerolls}</span>`;
    this.banishBtn.innerHTML = `Banish <kbd>F</kbd> <span>${banishes}</span>`;
    this.rerollBtn.hidden = rerolls <= 0;
    this.banishBtn.hidden = banishes <= 0;
    this.tools.hidden = rerolls <= 0 && banishes <= 0;
    this.lockedUntil = performance.now() + 450;
    this.title.textContent = title;
    this.row.innerHTML = '';
    cards.forEach((c, i) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `levelup-card levelup-${c.type}`;
      el.style.animationDelay = `${i * 70}ms`;
      el.innerHTML = this.cardHtml(c, i);
      el.addEventListener('pointerenter', () => {
        if (performance.now() >= this.lockedUntil) this.onHover?.();
      });
      el.addEventListener('click', () => this.choose(i));
      // Når kortet har kommet inn, slipper vi animasjonen så det kan løfte seg når musa er over
      el.addEventListener('animationend', () => {
        el.style.animation = 'none';
        el.style.opacity = '1';
      });
      this.row.append(el);
    });
    this.root.classList.remove('hidden', 'leaving');
  }

  hide(): void {
    this.open = false;
    this.root.classList.add('hidden');
  }

  private reroll(): void {
    if (!this.open || this.picked || this.rerollBtn.hidden || performance.now() < this.lockedUntil) return;
    this.onReroll?.();
  }

  private toggleBanish(): void {
    if (!this.open || this.picked || this.banishBtn.hidden) return;
    this.banishing = !this.banishing;
    this.root.classList.toggle('banishing', this.banishing);
  }

  private choose(i: number): void {
    if (!this.open || this.picked || performance.now() < this.lockedUntil) return;
    const c = this.cards[i];
    if (!c) return;
    if (this.banishing) {
      // Livskortet kan ikke forvises
      if (c.type === 'heal') return;
      this.banishing = false;
      this.onBanish?.(c);
      return;
    }
    this.picked = true;
    const el = this.row.children[i] as HTMLElement | undefined;
    el?.classList.add('chosen');
    // Et lite øyeblikk så du ser hvilket kort du tok
    window.setTimeout(() => {
      this.hide();
      this.onPick?.(c);
    }, 220);
  }

  private cardHtml(c: Card, i: number): string {
    let icon = HEAL_ICON;
    let name = 'Life Potion';
    let tag = 'Lucky card!';
    let text = `Restores ${Math.round(HEAL_AMOUNT * 100)}% of your life, but no upgrade`;
    let level = 0;
    if (c.type === 'learn') {
      icon = SPELL_ICONS[c.spell];
      name = spellName(c.spell);
      tag = 'New spell!';
      text = SPELL_TEXT[c.spell];
    } else if (c.type === 'upgrade') {
      icon = SPELL_ICONS[c.spell];
      name = spellName(c.spell);
      level = c.level;
      tag = `Level ${c.level}`;
      text = upgradeText(c.spell, c.kind);
    } else if (c.type === 'stat') {
      icon = STAT_ICONS[c.stat];
      name = STAT_INFO[c.stat].name;
      level = c.level;
      tag = `Level ${c.level}`;
      text = STAT_INFO[c.stat].text;
    }
    // Prikker som viser hvor langt formelen eller styrken har kommet (av 15)
    const dots =
      level > 0
        ? `<div class="levelup-dots">${Array.from({ length: MAX_LEVEL }, (_, k) => `<i class="${k < level - 1 ? 'on' : k === level - 1 ? 'new' : ''}"></i>`).join('')}</div>`
        : '';
    return `
      <div class="levelup-key">${i + 1}</div>
      <div class="levelup-icon">${icon}</div>
      <div class="levelup-name">${name}</div>
      <div class="levelup-tag">${tag}</div>
      <div class="levelup-text">${text}</div>
      ${dots}`;
  }
}
