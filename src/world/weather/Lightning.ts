/**
 * Lyn i stormen. Av og til lyser hele himmelen opp bak skyene; andre ganger
 * slår en takkete lynstråle ned, helst i høye trær. Nedslaget tenner ild,
 * dytter ting og kan skade deg, og tordenen kommer etter glimtet.
 *
 * Lyset (`flashLight`) finnes hele tiden og står på 0 når det ikke lyner:
 * antallet lys i scenen må aldri endres mens spillet kjører.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/random';
import type { Particles } from '../../fx/Particles';
import { boltPath, LIGHTNING, nextStrikeWait, pickStrike, thunderDelay, type Point3, type StrikeCandidate } from './lightningMath';

const BOLT = new THREE.Color('#eef3ff');
const GLOW = new THREE.Color('#9fb4ff');
const SPARK = ['#ffffff', '#d8e2ff', '#a9bcff'].map((c) => new THREE.Color(c));

/** Blinkene i et lyn: på, nesten av, på igjen, og så borte. */
function flicker(t: number): number {
  if (t < 0) return 0;
  if (t < 0.07) return 1;
  if (t < 0.11) return 0.25;
  if (t < 0.2) return 0.9;
  if (t < 0.24) return 0.35;
  return Math.max(0, 0.75 * (1 - (t - 0.24) / (LIGHTNING.life - 0.24)));
}

export class Lightning {
  readonly group = new THREE.Group();
  /** Hvor sterkt det lyser akkurat nå (0–1). Himmel og lys leser dette. */
  flash = 0;
  /** Lynet slo ned: `tree` er indeksen til treet det traff, eller -1. */
  onStrike?: (point: THREE.Vector3, tree: number) => void;
  /** Tordenen: `dist` = avstand fra magikeren (m). */
  onThunder?: (point: THREE.Vector3, dist: number, delay: number) => void;
  private readonly bolt: THREE.Mesh;
  private readonly glow: THREE.Mesh;
  private readonly boltMat: THREE.MeshBasicMaterial;
  private readonly glowMat: THREE.MeshBasicMaterial;
  private readonly flashLight = new THREE.PointLight('#c9d6ff', 0, 90, 1.4);
  private wait = Infinity;
  private age = Infinity;
  /** Lyn bak skyene (ingen stråle): bare himmelen lyser. */
  private sheet = false;
  private sheetPower = 1;

  constructor(
    private readonly rng: Rng,
    private readonly sparks: Particles,
  ) {
    this.boltMat = new THREE.MeshBasicMaterial({ color: BOLT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    this.glowMat = new THREE.MeshBasicMaterial({ color: GLOW, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), this.boltMat);
    this.glow = new THREE.Mesh(new THREE.BufferGeometry(), this.glowMat);
    for (const m of [this.bolt, this.glow]) {
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = 6;
    }
    this.bolt.name = 'lightning';
    this.group.add(this.bolt, this.glow, this.flashLight);
  }

  /**
   * Hvert bilde. `storm` = hvor mye storm det er (0–1). `candidates` gir
   * toppen av trærne lynet kan slå ned i (spørres bare når det lyner).
   */
  update(
    dt: number,
    storm: number,
    player: Point3,
    candidates: () => { list: StrikeCandidate[]; index: number[] },
    groundAt: (x: number, z: number) => number,
  ): void {
    // Nytt lyn?
    if (this.wait === Infinity || storm < LIGHTNING.threshold) this.wait = nextStrikeWait(this.rng, storm);
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = nextStrikeWait(this.rng, storm);
      if (this.rng() < 0.3) this.sheetFlash(player);
      else {
        const c = candidates();
        const s = pickStrike(this.rng, player, c.list, groundAt);
        this.strike(new THREE.Vector3(s.x, s.y, s.z), s.tree >= 0 ? c.index[s.tree] : -1, player);
      }
    }

    // Blinkene
    this.age += dt;
    const f = flicker(this.age);
    if (this.sheet) {
      this.flash = f * 0.55 * this.sheetPower;
      this.flashLight.intensity = 0;
      this.bolt.visible = this.glow.visible = false;
    } else {
      this.flash = f;
      const on = f > 0.3;
      this.bolt.visible = this.glow.visible = this.age < LIGHTNING.life && on;
      this.boltMat.opacity = Math.min(1, f * 1.2);
      this.glowMat.opacity = 0.35 * f;
      this.flashLight.intensity = f * 900;
    }
    if (this.age >= LIGHTNING.life) {
      this.flash = 0;
      this.flashLight.intensity = 0;
      this.bolt.visible = this.glow.visible = false;
    }
  }

  /** Himmelen lyser opp bak skyene, og det rumler langt unna. */
  private sheetFlash(player: Point3): void {
    this.sheet = true;
    this.sheetPower = 0.5 + this.rng() * 0.5;
    this.age = 0;
    const a = this.rng() * Math.PI * 2;
    const dist = 150 + this.rng() * 250;
    const p = new THREE.Vector3(player.x + Math.cos(a) * dist, 60, player.z + Math.sin(a) * dist);
    this.onThunder?.(p, dist, thunderDelay(dist));
  }

  /** Lynet slår ned i `point`. Brukes også av testene. */
  strike(point: THREE.Vector3, tree: number, player: Point3): void {
    this.sheet = false;
    this.age = 0;
    const top = {
      x: point.x + (this.rng() - 0.5) * 16,
      y: point.y + LIGHTNING.height,
      z: point.z + (this.rng() - 0.5) * 16,
    };
    const main = boltPath(this.rng, top, point, 22);
    const paths = [main];
    // Noen grener som deler seg fra hovedstrålen
    const branches = 2 + Math.floor(this.rng() * 3);
    for (let b = 0; b < branches; b++) {
      const i = 3 + Math.floor(this.rng() * (main.length - 9));
      const from = main[i];
      const len = 6 + this.rng() * 12;
      const to = {
        x: from.x + (this.rng() - 0.5) * len * 1.4,
        y: from.y - len * (0.6 + this.rng() * 0.4),
        z: from.z + (this.rng() - 0.5) * len * 1.4,
      };
      paths.push(boltPath(this.rng, from, to, 6, 1.4));
    }
    this.setGeometry(this.bolt, paths, [0.22, 0.09]);
    this.setGeometry(this.glow, paths, [0.8, 0.35]);
    this.flashLight.position.set(point.x, point.y + 6, point.z);

    // Gnister der det slår ned
    for (let k = 0; k < 40; k++) {
      const a = this.rng() * Math.PI * 2;
      const up = this.rng();
      const sp = 3 + this.rng() * 9;
      this.sparks.spawn({
        x: point.x,
        y: point.y + 0.2,
        z: point.z,
        vx: Math.cos(a) * sp * (1 - up * 0.5),
        vy: up * sp,
        vz: Math.sin(a) * sp * (1 - up * 0.5),
        color: SPARK[k % SPARK.length],
        life: 0.3 + this.rng() * 0.5,
        size: 0.1 + this.rng() * 0.1,
        gravity: 12,
        drag: 1.5,
      });
    }

    const dist = Math.hypot(point.x - player.x, point.y - player.y, point.z - player.z);
    this.onStrike?.(point, tree);
    this.onThunder?.(point, dist, thunderDelay(dist));
  }

  /** Bygger lynstrålen av tynne, kantete rør (hovedstrålen tykkest). */
  private setGeometry(mesh: THREE.Mesh, paths: Point3[][], radius: [number, number]): void {
    const parts: THREE.BufferGeometry[] = [];
    paths.forEach((pts, i) => {
      const curve = new THREE.CurvePath<THREE.Vector3>();
      for (let k = 1; k < pts.length; k++) {
        curve.add(new THREE.LineCurve3(new THREE.Vector3(pts[k - 1].x, pts[k - 1].y, pts[k - 1].z), new THREE.Vector3(pts[k].x, pts[k].y, pts[k].z)));
      }
      parts.push(new THREE.TubeGeometry(curve, (pts.length - 1) * 2, i === 0 ? radius[0] : radius[1], 4, false));
    });
    const merged = mergeTubes(parts);
    for (const p of parts) p.dispose();
    mesh.geometry.dispose();
    mesh.geometry = merged;
  }
}

/** Slår sammen rørene til én geometri (bare posisjoner, de tegnes i én farge). */
function mergeTubes(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let count = 0;
  const flat = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    count += g.getAttribute('position').count;
    return g;
  });
  const pos = new Float32Array(count * 3);
  let o = 0;
  for (const g of flat) {
    const a = g.getAttribute('position').array as Float32Array;
    pos.set(a, o);
    o += a.length;
    if (!parts.includes(g)) g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return out;
}
