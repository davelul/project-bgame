import * as THREE from 'three';

import { createRng, range } from '../../core/random';

/**
 * Teksturene til lærlingen, tegnet i kode: ansiktet, den grove tunikaen med
 * snøring i halsen, runene på underarmene og hendene, og myke lysflekker.
 * Uten nettleser (i tester) finnes det ikke noe lerret: da gis `null`.
 */
export const SKIN = '#e6b089';
export const TUNIC = '#506b3c';

function canvas(w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  return g ? { c, g } : null;
}

function finish(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Ansiktet, sett rett forfra og tegnet for hånd: 1024 px dekker 24 × 24 cm
 * rundt midten av hodet. Rene, grønne øyne med mørk brun vippekant og hvitt
 * lysglimt, myke bryn, en svak neseskygge, rødme og en rolig munn.
 */
export function faceTexture(): THREE.Texture | null {
  const N = 1024;
  const k = canvas(N, N);
  if (!k) return null;
  const { c, g } = k;
  /** Piksler per meter: teksturen dekker 24 × 24 cm rundt midten av hodet. */
  const S = N / 0.24;
  const X = (m: number) => N / 2 + m * S;
  const Y = (m: number) => N / 2 - m * S;
  g.fillStyle = SKIN;
  g.fillRect(0, 0, N, N);

  const soft = (x: number, y: number, rx: number, ry: number, color: string, alpha: number) => {
    g.save();
    g.translate(X(x), Y(y));
    g.scale(rx * S, ry * S);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, `rgba(${color},${alpha})`);
    grad.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };

  // Myk skygge fra luggen i panna og under haka, og varm rødme i kinnene
  const shade = g.createLinearGradient(0, Y(0.085), 0, Y(0.04));
  shade.addColorStop(0, 'rgba(176,112,86,0.55)');
  shade.addColorStop(1, 'rgba(176,112,86,0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, N, Y(0.04));
  const jaw = g.createLinearGradient(0, Y(-0.092), 0, Y(-0.118));
  jaw.addColorStop(0, 'rgba(176,112,86,0)');
  jaw.addColorStop(1, 'rgba(176,112,86,0.5)');
  g.fillStyle = jaw;
  g.fillRect(0, Y(-0.092), N, N);
  for (const s of [-1, 1]) {
    soft(s * 0.043, -0.04, 0.023, 0.015, '232,120,98', 0.26);
    // Litt dybde rundt øyet
    soft(s * 0.031, -0.004, 0.024, 0.017, '190,128,100', 0.22);
  }

  g.lineCap = 'round';
  g.lineJoin = 'round';
  const u = S / 1000; // piksler per millimeter
  for (const s of [-1, 1]) {
    g.save();
    g.translate(X(s * 0.0325), Y(-0.012));
    // Speilvendt for det andre øyet; +x er ut mot tinningen
    g.scale(s * u * 1.16, u * 1.16);
    const w = 12.5;
    const h = 7.6;
    const shape = () => {
      g.beginPath();
      g.moveTo(-w, 1.6);
      g.bezierCurveTo(-w * 0.6, -h * 1.15, w * 0.45, -h * 1.25, w, -1.2);
      g.bezierCurveTo(w * 0.62, h * 0.95, -w * 0.45, h * 1.05, -w, 1.6);
      g.closePath();
    };
    shape();
    g.fillStyle = '#fbf6ee';
    g.fill();
    g.save();
    shape();
    g.clip();
    // Iris: klar grønn, mørkere øverst, lysere nederst, med mørk ring
    const iris = g.createLinearGradient(0, -7.4, 0, 7.4);
    iris.addColorStop(0, '#1d5a3a');
    iris.addColorStop(0.45, '#35934f');
    iris.addColorStop(1, '#8fdc7a');
    g.fillStyle = iris;
    g.beginPath();
    g.arc(-0.4, -0.4, 7.4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#143d2a';
    g.lineWidth = 1.1;
    g.stroke();
    g.fillStyle = '#0d1512';
    g.beginPath();
    g.arc(-0.4, -0.8, 3.3, 0, Math.PI * 2);
    g.fill();
    // Skyggen fra øyelokket
    g.fillStyle = 'rgba(70,50,60,0.28)';
    g.fillRect(-w, -h * 1.4, w * 2, h * 0.72);
    g.restore();
    // Hvitt lysglimt, alltid oppe til venstre på skjermen
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(s * -3.1 - 0.4, -3.6, 2.2, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(s * 2.6 - 0.4, 2.7, 0.95, 0, Math.PI * 2);
    g.fill();
    // Øvre vippekant: ren, mørk brun strek som blir tykkere utover og ender i en liten sving
    g.fillStyle = '#2b1a12';
    g.beginPath();
    g.moveTo(-w - 0.6, 2.0);
    g.bezierCurveTo(-w * 0.6, -h * 1.22, w * 0.45, -h * 1.38, w + 1.2, -1.6);
    g.lineTo(w + 3.4, -3.6);
    g.lineTo(w + 1.0, 0.6);
    g.bezierCurveTo(w * 0.45, -h * 0.98, -w * 0.55, -h * 0.9, -w - 0.6, 2.0);
    g.closePath();
    g.fill();
    // Tynn nedre kant og folden over øyelokket
    g.strokeStyle = 'rgba(120,72,54,0.7)';
    g.lineWidth = 0.75;
    g.beginPath();
    g.moveTo(-w * 0.45, h * 0.86);
    g.quadraticCurveTo(w * 0.2, h * 1.08, w * 0.82, h * 0.42);
    g.stroke();
    g.strokeStyle = 'rgba(140,86,64,0.55)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(-w * 0.75, -h * 1.05);
    g.quadraticCurveTo(0, -h * 1.75, w * 0.9, -h * 0.95);
    g.stroke();
    // Bryn: mykt, tykkest innerst, smalner utover
    g.fillStyle = '#4a2c1c';
    g.beginPath();
    g.moveTo(-w * 0.95, -14.6);
    g.bezierCurveTo(-w * 0.3, -18.6, w * 0.6, -18.4, w * 1.22, -13.6);
    g.bezierCurveTo(w * 0.6, -15.6, -w * 0.3, -14.6, -w * 0.9, -10.6);
    g.closePath();
    g.fill();
    g.restore();
  }

  // Nesa: bare en svak skygge langs den ene siden og under tippen
  g.save();
  g.translate(X(0), Y(-0.046));
  g.scale(u, u);
  g.strokeStyle = 'rgba(170,100,76,0.55)';
  g.lineWidth = 1.1;
  g.beginPath();
  g.moveTo(-2.6, 1.2);
  g.quadraticCurveTo(0, 3.0, 2.8, 1.0);
  g.stroke();
  g.strokeStyle = 'rgba(176,110,84,0.3)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(3.2, -20);
  g.quadraticCurveTo(4.6, -8, 4.4, -2.5);
  g.stroke();
  g.restore();
  soft(0, -0.039, 0.0045, 0.006, '255,226,200', 0.5);

  // Munnen: en rolig strek med et lite smil, og en anelse farge på leppene
  g.save();
  g.translate(X(0), Y(-0.0735));
  g.scale(u, u);
  g.fillStyle = 'rgba(206,112,96,0.18)';
  g.beginPath();
  g.moveTo(-9, 0);
  g.bezierCurveTo(-4, -2.6, 4, -2.6, 9, 0);
  g.bezierCurveTo(5, 4.2, -5, 4.2, -9, 0);
  g.fill();
  g.strokeStyle = '#7a3f30';
  g.lineWidth = 1.25;
  g.beginPath();
  g.moveTo(-10.5, -0.9);
  g.bezierCurveTo(-5, 1.5, 5, 1.5, 10.5, -0.9);
  g.stroke();
  g.strokeStyle = 'rgba(170,100,76,0.45)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(-4, 6.4);
  g.quadraticCurveTo(0, 7.6, 4, 6.4);
  g.stroke();
  g.restore();

  const t = finish(c);
  t.anisotropy = 8;
  return t;
}

/**
 * Tunikaen rundt overkroppen: grov vev, og foran (midt i bildet) en
 * V-åpning i halsen med snøring. Øverst er det hud (halsen).
 */
export function torsoTexture(): THREE.Texture | null {
  const k = canvas(512, 512);
  if (!k) return null;
  const { c, g } = k;
  const rng = createRng(77);
  g.fillStyle = TUNIC;
  g.fillRect(0, 0, 512, 512);
  // Grov vev: korte strøk på kryss og tvers, noen lysere, noen mørkere
  for (let i = 0; i < 2600; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const len = range(rng, 5, 16);
    g.strokeStyle = rng() < 0.5 ? `rgba(30,44,22,${range(rng, 0.08, 0.22)})` : `rgba(150,176,104,${range(rng, 0.06, 0.16)})`;
    g.lineWidth = range(rng, 1, 2.2);
    g.beginPath();
    g.moveTo(x, y);
    if (rng() < 0.5) g.lineTo(x + len, y + range(rng, -1, 1));
    else g.lineTo(x + range(rng, -1, 1), y + len);
    g.stroke();
  }
  // Slitte, mørkere felt
  for (let i = 0; i < 9; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = range(rng, 30, 70);
    const blot = g.createRadialGradient(x, y, 2, x, y, r);
    blot.addColorStop(0, 'rgba(34,48,26,0.22)');
    blot.addColorStop(1, 'rgba(34,48,26,0)');
    g.fillStyle = blot;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const V = (v: number) => (1 - v) * 512;
  // Halsen øverst
  g.fillStyle = SKIN;
  g.fillRect(256 - 52, 0, 104, V(0.955));
  // V-åpningen foran
  const cx = 256;
  const top = V(0.955);
  const apex = V(0.71);
  const half = 52;
  g.beginPath();
  g.moveTo(cx - half, top - 2);
  g.lineTo(cx + half, top - 2);
  g.lineTo(cx, apex);
  g.closePath();
  g.fill();
  const shade = g.createLinearGradient(0, top, 0, apex);
  shade.addColorStop(0, 'rgba(150,96,74,0.15)');
  shade.addColorStop(1, 'rgba(150,96,74,0.6)');
  g.fillStyle = shade;
  g.fill();
  // Kanten på kragen: brettet og sydd
  g.strokeStyle = '#35492a';
  g.lineWidth = 7;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - half, 0);
  g.lineTo(cx - half, top);
  g.lineTo(cx, apex);
  g.lineTo(cx + half, top);
  g.lineTo(cx + half, 0);
  g.stroke();
  g.strokeStyle = 'rgba(160,184,112,0.55)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(cx - half - 6, 0);
  g.lineTo(cx - half - 6, top + 5);
  g.lineTo(cx, apex + 12);
  g.lineTo(cx + half + 6, top + 5);
  g.lineTo(cx + half + 6, 0);
  g.stroke();
  // Snøringen: lærsnor i kryss gjennom små hull
  g.strokeStyle = '#3a2a1e';
  g.lineWidth = 3.5;
  const rows = 4;
  for (let i = 0; i < rows; i++) {
    const y0 = apex - 14 - i * 22;
    const y1 = y0 - 22;
    const w0 = ((apex - y0) / (apex - top)) * half + 7;
    const w1 = ((apex - y1) / (apex - top)) * half + 7;
    if (i < rows - 1) {
      g.beginPath();
      g.moveTo(cx - w0, y0);
      g.lineTo(cx + w1, y1);
      g.moveTo(cx + w0, y0);
      g.lineTo(cx - w1, y1);
      g.stroke();
    }
    g.fillStyle = '#1f150f';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(cx + s * w0, y0, 3.5, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Endene på snora henger ned
  g.beginPath();
  g.moveTo(cx - 9, apex - 12);
  g.quadraticCurveTo(cx - 14, apex + 18, cx - 8, apex + 40);
  g.moveTo(cx + 9, apex - 12);
  g.quadraticCurveTo(cx + 16, apex + 14, cx + 13, apex + 32);
  g.stroke();
  return finish(c);
}

/**
 * Runene: hvite, geometriske tegn på gjennomsiktig bunn. Venstre halvdel
 * går rundt underarmen, høyre halvdel ligger på håndbaken.
 */
export function runeTexture(): THREE.Texture | null {
  const k = canvas(512, 512);
  if (!k) return null;
  const { c, g } = k;
  g.strokeStyle = '#ffffff';
  g.fillStyle = '#ffffff';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 5;
  const line = (...p: number[]) => {
    g.beginPath();
    g.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
    g.stroke();
  };
  const dot = (x: number, y: number, r = 4) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  // --- Underarmen (0–256 px bred, går rundt armen; øverst = mot albuen)
  // Bånd ved håndleddet
  line(0, 478, 256, 478);
  line(0, 458, 256, 458);
  for (let x = 16; x < 256; x += 32) line(x, 462, x, 474);
  // Rad med trekanter
  for (let x = 0; x < 256; x += 64) {
    line(x, 440, x + 32, 388, x + 64, 440);
    line(x + 16, 440, x + 32, 414, x + 48, 440);
    dot(x + 32, 372);
  }
  line(0, 352, 256, 352);
  // Ruter og streker oppover armen
  for (let x = 0; x < 256; x += 128) {
    line(x + 64, 330, x + 96, 280, x + 64, 230, x + 32, 280, x + 64, 330);
    line(x + 64, 304, x + 80, 280, x + 64, 256, x + 48, 280, x + 64, 304);
    dot(x + 64, 280, 3.5);
    line(x, 300, x, 240);
    line(x - 14, 270, x + 14, 270);
    line(x + 128 - 14, 270, x + 128 + 14, 270);
    line(x + 64, 214, x + 64, 170);
    line(x + 44, 196, x + 64, 170, x + 84, 196);
    dot(x, 210, 3.5);
    dot(x, 330, 3.5);
  }
  line(0, 150, 256, 150);
  for (let x = 0; x < 256; x += 32) line(x, 150, x + 16, 126, x + 32, 150);
  for (let x = 16; x < 256; x += 64) {
    dot(x + 16, 104, 3.5);
    line(x + 16, 86, x + 16, 52);
  }

  // --- Håndbaken (256–512 px; øverst = håndleddet, nederst = knokene)
  const o = 256;
  line(o + 40, 30, o + 216, 30);
  line(o + 52, 52, o + 204, 52);
  for (let x = o + 64; x <= o + 192; x += 32) line(x, 34, x, 48);
  // Stor rute med en mindre inni
  line(o + 128, 84, o + 196, 200, o + 128, 316, o + 60, 200, o + 128, 84);
  line(o + 128, 136, o + 164, 200, o + 128, 264, o + 92, 200, o + 128, 136);
  dot(o + 128, 200, 7);
  line(o + 60, 200, o + 28, 200);
  line(o + 196, 200, o + 228, 200);
  // Linjer ut mot hver finger, med små tegn
  const fx = [o + 50, o + 102, o + 154, o + 206];
  for (let i = 0; i < 4; i++) {
    const x = fx[i]!;
    line(o + 128 + (x - o - 128) * 0.35, 316 + Math.abs(x - o - 128) * -0.5 + 40, x, 430);
    line(x - 14, 452, x, 430, x + 14, 452);
    dot(x, 476, 4.5);
    line(x, 492, x, 508);
  }
  const t = finish(c);
  t.anisotropy = 4;
  return t;
}

/** Myk, rund lysflekk til glød rundt hender, krystall og stav. */
export function glowTexture(): THREE.Texture | null {
  const k = canvas(128, 128);
  if (!k) return null;
  const { c, g } = k;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return finish(c);
}

/** Skarp firetakket stjerne: gnisten når han knipser. */
export function starTexture(): THREE.Texture | null {
  const k = canvas(128, 128);
  if (!k) return null;
  const { c, g } = k;
  g.translate(64, 64);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = i % 2 === 0 ? 62 : 7;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 4;
    const r = i % 2 === 0 ? 26 : 5;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  return finish(c);
}
