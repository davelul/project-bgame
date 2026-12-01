/**
 * Gullkrona til Slimkongen: en myk, utsvingt ring med fem høye tagger som
 * bøyer seg utover, gullkuler ytterst og edelstener i innfatning rundt båndet.
 * Brukes også som trofé.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addOutline } from '../../world/painted/outline';
import { paintedMaterial, solidPaint, type PaintPalette } from '../../world/painted/paint';

const GOLD: PaintPalette = { shadow: '#9c6615', mid: '#e0a92b', light: '#ffdc6b', highlight: '#fff6c2' };
const GEMS = ['#e63946', '#3a86ff', '#2ec4b6'];
const BAND = 0.44;

/** Hvor høy krona er rundt omkring: fem høye tagger og fem små imellom. */
function topAt(ang: number): number {
  const f = ((ang / (Math.PI * 2)) * 5) % 1;
  const d = Math.abs(f - 0.5) * 2;
  const tall = Math.pow(Math.max(0, 1 - d / 0.44), 1.2) * 0.92;
  const small = Math.pow(Math.max(0, 1 - (1 - d) / 0.3), 1.15) * 0.34;
  return BAND + Math.max(tall, small);
}

/** Radien i høyden `y`: svinger utover oppover. */
function flare(y: number): number {
  return 0.95 + 0.07 * y + 0.11 * y * y;
}

function shell(): THREE.BufferGeometry {
  const SEG = 160;
  const UP = 8;
  const THICK = 0.075;
  const pos: number[] = [];
  // Rundt veggen: opp utsiden, over kanten og ned innsiden
  const ROWS = UP * 2 + 2;
  for (let j = 0; j < ROWS; j++) {
    const inner = j > UP;
    const v = inner ? 1 - (j - UP - 1) / UP : j / UP;
    for (let s = 0; s < SEG; s++) {
      const ang = (s / SEG) * Math.PI * 2;
      const y = v * topAt(ang);
      const r = flare(y) - (inner ? THICK : 0);
      pos.push(Math.sin(ang) * r, y, Math.cos(ang) * r);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < ROWS; j++) {
    const jn = (j + 1) % ROWS;
    for (let s = 0; s < SEG; s++) {
      const n = (s + 1) % SEG;
      index.push(j * SEG + s, j * SEG + n, jn * SEG + s, j * SEG + n, jn * SEG + n, jn * SEG + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  return g;
}

/** Gullkrone med fem tagger og edelstener rundt båndet. Én enhet i radius. */
export function buildCrown(): THREE.Group {
  const crown = new THREE.Group();
  crown.name = 'crown';
  const gold: THREE.BufferGeometry[] = [shell()];
  // Vulst nederst og en tynn perlekant øverst på båndet
  gold.push(plain(new THREE.TorusGeometry(flare(0) - 0.02, 0.085, 10, 48).rotateX(Math.PI / 2)).translate(0, 0.03, 0));
  gold.push(plain(new THREE.TorusGeometry(flare(BAND) - 0.02, 0.045, 8, 48).rotateX(Math.PI / 2)).translate(0, BAND, 0));
  const gems: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, hex: string) => {
    const col = new THREE.Color(hex);
    const n = g.getAttribute('position').count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const place = (g: THREE.BufferGeometry, ang: number, y: number, out = 0) => {
    const r = flare(y) + out;
    // Lener seg bakover langs veggen
    g.rotateX(-0.18 - y * 0.2);
    g.rotateY(ang);
    g.translate(Math.sin(ang) * r, y, Math.cos(ang) * r);
    return g;
  };
  for (let i = 0; i < 5; i++) {
    const tall = ((i + 0.5) / 5) * Math.PI * 2;
    const low = (i / 5) * Math.PI * 2;
    // Gullkule ytterst på hver tagg
    const tip = topAt(tall);
    gold.push(plain(new THREE.SphereGeometry(0.105, 14, 10)).translate(Math.sin(tall) * (flare(tip) - 0.04), tip + 0.04, Math.cos(tall) * (flare(tip) - 0.04)));
    // Stor stein i innfatning under hver høye tagg, og en liten oppe på taggen
    gems.push(place(paint(plain(new THREE.SphereGeometry(1, 14, 10)).scale(0.105, 0.14, 0.06), GEMS[i % 3]!), tall, 0.23, 0.0));
    gold.push(place(plain(new THREE.TorusGeometry(1, 0.2, 6, 20)).scale(0.115, 0.15, 0.06), tall, 0.23, -0.01));
    gems.push(place(paint(plain(new THREE.SphereGeometry(1, 10, 8)).scale(0.05, 0.075, 0.035), GEMS[(i + 1) % 3]!), tall, 0.78, -0.02));
    // Små steiner imellom
    gems.push(place(paint(plain(new THREE.SphereGeometry(1, 10, 8)).scale(0.06, 0.06, 0.04), GEMS[(i + 2) % 3]!), low, 0.22, 0.0));
    gems.push(place(paint(plain(new THREE.SphereGeometry(1, 8, 6)).scale(0.04, 0.04, 0.03), GEMS[i % 3]!), low + Math.PI / 10, 0.2, 0.0));
    gems.push(place(paint(plain(new THREE.SphereGeometry(1, 8, 6)).scale(0.04, 0.04, 0.03), GEMS[(i + 1) % 3]!), low - Math.PI / 10, 0.2, 0.0));
  }
  const goldMat = paintedMaterial({ palette: GOLD, local: true, wrap: 0.5, soft: 0.05, shade: 0.5, gloss: 0.9, rim: 0.25 }, { emissive: '#ffb020', emissiveIntensity: 0.06 });
  const band = addOutline(new THREE.Mesh(mergeGeometries(gold.map((g) => (g.index ? g.toNonIndexed() : g))), goldMat), 0.028, '#4a3210');
  band.castShadow = true;
  const stones = new THREE.Mesh(mergeGeometries(gems.map((g) => g.toNonIndexed())), solidPaint('#ffffff', { gloss: 1, shade: 0.6, wrap: 0.6 }, { vertexColors: true }));
  crown.add(band, stones);
  return crown;
}
