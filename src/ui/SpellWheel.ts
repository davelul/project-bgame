/**
 * Hjulet for å velge trylleformel (hold høyre museknapp) og merket nede på
 * skjermen som viser hvilken formel som er valgt, med nedkjøling.
 */
import { slotAngle } from '../magic/radial';
import { SPELLS, type SpellBook } from '../magic/spells';
import { SPELL_ICONS } from './spellIcons';

const RING = 150; // px fra midten til ikonene

export class SpellWheel {
  private readonly wheel: HTMLDivElement;
  private readonly slots: HTMLDivElement[] = [];
  private readonly pointer: HTMLDivElement;
  private readonly centreName: HTMLDivElement;
  private readonly centreSub: HTMLDivElement;
  private readonly badge: HTMLDivElement;
  private readonly badgeIcon: HTMLDivElement;
  private readonly badgeName: HTMLSpanElement;
  private readonly badgeCool: HTMLDivElement;
  private shownSelected = -1;
  private known: readonly boolean[] = SPELLS.map(() => true);
  open = false;

  constructor() {
    this.wheel = document.createElement('div');
    this.wheel.className = 'spell-wheel hidden';
    const disc = document.createElement('div');
    disc.className = 'spell-wheel-disc';
    this.wheel.appendChild(disc);
    SPELLS.forEach((s, i) => {
      const a = slotAngle(i, SPELLS.length);
      const el = document.createElement('div');
      el.className = `spell-slot${s.ready ? '' : ' locked'}`;
      el.style.left = `${Math.sin(a) * RING}px`;
      el.style.top = `${-Math.cos(a) * RING}px`;
      el.innerHTML = `<div class="spell-slot-icon">${SPELL_ICONS[s.id]}</div><div class="spell-slot-key">${i + 1}</div>`;
      this.wheel.appendChild(el);
      this.slots.push(el);
    });
    this.pointer = document.createElement('div');
    this.pointer.className = 'spell-pointer';
    const centre = document.createElement('div');
    centre.className = 'spell-wheel-centre';
    this.centreName = document.createElement('div');
    this.centreName.className = 'spell-centre-name';
    this.centreSub = document.createElement('div');
    this.centreSub.className = 'spell-centre-sub';
    centre.append(this.centreName, this.centreSub);
    this.wheel.append(this.pointer, centre);

    this.badge = document.createElement('div');
    this.badge.className = 'spell-badge hidden';
    this.badge.innerHTML = '<div class="spell-badge-icon"></div><div class="spell-badge-cool"></div><span class="spell-badge-name"></span>';
    this.badgeIcon = this.badge.querySelector('.spell-badge-icon')!;
    this.badgeCool = this.badge.querySelector('.spell-badge-cool')!;
    this.badgeName = this.badge.querySelector('.spell-badge-name')!;
    document.body.append(this.wheel, this.badge);
  }

  /** Hvilke formler du kan (de andre vises grå i hjulet). */
  setKnown(known: readonly boolean[]): void {
    this.known = known;
    this.slots.forEach((el, i) => el.classList.toggle('locked', !SPELLS[i]!.ready || !known[i]));
  }

  setVisible(v: boolean): void {
    this.badge.classList.toggle('hidden', !v);
    if (!v) this.show(false);
  }

  show(open: boolean): void {
    this.open = open;
    this.wheel.classList.toggle('hidden', !open);
  }

  /** Oppdaterer hjulet: hvor pekeren er og hvilken plass som er markert. */
  updateWheel(px: number, py: number, hovered: number | null, selected: number): void {
    this.pointer.style.transform = `translate(${px * RING * 0.55}px, ${py * RING * 0.55}px)`;
    this.slots.forEach((el, i) => {
      el.classList.toggle('hover', i === hovered);
      el.classList.toggle('selected', i === selected);
    });
    const s = SPELLS[hovered ?? selected];
    this.centreName.textContent = s.name;
    this.centreSub.textContent = hovered === null ? 'Drag the mouse toward a spell' : !s.ready ? 'Coming later' : this.known[hovered ?? selected] ? 'Release to choose' : 'Learn it from a level-up card';
  }

  /** Merket nede på skjermen: valgt formel og nedkjøling. */
  /** `active` = hvor mye som er igjen (0–1) av en formel som varer, som skjoldet. */
  updateBadge(book: SpellBook, active?: number): void {
    if (this.shownSelected !== book.selected) {
      this.shownSelected = book.selected;
      this.badgeIcon.innerHTML = SPELL_ICONS[book.current.id];
      this.badgeName.textContent = book.current.name;
      this.badge.classList.remove('pop');
      void this.badge.offsetWidth;
      this.badge.classList.add('pop');
    }
    const f = book.cooldownFraction(book.selected);
    if (active !== undefined && book.current.id === 'shield') {
      // Lysende ring som krymper etter hvert som skjoldet tæres
      this.badgeCool.style.background = `conic-gradient(rgba(120, 210, 255, 0.45) ${(active * 360).toFixed(1)}deg, transparent 0)`;
    } else {
      this.badgeCool.style.background = f > 0 ? `conic-gradient(rgba(10, 6, 30, 0.7) ${(f * 360).toFixed(1)}deg, transparent 0)` : 'none';
    }
  }
}
