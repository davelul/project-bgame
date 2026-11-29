import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createRng, range } from '../core/random';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { MATERIALS, pieceMesh } from './destruction/build';
import { MAX_HP, type DestructibleKind } from './destruction/damage';
import { BARREL, barrelPieces, cratePieces, FENCE, fencePieces, rockPieces, type PieceSpec } from './destruction/pieces';
import { WORLD } from './layout';
import type { Terrain } from './Terrain';

/**
 * Ting i lysningen som kan dyttes og knuses: tønner, kasser, gjerder og
 * småstein. Hver ting er bygget av bitene den knuses i (se pieces.ts).
 */
export type PropKind = DestructibleKind;

export interface Prop {
  kind: PropKind;
  object: THREE.Group;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  pieces: PieceSpec[];
  hp: number;
  /** Omtrent hvor stor tingen er (radius, m). */
  size: number;
  broken: boolean;
  /** Når den sist laget lyd (s), så den ikke lager lyd hvert steg. */
  lastSound: number;
}

/** Hvor tingene står. Små grupper rundt i lysningen, borte fra dammen. */
const PLACEMENT: { kind: 'barrel' | 'crate' | 'smallCrate'; x: number; z: number; stack?: number }[] = [
  // Kassestabel litt foran startpunktet
  { kind: 'crate', x: -2.5, z: 2.5 },
  { kind: 'crate', x: -1.6, z: 2.6 },
  { kind: 'crate', x: -2.0, z: 2.55, stack: 1 },
  { kind: 'smallCrate', x: -1.1, z: 3.4 },
  // Tønner ved dammen
  { kind: 'barrel', x: 2.5, z: -2.5 },
  { kind: 'barrel', x: 3.3, z: -2.0 },
  { kind: 'barrel', x: 2.9, z: -1.2 },
  // Lager borte ved trærne
  { kind: 'crate', x: -11, z: -5 },
  { kind: 'crate', x: -11, z: -4.1 },
  { kind: 'smallCrate', x: -10.2, z: -4.6 },
  { kind: 'barrel', x: -9.8, z: -6.1 },
  { kind: 'barrel', x: -12.1, z: -6.0 },
  // Noen enslige
  { kind: 'barrel', x: 5, z: 9 },
  { kind: 'crate', x: 11, z: 6 },
  { kind: 'smallCrate', x: -6, z: 12 },
];

/** Gjerder: hver linje går gjennom punktene, delt i felt på ca. 1.6 m. */
const FENCES: [number, number][][] = [
  // Et lite inngjerdet hjørne bak den enslige tønna
  [[2, 13], [7, 13.5], [11.5, 12]],
  // Gjerde langs skogkanten bak lageret
  [[-14.5, -1.5], [-12, -8.5]],
];

const ROCKS: [number, number, number][] = [
  [-4, 5, 0.42], [1, 7, 0.5], [6, 3, 0.38], [-9, 1, 0.46], [0, -5, 0.4], [-12, 9, 0.5], [13, 0, 0.44], [7.5, 11, 0.36],
];

export class Props {
  readonly group = new THREE.Group();
  readonly list: Prop[] = [];
  private readonly byCollider = new Map<number, Prop>();
  private readonly R: typeof RAPIER;
  private readonly world: RAPIER.World;

  constructor(
    private readonly physics: PhysicsWorld,
    terrain: Terrain,
  ) {
    this.R = physics.rapier;
    this.world = physics.world;
    const rng = createRng(WORLD.seed + 31);
    this.group.name = 'props';

    for (const p of PLACEMENT) {
      const isBarrel = p.kind === 'barrel';
      const size = p.kind === 'smallCrate' ? 0.55 : 0.85;
      const halfH = isBarrel ? BARREL.halfHeight : size / 2;
      const y = terrain.heightAt(p.x, p.z) + halfH + 0.02 + (p.stack ?? 0) * (size + 0.01);
      const pieces = isBarrel ? barrelPieces() : cratePieces(size);
      const object = this.meshFrom(pieces);
      const desc = isBarrel ? this.R.ColliderDesc.cylinder(halfH, BARREL.radius) : this.R.ColliderDesc.cuboid(size / 2, size / 2, size / 2);
      desc.setDensity(isBarrel ? 70 : 55);
      this.add(p.kind, object, pieces, desc, new THREE.Vector3(p.x, y, p.z), range(rng, 0, Math.PI * 2), isBarrel ? 0.45 : size / 2, false);
    }

    for (const line of FENCES) {
      for (let s = 0; s < line.length - 1; s++) {
        const [ax, az] = line[s];
        const [bx, bz] = line[s + 1];
        const total = Math.hypot(bx - ax, bz - az);
        const count = Math.max(1, Math.round(total / 1.6));
        const len = total / count;
        const yaw = Math.atan2(-(bz - az), bx - ax);
        for (let i = 0; i < count; i++) {
          const t = (i + 0.5) / count;
          const x = ax + (bx - ax) * t;
          const z = az + (bz - az) * t;
          const last = s === line.length - 2 && i === count - 1;
          const pieces = fencePieces(len, last);
          const object = this.meshFrom(pieces);
          const desc = this.R.ColliderDesc.cuboid(len / 2, FENCE.height / 2, 0.1).setTranslation(0, FENCE.height / 2, 0);
          // Gjerdet står fast i bakken til det knuses
          const ground = Math.min(terrain.heightAt(x - Math.cos(yaw) * len * 0.5, z + Math.sin(yaw) * len * 0.5), terrain.heightAt(x + Math.cos(yaw) * len * 0.5, z - Math.sin(yaw) * len * 0.5));
          this.add('fence', object, pieces, desc, new THREE.Vector3(x, ground - 0.05, z), yaw, len / 2, true);
        }
      }
    }

    for (const [x, z, r] of ROCKS) {
      const pieces = rockPieces(r, 6, rng);
      const object = new THREE.Group();
      // Hel stein: én ujevn klump (bitene vises først når den knuses)
      const geo = new THREE.DodecahedronGeometry(r, 0);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const k = range(rng, 0.85, 1.12);
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.75, pos.getZ(i) * k);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, MATERIALS.stone);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      object.add(mesh);
      const desc = this.R.ColliderDesc.convexHull(new Float32Array(pos.array as ArrayLike<number>))!;
      desc.setDensity(260);
      const y = terrain.heightAt(x, z) + r * 0.6;
      this.add('rock', object, pieces, desc, new THREE.Vector3(x, y, z), range(rng, 0, Math.PI * 2), r, false);
    }
  }

  private meshFrom(pieces: PieceSpec[]): THREE.Group {
    const g = new THREE.Group();
    for (const p of pieces) g.add(pieceMesh(p));
    return g;
  }

  private add(
    kind: PropKind,
    object: THREE.Group,
    pieces: PieceSpec[],
    desc: RAPIER.ColliderDesc,
    pos: THREE.Vector3,
    yaw: number,
    size: number,
    fixed: boolean,
  ): void {
    const R = this.R;
    this.group.add(object);
    const bodyDesc = (fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic())
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
    if (!fixed) bodyDesc.setLinearDamping(0.15).setAngularDamping(0.4).setCcdEnabled(true).setGravityScale(1.6);
    const body = this.world.createRigidBody(bodyDesc);
    desc
      .setFriction(0.7)
      .setRestitution(0.15)
      .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(fixed ? 2500 : 900);
    const collider = this.world.createCollider(desc, body);
    this.physics.link(body, object);
    const prop: Prop = { kind, object, body, collider, pieces, hp: MAX_HP[kind], size, broken: false, lastSound: -1 };
    this.list.push(prop);
    this.byCollider.set(collider.handle, prop);
  }

  byHandle(handle: number): Prop | undefined {
    return this.byCollider.get(handle);
  }

  /** Fjerner en ting fra verden (når den er knust). */
  remove(prop: Prop): void {
    prop.broken = true;
    this.byCollider.delete(prop.collider.handle);
    this.physics.unlink(prop.body);
    this.world.removeRigidBody(prop.body);
    this.group.remove(prop.object);
  }
}
