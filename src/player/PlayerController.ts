import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PLAYER_GROUPS } from '../physics/groups';
import { horizontalVelocity, JumpState } from './movement';

/**
 * Spillerens kropp i fysikkverdenen: en kapsel styrt av Rapiers
 * karakterkontroller, som håndterer kollisjon, trapper og bakker.
 */
export const BODY = {
  radius: 0.35,
  halfHeight: 0.55,
  /** Høyde fra føttene til midten av kapselen. */
  get centerY() {
    return this.halfHeight + this.radius;
  },
  eyeHeight: 1.62,
};

export interface PlayerInput {
  /** Ønsket retning i verden (lengde 0–1). */
  wishX: number;
  wishZ: number;
  sprint: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
}

export class PlayerController {
  /** Hvor mye raskere du går og løper (oppgraderinger). */
  speedMul = 1;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly jump = new JumpState();

  velocity = new THREE.Vector3();
  /** Ekstra forflytning (m/s) dette steget, f.eks. når et svart hull drar i deg. Nullstilles etter hvert steg. */
  readonly drift = new THREE.Vector3();
  grounded = false;
  /** Grep på bakken (1 = tørt, lavere = glatt etter regn). */
  grip = 1;
  /** Siste landing: hvor fort vi falt (brukes til kamera-dupp og lyd senere). */
  lastLandingSpeed = 0;
  justJumped = false;

  /** Fotposisjon forrige og nåværende fysikk-steg, for glatt tegning. */
  readonly prevFeet = new THREE.Vector3();
  readonly feet = new THREE.Vector3();

  constructor(
    private readonly world: RAPIER.World,
    R: typeof RAPIER,
    spawn: THREE.Vector3,
  ) {
    this.body = world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y + BODY.centerY, spawn.z),
    );
    this.collider = world.createCollider(
      R.ColliderDesc.capsule(BODY.halfHeight, BODY.radius).setCollisionGroups(PLAYER_GROUPS),
      this.body,
    );

    this.controller = world.createCharacterController(0.02);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.enableAutostep(0.45, 0.2, false);
    this.controller.enableSnapToGround(0.35);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    // Du sklir aldri av deg selv i bakker: står du, så står du
    this.controller.setMinSlopeSlideAngle((89 * Math.PI) / 180);
    this.controller.setApplyImpulsesToDynamicBodies(true);
    this.controller.setCharacterMass(70);

    this.feet.copy(spawn);
    this.prevFeet.copy(spawn);
  }

  step(input: PlayerInput, dt: number): void {
    this.prevFeet.copy(this.feet);

    const h = horizontalVelocity(
      { x: this.velocity.x, z: this.velocity.z },
      { x: input.wishX, z: input.wishZ },
      input.sprint,
      this.grounded,
      dt,
      this.grip,
      this.speedMul,
    );
    const j = this.jump.update(this.velocity.y, this.grounded, input.jumpPressed, input.jumpHeld, dt);
    this.justJumped = j.jumped;
    this.velocity.set(h.x, j.vy, h.z);

    const desired = { x: (this.velocity.x + this.drift.x) * dt, y: (this.velocity.y + this.drift.y) * dt, z: (this.velocity.z + this.drift.z) * dt };
    const drifting = this.drift.lengthSq() > 1e-6;
    this.drift.set(0, 0, 0);
    this.controller.computeColliderMovement(this.collider, desired, undefined, PLAYER_GROUPS);
    const moved = this.controller.computedMovement();
    const wasGrounded = this.grounded;
    this.grounded = this.controller.computedGrounded();

    // Traff vi noe? Juster farten til det vi faktisk fikk bevege oss.
    if (dt > 0) {
      // Bare når noe faktisk stoppet oss (en vegg, et tre). I en bakke flytter
      // vi oss litt kortere bortover enn ønsket, og det skal ikke bremse farten.
      const want = Math.hypot(desired.x, desired.z);
      const got = Math.hypot(moved.x, moved.z);
      const turned = want > 1e-6 ? (moved.x * desired.x + moved.z * desired.z) / (want * Math.max(got, 1e-6)) : 1;
      if (!drifting && want > 1e-6 && (got < want * 0.6 || turned < 0.9)) {
        this.velocity.x = moved.x / dt;
        this.velocity.z = moved.z / dt;
      }
      // Slo hodet i noe, eller landet
      if (this.velocity.y > 0 && moved.y < desired.y - 1e-4) this.velocity.y = 0;
    }
    if (!wasGrounded && this.grounded) this.lastLandingSpeed = Math.max(0, -this.velocity.y);

    const t = this.body.translation();
    const next = { x: t.x + moved.x, y: t.y + moved.y, z: t.z + moved.z };
    this.body.setNextKinematicTranslation(next);
    this.feet.set(next.x, next.y - BODY.centerY, next.z);
  }

  /** Flytt spilleren direkte (f.eks. ved gjenoppståelse). */
  teleport(feet: THREE.Vector3): void {
    this.body.setTranslation({ x: feet.x, y: feet.y + BODY.centerY, z: feet.z }, true);
    this.feet.copy(feet);
    this.prevFeet.copy(feet);
    this.velocity.set(0, 0, 0);
  }

  /** Horisontal fart (m/s). */
  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  /** Interpolert fotposisjon for tegning. */
  renderFeet(alpha: number, out: THREE.Vector3): THREE.Vector3 {
    return out.lerpVectors(this.prevFeet, this.feet, alpha);
  }

  dispose(): void {
    this.world.removeCharacterController(this.controller);
  }
}
