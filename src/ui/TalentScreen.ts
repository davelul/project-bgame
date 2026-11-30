/**
 * Talentskjermen fra hovedmenyen: det permanente nivået, talenttreet med
 * tre greiner, sjelealteret der boss souls blir til generelle styrker, og
 * utstyr-siden med troféene fra sjefene.
 */
import {
  BRANCHES,
  ITEMS,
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

const CROWN_ICON = `<svg viewBox="0 0 64 64"><ellipse cx="32" cy="52" rx="24" ry="6" fill="#5fd35a" opacity=".35"/><path d="M10 44 L8 18 L20 30 L32 12 L44 30 L56 18 L54 44 Z" fill="#ffcf4a"/><path d="M10 44 L54 44 L54 50 L10 50 Z" fill="#e0a92a"/><path d="M32 12 L44 30 L54 44 L32 44Z" fill="#f2b93a"/><circle cx="20" cy="44" r="3" fill="#ff4f6d"/><circle cx="32" cy="44" r="3" fill="#4fc3ff"/><circle cx="44" cy="44" r="3" fill="#9af7d3"/></svg>`;
const SILK_ICON = `<svg viewBox="0 0 64 64"><ellipse cx="32" cy="54" rx="22" ry="5" fill="#5ff2d6" opacity=".3"/><ellipse cx="32" cy="36" rx="20" ry="16" fill="#f4f0ff"/><path d="M13 30 Q32 44 51 30 M14 40 Q32 26 50 40 M18 24 Q34 50 46 22" stroke="#c9bdf0" stroke-width="2.5" fill="none"/><rect x="36" y="14" width="3" height="8" fill="#efe6d6"/><path d="M30 15 Q37.5 5 45 15 Z" fill="#5ff2d6"/></svg>`;
const TOOTH_ICON = `<svg viewBox="0 0 64 64"><ellipse cx="32" cy="56" rx="20" ry="4" fill="#ffd76a" opacity=".3"/><path d="M14 14 Q32 30 50 14" stroke="#7a5232" stroke-width="3.5" fill="none"/><path d="M22 20 L42 20 L36 52 Q32 58 28 52 Z" fill="#f1e6cc"/><path d="M32 20 L42 20 L36 52 Q33 56 32 54 Z" fill="#d9caa6"/><circle cx="32" cy="20" r="3.5" fill="#7a5232"/></svg>`;
const ITEM_ICONS: Record<string, string> = { slimeCrown: CROWN_ICON, spiderSilk: SILK_ICON, trollTooth: TOOTH_ICON };
/** Plassene som kommer når sjefene er designet (alle er det nå). */
const FUTURE_ITEMS: { name: string; from: string }[] = [];

const SOUL_ICON = `<svg viewBox="0 0 48 48"><path d="M24 4 C34 14 38 22 38 30 A14 14 0 0 1 10 30 C10 22 14 14 24 4Z" fill="#b48cff"/><path d="M24 16 C30 22 32 27 32 31 A8 8 0 0 1 16 31 C16 27 18 22 24 16Z" fill="#efe4ff"/></svg>`;

type Tab = 'tree' | 'souls' | 'gear';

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
            <b>Level ${m.level}</b>
            <div class="talents-exp"><div style="width:${((m.exp / need) * 100).toFixed(1)}%"></div></div>
            <span>${Math.floor(m.exp)} / ${need} exp</span>
          </div>
          <div class="talents-currency">
            <span class="pts">${free} talent points</span>
            <span class="souls">${SOUL_ICON}${m.souls} boss souls</span>
          </div>
        </div>
        <div class="talents-tabs">
          <button type="button" data-act="tab" data-tab="tree" class="${this.tab === 'tree' ? 'on' : ''}">Talent Tree</button>
          <button type="button" data-act="tab" data-tab="souls" class="${this.tab === 'souls' ? 'on' : ''}">Soul Altar</button>
          <button type="button" data-act="tab" data-tab="gear" class="${this.tab === 'gear' ? 'on' : ''}">Gear</button>
        </div>
        ${this.tab === 'tree' ? this.treeHtml(m, free) : this.tab === 'souls' ? this.soulsHtml(m) : this.gearHtml(m)}
        <div class="talents-foot">
          ${this.tab === 'tree' ? '<button type="button" class="menu-button" data-act="reset">Reset tree (free)</button>' : ''}
          <button type="button" class="menu-button primary" data-act="close">Back</button>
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
                  <div class="talent-name">${t.name}${t.spell ? ' <em>spell</em>' : ''}</div>
                  <div class="talent-text">${t.text}</div>
                  ${pips}
                </div>
                <div class="talent-rank">${rank}/${t.max}</div>
              </button>`;
          })
          .join('');
        const lock = spent < cost ? `<div class="talent-lock">Needs ${cost} points in ${br.name}</div>` : '';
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

  private gearHtml(m: MetaState): string {
    const owned = ITEMS.map((it) => {
      const have = m.items.includes(it.id);
      return `
        <div class="gear-slot ${have ? 'have' : 'missing'}">
          <div class="gear-icon">${ITEM_ICONS[it.id] ?? ''}</div>
          <b>${have ? it.name : '???'}</b>
          <span>${have ? it.text : `Beat ${it.from} to get it`}</span>
        </div>`;
    }).join('');
    const future = FUTURE_ITEMS.map((f) => `<div class="gear-slot missing"><div class="gear-icon"></div><b>${f.name}</b><span>From ${f.from} (coming)</span></div>`).join('');
    return `<div class="gear">${owned}${future}</div>`;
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
            <b>${s.name}</b><span>${s.text} per level</span>
            <div class="talent-pips">${Array.from({ length: s.max }, (_, k) => `<i class="${k < rank ? 'on' : ''}"></i>`).join('')}</div>
          </div>
          <button type="button" class="menu-button soul-buy ${can ? '' : 'off'}" data-act="soul" data-id="${s.id}" ${maxed ? 'disabled' : ''}>
            ${maxed ? 'Maxed' : `${cost} ${cost === 1 ? 'soul' : 'souls'}`}
          </button>
        </div>`;
    }).join('');
    const hint = m.bossesBeaten.length
      ? ''
      : '<p class="soul-hint">Beat a boss for the first time to get boss souls.</p>';
    return `<div class="soul-altar">${hint}${rows}</div>`;
  }
}
