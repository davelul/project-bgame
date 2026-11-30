/**
 * Slimpølene Slimkongen etterlater når han lander. De blir liggende til hele
 * sjefen er slått, så jo lenger kampen varer, jo mer av bakken er dekket.
 * Står du i en pøl, går du tregere og tar litt skade hvert sekund.
 *
 * Alle pølene tegnes med én InstancedMesh, og hver pøl legges på skrå så
 * den følger bakken.
 */
import * as THREE from 'three';
import type { MonsterWorld } from './Monster';
import { KING } from './kingMath';

/** En flat, blank kuppel (en halv kule klemt sammen), så pølen synes over gresset. */
const disc = new THREE.SphereGeometry(1, 20, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const SLIME_TINT = new THREE.Color('#d8ff3a');
/** Hvor tykk pølen er på midten (m). */
const THICK = 0.32;

interface Puddle {
  x: number;
  z: number;
  r: number;
  t: number;
}

export class KingPuddles {
  readonly mesh: THREE.InstancedMesh;
  private readonly list: Puddle[] = [];
  private next = 0;
  private hurtT = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly n = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly color = new THREE.Color();

  constructor() {
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.15,
      metalness: 0,
      transparent: true,
      opacity: 0.85,
      emissive: '#4a9a10',
      emissiveIntensity: 0.45,
      flatShading: true,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(disc, mat, KING.puddleMax);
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
      this.list.push({ x, z, r, t: 0 });
    } else {
      i = this.next;
      this.next = (this.next + 1) % KING.puddleMax;
      this.list[i] = { x, z, r, t: 0 };
    }
    this.place(i, 0.05, w);
    // Klarere og mer gulgrønn enn gresset, så pølene synes godt
    this.mesh.setColorAt(i, this.color.copy(color).lerp(SLIME_TINT, 0.55));
    this.mesh.count = this.list.length;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Legger pølen på skrå langs bakken, skalert `k` (0–1, de vokser fram). */
  private place(i: number, k: number, w: MonsterWorld): void {
    const p = this.list[i]!;
    const e = 0.6;
    const y = w.groundAt(p.x, p.z);
    // Bakkens helning der pølen ligger
    this.n.set(w.groundAt(p.x - e, p.z) - w.groundAt(p.x + e, p.z), 2 * e, w.groundAt(p.x, p.z - e) - w.groundAt(p.x, p.z + e)).normalize();
    this.q.setFromUnitVectors(this.up, this.n);
    this.p.set(p.x, y - 0.04, p.z);
    this.s.set(p.r * k, THICK * k, p.r * k);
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

  /** Sjefen er slått (eller ny runde): pølene tørker bort. */
  clear(): void {
    this.list.length = 0;
    this.next = 0;
    this.mesh.count = 0;
  }
}
