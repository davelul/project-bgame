import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { TeleportSounds } from '../audio/TeleportSounds';
import type { Particles } from '../fx/Particles';
import { PLAYER_GROUPS } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { BODY } from '../player/PlayerController';
import { FORCE_EXPLOSION } from './blast';
import { pushBodies } from './push';
import { AREA, candidates, movedPosition, TELEPORT, walkable } from './teleportMath';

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

interface Mark {
  centre: THREE.Vector3;
  age: number;
  dome: THREE.Group;
}

interface Pillar {
  mesh: THREE.Mesh;
  ring: THREE.Mesh;
  age: number;
  arrive: boolean;
  size: number;
}

const COLORS = ['#f3e8ff', '#c9a6ff', '#a36bff', '#7fd8ff'].map((c) => new THREE.Color(c));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const PILLAR_LIFE = 0.55;
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

export class Teleport {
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
  private mark: Mark | null = null;
  private readonly areaMarker: THREE.Group;
  private readonly ball: RAPIER.Ball;
  private readonly bodies = new Map<number, RAPIER.RigidBody>();
  private glitterT = 0;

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

    // Markør for hvor et merket område havner: en stor sekskant
    this.areaMarker = new THREE.Group();
    this.areaMarker.add(
      new THREE.Mesh(new THREE.RingGeometry(AREA.radius - 0.15, AREA.radius, 6).rotateX(-Math.PI / 2), mat('#9b5cff', 0.85)),
      new THREE.Mesh(new THREE.CircleGeometry(AREA.radius - 0.15, 6).rotateX(-Math.PI / 2), mat('#c9a6ff', 0.18)),
    );
    this.areaMarker.visible = false;
    this.areaMarker.renderOrder = 4;
    this.ball = new this.R.Ball(AREA.radius);
    this.group.add(this.marker, this.areaMarker, this.light);
  }

  /**
   * Finner hvor du havner hvis du teleporterer fra øyet `from` i retning
   * `dir` (lengde 1). Null hvis det ikke finnes noe trygt sted.
   */
  findTarget(from: THREE.Vector3, dir: THREE.Vector3, feetNow: THREE.Vector3): TeleportTarget | null {
    const world = this.physics.world;
    this.ray.origin = { x: from.x, y: from.y, z: from.z };
    this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = world.castRayAndGetNormal(this.ray, TELEPORT.range, true, undefined, PLAYER_GROUPS, this.exclude);
    const dist = hit ? hit.timeOfImpact : TELEPORT.range;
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

  /** Viser markøren der du (eller det merkede området) havner, eller skjuler den med null. */
  showMarker(target: TeleportTarget | null): void {
    const area = !!this.mark;
    this.marker.visible = !!target && !area;
    this.areaMarker.visible = !!target && area;
    if (!target) return;
    const m = area ? this.areaMarker : this.marker;
    m.position.copy(target.feet);
    m.quaternion.setFromUnitVectors(this.tmp.set(0, 1, 0), target.normal);
  }

  /** Er et område merket? */
  get marked(): boolean {
    return !!this.mark;
  }

  /**
   * Merker et område der siktet treffer. Alt løst i det (kasser, tønner,
   * steiner, biter) flyttes neste gang du teleporterer.
   */
  markAt(from: THREE.Vector3, dir: THREE.Vector3): boolean {
    const g = this.groundAt(from, dir);
    if (!g) {
      this.fizzle(from.clone().addScaledVector(dir, 1.5));
      return false;
    }
    this.clearMark(false);
    const centre = g.feet.clone();
    centre.y += AREA.radius * AREA.centerUp;
    // Kuppel av lilla fasetter med glødende kanter
    const geo = new THREE.IcosahedronGeometry(AREA.radius, 1);
    const dome = new THREE.Group();
    dome.add(
      new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#a36bff', transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide })),
      new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: '#c9a6ff', transparent: true, opacity: 0.6, depthWrite: false })),
    );
    dome.position.copy(centre);
    dome.renderOrder = 4;
    this.group.add(dome);
    this.mark = { centre, age: 0, dome };
    this.sounds.mark();
    this.glitter(1);
    return true;
  }

  /** Fjerner merket. */
  clearMark(sound = true): void {
    if (!this.mark) return;
    this.group.remove(this.mark.dome);
    this.mark.dome.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
    this.mark = null;
    this.areaMarker.visible = false;
    if (sound) this.sounds.fizzle();
  }

  /**
   * Hvor et merket område havner hvis du sikter fra `from` i retning `dir`:
   * bakken der siktet treffer. Ikke oppå deg selv.
   */
  findAreaTarget(from: THREE.Vector3, dir: THREE.Vector3, feetNow: THREE.Vector3): TeleportTarget | null {
    const g = this.groundAt(from, dir);
    if (!g) return null;
    if (Math.hypot(g.feet.x - feetNow.x, g.feet.z - feetNow.z) < AREA.radius + 0.8) return null;
    if (this.mark && g.feet.distanceTo(this.mark.centre) < 1) return null;
    return g;
  }

  /** Flytter alt i det merkede området til `target`. Returnerer hvor mange ting som ble flyttet. */
  moveMarked(target: TeleportTarget): number {
    const mark = this.mark;
    if (!mark) return 0;
    const bodies = this.collect(mark.centre);
    const to = target.feet.clone();
    to.y += AREA.radius * AREA.centerUp;
    const from = mark.centre;
    this.sounds.depart(from.x, from.y, from.z);
    this.sounds.arrive(to.x, to.y, to.z);
    this.addPillar(this.tmp.copy(from).setY(from.y - AREA.radius * AREA.centerUp), false, AREA.radius);
    this.addPillar(target.feet, true, AREA.radius);
    for (const b of bodies) {
      const p = b.translation();
      this.burst(p, false);
      const q = movedPosition(p, from, to);
      b.setTranslation(q, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.physics.warped(b);
      this.burst(q, true);
    }
    this.light.position.copy(to);
    this.light.intensity = 40;
    this.clearMark(false);
    return bodies.length;
  }

  /** Alle løse ting i området rundt `centre`. */
  private collect(centre: THREE.Vector3): RAPIER.RigidBody[] {
    this.bodies.clear();
    this.physics.world.intersectionsWithShape(centre, IDENTITY, this.ball, (c) => {
      const b = c.parent();
      if (b && b.isDynamic()) this.bodies.set(b.handle, b);
      return true;
    }, undefined, undefined, this.exclude);
    return [...this.bodies.values()];
  }

  /** Bakken der siktet treffer (eller under punktet lengst ute). */
  private groundAt(from: THREE.Vector3, dir: THREE.Vector3): TeleportTarget | null {
    const world = this.physics.world;
    this.ray.origin = { x: from.x, y: from.y, z: from.z };
    this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = world.castRay(this.ray, TELEPORT.range, true, undefined, PLAYER_GROUPS, this.exclude);
    const d = hit ? Math.max(0, hit.timeOfImpact - 0.1) : TELEPORT.range;
    const p = this.tmp.copy(from).addScaledVector(dir, d);
    this.ray.origin = { x: p.x, y: p.y + 0.5, z: p.z };
    this.ray.dir = { x: 0, y: -1, z: 0 };
    const down = world.castRayAndGetNormal(this.ray, TELEPORT.dropDepth, true, this.R.QueryFilterFlags.EXCLUDE_DYNAMIC, PLAYER_GROUPS, this.exclude);
    if (!down) return null;
    return {
      feet: new THREE.Vector3(p.x, p.y + 0.5 - down.timeOfImpact, p.z),
      normal: new THREE.Vector3(down.normal.x, down.normal.y, down.normal.z),
    };
  }

  /** Glitter rundt det som er merket, så du ser hva som blir med. */
  private glitter(amount: number): void {
    if (!this.mark) return;
    for (const b of this.collect(this.mark.centre)) {
      const p = b.translation();
      for (let i = 0; i < 2 * amount; i++) {
        this.sparks.spawn({
          x: p.x + (Math.random() - 0.5) * 0.9, y: p.y + (Math.random() - 0.3) * 0.8, z: p.z + (Math.random() - 0.5) * 0.9,
          vx: 0, vy: 0.4 + Math.random() * 0.6, vz: 0,
          color: pick(COLORS), life: 0.5 + Math.random() * 0.4, size: 0.06 + Math.random() * 0.05, drag: 1,
        });
      }
    }
  }

  private burst(p: { x: number; y: number; z: number }, out: boolean): void {
    for (let i = 0; i < 14; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize();
      const s = 1 + Math.random() * 2.5;
      this.sparks.spawn({
        x: p.x + (out ? 0 : v.x * 0.8), y: p.y + (out ? 0 : v.y * 0.8), z: p.z + (out ? 0 : v.z * 0.8),
        vx: v.x * s * (out ? 1 : -1), vy: v.y * s * (out ? 1 : -1) + 0.5, vz: v.z * s * (out ? 1 : -1),
        color: pick(COLORS), life: 0.35 + Math.random() * 0.3, size: 0.06 + Math.random() * 0.06, drag: 2,
      });
    }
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
    pushBodies(this.physics, this.tmp.copy(to.feet).setY(to.feet.y + 0.3), { ...FORCE_EXPLOSION, radius: 2.4, strength: 4, lift: 0.6 });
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
    if (this.mark) {
      const m = this.mark;
      m.age += dt;
      m.dome.rotation.y += dt * 0.3;
      // Blinker de siste sekundene før det forsvinner
      const left = AREA.life - m.age;
      m.dome.visible = left > 3 || Math.sin(this.time * 18) > -0.3;
      this.glitterT += dt;
      if (this.glitterT > 0.25) {
        this.glitterT = 0;
        this.glitter(1);
      }
      if (m.age > AREA.life) this.clearMark(true);
    }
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
      p.mesh.scale.set(w * p.size, (p.arrive ? 1 + k * 0.4 : 1 + k * 0.6) * Math.sqrt(p.size), w * p.size);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k * k);
      p.ring.scale.setScalar((p.arrive ? 0.4 + k * 2.6 : 1.4 - k * 1.2) * p.size);
      (p.ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
    }
    this.light.intensity = Math.max(0, this.light.intensity - dt * 70);
  }

  private addPillar(at: THREE.Vector3, arrive: boolean, size = 1): void {
    const mat = () =>
      new THREE.MeshBasicMaterial({ color: arrive ? '#9a4dff' : '#7c3aed', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.pillarGeo, mat());
    const ring = new THREE.Mesh(this.ringGeo, mat());
    mesh.position.copy(at);
    mesh.scale.setScalar(size);
    ring.position.copy(at).setY(at.y + 0.05);
    this.group.add(mesh, ring);
    this.pillars.push({ mesh, ring, age: 0, arrive, size });
  }
}
