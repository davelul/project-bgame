/**
 * Det alle monstre har felles: liv, et fysikklegeme magien kan dytte, en
 * livsmåler som vises når de blir truffet, et rødt blink når de tar skade,
 * og valget mellom å vandre, jage og angripe.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Rng } from '../core/random';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Particles } from '../fx/Particles';
import { decideMode, MONSTERS, type MonsterMode, type Senses, type Vec3 } from './monsterMath';

export type MonsterKind = 'slime';

/** Det et monster trenger fra resten av spillet hvert steg. */
export interface MonsterWorld {
  physics: PhysicsWorld;
  rng: Rng;
  /** Føttene til magikeren. */
  player: THREE.Vector3;
  playerAlive: boolean;
  groundAt(x: number, z: number): number;
  /** Brenner det i gresset her? */
  burningAt(x: number, z: number): boolean;
  /** Gjør skade på magikeren fra `from`. */
  hurtPlayer(amount: number, from: THREE.Vector3): void;
  /** Dytter magikeren bort (m/s). */
  knockPlayer(x: number, z: number): void;
  goo: Particles;
}

const BAR_W = 1.1;

export abstract class Monster {
  abstract readonly kind: MonsterKind;
  /** Ytterste del av kroppen (m), for treff og smell. */
  abstract readonly radius: number;
  readonly root = new THREE.Group();
  hp: number;
  dead = false;
  mode: MonsterMode = 'wander';
  protected attackT = 0;
  protected flashT = 0;
  protected barT = 0;
  protected readonly materials: THREE.MeshStandardMaterial[] = [];
  private readonly bar = new THREE.Group();
  private readonly barFill: THREE.Mesh;

  constructor(
    readonly body: RAPIER.RigidBody,
    readonly maxHp: number,
    protected readonly senses: Senses,
  ) {
    this.hp = maxHp;
    // Livsmåleren over hodet
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(BAR_W + 0.1, 0.22), new THREE.MeshBasicMaterial({ color: '#2a1f2e', transparent: true, opacity: 0.75, depthWrite: false }));
    this.barFill = new THREE.Mesh(new THREE.PlaneGeometry(BAR_W, 0.13), new THREE.MeshBasicMaterial({ color: '#ff5f6d', transparent: true, depthWrite: false }));
    this.barFill.position.z = 0.005;
    // Bakgrunnen først, så fyllet oppå
    bg.renderOrder = 8;
    this.barFill.renderOrder = 9;
    this.bar.add(bg, this.barFill);
    this.bar.visible = false;
    this.bar.renderOrder = 8;
    this.root.add(this.bar);
  }

  /** Midten av kroppen i verden. */
  centre(): Vec3 {
    return this.body.translation();
  }

  /** Tar skade. Gir true hvis det døde av det. */
  damage(amount: number): boolean {
    if (this.dead || amount <= 0) return false;
    this.hp -= amount;
    this.flashT = 0.18;
    this.barT = 3;
    this.onHurt(amount);
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      return true;
    }
    return false;
  }

  /** Avstand fra kanten av monsteret til magikerens kropp. */
  protected distanceToPlayer(w: MonsterWorld): number {
    const c = this.centre();
    const p = w.player;
    // Magikerens kropp er en kapsel fra føttene og 1.8 m opp
    const py = Math.min(Math.max(c.y, p.y + 0.4), p.y + 1.4);
    return Math.max(0, Math.hypot(c.x - p.x, c.y - py, c.z - p.z) - this.radius - 0.4);
  }

  fixedUpdate(dt: number, w: MonsterWorld): void {
    if (this.dead) return;
    const c = this.centre();
    const dist = this.distanceToPlayer(w);
    this.mode = decideMode(this.mode, dist, this.senses, w.playerAlive);
    this.attackT -= dt;
    if (w.burningAt(c.x, c.z) && c.y - w.groundAt(c.x, c.z) < this.radius * 2 + 0.3) this.damage(MONSTERS.burn * dt);
    this.think(dt, w, dist);
  }

  /** Oppførselen til hver type monster. */
  protected abstract think(dt: number, w: MonsterWorld, dist: number): void;
  protected abstract onHurt(amount: number): void;

  update(dt: number, camera: THREE.Camera): void {
    this.flashT = Math.max(0, this.flashT - dt);
    const f = this.flashT / 0.18;
    for (const m of this.materials) m.emissiveIntensity = (m.userData.glow ?? 0) + f * 0.9;
    // Livsmåleren vender mot kameraet
    this.barT -= dt;
    this.bar.visible = this.barT > 0 && !this.dead;
    if (this.bar.visible) {
      this.bar.position.set(0, this.radius + 0.45, 0);
      camera.getWorldQuaternion(this.bar.quaternion);
      // Røttene roterer ikke (låst rotasjon), men pass på likevel
      this.bar.quaternion.premultiply(this.root.quaternion.clone().invert());
      const k = Math.max(0, this.hp / this.maxHp);
      this.barFill.scale.x = Math.max(0.001, k);
      this.barFill.position.x = -(BAR_W * (1 - k)) / 2;
    }
  }

  dispose(): void {
    for (const m of this.materials) m.dispose();
    this.bar.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    });
  }
}
