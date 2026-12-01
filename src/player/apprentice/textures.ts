import * as THREE from 'three';

import { createRng, range } from '../../core/random';

/**
 * Teksturene til lærlingen, tegnet i kode: ansiktet, den grove tunikaen med
 * snøring i halsen, runene på underarmene og hendene, og myke lysflekker.
 * Uten nettleser (i tester) finnes det ikke noe lerret: da gis `null`.
 */
export const SKIN = '#f3bd92';
export const TUNIC = '#3e8448';
export const UNDERSHIRT = '#efe5cf';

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
 * Ansiktet, sett rett forfra og tegnet for hånd i Studio Ghibli-stil:
 * 1024 px dekker 24 × 24 cm rundt midten av hodet. Uttrykksfulle, bestemte
 * smaragdgrønne øyne med markert vippekant og klare lysglimt, selvsikre bryn,
 * ren neseskygge, varm kinnrødme og et lunt, selvsikkert smil.
 */
export function faceTexture(): THREE.Texture | null {
  const N = 1024;
  const k = canvas(N, N);
  if (!k) return null;
  const { c, g } = k;
  /** Piksler per meter: teksturen dekker 26 × 26 cm rundt midten av det 3D-skulpturerte hodet. */
  const S = N / 0.26;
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

  // Varm skygge fra luggen øverst i panna og myk skygge under haka/kjeven
  const shade = g.createLinearGradient(0, Y(0.098), 0, Y(0.032));
  shade.addColorStop(0, 'rgba(176,102,74,0.42)');
  shade.addColorStop(1, 'rgba(176,102,74,0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, N, Y(0.032));
  const jaw = g.createLinearGradient(0, Y(-0.094), 0, Y(-0.125));
  jaw.addColorStop(0, 'rgba(164,92,66,0)');
  jaw.addColorStop(1, 'rgba(164,92,66,0.48)');
  g.fillStyle = jaw;
  g.fillRect(0, Y(-0.094), N, N);

  // Frisk Ghibli-varme i kinnene, og subtil dybde i øyehulene
  for (const s of [-1, 1]) {
    soft(s * 0.048, -0.028, 0.024, 0.014, '232,110,88', 0.24);
    soft(s * 0.037, 0.008, 0.025, 0.014, '184,112,84', 0.16);
  }
  soft(0, -0.012, 0.006, 0.018, '255,238,218', 0.34);

  g.lineCap = 'round';
  g.lineJoin = 'round';
  const u = S / 1000; // piksler per millimeter

  for (const s of [-1, 1]) {
    g.save();
    g.translate(X(s * 0.037), Y(-0.001));
    // Speilvendt for det andre øyet; +x peker ut mot tinningen
    g.scale(s * u * 1.62, u * 1.62);
    const w = 13.0;
    const h = 8.4;

    // Selvsikker, bestemt Ghibli-øyeform
    const shape = () => {
      g.beginPath();
      g.moveTo(-w, 1.6);
      g.bezierCurveTo(-w * 0.56, -h * 1.08, w * 0.44, -h * 1.24, w * 1.02, -1.8);
      g.bezierCurveTo(w * 0.64, h * 0.9, -w * 0.48, h * 1.0, -w, 1.6);
      g.closePath();
    };
    shape();
    g.fillStyle = '#fffaf4';
    g.fill();

    g.save();
    shape();
    g.clip();
    g.fillStyle = 'rgba(122,128,152,0.24)';
    g.fillRect(-w * 1.1, -h * 1.4, w * 2.2, h * 0.62);

    // Iris: rik smaragdgrønn med dyp øvre kant og glødende lysgrønn bunn
    const ix = -0.45;
    const iy = -0.2;
    const ir = 8.0;
    const iris = g.createLinearGradient(0, iy - ir, 0, iy + ir);
    iris.addColorStop(0, '#0e3626');
    iris.addColorStop(0.32, '#1d6f40');
    iris.addColorStop(0.68, '#3ab058');
    iris.addColorStop(1, '#a6f47e');
    g.fillStyle = iris;
    g.beginPath();
    g.ellipse(ix, iy, ir * 0.95, ir * 1.03, 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = 'rgba(216,255,172,0.56)';
    g.beginPath();
    g.ellipse(ix, iy + 3.5, 4.5, 2.2, 0, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = '#0c261b';
    g.lineWidth = 1.3;
    g.beginPath();
    g.ellipse(ix, iy, ir * 0.95, ir * 1.03, 0, 0, Math.PI * 2);
    g.stroke();

    g.fillStyle = '#0a1210';
    g.beginPath();
    g.ellipse(ix, iy - 0.45, 3.35, 3.65, 0, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = 'rgba(22,18,32,0.36)';
    g.fillRect(-w, -h * 1.45, w * 2, h * 0.72);
    g.restore();

    // Klare hvite lysglimt
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.ellipse(s * -3.3 - 0.45, -3.5, 2.5, 2.05, s * -0.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.arc(s * 2.8 - 0.45, 2.9, 1.05, 0, Math.PI * 2);
    g.fill();

    // Markert øvre vippekant (forsterker 3D-vippekanten!)
    g.fillStyle = '#1d0e07';
    g.beginPath();
    g.moveTo(-w - 0.9, 2.1);
    g.bezierCurveTo(-w * 0.56, -h * 1.32, w * 0.44, -h * 1.48, w + 1.5, -2.2);
    g.lineTo(w + 3.8, -3.8);
    g.lineTo(w + 1.2, 0.7);
    g.bezierCurveTo(w * 0.44, -h * 0.92, -w * 0.54, -h * 0.8, -w - 0.9, 2.1);
    g.closePath();
    g.fill();

    // Ren nedre vippekant og øyelokksfold
    g.strokeStyle = 'rgba(72,36,22,0.85)';
    g.lineWidth = 1.05;
    g.beginPath();
    g.moveTo(-w * 0.35, h * 0.9);
    g.quadraticCurveTo(w * 0.25, h * 1.06, w * 0.92, h * 0.3);
    g.stroke();
    g.strokeStyle = 'rgba(128,70,48,0.7)';
    g.lineWidth = 0.85;
    g.beginPath();
    g.moveTo(-w * 0.72, -h * 1.12);
    g.quadraticCurveTo(0.4, -h * 1.78, w * 0.95, -h * 0.96);
    g.stroke();
    g.restore();
  }

  // Nesa: skarp skygge under den 3D-skulpturerte nesetippen (Y = -0.032) og små nesebor-aksenter
  g.save();
  g.translate(X(0), Y(-0.033));
  g.scale(u, u);
  g.fillStyle = 'rgba(168,90,62,0.44)';
  g.beginPath();
  g.moveTo(-5.5, 0.5);
  g.quadraticCurveTo(0, 5.2, 5.8, 0.5);
  g.quadraticCurveTo(0, 2.2, -5.5, 0.5);
  g.closePath();
  g.fill();
  g.strokeStyle = '#8b4932';
  g.lineWidth = 1.65;
  g.beginPath();
  g.moveTo(-3.4, 2.0);
  g.quadraticCurveTo(0, 4.4, 3.6, 1.8);
  g.stroke();
  g.restore();
  soft(0, -0.028, 0.0055, 0.0045, '255,240,224', 0.62);

  // Munnen (Y = -0.061): selvsikkert, varmt Ghibli-smil tilpasset de 3D-skulpturerte leppene
  g.save();
  g.translate(X(0), Y(-0.061));
  g.scale(u, u);
  g.fillStyle = 'rgba(206,104,84,0.25)';
  g.beginPath();
  g.moveTo(-13.5, 0.4);
  g.bezierCurveTo(-5, -3.2, 6, -3.4, 14.5, -1.6);
  g.bezierCurveTo(7, 5.4, -6, 5.6, -13.5, 0.4);
  g.fill();
  g.strokeStyle = '#5c281c';
  g.lineWidth = 1.95;
  g.beginPath();
  g.moveTo(-13.8, 0.6);
  g.bezierCurveTo(-5, 2.8, 6.2, 2.0, 15.6, -3.0);
  g.stroke();
  // Skygge i hakegropen under underleppa (framhever 3D-haka!)
  g.strokeStyle = 'rgba(154,82,58,0.62)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(-5.5, 9.5);
  g.quadraticCurveTo(0.5, 11.4, 6.2, 9.0);
  g.stroke();
  g.restore();

  const t = finish(c);
  t.anisotropy = 8;
  return t;
}

/**
 * Tunikaen rundt overkroppen: rik skoggrønn vev med varm kontrast, lys lin-kant
 * i V-åpningen og lærsnøring i halsen. Øverst er det hud (halsen).
 */
export function torsoTexture(): THREE.Texture | null {
  const k = canvas(512, 512);
  if (!k) return null;
  const { c, g } = k;
  const rng = createRng(77);
  g.fillStyle = TUNIC;
  g.fillRect(0, 0, 512, 512);
  // Levende håndvevd stoff: varme lysgrønne og dype skoggrønne tråder
  for (let i = 0; i < 2400; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const len = range(rng, 5, 15);
    g.strokeStyle = rng() < 0.5 ? `rgba(22,58,28,${range(rng, 0.08, 0.18)})` : `rgba(124,196,112,${range(rng, 0.07, 0.16)})`;
    g.lineWidth = range(rng, 1, 2.0);
    g.beginPath();
    g.moveTo(x, y);
    if (rng() < 0.5) g.lineTo(x + len, y + range(rng, -1, 1));
    else g.lineTo(x + range(rng, -1, 1), y + len);
    g.stroke();
  }
  // Myke fargenyanser for malt Ghibli-følelse
  for (let i = 0; i < 8; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = range(rng, 32, 74);
    const blot = g.createRadialGradient(x, y, 2, x, y, r);
    blot.addColorStop(0, rng() < 0.5 ? 'rgba(24,62,32,0.16)' : 'rgba(130,204,116,0.12)');
    blot.addColorStop(1, 'rgba(24,62,32,0)');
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
  shade.addColorStop(0, 'rgba(168,104,78,0.14)');
  shade.addColorStop(1, 'rgba(168,104,78,0.48)');
  g.fillStyle = shade;
  g.fill();

  // Lys kremfarget underskjorte-kant som titter fram langs V-halsen (som i concept art)
  g.strokeStyle = UNDERSHIRT;
  g.lineWidth = 8;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(cx - half + 4, 0);
  g.lineTo(cx - half + 4, top + 2);
  g.lineTo(cx, apex - 4);
  g.lineTo(cx + half - 4, top + 2);
  g.lineTo(cx + half - 4, 0);
  g.stroke();

  // Brettet og sydd mørk skoggrønn kragekant utenpå
  g.strokeStyle = '#204b28';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(cx - half - 2, 0);
  g.lineTo(cx - half - 2, top + 2);
  g.lineTo(cx, apex + 4);
  g.lineTo(cx + half + 2, top + 2);
  g.lineTo(cx + half + 2, 0);
  g.stroke();
  // Lys gyllen-grønn sømlinje langs kragen
  g.strokeStyle = 'rgba(210,230,155,0.65)';
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(cx - half - 9, 0);
  g.lineTo(cx - half - 9, top + 7);
  g.lineTo(cx, apex + 15);
  g.lineTo(cx + half + 9, top + 7);
  g.lineTo(cx + half + 9, 0);
  g.stroke();

  // Snøringen: varm lærsnor i kryss gjennom messingringer
  g.strokeStyle = '#4a2915';
  g.lineWidth = 3.8;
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
    g.fillStyle = '#c89b3c';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(cx + s * w0, y0, 4.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#24140b';
      g.beginPath();
      g.arc(cx + s * w0, y0, 2.0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#c89b3c';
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
