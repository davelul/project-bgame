import * as THREE from 'three';
import { computePose, footfallsBetween, stridePhasePerMeter, type Foot } from './pose';
import { WizardModel, type WizardOptions } from './WizardModel';

/**
 * Magikeren i verden: modellen pluss animasjon. Snur seg mot retningen den
 * går, og bytter mellom gutt/jente og stav/tryllestav.
 */
export class Wizard {
  readonly group = new THREE.Group();
  model: WizardModel;
  private heading = 0;
  private phase = 0;
  /** Kalles hver gang en fot treffer bakken (for fottrinn-lyd). */
  onFootstep?: (foot: Foot, speed: number) => void;
  private time = 0;
  private landT = 0;
  private wasGrounded = true;

  constructor(options: WizardOptions) {
    this.model = new WizardModel(options);
    this.group.add(this.model.root);
    this.group.name = 'wizard';
  }

  get options(): WizardOptions {
    return this.model.options;
  }

  setOptions(options: WizardOptions): void {
    this.group.remove(this.model.root);
    this.model.dispose();
    this.model = new WizardModel(options);
    this.group.add(this.model.root);
  }

  /** Snur magikeren mot en retning med en gang (samme vinkel som kameraets yaw). */
  face(heading: number): void {
    this.heading = heading;
    this.group.rotation.y = heading;
  }

  /** Lar magikeren snu seg rolig mot en retning. */
  turnTo(heading: number): void {
    this.heading = heading;
  }

  private castT = 0;
  /** Slapp (ragdoll): da styrer fysikken leddene, ikke animasjonen. */
  limp = false;

  /** Rask armbevegelse fremover når en trylleformel kastes. */
  cast(): void {
    this.castT = 0.0001;
  }

  /** Hvor magien kommer ut (krystallen eller spissen av tryllestaven). */
  tipWorld(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.model.weaponTip.getWorldPosition(out);
  }

  /** Lager en kort landings-dukk, sterkere ved hardt fall. */
  land(fallSpeed: number): void {
    if (fallSpeed > 3) this.landT = 0.0001;
  }

  update(feet: THREE.Vector3, vel: THREE.Vector3, grounded: boolean, visibility: number, dt: number): void {
    this.time += dt;
    this.group.visible = visibility > 0.35;
    if (this.limp) return;
    this.group.position.copy(feet);

    const speed = Math.hypot(vel.x, vel.z);
    if (speed > 0.3) this.heading = Math.atan2(-vel.x, -vel.z);
    let diff = this.heading - this.group.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.group.rotation.y += diff * Math.min(1, dt * 12);

    if (grounded) {
      const prev = this.phase;
      this.phase += speed * dt * stridePhasePerMeter(speed);
      if (speed > 0.6) for (const foot of footfallsBetween(prev, this.phase)) this.onFootstep?.(foot, speed);
    }
    if (grounded && !this.wasGrounded && -vel.y > 3) this.landT = 0.0001;
    this.wasGrounded = grounded;
    if (this.landT > 0) {
      this.landT += dt / 0.22;
      if (this.landT >= 1) this.landT = 0;
    }

    const p = computePose({ speed, grounded, vy: vel.y, phase: this.phase, time: this.time, land: this.landT });
    const j = this.model.joints;
    const blend = Math.min(1, dt * 14);
    const set = (obj: THREE.Object3D, axis: 'x' | 'y' | 'z', v: number) => {
      obj.rotation[axis] += (v - obj.rotation[axis]) * blend;
    };

    j.hips.position.y += (0.82 + p.hipsY - j.hips.position.y) * blend;
    set(j.hips, 'z', p.hipsTilt);
    set(j.spine, 'x', -p.spineLean);
    set(j.spine, 'y', p.spineTwist);
    set(j.head, 'x', -p.headPitch - p.spineLean * 0.6);
    set(j.thighL, 'x', p.thighL);
    set(j.thighR, 'x', p.thighR);
    set(j.kneeL, 'x', -p.kneeL);
    set(j.kneeR, 'x', -p.kneeR);
    set(j.shoulderL, 'x', p.shoulderL);
    set(j.shoulderR, 'x', p.shoulderR);
    set(j.shoulderL, 'z', -p.shoulderLOut);
    set(j.shoulderR, 'z', p.shoulderROut);
    set(j.elbowL, 'x', p.elbowL);
    set(j.elbowR, 'x', p.elbowR);
    set(j.skirt, 'x', p.skirtSwing);
    set(j.hat, 'x', 0.08 - p.hatSway);
    if (j.hairBack) set(j.hairBack, 'x', p.skirtSwing * 0.8 + 0.1);
    // Flaskene og skjerfet dingler: de henger etter når du går, og gynger i takt med stegene
    const walk = Math.min(1, speed / 3);
    this.model.dangles.forEach((d, i) => {
      const scarfTail = d.name === 'scarfTail';
      set(d, 'x', (scarfTail ? 0.35 : 0) + walk * (scarfTail ? 0.9 : 0.45) + Math.sin(this.phase * 2 + i * 1.9) * 0.22 * walk + Math.sin(this.time * 1.6 + i * 2.1) * 0.05 + (grounded ? 0 : 0.5));
      set(d, 'z', Math.cos(this.phase + i * 2.3) * 0.3 * walk + Math.sin(this.time * 1.1 + i) * 0.04);
    });
    // Puste: brystet hever seg litt
    j.spine.scale.y = 1 + p.breathe * 0.015;

    // Kast: armen skytes frem og tilbake
    if (this.castT > 0) {
      this.castT += dt / 0.35;
      if (this.castT >= 1) this.castT = 0;
    }
    if (this.castT > 0) {
      const k = this.castT < 0.25 ? this.castT / 0.25 : 1 - (this.castT - 0.25) / 0.75;
      const e = k * k * (3 - 2 * k);
      j.shoulderR.rotation.x += (1.45 - j.shoulderR.rotation.x) * e;
      j.elbowR.rotation.x += (0.15 - j.elbowR.rotation.x) * e;
    }

    // Staven holdes loddrett uansett hvordan armen svinger
    // (tryllestaven peker fremover og litt opp)
    const upright = -(j.shoulderR.rotation.x + j.elbowR.rotation.x + j.spine.rotation.x);
    j.weapon.rotation.x = this.model.options.weapon === 'staff' ? upright : upright + 0.35;

    // Krystallen pulserer
    const crystal = this.model.root.getObjectByName('crystal');
    if (crystal) crystal.rotation.y = this.time * 1.5;
  }
}
