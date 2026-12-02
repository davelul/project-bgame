/**
 * Kartskjermen: «veien» du går i eventyret. Ti ruter langs en svingete vei,
 * hver med et lite malt bilde av landskapet på kartet. Trykk på en rute for å
 * velge kartet. Kart du ikke har låst opp ennå er bare en rute med et
 * spørsmålstegn.
 *
 * Åpnes fra «Start the adventure» i hovedmenyen. Skjermen vet ingenting om
 * spillmotoren, den sender bare beskjed via callbacks.
 */
import forestArt from '../../concept-art/menu/menu-background.jpg';
import { formatTime } from '../enemies/swarmMath';
import { MAP_COUNT, mapSlots, roman, type MapId, type MapSlot } from '../game/maps';

/** Det som vises om et kart: sjefer du har slått og dine beste resultater der. */
export interface MapInfo {
  bossesBeaten: readonly boolean[];
  bestTime: number;
  wins: number;
  fastestWin: number;
}

export interface MapScreenState {
  /** Kart der den siste sjefen er slått. */
  cleared: readonly MapId[];
  /** Kartet som er valgt nå. */
  selected: MapId;
  info: (id: MapId) => MapInfo;
}

/**
 * Bildet i ruta: et kvadratisk utsnitt (piksler) av et malt bilde.
 * Skogen bruker hytta og fossen i nøkkelbildet fra hovedmenyen.
 */
interface TileArt {
  url: string;
  /** Størrelsen på hele bildet. */
  w: number;
  h: number;
  /** Utsnittet: øvre venstre hjørne og sidelengde. */
  x: number;
  y: number;
  size: number;
}
const TILE_ART: Record<MapId, TileArt> = {
  forest: { url: forestArt, w: 1024, h: 576, x: 440, y: 212, size: 258 },
};

/** CSS som viser utsnittet i en kvadratisk rute. */
function artStyle(a: TileArt): string {
  const px = (a.x / (a.w - a.size)) * 100;
  const py = (a.y / (a.h - a.size)) * 100;
  return `background-image:url('${a.url}');background-size:${(a.w / a.size) * 100}% ${(a.h / a.size) * 100}%;background-position:${px.toFixed(2)}% ${py.toFixed(2)}%`;
}

// --- Veien -----------------------------------------------------------------
/** Tegneflaten veien og rutene ligger på (viewBox). */
const STAGE = { w: 1000, h: 480 };
/** Sidelengden på en rute, i samme enheter. */
const TILE = 132;
/** Midten av hver rute langs veien: bortover øverst, ned i svingen, og tilbake nederst. */
const STOPS: readonly (readonly [number, number])[] = [
  [100, 112],
  [300, 148],
  [500, 104],
  [700, 144],
  [894, 108],
  [894, 372],
  [700, 338],
  [500, 380],
  [300, 342],
  [100, 376],
];
/** Punktene veien går gjennom: rutene, pluss svingen ytterst til høyre. */
const TURN_AFTER = 4;
const ROAD: readonly (readonly [number, number])[] = [...STOPS.slice(0, TURN_AFTER + 1), [972, 240], ...STOPS.slice(TURN_AFTER + 1)];
/** Hvor på veien (indeks i ROAD) rute `i` ligger. */
const roadIndex = (i: number): number => (i <= TURN_AFTER ? i : i + 1);
/** Små skjevheter så rutene ser håndlagte ut (grader). */
const TILT = [-2.5, 1.5, -1, 2.5, -2, 2, -1.5, 1, -2.5, 1.5];

/** Myk kurve (Catmull-Rom) gjennom ROAD fra punkt `from` til punkt `to`. */
function roadPath(from: number, to: number): string {
  const p = (i: number) => ROAD[Math.max(0, Math.min(ROAD.length - 1, i))]!;
  let d = `M${p(from)[0]} ${p(from)[1]}`;
  for (let i = from; i < to; i++) {
    const [p0, p1, p2, p3] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

// Ikoner i tynn gullstrek, som ellers i menyen
const SEAL = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#f5c96b" stroke="#fff4cc" stroke-width="1"/><circle cx="12" cy="12" r="8" fill="none" stroke="#8a5a1e" stroke-width=".8" stroke-dasharray="1.2 1.6"/><path d="M7.4 12.4l3.1 3.1 6.1-6.6" fill="none" stroke="#3a2410" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const CRYSTAL = `<svg viewBox="0 0 28 44" aria-hidden="true"><defs><linearGradient id="map-crystal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eaffff"/><stop offset=".5" stop-color="#7fe6ff"/><stop offset="1" stop-color="#3aa6d8"/></linearGradient></defs><path d="M14 2 L24 18 L14 42 L4 18 Z" fill="url(#map-crystal)" stroke="#eaffff" stroke-width="1" stroke-linejoin="round"/><path d="M14 2 L14 42 M4 18 L24 18" stroke="#eaffff" stroke-width=".7" opacity=".6" fill="none"/></svg>`;
const COMPASS = `<svg class="map-compass" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="34" /><circle cx="50" cy="50" r="27" stroke-dasharray="1.5 4"/><path d="M50 6 L57 43 L94 50 L57 57 L50 94 L43 57 L6 50 L43 43 Z"/><path d="M50 26 L54 46 L74 50 L54 54 L50 74 L46 54 L26 50 L46 46 Z" class="fill"/><path d="M50 2 v6 M50 92 v6 M2 50 h6 M92 50 h6"/></svg>`;
/**
 * Små karttegninger i tynn gullstrek mellom rutene (grantrær ved Skogen,
 * åser, bølger og stjerner), så flaten ser ut som et gammelt, håndtegnet kart.
 */
function doodles(): string {
  const pine = (x: number, y: number, s: number) =>
    `<path d="M${x} ${y - 16 * s} l${-6 * s} ${9 * s} h${3.5 * s} l${-5.5 * s} ${8 * s} h${16 * s} l${-5.5 * s} ${-8 * s} h${3.5 * s} Z M${x} ${y + 1 * s} v${5 * s}"/>`;
  const hill = (x: number, y: number, s: number) =>
    `<path d="M${x - 30 * s} ${y} q${15 * s} ${-26 * s} ${30 * s} 0 q${13 * s} ${-18 * s} ${26 * s} 0 M${x - 12 * s} ${y - 9 * s} l${-5 * s} ${7 * s} M${x - 7 * s} ${y - 6 * s} l${-3 * s} ${4 * s}"/>`;
  const wave = (x: number, y: number) => `<path d="M${x} ${y} q6 -7 12 0 t12 0 t12 0 M${x + 9} ${y + 9} q6 -7 12 0 t12 0"/>`;
  const star = (x: number, y: number, r: number) =>
    `<path class="star" d="M${x} ${y - r} L${x + r * 0.22} ${y - r * 0.22} L${x + r} ${y} L${x + r * 0.22} ${y + r * 0.22} L${x} ${y + r} L${x - r * 0.22} ${y + r * 0.22} L${x - r} ${y} L${x - r * 0.22} ${y - r * 0.22} Z"/>`;
  return (
    `<svg class="map-doodles" viewBox="0 0 ${STAGE.w} ${STAGE.h}" aria-hidden="true">` +
    pine(192, 62, 1) + pine(207, 70, 0.75) + pine(178, 72, 0.7) +
    pine(196, 236, 0.9) + pine(212, 243, 0.65) + pine(34, 236, 0.75) +
    hill(402, 250, 1) + hill(612, 44, 0.8) + hill(806, 252, 0.9) +
    wave(586, 244) + wave(184, 436) + wave(382, 54) +
    star(404, 52, 5) + star(796, 46, 6) + star(700, 244, 4) + star(940, 436, 5) + star(600, 444, 4) + star(40, 460, 4) + star(300, 244, 3.5) +
    `</svg>`
  );
}
const BOSS_DOT = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 L14.5 8 L8 14.5 L1.5 8 Z"/></svg>`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (html) e.innerHTML = html;
  return e;
}

export class MapScreen {
  /** Spilleren vil ut på eventyr på dette kartet. */
  onStart?: (id: MapId) => void;
  /** Et åpent kart ble valgt (lagre valget!). */
  onSelect?: (id: MapId) => void;
  onClose?: () => void;
  onSound?: (kind: 'select' | 'deny' | 'hover') => void;
  open = false;

  private readonly root: HTMLDivElement;
  private readonly stage: HTMLDivElement;
  private readonly details: HTMLDivElement;
  private slots: MapSlot[] = [];
  private tiles: HTMLButtonElement[] = [];
  private marker: HTMLDivElement | null = null;
  /** Ruta som vises nederst (kan være en låst rute, for å se hva som skal til). */
  private focus = 0;

  constructor(private readonly getState: () => MapScreenState) {
    this.root = el('div', 'mapscreen hidden');
    const frame = el('div', 'map-frame');
    const head = el('header', 'map-head');
    head.append(
      el('h1', 'menu-title map-title', 'The Road Ahead'),
      el('p', 'menu-subtitle', `${MAP_COUNT === 10 ? 'Ten' : MAP_COUNT} lands lie between you and the end of the tale`),
    );
    this.stage = el('div', 'map-stage');
    this.stage.style.setProperty('--ratio', String(STAGE.w / STAGE.h));
    this.stage.style.setProperty('--tile', `${(TILE / STAGE.w) * 100}%`);
    this.details = el('div', 'map-details');
    frame.append(head, this.stage, this.details);
    this.root.append(frame);
    document.body.append(this.root);

    this.root.addEventListener('click', (e) => this.click(e));
    this.root.addEventListener('dblclick', (e) => {
      const t = (e.target as Element).closest<HTMLElement>('.map-tile');
      if (t && this.slots[Number(t.dataset.index)]?.state === 'open') this.start();
    });
    window.addEventListener('keydown', (e) => this.key(e));
  }

  show(): void {
    const s = this.getState();
    this.slots = mapSlots(s.cleared);
    this.focus = Math.max(0, this.slots.findIndex((x) => x.map?.id === s.selected));
    this.buildStage();
    this.refresh();
    this.open = true;
    this.root.classList.remove('hidden');
    document.body.classList.add('map-open');
    // Spiller av inntoningen (veien tegnes, rutene dukker opp én etter én) på nytt
    this.root.classList.remove('enter');
    void this.root.offsetWidth;
    this.root.classList.add('enter');
  }

  close(): void {
    this.hide();
    this.onClose?.();
  }

  /** Lukker uten å si fra (brukes når eventyret starter). */
  hide(): void {
    this.open = false;
    this.root.classList.add('hidden');
    document.body.classList.remove('map-open');
  }

  // --- Oppbygging ------------------------------------------------------------

  private buildStage(): void {
    // Veien fram til og med den første låste ruta er «gått opp» (gull), resten er svak
    const firstFar = this.slots.findIndex((s) => s.state === 'far');
    const reached = firstFar < 0 ? MAP_COUNT - 1 : Math.max(0, firstFar - 1);
    const walked = roadPath(0, roadIndex(reached));
    const ahead = roadPath(roadIndex(reached), ROAD.length - 1);
    this.stage.innerHTML = `
      ${COMPASS}
      ${doodles()}
      <svg class="map-road" viewBox="0 0 ${STAGE.w} ${STAGE.h}" aria-hidden="true">
        <defs>
          <mask id="map-road-draw" maskUnits="userSpaceOnUse" x="-40" y="-40" width="${STAGE.w + 80}" height="${STAGE.h + 80}">
            <path class="map-road-reveal" d="${walked}" pathLength="1" />
          </mask>
        </defs>
        <path class="map-road-bed" d="${roadPath(0, ROAD.length - 1)}" />
        <path class="map-road-ahead" d="${ahead}" />
        <g mask="url(#map-road-draw)">
          <path class="map-road-glow" d="${walked}" />
          <path class="map-road-walked" d="${walked}" />
        </g>
      </svg>`;
    this.tiles = this.slots.map((s) => this.buildTile(s));
    this.stage.append(...this.tiles);
    this.marker = el('div', 'map-marker', CRYSTAL);
    this.stage.append(this.marker);
  }

  private buildTile(s: MapSlot): HTMLButtonElement {
    const [x, y] = STOPS[s.index]!;
    const b = el('button', `map-tile ${s.state}`);
    b.type = 'button';
    b.dataset.index = String(s.index);
    b.style.setProperty('--x', `${(x / STAGE.w) * 100}%`);
    b.style.setProperty('--y', `${(y / STAGE.h) * 100}%`);
    b.style.setProperty('--tilt', `${TILT[s.index] ?? 0}deg`);
    b.style.setProperty('--i', String(s.index));
    // Rutene langt framme blir svakere jo lenger unna de er
    const firstFar = this.slots.findIndex((t) => t.state === 'far');
    if (s.state === 'far') b.style.setProperty('--fade', String(Math.max(0.58, 0.86 - (s.index - firstFar) * 0.045)));
    const num = roman(s.index);
    if (s.state === 'open' && s.map) {
      const flies = Array.from({ length: 6 }, (_, i) => `<i style="--n:${i}"></i>`).join('');
      b.innerHTML =
        `<span class="map-tile-face"><span class="map-tile-art" style="${artStyle(TILE_ART[s.map.id])}"></span><span class="map-flies">${flies}</span></span>` +
        (s.cleared ? `<span class="map-tile-seal" title="Cleared">${SEAL}</span>` : '') +
        `<span class="map-tile-label"><i>${num}</i><b>${s.map.name}</b></span>`;
      b.setAttribute('aria-label', `Map ${s.index + 1}: ${s.map.name}${s.cleared ? ', cleared' : ''}`);
    } else {
      b.innerHTML = `<span class="map-tile-face"><span class="map-tile-unknown">?</span></span><span class="map-tile-label"><i>${num}</i></span>`;
      b.setAttribute('aria-label', `Map ${s.index + 1}: ${s.state === 'soon' ? 'road open, coming soon' : 'locked'}`);
    }
    b.addEventListener('mouseenter', () => s.state === 'open' && this.onSound?.('hover'));
    return b;
  }

  private refresh(): void {
    const s = this.getState();
    this.tiles.forEach((t, i) => {
      t.classList.toggle('selected', this.slots[i]!.map?.id === s.selected);
      t.classList.toggle('focus', i === this.focus);
      t.setAttribute('aria-pressed', String(i === this.focus));
    });
    // Krystallen fra staven svever over kartet som er valgt
    const at = this.slots.findIndex((x) => x.map?.id === s.selected);
    if (this.marker && at >= 0) {
      const [x, y] = STOPS[at]!;
      this.marker.style.setProperty('--x', `${(x / STAGE.w) * 100}%`);
      this.marker.style.setProperty('--y', `${((y - TILE / 2) / STAGE.h) * 100}%`);
    }
    this.renderDetails();
  }

  private renderDetails(): void {
    const slot = this.slots[this.focus]!;
    const eyebrow = `Map ${roman(slot.index)} of ${roman(MAP_COUNT - 1)}`;
    let about: string;
    let side = '';
    let button: string;
    if (slot.state === 'open' && slot.map) {
      const m = slot.map;
      const info = this.getState().info(m.id);
      const bosses = m.bosses
        .map((name, i) => {
          const beaten = !!info.bossesBeaten[i];
          return `<li class="${beaten ? 'beaten' : ''}">${BOSS_DOT}<span>${beaten ? name : 'Unknown'}</span></li>`;
        })
        .join('');
      const records = info.bestTime > 0
        ? `<dl class="map-records"><div><dt>Best time</dt><dd>${formatTime(info.bestTime)}</dd></div>` +
          (info.wins ? `<div><dt>Wins</dt><dd>${info.wins}</dd></div><div><dt>Fastest win</dt><dd>${formatTime(info.fastestWin)}</dd></div>` : '') +
          `</dl>`
        : `<p class="map-records-none">No runs here yet</p>`;
      about = `<h2 class="map-name">${m.name}${slot.cleared ? '<em>Cleared</em>' : ''}</h2><p class="map-tagline">${m.tagline}</p><p class="map-text">${m.text}</p>`;
      side = `<div class="map-col"><h3 class="menu-label">Bosses</h3><ul class="map-bosses">${bosses}</ul></div><div class="map-col"><h3 class="menu-label">Your records</h3>${records}</div>`;
      button = `<button type="button" class="menu-button primary" data-act="start">Enter ${m.name}</button>`;
    } else if (slot.state === 'soon') {
      about = `<h2 class="map-name">Unknown Land</h2><p class="map-tagline">The road is open</p><p class="map-text">You have earned the way onward, but this land is still being painted. It opens in a coming update.</p>`;
      button = `<button type="button" class="menu-button primary" disabled>Coming soon</button>`;
    } else {
      const prev = this.slots[slot.index - 1];
      const hint = slot.state === 'next' && prev?.map
        ? `Defeat the last boss of ${prev.map.name} to open the road.`
        : 'This land lies far down the road. Clear the maps before it to find your way here.';
      about = `<h2 class="map-name">Unknown Land</h2><p class="map-tagline">The road is still closed</p><p class="map-text">${hint}</p>`;
      button = `<button type="button" class="menu-button primary" disabled>Locked</button>`;
    }
    this.details.className = `map-details ${slot.state}`;
    this.details.innerHTML = `
      <div class="map-about"><span class="menu-label">${eyebrow}</span>${about}</div>
      ${side}
      <div class="map-actions">${button}<button type="button" class="menu-button subtle" data-act="close">Back</button></div>`;
  }

  // --- Styring ---------------------------------------------------------------

  private setFocus(i: number, sound = true): void {
    const slot = this.slots[i];
    if (!slot) return;
    const changed = i !== this.focus;
    this.focus = i;
    if (slot.state === 'open' && slot.map) {
      if (slot.map.id !== this.getState().selected) this.onSelect?.(slot.map.id);
      if (sound && changed) this.onSound?.('select');
    } else if (sound) {
      this.onSound?.('deny');
      // Liten rist i ruta, så det er tydelig at den er låst
      const t = this.tiles[i]!;
      t.classList.remove('shake');
      void t.offsetWidth;
      t.classList.add('shake');
    }
    this.refresh();
  }

  private start(): void {
    const slot = this.slots[this.focus];
    if (slot?.state !== 'open' || !slot.map) return;
    this.hide();
    this.onStart?.(slot.map.id);
  }

  private click(e: MouseEvent): void {
    if (!this.open) return;
    const target = e.target as Element;
    const tile = target.closest<HTMLElement>('.map-tile');
    if (tile) return this.setFocus(Number(tile.dataset.index));
    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'start') this.start();
    else if (act === 'close') this.close();
  }

  private key(e: KeyboardEvent): void {
    if (!this.open) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      this.close();
    } else if (e.code.startsWith('Arrow')) {
      e.preventDefault();
      // Pilene følger det du ser: bortover i raden, og opp/ned mellom radene
      const top = this.focus <= TURN_AFTER;
      let next = this.focus;
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        if (top === (e.code === 'ArrowDown')) next = MAP_COUNT - 1 - this.focus;
      } else {
        next += (e.code === 'ArrowRight') === top ? 1 : -1;
        if (next <= TURN_AFTER !== top) next = this.focus;
      }
      next = Math.max(0, Math.min(MAP_COUNT - 1, next));
      if (next !== this.focus) {
        this.setFocus(next);
        this.tiles[next]?.focus({ preventScroll: true });
      }
    } else if (e.code === 'Enter' && !e.repeat) {
      // Enter på «Back» skal fortsatt gå tilbake
      if ((e.target as Element | null)?.closest?.('[data-act="close"]')) return;
      e.preventDefault();
      this.start();
    }
  }
}
