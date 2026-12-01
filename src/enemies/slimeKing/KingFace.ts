/**
 * Fjeset til Slimkongen er tegnet rett på geléen: øyne, munn, tenner og
 * øyenbryn er flate, malte former som legges på overflaten og følger med når
 * kroppen klemmes og strekkes. Formene tegnes på nytt hver frame ut fra noen
 * få tall (hvor åpne øynene er, hvor sint han er, hvor mye han gaper …), så
 * han kan skifte uttrykk mykt.
 */
import * as THREE from 'three';
import { bellRadius, deformable, type JellyUniforms } from './jelly';

/** Uttrykket akkurat nå. Alle tall er 0–1 om ikke annet står. */
export interface FaceState {
  /** Øynene: 1 = åpne, 0 = lukket. Over 1 = store og overrasket. */
  eyeOpen: number;
  /** Lukkede, glade øyne (buer). */
  happy: number;
  /** Sinte øyelokk og øyenbryn. */
  angry: number;
  /** Sur: halvlukkede, flate øyelokk. */
  sulk: number;
  /** Kniper øynene sammen (når han blåser opp kinnene). */
  squint: number;
  /** Munnen: halve bredden, hvor langt den åpner seg opp og ned, og hvor mye munnvikene peker opp (negativt = sur). */
  mouthW: number;
  mouthUp: number;
  mouthDown: number;
  mouthCurve: number;
  /** Skarpe tenner. */
  teeth: number;
  /** Slimstrenger mellom leppene. */
  strings: number;
  /** 0 = grønn, 1 = rød. */
  rage: number;
}

export function restFace(): FaceState {
  return { eyeOpen: 1, happy: 0, angry: 0, sulk: 0, squint: 0, mouthW: 0.34, mouthUp: 0.004, mouthDown: 0.024, mouthCurve: 0.13, teeth: 0, strings: 0, rage: 0 };
}

const MAX_VERTS = 3600;
const EYE_X = 0.37;
const EYE_Y = 0.99;
const MOUTH_Y = 0.63;

const c = (hex: string) => new THREE.Color(hex);
const INK = [c('#1b4428'), c('#3a0d10')];
const EYE = [c('#17301f'), c('#2a0a0c')];
const IRIS = [c('#2c6a40'), c('#8a2a22')];
const MOUTH = [c('#3d1230'), c('#2a0812')];
const TONGUE = [c('#ee7f8c'), c('#e0606a')];
const STRING = [c('#c6f7a6'), c('#ffb6a6')];
const WRINKLE = [c('#2f8a45'), c('#a8261f')];
const WHITE = c('#ffffff');
const TOOTH = c('#fff7e2');
const tmp = new THREE.Color();

export class KingFace {
  readonly mesh: THREE.Mesh;
  private readonly pos = new Float32Array(MAX_VERTS * 3);
  private readonly col = new Float32Array(MAX_VERTS * 4);
  private n = 0;
  private layer = 0;
  private rage = 0;
  private readonly size: number;

  /** `size` gjør fjeset større i forhold til kroppen (de små kongene har større øyne). */
  constructor(u: JellyUniforms, size = 1) {
    this.size = size;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 4);
    const mat = deformable(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), u, 'face');
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.renderOrder = 3;
    this.mesh.name = 'king-face';
  }

  private readonly inkC = new THREE.Color();
  private readonly wrC = new THREE.Color();
  private readonly pts: number[] = [];

  /** Fargen for uttrykket nå (grønn eller rød konge). Gjelder til neste kall. */
  private ink(pair: THREE.Color[], to = tmp): THREE.Color {
    return to.copy(pair[0]!).lerp(pair[1]!, this.rage);
  }

  /** Et punkt i fjeset (x bortover, y oppover, i kongemål) lagt på overflaten av kroppen. */
  private put(x: number, y: number, color: THREE.Color, alpha: number): void {
    if (this.n >= MAX_VERTS) return;
    const r = bellRadius(y) + 0.006 + this.layer * 0.0015;
    const a = x / Math.max(0.3, bellRadius(y));
    const o = this.n * 3;
    this.pos[o] = Math.sin(a) * r;
    this.pos[o + 1] = y;
    this.pos[o + 2] = Math.cos(a) * r;
    const q = this.n * 4;
    this.col[q] = color.r;
    this.col[q + 1] = color.g;
    this.col[q + 2] = color.b;
    this.col[q + 3] = alpha;
    this.n++;
  }

  private tri(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, color: THREE.Color, alpha = 1): void {
    // Alltid samme vei rundt, så fjeset bare synes forfra
    const flip = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1) < 0;
    this.put(x1, y1, color, alpha);
    if (flip) this.put(x3, y3, color, alpha);
    this.put(x2, y2, color, alpha);
    if (!flip) this.put(x3, y3, color, alpha);
  }

  /**
   * En oval, eventuelt kuttet av et øyelokk oppe (`top`) og nede (`bottom`):
   * linjer gitt som høyde og helning, i ovalens egne mål (−1 til 1).
   */
  private oval(cx: number, cy: number, rx: number, ry: number, color: THREE.Color, top?: [number, number], bottom?: [number, number], alpha = 1): void {
    const N = 22;
    const col = color;
    let px = 0;
    let py = 0;
    const lo = bottom ? Math.max(-1, bottom[0]) : -1;
    const hi = top ? Math.min(1, top[0]) : 1;
    const my = cy + ry * Math.min(hi, Math.max(lo, 0)) * 0.5;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const ux = Math.cos(a);
      // Lokkene klipper ovalen, men aldri forbi den andre kanten
      const arc = Math.sqrt(Math.max(0, 1 - ux * ux));
      let hi = top ? Math.min(arc, top[0] + top[1] * ux) : arc;
      let lo = bottom ? Math.max(-arc, bottom[0] + bottom[1] * ux) : -arc;
      hi = Math.max(hi, -arc);
      lo = Math.min(lo, arc);
      if (hi < lo) hi = lo = (hi + lo) / 2;
      const uy = Math.sin(a) >= 0 ? hi : lo;
      const x = cx + ux * rx;
      const y = cy + uy * ry;
      if (i > 0) this.tri(cx, my, px, py, x, y, col, alpha);
      px = x;
      py = y;
    }
    this.layer++;
  }

  /** Et penselstrøk gjennom punktene (x, y, x, y …), tykkest på midten. */
  private stroke(pts: number[], width: number, color: THREE.Color, taper = 0.55): void {
    const col = color;
    const n = pts.length / 2;
    let ax = 0;
    let ay = 0;
    let bx = 0;
    let by = 0;
    for (let i = 0; i < n; i++) {
      const x = pts[i * 2]!;
      const y = pts[i * 2 + 1]!;
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      let dx = pts[i1 * 2]! - pts[i0 * 2]!;
      let dy = pts[i1 * 2 + 1]! - pts[i0 * 2 + 1]!;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const k = i / (n - 1);
      const w = width * 0.5 * (1 - taper + taper * Math.sin(k * Math.PI));
      const cx1 = x - dy * w;
      const cy1 = y + dx * w;
      const cx2 = x + dy * w;
      const cy2 = y - dx * w;
      if (i > 0) {
        this.tri(ax, ay, bx, by, cx1, cy1, col);
        this.tri(bx, by, cx2, cy2, cx1, cy1, col);
      }
      ax = cx1;
      ay = cy1;
      bx = cx2;
      by = cy2;
    }
    this.layer++;
  }

  /** Tegner fjeset på nytt. */
  draw(f: FaceState): void {
    this.n = 0;
    this.layer = 0;
    this.rage = Math.min(1, Math.max(0, f.rage));
    const z = this.size;
    const ink = this.ink(INK, this.inkC);
    const wr = this.ink(WRINKLE, this.wrC);

    // --- Øynene ---
    const open = Math.max(0, f.eyeOpen) * (1 - f.happy);
    const big = 1 + Math.max(0, f.eyeOpen - 1) * 0.5;
    const rx = 0.105 * z * big;
    const ry = 0.138 * z * big;
    for (const side of [-1, 1]) {
      const ex = side * EYE_X * z;
      const ey = EYE_Y;
      if (open > 0.14) {
        // Øyelokkene: blunking ovenfra, sinte lokk som skrår ned mot midten, sure flate lokk, og kniping nedenfra
        let lid = -0.9 + 1.9 * Math.min(1, open) + 0.2;
        let slope = 0;
        if (f.angry > 0.01) {
          lid = Math.min(lid, 1.1 - f.angry * 0.5);
          slope = side * f.angry * 0.5;
        }
        if (f.sulk > 0.01) lid = Math.min(lid, 1.1 - f.sulk * 0.95);
        const top: [number, number] = [lid, slope];
        const bottom: [number, number] = [-1.1 + f.squint * 0.75 + f.angry * 0.25, 0];
        this.oval(ex, ey, rx + 0.008, ry + 0.008, ink, [top[0] + 0.06, slope], [bottom[0] - 0.06, 0]);
        this.oval(ex, ey, rx, ry, this.ink(EYE), top, bottom);
        // Lysere farge nederst i øyet, og to hvite glimt
        this.oval(ex, ey - ry * 0.5, rx * 0.7, ry * 0.4, this.ink(IRIS), [Math.min(1, (lid * ry + ry * 0.5) / (ry * 0.4)), slope], [Math.max(-1, (bottom[0] * ry + ry * 0.5) / (ry * 0.4)), 0], 0.8);
        if (lid > 0.55) this.oval(ex - rx * 0.3, ey + ry * 0.36, rx * 0.36, ry * 0.3, WHITE, [(lid * ry - ry * 0.36) / (ry * 0.3), slope]);
        if (bottom[0] < -0.45) this.oval(ex + rx * 0.36, ey - ry * 0.3, rx * 0.15, ry * 0.13, WHITE);
        // Øyenbryn: tykke og sinte, eller tunge og sure
        const brow = Math.max(f.angry, f.sulk * 0.8);
        if (brow > 0.05) {
          // Brynet ligger langs øyelokket
          const by = ey + ry * (lid + 0.2);
          const w = rx * 1.4;
          const rise = slope * ry * 1.4;
          const pts = this.pts;
          pts.length = 0;
          pts.push(ex - w, by - rise, ex, by + 0.008, ex + w, by + rise);
          this.stroke(pts, 0.075 * z * brow, ink, 0.3);
        }
      } else if (f.happy > 0.4) {
        // Glade, lukkede øyne: en bue
        const pts = this.pts;
        pts.length = 0;
        for (let i = 0; i <= 10; i++) {
          const k = i / 10 - 0.5;
          pts.push(ex + k * rx * 2.1, ey - ry * 0.25 + (0.25 - k * k) * ry * 1.5);
        }
        this.stroke(pts, 0.042 * z, ink);
      } else {
        // Blunk
        const pts = this.pts;
        pts.length = 0;
        for (let i = 0; i <= 8; i++) {
          const k = i / 8 - 0.5;
          pts.push(ex + k * rx * 2, ey - ry * 0.1 - (0.25 - k * k) * ry * 0.7);
        }
        this.stroke(pts, 0.04 * z, ink);
      }
      // Smilerynke under øyet
      if (f.angry < 0.5 && f.sulk < 0.5) {
        const pts = this.pts;
        pts.length = 0;
        for (let i = 0; i <= 6; i++) {
          const k = i / 6 - 0.5;
          pts.push(ex + side * rx * 0.4 + k * rx * 1.5, ey - ry * 1.3 - (0.25 - k * k) * ry * 0.45);
        }
        this.stroke(pts, 0.016 * z, wr, 0.8);
      }
    }

    // --- Munnen ---
    const w = f.mouthW * z;
    const up = f.mouthUp * z;
    const down = f.mouthDown * z;
    const N = 26;
    const line = (s: number) => MOUTH_Y + f.mouthCurve * z * (s * s - 0.35);
    const lens = (s: number) => Math.pow(Math.max(0, 1 - s * s), 0.6);
    const upper = (s: number, grow = 0) => line(s) + (up + grow) * lens(s);
    const lower = (s: number, grow = 0) => line(s) - (down + grow) * lens(s);
    const fill = (grow: number, color: THREE.Color) => {
      const col = color;
      const ww = w + grow;
      for (let i = 0; i < N; i++) {
        const s0 = (i / N) * 2 - 1;
        const s1 = ((i + 1) / N) * 2 - 1;
        this.tri(ww * s0, lower(s0, grow), ww * s1, lower(s1, grow), ww * s0, upper(s0, grow), col);
        this.tri(ww * s1, lower(s1, grow), ww * s1, upper(s1, grow), ww * s0, upper(s0, grow), col);
      }
      this.layer++;
    };
    const gape = up + down;
    fill(0.009 * z, ink);
    if (gape > 0.09 * z) {
      fill(0, this.ink(MOUTH));
      // Tunga nederst i gapet
      const col = this.ink(TONGUE);
      const T = 12;
      for (let i = 0; i < T; i++) {
        const s0 = ((i / T) * 2 - 1) * 0.68;
        const s1 = (((i + 1) / T) * 2 - 1) * 0.68;
        const top = (s: number) => lower(s) + gape * 0.5 * Math.sqrt(Math.max(0, 1 - (s / 0.68) ** 2));
        this.tri(w * s0, lower(s0), w * s1, lower(s1), w * s0, top(s0), col);
        this.tri(w * s1, lower(s1), w * s1, top(s1), w * s0, top(s0), col);
      }
      this.layer++;
      // Slimstrenger mellom leppene
      if (f.strings > 0.05) {
        const col2 = this.ink(STRING);
        for (const s of [-0.55, -0.18, 0.22, 0.58]) {
          const x = w * s;
          const y0 = lower(s);
          const y1 = upper(s);
          const ym = (y0 + y1) / 2 - gape * 0.04;
          const wide = 0.026 * z * f.strings;
          const thin = wide * 0.22;
          const sag = w * 0.03 * (s > 0 ? 1 : -1);
          this.tri(x - wide, y1, x + wide, y1, x + sag - thin, ym, col2);
          this.tri(x + wide, y1, x + sag + thin, ym, x + sag - thin, ym, col2);
          this.tri(x - wide, y0, x + sag - thin, ym, x + wide, y0, col2);
          this.tri(x + wide, y0, x + sag - thin, ym, x + sag + thin, ym, col2);
        }
        this.layer++;
      }
      // Tenner: en rad oppe og en nede som griper i hverandre
      if (f.teeth > 0.05) {
        const th = Math.min(gape * 0.56, 0.16 * z) * f.teeth;
        const U = 8;
        for (let i = 0; i < U; i++) {
          const s0 = ((i / U) * 2 - 1) * 0.9;
          const s1 = (((i + 1) / U) * 2 - 1) * 0.9;
          const sm = (s0 + s1) / 2;
          this.tri(w * s0, upper(s0), w * s1, upper(s1), w * sm, upper(sm) - th * lens(sm * 0.8), TOOTH);
        }
        for (let i = 0; i < U - 1; i++) {
          const s0 = (((i + 0.5) / U) * 2 - 1) * 0.9;
          const s1 = (((i + 1.5) / U) * 2 - 1) * 0.9;
          const sm = (s0 + s1) / 2;
          this.tri(w * s0, lower(s0), w * s1, lower(s1), w * sm, lower(sm) + th * lens(sm * 0.8), TOOTH);
        }
        this.layer++;
      }
    }

    const g = this.mesh.geometry;
    g.setDrawRange(0, this.n);
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('color').needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
