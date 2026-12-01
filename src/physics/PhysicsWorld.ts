import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

/**
 * Rapier-verdenen pluss koblingen mellom fysikklegemer og Three.js-mesher.
 * Posisjoner interpoleres mellom forrige og nåværende fysikk-steg, så
 * bevegelser ser glatte ut selv om skjermen har høyere Hz enn fysikken.
 */
interface Link {
  body: RAPIER.RigidBody;
  object: THREE.Object3D;
  prevPos: THREE.Vector3;
  prevRot: THREE.Quaternion;
  currPos: THREE.Vector3;
  currRot: THREE.Quaternion;
  /** Faste og sovende legemer står stille: slipper WASM-kall og slerp til de våkner. */
  settled: boolean;
}

export class PhysicsWorld {
  readonly world: RAPIER.World;
  private links: Link[] = [];
  private readonly events = new RAPIER.EventQueue(true);
  /** Kalles etter hvert steg for harde støt (colliders med CONTACT_FORCE_EVENTS). */
  onContactForce?: (handle1: number, handle2: number, force: number) => void;
  private readonly contactBuf: number[] = [];

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  }

  /** Rapier er WebAssembly og må lastes før bruk. */
  static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    return new PhysicsWorld();
  }

  get rapier(): typeof RAPIER {
    return RAPIER;
  }

  get bodyCount(): number {
    return this.world.bodies.len();
  }

  /** Kobler et fysikklegeme til et 3D-objekt som skal følge det. */
  link(body: RAPIER.RigidBody, object: THREE.Object3D): void {
    const t = body.translation();
    const r = body.rotation();
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    const rot = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    object.position.copy(pos);
    object.quaternion.copy(rot);
    this.links.push({
      body,
      object,
      prevPos: pos.clone(),
      prevRot: rot.clone(),
      currPos: pos.clone(),
      currRot: rot.clone(),
      settled: body.isFixed(),
    });
  }

  step(dt: number): void {
    this.world.timestep = dt;
    for (const l of this.links) {
      if (l.body.isFixed()) {
        l.settled = true;
        continue;
      }
      if (l.body.isSleeping() && l.settled) continue;
      l.prevPos.copy(l.currPos);
      l.prevRot.copy(l.currRot);
    }
    this.world.step(this.events);
    // Samle opp først og håndter etterpå: kode som kjører inne i Rapier sin
    // tilbakekalling må aldri røre fysikkverdenen, og en feil der inne ville
    // låst verdenen for godt («recursive use of an object»).
    const contacts = this.contactBuf;
    contacts.length = 0;
    this.events.drainContactForceEvents((e) => {
      contacts.push(e.collider1(), e.collider2(), e.totalForceMagnitude());
    });
    this.events.drainCollisionEvents(() => undefined);
    if (this.onContactForce) {
      for (let i = 0; i < contacts.length; i += 3) this.onContactForce(contacts[i], contacts[i + 1], contacts[i + 2]);
    }
    for (const l of this.links) {
      if (l.body.isFixed()) {
        l.settled = true;
        continue;
      }
      if (l.body.isSleeping()) {
        if (l.settled) continue;
        const t = l.body.translation();
        const r = l.body.rotation();
        l.prevPos.set(t.x, t.y, t.z);
        l.currPos.set(t.x, t.y, t.z);
        l.prevRot.set(r.x, r.y, r.z, r.w);
        l.currRot.set(r.x, r.y, r.z, r.w);
        l.object.position.copy(l.currPos);
        l.object.quaternion.copy(l.currRot);
        l.settled = true;
        continue;
      }
      l.settled = false;
      const t = l.body.translation();
      const r = l.body.rotation();
      l.currPos.set(t.x, t.y, t.z);
      l.currRot.set(r.x, r.y, r.z, r.w);
    }
  }

  /** Slutter å flytte et 3D-objekt etter et legeme (f.eks. når det er knust). */
  /** Et legeme ble flyttet brått (teleportert): ikke tegn det langs veien. */
  warped(body: RAPIER.RigidBody): void {
    const t = body.translation();
    const r = body.rotation();
    for (const l of this.links) {
      if (l.body !== body) continue;
      l.prevPos.set(t.x, t.y, t.z);
      l.currPos.set(t.x, t.y, t.z);
      l.prevRot.set(r.x, r.y, r.z, r.w);
      l.currRot.set(r.x, r.y, r.z, r.w);
      l.object.position.copy(l.currPos);
      l.object.quaternion.copy(l.currRot);
      l.settled = body.isFixed();
    }
  }

  /** 3D-objektet som følger et legeme, hvis det finnes. */
  objectOf(body: RAPIER.RigidBody): THREE.Object3D | null {
    for (const l of this.links) if (l.body === body) return l.object;
    return null;
  }

  /** Finnes legemet fortsatt i verden (ikke fjernet)? */
  alive(body: RAPIER.RigidBody): boolean {
    return this.world.bodies.contains(body.handle);
  }

  unlink(body: RAPIER.RigidBody): void {
    this.links = this.links.filter((l) => l.body !== body);
  }

  /** Oppdaterer 3D-objektene. `alpha` = hvor langt vi er mot neste fysikk-steg. */
  sync(alpha: number): void {
    for (const l of this.links) {
      if (l.settled) continue;
      l.object.position.lerpVectors(l.prevPos, l.currPos, alpha);
      l.object.quaternion.slerpQuaternions(l.prevRot, l.currRot, alpha);
    }
  }
}
