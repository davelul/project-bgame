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
 * Ansiktet, sett rett forfra: 512 px dekker 20 cm i bredden og 25 cm i
 * høyden rundt midten av hodet. Grønne øyne med et alvorlig, fokusert blikk.
 */
export function faceTexture(): THREE.Texture | null {
  const k = canvas(512, 512);
  if (!k) return null;
  const { c, g } = k;
  const X = (m: number) => 256 + (m / 0.2) * 512;
  const Y = (m: number) => 256 - (m / 0.25) * 512;
  g.fillStyle = SKIN;
  g.fillRect(0, 0, 512, 512);

  // Skyggen fra luggen i panna, og litt varme i kinnene
  const shade = g.createLinearGradient(0, Y(0.11), 0, Y(0.035));
  shade.addColorStop(0, 'rgba(150,96,74,0.75)');
  shade.addColorStop(1, 'rgba(150,96,74,0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 512, Y(0.03));
  for (const s of [-1, 1]) {
    const blush = g.createRadialGradient(X(s * 0.046), Y(-0.04), 2, X(s * 0.046), Y(-0.04), 46);
    blush.addColorStop(0, 'rgba(226,128,104,0.34)');
    blush.addColorStop(1, 'rgba(226,128,104,0)');
    g.fillStyle = blush;
    g.fillRect(0, 0, 512, 512);
  }
  // Skygge under kjeven og langs kinnbeina
  const jaw = g.createLinearGradient(0, Y(-0.085), 0, Y(-0.125));
  jaw.addColorStop(0, 'rgba(160,104,82,0)');
  jaw.addColorStop(1, 'rgba(160,104,82,0.6)');
  g.fillStyle = jaw;
  g.fillRect(0, Y(-0.085), 512, 512);

  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const s of [-1, 1]) {
    const ex = X(s * 0.0335);
    const ey = Y(-0.01);
    const w = 40;
    const h = 17.5;
    g.save();
    g.translate(ex, ey);
    g.scale(s, 1);
    // Øyet: mandelformet, litt smalere ytterst
    const almond = () => {
      g.beginPath();
      g.moveTo(-w, 3);
      g.bezierCurveTo(-w * 0.55, -h * 1.25, w * 0.45, -h * 1.3, w, -2);
      g.bezierCurveTo(w * 0.5, h * 0.95, -w * 0.5, h * 1.05, -w, 3);
      g.closePath();
    };
    almond();
    g.fillStyle = '#f7f1e8';
    g.fill();
    g.save();
    almond();
    g.clip();
    // Skygge fra øyelokket øverst i øyet
    g.fillStyle = 'rgba(96,74,84,0.3)';
    g.fillRect(-w, -h * 1.4, w * 2, h * 0.75);
    // Iris: grønn med mørk kant og lysere felt nederst
    const iris = g.createRadialGradient(-1, 3, 2, -1, 0, 19);
    iris.addColorStop(0, '#7fca6c');
    iris.addColorStop(0.5, '#3f8a4a');
    iris.addColorStop(0.88, '#1f5234');
    iris.addColorStop(1, '#17382a');
    g.fillStyle = iris;
    g.beginPath();
    g.arc(-1, -1, 19, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#10151a';
    g.beginPath();
    g.arc(-1, -1.5, 8.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(-7, -7, 4.3, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(5, 5, 2, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // Øvre øyelokk: kraftig, mørk strek med en liten sving ytterst
    g.strokeStyle = '#21140f';
    g.lineWidth = 9.5;
    g.beginPath();
    g.moveTo(-w - 1, 4);
    g.bezierCurveTo(-w * 0.55, -h * 1.3, w * 0.45, -h * 1.38, w + 4, -3);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(w + 3, -3);
    g.lineTo(w + 9, -8);
    g.stroke();
    // Nedre kant og folden over øyet
    g.strokeStyle = 'rgba(96,58,46,0.75)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-w * 0.55, h * 0.78);
    g.quadraticCurveTo(w * 0.1, h * 1.08, w * 0.8, h * 0.4);
    g.stroke();
    g.strokeStyle = 'rgba(122,74,58,0.6)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-w * 0.8, -h * 1.05);
    g.quadraticCurveTo(0, -h * 2.05, w * 0.95, -h * 1.0);
    g.stroke();
    // Øyenbryn: rett og bestemt, lavest inn mot nesa
    g.strokeStyle = '#2e1e15';
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(-w - 4, -h * 2.05);
    g.quadraticCurveTo(-4, -h * 3.05, w + 9, -h * 2.5);
    g.stroke();
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(w + 9, -h * 2.5);
    g.lineTo(w + 20, -h * 1.9);
    g.stroke();
    g.restore();
  }
  // Nese: en myk skygge på den ene siden og to små nesebor
  g.strokeStyle = 'rgba(150,92,70,0.7)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(X(0.007), Y(0.002));
  g.quadraticCurveTo(X(0.012), Y(-0.03), X(0.014), Y(-0.045));
  g.stroke();
  g.strokeStyle = 'rgba(112,62,48,0.85)';
  g.lineWidth = 3;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(X(s * 0.004), Y(-0.0525));
    g.quadraticCurveTo(X(s * 0.01), Y(-0.056), X(s * 0.014), Y(-0.05));
    g.stroke();
  }
  // Munn: en rolig, lukket strek med en liten skygge under leppa
  g.strokeStyle = '#6a3530';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(X(-0.021), Y(-0.0755));
  g.quadraticCurveTo(X(-0.008), Y(-0.0735), X(0), Y(-0.0755));
  g.quadraticCurveTo(X(0.008), Y(-0.0735), X(0.021), Y(-0.0755));
  g.stroke();
  g.strokeStyle = 'rgba(190,112,98,0.55)';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(X(-0.011), Y(-0.0815));
  g.quadraticCurveTo(X(0), Y(-0.0845), X(0.011), Y(-0.0815));
  g.stroke();
  g.strokeStyle = 'rgba(150,92,70,0.5)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(X(-0.009), Y(-0.091));
  g.quadraticCurveTo(X(0), Y(-0.0935), X(0.009), Y(-0.091));
  g.stroke();
  return finish(c);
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
  g.fillRect(0, 0, 512, V(0.955));
  // V-åpningen foran
  const cx = 256;
  const top = V(0.955);
  const apex = V(0.71);
  const half = 44;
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
  g.moveTo(0, top);
  g.lineTo(cx - half, top);
  g.lineTo(cx, apex);
  g.lineTo(cx + half, top);
  g.lineTo(512, top);
  g.stroke();
  g.strokeStyle = 'rgba(160,184,112,0.55)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, top + 7);
  g.lineTo(cx - half - 5, top + 7);
  g.lineTo(cx, apex + 12);
  g.lineTo(cx + half + 5, top + 7);
  g.lineTo(512, top + 7);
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
