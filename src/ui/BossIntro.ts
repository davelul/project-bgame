/**
 * Introen når en sjef dukker opp (inspirert av Borderlands): spillet står
 * stille, kameraet svinger bort til sjefen, og navnet hans glir inn på skrå
 * med en liten undertittel. Bokstavene passer sjefen: slimete og dryppende
 * for Slimkongen, trådete for Edderkoppen og steinete for Trollet.
 *
 * Alt er laget i kode (SVG-filtre), ingen skriftfiler. Selve kameraturen
 * styres fra main.ts; denne klassen viser bare teksten.
 */
import type { BossSpec } from '../game/bossMath';

type Kind = BossSpec['kind'];

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Filtrene og fargene til hver sjef. */
const DEFS: Record<Kind, string> = {
  // Slim: tekst og dråper blandes til klumpete «goo», med mørk kant og blank glans
  slime: `
    <linearGradient id="bi-fill-slime" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d4ff8a"/><stop offset="0.45" stop-color="#7fe05a"/><stop offset="1" stop-color="#2f9e3a"/>
    </linearGradient>
    <filter id="bi-filter-slime" x="-10%" y="-30%" width="120%" height="180%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b"/>
      <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10" result="goo"/>
      <feMorphology in="goo" operator="dilate" radius="5" result="fat"/>
      <feFlood flood-color="#10361a"/>
      <feComposite in2="fat" operator="in" result="edge"/>
      <feGaussianBlur in="goo" stdDeviation="3" result="soft"/>
      <feSpecularLighting in="soft" surfaceScale="6" specularConstant="0.9" specularExponent="22" lighting-color="#ffffff" result="spec">
        <fePointLight x="300" y="-200" z="300"/>
      </feSpecularLighting>
      <feComposite in="spec" in2="goo" operator="in" result="shine"/>
      <feMerge><feMergeNode in="edge"/><feMergeNode in="goo"/><feMergeNode in="shine"/></feMerge>
    </filter>`,
  // Edderkopp: smale, mørke bokstaver med rødt gløde-omriss
  spider: `
    <linearGradient id="bi-fill-spider" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5a4380"/><stop offset="1" stop-color="#1c1430"/>
    </linearGradient>
    <filter id="bi-filter-spider" x="-10%" y="-30%" width="120%" height="180%">
      <feMorphology in="SourceAlpha" operator="dilate" radius="4" result="fat"/>
      <feFlood flood-color="#ff4f6d"/>
      <feComposite in2="fat" operator="in" result="edge"/>
      <feGaussianBlur in="edge" stdDeviation="6" result="glow"/>
      <feMerge><feMergeNode in="glow"/><feMergeNode in="edge"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>`,
  // Troll: ru, steinete kant (støy som forskyver omrisset) og mosegrønn stein
  troll: `
    <linearGradient id="bi-fill-troll" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#b8bfa6"/><stop offset="0.6" stop-color="#7d876a"/><stop offset="1" stop-color="#4f6b3a"/>
    </linearGradient>
    <filter id="bi-filter-troll" x="-10%" y="-30%" width="120%" height="180%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="12" xChannelSelector="R" yChannelSelector="G" result="rough"/>
      <feMorphology in="rough" operator="dilate" radius="5" result="fat"/>
      <feFlood flood-color="#1f2618"/>
      <feComposite in2="fat" operator="in" result="edge"/>
      <feMerge><feMergeNode in="edge"/><feMergeNode in="rough"/></feMerge>
    </filter>`,
};

const FONTS: Record<Kind, { family: string; weight: number; spacing: number }> = {
  slime: { family: '"Arial Rounded MT Bold", "Nunito", "Trebuchet MS", system-ui, sans-serif', weight: 900, spacing: 4 },
  spider: { family: '"Georgia", "Times New Roman", serif', weight: 700, spacing: 14 },
  troll: { family: '"Impact", "Arial Black", system-ui, sans-serif', weight: 900, spacing: 6 },
};

export class BossIntro {
  private readonly el: HTMLDivElement;
  private readonly title: HTMLDivElement;
  private readonly sub: HTMLDivElement;
  private readonly skip: HTMLDivElement;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'boss-intro hidden';
    this.el.innerHTML = `
      <div class="bi-bar bi-top"></div><div class="bi-bar bi-bottom"></div>
      <div class="bi-card"><div class="bi-title"></div><div class="bi-sub"></div></div>
      <div class="bi-skip">Klikk for å hoppe over</div>`;
    this.title = this.el.querySelector('.bi-title')!;
    this.sub = this.el.querySelector('.bi-sub')!;
    this.skip = this.el.querySelector('.bi-skip')!;
    document.body.append(this.el);
  }

  /** Vis introen for `spec`. `skippable`: vis «klikk for å hoppe over». */
  show(spec: BossSpec, skippable: boolean): void {
    this.title.replaceChildren(this.buildTitle(spec.name.toUpperCase(), spec.kind));
    this.sub.textContent = spec.epithet;
    this.el.dataset.kind = spec.kind;
    this.skip.classList.toggle('hidden', !skippable);
    this.el.classList.remove('hidden', 'out', 'text');
    void this.el.offsetWidth; // start animasjonene på nytt
  }

  /** Navnet glir inn (litt etter at kameraet har begynt å svinge). */
  showText(): void {
    this.el.classList.add('text');
  }

  /** Navnet glir ut igjen. */
  out(): void {
    this.el.classList.add('out');
  }

  hide(): void {
    this.el.classList.add('hidden');
  }

  private buildTitle(text: string, kind: Kind): SVGSVGElement {
    const f = FONTS[kind];
    const W = 1100;
    const H = 260;
    // Skriftstørrelse så navnet får plass
    const size = Math.min(150, (W - 80) / (text.length * 0.66 + (text.length * f.spacing) / 150));
    const base = 160;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'bi-svg');
    const defs = document.createElementNS(SVG_NS, 'defs');
    defs.innerHTML = DEFS[kind];
    svg.append(defs);
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('filter', `url(#bi-filter-${kind})`);
    g.setAttribute('fill', `url(#bi-fill-${kind})`);
    const t = document.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', '40');
    t.setAttribute('y', String(base));
    t.setAttribute('font-size', size.toFixed(0));
    t.setAttribute('font-family', f.family);
    t.setAttribute('font-weight', String(f.weight));
    t.setAttribute('letter-spacing', String(f.spacing));
    t.textContent = text;
    g.append(t);
    svg.append(g);

    // Hvor bred ble teksten? (Måles når den er i dokumentet; ellers et anslag.)
    const width = Math.min(W - 60, text.length * size * 0.7);
    if (kind === 'slime') {
      // Dråper som renner ned fra bokstavene og smelter sammen med dem i filteret
      for (let i = 0; i < 9; i++) {
        const x = 60 + ((i + 0.5) / 9) * (width - 40) + Math.sin(i * 12.9) * 18;
        const w = 9 + Math.abs(Math.sin(i * 7.3)) * 9;
        const len = 25 + Math.abs(Math.sin(i * 3.1)) * 55;
        const delay = (0.2 + Math.abs(Math.sin(i * 5.7)) * 0.6).toFixed(2);
        const drip = document.createElementNS(SVG_NS, 'g');
        drip.innerHTML = `
          <rect x="${x - w / 2}" y="${base - 30}" width="${w}" height="30" rx="${w / 2}">
            <animate attributeName="height" from="30" to="${30 + len}" begin="${delay}s" dur="1.6s" fill="freeze" calcMode="spline" keySplines="0.3 0 0.4 1"/>
          </rect>
          <circle cx="${x}" cy="${base - 4}" r="${w * 0.75}">
            <animate attributeName="cy" from="${base - 4}" to="${base - 4 + len}" begin="${delay}s" dur="1.6s" fill="freeze" calcMode="spline" keySplines="0.3 0 0.4 1"/>
          </circle>`;
        g.append(drip);
      }
    } else if (kind === 'spider') {
      // Tråder som henger ned fra bokstavene, med en liten edderkopp nederst
      const web = document.createElementNS(SVG_NS, 'g');
      web.setAttribute('class', 'bi-web');
      for (let i = 0; i < 4; i++) {
        const x = 80 + ((i + 0.5) / 4) * (width - 60);
        const len = 40 + (i % 2) * 30;
        web.innerHTML += `<line x1="${x}" y1="${base - size * 0.6}" x2="${x}" y2="${base + len}" stroke="#e8e0f5" stroke-width="1.5" opacity="0.7"/>
          <circle cx="${x}" cy="${base + len}" r="6" fill="#1c1430" stroke="#ff4f6d" stroke-width="2"/>`;
      }
      svg.insertBefore(web, g);
    }
    return svg;
  }
}
