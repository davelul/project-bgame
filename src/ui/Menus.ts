import type { Gender, Weapon } from '../player/wizard/WizardModel';

/**
 * Hovedmeny (velg magiker og start) og pausemeny. Ren HTML/CSS oppå spillet.
 * Menyene vet ingenting om spillmotoren, de sender bare beskjed via callbacks.
 */
export interface Profile {
  gender: Gender;
  weapon: Weapon;
}

export interface MenuCallbacks {
  onProfileChange: (p: Profile) => void;
  onStart: () => void;
  onResume: () => void;
  onRespawn: () => void;
  onMainMenu: () => void;
}

const HAT_WIZARD = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 4 L46 44 H18 Z" fill="#3653c9"/><path d="M8 46 Q32 38 56 46 Q32 54 8 46Z" fill="#2c46a8"/><rect x="19" y="38" width="26" height="5" fill="#ffd45a"/><path d="M33 18 l2 5 5 .5-4 3.5 1.2 5-4.2-2.8-4.2 2.8 1.2-5-4-3.5 5-.5z" fill="#ffe27a"/></svg>`;
const HAT_WITCH = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M30 4 Q44 10 42 22 L46 44 H18 L26 18 Q24 8 30 4Z" fill="#2e2552"/><path d="M2 46 Q32 36 62 46 Q32 56 2 46Z" fill="#241d42"/><rect x="19" y="37" width="26" height="6" fill="#a35cff"/><rect x="29" y="37" width="7" height="6" fill="#ffd45a"/></svg>`;
const STAFF = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M30 60 L33 20" stroke="#7a5236" stroke-width="5" stroke-linecap="round"/><path d="M33 22 L26 14 M33 22 L40 14 M33 22 L33 13" stroke="#7a5236" stroke-width="3" stroke-linecap="round"/><path d="M33 2 L39 12 L33 22 L27 12Z" fill="#7ff3ff"/></svg>`;
const WAND = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M14 52 L46 18" stroke="#3b2418" stroke-width="5" stroke-linecap="round"/><path d="M14 52 L22 44" stroke="#d9b25a" stroke-width="7" stroke-linecap="round"/><circle cx="47" cy="17" r="5" fill="#fff6b0"/><path d="M52 8 l1 4 4 1-4 1-1 4-1-4-4-1 4-1z" fill="#ffe066"/></svg>`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (html) e.innerHTML = html;
  return e;
}

export class Menus {
  private readonly main: HTMLDivElement;
  private readonly pause: HTMLDivElement;
  private readonly lockHint: HTMLDivElement;
  private profile: Profile;
  private readonly choiceButtons: HTMLButtonElement[] = [];

  constructor(initial: Profile, private readonly cb: MenuCallbacks) {
    this.profile = { ...initial };

    // --- Hovedmeny -----------------------------------------------------
    this.main = el('div', 'menu menu-main');
    const panel = el('div', 'menu-panel');
    panel.append(
      el('h1', 'menu-title', 'Project Wizard'),
      el('p', 'menu-subtitle', 'Velg magikeren din og utforsk den magiske skogen'),
    );

    panel.append(el('h2', 'menu-label', 'Magiker'));
    panel.append(
      this.choiceRow('gender', [
        { value: 'boy', title: 'Trollmann', sub: 'Gutt med spiss hatt', icon: HAT_WIZARD },
        { value: 'girl', title: 'Heks', sub: 'Jente med heksehatt', icon: HAT_WITCH },
      ]),
    );
    panel.append(el('h2', 'menu-label', 'Våpen'));
    panel.append(
      this.choiceRow('weapon', [
        { value: 'staff', title: 'Stav', sub: 'Lang stav med krystall', icon: STAFF },
        { value: 'wand', title: 'Tryllestav', sub: 'Kort og elegant', icon: WAND },
      ]),
    );

    const start = el('button', 'menu-button primary', 'Start eventyret');
    start.addEventListener('click', () => this.cb.onStart());
    panel.append(start);
    panel.append(
      el(
        'p',
        'menu-keys',
        '<b>WASD</b> gå · <b>Shift</b> løp · <b>Space</b> hopp · <b>V</b> bytt kamera · <b>Hjul</b> zoom · <b>Esc</b> pause',
      ),
    );
    this.main.append(panel);
    document.body.append(this.main);

    // --- Pausemeny -----------------------------------------------------
    this.pause = el('div', 'menu menu-pause hidden');
    const pPanel = el('div', 'menu-panel small');
    pPanel.append(el('h1', 'menu-title', 'Pause'));
    const buttons: [string, () => void, string?][] = [
      ['Fortsett', () => this.cb.onResume(), 'primary'],
      ['Tilbake til start', () => this.cb.onRespawn()],
      ['Bytt magiker', () => this.cb.onMainMenu()],
    ];
    for (const [label, fn, cls] of buttons) {
      const b = el('button', `menu-button ${cls ?? ''}`, label);
      b.addEventListener('click', fn);
      pPanel.append(b);
    }
    const settings = el('button', 'menu-button', 'Innstillinger <span class="soon">kommer snart</span>');
    settings.disabled = true;
    pPanel.append(settings);
    this.pause.append(pPanel);
    document.body.append(this.pause);

    // Vises hvis nettleseren ikke ville låse musa med en gang
    this.lockHint = el('div', 'lock-hint hidden', 'Klikk for å fortsette');
    document.body.append(this.lockHint);

    this.refreshChoices();
  }

  private choiceRow(key: keyof Profile, options: { value: string; title: string; sub: string; icon: string }[]): HTMLDivElement {
    const row = el('div', 'choice-row');
    for (const o of options) {
      const b = el('button', 'choice', `<span class="choice-icon">${o.icon}</span><span class="choice-title">${o.title}</span><span class="choice-sub">${o.sub}</span>`);
      b.dataset.key = key;
      b.dataset.value = o.value;
      b.addEventListener('click', () => {
        this.profile = { ...this.profile, [key]: o.value } as Profile;
        this.refreshChoices();
        this.cb.onProfileChange(this.profile);
      });
      this.choiceButtons.push(b);
      row.append(b);
    }
    return row;
  }

  private refreshChoices(): void {
    for (const b of this.choiceButtons) {
      const selected = this.profile[b.dataset.key as keyof Profile] === b.dataset.value;
      b.classList.toggle('selected', selected);
      b.setAttribute('aria-pressed', String(selected));
    }
  }

  showMain(visible: boolean): void {
    this.main.classList.toggle('hidden', !visible);
  }

  showPause(visible: boolean): void {
    this.pause.classList.toggle('hidden', !visible);
  }

  showLockHint(visible: boolean): void {
    this.lockHint.classList.toggle('hidden', !visible);
  }
}
