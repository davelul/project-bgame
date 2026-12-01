import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { CAMERA_GROUPS } from '../physics/groups';
import { BODY } from './PlayerController';

/**
 * Kamera i første- eller tredjeperson. Musa styrer retningen. I tredjeperson
 * står kameraet bak skulderen og trekkes inn hvis et tre eller en stein er i
 * veien. Bytte mellom modusene glir mykt.
 */
export type ViewMode = 'first' | 'third';

export class CameraRig {
  yaw = 0;
  pitch = -0.1;
  mode: ViewMode = 'third';
  /** Vis tredjeperson uansett valgt modus (f.eks. mens magikeren ligger besvimt). */
  forceThird = false;
  /** Minste avstand bak magikeren i tredjeperson (f.eks. når Slimkongen har slukt deg, så du ser ham utenfra). */
  pullBack = 0;
  /**
   * Filmatisk overstyring (ultimaten Eclipse): tilt, avstand bak og ekstra
   * synsfelt blandes inn med `weight` (0–1), og øyet følger `rise` (m) opp
   * når magikeren svever. Tvinger tredjeperson mens den er på.
   */
  readonly cine = { weight: 0, pitch: 0, back: 4.2, fov: 0, rise: 0 };
  /**
   * Myk skulder-/off-side-forskyvning i tredjeperson (f.eks. Solar Beam) som
   * beholder full musestyring, glir jevnt inn/ut og stoppes trygt ved vegger.
   */
  readonly focus = { weight: 0, side: 0, up: 0, back: 0, fov: 0 };
  /** Ønsket avstand bak spilleren i tredjeperson (musehjul). */
  thirdDistance = 4.2;
  /** Grunnfølsomhet, ganges med spillerens innstilling. */
  static readonly BASE_SENSITIVITY = 0.0022;
  sensitivity = CameraRig.BASE_SENSITIVITY;
  invertY = false;

  /** 0 = førsteperson, 1 = tredjeperson. Glir mellom verdiene. */
  private blend = 1;
  private currentDistance = 4.2;
  private bobPhase = 0;
  private bobAmount = 0;
  private landDip = 0;
  private fovKick = 0;
  private focusSide = 0;
  private focusUp = 0;
  private focusBack = 0;
  private focusFov = 0;
  /** Risting (store smell), 0..1. */
  private shakeAmount = 0;
  private shakeTime = 0;
  private baseFov: number;
  private smoothFov: number;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly world: RAPIER.World,
    private readonly R: typeof RAPIER,
  ) {
    this.baseFov = camera.fov;
    this.smoothFov = camera.fov;
  }

  look(dx: number, dy: number): void {
    this.yaw -= dx * this.sensitivity;
    this.pitch -= dy * this.sensitivity * (this.invertY ? -1 : 1);
    const limit = this.mode === 'first' ? 1.5 : 1.25;
    this.pitch = Math.max(-limit, Math.min(this.mode === 'first' ? 1.5 : 0.9, this.pitch));
  }

  /** Setter synsfeltet (grader). Kameraet glir dit. */
  setFov(deg: number): void {
    this.baseFov = deg;
  }

  zoom(steps: number): void {
    this.thirdDistance = Math.max(1.8, Math.min(8, this.thirdDistance + steps * 0.5));
  }

  toggle(): void {
    this.mode = this.mode === 'first' ? 'third' : 'first';
  }

  /** Retningen spilleren skal gå når W holdes (bare horisontalt). */
  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  right(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  /** Et kort hopp i synsfeltet (teleportering). */
  kick(deg: number): void {
    this.fovKick = deg;
  }

  /** Kameraet rister (et stort smell i nærheten). `amount` 0..1. */
  shake(amount: number): void {
    this.shakeAmount = Math.min(1, Math.max(this.shakeAmount, amount));
  }

  /** Kalles når spilleren lander, for en liten dupp i kameraet. */
  land(speed: number): void {
    this.landDip = Math.min(0.35, Math.max(0, (speed - 4) * 0.035));
  }

  update(feet: THREE.Vector3, speed: number, grounded: boolean, sprinting: boolean, dt: number, exclude: RAPIER.Collider): void {
    const cw = this.cine.weight;
    const target = this.mode === 'third' || this.forceThird || cw > 0.01 ? 1 : 0;
    this.blend += (target - this.blend) * Math.min(1, dt * 10);
    if (Math.abs(this.blend - target) < 0.001) this.blend = target;

    // Myk demping for skulder-/off-side-fokus (Solar Beam m.m.)
    const fk = Math.min(1, dt * 7);
    const fw = this.focus.weight * (1 - cw);
    this.focusSide += (this.focus.side * fw - this.focusSide) * fk;
    this.focusUp += (this.focus.up * fw - this.focusUp) * fk;
    this.focusBack += (this.focus.back * fw - this.focusBack) * fk;
    this.focusFov += (this.focus.fov * fw - this.focusFov) * fk;

    // Gange-dupp, mest synlig i førsteperson
    const moving = grounded && speed > 0.5;
    this.bobAmount += ((moving ? Math.min(1, speed / 8) : 0) - this.bobAmount) * Math.min(1, dt * 8);
    this.bobPhase += dt * (speed * 1.9);
    const bob = Math.sin(this.bobPhase) * 0.045 * this.bobAmount * (1 - this.blend * 0.7);
    const sway = Math.cos(this.bobPhase * 0.5) * 0.03 * this.bobAmount * (1 - this.blend);
    this.landDip += (0 - this.landDip) * Math.min(1, dt * 7);

    const eye = new THREE.Vector3(feet.x, feet.y + BODY.eyeHeight + bob - this.landDip + this.cine.rise, feet.z);
    const pitch = this.pitch + (this.cine.pitch - this.pitch) * cw;
    const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, this.yaw, 0, 'YXZ'));

    // Tredjeperson: over skulderen (eller bredere off-side under Solar Beam), trygt stoppet ved vegger/trær
    const shoulder = new THREE.Vector3(0.45 + this.focusSide, 0.15 + this.focusUp, 0).applyQuaternion(rot).multiplyScalar(this.blend);
    const shLen = shoulder.length();
    if (shLen > 0.05) {
      const shDir = shoulder.clone().divideScalar(shLen);
      const shHit = this.world.castRay(new this.R.Ray(eye, shDir), shLen + 0.25, true, undefined, CAMERA_GROUPS, exclude);
      if (shHit) shoulder.multiplyScalar(Math.max(0, shHit.timeOfImpact - 0.25) / shLen);
    }
    const pivot = eye.clone().add(shoulder);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(rot);
    const baseDist = Math.max(1.6, Math.max(this.thirdDistance, this.pullBack) + this.focusBack);
    let wanted = (baseDist * (1 - cw) + this.cine.back * cw) * this.blend;

    // Ikke la kameraet gå gjennom trær og steiner
    if (wanted > 0.01) {
      const ray = new this.R.Ray(pivot, back);
      const hit = this.world.castRay(ray, wanted + 0.3, true, undefined, CAMERA_GROUPS, exclude);
      if (hit) wanted = Math.max(0.2, Math.min(wanted, hit.timeOfImpact - 0.3));
    }
    // Trekk inn raskt, slipp ut rolig
    const k = wanted < this.currentDistance ? 25 : 4;
    this.currentDistance += (wanted - this.currentDistance) * Math.min(1, dt * k);

    this.camera.position.copy(pivot).addScaledVector(back, this.currentDistance);
    this.camera.quaternion.copy(rot);
    this.camera.rotateZ(sway * 0.3);
    if (this.shakeAmount > 0) {
      // Ujevn risting som dør ut: summen av noen sinuser i ulikt tempo
      this.shakeTime += dt;
      const t = this.shakeTime;
      const a = this.shakeAmount * this.shakeAmount * 0.045;
      this.camera.rotateX(a * (Math.sin(t * 47) * 0.6 + Math.sin(t * 83 + 1.3) * 0.4));
      this.camera.rotateY(a * (Math.sin(t * 53 + 2.1) * 0.6 + Math.sin(t * 71 + 0.4) * 0.4));
      this.camera.rotateZ(a * 0.5 * Math.sin(t * 61 + 0.9));
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * 0.9);
    }

    // Litt større synsfelt når du løper eller kanaliserer solstrålen
    const fov = this.baseFov + (sprinting && speed > 6 ? 7 : 0);
    this.fovKick *= Math.exp(-dt * 6);
    if (this.fovKick < 0.05) this.fovKick = 0;
    this.smoothFov += (fov - this.smoothFov) * Math.min(1, dt * 6);
    const wantFov = this.smoothFov + this.fovKick + this.focusFov * this.blend + this.cine.fov * cw;
    if (Math.abs(this.camera.fov - wantFov) > 0.01) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Hvor synlig spillerens egen kropp skal være (0 i førsteperson). */
  get bodyVisibility(): number {
    return this.blend;
  }
}
