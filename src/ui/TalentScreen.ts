/**
 * Talentskjermen fra hovedmenyen: det permanente nivået, talenttreet med
 * tre greiner, og sjelealteret der boss souls blir til generelle styrker.
 */
import {
  BRANCHES,
  buySoulStat,
  learnTalent,
  metaExpFor,
  pointsFree,
  pointsSpent,
  resetTalents,
  SOUL_STATS,
  soulCost,
  soulRank,
  talentRank,
  talentUnlocked,
  TALENTS,
  TIER_COST,
  type Branch,
  type MetaState,
  type TalentDef,
} from '../game/meta';
import { SPELL_ICONS } from './spellIcons';

const BRANCH_ICONS: Record<Branch, string> = {
  kraft: `<svg viewBox="0 0 48 48"><polygon points="24,3 29,18 45,18 32,28 37,44 24,34 11,44 16,28 3,18 19,18" fill="#ff8a4a"/><polygon points="24,12 27,21 36,21 29,27 32,36 24,30 16,36 19,27 12,21 21,21" fill="#ffd166"/></svg>`,
  utholdenhet: `<svg viewBox="0 0 48 48"><polygon points="24,4 40,10 38,28 24,44 10,28 8,10" fill="#3fd29a"/><polygon points="24,4 40,10 38,28 24,44" fill="#24a57a"/><polygon points="24,32 15,23 15,18 19,15 24,19 29,15 33,18 33,23" fill="#ff6b81"/></svg>`,
  kunnskap: `<svg viewBox="0 0 48 48"><polygon points="6,10 24,14 24,42 6,38" fill="#7aa8ff"/><polygon points="42,10 24,14 24,42 42,38" fill="#4f7fe0"/><polygon points="24,4 27,9 32,10 28,13 29,18 24,15 19,18 20,13 16,10 21,9" fill="#ffd166"/></svg>`,
};

const SOUL_ICON = `<svg viewBox="0 0 48 48"><path d="M24 4 C34 14 38 22 38 30 A14 14 0 0 1 10 30 C10 22 14 14 24 4Z" fill="#b48cff"/><path d="M24 16 C30 22 32 27 32 31 A8 8 0 0 1 16 31 C16 27 18 22 24 16Z" fill="#efe4ff"/></svg>`;

type Tab = 'tree' | 'souls';

export class TalentScreen {
  onClose?: () => void;
  /** Kalles når noe er kjøpt eller nullstilt (lagre!). */
  onChange?: () => void;
  onSound?: (kind: 'learn' | 'deny' | 'reset') => void;
  open = false;
  private tab: Tab = 'tree';
  private readonly root: HTMLDivElement;

  constructor(private readonly getMeta: () => MetaState) {
    this.root = document.createElement('div');
    this.root.className = 'talents hidden';
    document.body.append(this.root);
    this.root.addEventListener('click', (e) => this.click(e));
    document.addEventListener('keydown', (e) => {
      if (this.open && e.code === 'Escape') this.close();
    });
  }

  show(): void {
    this.open = true;
    this.render();
    this.root.classList.remove('hidden');
  }

  close(): void {
    this.open = false;
    this.root.classList.add('hidden');
    this.onClose?.();
  }

  private click(e: MouseEvent): void {
    const b = (e.target as Element).closest<HTMLElement>('[data-act]');
    if (!b) return;
    const m = this.getMeta();
    const act = b.dataset.act;
    if (act === 'close') return this.close();
    if (act === 'tab') {
      this.tab = b.dataset.tab as Tab;
      return this.render();
    }
    if (act === 'learn') {
      const ok = learnTalent(m, b.dataset.id as TalentDef['id']);
      this.onSound?.(ok ? 'learn' : 'deny');
      if (ok) this.onChange?.();
      return this.render();
    }
    if (act === 'reset') {
      resetTalents(m);
      this.onSound?.('reset');
      this.onChange?.();
      return this.render();
    }
    if (act === 'soul') {
      const ok = buySoulStat(m, b.dataset.id as (typeof SOUL_STATS)[number]['id']);
      this.onSound?.(ok ? 'learn' : 'deny');
      if (ok) this.onChange?.();
      return this.render();
    }
  }

  private render(): void {
    const m = this.getMeta();
    const free = pointsFree(m);
    const need = metaExpFor(m.level);
    this.root.innerHTML = `
      <div class="talents-panel">
        <div class="talents-head">
          <div class="talents-level">
            <b>Nivå ${m.level}</b>
            <div class="talents-exp"><div style="width:${((m.exp / need) * 100).toFixed(1)}%"></div></div>
            <span>${Math.floor(m.exp)} / ${need} exp</span>
          </div>
          <div class="talents-currency">
            <span class="pts">${free} talentpoeng</span>
            <span class="souls">${SOUL_ICON}${m.souls} boss souls</span>
          </div>
        </div>
        <div class="talents-tabs">
          <button type="button" data-act="tab" data-tab="tree" class="${this.tab === 'tree' ? 'on' : ''}">Talenttre</button>
          <button type="button" data-act="tab" data-tab="souls" class="${this.tab === 'souls' ? 'on' : ''}">Sjelealter</button>
        </div>
        ${this.tab === 'tree' ? this.treeHtml(m, free) : this.soulsHtml(m)}
        <div class="talents-foot">
          ${this.tab === 'tree' ? '<button type="button" class="menu-button" data-act="reset">Nullstill treet (gratis)</button>' : ''}
          <button type="button" class="menu-button primary" data-act="close">Tilbake</button>
        </div>
      </div>`;
  }

  private treeHtml(m: MetaState, free: number): string {
    const cols = BRANCHES.map((br) => {
      const spent = pointsSpent(m, br.id);
      const tiers = TIER_COST.map((cost, tier) => {
        const nodes = TALENTS.filter((t) => t.branch === br.id && t.tier === tier)
          .map((t) => {
            const rank = talentRank(m, t.id);
            const open = talentUnlocked(m, t);
            const maxed = rank >= t.max;
            const can = open && !maxed && free > 0;
            const icon = t.spell ? SPELL_ICONS[t.spell] : BRANCH_ICONS[br.id];
            const pips = t.max > 1 ? `<div class="talent-pips">${Array.from({ length: t.max }, (_, k) => `<i class="${k < rank ? 'on' : ''}"></i>`).join('')}</div>` : '';
            const state = maxed ? 'maxed' : rank > 0 ? 'some' : open ? 'open' : 'locked';
            return `
              <button type="button" class="talent ${state} ${can ? 'can' : ''} ${t.spell ? 'spell' : ''}" data-act="learn" data-id="${t.id}">
                <div class="talent-icon">${icon}</div>
                <div class="talent-body">
                  <div class="talent-name">${t.name}${t.spell ? ' <em>formel</em>' : ''}</div>
                  <div class="talent-text">${t.text}</div>
                  ${pips}
                </div>
                <div class="talent-rank">${rank}/${t.max}</div>
              </button>`;
          })
          .join('');
        const lock = spent < cost ? `<div class="talent-lock">Krever ${cost} poeng i ${br.name}</div>` : '';
        return `<div class="talent-tier ${spent < cost ? 'closed' : ''}">${lock}${nodes}</div>`;
      }).join('');
      return `
        <div class="talent-branch ${br.id}">
          <div class="branch-head">
            <div class="branch-icon">${BRANCH_ICONS[br.id]}</div>
            <div><b>${br.name}</b><span>${br.text}</span></div>
            <div class="branch-spent">${spent}</div>
          </div>
          ${tiers}
        </div>`;
    }).join('');
    return `<div class="talent-tree">${cols}</div>`;
  }

  private soulsHtml(m: MetaState): string {
    const rows = SOUL_STATS.map((s) => {
      const rank = soulRank(m, s.id);
      const maxed = rank >= s.max;
      const cost = soulCost(m, s.id);
      const can = !maxed && m.souls >= cost;
      return `
        <div class="soul-row">
          <div class="soul-icon">${SOUL_ICON}</div>
          <div class="soul-body">
            <b>${s.name}</b><span>${s.text} per nivå</span>
            <div class="talent-pips">${Array.from({ length: s.max }, (_, k) => `<i class="${k < rank ? 'on' : ''}"></i>`).join('')}</div>
          </div>
          <button type="button" class="menu-button soul-buy ${can ? '' : 'off'}" data-act="soul" data-id="${s.id}" ${maxed ? 'disabled' : ''}>
            ${maxed ? 'Fullt' : `${cost} ${cost === 1 ? 'sjel' : 'sjeler'}`}
          </button>
        </div>`;
    }).join('');
    const hint = m.bossesBeaten.length
      ? ''
      : '<p class="soul-hint">Slå en sjef for første gang for å få boss souls.</p>';
    return `<div class="soul-altar">${hint}${rows}</div>`;
  }
}
