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
    const star = (on: boolean) => (on ? '<span class="results-new">Ny rekord!</span>' : '');
    const spells = r.spells
      .map((s) => `<div class="results-spell" title="${s.name}"><div class="results-spell-icon">${SPELL_ICONS[s.id]}</div><span>${s.level}</span></div>`)
      .join('');
    const metaHtml = meta
      ? `<div class="results-meta">
          <span>+${meta.exp} permanent exp</span>
          ${meta.levels ? `<span class="up">Nytt nivå: ${meta.level}!</span>` : ''}
          ${meta.souls ? `<span class="soul">+${meta.souls} boss souls</span>` : ''}
          ${meta.pointsFree ? `<span class="up">${meta.pointsFree} talentpoeng å bruke</span>` : ''}
        </div>`
      : '';
    this.root.innerHTML = `
      <div class="results-panel ${r.won ? 'won' : 'lost'}">
        <div class="results-title">${r.won ? 'Du vant!' : 'Du besvimte …'}</div>
        <div class="results-sub">${r.won ? 'Skogens herre er slått' : 'Runden er over'}</div>
        <div class="results-stats">
          <div><b>${formatTime(r.time)}</b><span>Tid</span>${star(news.time || news.win)}</div>
          <div><b>${r.kills}</b><span>Beseiret</span>${star(news.kills)}</div>
          <div><b>${r.level}</b><span>Nivå</span>${star(news.level)}</div>
        </div>
        <div class="results-spells">${spells}</div>
        ${metaHtml}
        <div class="results-best">
          Beste tid ${formatTime(rec.bestTime)} · flest beseiret ${rec.mostKills} · høyeste nivå ${rec.bestLevel}${rec.wins ? ` · seire ${rec.wins} (raskeste ${formatTime(rec.fastestWin)})` : ''}
        </div>
        <div class="results-buttons">
          <button type="button" class="menu-button primary" data-act="retry">Prøv igjen</button>
          <button type="button" class="menu-button" data-act="menu">Hovedmeny</button>
        </div>
      </div>`;
    this.root.classList.remove('hidden');
  }

  hide(): void {
    this.open = false;
    this.root.classList.add('hidden');
  }
}
