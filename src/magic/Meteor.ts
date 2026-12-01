/**
 * Meteoren: sikt på et sted og klikk, så kommer en glødende stein susende
 * ned fra himmelen på skrå. Der den treffer blir det et enormt smell som
 * river opp alt rundt seg og lager et krater i bakken (se main.ts og
 * Terrain.dig).
 *
 * Mens meteoren er valgt viser en ring på bakken hvor stort krateret blir.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { MeteorSounds } from '../audio/MeteorSounds';
import type { Particles } from '../fx/Particles';
import { PLAYER_GROUPS } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { CRATER } from '../world/crater';
import { METEOR, METEOR_EXPLOSION, meteorPath, type Explosion } from './blast';

const FLAME = ['#fff3b0', '#ffd25a', '#ff9a2e', '#ff6a1a', '#e8401c'].map((c) => new THREE.Color(c));
const EMBER = ['#ffcf5a', '#ff8a2a', '#ff5a1a'].map((c) => new THREE.Color(c));
const SMOKE = ['#3d3a3a', '#4a4543', '#5e5855'].map((c) => new THREE.Color(c));
const DIRT = ['#6b5236', '#7d6240', '#5a4530', '#8a7050'].map((c) => new THREE.Color(c));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const RING_SEGMENTS = 72;

interface Falling {
  start: THREE.Vector3;
  target: THREE.Vector3;
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  dir: THREE.Vector3;
  t: number;
}

interface Blast {
  ball: THREE.Mesh;
  wave: THREE.Mesh;
  age: number;
}

export class Meteor {
  /** Smellet (kan gjøres større og sterkere med oppgraderinger). */
  explosion: Explosion = { ...METEOR_EXPLOSION };
  readonly group = new THREE.Group();
  /** Kalles når meteoren treffer (skade, krater, ild). */
  onImpact?: (point: THREE.Vector3) => void;
  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  private falling: Falling | null = null;
  private readonly blasts: Blast[] = [];
  /** Der du sikter nå (eller null). */
  private aimPoint: THREE.Vector3 | null = null;
  private readonly aimRing: THREE.Mesh;
  private readonly targetRing: THREE.Mesh;
  /** Ring som krymper inn mot midten mens steinen faller (nedtelling). */
  private readonly countRing: THREE.Mesh;
  private readonly rock: THREE.Group;
  private readonly rockLight = new THREE.PointLight('#ff7a2a', 0, 40, 1.4);
  private readonly flashLight = new THREE.PointLight('#ffb060', 0, 70, 1.2);
  private readonly ballGeo = new THREE.IcosahedronGeometry(1, 2);
  private readonly waveGeo = new THREE.RingGeometry(0.8, 1, 64);
  private readonly ballMat = new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.85, depthWrite: false });
  private readonly waveMat = new THREE.MeshBasicMaterial({ color: '#ffb070', transparent: true, opacity: 0.7, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  private time = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly flames: Particles,
    private readonly smoke: Particles,
    private readonly dust: Particles,
    private readonly sounds: MeteorSounds,
    private readonly exclude: RAPIER.Collider,
    private readonly heightAt: (x: number, z: number) => number,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.group.name = 'meteor';
    this.aimRing = this.ring('#ff9a3c', 0.65);
    this.targetRing = this.ring('#ff4a1a', 0.85);
    this.countRing = this.ring('#ffd08a', 0.75);
    this.rock = this.makeRock();
    this.rock.visible = false;
    this.group.add(this.aimRing, this.targetRing, this.countRing, this.rock, this.rockLight, this.flashLight);
  }

  /** Er det en meteor i lufta? */
  get active(): boolean {
    return this.falling !== null;
  }

  /**
   * Sikter: finner stedet du peker på. `show` = vis ringen (meteoren er
   * valgt og spillet er i gang).
   */
  aim(from: THREE.Vector3, dir: THREE.Vector3, show: boolean): void {
    this.aimPoint = null;
    if (show) {
      this.ray.origin = { x: from.x, y: from.y, z: from.z };
      this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
      const hit = this.physics.world.castRay(this.ray, METEOR.range, true, undefined, PLAYER_GROUPS, this.exclude);
      if (hit) this.aimPoint = from.clone().addScaledVector(dir, hit.timeOfImpact);
    }
    const visible = !!this.aimPoint && !this.falling;
    this.aimRing.visible = visible;
    if (visible) this.placeRing(this.aimRing, this.aimPoint!, CRATER.radius, 0.9);
  }

  /** Kaller ned en meteor der du sikter. False hvis det ikke går nå. */
  call(player: THREE.Vector3): boolean {
    if (this.falling || !this.aimPoint) return false;
    const target = this.aimPoint.clone();
    // Kommer på skrå fra den andre siden, så du ser den komme mot deg
    const away = new THREE.Vector3(target.x - player.x, 0, target.z - player.z);
    if (away.lengthSq() < 1) away.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    away.normalize();
    const start = target.clone().addScaledVector(away, METEOR.side);
    start.y += METEOR.height;
    const dir = target.clone().sub(start).normalize();
    this.falling = { start, target, pos: start.clone(), prev: start.clone(), dir, t: 0 };
    this.rock.position.copy(start);
    this.rock.visible = true;
    this.sounds.call();
    this.sounds.start(start.x, start.y, start.z, METEOR.fall);
    return true;
  }

  /** Avbryter (f.eks. når verden startes på nytt). */
  cancel(): void {
    this.falling = null;
    this.rock.visible = false;
    this.sounds.stop();
  }

  fixedUpdate(dt: number): void {
    const f = this.falling;
    if (!f) return;
    f.prev.copy(f.pos);
    f.t += dt / METEOR.fall;
    const p = meteorPath(f.start, f.target, f.t);
    const next = new THREE.Vector3(p.x, p.y, p.z);
    // Treffer den noe på veien (et tak, en stein)?
    const seg = next.clone().sub(f.pos);
    const len = seg.length();
    if (len > 1e-4) {
      seg.divideScalar(len);
      this.ray.origin = { x: f.pos.x, y: f.pos.y, z: f.pos.z };
      this.ray.dir = { x: seg.x, y: seg.y, z: seg.z };
      const hit = this.physics.world.castRay(this.ray, len + METEOR.size * 0.5, true, undefined, undefined, this.exclude);
      if (hit) {
        this.impact(f.pos.clone().addScaledVector(seg, hit.timeOfImpact));
        return;
      }
    }
    f.pos.copy(next);
    if (f.t >= 1) this.impact(f.target.clone());
  }

  private impact(point: THREE.Vector3): void {
    this.falling = null;
    this.rock.visible = false;
    this.rockLight.intensity = 0;
    this.sounds.impact(point.x, point.y, point.z);
    this.onImpact?.(point);

    this.flashLight.position.set(point.x, point.y + 3, point.z);
    this.flashLight.intensity = 600;
    const ball = new THREE.Mesh(this.ballGeo, this.ballMat.clone());
    ball.position.copy(point);
    const wave = new THREE.Mesh(this.waveGeo, this.waveMat.clone());
    wave.position.set(point.x, point.y + 0.15, point.z);
    wave.rotation.x = -Math.PI / 2;
    this.group.add(ball, wave);
    this.blasts.push({ ball, wave, age: 0 });

    // Ildsky som velter opp
    for (let i = 0; i < 220; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.05, Math.random() - 0.5).normalize();
      const s = 3 + Math.random() * 10;
      this.flames.spawn({
        x: point.x + v.x * 0.6, y: point.y + v.y * 0.6, z: point.z + v.z * 0.6,
        vx: v.x * s, vy: v.y * s + 2, vz: v.z * s,
        color: pick(FLAME), life: 0.5 + Math.random() * 0.8, size: 0.6 + Math.random() * 1.1, gravity: -3, drag: 2.6,
      });
    }
    // Glør som spruter langt
    for (let i = 0; i < 90; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.3, Math.random() - 0.5).normalize().multiplyScalar(8 + Math.random() * 14);
      this.flames.spawn({
        x: point.x, y: point.y + 0.4, z: point.z, vx: v.x, vy: v.y, vz: v.z,
        color: pick(EMBER), life: 1 + Math.random() * 1.6, size: 0.08 + Math.random() * 0.08, gravity: 9, drag: 0.4,
      });
    }
    // Jord og stein som kastes opp og regner ned
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = 2 + Math.random() * 9;
      const up = 5 + Math.random() * 12;
      this.dust.spawn({
        x: point.x + Math.cos(a) * 0.8, y: point.y + 0.3, z: point.z + Math.sin(a) * 0.8,
        vx: Math.cos(a) * out, vy: up, vz: Math.sin(a) * out,
        color: pick(DIRT), life: 1.4 + Math.random() * 1.2, size: 0.18 + Math.random() * 0.3, gravity: 14, drag: 0.5,
      });
    }
    // Røyksopp og støv som ruller utover langs bakken
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 3;
      this.smoke.spawn({
        x: point.x + (Math.random() - 0.5) * 2, y: point.y + 0.5 + Math.random() * 3, z: point.z + (Math.random() - 0.5) * 2,
        vx: Math.cos(a) * s, vy: 2.5 + Math.random() * 4, vz: Math.sin(a) * s,
        color: pick(SMOKE), life: 3 + Math.random() * 3, size: 1.6 + Math.random() * 2.2, gravity: -0.5, drag: 1.1,
      });
    }
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 6 + Math.random() * 6;
      this.dust.spawn({
        x: point.x + Math.cos(a) * 2, y: point.y + 0.4, z: point.z + Math.sin(a) * 2,
        vx: Math.cos(a) * s, vy: 0.6 + Math.random(), vz: Math.sin(a) * s,
        color: pick(DIRT), life: 1.2 + Math.random(), size: 0.9 + Math.random() * 0.9, gravity: 0.5, drag: 2.2,
      });
    }
  }

  update(dt: number, alpha: number): void {
    this.time += dt;
    const f = this.falling;
    this.targetRing.visible = !!f;
    this.countRing.visible = !!f;
    if (f) {
      this.rock.position.lerpVectors(f.prev, f.pos, alpha);
      this.rock.rotation.x += dt * 3.1;
      this.rock.rotation.y += dt * 2.3;
      const glow = this.rock.children[1];
      glow.scale.setScalar(1 + Math.sin(this.time * 37) * 0.06);
      const at = this.rock.position;
      this.rockLight.position.copy(at);
      this.rockLight.intensity = 60 + Math.random() * 20;
      this.sounds.move(at.x, at.y, at.z);
      // Ildhale og røyk bak steinen
      for (let k = 0; k < 10; k++) {
        const r = METEOR.size * 0.8;
        this.flames.spawn({
          x: at.x + (Math.random() - 0.5) * r, y: at.y + (Math.random() - 0.5) * r, z: at.z + (Math.random() - 0.5) * r,
          vx: -f.dir.x * 6 + (Math.random() - 0.5) * 2, vy: -f.dir.y * 6 + Math.random() * 2, vz: -f.dir.z * 6 + (Math.random() - 0.5) * 2,
          color: pick(FLAME), life: 0.3 + Math.random() * 0.35, size: 0.6 + Math.random() * 0.6, gravity: -2, drag: 2,
        });
      }
      for (let k = 0; k < 3; k++) {
        this.smoke.spawn({
          x: at.x - f.dir.x * 1.5, y: at.y - f.dir.y * 1.5, z: at.z - f.dir.z * 1.5,
          vx: (Math.random() - 0.5) * 1.5, vy: 0.5 + Math.random(), vz: (Math.random() - 0.5) * 1.5,
          color: pick(SMOKE), life: 1.2 + Math.random() * 1.2, size: 1 + Math.random() * 1.2, gravity: -0.3, drag: 1.2,
        });
      }
      // Ringen pulserer, og den indre krymper inn mot midten
      const pulse = 0.55 + 0.35 * Math.abs(Math.sin(this.time * (6 + f.t * 14)));
      this.placeRing(this.targetRing, f.target, CRATER.radius, 0.86);
      (this.targetRing.material as THREE.MeshBasicMaterial).opacity = pulse;
      this.placeRing(this.countRing, f.target, Math.max(0.25, CRATER.radius * (1 - f.t)), 0.8);
    } else this.rockLight.intensity = 0;

    this.flashLight.intensity *= Math.exp(-dt * 3.2);
    if (this.flashLight.intensity < 0.05) this.flashLight.intensity = 0;

    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i];
      b.age += dt;
      const t = b.age / 1.1;
      const ballMat = b.ball.material as THREE.MeshBasicMaterial;
      const waveMat = b.wave.material as THREE.MeshBasicMaterial;
      const grow = 1 - Math.pow(1 - Math.min(1, t * 2), 3);
      b.ball.scale.set(1, 0.75, 1).multiplyScalar(0.5 + grow * this.explosion.radius * 0.5);
      ballMat.opacity = 0.85 * Math.max(0, 1 - t);
      ballMat.color.setRGB(1, Math.max(0.1, 0.6 - t * 0.5), Math.max(0, 0.2 - t * 0.2));
      b.wave.scale.setScalar(Math.max(0.01, this.explosion.radius * 1.8 * (1 - Math.pow(1 - Math.min(1, t * 1.3), 3))));
      waveMat.opacity = 0.75 * Math.max(0, 1 - t * 1.3);
      if (t >= 1) {
        this.group.remove(b.ball, b.wave);
        ballMat.dispose();
        waveMat.dispose();
        this.blasts.splice(i, 1);
      }
    }
  }

  /** En ring som ligger på bakken (følger terrenget). */
  private ring(color: string, opacity: number): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RING_SEGMENTS + 1) * 2 * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.visible = false;
    return mesh;
  }

  private placeRing(mesh: THREE.Mesh, c: THREE.Vector3, radius: number, inner: number): void {
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const width = Math.min(0.32, radius * (1 - inner));
    for (let i = 0; i <= RING_SEGMENTS; i++) {
      const a = (i / RING_SEGMENTS) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      for (let k = 0; k < 2; k++) {
        const r = k === 0 ? radius - width : radius;
        const x = c.x + ca * r;
        const z = c.z + sa * r;
        // På bakken, men aldri langt under der du sikter (taket på et hus)
        const y = Math.max(this.heightAt(x, z), c.y - 1.5) + 0.12;
        pos.setXYZ(i * 2 + k, x, y, z);
      }
    }
    pos.needsUpdate = true;
  }

  private makeRock(): THREE.Group {
    const geo = new THREE.IcosahedronGeometry(METEOR.size, 1);
    const pos = geo.getAttribute('position');
    // Ujevn stein: hvert hjørne flyttes litt (likt for like hjørner, så den henger sammen)
    const bump = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
      const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
      let k = bump.get(key);
      if (k === undefined) bump.set(key, (k = 0.8 + Math.random() * 0.35));
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
    }
    const colors: number[] = [];
    const dark = new THREE.Color('#3a2c26');
    const lava = new THREE.Color('#ff8a2a');
    for (let f = 0; f < pos.count / 3; f++) {
      const c = Math.random() < 0.22 ? lava : dark.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.06);
      for (let k = 0; k < 3; k++) colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const rock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, emissive: '#4a1a08' }));
    const glow = new THREE.Mesh(
      new THREE.IcosahedronGeometry(METEOR.size * 1.45, 1),
      new THREE.MeshBasicMaterial({ color: '#ff7a1f', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const g = new THREE.Group();
    g.add(rock, glow);
    return g;
  }
}
