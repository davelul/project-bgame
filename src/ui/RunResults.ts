/**
 * Skjermen når runden er over: «Du besvimte» eller «Du vant!», med tid,
 * antall beseiret, nivå og formlene du hadde, dine beste resultater, og nye
 * opplåste formler (f.eks. Fireball på første død eller boss-formler).
 */
import { formatTime } from '../enemies/swarmMath';
import type { RecordNews, Records, RunResult } from '../game/records';
import { SPELLS, type SpellId } from '../magic/spells';
import { SPELL_ICONS } from './spellIcons';

/** En svingete vei mot en stjerne: «veien videre er åpnet». */
const ROAD_ICON = `<svg viewBox="0 0 48 48" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M10 42c0-10 22-9 22-19 0-7-12-6-12-13" stroke="#ffd166" stroke-width="4" stroke-dasharray="1 7"/><path d="M34 3l2.6 6.4L43 12l-6.4 2.6L34 21l-2.6-6.4L25 12l6.4-2.6z" fill="#ffe9a8" stroke="#ffd166" stroke-width="1.5"/></svg>`;

export interface RunSummary extends RunResult {
  spells: { id: SpellId; name: string; level: number }[];
}

/** Det runden ga til det permanente nivået og opplåste formler. */
export interface MetaSummary {
  exp: number;
  levels: number;
  level: number;
  pointsFree: number;
  unlockedSpells: SpellId[];
  /** Navnet på kartet som ble slått for første gang i denne runden (veien videre er åpnet). */
  clearedMap?: string;
}

export class RunResults {
  onRetry?: () => void;
  onMenu?: () => void;
  open = false;
  private readonly root: HTMLDivElement;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'results hidden';
    document.body.append(this.root);
    this.root.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button');
      if (!b || !this.open) return;
      if (b.dataset.act === 'retry') this.onRetry?.();
      if (b.dataset.act === 'menu') this.onMenu?.();
    });
  }

  show(r: RunSummary, rec: Records, news: RecordNews, meta?: MetaSummary): void {
    this.open = true;
    const star = (on: boolean) => (on ? '<span class="results-new">New record!</span>' : '');
    const spells = r.spells
      .map((s) => `<div class="results-spell" title="${s.name}"><div class="results-spell-icon">${SPELL_ICONS[s.id]}</div><span>${s.level}</span></div>`)
      .join('');
    const unlocks = (meta?.unlockedSpells ?? []).map((id) => {
      const name = SPELLS.find((s) => s.id === id)?.name ?? id;
      return `<div class="results-unlock"><div class="results-unlock-icon">${SPELL_ICONS[id]}</div><div><b>New spell unlocked!</b><span>${name}</span></div></div>`;
    });
    // Første seier på kartet: veien videre på kartskjermen er åpnet
    if (meta?.clearedMap) {
      unlocks.unshift(`<div class="results-unlock"><div class="results-unlock-icon">${ROAD_ICON}</div><div><b>${meta.clearedMap} cleared!</b><span>The road ahead is open</span></div></div>`);
    }
    const unlockedBanner = unlocks.length ? `<div class="results-unlocks">${unlocks.join('')}</div>` : '';
    const metaHtml = meta
      ? `<div class="results-meta">
          <span>+${meta.exp} permanent exp</span>
          ${meta.levels ? `<span class="up">New level: ${meta.level}!</span>` : ''}
          ${meta.pointsFree ? `<span class="up">${meta.pointsFree} upgrade points to spend</span>` : ''}
        </div>`
      : '';
    this.root.innerHTML = `
      <div class="results-panel ${r.won ? 'won' : 'lost'}">
        <div class="results-title">${r.won ? 'You won!' : 'You fainted …'}</div>
        <div class="results-sub">${r.won ? 'The Troll is beaten' : 'The run is over'}</div>
        ${unlockedBanner}
        <div class="results-stats">
          <div><b>${formatTime(r.time)}</b><span>Time</span>${star(news.time || news.win)}</div>
          <div><b>${r.kills}</b><span>Defeated</span>${star(news.kills)}</div>
          <div><b>${r.level}</b><span>Level</span>${star(news.level)}</div>
        </div>
        <div class="results-spells">${spells}</div>
        ${metaHtml}
        <div class="results-best">
          Best time ${formatTime(rec.bestTime)} · most defeated ${rec.mostKills} · highest level ${rec.bestLevel}${rec.wins ? ` · wins ${rec.wins} (fastest ${formatTime(rec.fastestWin)})` : ''}
        </div>
        <div class="results-buttons">
          <button type="button" class="menu-button primary" data-act="retry">Try again</button>
          <button type="button" class="menu-button" data-act="menu">Main menu</button>
        </div>
      </div>`;
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.open = false;
    this.root.classList.add('hidden');
  }
}
