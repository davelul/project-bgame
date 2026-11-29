/**
 * Kuttemagien: tegnemodus der du tegner en strek over skjermen, og alt
 * streken går over blir kuttet i to langs den.
 *
 * Med Kutt valgt slår ekstra-tasten (E) tegnemodus av og på. I tegnemodus
 * står kameraet stille, og musa flytter en markør i stedet. Hold venstre
 * museknapp og dra for å tegne; slipp for å kutte.
 */
import { CUT } from './cutMath';

/** En ferdig strek, i skjermens koordinater (NDC, -1..1). */
export interface Stroke {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

/** Hvor lenge streken lyser etter at du har kuttet (s). */
const AFTERGLOW = 0.45;

export class CutMagic {
  /** Tegnemodus er på. */
  active = false;
  /** Teksten for ekstra-tasten i hjelpelinja. */
  altKey = () => 'E';
  /** Kalles når en strek er tegnet ferdig. */
  onStroke?: (s: Stroke) => void;
  /** Kalles når du begynner å tegne (for lyd). */
  onStart?: () => void;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly hint: HTMLDivElement;
  /** Markøren (CSS-piksler). */
  private x = 0;
  private y = 0;
  private drawing = false;
  /** Må slippe knappen før neste strek (f.eks. rett etter at modusen slo seg på). */
  private waitRelease = false;
  private sx = 0;
  private sy = 0;
  /** Streken som lyser etter et kutt. */
  private glow: { ax: number; ay: number; bx: number; by: number; t: number } | null = null;
  private time = 0;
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

  /** Slår tegnemodus av og på. */
  toggle(): void {
    if (this.active) this.cancel();
    else this.enter();
  }

  enter(): void {
    if (this.active) return;
    this.active = true;
    this.drawing = false;
    this.waitRelease = true;
    this.x = window.innerWidth / 2;
    this.y = window.innerHeight / 2;
    this.dirty = true;
  }

  cancel(): void {
    if (!this.active) return;
    this.active = false;
    this.drawing = false;
    this.dirty = true;
  }

  /** Er du midt i en strek? */
  get isDrawing(): boolean {
    return this.drawing;
  }

  /**
   * Hver ramme. `dx`/`dy` = musebevegelse, `held` = venstre knapp holdes,
   * `show` = spillet er i gang og ikke dekket av hjulet eller menyen.
   */
  update(dt: number, dx: number, dy: number, held: boolean, show: boolean): void {
    this.time += dt;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.active && show) {
      if (dx || dy) {
        this.x = Math.min(w - 2, Math.max(2, this.x + dx));
        this.y = Math.min(h - 2, Math.max(2, this.y + dy));
        this.dirty = true;
      }
      if (!held) this.waitRelease = false;
      if (held && !this.drawing && !this.waitRelease) {
        this.drawing = true;
        this.sx = this.x;
        this.sy = this.y;
        this.onStart?.();
      } else if (!held && this.drawing) {
        this.drawing = false;
        if (Math.hypot(this.x - this.sx, this.y - this.sy) >= CUT.minStroke) {
          this.glow = { ax: this.sx, ay: this.sy, bx: this.x, by: this.y, t: 0 };
          this.onStroke?.({
            ax: (this.sx / w) * 2 - 1, ay: -(this.sy / h) * 2 + 1,
            bx: (this.x / w) * 2 - 1, by: -(this.y / h) * 2 + 1,
          });
        }
        this.dirty = true;
      }
    } else if (this.drawing) {
      // Hjulet eller menyen kom i veien: streken blir borte
      this.drawing = false;
      this.dirty = true;
    }
    if (this.glow) {
      this.glow.t += dt;
      if (this.glow.t >= AFTERGLOW) this.glow = null;
      this.dirty = true;
    }
    if (this.drawing) this.dirty = true;

    const text = this.active
      ? this.drawing
        ? 'Slipp for å kutte'
        : `Hold venstre museknapp og tegn en strek · ${this.altKey()}: avbryt`
      : '';
    this.hint.classList.toggle('hidden', !show || !text);
    if (text && this.hint.textContent !== text) this.hint.textContent = text;
    this.draw(show);
  }

  private draw(show: boolean): void {
    if (!this.dirty) return;
    this.dirty = false;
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
    const visible = show && (this.active || this.glow);
    this.canvas.classList.toggle('hidden', !visible);
    if (!visible) return;
    c.lineCap = 'round';

    // Streken som lyser etter kuttet: blir tynnere og blekner
    if (this.glow) {
      const k = 1 - this.glow.t / AFTERGLOW;
      blade(c, this.glow.ax, this.glow.ay, this.glow.bx, this.glow.by, k, 1 + (1 - k) * 0.06);
    }
    if (!this.active) return;
    if (this.drawing) {
      // Streken du tegner: lysende, med en svak skjelving i glansen
      const shimmer = 0.85 + 0.15 * Math.sin(this.time * 30);
      blade(c, this.sx, this.sy, this.x, this.y, 0.75 * shimmer, 1);
      c.fillStyle = 'rgba(230, 250, 255, 0.9)';
      c.beginPath();
      c.arc(this.sx, this.sy, 3, 0, Math.PI * 2);
      c.fill();
    }
    // Markøren: en liten ring med et kors
    c.shadowColor = 'rgba(120, 220, 255, 0.9)';
    c.shadowBlur = 8;
    c.strokeStyle = 'rgba(225, 248, 255, 0.95)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(this.x, this.y, 7, 0, Math.PI * 2);
    c.moveTo(this.x - 12, this.y);
    c.lineTo(this.x - 4, this.y);
    c.moveTo(this.x + 4, this.y);
    c.lineTo(this.x + 12, this.y);
    c.moveTo(this.x, this.y - 12);
    c.lineTo(this.x, this.y - 4);
    c.moveTo(this.x, this.y + 4);
    c.lineTo(this.x, this.y + 12);
    c.stroke();
    c.shadowBlur = 0;
  }
}

/** En lysende strek, som et sverdhugg av lys. */
function blade(c: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, alpha: number, stretch: number): void {
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const x0 = mx + (ax - mx) * stretch;
  const y0 = my + (ay - my) * stretch;
  const x1 = mx + (bx - mx) * stretch;
  const y1 = my + (by - my) * stretch;
  c.shadowColor = `rgba(90, 200, 255, ${alpha})`;
  c.shadowBlur = 18;
  c.strokeStyle = `rgba(110, 210, 255, ${0.45 * alpha})`;
  c.lineWidth = 9 * Math.max(0.3, alpha);
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
  c.shadowBlur = 6;
  c.strokeStyle = `rgba(240, 252, 255, ${alpha})`;
  c.lineWidth = 2.4 * Math.max(0.4, alpha);
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
  c.shadowBlur = 0;
}
