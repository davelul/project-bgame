/**
 * Balance Editor: et lite program (bare for utvikling) der du ser og endrer
 * alle tallene for skade, liv, fart, exp osv. Start med `npm run balance`.
 *
 * Tallene og forklaringene hentes rett fra koden (alt som er pakket inn i
 * `tune(...)`). «Lagre» skriver endringene til `balance.json`, og spillet i
 * den andre fanen starter på nytt med de nye tallene.
 */
import saved0 from './balance.json';
import { extractDocs, fieldDoc, type GroupDoc } from './docs';
import { clone, TUNED, unusedOverrides, type BalanceTab, type TuneEntry } from './tune';

type Obj = Record<string, unknown>;

const TABS: { id: BalanceTab; name: string; text: string }[] = [
  { id: 'monsters', name: 'Monstre', text: 'Svermen i overlevelse, og de store monstrene' },
  { id: 'waves', name: 'Bølger', text: 'Hvor mange som kommer, og hvor fort det blir vanskeligere' },
  { id: 'bosses', name: 'Sjefer', text: 'Når sjefene kommer, livet deres og Slimkongens angrep' },
  { id: 'spells', name: 'Trylleformler', text: 'Skade, radius og ventetid for magien' },
  { id: 'player', name: 'Magikeren', text: 'Liv, fart og hopp' },
  { id: 'exp', name: 'Exp og nivåer', text: 'Exp-kuler, livskuler og hvor mye hvert nivå krever' },
  { id: 'cards', name: 'Valgkort', text: 'Hva forbedringene på kortene gir' },
  { id: 'talents', name: 'Talenter', text: 'Talenttreet og sjelealteret' },
];

/** Lesbare navn på gruppene (ellers vises navnet i koden). */
const TITLES: Record<string, string> = {
  SWARM: 'Svermen',
  SWARM_LIMITS: 'Svermen: grenser',
  SLIME: 'Slim (etter størrelse: 2 = stort, 0 = lite)',
  SLIME_SENSES: 'Slim: sanser',
  MONSTERS: 'Store monstre: felles',
  TROLL: 'Troll',
  TROLL_SENSES: 'Troll: sanser',
  SPIDER: 'Edderkopp',
  SPIDER_SENSES: 'Edderkopp: sanser',
  SURVIVAL: 'Overlevelse: flokker, eliter og ro rundt sjefene',
  WAVES: 'Bølgetabellen for Skogen (én rad per tidspunkt)',
  BOSSES: 'Sjefene',
  KING: 'Slimkongen',
  SPELLS: 'Ventetid for hver formel',
  BLAST: 'Kraftstøt: kula',
  FORCE_EXPLOSION: 'Kraftstøt: smellet',
  FIRE: 'Ildkule: kula',
  FIRE_EXPLOSION: 'Ildkule: smellet',
  FIRE_PROPS: 'Ildkule: skade på hus og ting',
  SOLAR_BEAM: 'Solstråle (Solar Beam)',
  METEOR: 'Meteor',
  METEOR_EXPLOSION: 'Meteor: smellet',
  SHIELD: 'Skjold',
  SHIELD_PULSE: 'Skjold: pulsen',
  TELEPORT: 'Teleport',
  AREA: 'Teleport: flytt et område',
  CUT: 'Kutt',
  VOID: 'Svart hull',
  LIGHTNING: 'Lyn (vær)',
  LIGHTNING_EXPLOSION: 'Lyn: smellet',
  HEALTH: 'Liv',
  STAMINA: 'Stamina (nød-sprint)',
  FALL: 'Fallskade',
  MOVE: 'Bevegelse',
  SLIME_PULSE: 'Slim-trykkbølge (passivt kort)',
  FIRE_GROUND: 'Brennende bakke etter Fireball',
  ARCANE_ORBS: 'Arcane Orbs (passivt kort)',
  CHAIN_SPARK: 'Chain Spark (passivt kort)',
  ROOT_SPIKES: 'Root Spikes (passivt kort)',
  STAGGER: 'Stagger fra Force Blast',
  EXP: 'Exp-kulene',
  MONSTER_EXP: 'Exp fra de store monstrene',
  HEART: 'Livskula',
  LEVEL_CURVE: 'Nivåer i runden',
  META_LEVEL: 'Permanente nivåer',
  MAX_LEVEL: 'Høyeste nivå',
  MAX_RUN_SPELLS: 'Maks formler per runde',
  MAX_RUN_PASSIVES: 'Maks passive formler per runde',
  RARITY_CHANCE: 'Kort-sjeldenhet: sjanser (Common/Uncommon/Rare/Epic)',
  RARITY_MUL: 'Kort-sjeldenhet: hvor mye mer hver farge gir',
  COOLDOWN_FLOOR: 'Korteste ventetid kortene kan gi',
  UPGRADE_CAP: 'Tak på forbedringer',
  STEP: 'Forbedringer per gang (Common)',
  STAT_CAP: 'Tak på magiker-kort per runde',
  STAT_VALUES: 'Magiker-kort (Common/Uncommon/Rare/Epic)',
  HEAL_CHANCE: 'Livskortet: sjanse',
  SURE_UPGRADE_LEVELS: 'Sikret formelkort de første nivåene',
  HEAL_BY_RARITY: 'Livskortet: helbredelse per sjeldenhet',
  TALENTS: 'Oppgraderingstreet',
  TALENT_FX: 'Hva oppgraderingene gir',
  TROPHY_FX: 'Boss-troféene',
  SILK_TRAIL: 'Silkesone (Spider Silk)',
  TIER_COST: 'Poeng for hvert trinn i oppgraderingstreet',
  GOALS: 'Mål som gir talentpoeng',
};

/** Rekkefølgen innenfor hver fane (resten kommer til slutt). */
const ORDER = Object.keys(TITLES);

const SKIP = new Set(['color']);

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null;

function getAt(o: unknown, path: string[]): unknown {
  let v = o;
  for (const p of path) {
    if (!isObj(v)) return undefined;
    v = v[p];
  }
  return v;
}

function setAt(o: Obj, path: string[], value: number | undefined): void {
  let v = o;
  for (const p of path.slice(0, -1)) {
    if (!isObj(v[p])) v[p] = {};
    v = v[p] as Obj;
  }
  const last = path[path.length - 1]!;
  if (value === undefined) delete v[last];
  else v[last] = value;
}

/** Fjerner tall som er like koden, og tomme grupper. */
function prune(o: unknown, defaults: unknown): unknown {
  if (typeof o === 'number') return o === defaults ? undefined : o;
  if (!isObj(o)) return undefined;
  const out: Obj = {};
  for (const [k, v] of Object.entries(o)) {
    const p = prune(v, isObj(defaults) ? defaults[k] : undefined);
    if (p !== undefined) out[k] = p;
  }
  return Object.keys(out).length ? out : undefined;
}

function countNumbers(o: unknown): number {
  if (typeof o === 'number') return 1;
  if (!isObj(o)) return 0;
  return Object.values(o).reduce<number>((n, v) => n + countNumbers(v), 0);
}

const fmt = (n: unknown) => (typeof n === 'number' ? String(Math.round(n * 1e6) / 1e6) : '–');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

class Editor {
  private entries: TuneEntry[] = [];
  private docs: Record<string, GroupDoc> = {};
  /** Det som står i balance.json nå. */
  private saved: Obj = clone(saved0 as Obj);
  /** Det du har skrevet inn (lagres med «Lagre»). */
  private edits: Obj = clone(saved0 as Obj);
  private tab: BalanceTab = 'monsters';
  private query = '';
  private readonly root: HTMLElement;
  private body!: HTMLElement;
  private tabsEl!: HTMLElement;
  private status!: HTMLElement;
  private saveBtn!: HTMLButtonElement;
  private revertBtn!: HTMLButtonElement;
  private warn!: HTMLElement;
  /** Hver inndata-boks, så fargene kan oppdateres uten å tegne alt på nytt. */
  private inputs: { id: string; path: string[]; input: HTMLInputElement; wrap: HTMLElement }[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
  }

  async start(): Promise<void> {
    // Kildeteksten (for forklaringene), og modulene med tallene
    const raw = import.meta.glob<string>(['/src/**/*.ts', '!/src/**/*.test.ts', '!/src/balance/**'], { query: '?raw', import: 'default', eager: true });
    const mods = import.meta.glob(['/src/**/*.ts', '!/src/**/*.test.ts', '!/src/balance/**', '!/src/main.ts']);
    const files: Record<string, string> = {};
    const loads: Promise<unknown>[] = [];
    for (const [path, text] of Object.entries(raw)) {
      if (!/\btune\(\s*'/.test(text)) continue;
      files[path] = text;
      loads.push(mods[path]!());
    }
    await Promise.all(loads);
    this.docs = extractDocs(files);
    const rank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : 999);
    this.entries = [...TUNED].sort((a, b) => rank(a.id) - rank(b.id));
    const hash = location.hash.slice(1) as BalanceTab;
    if (TABS.some((t) => t.id === hash)) this.tab = hash;
    this.build();
    this.render();
    const scroll = Number(sessionStorage.getItem('balance:scroll') ?? 0);
    if (scroll) window.scrollTo(0, scroll);
    if (sessionStorage.getItem('balance:saved')) {
      sessionStorage.removeItem('balance:saved');
      this.toast('Lagret. Spillet har startet på nytt med de nye tallene.');
    }
  }

  // --- Tilstand ------------------------------------------------------------

  private entry(id: string): TuneEntry | undefined {
    return this.entries.find((e) => e.id === id);
  }

  private defaultAt(id: string, path: string[]): unknown {
    return getAt(this.entry(id)?.defaults, path);
  }

  private value(src: Obj, id: string, path: string[]): number {
    const v = path.length ? getAt(src[id], path) : src[id];
    return typeof v === 'number' ? v : (this.defaultAt(id, path) as number);
  }

  private set(id: string, path: string[], v: number | undefined): void {
    if (!path.length) {
      if (v === undefined) delete this.edits[id];
      else this.edits[id] = v;
      return;
    }
    if (!isObj(this.edits[id])) this.edits[id] = {};
    setAt(this.edits[id] as Obj, path, v);
  }

  private cleaned(src: Obj): Obj {
    const out: Obj = {};
    // Endringer som ikke passer koden lenger tas bare med til du fjerner dem
    for (const [id, v] of Object.entries(src)) {
      const e = this.entry(id);
      const p = e ? prune(v, e.defaults) : v;
      if (p !== undefined) out[id] = p;
    }
    return out;
  }

  private get dirty(): number {
    let n = 0;
    for (const { id, path } of this.allPaths()) if (this.value(this.edits, id, path) !== this.value(this.saved, id, path)) n++;
    return n;
  }

  private changedIn(tab: BalanceTab | null): number {
    let n = 0;
    for (const { id, path } of this.allPaths(tab)) if (this.value(this.edits, id, path) !== this.defaultAt(id, path)) n++;
    return n;
  }

  private *allPaths(tab: BalanceTab | null = null): Generator<{ id: string; path: string[] }> {
    for (const e of this.entries) {
      if (tab && e.tab !== tab) continue;
      yield* walk(e.id, e.defaults, []);
    }
    function* walk(id: string, v: unknown, path: string[]): Generator<{ id: string; path: string[] }> {
      if (typeof v === 'number') yield { id, path };
      else if (isObj(v)) for (const [k, c] of Object.entries(v)) if (!SKIP.has(k)) yield* walk(id, c, [...path, k]);
    }
  }

  // --- Oppsett -------------------------------------------------------------

  private build(): void {
    this.root.replaceChildren();
    const head = el('header', 'be-head');
    const title = el('div', 'be-title');
    title.append(el('h1', '', 'Balance Editor'), el('span', 'be-sub', 'Project Wizard · bare for utvikling'));
    const search = el('input', 'be-search');
    search.type = 'search';
    search.placeholder = 'Søk (f.eks. «skade» eller «hp»)';
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase();
      this.render();
    });
    this.status = el('span', 'be-status');
    this.revertBtn = el('button', 'be-btn', 'Angre endringer');
    this.revertBtn.title = 'Tilbake til det som er lagret';
    this.revertBtn.addEventListener('click', () => {
      this.edits = clone(this.saved);
      this.render();
    });
    const resetAll = el('button', 'be-btn', 'Alt tilbake til koden');
    resetAll.title = 'Fjerner alle endringene (blir ikke lagret før du trykker Lagre)';
    resetAll.addEventListener('click', () => {
      this.edits = {};
      this.render();
    });
    this.saveBtn = el('button', 'be-btn be-save', 'Lagre');
    this.saveBtn.title = 'Ctrl+S';
    this.saveBtn.addEventListener('click', () => void this.save());
    const game = el('a', 'be-btn be-game', 'Åpne spillet ↗');
    game.href = '/';
    game.target = 'project-wizard';
    const actions = el('div', 'be-actions');
    actions.append(this.status, this.revertBtn, resetAll, this.saveBtn, game);
    head.append(title, search, actions);

    this.tabsEl = el('nav', 'be-tabs');
    this.warn = el('div', 'be-warn hidden');
    this.body = el('main', 'be-body');
    const foot = el('footer', 'be-foot');
    foot.innerHTML =
      'Lagrer til <code>src/balance/balance.json</code> (bare det som er endret). Spillet i den andre fanen starter på nytt når du lagrer. ' +
      'Vil du beholde tallene for godt: commit fila, eller si fra til Claude.';
    this.root.append(head, this.tabsEl, this.warn, this.body, foot);

    addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void this.save();
      }
    });
    addEventListener('hashchange', () => {
      const t = location.hash.slice(1) as BalanceTab;
      if (TABS.some((x) => x.id === t) && t !== this.tab) {
        this.tab = t;
        this.render();
      }
    });
    addEventListener('beforeunload', (e) => {
      sessionStorage.setItem('balance:scroll', String(scrollY));
      if (this.dirty) e.preventDefault();
    });
  }

  private renderTabs(): void {
    this.tabsEl.replaceChildren();
    for (const t of TABS) {
      const b = el('button', 'be-tab' + (t.id === this.tab && !this.query ? ' on' : ''));
      b.append(el('span', '', t.name));
      const n = this.changedIn(t.id);
      if (n) b.append(el('span', 'be-badge', String(n)));
      b.title = t.text;
      b.addEventListener('click', () => {
        this.tab = t.id;
        history.replaceState(null, '', '#' + t.id);
        sessionStorage.removeItem('balance:scroll');
        window.scrollTo(0, 0);
        this.render();
      });
      this.tabsEl.append(b);
    }
  }

  private renderWarn(): void {
    const unused: string[] = [];
    for (const [id, v] of Object.entries(this.edits)) {
      const e = this.entry(id);
      if (!e) unused.push(id);
      else unused.push(...unusedOverrides(e.defaults, v).map((p) => `${id}.${p}`));
    }
    this.warn.classList.toggle('hidden', !unused.length);
    if (!unused.length) return;
    this.warn.replaceChildren();
    this.warn.append(
      el('b', '', 'Noen endringer passer ikke koden lenger '),
      el('span', '', `(tallet er fjernet eller har fått nytt navn): ${unused.join(', ')}. De brukes ikke. `),
    );
    const btn = el('button', 'be-btn', 'Fjern dem');
    btn.addEventListener('click', () => {
      for (const p of unused) {
        const [id, ...rest] = p.split('.');
        if (!rest.length) delete this.edits[id!];
        else if (isObj(this.edits[id!])) setAt(this.edits[id!] as Obj, rest, undefined);
      }
      this.edits = this.cleaned(this.edits);
      this.render();
    });
    this.warn.append(btn);
  }

  private render(): void {
    this.inputs = [];
    this.renderTabs();
    this.renderWarn();
    this.body.replaceChildren();
    const q = this.query;
    const list = q ? this.entries : this.entries.filter((e) => e.tab === this.tab);
    if (!q) {
      const t = TABS.find((x) => x.id === this.tab)!;
      this.body.append(el('p', 'be-tabtext', t.text));
    }
    let shown = 0;
    for (const e of list) {
      const card = this.group(e, q);
      if (card) {
        this.body.append(card);
        shown++;
      }
    }
    if (!shown) this.body.append(el('p', 'be-empty', q ? `Fant ingenting for «${q}».` : 'Ingen tall her ennå.'));
    this.refresh();
  }

  // --- Gruppene ------------------------------------------------------------

  private group(e: TuneEntry, q: string): HTMLElement | null {
    const doc = this.docs[e.id];
    const title = TITLES[e.id] ?? e.id;
    const card = el('section', 'be-card');
    const h = el('div', 'be-cardhead');
    h.append(el('h2', '', title), el('code', 'be-id', e.id));
    if (doc) h.append(el('span', 'be-file', `${doc.file.replace(/^\//, '')}:${doc.line}`));
    card.append(h);
    if (doc?.doc) card.append(el('p', 'be-doc', doc.doc));
    const groupHit = !q || `${title} ${e.id} ${doc?.doc ?? ''}`.toLowerCase().includes(q);
    const d = e.defaults;
    let any = false;
    if (typeof d === 'number') {
      const row = this.row(e.id, [], e.id, doc?.doc ?? '');
      if (groupHit) {
        card.append(row);
        any = true;
      }
    } else if (Array.isArray(d) && d.every((x) => typeof x === 'number')) {
      // En liste med tall (f.eks. poeng per trinn): alle på én linje
      if (groupHit) {
        const row = el('div', 'be-row be-multi');
        const cells = el('div', 'be-cells');
        d.forEach((_, i) => cells.append(this.cell(e.id, [String(i)], `[${i}]`)));
        row.append(el('code', 'be-key', e.id), cells, el('p', 'be-rowdoc', ''));
        card.append(row);
        any = true;
      }
    } else if (isObj(d) && Object.values(d).length && Object.values(d).every((v) => isObj(v) && !Array.isArray(v))) {
      const t = this.table(e.id, d, q, groupHit);
      if (t) {
        card.append(t);
        any = true;
      }
    } else if (isObj(d)) {
      for (const [k, v] of Object.entries(d)) any = this.rows(card, e.id, [k], v, q, groupHit) || any;
    }
    return any ? card : null;
  }

  /** Vanlige felt: ett per linje (og objekter inni som «chance.swarm»). */
  private rows(card: HTMLElement, id: string, path: string[], v: unknown, q: string, groupHit: boolean, parentDoc = ''): boolean {
    if (SKIP.has(path[path.length - 1]!)) return false;
    const key = path.join('.');
    // Felt inni et objekt uten egen kommentar: forklaringen til objektet
    const fd = fieldDoc(this.docs, id, key) ?? (parentDoc ? { doc: parentDoc, shared: true } : undefined);
    if (typeof v === 'number') {
      const text = fd?.doc ?? '';
      if (!groupHit && !`${key} ${text}`.toLowerCase().includes(q)) return false;
      card.append(this.row(id, path, key, text, fd?.shared));
      return true;
    }
    if (Array.isArray(v) && v.every((x) => typeof x === 'number')) {
      const text = fd?.doc ?? '';
      if (!groupHit && !`${key} ${text}`.toLowerCase().includes(q)) return false;
      const row = el('div', 'be-row be-multi');
      row.append(el('code', 'be-key', key));
      const cells = el('div', 'be-cells');
      v.forEach((_, i) => cells.append(this.cell(id, [...path, String(i)], `[${i}]`)));
      row.append(cells, el('p', 'be-rowdoc' + (fd?.shared ? ' shared' : ''), text));
      card.append(row);
      return true;
    }
    if (isObj(v)) {
      let any = false;
      const doc = fd?.doc ?? '';
      for (const [k, c] of Object.entries(v)) any = this.rows(card, id, [...path, k], c, q, groupHit || doc.toLowerCase().includes(q), doc) || any;
      return any;
    }
    return false;
  }

  private row(id: string, path: string[], key: string, text: string, shared = false): HTMLElement {
    const row = el('div', 'be-row');
    row.append(el('code', 'be-key', key));
    const box = this.cell(id, path, '');
    row.append(box, el('p', 'be-rowdoc' + (shared ? ' shared' : ''), text || ' '));
    return row;
  }

  /** Lister av like ting (sjefene, svermen, talentene …): én rad per ting, én kolonne per tall. */
  private table(id: string, d: Obj, q: string, groupHit: boolean): HTMLElement | null {
    const rows = Object.entries(d) as [string, Obj][];
    const cols: string[] = [];
    for (const [, r] of rows) for (const [k, v] of Object.entries(r)) if (typeof v === 'number' && !SKIP.has(k) && !cols.includes(k)) cols.push(k);
    const nested: string[] = [];
    for (const [, r] of rows) for (const [k, v] of Object.entries(r)) if (isObj(v) && !nested.includes(k)) nested.push(k);
    const label = (k: string, r: Obj) => (typeof r.name === 'string' ? r.name : typeof r.id === 'string' ? r.id : k);
    const colDoc = (c: string) => fieldDoc(this.docs, id, `${rows[0]![0]}.${c}`)?.doc ?? '';
    const hit = groupHit || cols.some((c) => `${c} ${colDoc(c)}`.toLowerCase().includes(q)) || rows.some(([k, r]) => label(k, r).toLowerCase().includes(q));
    if (!hit || !cols.length) return null;
    const wrap = el('div', 'be-tablewrap');
    const t = el('table', 'be-table');
    const hr = el('tr');
    hr.append(el('th'));
    for (const c of cols) {
      const th = el('th', '', c);
      th.title = colDoc(c);
      hr.append(th);
    }
    t.append(el('thead'), el('tbody'));
    t.tHead!.append(hr);
    for (const [k, r] of rows) {
      const tr = el('tr');
      const th = el('th', '', label(k, r));
      const rd = this.docs[id]?.fields[k]?.doc;
      if (rd) th.title = rd;
      tr.append(th);
      for (const c of cols) {
        const td = el('td');
        if (typeof r[c] === 'number') td.append(this.cell(id, [k, c], ''));
        tr.append(td);
      }
      t.tBodies[0]!.append(tr);
    }
    wrap.append(t);
    // Forklaring til kolonnene
    const legend = el('dl', 'be-legend');
    for (const c of cols) {
      const text = colDoc(c);
      if (!text) continue;
      legend.append(el('dt', '', c), el('dd', '', text));
    }
    const box = el('div');
    box.append(wrap, legend);
    // Objekter inni hver rad (sjeldent): vanlige rader under tabellen
    for (const n of nested) for (const [k, r] of rows) if (isObj(r[n])) this.rows(box, id, [k, n], r[n], q, true);
    return box;
  }

  /** Én tallboks med «tilbake til koden»-knapp. */
  private cell(id: string, path: string[], label: string): HTMLElement {
    const wrap = el('span', 'be-cell');
    if (label) wrap.append(el('span', 'be-cellabel', label));
    const input = el('input', 'be-input');
    input.type = 'number';
    input.step = 'any';
    input.value = fmt(this.value(this.edits, id, path));
    input.addEventListener('input', () => {
      const n = Number(input.value.replace(',', '.'));
      const ok = input.value.trim() !== '' && Number.isFinite(n);
      wrap.classList.toggle('bad', !ok);
      if (!ok) return;
      this.set(id, path, n === this.defaultAt(id, path) ? undefined : n);
      this.refresh();
    });
    input.addEventListener('change', () => {
      if (!wrap.classList.contains('bad')) input.value = fmt(this.value(this.edits, id, path));
    });
    const reset = el('button', 'be-reset', '↺');
    reset.tabIndex = -1;
    reset.addEventListener('click', () => {
      this.set(id, path, undefined);
      input.value = fmt(this.defaultAt(id, path));
      wrap.classList.remove('bad');
      this.refresh();
    });
    wrap.append(input, reset);
    this.inputs.push({ id, path, input, wrap });
    return wrap;
  }

  /** Oppdaterer fargene, tellerne og knappene. */
  private refresh(): void {
    for (const { id, path, wrap } of this.inputs) {
      const v = this.value(this.edits, id, path);
      const d = this.defaultAt(id, path);
      const changed = v !== d;
      const dirty = v !== this.value(this.saved, id, path);
      wrap.classList.toggle('changed', changed);
      wrap.classList.toggle('dirty', dirty);
      wrap.title = changed ? `I koden: ${fmt(d)}` : 'Samme som i koden';
      (wrap.querySelector('.be-reset') as HTMLElement).title = `Tilbake til tallet i koden (${fmt(d)})`;
    }
    const dirty = this.dirty;
    const changed = this.changedIn(null);
    this.saveBtn.disabled = !dirty;
    this.revertBtn.disabled = !dirty;
    this.status.textContent = dirty ? `${dirty} ${dirty === 1 ? 'endring' : 'endringer'} ikke lagret` : changed ? `${changed} av ${this.total} tall endret fra koden` : `${this.total} tall, alle som i koden`;
    this.status.classList.toggle('dirty', dirty > 0);
    // Tellerne på fanene
    TABS.forEach((t, i) => {
      const b = this.tabsEl.children[i];
      if (!b) return;
      const n = this.changedIn(t.id);
      let badge = b.querySelector('.be-badge');
      if (n && !badge) b.append((badge = el('span', 'be-badge')));
      if (badge) {
        badge.textContent = String(n);
        badge.classList.toggle('hidden', !n);
      }
    });
  }

  private get total(): number {
    return this.entries.reduce((n, e) => n + countNumbers(e.defaults) - this.skipped(e.defaults), 0);
  }

  private skipped(o: unknown): number {
    if (!isObj(o)) return 0;
    let n = 0;
    for (const [k, v] of Object.entries(o)) n += SKIP.has(k) ? countNumbers(v) : this.skipped(v);
    return n;
  }

  private async save(): Promise<void> {
    if (!this.dirty) return;
    if (this.inputs.some((x) => x.wrap.classList.contains('bad'))) {
      this.toast('Noen bokser har ikke et gyldig tall (rød kant). Rett dem først.', true);
      return;
    }
    const data = this.cleaned(this.edits);
    this.saveBtn.disabled = true;
    try {
      sessionStorage.setItem('balance:saved', '1');
      sessionStorage.setItem('balance:scroll', String(scrollY));
      const res = await fetch('/__balance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      if (!res.ok) throw new Error(await res.text());
      this.saved = clone(data);
      this.edits = clone(data);
      this.refresh();
      this.toast('Lagret. Spillet starter på nytt med de nye tallene.');
    } catch (err) {
      sessionStorage.removeItem('balance:saved');
      this.toast(`Kunne ikke lagre: ${String(err)}. Kjører du «npm run balance» (eller «npm run dev»)?`, true);
      this.refresh();
    }
  }

  private toast(text: string, bad = false): void {
    const t = el('div', 'be-toast' + (bad ? ' bad' : ''), text);
    document.body.append(t);
    setTimeout(() => t.classList.add('out'), bad ? 6000 : 3000);
    setTimeout(() => t.remove(), bad ? 6600 : 3600);
  }
}

void new Editor(document.getElementById('editor')!).start();
