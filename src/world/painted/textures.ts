import * as THREE from 'three';
import { createRng, range } from '../../core/random';

/**
 * Teksturene til den malte skogen. Alt tegnes i kode når spillet starter:
 * ingen bildefiler.
 */

/** Antall ulike bladklaser i arket (ATLAS × ATLAS ruter). */
export const LEAF_ATLAS = 2;
/** Størrelsen på hver rute i arket, i piksler. */
export const LEAF_CELL = 512;

/** Ett blad: spiss i begge ender, litt buet. */
function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, width: number, angle: number, shade: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-len / 2, 0);
  ctx.quadraticCurveTo(-len * 0.05, -width, len / 2, 0);
  ctx.quadraticCurveTo(len * 0.05, width * 0.8, -len / 2, 0);
  ctx.closePath();
  const v = Math.round(shade * 255);
  ctx.fillStyle = `rgb(${v},${v},${v})`;
  ctx.fill();
  ctx.restore();
}

/**
 * Et ark med bladklaser: mange små blader som til sammen blir en ujevn
 * «pensel-dott». Fargen kommer fra lyset (se paint.ts); her tegner vi bare
 * formen og hvor lyst hvert blad er.
 */
export function createLeafAtlas(seed = 7): THREE.DataTexture {
  const cell = LEAF_CELL;
  const size = cell * LEAF_ATLAS;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  // Et eget ark med bare omrisset av hver klase: en hel, myk flekk uten hull.
  // På avstand tegnes den i stedet for enkeltbladene, så løvet ikke flimrer.
  const blobCanvas = document.createElement('canvas');
  blobCanvas.width = blobCanvas.height = size;
  const blob = blobCanvas.getContext('2d')!;
  blob.fillStyle = '#fff';
  const rng = createRng(seed);

  for (let cy = 0; cy < LEAF_ATLAS; cy++) {
    for (let cx = 0; cx < LEAF_ATLAS; cx++) {
      const ox = cx * cell + cell / 2;
      const oy = cy * cell + cell / 2;
      // Klasen er satt sammen av noen overlappende klumper, så omrisset blir ujevnt
      const lumps: { x: number; y: number; r: number }[] = [{ x: 0, y: 0, r: cell * 0.27 }];
      const n = 3 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2;
        const d = cell * range(rng, 0.12, 0.24);
        lumps.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: cell * range(rng, 0.13, 0.2) });
      }
      // Mørke blader innerst først, lyse ytterst til slutt
      const leaves = 110;
      for (let i = 0; i < leaves; i++) {
        const t = i / leaves;
        const l = lumps[Math.floor(rng() * lumps.length)]!;
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * l.r;
        const x = l.x + Math.cos(a) * d;
        const y = l.y + Math.sin(a) * d;
        if (Math.hypot(x, y) > cell * 0.4) continue;
        const len = cell * range(rng, 0.1, 0.16);
        // Bladene peker stort sett utover og litt nedover, som på en grein
        const out = Math.atan2(y, x);
        const angle = out + range(rng, -1.0, 1.0);
        leaf(ctx, ox + x, oy + y, len, len * range(rng, 0.3, 0.44), angle, 0.3 + t * 0.5 + rng() * 0.2);
        blob.beginPath();
        blob.arc(ox + x, oy + y, len * 0.42, 0, Math.PI * 2);
        blob.fill();
      }
    }
  }
  // Rødt = hvor lyst bladet er, grønt = omrisset av klasen, alfa = bladene
  const a = ctx.getImageData(0, 0, size, size).data;
  const b = blob.getImageData(0, 0, size, size).data;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const alpha = a[i * 4 + 3]!;
    // Der det ikke er noe blad, brukes en mellomtone så kantene ikke blir mørke
    data[i * 4] = alpha > 0 ? a[i * 4]! : 150;
    data[i * 4 + 1] = b[i * 4 + 3]!;
    data[i * 4 + 3] = alpha;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Bark: lange, loddrette penselstrøk i lyse og mørke toner. Lysheten styrer
 * hvilken fargetone lyset velger, så barken ser malt ut.
 */
export function createBarkTexture(seed = 11): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rng = createRng(seed);
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = 'round';
  for (let i = 0; i < 420; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const len = range(rng, 30, 150);
    const v = Math.round(range(rng, 40, 225));
    ctx.strokeStyle = `rgba(${v},${v},${v},${range(rng, 0.25, 0.6)})`;
    ctx.lineWidth = range(rng, 2, 9);
    const drift = range(rng, -10, 10);
    // Tegnes tre ganger så strøkene går rundt kanten uten søm
    for (const dx of [-w, 0, w]) {
      for (const dy of [-h, 0, h]) {
        ctx.beginPath();
        ctx.moveTo(x + dx, y + dy);
        ctx.quadraticCurveTo(x + dx + drift, y + dy + len / 2, x + dx + drift * 0.4, y + dy + len);
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}
