import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createRng, range } from '../core/random';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { WORLD } from './layout';
import type { Terrain } from './Terrain';

/**
 * Løse ting i lysningen som følger fysikken: tønner og kasser. Du kan dytte
 * dem, og kraftstøtet blåser dem unna. (Knusing kommer i neste steg.)
 */
export type PropKind = 'barrel' | 'crate' | 'smallCrate';

export interface Prop {
  kind: PropKind;
  object: THREE.Group;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  /** Når den sist laget lyd (s), så den ikke lager lyd hvert steg. */
  lastSound: number;
}

const WOOD = new THREE.MeshStandardMaterial({ color: '#a9713f', flatShading: true, roughness: 0.85 });
const WOOD_DARK = new THREE.MeshStandardMaterial({ color: '#7d4f2a', flatShading: true, roughness: 0.9 });
const WOOD_LIGHT = new THREE.MeshStandardMaterial({ color: '#c99055', flatShading: true, roughness: 0.85 });
const METAL = new THREE.MeshStandardMaterial({ color: '#5b5e6b', flatShading: true, roughness: 0.45, metalness: 0.6 });

/** Tønne med buk og to jernbånd. Høyde 0.95, radius 0.38. */
function barrelMesh(): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const y = -0.475 + t * 0.95;
    const r = 0.32 + Math.sin(t * Math.PI) * 0.07;
    pts.push(new THREE.Vector2(r, y));
  }
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 12), WOOD);
  g.add(body);
  for (const y of [-0.475, 0.475]) {
    const lid = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12), WOOD_DARK);
    lid.rotation.x = y > 0 ? -Math.PI / 2 : Math.PI / 2;
    lid.position.y = y;
    g.add(lid);
  }
  for (const y of [-0.3, 0.3]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.022, 4, 14), METAL);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    g.add(band);
  }
  return g;
}

/** Kasse med lyse kanter og et kryss på sidene. */
function crateMesh(size: number): THREE.Group {
  const g = new THREE.Group();
  const h = size / 2;
  g.add(new THREE.Mesh(new THREE.BoxGeometry(size * 0.96, size * 0.96, size * 0.96), WOOD));
  const t = size * 0.09;
  // Kantlister
  for (const [sx, sy, sz, x, y, z] of [
    [size, t, t, 0, h, h], [size, t, t, 0, -h, h], [size, t, t, 0, h, -h], [size, t, t, 0, -h, -h],
    [t, size, t, h, 0, h], [t, size, t, -h, 0, h], [t, size, t, h, 0, -h], [t, size, t, -h, 0, -h],
    [t, t, size, h, h, 0], [t, t, size, -h, h, 0], [t, t, size, h, -h, 0], [t, t, size, -h, -h, 0],
  ]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), WOOD_LIGHT);
    b.position.set(x, y, z);
    g.add(b);
  }
  // Diagonal planke på fire sider
  const diag = new THREE.BoxGeometry(size * 1.2, t * 0.8, t * 0.5);
  for (let i = 0; i < 4; i++) {
    const d = new THREE.Mesh(diag, WOOD_DARK);
    const a = (i * Math.PI) / 2;
    d.position.set(Math.sin(a) * h * 0.98, 0, Math.cos(a) * h * 0.98);
    d.rotation.set(0, a, Math.PI / 4);
    g.add(d);
  }
  return g;
}

/** Hvor tingene står. Små grupper rundt i lysningen, borte fra dammen. */
const PLACEMENT: { kind: PropKind; x: number; z: number; stack?: number }[] = [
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

export class Props {
  readonly group = new THREE.Group();
  readonly list: Prop[] = [];
  private readonly byCollider = new Map<number, Prop>();

  constructor(
    physics: PhysicsWorld,
    terrain: Terrain,
  ) {
    const R = physics.rapier;
    const world = physics.world;
    const rng = createRng(WORLD.seed + 31);
    this.group.name = 'props';

    for (const p of PLACEMENT) {
      const isBarrel = p.kind === 'barrel';
      const size = p.kind === 'smallCrate' ? 0.55 : 0.85;
      const halfH = isBarrel ? 0.475 : size / 2;
      const ground = terrain.heightAt(p.x, p.z);
      const y = ground + halfH + 0.02 + (p.stack ?? 0) * (size + 0.01);
      const yaw = range(rng, 0, Math.PI * 2);

      const object = isBarrel ? barrelMesh() : crateMesh(size);
      object.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.group.add(object);

      const body = world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(p.x, y, p.z)
          .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
          .setLinearDamping(0.15)
          .setAngularDamping(0.4)
          .setCcdEnabled(true)
          .setGravityScale(1.6),
      );
      const desc = isBarrel ? R.ColliderDesc.cylinder(halfH, 0.38) : R.ColliderDesc.cuboid(size / 2, size / 2, size / 2);
      desc
        .setDensity(isBarrel ? 70 : 55)
        .setFriction(0.7)
        .setRestitution(0.15)
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(900);
      const collider = world.createCollider(desc, body);
      physics.link(body, object);

      const prop: Prop = { kind: p.kind, object, body, collider, lastSound: -1 };
      this.list.push(prop);
      this.byCollider.set(collider.handle, prop);
    }
  }

  byHandle(handle: number): Prop | undefined {
    return this.byCollider.get(handle);
  }
}
