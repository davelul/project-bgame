import { ACTIONS, DEFAULT_BINDINGS, cloneBindings, keyLabel, rebind, RESERVED, unboundActions, type Action, type Bindings } from '../core/keybinds';
import { DEFAULT_SETTINGS, LIMITS, type Settings } from '../core/settings';

/**
 * Hovedmeny (velg spillmodus og start) og pausemeny. Ren HTML/CSS oppå spillet.
 * Menyene vet ingenting om spillmotoren, de sender bare beskjed via callbacks.
 */
export type GameMode = 'survival' | 'sandbox';

export interface Profile {
  /** Overlevelse (bølger av monstre) eller fri lek i sandkassen. */
  mode: GameMode;
}

export interface MenuCallbacks {
  onProfileChange: (p: Profile) => void;
  onStart: () => void;
  /** Åpne talentskjermen. */
  onTalents: () => void;
  onResume: () => void;
  onRespawn: () => void;
  onMainMenu: () => void;
  onSettingsChange: (s: Settings) => void;
  onBindingsChange: (b: Bindings) => void;
}

type SettingsTab = 'general' | 'keys';


// Ikoner i tynn gullstrek (currentColor), i stil med gullskriften i menyen
const HOURGLASS = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6h24M12 42h24"/><path d="M15 6c0 9 4 13 9 18-5 5-9 9-9 18M33 6c0 9-4 13-9 18 5 5 9 9 9 18"/><path d="M18.5 14h11c-1 3-3 5.5-5.5 7.5-2.5-2-4.5-4.5-5.5-7.5z" fill="currentColor" fill-opacity=".35" stroke="none"/><path d="M17.5 40c1-4.5 3.5-7 6.5-8 3 1 5.5 3.5 6.5 8z" fill="currentColor" fill-opacity=".55" stroke="none"/><path d="M24 25.5v4" stroke-dasharray="1 2.2"/><path d="M40 12l1.2 2.6L44 16l-2.8 1.2L40 20l-1.2-2.8L36 16l2.8-1.4z" stroke-width="1.2"/></svg>`;
const TREE = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M24 5l-9 12h5l-8 10h6l-8 9h28l-8-9h6l-8-10h5z"/><path d="M24 36v8M19 44h10"/><path d="M24 14v18M24 22l-4 3M24 27l5-3" stroke-width="1.2" opacity=".6"/><circle cx="38" cy="10" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="14" r="1" fill="currentColor" stroke="none"/><circle cx="41" cy="27" r=".9" fill="currentColor" stroke="none"/></svg>`;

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
  private bindings: Bindings;
  private readonly keyRefreshers: (() => void)[] = [];
  private keysHint!: HTMLParagraphElement;
  private keyNotice!: HTMLParagraphElement;
  private tab: SettingsTab = 'general';
  private readonly tabRefreshers: (() => void)[] = [];
  /** Plassen som venter på en ny tast. */
  private capturing: { action: Action; slot: 0 | 1 } | null = null;
  private ignoreClicksUntil = 0;
  private readonly choiceButtons: HTMLButtonElement[] = [];
  private talentBadge!: HTMLSpanElement;

  constructor(initial: Profile, settings: Settings, bindings: Bindings, private readonly cb: MenuCallbacks) {
    this.profile = { ...initial };
    this.settings = { ...settings };
    this.bindings = cloneBindings(bindings);

    // --- Hovedmeny -----------------------------------------------------
    this.main = el('div', 'menu menu-main');
    const panel = el('div', 'menu-panel');
    panel.append(
      el('h1', 'menu-title', 'Project Wizard'),
      el('p', 'menu-subtitle', 'Explore the magical forest and survive what lives in it'),
    );

    panel.append(el('h2', 'menu-label', 'Game'));
    panel.append(
      this.choiceRow('mode', [
        { value: 'survival', title: 'Survival', sub: 'Hold out against waves of monsters', icon: HOURGLASS },
        { value: 'sandbox', title: 'Free play', sub: 'Explore and wreck things in peace', icon: TREE },
      ]),
    );

    const start = el('button', 'menu-button primary', 'Start the adventure');
    start.addEventListener('click', () => this.cb.onStart());
    panel.append(start);
    const talents = el('button', 'menu-button subtle', 'Upgrades');
    this.talentBadge = el('span', 'menu-badge');
    this.talentBadge.hidden = true;
    talents.append(this.talentBadge);
    talents.addEventListener('click', () => this.cb.onTalents());
    panel.append(talents);
    const mainSettings = el('button', 'menu-button subtle', 'Settings');
    mainSettings.addEventListener('click', () => this.openSettings(this.main));
    panel.append(mainSettings);
    this.keysHint = el('p', 'menu-keys');
    panel.append(this.keysHint);
    this.refreshKeysHint();
    this.main.append(panel);
    document.body.append(this.main);

    // --- Pausemeny -----------------------------------------------------
    this.pause = el('div', 'menu menu-pause hidden');
    const pPanel = el('div', 'menu-panel small');
    pPanel.append(el('h1', 'menu-title', 'Pause'));
    const buttons: [string, () => void, string?][] = [
      ['Resume', () => this.cb.onResume(), 'primary'],
      ['Back to start', () => this.cb.onRespawn()],
      ['Main menu', () => this.cb.onMainMenu()],
    ];
    for (const [label, fn, cls] of buttons) {
      const b = el('button', `menu-button ${cls ?? ''}`, label);
      b.addEventListener('click', fn);
      pPanel.append(b);
    }
    const settingsBtn = el('button', 'menu-button', 'Settings');
    settingsBtn.addEventListener('click', () => this.openSettings(this.pause));
    pPanel.append(settingsBtn);
    this.pause.append(pPanel);
    document.body.append(this.pause);

    // Vises hvis nettleseren ikke ville låse musa med en gang
    this.lockHint = el('div', 'lock-hint hidden', 'Click to continue');
    document.body.append(this.lockHint);

    this.settingsEl = this.buildSettings();
    document.body.append(this.settingsEl);

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.settingsEl.classList.contains('hidden')) this.closeSettings();
    });

    // Fanger neste tast eller museknapp når en tast skal endres. Lytter i
    // «capture»-fasen så spillet og andre menyer ikke ser trykket.
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.capturing) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.code === 'Escape') this.finishCapture(null);
        else if (e.code === 'Backspace' || e.code === 'Delete') this.finishCapture('');
        else if (RESERVED.has(e.code)) this.keyNotice.textContent = `${keyLabel(e.code)} can't be used. Pick another key.`;
        else this.finishCapture(e.code);
      },
      true,
    );
    window.addEventListener(
      'mousedown',
      (e) => {
        if (!this.capturing) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        this.ignoreClicksUntil = performance.now() + 400;
        this.finishCapture(`Mouse${e.button}`);
      },
      true,
    );
    window.addEventListener(
      'contextmenu',
      (e) => {
        if (performance.now() < this.ignoreClicksUntil) e.preventDefault();
      },
      true,
    );

    this.refreshChoices();
  }

  // --- Innstillinger ---------------------------------------------------

  private buildSettings(): HTMLDivElement {
    const root = el('div', 'menu menu-pause menu-settings hidden');
    const panel = el('div', 'menu-panel small settings-panel');
    panel.append(el('h1', 'menu-title', 'Settings'));

    // Faner
    const tabs = el('div', 'seg tabs');
    const general = el('div', 'settings-page');
    const keys = el('div', 'settings-page');
    for (const [id, label] of [['general', 'General'], ['keys', 'Keys']] as const) {
      const b = el('button', 'seg-option', label);
      b.addEventListener('click', () => this.setTab(id));
      this.tabRefreshers.push(() => b.classList.toggle('selected', this.tab === id));
      tabs.append(b);
    }
    this.tabRefreshers.push(() => {
      general.classList.toggle('hidden', this.tab !== 'general');
      keys.classList.toggle('hidden', this.tab !== 'keys');
    });
    panel.append(tabs, general, keys);

    // --- Generelt
    general.append(el('h2', 'menu-label', 'Controls'));
    general.append(
      this.slider('Mouse sensitivity', 'sensitivity', LIMITS.sensitivity, (v) => `${v.toFixed(2)}×`),
      this.toggle('Invert mouse up/down', 'invertY'),
    );
    general.append(el('h2', 'menu-label', 'Display'));
    general.append(
      this.slider('Field of view', 'fov', LIMITS.fov, (v) => `${Math.round(v)}°`),
      this.segmented('Graphics', 'quality', [
        { value: 'low', label: 'Low', sub: 'Laptop' },
        { value: 'medium', label: 'Medium', sub: 'Balanced' },
        { value: 'high', label: 'High', sub: 'Gaming PC' },
      ]),
      this.toggle('Show FPS', 'showFps'),
      this.toggle('Damage numbers', 'damageNumbers'),
    );
    general.append(el('h2', 'menu-label', 'World'));
    general.append(
      this.segmented('Weather', 'weather', [
        { value: 'auto', label: 'Auto', sub: 'Changes' },
        { value: 'sun', label: 'Sun', sub: 'Clear' },
        { value: 'rain', label: 'Rain', sub: 'Slippery' },
        { value: 'fog', label: 'Fog', sub: 'Thick' },
        { value: 'wind', label: 'Wind', sub: 'Gusty' },
        { value: 'storm', label: 'Storm', sub: 'Lightning' },
      ]),
      this.toggle('Monsters in the forest', 'monsters'),
    );
    general.append(el('h2', 'menu-label', 'Sound'));
    general.append(this.toggle('Sound', 'soundOn'));
    const volume = this.slider('Volume', 'volume', LIMITS.volume, (v) => `${Math.round(v * 100)} %`);
    general.append(volume);
    this.refreshers.push(() => volume.classList.toggle('disabled', !this.settings.soundOn));
    general.append(el('p', 'settings-note', 'More sound effects come with the spells.'));

    // --- Taster
    keys.append(el('p', 'settings-note', 'Click a key, then press the new key or mouse button. Esc cancels, Backspace clears.'));
    const head = el('div', 'key-row key-head', '<span>Action</span><span>Key</span><span>Extra</span>');
    keys.append(head);
    for (const { action, label } of ACTIONS) keys.append(this.keyRow(action, label));
    const fixed = el(
      'div',
      'key-fixed',
      '<span>Look around</span><b>Mouse</b><span>Zoom</span><b>Mouse wheel</b><span>Pause</span><b>Esc</b>',
    );
    keys.append(fixed);
    this.keyNotice = el('p', 'key-notice');
    keys.append(this.keyNotice);

    const buttons = el('div', 'settings-buttons');
    const reset = el('button', 'menu-button', 'Reset');
    reset.addEventListener('click', () => {
      if (this.tab === 'general') this.update({ ...DEFAULT_SETTINGS });
      else {
        this.keyNotice.textContent = 'All keys have been reset to default.';
        this.updateBindings(cloneBindings(DEFAULT_BINDINGS));
      }
    });
    const back = el('button', 'menu-button primary', 'Back');
    back.addEventListener('click', () => this.closeSettings());
    buttons.append(reset, back);
    panel.append(buttons);

    root.append(panel);
    for (const f of this.tabRefreshers) f();
    return root;
  }

  private setTab(tab: SettingsTab): void {
    this.cancelCapture();
    this.tab = tab;
    for (const f of this.tabRefreshers) f();
  }

  private keyRow(action: Action, label: string): HTMLDivElement {
    const row = el('div', 'key-row');
    row.append(el('span', 'key-name', label));
    for (const slot of [0, 1] as const) {
      const b = el('button', 'key-button');
      b.addEventListener('click', () => {
        if (performance.now() < this.ignoreClicksUntil) return;
        this.capturing = { action, slot };
        this.keyNotice.textContent = `Press a new key for “${label}” …`;
        this.refreshKeys();
      });
      this.keyRefreshers.push(() => {
        const waiting = this.capturing?.action === action && this.capturing.slot === slot;
        b.classList.toggle('waiting', waiting);
        b.classList.toggle('empty', !this.bindings[action][slot]);
        b.textContent = waiting ? '…' : keyLabel(this.bindings[action][slot]);
      });
      row.append(b);
    }
    this.keyRefreshers.push(() => row.classList.toggle('unbound', unboundActions(this.bindings).includes(action)));
    return row;
  }

  /** `code = null` avbryter, `''` tømmer plassen. */
  private finishCapture(code: string | null): void {
    const c = this.capturing;
    this.capturing = null;
    if (!c || code === null) {
      this.keyNotice.textContent = '';
      this.refreshKeys();
      return;
    }
    const { bindings, takenFrom } = rebind(this.bindings, c.action, c.slot, code);
    const from = ACTIONS.find((a) => a.action === takenFrom);
    this.keyNotice.textContent = from ? `${keyLabel(code)} was moved from “${from.label}”.` : '';
    this.updateBindings(bindings);
  }

  private cancelCapture(): void {
    if (this.capturing) this.finishCapture(null);
  }

  private updateBindings(b: Bindings): void {
    this.bindings = b;
    this.refreshKeys();
    this.refreshKeysHint();
    this.cb.onBindingsChange(cloneBindings(b));
  }

  private refreshKeys(): void {
    for (const f of this.keyRefreshers) f();
  }

  /** Tastehjelpen i hovedmenyen følger tastene spilleren har valgt. */
  private refreshKeysHint(): void {
    const k = (a: Action): string => keyLabel(this.bindings[a][0] || this.bindings[a][1]);
    const move = (['forward', 'left', 'back', 'right'] as const).map(k);
    const moveText = move.every((m) => m.length === 1) ? move.join('') : move.join(' ');
    this.keysHint.innerHTML =
      `<b>${moveText}</b> walk · <b>${k('sprint')}</b> run · <b>${k('jump')}</b> jump · ` +
      `<b>${k('attack')}</b> cast · <b>${k('altCast')}</b> teleport area · <b>${k('interact')}</b> open doors · <b>${k('spellMenu')}</b> (hold) pick spell · <b>Wheel</b> zoom · <b>Esc</b> pause`;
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

  private toggle(label: string, key: 'invertY' | 'showFps' | 'soundOn' | 'monsters' | 'damageNumbers'): HTMLButtonElement {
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

  private segmented<K extends 'quality' | 'weather'>(
    label: string,
    key: K,
    options: { value: Settings[K]; label: string; sub: string }[],
  ): HTMLDivElement {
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
    this.keyNotice.textContent = '';
    this.refreshKeys();
    from.classList.add('hidden');
    this.settingsEl.classList.remove('hidden');
  }

  private closeSettings(): void {
    this.cancelCapture();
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

  /** Antall ubrukte talentpoeng på knappen i hovedmenyen (0 skjuler). */
  setTalentBadge(n: number): void {
    this.talentBadge.hidden = n <= 0;
    this.talentBadge.textContent = String(n);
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
    this.cancelCapture();
    this.settingsEl.classList.add('hidden');
    this.settingsFrom = null;
  }

  showLockHint(visible: boolean): void {
    this.lockHint.classList.toggle('hidden', !visible);
  }
}
