import { DEFAULT_SETTINGS, LIMITS, type Quality, type Settings } from '../core/settings';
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
  onSettingsChange: (s: Settings) => void;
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
  private readonly settingsEl: HTMLDivElement;
  private profile: Profile;
  private settings: Settings;
  /** Menyen innstillingene ble åpnet fra, og som vises igjen ved «Tilbake». */
  private settingsFrom: HTMLDivElement | null = null;
  private readonly refreshers: (() => void)[] = [];
  private readonly choiceButtons: HTMLButtonElement[] = [];

  constructor(initial: Profile, settings: Settings, private readonly cb: MenuCallbacks) {
    this.profile = { ...initial };
    this.settings = { ...settings };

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
    const mainSettings = el('button', 'menu-button subtle', 'Innstillinger');
    mainSettings.addEventListener('click', () => this.openSettings(this.main));
    panel.append(mainSettings);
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
    const settingsBtn = el('button', 'menu-button', 'Innstillinger');
    settingsBtn.addEventListener('click', () => this.openSettings(this.pause));
    pPanel.append(settingsBtn);
    this.pause.append(pPanel);
    document.body.append(this.pause);

    // Vises hvis nettleseren ikke ville låse musa med en gang
    this.lockHint = el('div', 'lock-hint hidden', 'Klikk for å fortsette');
    document.body.append(this.lockHint);

    this.settingsEl = this.buildSettings();
    document.body.append(this.settingsEl);

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.settingsEl.classList.contains('hidden')) this.closeSettings();
    });

    this.refreshChoices();
  }

  // --- Innstillinger ---------------------------------------------------

  private buildSettings(): HTMLDivElement {
    const root = el('div', 'menu menu-pause menu-settings hidden');
    const panel = el('div', 'menu-panel small settings-panel');
    panel.append(el('h1', 'menu-title', 'Innstillinger'));

    panel.append(el('h2', 'menu-label', 'Kontroller'));
    panel.append(
      this.slider('Musefølsomhet', 'sensitivity', LIMITS.sensitivity, (v) => `${v.toFixed(2)}×`),
      this.toggle('Inverter mus opp/ned', 'invertY'),
    );

    panel.append(el('h2', 'menu-label', 'Bilde'));
    panel.append(
      this.slider('Synsfelt', 'fov', LIMITS.fov, (v) => `${Math.round(v)}°`),
      this.segmented('Grafikk', 'quality', [
        { value: 'low', label: 'Lav', sub: 'Laptop' },
        { value: 'medium', label: 'Middels', sub: 'Balansert' },
        { value: 'high', label: 'Høy', sub: 'Gaming-PC' },
      ]),
      this.toggle('Vis FPS', 'showFps'),
    );

    panel.append(el('h2', 'menu-label', 'Lyd'));
    panel.append(this.toggle('Lyd', 'soundOn'));
    const volume = this.slider('Lydstyrke', 'volume', LIMITS.volume, (v) => `${Math.round(v * 100)} %`);
    panel.append(volume);
    this.refreshers.push(() => volume.classList.toggle('disabled', !this.settings.soundOn));
    panel.append(el('p', 'settings-note', 'Lydeffektene kommer i neste milepæl.'));

    const buttons = el('div', 'settings-buttons');
    const reset = el('button', 'menu-button', 'Tilbakestill');
    reset.addEventListener('click', () => this.update({ ...DEFAULT_SETTINGS }));
    const back = el('button', 'menu-button primary', 'Tilbake');
    back.addEventListener('click', () => this.closeSettings());
    buttons.append(reset, back);
    panel.append(buttons);

    root.append(panel);
    return root;
  }

  private update(next: Settings): void {
    this.settings = next;
    for (const f of this.refreshers) f();
    this.cb.onSettingsChange({ ...this.settings });
  }

  private set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.update({ ...this.settings, [key]: value });
  }

  private slider(
    label: string,
    key: 'sensitivity' | 'fov' | 'volume',
    lim: { min: number; max: number; step: number },
    format: (v: number) => string,
  ): HTMLLabelElement {
    const row = el('label', 'setting-row');
    const name = el('span', 'setting-name', label);
    const value = el('span', 'setting-value');
    const input = el('input', 'setting-slider');
    input.type = 'range';
    input.min = String(lim.min);
    input.max = String(lim.max);
    input.step = String(lim.step);
    input.addEventListener('input', () => this.set(key, Number(input.value)));
    const refresh = (): void => {
      const v = this.settings[key];
      input.value = String(v);
      value.textContent = format(v);
      input.style.setProperty('--fill', `${((v - lim.min) / (lim.max - lim.min)) * 100}%`);
    };
    this.refreshers.push(refresh);
    refresh();
    row.append(name, value, input);
    return row;
  }

  private toggle(label: string, key: 'invertY' | 'showFps' | 'soundOn'): HTMLButtonElement {
    const b = el('button', 'setting-row setting-toggle', `<span class="setting-name">${label}</span><span class="switch"><span></span></span>`);
    b.addEventListener('click', () => this.set(key, !this.settings[key]));
    const refresh = (): void => {
      b.classList.toggle('on', this.settings[key]);
      b.setAttribute('aria-pressed', String(this.settings[key]));
    };
    this.refreshers.push(refresh);
    refresh();
    return b;
  }

  private segmented(label: string, key: 'quality', options: { value: Quality; label: string; sub: string }[]): HTMLDivElement {
    const row = el('div', 'setting-row setting-seg');
    row.append(el('span', 'setting-name', label));
    const group = el('div', 'seg');
    for (const o of options) {
      const b = el('button', 'seg-option', `${o.label}<small>${o.sub}</small>`);
      b.addEventListener('click', () => this.set(key, o.value));
      this.refreshers.push(() => b.classList.toggle('selected', this.settings[key] === o.value));
      group.append(b);
    }
    row.append(group);
    for (const f of this.refreshers) f();
    return row;
  }

  private openSettings(from: HTMLDivElement): void {
    this.settingsFrom = from;
    from.classList.add('hidden');
    this.settingsEl.classList.remove('hidden');
  }

  private closeSettings(): void {
    this.settingsEl.classList.add('hidden');
    this.settingsFrom?.classList.remove('hidden');
    this.settingsFrom = null;
  }

  get settingsOpen(): boolean {
    return !this.settingsEl.classList.contains('hidden');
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
    this.hideSettings();
    this.main.classList.toggle('hidden', !visible);
  }

  showPause(visible: boolean): void {
    this.hideSettings();
    this.pause.classList.toggle('hidden', !visible);
  }

  private hideSettings(): void {
    this.settingsEl.classList.add('hidden');
    this.settingsFrom = null;
  }

  showLockHint(visible: boolean): void {
    this.lockHint.classList.toggle('hidden', !visible);
  }
}
