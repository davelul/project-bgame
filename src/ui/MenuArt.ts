import { createRng } from '../core/random';

/**
 * Det malte nøkkelbildet bak lasteskjermen og hovedmenyen
 * (concept-art/menu/menu-background.jpg), gjort levende med et lerret oppå:
 * ildfluer, gløden i stavkrystallen og flammen, trollets øyne i diset,
 * vinduslys, soppene og edderkoppen nede til høyre, vannet i fossen, røyk fra
 * pipa og løvetannfrø i vinden.
 *
 * Alle posisjoner er i bildets egne koordinater (0–1), og «scenen» i CSS er
 * alltid like stor som bildet slik det dekker skjermen (cover + 68 % 50 %),
 * så effektene sitter på riktig sted uansett vindusstørrelse.
 *
 * Bildet er helt dekkende i menyen, så spillet trenger ikke tegne 3D-verdenen
 * bak (se `covering`). Når eventyret starter, toner bildet ut rett inn i den
 * levende skogen.
 */

// --- Steder i bildet (u, v i 0–1, målt på 1024×576-bildet) -----------------
const CRYSTAL = { u: 0.864, v: 0.364 };
const FLAME = { u: 0.701, v: 0.43 };
const TROLL_EYES = [
  { u: 0.4025, v: 0.2955 },
  { u: 0.4205, v: 0.2995 },
];
const WINDOWS = [
  { u: 0.578, v: 0.533 },
  { u: 0.605, v: 0.533 },
  { u: 0.631, v: 0.533 },
];
const MUSHROOMS = [
  { u: 0.955, v: 0.762, r: 0.03 },
  { u: 0.928, v: 0.806, r: 0.02 },
  { u: 0.975, v: 0.83, r: 0.018 },
];
const SPIDER_EYES = { u: 0.936, v: 0.728 };
const CHIMNEY = { u: 0.642, v: 0.43 };
/** Fossen: venstre og høyre kant øverst og nederst. */
const FALL = { top: 0.632, bottom: 0.826, l0: 0.592, r0: 0.622, l1: 0.592, r1: 0.628 };
const POND = { u0: 0.36, u1: 0.6, v0: 0.86, v1: 0.96 };

const FADE_MS = 600;

type Glow = HTMLCanvasElement;

/** Ferdigtegnet myk glød (radiell gradient) i én farge, gjenbrukes hver ramme. */
function glowSprite(rgb: string, core = 0.18): Glow {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(core, `rgba(${rgb},0.55)`);
  grad.addColorStop(0.45, `rgba(${rgb},0.16)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return c;
}

/** Myk, uregelmessig røykdott. */
function smokeSprite(): Glow {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const rng = createRng(7);
  for (let i = 0; i < 7; i++) {
    const x = 40 + rng() * 48;
    const y = 40 + rng() * 48;
    const r = 22 + rng() * 18;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(214,206,196,0.35)');
    grad.addColorStop(1, 'rgba(214,206,196,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  return c;
}

/** Glatt, organisk flimring (sum av sinuser med skjeve frekvenser). */
function wobble(t: number, seed: number): number {
  return (Math.sin(t * 1.7 + seed) * 0.5 + Math.sin(t * 2.9 + seed * 2.3) * 0.3 + Math.sin(t * 5.3 + seed * 4.1) * 0.2) * 0.5 + 0.5;
}

interface Firefly {
  u: number;
  v: number;
  /** Hvor langt den vandrer (bildebredder). */
  roam: number;
  speed: number;
  seed: number;
  /** Lengde på én blinkesyklus (s) og hvor stor del av den den lyser. */
  period: number;
  duty: number;
  size: number;
  cyan: boolean;
}

interface Particle {
  u: number;
  v: number;
  vu: number;
  vv: number;
  age: number;
  life: number;
  size: number;
  seed: number;
}

export class MenuArt {
  readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private visible = true;
  /** Tidspunktet bildet ble helt dekkende (eller -1 mens det toner). */
  private opaqueAt = 0;
  private fadeTimer = 0;
  private hiddenAt = 0;
  private raf = 0;
  private last = 0;
  private time = 0;
  private w = 0;
  private h = 0;
  private readonly rng = createRng(20261201);
  private readonly fireflies: Firefly[] = [];
  private readonly motes: Particle[] = [];
  private readonly embers: Particle[] = [];
  private readonly smoke: Particle[] = [];
  private readonly seeds: Particle[] = [];
  private readonly mist: Particle[] = [];
  private readonly streaks: Particle[] = [];
  private readonly sprites = {
    warm: glowSprite('255,226,140'),
    green: glowSprite('214,255,150'),
    cyan: glowSprite('120,236,255'),
    teal: glowSprite('110,255,214', 0.3),
    flame: glowSprite('255,150,70', 0.25),
    amber: glowSprite('255,196,90', 0.3),
    window: glowSprite('255,190,110', 0.35),
    red: glowSprite('255,60,60', 0.35),
    white: glowSprite('235,250,255', 0.25),
    smoke: smokeSprite(),
  };
  private readonly reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.stage = root.querySelector('.menu-art-stage') as HTMLElement;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'menu-art-fx';
    this.stage.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.spawnFireflies();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.kick());
    this.resize();
    this.kick();
  }

  /** Toner bildet inn (menyen) eller ut (spillet). */
  show(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    window.clearTimeout(this.fadeTimer);
    this.root.classList.toggle('hidden', !visible);
    this.opaqueAt = -1;
    this.hiddenAt = performance.now();
    if (visible) {
      this.fadeTimer = window.setTimeout(() => (this.opaqueAt = performance.now()), FADE_MS + 50);
      this.kick();
    }
  }

  /** Sant når bildet dekker hele skjermen, så 3D-verdenen bak ikke trenger å tegnes. */
  get covering(): boolean {
    return this.visible && this.opaqueAt >= 0;
  }

  // --- Oppsett -----------------------------------------------------------

  private spawnFireflies(): void {
    const r = this.rng;
    // Soner: mørk skog til venstre (bak menyen, dempet), skogbunnen og dammen
    // i midten, buskene til høyre. Noen få blågrønne magiske fnugg ved bekken.
    const zones: [number, number, number, number, number, boolean][] = [
      [0.02, 0.42, 0.42, 0.95, 16, false],
      [0.22, 0.6, 0.58, 0.9, 14, false],
      [0.46, 0.72, 0.36, 0.62, 6, false],
      [0.5, 0.68, 0.6, 0.86, 6, true],
      [0.8, 1.0, 0.3, 0.75, 8, true],
    ];
    for (const [u0, u1, v0, v1, n, cyan] of zones) {
      for (let i = 0; i < n; i++) {
        this.fireflies.push({
          u: u0 + r() * (u1 - u0),
          v: v0 + r() * (v1 - v0),
          roam: 0.008 + r() * 0.02,
          speed: 0.08 + r() * 0.16,
          seed: r() * 100,
          period: 2.4 + r() * 3.6,
          duty: 0.35 + r() * 0.35,
          size: 0.6 + r() * 0.7,
          cyan: cyan && r() < 0.7,
        });
      }
    }
  }

  private resize(): void {
    const rect = this.stage.getBoundingClientRect();
    // Gløder er myke, så lerretet trenger ikke full oppløsning på store skjermer
    const scale = Math.min(window.devicePixelRatio || 1, 1600 / Math.max(1, rect.width));
    this.w = Math.max(1, Math.round(rect.width * scale));
    this.h = Math.max(1, Math.round(rect.height * scale));
    this.canvas.width = this.w;
    this.canvas.height = this.h;
  }

  private kick(): void {
    if (this.raf || document.hidden) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  // --- Animasjon ---------------------------------------------------------

  private frame(now: number): void {
    this.raf = 0;
    // Stopper helt når bildet er tonet ut eller fanen er skjult
    if ((!this.visible && now - this.hiddenAt > FADE_MS + 100) || document.hidden) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += this.reduceMotion ? dt * 0.4 : dt;
    if (this.canvas.width !== this.w) this.resize();
    this.step(dt);
    this.draw();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private step(dt: number): void {
    const r = this.rng;
    const t = this.time;
    const age = (list: Particle[]): void => {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.age += dt;
        p.u += p.vu * dt;
        p.v += p.vv * dt;
        if (p.age >= p.life) list.splice(i, 1);
      }
    };
    // Lysfnugg som stiger og virvler rundt krystallen
    if (this.motes.length < 14 && r() < dt * 7) {
      const a = r() * Math.PI * 2;
      this.motes.push({ u: CRYSTAL.u + Math.cos(a) * 0.012, v: CRYSTAL.v + Math.sin(a) * 0.02, vu: (r() - 0.5) * 0.006, vv: -0.006 - r() * 0.01, age: 0, life: 1.6 + r() * 1.6, size: 0.5 + r() * 0.6, seed: r() * 10 });
    }
    // Gnister fra flammen i hånda
    if (this.embers.length < 10 && r() < dt * 4.5) {
      this.embers.push({ u: FLAME.u + (r() - 0.5) * 0.008, v: FLAME.v - 0.02, vu: (r() - 0.5) * 0.008, vv: -0.012 - r() * 0.016, age: 0, life: 0.8 + r() * 0.9, size: 0.35 + r() * 0.4, seed: r() * 10 });
    }
    // Røyk fra pipa driver opp og mot venstre, som i bildet
    if (this.smoke.length < 9 && r() < dt * 1.3) {
      this.smoke.push({ u: CHIMNEY.u + (r() - 0.5) * 0.004, v: CHIMNEY.v, vu: -0.0045 - r() * 0.003, vv: -0.011 - r() * 0.004, age: 0, life: 5 + r() * 2.5, size: 1, seed: r() * 10 });
    }
    // Løvetannfrø som seiler forbi i kveldsbrisen
    if (this.seeds.length < 5 && r() < dt * 0.35) {
      this.seeds.push({ u: 0.1 + r() * 0.35, v: 0.62 + r() * 0.3, vu: 0.008 + r() * 0.01, vv: -0.004 - r() * 0.004, age: 0, life: 11 + r() * 8, size: 0.7 + r() * 0.5, seed: r() * 10 });
    }
    // Vannstriper som faller i fossen
    if (r() < dt * 26) {
      const x = r();
      this.streaks.push({ u: x, v: FALL.top + r() * 0.03, vu: 0, vv: 0.1 + r() * 0.06, age: 0, life: 1.6, size: 0.5 + r() * 0.8, seed: r() * 10 });
    }
    // Skodde der fossen treffer kulpen
    if (this.mist.length < 10 && r() < dt * 3.5) {
      this.mist.push({ u: (FALL.l1 + FALL.r1) / 2 + (r() - 0.5) * 0.03, v: FALL.bottom - 0.005, vu: (r() - 0.5) * 0.01, vv: -0.006 - r() * 0.006, age: 0, life: 1.8 + r() * 1.2, size: 0.8 + r() * 0.6, seed: r() * 10 });
    }
    for (const list of [this.motes, this.embers, this.smoke, this.seeds, this.mist]) age(list);
    // Striper slutter når de når bunnen av fossen
    for (let i = this.streaks.length - 1; i >= 0; i--) {
      const s = this.streaks[i];
      s.age += dt;
      s.v += s.vv * dt * (1 + s.age * 1.4);
      if (s.v > FALL.bottom) this.streaks.splice(i, 1);
    }
    // Frøene vugger i vinden
    for (const s of this.seeds) s.v += Math.sin(t * 1.3 + s.seed) * 0.002 * dt;
  }

  private draw(): void {
    const g = this.ctx;
    const W = this.w;
    const H = this.h;
    const t = this.time;
    g.clearRect(0, 0, W, H);

    const sprite = (img: Glow, u: number, v: number, radius: number, alpha: number): void => {
      if (alpha <= 0.002) return;
      const r = radius * W;
      g.globalAlpha = Math.min(1, alpha);
      g.drawImage(img, u * W - r, v * H - r, r * 2, r * 2);
    };

    // --- Røyk (vanlig blanding, ligger bak gløden)
    g.globalCompositeOperation = 'source-over';
    for (const p of this.smoke) {
      const k = p.age / p.life;
      const a = Math.sin(Math.PI * Math.min(1, k * 1.4)) * (1 - k) * 0.9;
      sprite(this.sprites.smoke, p.u + Math.sin(t * 0.6 + p.seed) * 0.003, p.v, 0.008 + k * 0.03, a);
    }

    // --- Alt som lyser legges på med «lighter»
    g.globalCompositeOperation = 'lighter';

    // Fossen: lyse striper som faller, tynnere mot kantene
    g.lineCap = 'round';
    for (const s of this.streaks) {
      const k = (s.v - FALL.top) / (FALL.bottom - FALL.top);
      const left = FALL.l0 + (FALL.l1 - FALL.l0) * k;
      const right = FALL.r0 + (FALL.r1 - FALL.r0) * k;
      const x = (left + (right - left) * (0.08 + s.u * 0.84)) * W;
      const y = s.v * H;
      const len = (0.012 + k * 0.02) * H;
      const edge = 1 - Math.abs(s.u - 0.5) * 1.6;
      const grad = g.createLinearGradient(x, y - len, x, y);
      grad.addColorStop(0, 'rgba(220,245,255,0)');
      grad.addColorStop(1, 'rgba(235,250,255,1)');
      g.strokeStyle = grad;
      g.globalAlpha = 0.22 * edge * Math.min(1, k * 4) * Math.min(1, (1 - k) * 6);
      g.lineWidth = Math.max(1, s.size * W * 0.0016);
      g.beginPath();
      g.moveTo(x, y - len);
      g.lineTo(x, y);
      g.stroke();
    }
    for (const p of this.mist) {
      const k = p.age / p.life;
      sprite(this.sprites.white, p.u, p.v, 0.012 + k * 0.02 * p.size, (1 - k) * Math.min(1, k * 5) * 0.16);
    }

    // Glimt på dammen
    for (let i = 0; i < 9; i++) {
      const seed = i * 17.3;
      const cycle = (t * 0.35 + i * 0.37) % 1;
      const u = POND.u0 + ((Math.sin(seed) * 0.5 + 0.5) * (POND.u1 - POND.u0));
      const v = POND.v0 + ((Math.sin(seed * 1.9 + Math.floor(t * 0.35 + i * 0.37)) * 0.5 + 0.5) * (POND.v1 - POND.v0));
      sprite(this.sprites.white, u, v, 0.006, Math.pow(Math.sin(cycle * Math.PI), 6) * 0.5);
    }

    // Vinduslyset i hytta flakker svakt, som fra et ildsted
    WINDOWS.forEach((w, i) => sprite(this.sprites.window, w.u, w.v, 0.016, 0.22 + wobble(t * 1.4, i * 3) * 0.18));

    // Trollets øyne puster sakte i diset
    const breathe = 0.5 + 0.5 * Math.sin(t * 0.9);
    for (const e of TROLL_EYES) {
      sprite(this.sprites.amber, e.u, e.v, 0.018, 0.28 + breathe * 0.3);
      sprite(this.sprites.amber, e.u, e.v, 0.006, 0.4 + breathe * 0.4);
    }

    // Soppene puster blågrønt, edderkoppen blunker av og til
    MUSHROOMS.forEach((m, i) => sprite(this.sprites.teal, m.u, m.v, m.r * 1.5, 0.22 + (0.5 + 0.5 * Math.sin(t * 1.1 + i * 1.7)) * 0.2));
    const blink = (t % 7.3) < 0.16 || ((t + 0.4) % 11.1) < 0.14 ? 0 : 1;
    sprite(this.sprites.red, SPIDER_EYES.u, SPIDER_EYES.v, 0.009, (0.35 + 0.15 * Math.sin(t * 2.1)) * blink);

    // Flammen i hånda: varm, urolig glød
    const flick = wobble(t * 4.2, 1.3);
    sprite(this.sprites.flame, FLAME.u, FLAME.v - 0.005, 0.055 + flick * 0.012, 0.32 + flick * 0.22);
    sprite(this.sprites.warm, FLAME.u, FLAME.v - 0.012, 0.016, 0.4 + flick * 0.3);
    for (const p of this.embers) {
      const k = p.age / p.life;
      const u = p.u + Math.sin(t * 6 + p.seed) * 0.002;
      sprite(this.sprites.flame, u, p.v, 0.004 * p.size + 0.002, (1 - k) * 0.9);
    }

    // Stavkrystallen: rolig puls med en lysere kjerne
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.6) * 0.7 + wobble(t * 2, 5) * 0.15;
    sprite(this.sprites.cyan, CRYSTAL.u, CRYSTAL.v, 0.07 + pulse * 0.015, 0.2 + pulse * 0.18);
    sprite(this.sprites.cyan, CRYSTAL.u, CRYSTAL.v, 0.022, 0.45 + pulse * 0.3);
    for (const p of this.motes) {
      const k = p.age / p.life;
      const swirl = Math.sin(t * 2.2 + p.seed) * 0.006;
      sprite(this.sprites.cyan, p.u + swirl, p.v, 0.005 * p.size, Math.sin(Math.PI * k) * 0.9);
    }

    // Ildfluer: vandrer i myke løkker og blinker hver for seg
    for (const f of this.fireflies) {
      const s = t * f.speed;
      const u = f.u + (Math.sin(s * 1.3 + f.seed) + Math.sin(s * 0.7 + f.seed * 1.7) * 0.6) * f.roam;
      const v = f.v + (Math.cos(s * 1.1 + f.seed * 0.5) + Math.sin(s * 0.5 + f.seed) * 0.5) * f.roam * 0.8;
      const phase = ((t + f.seed) % f.period) / f.period;
      const on = phase < f.duty ? Math.sin((phase / f.duty) * Math.PI) : 0;
      const a = 0.12 + on * 0.88;
      const img = f.cyan ? this.sprites.teal : this.sprites.green;
      sprite(img, u, v, 0.011 * f.size, a * 0.45);
      sprite(this.sprites.warm, u, v, 0.0028 * f.size, a);
    }

    // Løvetannfrø: små hvite dotter med en svak glorie
    g.globalCompositeOperation = 'source-over';
    for (const p of this.seeds) {
      const k = p.age / p.life;
      const a = Math.min(1, k * 4) * Math.min(1, (1 - k) * 4) * 0.75;
      const x = p.u * W;
      const y = p.v * H;
      const r = 0.0026 * W * p.size;
      g.globalAlpha = a * 0.5;
      g.strokeStyle = '#fffaf0';
      g.lineWidth = Math.max(0.6, r * 0.18);
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + t * 0.4 + p.seed;
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(ang) * r, y + Math.sin(ang) * r);
      }
      g.stroke();
      g.globalAlpha = a;
      g.fillStyle = '#fffaf0';
      g.beginPath();
      g.arc(x, y, Math.max(0.8, r * 0.22), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
}

let instance: MenuArt | null = null;

/** Det felles nøkkelbildet (laget av lasteskjermen, brukt videre av menyen). */
export function menuArt(): MenuArt | null {
  if (!instance) {
    const root = document.getElementById('menu-art');
    if (root) instance = new MenuArt(root);
  }
  return instance;
}

// Startes så tidlig som mulig, så ildfluene lever mens spillet laster
menuArt();
