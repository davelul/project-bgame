/**
 * Gravity Crush (antigravitasjon): reglene og klokka, uten grafikk.
 *
 *   1. Når formelen er valgt, lyser sonen der den vil treffe (`aim`).
 *   2. Venstreklikk kaster den der (`cast`).
 *   3. Alle monstrene i sonen mister vekten og svever til værs (`lift`).
 *   4. Etter en kort stund smeller de hardt i bakken (`slam`, så `impact`).
 *
 * Tallene står i gravityMath (`GRAVITY`), det du ser i GravityFx.
 */
import * as THREE from 'three';
import { aimLook, emptyLook, GRAVITY, GRAVITY_T, gravityLook, hitStop, type GravityLook } from './gravityMath';

/** Det som skjer underveis: monstrene løftes, tyngdekraften smeller tilbake, de treffer bakken, og formelen er over. */
export type GravityBeat = 'lift' | 'slam' | 'impact' | 'done';

export class GravityCrush {
  /** Sekunder siden klikket, eller −1 når formelen ikke er i gang. */
  t = -1;
  /** Midten av sonen på bakken. */
  readonly at = new THREE.Vector3();
  /** Sikter du nå (formelen er valgt og klar)? */
  aiming = false;
  private sinceImpact = -1;
  private readonly lookNow = emptyLook();

  get active(): boolean {
    return this.t >= 0;
  }

  /** Står søyla, så de som går inn i den også løftes? */
  get lifting(): boolean {
    return this.t >= GRAVITY_T.lift && this.t < GRAVITY_T.slam - 0.35;
  }

  /** Verdens fart nå (0–1): et kort hogg der alt står nesten stille i smellet. */
  get timeScale(): number {
    return this.sinceImpact < 0 ? 1 : hitStop(this.sinceImpact);
  }

  /** Flytter sonen dit du sikter (så lenge formelen ikke er kastet). */
  aim(x: number, y: number, z: number): void {
    if (this.active) return;
    this.at.set(x, y, z);
    this.aiming = true;
  }

  /** Slutter å sikte (en annen formel er valgt, eller formelen venter). */
  lower(): void {
    this.aiming = false;
  }

  /** Kaster formelen der du sikter. Gir false om den alt er i gang. */
  cast(): boolean {
    if (this.active) return false;
    this.t = 0;
    this.sinceImpact = -1;
    this.aiming = false;
    return true;
  }

  /**
   * Ett steg: `dt` er spillets tid (går sakte i smellet), `real` er ekte tid.
   * Gir det som skjedde i dette steget, i rekkefølge.
   */
  tick(dt: number, real: number = dt): GravityBeat[] {
    const out: GravityBeat[] = [];
    if (this.sinceImpact >= 0) {
      this.sinceImpact += real;
      if (this.sinceImpact > GRAVITY.hitStopTime + 1) this.sinceImpact = -1;
    }
    if (!this.active) return out;
    const before = this.t;
    this.t += dt;
    const crossed = (at: number) => before < at && this.t >= at;
    if (crossed(GRAVITY_T.lift)) out.push('lift');
    if (crossed(GRAVITY_T.slam)) out.push('slam');
    if (crossed(GRAVITY_T.impact)) {
      out.push('impact');
      this.sinceImpact = 0;
    }
    if (this.t >= GRAVITY_T.end) {
      out.push('done');
      this.t = -1;
    }
    return out;
  }

  /** Det effektene skal tegne akkurat nå. */
  look(): GravityLook {
    if (this.active) return gravityLook(this.t, this.lookNow);
    return aimLook(this.lookNow, this.aiming ? 1 : 0);
  }

  reset(): void {
    this.t = -1;
    this.sinceImpact = -1;
    this.aiming = false;
  }
}
