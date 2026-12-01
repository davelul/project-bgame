/**
 * Dimensjonskuttet (ultimatet): gangen i kastet, og det som tegnes flatt
 * på skjermen.
 *
 * Med Kutt valgt holder du venstre museknapp og sveiper siktet over det du
 * vil kutte. Kameraet snur som vanlig; kuttet går fra der siktet pekte da
 * du trykket til der det peker når du slipper. Når du slipper hugger
 * magikeren, riften står stille et øyeblikk, og så smeller det.
 *
 * Denne klassen holder tidslinja (`tick`) og tegner fokuset mens du
 * sikter, og «impact frame» i smellet: to bilder i hard kontrast med et
 * lyn over kuttet og fartsstreker inn mot det. Selve riften i verden er
 * CutEffects, og kuttingen gjør spillet (main).
 */
import { CUT_T } from './cutMath';

export type CutPhase = 'idle' | 'mark' | 'swing' | 'still' | 'after';
export type CutBeat = 'lock' | 'impact' | null;

/** Så lenge varer de to harde bildene (s), og blaffet som dør ut etterpå. */
const FRAME = 0.035;
const FLASH = 0.14;

interface Impact {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  t: number;
  seed: number;
}

export class CutMagic {
  phase: CutPhase = 'idle';
  /** Tiden siden knappen ble sluppet (s). */
  t = 0;
  /** Teksten nederst (tom = ingen). */
  private text = '';
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly hint: HTMLDivElement;
  private focus = 0;
  private hit: Impact | null = null;
  private dirty = true;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cut-overlay';
    this.ctx = this.canvas.getContext('2d')!;
    document.body.append(this.canvas);
    this.hint = document.createElement('div');
    this.hint.className = 'area-hint cut-hint hidden';
    document.body.append(this.hint);
  }

  /** Knappen trykkes: du begynner å merke av kuttet. */
  begin(): void {
    if (this.phase !== 'idle') return;
    this.phase = 'mark';
  }

  /** Merker du av et kutt nå? */
  get marking(): boolean {
    return this.phase === 'mark';
  }

  /** Er et kutt på gang (merkes av, hugges eller står i lufta)? */
  get active(): boolean {
    return this.phase === 'mark' || this.phase === 'swing' || this.phase === 'still';
  }

  /** Knappen slippes med en lang nok strek: hugget starter. */
  release(): void {
    if (this.phase !== 'mark') return;
    this.phase = 'swing';
    this.t = 0;
  }

  /** Avbryter mens du merker av (byttet formel, hjulet, besvimt). */
  cancel(): void {
    if (this.phase === 'mark') this.phase = 'idle';
  }

  /** Stopper alt (ny runde). */
  reset(): void {
    this.phase = 'idle';
    this.hit = null;
    this.dirty = true;
  }

  /** Flytter tidslinja. Gir «lock» når riften skal låses og «impact» når det smeller. */
  tick(dt: number): CutBeat {
    if (this.phase !== 'swing' && this.phase !== 'still' && this.phase !== 'after') return null;
    this.t += dt;
    if (this.phase === 'swing' && this.t >= CUT_T.rift) {
      this.phase = 'still';
      return 'lock';
    }
    if (this.phase === 'still' && this.t >= CUT_T.impact) {
      this.phase = 'after';
      return 'impact';
    }
    if (this.phase === 'after' && this.t >= CUT_T.end) this.phase = 'idle';
    return null;
  }

  /** Smellet: «impact frame» over kuttet, som går fra (ax, ay) til (bx, by) på skjermen (CSS-piksler). */
  impact(ax: number, ay: number, bx: number, by: number): void {
    this.hit = { ax, ay, bx, by, t: 0, seed: Math.floor(Math.random() * 1e6) };
    this.dirty = true;
  }

  /**
   * Hver ramme. `show` = spillet er i gang og ikke dekket av hjulet eller
   * menyen, `selected` = Kutt er valgt, `ready` = det er klart til bruk.
   */
  update(dt: number, show: boolean, selected: boolean, ready: boolean): void {
    const want = this.phase === 'mark' ? 1 : 0;
    const before = this.focus;
    this.focus += (want - this.focus) * Math.min(1, dt * (want ? 9 : 14));
    if (this.focus < 0.004) this.focus = 0;
    if (this.focus !== before) this.dirty = true;
    if (this.hit) {
      this.hit.t += dt;
      if (this.hit.t >= FRAME * 2 + FLASH) this.hit = null;
      this.dirty = true;
    }
    const text = !show ? '' : this.phase === 'mark' ? 'Release to cut' : selected && ready && this.phase === 'idle' ? 'Hold the left mouse button and sweep the crosshair across what you want to cut' : '';
    if (text !== this.text) {
      this.text = text;
      this.hint.classList.toggle('hidden', !text);
      if (text) this.hint.textContent = text;
    }
    this.draw(show);
  }

  private draw(show: boolean): void {
    if (!this.dirty) return;
    this.dirty = false;
    const visible = show && (this.focus > 0 || !!this.hit);
    this.canvas.classList.toggle('hidden', !visible);
    if (!visible) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);

    // Fokus mens du sikter: kantene av skjermen mørkner mot indigo
    if (this.focus > 0 && !this.hit) {
      const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.6);
      g.addColorStop(0, 'rgba(13, 10, 31, 0)');
      g.addColorStop(1, `rgba(13, 10, 31, ${0.5 * this.focus})`);
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    if (this.hit) impactFrame(c, w, h, this.hit);
  }
}

/** De to harde bildene i smellet, og blaffet etterpå. */
function impactFrame(c: CanvasRenderingContext2D, w: number, h: number, hit: Impact): void {
  let seed = hit.seed;
  const rnd = () => {
    seed = (seed * 16807 + 11) % 2147483647;
    return seed / 2147483647;
  };
  if (hit.t >= FRAME * 2) {
    // Blaffet dør ut
    const k = 1 - (hit.t - FRAME * 2) / FLASH;
    c.fillStyle = `rgba(214, 240, 255, ${0.4 * k * k})`;
    c.fillRect(0, 0, w, h);
    return;
  }
  const second = hit.t >= FRAME;
  const dark = '#0d0a1f';
  const light = '#f4fdff';
  // Første bilde: mørk indigo med hvitt lyn. Andre: omvendt.
  c.fillStyle = second ? 'rgba(236, 250, 255, 0.9)' : 'rgba(13, 10, 31, 0.92)';
  c.fillRect(0, 0, w, h);

  // Midten holdes på skjermen, også om du snudde deg vekk etter hugget
  const mx = Math.min(w * 0.85, Math.max(w * 0.15, (hit.ax + hit.bx) / 2 || w / 2));
  const my = Math.min(h * 0.85, Math.max(h * 0.15, (hit.ay + hit.by) / 2 || h / 2));
  let dx = hit.bx - hit.ax;
  let dy = hit.by - hit.ay;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  const nx = -dy;
  const ny = dx;
  // Kuttet går tvers over hele skjermen i det harde bildet
  const reach = Math.hypot(w, h);

  // Fartsstreker fra kantene inn mot kuttet
  c.fillStyle = second ? dark : light;
  const lines = 46;
  for (let i = 0; i < lines; i++) {
    const a = (i / lines) * Math.PI * 2 + rnd() * 0.1;
    const r0 = reach * (0.34 + rnd() * 0.22);
    const r1 = reach * 0.75;
    const wd = 0.004 + rnd() * 0.012;
    c.beginPath();
    c.moveTo(mx + Math.cos(a) * r0, my + Math.sin(a) * r0);
    c.lineTo(mx + Math.cos(a - wd) * r1, my + Math.sin(a - wd) * r1);
    c.lineTo(mx + Math.cos(a + wd) * r1, my + Math.sin(a + wd) * r1);
    c.closePath();
    c.fill();
  }

  // Lynet: en takkete spalte langs kuttet, tjukkest på midten
  const bolt = (half: number, jag: number, fill: string) => {
    const n = 18;
    const top: [number, number][] = [];
    const bottom: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const along = (u - 0.5) * 2 * reach;
      const thick = half * Math.pow(Math.sin(Math.PI * u), 0.6);
      const off = (rnd() - 0.5) * jag * Math.sin(Math.PI * u);
      const px = mx + dx * along + nx * off;
      const py = my + dy * along + ny * off;
      top.push([px + nx * thick * (0.6 + rnd() * 0.8), py + ny * thick * (0.6 + rnd() * 0.8)]);
      bottom.push([px - nx * thick * (0.6 + rnd() * 0.8), py - ny * thick * (0.6 + rnd() * 0.8)]);
    }
    c.fillStyle = fill;
    c.beginPath();
    top.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    bottom.reverse().forEach(([x, y]) => c.lineTo(x, y));
    c.closePath();
    c.fill();
  };
  const size = Math.min(w, h);
  bolt(size * 0.085, size * 0.05, second ? '#248bff' : '#5ef2ff');
  bolt(size * 0.05, size * 0.035, second ? dark : light);

  // Sprekker som grener seg ut fra spalten
  c.strokeStyle = second ? dark : light;
  c.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const along = (rnd() - 0.5) * len * 1.6;
    const side = rnd() < 0.5 ? 1 : -1;
    let x = mx + dx * along;
    let y = my + dy * along;
    let a = Math.atan2(ny * side, nx * side) + (rnd() - 0.5) * 1.2;
    c.lineWidth = 1.5 + rnd() * 2.5;
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 4; k++) {
      a += (rnd() - 0.5) * 1.3;
      const step = size * (0.03 + rnd() * 0.06);
      x += Math.cos(a) * step;
      y += Math.sin(a) * step;
      c.lineTo(x, y);
    }
    c.stroke();
  }
}
