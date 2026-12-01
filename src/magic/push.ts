import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { blastImpulse, type Explosion } from './blast';

const toward = new THREE.Vector3();

/**
 * Alle som vil vite om smell (f.eks. monstrene, som tar skade). Hvert smell
 * i spillet går gjennom `pushBodies`, så ingen formel trenger å huske dem.
 */
export const blastListeners: ((point: THREE.Vector3, e: Explosion) => void)[] = [];

/** Hvor mye av dyttet et legeme tar imot (1 = alt). Tunge monstre tar imot mindre. */
export const blastResist: { of: (body: RAPIER.RigidBody) => number } = { of: () => 1 };

/**
 * Dimensjonskuttet: løse ting nær kuttflaten slenges ut til hver sin side,
 * vinkelrett på flaten. `distance` gir avstanden til flaten og hvilken side
 * et punkt ligger på; `normal` er flatens normal.
 */
export function cleaveBodies(
  physics: PhysicsWorld,
  distance: (p: { x: number; y: number; z: number }, out: { dist: number; side: number }) => { dist: number; side: number },
  normal: THREE.Vector3,
  aoe: number,
  speed: number,
  exclude?: RAPIER.RigidBody | null,
): void {
  const d = { dist: 0, side: 1 };
  const hit: [RAPIER.RigidBody, number][] = [];
  physics.world.bodies.forEach((body) => {
    if (!body.isDynamic() || body === exclude) return;
    distance(body.translation(), d);
    if (d.dist <= aoe) hit.push([body, d.side * (1 - (d.dist / aoe) * 0.6)]);
  });
  for (const [body, k] of hit) {
    const m = body.mass() * blastResist.of(body) * speed;
    const com = body.translation();
    body.applyImpulseAtPoint({ x: normal.x * k * m, y: (0.35 + Math.abs(normal.y * k) * 0.3) * Math.abs(k) * m, z: normal.z * k * m }, { x: com.x, y: com.y - 0.1, z: com.z }, true);
  }
}

/**
 * Dytter alle løse ting innenfor smellets radius bort fra `point`.
 * Rapier tillater ikke å endre legemer mens en spørring pågår, så alt
 * samles først og dyttes etterpå.
 */
export function pushBodies(physics: PhysicsWorld, point: THREE.Vector3, e: Explosion): void {
  for (const l of blastListeners) l(point, e);
  const R = physics.rapier;
  const bodies = new Map<number, RAPIER.RigidBody>();
  physics.world.intersectionsWithShape(point, { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(e.radius), (c) => {
    const body = c.parent();
    if (body && body.isDynamic()) bodies.set(body.handle, body);
    return true;
  });
  for (const body of bodies.values()) {
    const com = body.translation();
    const imp = blastImpulse(point, com, body.mass() * blastResist.of(body), e);
    if (!imp) continue;
    // Treffer litt under midten på siden mot smellet, så ting velter og spinner
    toward.set(point.x - com.x, 0, point.z - com.z).normalize().multiplyScalar(0.15);
    body.applyImpulseAtPoint(imp, { x: com.x + toward.x, y: com.y - 0.12, z: com.z + toward.z }, true);
  }
}
