import * as THREE from 'three';
import { Apprentice } from './apprentice/Apprentice';
import { GAITS, gaitSpeed, type CastKind, type ClipName } from './apprentice/poses';
import { MeshyBody, type MeshyAsset } from './meshy/MeshyBody';
import type { RagdollBones } from './Ragdoll';

export type Foot = 'left' | 'right';

/** Hvilken bevegelse hver trylleformel bruker (korte utgaver av de store trylleanimasjonene). */
const CASTS: Record<string, CastKind> = {
  force: 'thrust',
  shield: 'raise',
  teleport: 'snap',
  cut: 'cut',
  meteor: 'slam',
  void: 'claw',
};

type GaitName = 'walk' | 'run' | 'sprint' | 'backpedal';
const NATURAL: Record<GaitName, number> = {
  walk: gaitSpeed(GAITS.walk),
  run: gaitSpeed(GAITS.run),
  sprint: gaitSpeed(GAITS.sprint),
  backpedal: gaitSpeed(GAITS.backpedal),
};

/** Hvilken gangart som passer farten (m/s). Litt treghet i grensene, så han ikke vipper mellom to. */
export function gaitFor(speed: number, current: ClipName, backpedal = false): ClipName {
  const sticky = (limit: number, above: ClipName) => limit + (current === above ? -0.25 : 0.25);
  if (speed < (current === 'idle' ? 0.35 : 0.2)) return 'idle';
  if (backpedal) return 'backpedal';
  if (speed < sticky(2.2, 'run')) return 'walk';
  if (speed < sticky(6.4, 'sprint')) return 'run';
  return 'sprint';
}

/**
 * Hvor fort gangarten spilles for at stegene skal passe farten. Følger ikke
 * farten helt (da ville beina gått som trommestikker), men nok til at føttene
 * ikke ser ut til å skli.
 */
export function paceFor(speed: number, gait: GaitName): number {
  return Math.min(1.5, Math.max(0.65, Math.pow(speed / NATURAL[gait], 0.6)));
}

/**
 * Magikeren i verden: lærlingen (modell + animasjon) styrt av spilleren.
 * Velger stå, gå, løpe, sprint, backpedal, hopp og fall ut fra farten, snur seg
 * mot retningen han går (eller mot siktet under backpedal), og gjør en kort
 * tryllebevegelse når en formel kastes.
 */
export class Wizard {
  readonly who = new Apprentice();
  readonly group = this.who.group;
  /** Leddene fysikken tar over når han besvimer. */
  readonly bones: RagdollBones;
  /** Kalles hver gang en fot treffer bakken (for fottrinn-lyd). */
  onFootstep?: (foot: Foot, speed: number) => void;
  /** Holdes oppe av noe (slukt av Slimkongen, grepet av trollet): svever i stedet for å gå. */
  floating = false;
  private heading = 0;
  private airT = 0;
  private stride = -1;
  private isLimp = false;
  private readonly last = new THREE.Vector3();
  private placed = false;
  /** TEST: kroppen fra Meshy, som følger animasjonen i stedet for kroppen vi bygger i kode. */
  private body: MeshyBody | null = null;

  constructor() {
    this.group.name = 'wizard';
    const j = this.who.model.joints;
    this.bones = { hips: j.pelvis, spine: j.spine, head: j.head, shoulderL: j.shoulderL, shoulderR: j.shoulderR, elbowL: j.elbowL, elbowR: j.elbowR, thighL: j.thighL, thighR: j.thighR, kneeL: j.kneeL, kneeR: j.kneeR };
    this.who.update(1 / 60);
  }

  /**
   * TEST: bytter kroppen til modellen fra Meshy (eller tilbake til den vi bygger
   * i kode med `null`). Animasjonen, staven og effektene er de samme.
   */
  useMeshy(asset: MeshyAsset | null): void {
    this.body?.dispose();
    this.body = asset ? new MeshyBody(asset, this.who) : null;
    this.body?.update(0, this.isLimp);
  }

  get meshy(): MeshyBody | null {
    return this.body;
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

  /** Slapp (ragdoll): da styrer fysikken leddene, ikke animasjonen. */
  get limp(): boolean {
    return this.isLimp;
  }

  set limp(on: boolean) {
    if (on === this.isLimp) return;
    this.isLimp = on;
    const m = this.who.model;
    // Staven følger hånden mens han er slapp, og tilbake i animasjonen når han våkner
    if (on) m.joints.handR.attach(m.joints.staff);
    else {
      m.root.attach(m.joints.staff);
      m.joints.staff.scale.set(1, 1, 1);
      this.who.resetLoose();
      this.who.setLoop('idle', true);
    }
  }

  /** Kort tryllebevegelse oppå det han ellers gjør. `spell` er formelens id. */
  cast(spell = 'force'): void {
    this.who.cast(CASTS[spell] ?? 'thrust');
  }

  /** Rett over venstre håndflate, der ildkula tennes. */
  palmWorld(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    if (this.body) this.body.palmWorld('L', out);
    else this.who.model.joints.handL.getWorldPosition(out);
    out.y += 0.07;
    return out;
  }

  /** Hvor magien kommer ut (toppen av staven). */
  tipWorld(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.who.tipWorld(out);
  }

  /** Hardt nedslag mens han står nesten stille: knærne tar imot støtet. */
  land(fallSpeed: number): void {
    if (fallSpeed > 5 && this.who.clip !== 'land') this.who.play('land');
  }

  update(
    feet: THREE.Vector3,
    vel: THREE.Vector3,
    grounded: boolean,
    visibility: number,
    dt: number,
    backpedal = false,
    aimYaw?: number,
  ): void {
    this.group.visible = visibility > 0.35;
    if (this.isLimp) {
      this.who.sway(dt);
      this.body?.update(dt, true);
      return;
    }
    // Teleport eller ny runde: det som dingler skal ikke slenge av gårde
    if (!this.placed || this.last.distanceToSquared(feet) > 9) this.who.resetLoose();
    this.placed = true;
    this.last.copy(feet);
    this.group.position.copy(feet);

    const speed = Math.hypot(vel.x, vel.z);
    if (backpedal && aimYaw !== undefined) this.heading = aimYaw;
    else if (speed > 0.3) this.heading = Math.atan2(-vel.x, -vel.z);
    let diff = this.heading - this.group.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.group.rotation.y += diff * Math.min(1, dt * 12);

    const who = this.who;
    this.airT = grounded ? 0 : this.airT + dt;
    let want: ClipName;
    if (this.floating) want = 'hover';
    else if (this.airT > 0.08) want = vel.y > -1.5 ? 'rise' : 'fall';
    else want = gaitFor(speed, who.clip, backpedal);
    // Begynner han å gå midt i landingen, går han videre med en gang
    who.setLoop(want, who.clip === 'land' && want !== 'idle');
    if (want === 'walk' || want === 'run' || want === 'sprint' || want === 'backpedal') who.pace = paceFor(speed, want);

    who.update(dt, vel);
    this.body?.update(dt);

    // Fottrinn: venstre fot treffer bakken ved hele steg, høyre midt imellom
    const s = who.stride;
    if (s >= 0 && this.stride >= 0 && s > this.stride && grounded && speed > 0.6) {
      const a = Math.floor(this.stride * 2);
      const b = Math.floor(s * 2);
      if (b > a) this.onFootstep?.(b % 2 === 0 ? 'left' : 'right', speed);
    }
    this.stride = s;
  }
}
