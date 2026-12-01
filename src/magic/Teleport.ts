import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { TeleportSounds } from '../audio/TeleportSounds';
import type { Particles } from '../fx/Particles';
import { PLAYER_GROUPS } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { BODY } from '../player/PlayerController';
import { FORCE_EXPLOSION } from './blast';
import { waveGeometry, waveMaterial } from './paintFx';
import { pushBodies } from './push';
import { candidates, TELEPORT, walkable } from './teleportMath';

/**
 * Phase Blink (reworket teleportering, hold E for indikator og slipp for å blinke):
 * - 14 m grunnrekkevidde på 6.5 s ladetid (balansert mot stamina).
 * - Etterlater et glødende rom-etterbilde (rift) ved avreise som imploderer etter
 *   0.85 s i en lilla AoE-eksplosjon!
 * - Gir 0.35 s i-frames, lett landing-knockback og +25% fart i 1.5 s ved landing.
 */
export interface TeleportTarget {
  /** Hvor føttene havner. */
  feet: THREE.Vector3;
  /** Retningen bakken peker (for markøren). */
  normal: THREE.Vector3;
}

interface Pillar {
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
  age: number;
  arrive: boolean;
}

interface Afterimage {
  pos: THREE.Vector3;
  orb: THREE.Mesh;
  ring: THREE.Mesh;
  age: number;
  radius: number;
  damage: number;
}

interface ImplosionRing {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
  maxR: number;
}

const COLORS = ['#f3e8ff', '#c9a6ff', '#a36bff', '#7fd8ff'].map((c) => new THREE.Color(c));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;
const PILLAR_LIFE = 0.5;
const IMPLODE_RING_LIFE = 0.38;
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

export class Teleport {
  /** Oppgraderinger: rekkevidde, avreise-rift radius, avreise-rift skade. */
  rangeMul = 1;
  areaMul = 1;
  damageMul = 1;
  /** Kalles når avreise-etterbildet imploderer etter `afterimageDelay` sekunder. */
  onImplode?: (point: THREE.Vector3, radius: number, damage: number) => void;
  readonly group = new THREE.Group();
  private readonly marker = new THREE.Group();
  private readonly markerRing: THREE.Mesh;
  private readonly markerInner: THREE.Mesh;
  private readonly markerDisc: THREE.Mesh;
  private readonly markerBeam: THREE.Mesh;
  private readonly pillars: Pillar[] = [];
  private readonly afterimages: Afterimage[] = [];
  private readonly implosions: ImplosionRing[] = [];
  private readonly light = new THREE.PointLight('#b98cff', 0, 11, 1.6);
  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  private readonly capsule: RAPIER.Capsule;
  private readonly pillarGeo = new THREE.CylinderGeometry(0.55, 0.75, 2.6, 8, 1, true).translate(0, 1.3, 0);
  private readonly ringGeo = new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2);
  private readonly orbGeo = new THREE.IcosahedronGeometry(0.45, 1);
  private readonly waveGeo = waveGeometry(0.5, 56);
  private time = 0;
  private readonly tmp = new THREE.Vector3();

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sounds: TeleportSounds,
    private readonly sparks: Particles,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.capsule = new this.R.Capsule(BODY.halfHeight, BODY.radius);
    this.group.name = 'teleport';

    const mat = (c: string, o: number) =>
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
    this.markerRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 8).rotateX(-Math.PI / 2), mat('#a970ff', 0.92));
    this.markerInner = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 6).rotateX(-Math.PI / 2), mat('#7fd8ff', 0.85));
    this.markerDisc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16).rotateX(-Math.PI / 2), mat('#c9a6ff', 0.3));
    this.markerBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 2.8, 8, 1, true).translate(0, 1.4, 0), mat('#b98cff', 0.18));
    this.marker.add(this.markerRing, this.markerInner, this.markerDisc, this.markerBeam);
    this.marker.visible = false;
    this.marker.renderOrder = 4;
    this.group.add(this.marker, this.light);
  }

  /**
   * Finner hvor du havner hvis du blinker fra øyet `from` i retning `dir`.
   * Null hvis det ikke finnes noe trygt sted innenfor rekkevidde.
   */
  findTarget(from: THREE.Vector3, dir: THREE.Vector3, feetNow: THREE.Vector3): TeleportTarget | null {
    const world = this.physics.world;
    const maxDist = TELEPORT.range * this.rangeMul;
    this.ray.origin = { x: from.x, y: from.y, z: from.z };
    this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = world.castRayAndGetNormal(this.ray, maxDist, true, undefined, PLAYER_GROUPS, this.exclude);
    const dist = hit ? hit.timeOfImpact : maxDist;
    const normal = hit ? hit.normal : null;
    for (const c of candidates(from, dir, dist, normal)) {
      this.ray.origin = { x: c.x, y: c.y + 0.4, z: c.z };
      this.ray.dir = { x: 0, y: -1, z: 0 };
      const down = world.castRayAndGetNormal(this.ray, TELEPORT.dropDepth, true, undefined, PLAYER_GROUPS, this.exclude);
      if (!down || !walkable(down.normal.y)) continue;
      const feet = new THREE.Vector3(c.x, c.y + 0.4 - down.timeOfImpact + 0.02, c.z);
      if (Math.hypot(feet.x - feetNow.x, feet.z - feetNow.z) < TELEPORT.minDistance && Math.abs(feet.y - feetNow.y) < 1) continue;
      if (!this.fits(feet)) continue;
      return { feet, normal: new THREE.Vector3(down.normal.x, down.normal.y, down.normal.z) };
    }
    return null;
  }

  private fits(feet: THREE.Vector3): boolean {
    let blocked = false;
    this.physics.world.intersectionsWithShape(
      { x: feet.x, y: feet.y + BODY.centerY + 0.06, z: feet.z },
      IDENTITY,
      this.capsule,
      () => {
        blocked = true;
        return false;
      },
      this.R.QueryFilterFlags.EXCLUDE_DYNAMIC,
      PLAYER_GROUPS,
      this.exclude,
    );
    return !blocked;
  }

  /** Viser markøren der du havner (eller skjuler den med null). */
  showMarker(target: TeleportTarget | null): void {
    this.marker.visible = !!target;
    if (!target) return;
    this.marker.position.copy(target.feet).addScaledVector(target.normal, 0.03);
    this.marker.quaternion.setFromUnitVectors(this.tmp.set(0, 1, 0), target.normal);
  }

  /** Effekter, lysstrek mellom start/mål, og avreise-etterbilde som imploderer. */
  jump(from: THREE.Vector3, to: TeleportTarget): void {
    this.sounds.depart(from.x, from.y + 1, from.z);
    this.sounds.arrive(to.feet.x, to.feet.y + 1, to.feet.z);
    this.addPillar(from, false);
    this.addPillar(to.feet, true);
    this.spawnAfterimage(from);

    // Lysstrek mellom avreise og landing
    const steps = 16;
    for (let i = 1; i < steps; i++) {
      const k = i / steps;
      const sx = from.x + (to.feet.x - from.x) * k;
      const sy = from.y + 1.0 + (to.feet.y - from.y) * k;
      const sz = from.z + (to.feet.z - from.z) * k;
      this.sparks.spawn({
        x: sx + (Math.random() - 0.5) * 0.25,
        y: sy + (Math.random() - 0.5) * 0.25,
        z: sz + (Math.random() - 0.5) * 0.25,
        vx: (Math.random() - 0.5) * 1.2,
        vy: 0.6 + Math.random() * 1.2,
        vz: (Math.random() - 0.5) * 1.2,
        color: pick(COLORS),
        life: 0.28 + Math.random() * 0.22,
        size: 0.1 + Math.random() * 0.08,
        drag: 2.5,
      });
    }
    // Gnister ved landing
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 2.5 + Math.random() * 4.5;
      this.sparks.spawn({
        x: to.feet.x, y: to.feet.y + 0.2 + Math.random() * 1.4, z: to.feet.z,
        vx: Math.cos(a) * s, vy: Math.random() * 2.5, vz: Math.sin(a) * s,
        color: pick(COLORS), life: 0.35 + Math.random() * 0.35, size: 0.07 + Math.random() * 0.08, gravity: 2, drag: 2.5,
      });
    }
    // Lett dytt på løse ting der du lander
    pushBodies(this.physics, this.tmp.copy(to.feet).setY(to.feet.y + 0.3), {
      ...FORCE_EXPLOSION,
      radius: TELEPORT.landingPushRadius,
      strength: TELEPORT.landingPushStrength * 0.6,
      lift: 0.6,
      damage: 0,
    });
    this.light.position.copy(to.feet).setY(to.feet.y + 1.2);
    this.light.intensity = 32;
  }

  private spawnAfterimage(from: THREE.Vector3): void {
    const pos = new THREE.Vector3(from.x, from.y + 0.9, from.z);
    const orbMat = new THREE.MeshBasicMaterial({ color: '#b47cff', transparent: true, opacity: 0.75, wireframe: false, depthWrite: false });
    const orb = new THREE.Mesh(this.orbGeo, orbMat);
    orb.position.copy(pos);
    orb.renderOrder = 4;
    const ringMat = new THREE.MeshBasicMaterial({ color: '#d8b4fe', transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.position.set(from.x, from.y + 0.08, from.z);
    const radius = TELEPORT.afterimageRadius * this.areaMul;
    ring.scale.setScalar(radius * 0.65);
    ring.renderOrder = 3;
    this.group.add(orb, ring);
    this.afterimages.push({
      pos,
      orb,
      ring,
      age: 0,
      radius,
      damage: TELEPORT.afterimageDamage * this.damageMul,
    });
  }

  fizzle(at: THREE.Vector3): void {
    this.sounds.fizzle();
    for (let i = 0; i < 10; i++) {
      this.sparks.spawn({
        x: at.x, y: at.y, z: at.z, vx: (Math.random() - 0.5) * 2, vy: Math.random() * 1.5, vz: (Math.random() - 0.5) * 2,
        color: pick(COLORS), life: 0.25 + Math.random() * 0.2, size: 0.05, drag: 3,
      });
    }
  }

  clear(): void {
    this.showMarker(null);
    for (const a of this.afterimages) {
      this.group.remove(a.orb, a.ring);
      (a.orb.material as THREE.Material).dispose();
      (a.ring.material as THREE.Material).dispose();
    }
    this.afterimages.length = 0;
    for (const r of this.implosions) {
      this.group.remove(r.mesh);
      r.mat.dispose();
    }
    this.implosions.length = 0;
  }

  update(dt: number): void {
    this.time += dt;
    if (this.marker.visible) {
      const pulse = 1 + Math.sin(this.time * 6) * 0.08;
      this.markerRing.scale.setScalar(pulse);
      this.markerRing.rotation.y += dt * 1.4;
      this.markerInner.rotation.y -= dt * 2.2;
      (this.markerBeam.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(this.time * 4) * 0.05;
    }

    // Avreise-etterbilder som trekker gnister inn og imploderer!
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i]!;
      a.age += dt;
      const k = Math.min(1, a.age / TELEPORT.afterimageDelay);
      a.orb.rotation.y += dt * (3 + k * 8);
      a.orb.rotation.x += dt * (2 + k * 5);
      // Krymper hardt rett før implosjon
      const sc = k < 0.75 ? 1 + Math.sin(k * 12) * 0.1 : Math.max(0.15, 1 - (k - 0.75) * 3.4);
      a.orb.scale.setScalar(sc);
      a.ring.scale.setScalar(a.radius * (0.75 - k * 0.55));
      if (Math.random() < dt * 26) {
        const ang = Math.random() * Math.PI * 2;
        const d = a.radius * (0.4 + Math.random() * 0.5);
        this.sparks.spawn({
          x: a.pos.x + Math.cos(ang) * d,
          y: a.pos.y + (Math.random() - 0.5) * 0.8,
          z: a.pos.z + Math.sin(ang) * d,
          vx: -Math.cos(ang) * d * 2.8,
          vy: 0.4,
          vz: -Math.sin(ang) * d * 2.8,
          color: pick(COLORS),
          life: 0.25,
          size: 0.08,
          drag: 1,
        });
      }
      if (k >= 1) {
        this.group.remove(a.orb, a.ring);
        (a.orb.material as THREE.Material).dispose();
        (a.ring.material as THREE.Material).dispose();
        this.afterimages.splice(i, 1);

        // Visuell implosjons-sjokkbølge
        const mat = waveMaterial(new THREE.Color('#f0dcff'), new THREE.Color('#9a4dff'), 2.9, true);
        mat.uniforms.uThin!.value = 0.07;
        const mesh = new THREE.Mesh(this.waveGeo, mat);
        mesh.position.set(a.pos.x, a.pos.y - 0.72, a.pos.z);
        mesh.rotation.y = Math.random() * Math.PI * 2;
        mesh.renderOrder = 4;
        this.group.add(mesh);
        this.implosions.push({ mesh, mat, age: 0, maxR: a.radius });

        for (let p = 0; p < 34; p++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 3 + Math.random() * (a.radius * 1.8);
          this.sparks.spawn({
            x: a.pos.x, y: a.pos.y, z: a.pos.z,
            vx: Math.cos(ang) * spd, vy: 1 + Math.random() * 3.5, vz: Math.sin(ang) * spd,
            color: pick(COLORS), life: 0.35 + Math.random() * 0.3, size: 0.1 + Math.random() * 0.08, gravity: 5, drag: 2.2,
          });
        }
        this.sounds.arrive(a.pos.x, a.pos.y, a.pos.z);
        this.onImplode?.(a.pos, a.radius, a.damage);
      }
    }

    for (let i = this.implosions.length - 1; i >= 0; i--) {
      const r = this.implosions[i]!;
      r.age += dt;
      const t = Math.min(1, r.age / IMPLODE_RING_LIFE);
      r.mesh.scale.setScalar(Math.max(0.01, r.maxR * (0.2 + 0.8 * (1 - Math.pow(1 - t, 3)))));
      r.mat.uniforms.uT!.value = t;
      r.mat.uniforms.uAlpha!.value = 0.95 * (1 - t * t);
      if (t >= 1) {
        this.group.remove(r.mesh);
        r.mat.dispose();
        this.implosions.splice(i, 1);
      }
    }

    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i]!;
      p.age += dt;
      const k = p.age / PILLAR_LIFE;
      if (k >= 1) {
        this.group.remove(p.mesh, p.ring);
        (p.mesh.material as THREE.Material).dispose();
        (p.ring.material as THREE.Material).dispose();
        this.pillars.splice(i, 1);
        continue;
      }
      const w = p.arrive ? 0.6 + k * 0.8 : 1 - k * 0.85;
      p.mesh.scale.set(w, p.arrive ? 1 + k * 0.4 : 1 + k * 0.6, w);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k * k);
      p.ring.scale.setScalar(p.arrive ? 0.4 + k * 2.6 : 1.4 - k * 1.2);
      (p.ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
    }
    this.light.intensity = Math.max(0, this.light.intensity - dt * 70);
  }

  private addPillar(at: THREE.Vector3, arrive: boolean): void {
    const mat = () =>
      new THREE.MeshBasicMaterial({ color: arrive ? '#9a4dff' : '#7c3aed', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.pillarGeo, mat());
    const ring = new THREE.Mesh(this.ringGeo, mat());
    mesh.position.copy(at);
    ring.position.copy(at).setY(at.y + 0.05);
    this.group.add(mesh, ring);
    this.pillars.push({ mesh, ring, age: 0, arrive });
  }
}
