/**
 * Ren bevegelsesmatematikk for spilleren, uten Three.js og Rapier, så den
 * kan testes. All finjustering av «følelsen» ligger i MOVE.
 */
import { tune } from '../balance/tune';
export const MOVE = tune('player', 'MOVE', {
  /** Fart når du går og når du løper (m/s). */
  walkSpeed: 4.6,
  sprintSpeed: 8.2,
  /** Hvor fort du kommer opp i fart, og stopper, på bakken (m/s²). */
  groundAccel: 55,
  groundDecel: 40,
  /** Hvor mye du kan styre i lufta (m/s²). */
  airAccel: 14,
  /** Tyngdekraft (m/s²). */
  gravity: 26,
  /** Fallhastighet med Space holdt nede er lavere: korte trykk gir lave hopp. */
  jumpHeight: 1.35,
  /** Raskeste fart du kan falle med (m/s). */
  maxFallSpeed: 40,
  /** Hopp tillates litt etter at du har gått utfor en kant. */
  coyoteTime: 0.12,
  /** Et hopp-trykk like før landing huskes. */
  jumpBuffer: 0.14,
} as const);

export function jumpVelocity(height = MOVE.jumpHeight, gravity = MOVE.gravity): number {
  return Math.sqrt(2 * gravity * height);
}

/** Flytter `current` mot `target` med maks `maxDelta`. */
export function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(current + maxDelta, target);
  return Math.max(current - maxDelta, target);
}

export interface Vec2 {
  x: number;
  z: number;
}

/**
 * Ny horisontal hastighet. `wish` er ønsket retning (lengde 0–1) i verdens-
 * koordinater. På bakken svinger og stopper vi raskt, i lufta har vi mindre
 * kontroll. `grip` under 1 gjør bakken glatt (våt etter regn): du bruker
 * lengre tid på å komme i gang, svinge og stoppe.
 */
export function horizontalVelocity(vel: Vec2, wish: Vec2, sprint: boolean, grounded: boolean, dt: number, grip = 1, speedMul = 1): Vec2 {
  const speed = (sprint ? MOVE.sprintSpeed : MOVE.walkSpeed) * speedMul;
  const target = { x: wish.x * speed, z: wish.z * speed };
  const moving = wish.x !== 0 || wish.z !== 0;
  // Å stoppe på glatt bakke er verst: du sklir
  const accel = grounded ? (moving ? MOVE.groundAccel * grip : MOVE.groundDecel * grip * grip) : MOVE.airAccel;

  const dx = target.x - vel.x;
  const dz = target.z - vel.z;
  const dist = Math.hypot(dx, dz);
  const step = accel * dt;
  if (dist <= step || dist === 0) return target;
  return { x: vel.x + (dx / dist) * step, z: vel.z + (dz / dist) * step };
}

/** Holder styr på når et hopp er lov (coyote time + hopp-buffer). */
export class JumpState {
  private sinceGrounded = Infinity;
  private sinceJumpPressed = Infinity;
  private jumping = false;

  /**
   * Returnerer ny vertikal hastighet. Kalles hvert fysikk-steg.
   * `jumpPressed` = Space ble trykket dette steget, `jumpHeld` = Space holdes.
   */
  update(vy: number, grounded: boolean, jumpPressed: boolean, jumpHeld: boolean, dt: number): { vy: number; jumped: boolean } {
    this.sinceGrounded = grounded ? 0 : this.sinceGrounded + dt;
    this.sinceJumpPressed = jumpPressed ? 0 : this.sinceJumpPressed + dt;
    if (grounded && vy <= 0) this.jumping = false;

    let jumped = false;
    if (this.sinceJumpPressed <= MOVE.jumpBuffer && this.sinceGrounded <= MOVE.coyoteTime && !this.jumping) {
      vy = jumpVelocity();
      this.jumping = true;
      jumped = true;
      this.sinceJumpPressed = Infinity;
      this.sinceGrounded = Infinity;
    } else if (grounded && vy <= 0) {
      // Står vi på bakken, faller vi ikke. Karakterkontrollerens «snap to
      // ground» holder oss klistret til bakken i nedoverbakker. (Før sendte vi
      // med litt nedover-fart her, men da satte vi oss fast i bratte bakker.)
      vy = 0;
    } else {
      // Slipper du Space tidlig, faller du fortere: lave og høye hopp.
      const g = vy > 0 && !jumpHeld ? MOVE.gravity * 2.2 : MOVE.gravity;
      vy = Math.max(vy - g * dt, -MOVE.maxFallSpeed);
    }
    return { vy, jumped };
  }
}
