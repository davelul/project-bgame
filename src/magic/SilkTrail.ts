/**
 * Silkesone (fra The Spider's Silk): når du sprinter legger du igjen lysende
 * silkesoner på bakken som bremser monstre som løper etter deg.
 */
import * as THREE from 'three';
import { tune } from '../balance/tune';

export const SILK_TRAIL = tune('talents', 'SILK_TRAIL', {
  /** Radius på hver silkesone (m). */
  radius: 2.2,
  /** Hvor lenge hver sone varer (s). */
  life: 3.6,
  /** Avstand du må sprinte før neste sone legges (m). */
  spacing: 1.5,
  /** Fart til monstre som går i silken (0.55 = 45% tregere). */
  slowFactor: 0.55,
  /** Flest soner på bakken samtidig. */
  maxZones: 16,
} as const);

interface Zone {
  x: number;
  z: number;
  age: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

function silkTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const cx = S / 2;
  const cy = S / 2;
  const grad = g.createRadialGradient(cx, cy, 4, cx, cy, S * 0.48);
  grad.addColorStop(0, 'rgba(215, 255, 248, 0.55)');
  grad.addColorStop(0.55, 'rgba(130, 240, 225, 0.35)');
  grad.addColorStop(1, 'rgba(110, 220, 210, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  // Edderkoppvev-tråder i silkesonen
  g.strokeStyle = 'rgba(240, 255, 252, 0.72)';
  g.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * S * 0.44, cy + Math.sin(a) * S * 0.44);
    g.stroke();
  }
  for (const r of [16, 32, 48]) {
    g.beginPath();
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SilkTrail {
  readonly group = new THREE.Group();
  private readonly zones: Zone[] = [];
  private readonly geo = new THREE.PlaneGeometry(SILK_TRAIL.radius * 2, SILK_TRAIL.radius * 2).rotateX(-Math.PI / 2);
  private readonly tex = silkTexture();
  private lastX = Infinity;
  private lastZ = Infinity;

  constructor() {
    this.group.name = 'silk-trail';
  }

  /** Legger en ny silkesone hvis spilleren har sprintet langt nok fra forrige. */
  drop(x: number, y: number, z: number): void {
    const d = Math.hypot(x - this.lastX, z - this.lastZ);
    if (d < SILK_TRAIL.spacing) return;
    this.lastX = x;
    this.lastZ = z;
    if (this.zones.length >= SILK_TRAIL.maxZones) this.remove(0);
    const mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      color: '#b8fff5',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.position.set(x, y + 0.05, z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.scale.setScalar(0.2);
    mesh.renderOrder = 2;
    this.group.add(mesh);
    this.zones.push({ x, z, age: 0, mesh, mat });
  }

  /** Fart-faktor for et monster på (x, z): 1 = vanlig, < 1 = bremset av silke. */
  slowAt(x: number, z: number): number {
    const r2 = SILK_TRAIL.radius * SILK_TRAIL.radius;
    for (let i = 0; i < this.zones.length; i++) {
      const z0 = this.zones[i]!;
      const dx = x - z0.x;
      const dz = z - z0.z;
      if (dx * dx + dz * dz <= r2) return SILK_TRAIL.slowFactor;
    }
    return 1;
  }

  update(dt: number): void {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]!;
      z.age += dt;
      if (z.age >= SILK_TRAIL.life) {
        this.remove(i);
        continue;
      }
      const grow = Math.min(1, z.age / 0.18);
      z.mesh.scale.setScalar(0.25 + 0.75 * (1 - (1 - grow) * (1 - grow)));
      const fade = Math.min(1, (SILK_TRAIL.life - z.age) / 0.9);
      z.mat.opacity = 0.85 * fade;
    }
  }

  clear(): void {
    while (this.zones.length) this.remove(0);
    this.lastX = Infinity;
    this.lastZ = Infinity;
  }

  private remove(i: number): void {
    const z = this.zones[i]!;
    this.group.remove(z.mesh);
    z.mat.dispose();
    this.zones.splice(i, 1);
  }
}
