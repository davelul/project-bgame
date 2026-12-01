/**
 * En eggsekk fra The Spider: en hvit silkeball med små, lysende unger inni.
 * Den rister mer og mer, og klekkes etter noen sekunder til en flokk små
 * edderkopper, hvis du ikke skyter den i stykker først.
 *
 * Kinematisk legeme: den flyr i en bue dit hun kaster den, og ligger så stille.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addOutline } from '../world/painted/outline';
import { solidPaint } from '../world/painted/paint';
import { GROUP, groups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { arc } from './kingMath';
import { Monster, type MonsterWorld } from './Monster';
import { SPIDER_BOSS } from './spiderBossMath';

const R = 0.62;
const youngGeo = new THREE.SphereGeometry(1, 8, 6);

/** Sekken: en avrundet pære (smalest øverst), med fire–fem skrå, ujevne silkebånd rundt. Én enhet i radius. */
function sacGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pear = (y: number) => {
    // Bredden i høyden y (−1 nederst, 1,25 øverst)
    const t = (y + 1) / 2.25;
    return Math.sin(Math.PI * Math.min(1, t) ** 0.72) ** 0.8 * (1 - 0.28 * t) + 0.02;
  };
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const y = -1 + (i / 14) * 2.25;
    profile.push(new THREE.Vector2(i === 0 || i === 14 ? 0.001 : pear(y), y));
  }
  const body = new THREE.LatheGeometry(profile, 18);
  body.computeVertexNormals();
  parts.push(body.toNonIndexed());
  for (let i = 0; i < 5; i++) {
    const tilt = (i % 2 ? 1 : -1) * (0.22 + (i % 3) * 0.1);
    const y0 = -0.62 + i * 0.36;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 24; k++) {
      const a = (k / 24) * Math.PI * 2 + i * 1.3;
      const y = y0 + Math.sin(a) * tilt;
      const r = pear(y) + 0.02;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const band = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 32, 0.04 + (i % 2) * 0.018, 5, true);
    parts.push(band.toNonIndexed());
  }
  for (const g of parts) g.deleteAttribute('uv');
  return mergeGeometries(parts)!;
}
let sacGeo: THREE.BufferGeometry | null = null;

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
  private readonly glow: THREE.MeshLambertMaterial;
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

    // Lys, lavendelhvit silke med myk kontur
    const silk = solidPaint('#efe9f7', { wrap: 0.7, shade: 0.66, rim: 0.35, soft: 0.1 }, { emissive: '#b8a9d6', emissiveIntensity: 0.12 });
    silk.userData.glow = 0.12;
    this.materials.push(silk);
    sacGeo ??= sacGeometry();
    this.sac = addOutline(new THREE.Mesh(sacGeo, silk), 0.035, '#6f6690');
    this.sac.scale.set(R, R * 0.92, R);
    this.sac.position.y = -R * 0.12;
    this.sac.castShadow = true;
    this.pivot.add(this.sac);
    // Ungene: en klynge små, limegrønne øyeprikker som lyser gjennom silken
    this.glow = solidPaint('#a8ff6a', { wrap: 0.9, shade: 0.9 }, { emissive: '#7dff4a', emissiveIntensity: 0.9 });
    this.glow.userData.glow = 0.9;
    this.materials.push(this.glow);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(youngGeo, this.glow);
      // Samlet i to–tre klynger på forsiden og sidene
      const a = Math.floor(i / 3) * 2.2 + (rng() - 0.5) * 0.7 + 0.4;
      const y = (rng() - 0.5) * 0.7 - 0.15;
      const rr = R * (0.94 - 0.2 * Math.abs(y));
      m.position.set(Math.cos(a) * rr, y * R, Math.sin(a) * rr);
      m.scale.setScalar(0.05 + rng() * 0.035);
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
