/**
 * Oppgraderingsskjermen fra hovedmenyen: det permanente nivået, oppgraderingstreet
 * med tre greiner (Damage | Survival | Utility) i seks trinn, målene som gir
 * ekstra poeng, og utstyr-siden med troféene og opplåste formler fra sjefene.
 *
 * Treet vises som ruter med et ikon per talent. Hold musa over en rute (eller
 * gå til den med Tab) for å lese hva den gjør.
 */
import {
  BRANCHES,
  goalFor,
  goalPoints,
  GOALS,
  ITEMS,
  learnTalent,
  metaBonus,
  metaExpFor,
  pointsFree,
  pointsSpent,
  pointsTotal,
  resetTalents,
  talentRank,
  talentUnlocked,
  TALENTS,
  TIER_COST,
  type Branch,
  type MetaState,
  type TalentDef,
} from '../game/meta';
import { SPELLS } from '../magic/spells';
import { SPELL_ICONS } from './spellIcons';
import { TALENT_ICONS } from './talentIcons';

const BRANCH_ICONS: Record<Branch, string> = {
  damage: `<svg viewBox="0 0 48 48"><polygon points="24,3 29,18 45,18 32,28 37,44 24,34 11,44 16,28 3,18 19,18" fill="#ff8a4a"/><polygon points="24,12 27,21 36,21 29,27 32,36 24,30 16,36 19,27 12,21 21,21" fill="#ffd166"/></svg>`,
  survival: `<svg viewBox="0 0 48 48"><polygon points="24,4 40,10 38,28 24,44 10,28 8,10" fill="#3fd29a"/><polygon points="24,4 40,10 38,28 24,44" fill="#24a57a"/><polygon points="24,32 15,23 15,18 19,15 24,19 29,15 33,18 33,23" fill="#ff6b81"/></svg>`,
  utility: `<svg viewBox="0 0 48 48"><polygon points="6,10 24,14 24,42 6,38" fill="#7aa8ff"/><polygon points="42,10 24,14 24,42 42,38" fill="#4f7fe0"/><polygon points="24,4 27,9 32,10 28,13 29,18 24,15 19,18 20,13 16,10 21,9" fill="#ffd166"/></svg>`,
};

const CROWN_ICON = `<svg viewBox="0 0 64 64"><ellipse cx="32" cy="52" rx="24" ry="6" fill="#5fd35a" opacity=".35"/><path d="M10 44 L8 18 L20 30 L32 12 L44 30 L56 18 L54 44 Z" fill="#ffcf4a"/><path d="M10 44 L54 44 L54 50 L10 50 Z" fill="#e0a92a"/><path d="M32 12 L44 30 L54 44 L32 44Z" fill="#f2b93a"/><circle cx="20" cy="44" r="3" fill="#ff4f6d"/><circle cx="32" cy="44" r="3" fill="#4fc3ff"/><circle cx="44" cy="44" r="3" fill="#9af7d3"/></svg>`;
const SILK_ICON = `<svg viewBox="0 0 64 64"><ellipse cx="32" cy="54" rx="22" ry="5" fill="#5ff2d6" opacity=".3"/><ellipse cx="32" cy="36" rx="20" ry="16" fill="#f4f0ff"/><path d="M13 30 Q32 44 51 30 M14 40 Q32 26 50 40 M18 24 Q34 50 46 22" stroke="#c9bdf0" stroke-width="2.5" fill="none"/><rect x="36" y="14" width="3" height="8" fill="#efe6d6"/><path d="M30 15 Q37.5 5 45 15 Z" fill="#5ff2d6"/></svg>`;
const TOOTH_ICON = `<svg viewBox="0 0 64 64"><ellipse cx="32" cy="56" rx="20" ry="4" fill="#ffd76a" opacity=".3"/><path d="M14 14 Q32 30 50 14" stroke="#7a5232" stroke-width="3.5" fill="none"/><path d="M22 20 L42 20 L36 52 Q32 58 28 52 Z" fill="#f1e6cc"/><path d="M32 20 L42 20 L36 52 Q33 56 32 54 Z" fill="#d9caa6"/><circle cx="32" cy="20" r="3.5" fill="#7a5232"/></svg>`;
const ITEM_ICONS: Record<string, string> = { slimeCrown: CROWN_ICON, spiderSilk: SILK_ICON, trollTooth: TOOTH_ICON };

const CHECK_ICON = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#3fd29a"/><path d="M6.5 12.5l3.6 3.6 7.4-8" fill="none" stroke="#0e2a20" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const OPEN_ICON = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="2" stroke-dasharray="3.5 3"/></svg>`;
const TIER_NAMES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

type Tab = 'tree' | 'goals' | 'gear';

export class TalentScreen {
  onClose?: () => void;
  /** Kalles når noe er kjøpt eller nullstilt (lagre!). */
  onChange?: () => void;
  onSound?: (kind: 'learn' | 'deny' | 'reset') => void;
  open = false;
  private tab: Tab = 'tree';
  private readonly root: HTMLDivElement;
  private readonly panel: HTMLDivElement;
  /** Den lille forklaringen som følger ruta du peker på. */
  private readonly tip: HTMLDivElement;
  private tipId: string | null = null;

  constructor(private readonly getMeta: () => MetaState) {
    this.root = document.createElement('div');
    this.root.className = 'talents hidden';
    this.panel = document.createElement('div');
    this.panel.className = 'talents-panel';
    this.tip = document.createElement('div');
    this.tip.className = 'talent-tip';
    this.tip.hidden = true;
    this.root.append(this.panel, this.tip);
    document.body.append(this.root);
    this.root.addEventListener('click', (e) => this.click(e));
    const over = (e: Event): void => {
      const el = (e.target as Element).closest<HTMLElement>('.talent');
      this.showTip(el?.dataset.id ?? null);
    };
    this.panel.addEventListener('pointerover', over);
    this.panel.addEventListener('focusin', over);
    this.panel.addEventListener('pointerleave', () => this.showTip(null));
    this.panel.addEventListener('focusout', () => this.showTip(null));
    this.panel.addEventListener('scroll', () => this.showTip(null), true);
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
    this.showTip(null);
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
      this.showTip(null);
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
  }

  private render(): void {
    const m = this.getMeta();
    const free = pointsFree(m);
    const need = metaExpFor(m.level);
    const unlockedCount = metaBonus(m).spells.length;
    const goalsDone = GOALS.filter((g) => m.goals.includes(g.id)).length;
    const tab = (id: Tab, label: string) => `<button type="button" data-act="tab" data-tab="${id}" class="${this.tab === id ? 'on' : ''}">${label}</button>`;
    const keepTip = this.tipId;
    const body = this.tab === 'tree' ? this.treeHtml(m, free) : this.tab === 'goals' ? this.goalsHtml(m) : this.gearHtml(m);
    this.panel.innerHTML = `
        <div class="talents-head">
          <div class="talents-level">
            <b>Level ${m.level}</b>
            <div class="talents-exp"><div style="width:${((m.exp / need) * 100).toFixed(1)}%"></div></div>
            <span>${Math.floor(m.exp)} / ${need} exp</span>
          </div>
          <div class="talents-currency">
            <span class="pts ${free > 0 ? 'have' : ''}">${free} upgrade point${free === 1 ? '' : 's'}</span>
            <span class="souls">${m.items.length}/${ITEMS.length} relics · ${unlockedCount} spells</span>
          </div>
        </div>
        <div class="talents-tabs">
          ${tab('tree', 'Upgrade Tree')}
          ${tab('goals', `Goals <em>${goalsDone}/${GOALS.length}</em>`)}
          ${tab('gear', 'Relics &amp; Spells')}
        </div>
        ${body}
        <div class="talents-foot">
          ${this.tab === 'tree' ? `<span class="talents-note">${pointsSpent(m)} of ${pointsTotal(m)} points spent · every map you clear grows a new ring of upgrades</span><button type="button" class="menu-button" data-act="reset">Reset tree (free)</button>` : ''}
          <button type="button" class="menu-button primary" data-act="close">Back</button>
        </div>`;
    // Ruta du pekte på er tegnet på nytt: forklaringen følger med
    if (keepTip) this.showTip(keepTip);
  }

  private treeHtml(m: MetaState, free: number): string {
    const cols = BRANCHES.map((br) => {
      const spent = pointsSpent(m, br.id);
      const tiers = TIER_COST.map((cost, tier) => {
        const closed = spent < cost;
        const nodes = TALENTS.filter((t) => t.branch === br.id && t.tier === tier)
          .map((t) => {
            const rank = talentRank(m, t.id);
            const open = talentUnlocked(m, t);
            const maxed = rank >= t.max;
            const can = open && !maxed && free > 0;
            const state = maxed ? 'maxed' : rank > 0 ? 'some' : open ? 'open' : 'locked';
            return `
              <button type="button" class="talent ${state} ${can ? 'can' : ''}" data-act="learn" data-id="${t.id}" aria-label="${t.name}, rank ${rank} of ${t.max}. ${t.text}">
                <div class="talent-icon">${TALENT_ICONS[t.id]}</div>
                <div class="talent-rank">${rank}/${t.max}</div>
                <div class="talent-name">${t.name}</div>
              </button>`;
          })
          .join('');
        const gate = tier === 0 ? '' : `<div class="talent-gate"><i></i><span>${closed ? `${cost - spent} more point${cost - spent === 1 ? '' : 's'} to open` : `Tier ${TIER_NAMES[tier] ?? tier + 1}`}</span><i></i></div>`;
        return `<div class="talent-tier ${closed ? 'closed' : ''}">${gate}<div class="talent-nodes">${nodes}</div></div>`;
      }).join('');
      return `
        <div class="talent-branch ${br.id}">
          <div class="branch-head">
            <div class="branch-icon">${BRANCH_ICONS[br.id]}</div>
            <div><b>${br.name}</b><span>${br.text}</span></div>
            <div class="branch-spent" title="Points spent in ${br.name}">${spent}</div>
          </div>
          ${tiers}
        </div>`;
    }).join('');
    return `<div class="talent-tree">${cols}</div>`;
  }

  /** Viser forklaringen ved siden av ruta for talentet `id` (null skjuler den). */
  private showTip(id: string | null): void {
    this.tipId = id;
    const el = id ? this.panel.querySelector<HTMLElement>(`.talent[data-id="${id}"]`) : null;
    const t = id ? TALENTS.find((x) => x.id === id) : undefined;
    if (!el || !t) {
      this.tip.hidden = true;
      return;
    }
    const m = this.getMeta();
    const rank = talentRank(m, t.id);
    const spent = pointsSpent(m, t.branch);
    const cost = TIER_COST[t.tier] ?? 0;
    const br = BRANCHES.find((b) => b.id === t.branch)!;
    let status = 'Click to learn';
    let cls = 'can';
    if (rank >= t.max) {
      status = 'Fully learned';
      cls = 'maxed';
    } else if (!talentUnlocked(m, t)) {
      status = spent < cost ? `Needs ${cost - spent} more point${cost - spent === 1 ? '' : 's'} in ${br.name}` : 'Clear the next map to open';
      cls = 'locked';
    } else if (pointsFree(m) <= 0) {
      status = 'No upgrade points left';
      cls = 'locked';
    }
    this.tip.className = `talent-tip ${t.branch}`;
    this.tip.innerHTML = `
      <div class="tip-head"><b>${t.name}</b><span>Rank ${rank}/${t.max}</span></div>
      <div class="tip-text">${t.text}${t.max > 1 && !t.allRanks ? ' <em>per rank</em>' : ''}</div>
      <div class="tip-status ${cls}">${status}</div>`;
    this.tip.hidden = false;
    // Rett under ruta (over hvis det ikke er plass), så den ikke dekker rutene ved siden av
    const r = el.getBoundingClientRect();
    const w = this.tip.offsetWidth;
    const h = this.tip.offsetHeight;
    const gap = 8;
    const x = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
    let y = r.bottom + gap;
    if (y + h > window.innerHeight - 8) y = r.top - gap - h;
    this.tip.style.left = `${x}px`;
    this.tip.style.top = `${Math.max(8, y)}px`;
  }

  private goalsHtml(m: MetaState): string {
    const rows = GOALS.map((g) => {
      const done = m.goals.includes(g.id);
      return `
        <div class="goal ${done ? 'done' : ''}">
          <div class="goal-mark">${done ? CHECK_ICON : OPEN_ICON}</div>
          <b>${g.name}${g.unlocks ? `<small>Unlocks the passive spell ${SPELLS.find((s) => s.id === g.unlocks)?.name ?? ''}</small>` : ''}</b>
          <span>+${g.points} point${g.points === 1 ? '' : 's'}</span>
        </div>`;
    }).join('');
    const total = GOALS.reduce((n, g) => n + g.points, 0);
    return `
      <div class="goals-wrap">
        <p class="goals-hint">Reach each goal once in a run to earn extra upgrade points. You get them the moment the goal is reached. <b>${goalPoints(m)} of ${total} points earned.</b></p>
        <div class="goals">${rows}</div>
      </div>`;
  }

  private gearHtml(m: MetaState): string {
    const owned = ITEMS.map((it) => {
      const have = m.items.includes(it.id);
      return `
        <div class="gear-slot ${have ? 'have' : 'missing'}">
          <div class="gear-icon">${ITEM_ICONS[it.id] ?? ''}</div>
          <b>${have ? it.name : '???'}</b>
          <span>${have ? it.text : `Beat ${it.from} to unlock relic & spells`}</span>
        </div>`;
    }).join('');
    const unlocked = new Set(metaBonus(m).spells);
    const spellRow = SPELLS.filter((s) => s.enabled)
      .map((s) => {
        const have = unlocked.has(s.id);
        const tag = s.passive ? 'Passive' : 'Active';
        const hint =
          s.id === 'fire'
            ? 'Finish your first run to unlock'
            : s.id === 'shield' || s.id === 'slimePulse'
              ? 'Beat The Slime King to unlock'
              : s.id === 'teleport'
                ? 'Beat The Spider to unlock'
                : s.id === 'solarBeam'
                  ? 'Beat The Troll to unlock'
                  : goalFor(s.id)
                    ? `${goalFor(s.id)!.name} to unlock`
                    : 'Starting spell';
        return `
          <div class="gear-spell ${have ? 'have' : 'missing'}">
            <div class="gear-spell-icon">${SPELL_ICONS[s.id]}</div>
            <div>
              <b>${have ? s.name : '???'} <em>${tag}</em></b>
              <span>${have ? 'Unlocked — appears on level-up cards' : hint}</span>
            </div>
          </div>`;
      })
      .join('');
    return `<div class="gear-wrap"><div class="gear">${owned}</div><div class="gear-spells">${spellRow}</div></div>`;
  }
}
