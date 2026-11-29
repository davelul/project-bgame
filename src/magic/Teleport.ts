import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { TeleportSounds } from '../audio/TeleportSounds';
import type { Particles } from '../fx/Particles';
import { PLAYER_GROUPS } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { BODY } from '../player/PlayerController';
import { FORCE_EXPLOSION } from './blast';
import { pushBodies } from './push';
import { candidates, TELEPORT, walkable } from './teleportMath';

/**
 * Teleportering: hopp dit siktet peker. Finner et trygt sted å lande (ikke
 * inni en stein eller et tre, ikke på en bratt vegg), viser en markør på
 * bakken der du havner, og lager glitter, lys og lyd der du forsvinner og
 * dukker opp.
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

const COLORS = ['#f3e8ff', '#c9a6ff', '#a36bff', '#7fd8ff'].map((c) => new THREE.Color(c));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const PILLAR_LIFE = 0.55;
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

export class Teleport {
  /** Oppgradering: hvor mye lenger du kan hoppe (ganges med). */
  rangeMul = 1;
  readonly group = new THREE.Group();
  private readonly marker = new THREE.Group();
  private readonly markerRing: THREE.Mesh;
  private readonly markerDisc: THREE.Mesh;
  private readonly markerBeam: THREE.Mesh;
  private readonly pillars: Pillar[] = [];
  private readonly light = new THREE.PointLight('#b98cff', 0, 10, 1.6);
  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  private readonly capsule: RAPIER.Capsule;
  private readonly pillarGeo = new THREE.CylinderGeometry(0.55, 0.75, 2.6, 8, 1, true).translate(0, 1.3, 0);
  private readonly ringGeo = new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2);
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

    // Markøren: en glødende ring med et svakt lys opp fra bakken
    // Vanlig blanding (ikke additiv), så den syns godt mot det lyse gresset
    const mat = (c: string, o: number) =>
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
    this.markerRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 6).rotateX(-Math.PI / 2), mat('#9b5cff', 0.9));
    this.markerDisc = new THREE.Mesh(new THREE.CircleGeometry(0.55, 6).rotateX(-Math.PI / 2), mat('#c9a6ff', 0.35));
    this.markerBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 2.6, 6, 1, true).translate(0, 1.3, 0), mat('#b98cff', 0.16));
    this.marker.add(this.markerRing, this.markerDisc, this.markerBeam);
    this.marker.visible = false;
    this.marker.renderOrder = 4;
    this.group.add(this.marker, this.light);
  }

  /**
   * Finner hvor du havner hvis du teleporterer fra øyet `from` i retning
   * `dir` (lengde 1). Null hvis det ikke finnes noe trygt sted.
   */
  findTarget(from: THREE.Vector3, dir: THREE.Vector3, feetNow: THREE.Vector3): TeleportTarget | null {
    const world = this.physics.world;
    this.ray.origin = { x: from.x, y: from.y, z: from.z };
    this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = world.castRayAndGetNormal(this.ray, TELEPORT.range * this.rangeMul, true, undefined, PLAYER_GROUPS, this.exclude);
    const dist = hit ? hit.timeOfImpact : TELEPORT.range * this.rangeMul;
    const normal = hit ? hit.normal : null;
    for (const c of candidates(from, dir, dist, normal)) {
      // Rett på en flate vi kan stå på: bruk treffet. Ellers: fall ned til bakken.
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

  /** Er det plass til magikeren med føttene her? */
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
    this.marker.position.copy(target.feet);
    this.marker.quaternion.setFromUnitVectors(this.tmp.set(0, 1, 0), target.normal);
  }

  /** Effekter og lyd: du forsvinner fra `from` og dukker opp i `to`. */
  jump(from: THREE.Vector3, to: TeleportTarget): void {
    this.sounds.depart(from.x, from.y + 1, from.z);
    this.sounds.arrive(to.feet.x, to.feet.y + 1, to.feet.z);
    this.addPillar(from, false);
    this.addPillar(to.feet, true);
    // Glitter som suges inn der du var
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.6 + Math.random() * 0.9;
      const y = Math.random() * 2;
      this.sparks.spawn({
        x: from.x + Math.cos(a) * r, y: from.y + y, z: from.z + Math.sin(a) * r,
        vx: -Math.cos(a) * r * 3 - Math.sin(a) * 2, vy: 1.5 + Math.random() * 2, vz: -Math.sin(a) * r * 3 + Math.cos(a) * 2,
        color: pick(COLORS), life: 0.35 + Math.random() * 0.35, size: 0.07 + Math.random() * 0.08, drag: 2,
      });
    }
    // Og spruter ut der du kommer
    for (let i = 0; i < 80; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 4;
      this.sparks.spawn({
        x: to.feet.x, y: to.feet.y + 0.1 + Math.random() * 1.6, z: to.feet.z,
        vx: Math.cos(a) * s, vy: Math.random() * 2.5, vz: Math.sin(a) * s,
        color: pick(COLORS), life: 0.4 + Math.random() * 0.4, size: 0.06 + Math.random() * 0.08, gravity: 2, drag: 2.5,
      });
    }
    // Et lite dytt på løse ting der du lander
    pushBodies(this.physics, this.tmp.copy(to.feet).setY(to.feet.y + 0.3), { ...FORCE_EXPLOSION, radius: 2.4, strength: 4, lift: 0.6, damage: 0 });
    this.light.position.copy(to.feet).setY(to.feet.y + 1.2);
    this.light.intensity = 30;
  }

  /** Ingen steder å lande. */
  fizzle(at: THREE.Vector3): void {
    this.sounds.fizzle();
    for (let i = 0; i < 10; i++) {
      this.sparks.spawn({
        x: at.x, y: at.y, z: at.z, vx: (Math.random() - 0.5) * 2, vy: Math.random() * 1.5, vz: (Math.random() - 0.5) * 2,
        color: pick(COLORS), life: 0.25 + Math.random() * 0.2, size: 0.05, drag: 3,
      });
    }
  }

  update(dt: number): void {
    this.time += dt;
    if (this.marker.visible) {
      const pulse = 1 + Math.sin(this.time * 5) * 0.07;
      this.markerRing.scale.setScalar(pulse);
      this.markerRing.rotation.y += dt;
      (this.markerBeam.material as THREE.MeshBasicMaterial).opacity = 0.14 + Math.sin(this.time * 3) * 0.04;
    }
    for (let i = this.pillars.length - 1; i >= 0; i--) {
      const p = this.pillars[i];
      p.age += dt;
      const k = p.age / PILLAR_LIFE;
      if (k >= 1) {
        this.group.remove(p.mesh, p.ring);
        (p.mesh.material as THREE.Material).dispose();
        (p.ring.material as THREE.Material).dispose();
        this.pillars.splice(i, 1);
        continue;
      }
      // Ved avreise krymper søylen inn, ved ankomst blåses den opp og blekner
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
