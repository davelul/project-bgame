/**
 * En eggsekk fra The Spider: en hvit silkeball med små, lysende unger inni.
 * Den rister mer og mer, og klekkes etter noen sekunder til en flokk små
 * edderkopper, hvis du ikke skyter den i stykker først.
 *
 * Kinematisk legeme: den flyr i en bue dit hun kaster den, og ligger så stille.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GROUP, groups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { arc } from './kingMath';
import { Monster, type MonsterWorld } from './Monster';
import { SPIDER_BOSS } from './spiderBossMath';

const R = 0.62;
const sacGeo = new THREE.IcosahedronGeometry(1, 2);
const strandGeo = new THREE.TorusGeometry(1, 0.035, 4, 18);
const youngGeo = new THREE.IcosahedronGeometry(1, 0);

export class EggSac extends Monster {
  readonly kind = 'egg' as const;
  readonly radius = R;
  readonly linger = 0.25;
  readonly collider: RAPIER.Collider;
  /** Klekkes: lag små edderkopper her (settes av Monsters). */
  onHatch?: (x: number, y: number, z: number) => void;
  /** Har klekket (fjernes uten å telle som drept). */
  hatched = false;

  private readonly pivot = new THREE.Group();
  private readonly sac: THREE.Mesh;
  private readonly young: THREE.Mesh[] = [];
  private readonly glow: THREE.MeshStandardMaterial;
  private x: number;
  private z: number;
  private readonly fromX: number;
  private readonly fromY: number;
  private readonly fromZ: number;
  private flightT = 0;
  private landed = false;
  private age = 0;
  private wob = 0;

  constructor(
    physics: PhysicsWorld,
    from: THREE.Vector3,
    to: { x: number; z: number },
    private readonly flight: number,
    private readonly ground: number,
    rng: () => number,
  ) {
    const Ra = physics.rapier;
    const body = physics.world.createRigidBody(Ra.RigidBodyDesc.kinematicPositionBased().setTranslation(from.x, from.y, from.z));
    super(body, SPIDER_BOSS.eggHp, { notice: 200, giveUp: 400, reach: 0 });
    this.collider = physics.world.createCollider(Ra.ColliderDesc.ball(R).setCollisionGroups(groups(GROUP.MONSTER, 0xffff & ~GROUP.PLAYER)), body);
    this.fromX = from.x;
    this.fromY = from.y;
    this.fromZ = from.z;
    this.x = to.x;
    this.z = to.z;

    const silk = new THREE.MeshStandardMaterial({ color: '#efe9f7', roughness: 0.85, flatShading: true, emissive: '#b8a9d6', emissiveIntensity: 0.12 });
    silk.userData.glow = 0.12;
    this.materials.push(silk);
    this.sac = new THREE.Mesh(sacGeo, silk);
    this.sac.scale.set(R, R * 1.15, R);
    this.sac.castShadow = true;
    this.pivot.add(this.sac);
    // Silketråder viklet rundt
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(strandGeo, silk);
      s.scale.setScalar(R * 1.01);
      s.rotation.set(Math.PI / 2 + (i - 1) * 0.55, i * 1.1, 0);
      this.pivot.add(s);
    }
    // Ungene: lysende grønne prikker som skimter gjennom
    this.glow = new THREE.MeshStandardMaterial({ color: '#8dff9a', emissive: '#5dff7a', emissiveIntensity: 0.9, roughness: 0.4, flatShading: true });
    this.glow.userData.glow = 0.9;
    this.materials.push(this.glow);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(youngGeo, this.glow);
      const a = rng() * Math.PI * 2;
      const u = rng() * 2 - 1;
      const rr = R * 0.92;
      m.position.set(Math.cos(a) * Math.sqrt(1 - u * u) * rr, u * rr * 1.1, Math.sin(a) * Math.sqrt(1 - u * u) * rr);
      m.scale.setScalar(0.08 + rng() * 0.04);
      this.young.push(m);
      this.pivot.add(m);
    }
    this.root.add(this.pivot);
    this.root.name = 'egg-sac';
    physics.link(body, this.root);
  }

  /** Hvor langt det er igjen til den klekkes (0–1). */
  get ripeness(): number {
    return Math.min(1, this.age / SPIDER_BOSS.eggHatch);
  }

  protected barHeight(): number {
    return R * 1.2 + 0.4;
  }

  protected onHurt(): void {
    this.wob = 1;
  }

  protected think(dt: number, w: MonsterWorld): void {
    if (!this.landed) {
      this.flightT += dt;
      const k = Math.min(1, this.flightT / this.flight);
      const x = this.fromX + (this.x - this.fromX) * k;
      const z = this.fromZ + (this.z - this.fromZ) * k;
      const y = this.fromY + (this.ground + R * 1.1 - this.fromY) * k + arc(this.flightT, this.flight, 3.5);
      this.body.setNextKinematicTranslation({ x, y, z });
      if (k >= 1) {
        this.landed = true;
        this.wob = 1;
        for (let i = 0; i < 10; i++) {
          const a = w.rng() * Math.PI * 2;
          w.dust.spawn({ x, y: this.ground + 0.1, z, vx: Math.cos(a) * 2.5, vy: 1 + w.rng() * 1.5, vz: Math.sin(a) * 2.5, color: new THREE.Color('#d8cfe6'), life: 0.6, size: 0.18, gravity: 6 });
        }
      }
      return;
    }
    this.age += dt;
    if (this.age >= SPIDER_BOSS.eggHatch && !this.dead) {
      // Klekkes: sekken revner, og ut kommer ungene
      this.hatched = true;
      this.onHatch?.(this.x, this.ground, this.z);
      for (let i = 0; i < 18; i++) {
        const a = w.rng() * Math.PI * 2;
        const s = 1.5 + w.rng() * 3;
        w.goo.spawn({ x: this.x, y: this.ground + R, z: this.z, vx: Math.cos(a) * s, vy: 2 + w.rng() * 3, vz: Math.sin(a) * s, color: new THREE.Color(i % 3 ? '#efe9f7' : '#8dff9a'), life: 0.7, size: 0.14, gravity: 12 });
      }
      this.hp = 0;
      this.dead = true;
      this.handled = true;
    }
  }

  update(dt: number, camera: THREE.Camera): void {
    super.update(dt, camera);
    const k = this.ripeness;
    this.wob = Math.max(0, this.wob - dt * 3);
    // Rister mer og mer jo nærmere den er å klekkes
    const t = this.age;
    const shake = this.landed ? (0.02 + k * k * 0.12) * Math.sin(t * (8 + k * 30)) + this.wob * 0.15 * Math.sin(t * 40) : 0;
    this.pivot.rotation.set(shake, this.flightT * (this.landed ? 0 : 6), shake * 0.7);
    const pulse = 1 + Math.sin(t * (3 + k * 12)) * 0.03 * (1 + k * 2);
    this.pivot.scale.setScalar(this.dead ? Math.max(0.01, 1 - this.deadT * 4) : pulse);
    this.glow.emissiveIntensity = 0.6 + k * 1.4 + Math.max(0, Math.sin(t * (4 + k * 14))) * 0.5 * k;
    for (const m of this.young) m.visible = !this.dead;
  }

}
