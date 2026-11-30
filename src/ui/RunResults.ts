/**
 * Skjermen når runden er over: «Du besvimte» eller «Du vant!», med tid,
 * antall beseiret, nivå og formlene du hadde, og dine beste resultater.
 */
import { formatTime } from '../enemies/swarmMath';
import type { RecordNews, Records, RunResult } from '../game/records';
import { SPELL_ICONS } from './spellIcons';
import type { SpellId } from '../magic/spells';

export interface RunSummary extends RunResult {
  spells: { id: SpellId; name: string; level: number }[];
}

/** Det runden ga til det permanente nivået. */
export interface MetaSummary {
  exp: number;
  levels: number;
  level: number;
  souls: number;
  pointsFree: number;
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
    const metaHtml = meta
      ? `<div class="results-meta">
          <span>+${meta.exp} permanent exp</span>
          ${meta.levels ? `<span class="up">New level: ${meta.level}!</span>` : ''}
          ${meta.souls ? `<span class="soul">+${meta.souls} boss souls</span>` : ''}
          ${meta.pointsFree ? `<span class="up">${meta.pointsFree} talent points to spend</span>` : ''}
        </div>`
      : '';
    this.root.innerHTML = `
      <div class="results-panel ${r.won ? 'won' : 'lost'}">
        <div class="results-title">${r.won ? 'You won!' : 'You fainted …'}</div>
        <div class="results-sub">${r.won ? 'The Troll is beaten' : 'The run is over'}</div>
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
