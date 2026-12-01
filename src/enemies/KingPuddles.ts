/**
 * Slimpølene Slimkongen etterlater når han lander. De blir liggende til hele
 * sjefen er slått, så jo lenger kampen varer, jo mer av bakken er dekket.
 * Står du i en pøl, går du tregere og tar litt skade hvert sekund.
 *
 * Alle pølene tegnes med én InstancedMesh, og hver pøl legges på skrå så
 * den følger bakken.
 */
import * as THREE from 'three';
import { solidPaint } from '../world/painted/paint';
import type { MonsterWorld } from './Monster';
import { KING } from './kingMath';

/**
 * En flat, blank klatt med ujevn, bølgete kant og en tykk, rund leppe ytterst,
 * så pølen synes over gresset. Alle pølene har samme form, men vris og
 * strekkes forskjellig.
 */
function blob(): THREE.BufferGeometry {
  const SEG = 40;
  const RINGS: [number, number][] = [[0, 1], [0.45, 1], [0.78, 0.92], [0.93, 0.62], [1, 0.12], [1.01, 0]];
  const pos: number[] = [];
  for (const [f, y] of RINGS) {
    for (let s = 0; s < SEG; s++) {
      const a = (s / SEG) * Math.PI * 2;
      const edge = 1 + 0.13 * Math.sin(a * 3 + 0.6) + 0.08 * Math.sin(a * 5 + 2.1) + 0.05 * Math.sin(a * 8 + 4);
      const r = f * (1 + (edge - 1) * f) * 0.86;
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < RINGS.length - 1; j++) {
    for (let s = 0; s < SEG; s++) {
      const n = (s + 1) % SEG;
      index.push(j * SEG + s, (j + 1) * SEG + s, j * SEG + n, j * SEG + n, (j + 1) * SEG + s, (j + 1) * SEG + n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal');
  for (let s = 0; s < SEG; s++) nrm.setXYZ(s, 0, 1, 0);
  return g;
}
const disc = blob();
const bubbleGeo = new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
const SLIME_TINT = new THREE.Color('#b4ee2e');
/** Hvor tykk pølen er på midten (m). */
const THICK = 0.2;
/** Bobler som stiger opp i pølene og sprekker. */
const BUBBLES = 48;

interface Puddle {
  x: number;
  z: number;
  r: number;
  t: number;
  /** Hvordan akkurat denne pølen er vridd og strukket. */
  yaw: number;
  oval: number;
}

export class KingPuddles {
  readonly mesh: THREE.InstancedMesh;
  private readonly bubbles: THREE.InstancedMesh;
  private readonly pops: { at: number; x: number; z: number; t: number; s: number }[] = [];
  private seed = 11;
  private readonly list: Puddle[] = [];
  private next = 0;
  private hurtT = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly spin = new THREE.Quaternion();
  private readonly n = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor() {
    // Malt og blank som slimet selv, med et svakt giftig skjær så de synes i skyggen
    const mat = solidPaint('#ffffff', { gloss: 1, wrap: 0.8, shade: 0.7, rim: 0.3 }, { emissive: '#4f8f18', emissiveIntensity: 0.35 });
    this.mesh = new THREE.InstancedMesh(disc, mat, KING.puddleMax);
    this.bubbles = new THREE.InstancedMesh(bubbleGeo, solidPaint('#e2ff8a', { gloss: 1, wrap: 0.8, shade: 0.8 }, { emissive: '#9fe02b', emissiveIntensity: 0.3 }), BUBBLES);
    this.bubbles.count = 0;
    this.bubbles.frustumCulled = false;
    this.bubbles.name = 'king-puddle-bubbles';
    this.mesh.add(this.bubbles);
    for (let i = 0; i < BUBBLES; i++) this.pops.push({ at: -1, x: 0, z: 0, t: i / BUBBLES, s: 0.1 });
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'king-puddles';
  }

  get count(): number {
    return this.list.length;
  }

  /** En ny pøl. Er det fullt, byttes den eldste ut. */
  add(x: number, z: number, r: number, color: THREE.Color, w: MonsterWorld): void {
    let i: number;
    if (this.list.length < KING.puddleMax) {
      i = this.list.length;
      this.list.push({ x, z, r, t: 0, yaw: this.rand() * 6.28, oval: 0.85 + this.rand() * 0.3 });
    } else {
      i = this.next;
      this.next = (this.next + 1) % KING.puddleMax;
      this.list[i] = { x, z, r, t: 0, yaw: this.rand() * 6.28, oval: 0.85 + this.rand() * 0.3 };
    }
    this.place(i, 0.05, w);
    // Klarere og mer gulgrønn enn gresset, så pølene synes godt
    this.mesh.setColorAt(i, this.color.copy(color).lerp(SLIME_TINT, 0.55));
    this.mesh.count = this.list.length;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** Legger pølen på skrå langs bakken, skalert `k` (0–1, de vokser fram). */
  private place(i: number, k: number, w: MonsterWorld): void {
    const p = this.list[i]!;
    const e = 0.6;
    const y = w.groundAt(p.x, p.z);
    // Bakkens helning der pølen ligger
    this.n.set(w.groundAt(p.x - e, p.z) - w.groundAt(p.x + e, p.z), 2 * e, w.groundAt(p.x, p.z - e) - w.groundAt(p.x, p.z + e)).normalize();
    this.q.setFromUnitVectors(this.up, this.n).multiply(this.spin.setFromAxisAngle(this.up, p.yaw));
    this.p.set(p.x, y - 0.02, p.z);
    this.s.set(p.r * k * p.oval, THICK * Math.min(1, k * 1.5), (p.r * k) / p.oval);
    this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Pølene vokser fram, og står du i en, går du tregere og tar skade. */
  step(dt: number, w: MonsterWorld): void {
    if (!this.list.length) return;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i]!;
      if (p.t >= 0.5) continue;
      p.t += dt;
      this.place(i, Math.min(1, 0.05 + p.t * 2), w);
    }
    this.bubble(dt, w);
    if (!w.playerAlive) return;
    const px = w.player.x;
    const pz = w.player.z;
    if (w.player.y - w.groundAt(px, pz) > 0.35) return; // i lufta
    let inside: Puddle | null = null;
    for (const p of this.list) {
      if (Math.hypot(px - p.x, pz - p.z) < p.r * 0.9) {
        inside = p;
        break;
      }
    }
    if (!inside) {
      this.hurtT = 0;
      return;
    }
    w.slowPlayer(KING.puddleSlow);
    // Skaden kommer i små porsjoner, ikke hver eneste frame
    this.hurtT += dt;
    if (this.hurtT >= 0.25) {
      w.hurtPlayer(KING.puddleDps * w.playerMaxHp * this.hurtT, this.from.set(inside.x, w.player.y, inside.z));
      this.hurtT = 0;
    }
  }

  /** Små bobler vokser opp i tilfeldige pøler og sprekker. */
  private bubble(dt: number, w: MonsterWorld): void {
    const n = Math.min(BUBBLES, this.list.length * 3);
    for (let i = 0; i < n; i++) {
      const b = this.pops[i]!;
      b.t += dt / 1.3;
      if (b.t >= 1 || b.at < 0 || b.at >= this.list.length) {
        b.t = b.at < 0 ? b.t % 1 : 0;
        b.at = Math.floor(this.rand() * this.list.length);
        const a = this.rand() * 6.28;
        const d = Math.sqrt(this.rand()) * 0.6;
        b.x = Math.sin(a) * d;
        b.z = Math.cos(a) * d;
        b.s = 0.07 + this.rand() * 0.1;
      }
      const p = this.list[b.at]!;
      const x = p.x + b.x * p.r;
      const z = p.z + b.z * p.r;
      // Vokser sakte, og sprekker brått
      const size = p.t < 0.5 ? 0 : b.s * (b.t < 0.85 ? Math.sin((b.t / 0.85) * Math.PI * 0.5) : (1 - b.t) / 0.15);
      this.s.set(size, size, size);
      this.p.set(x, w.groundAt(x, z) + THICK * 0.82, z);
      this.bubbles.setMatrixAt(i, this.m.compose(this.p, this.q.identity(), this.s));
    }
    this.bubbles.count = n;
    this.bubbles.instanceMatrix.needsUpdate = true;
  }

  /** Sjefen er slått (eller ny runde): pølene tørker bort. */
  clear(): void {
    this.list.length = 0;
    this.next = 0;
    this.mesh.count = 0;
    this.bubbles.count = 0;
  }
}
