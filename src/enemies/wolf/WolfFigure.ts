import * as THREE from 'three';

import { WOLF_BONES, WolfModel, type WolfAsset, type WolfBone } from './WolfModel';
import {
  add, CH, CHAIN, clamp01, cycleLength, gaitSpeed, LEGS, mix, REST, snarl, SNARL, spring, springStep, stalk, STALK, stand, TAIL, trot, TROT, twoBone, walk, WALK, watch,
  type LegName, type WolfPose,
} from './wolfMath';

/**
 * Ulven i bevegelse. Samme oppskrift som de andre ferdige modellene: posituren
 * er tall (hvor hofta og potene er, og vinklene i rygg, nakke og hode), beina
 * løses fra der potene skal stå, og alt følger posituren gjennom fjærer.
 *
 * Det som er nytt for et firbeint dyr:
 *  - Hvert bein har tre ledd. Mellomfoten (fra håndleddet eller hasen ned til
 *    poten) får vinkelen sin fra gangarten, og de to øverste leddene løses så
 *    poten havner der den skal.
 *  - Skulderbladene skyves opp over ryggen når forbeinet bærer vekt.
 *  - Hodet holdes i ro i forhold til bakken, og kan låse blikket på et mål.
 *  - Halen henger etter ledd for ledd, og lenka i halsbåndet er en pendel.
 */
export type WolfClip = 'idle' | 'watch' | 'stalk' | 'walk' | 'trot' | 'snarl';

/** Et bein med hvilestillingen sin (i modellens rom), og hvor det er akkurat nå. */
interface Rig {
  bone: THREE.Bone;
  parent: Rig | null;
  /** Rotasjonen i modellens rom i hvilestillingen, og den omvendte. */
  rest: THREE.Quaternion;
  restInv: THREE.Quaternion;
  /** Plassen i modellens rom og i forhold til forelderen i hvilestillingen. */
  home: THREE.Vector3;
  offset: THREE.Vector3;
  /** Nå: samlet dreining fra hvilestillingen (i modellens rom), og plassen. */
  d: THREE.Quaternion;
  p: THREE.Vector3;
}

interface Leg {
  name: LegName;
  hind: boolean;
  side: 1 | -1;
  /** Øverste ledd (overarm eller lår), mellomleddet (underarm eller legg), mellomfoten og poten. */
  upper: Rig;
  lower: Rig;
  foot: Rig;
  paw: Rig;
  l1: number;
  l2: number;
  l3: number;
  /** Retningen mellomfoten peker i hvilestillingen. */
  footDir: THREE.Vector3;
}

interface TailJoint {
  rig: Rig;
  /** Aksen halen svinger til siden om (i modellens rom, i hvilestillingen). */
  axis: THREE.Vector3;
  pitch: number;
  yaw: number;
  vPitch: number;
  vYaw: number;
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _j1 = new THREE.Vector3();
const _j2 = new THREE.Vector3();
const _j3 = new THREE.Vector3();
const _p4 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _foot = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const qUpper = new THREE.Quaternion();
const qLower = new THREE.Quaternion();
const qFoot = new THREE.Quaternion();
const qPaw = new THREE.Quaternion();
const qCarry = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const TURN = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);
/** Så mye peker snuten under vannrett i hvilestillingen (rad). */
const HEAD_DROOP = 0.2;

export class WolfFigure {
  /** Settes i verden: står i origo med potene på y = 0 og ser mot −z, som de andre monstrene. */
  readonly group = new THREE.Group();
  readonly model: WolfModel;
  /** Hvor mye større enn modellen (1,1 m over skuldrene) den er i verden. */
  readonly scale: number;
  /** På jakt (1): lav kropp og listende steg. Ellers (0) går og står den oppreist. Glir mykt mellom de to. */
  hunting = 0;
  /** Hvor hardt den jager: 0 = går, 1 = traver. */
  hurry = 0;
  /** Av på lang avstand: da står hale og lenke stille (sparer litt regning når de er mange). */
  jiggle = true;
  /** Hvor blikket er rettet (rad i forhold til kroppen): til venstre (+) og oppover (+). Nakken og hodet følger. */
  readonly gaze = { yaw: 0, pitch: 0 };
  /** Hver gang en pote settes ned: hvilken, og hvor hardt (0–1), til lyd og støv. */
  onStep?: (leg: LegName, weight: number) => void;
  /** Hvor langt i skrittene den er: hele sykluser, venstre bakpote settes ned på hvert hele tall. */
  stride = 0;
  clip: WolfClip = 'idle';
  time = 0;
  /** Posituren slik den er nå (etter fjærene). */
  readonly pose: WolfPose = { ...REST };
  private readonly vel: WolfPose = { ...REST };
  private readonly rigs = {} as Record<WolfBone, Rig>;
  private readonly legs: Leg[];
  private readonly tail: TailJoint[] = [];
  private prowl = 0;
  private moveK = 0;
  private one: { t: number } | null = null;
  private previewSpeed = 0;
  private readonly look = { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0 };
  /** Lenka: de to leddenes ender (i verden), der de var i forrige steg, og lengdene. */
  private readonly link = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly linkWas = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly linkLength: [number, number];
  private linked = false;
  private shown: THREE.Vector3 | null = null;
  private heading: number | null = null;
  private turnRate = 0;

  constructor(asset: WolfAsset, scale = 1) {
    this.scale = scale;
    this.model = new WolfModel(asset);
    // Modellen ser mot +z, monstrene i spillet mot −z
    this.model.root.quaternion.copy(TURN);
    this.group.add(this.model.root);
    this.group.scale.setScalar(scale);
    this.group.name = 'wolf';

    // Hvilestillingen til hvert bein, i modellens rom
    this.model.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.model.root.matrixWorld).invert();
    for (const name of WOLF_BONES) {
      const bone = this.model.bones[name];
      _m.multiplyMatrices(inv, bone.matrixWorld);
      const rest = new THREE.Quaternion().setFromRotationMatrix(_m);
      const home = new THREE.Vector3().setFromMatrixPosition(_m);
      this.rigs[name] = { bone, parent: null, rest, restInv: rest.clone().invert(), home, offset: bone.position.clone(), d: new THREE.Quaternion(), p: home.clone() };
    }
    for (const name of WOLF_BONES) {
      const r = this.rigs[name];
      r.parent = WOLF_BONES.map((n) => this.rigs[n]).find((o) => o.bone === r.bone.parent) ?? null;
    }
    const R = this.rigs;
    const leg = (name: LegName): Leg => {
      const s: 'L' | 'R' = name[1] === 'l' ? 'L' : 'R';
      const hind = name[0] === 'h';
      const upper = hind ? R[`Thigh.${s}`] : R[`UpperArm.${s}`];
      const lower = hind ? R[`Shin.${s}`] : R[`Forearm.${s}`];
      const foot = hind ? R[`Hock.${s}`] : R[`Wrist.${s}`];
      const paw = hind ? R[`HindPaw.${s}`] : R[`FrontPaw.${s}`];
      return {
        name, hind, side: s === 'L' ? 1 : -1, upper, lower, foot, paw,
        l1: upper.home.distanceTo(lower.home), l2: lower.home.distanceTo(foot.home), l3: foot.home.distanceTo(paw.home),
        footDir: new THREE.Vector3().subVectors(paw.home, foot.home).normalize(),
      };
    };
    this.legs = LEGS.map(leg);
    const tailBones = [R.Tail1, R.Tail2, R.Tail3, R.Tail4];
    tailBones.forEach((rig) => {
      // Beinet peker langs sin egen y-akse: svingen til siden går om aksen på tvers av den, i ulvens lengdesnitt
      const t = new THREE.Vector3(0, 1, 0).applyQuaternion(rig.rest);
      this.tail.push({ rig, axis: new THREE.Vector3(0, t.z, -t.y).normalize(), pitch: 0, yaw: 0, vPitch: 0, vYaw: 0 });
    });
    this.linkLength = [R.Chain1.home.distanceTo(R.Chain2.home), CHAIN.tip];
    this.update(0);
  }

  /** Kroppen (modellen og materialene). */
  get body(): WolfModel {
    return this.model;
  }

  /** Lengden på én hel syklus (m i verden) slik den går akkurat nå. */
  private get cycle(): number {
    const calm = cycleLength(WALK) + (cycleLength(STALK) - cycleLength(WALK)) * this.prowl;
    return (calm + (cycleLength(TROT) - calm) * this.hurry) * this.scale;
  }

  /** Naturlig fart (m/s i verden) for gangarten den har nå. */
  get pace(): number {
    const calm = gaitSpeed(WALK) + (gaitSpeed(STALK) - gaitSpeed(WALK)) * this.prowl;
    return (calm + (gaitSpeed(TROT) - calm) * this.hurry) * this.scale;
  }

  /** Farten bakken skal gli med i forhåndsvisningen (m/s). */
  get speed(): number {
    return this.previewSpeed;
  }

  /** Forhåndsvisningen: velg hva den gjør. Knurringen spilles én gang oppå det den holdt på med. */
  play(clip: WolfClip): void {
    if (clip === 'snarl') {
      this.one = { t: 0 };
      return;
    }
    this.clip = clip;
  }

  /** Knurrer: ørene flatt, tennene fram. */
  snarl(): void {
    this.one = { t: 0 };
  }

  /** Knurrer den nå? */
  get busy(): boolean {
    return this.one !== null;
  }

  /**
   * Flytter tiden fram. `groundSpeed` er farten den faktisk har over bakken
   * (m/s i verden): stegene følger den, så potene ikke sklir. Uten fart
   * oppgitt går den i naturlig tempo for det forhåndsvisningen har valgt.
   */
  update(dt: number, groundSpeed?: number): void {
    this.time += dt;
    let speed = groundSpeed;
    if (speed === undefined) {
      this.hunting = this.clip === 'stalk' || this.clip === 'watch' ? 1 : 0;
      this.hurry += ((this.clip === 'trot' ? 1 : 0) - this.hurry) * Math.min(1, dt * 2.5);
    }
    this.prowl += (clamp01(this.hunting) - this.prowl) * Math.min(1, dt * 2.2);
    if (speed === undefined) speed = this.clip === 'idle' || this.clip === 'watch' ? 0 : this.pace;
    else {
      // Gangarten glir etter farten: rundt gangfart går (eller lister) den, opp mot travfart traver den
      const calm = (gaitSpeed(WALK) + (gaitSpeed(STALK) - gaitSpeed(WALK)) * this.prowl) * this.scale;
      const fast = gaitSpeed(TROT) * this.scale;
      const hurry = clamp01((speed - calm * 1.2) / (fast * 0.9 - calm * 1.2));
      this.hurry += (hurry - this.hurry) * Math.min(1, dt * 3);
    }
    const moving = speed > 0.03 * this.scale;
    this.moveK += ((moving ? 1 : 0) - this.moveK) * Math.min(1, dt * (moving ? 3.2 : 4.5));
    if (this.moveK < 0.002) this.moveK = 0;
    this.previewSpeed = speed * (groundSpeed === undefined ? this.moveK : 1);

    // Stegene: så langt den har gått, delt på hvor langt én syklus rekker
    if (this.moveK > 0) {
      const before = this.stride;
      this.stride += (this.previewSpeed * dt) / this.cycle;
      if (this.onStep && this.moveK > 0.3) {
        const offsets = this.hurry > 0.5 ? TROT.offsets : WALK.offsets;
        LEGS.forEach((leg, i) => {
          if (Math.floor(this.stride + offsets[i]!) !== Math.floor(before + offsets[i]!)) this.onStep!(leg, 0.25 + 0.75 * this.hurry);
        });
      }
    }

    let target = this.prowl <= 0.001 ? stand(this.time) : this.prowl >= 0.999 ? watch(this.time) : mix(stand(this.time), watch(this.time), this.prowl);
    if (this.moveK > 0) {
      let gait = this.prowl <= 0.001 ? walk(this.stride) : this.prowl >= 0.999 ? stalk(this.stride) : mix(walk(this.stride), stalk(this.stride), this.prowl);
      if (this.hurry > 0.001) gait = this.hurry >= 0.999 ? trot(this.stride) : mix(gait, trot(this.stride), this.hurry);
      target = mix(target, gait, this.moveK);
    }
    if (this.one) {
      this.one.t += dt;
      target = add(target, snarl(this.one.t));
      if (this.one.t >= SNARL.time) this.one = null;
    }

    if (dt > 0) {
      for (const c of CH) {
        const [omega, zeta] = spring(c);
        const [x, v] = springStep(this.pose[c], this.vel[c], target[c], omega, zeta, dt);
        this.pose[c] = x;
        this.vel[c] = v;
      }
      const L = this.look;
      [L.yaw, L.vYaw] = springStep(L.yaw, L.vYaw, Math.max(-1.1, Math.min(1.1, this.gaze.yaw)), 7, 0.85, dt);
      [L.pitch, L.vPitch] = springStep(L.pitch, L.vPitch, Math.max(-0.5, Math.min(0.6, this.gaze.pitch)), 7, 0.85, dt);
    } else {
      Object.assign(this.pose, target);
      this.look.yaw = this.gaze.yaw;
      this.look.pitch = this.gaze.pitch;
    }
    this.apply(dt);
  }

  /** Hopper rett til posituren uten at fjærene henger etter (når den settes ut i verden). */
  settle(): void {
    for (const c of CH) this.vel[c] = 0;
    for (const t of this.tail) t.pitch = t.yaw = t.vPitch = t.vYaw = 0;
    this.linked = false;
    this.shown = null;
    this.heading = null;
    this.prowl = clamp01(this.hunting);
    this.update(0);
  }

  private euler(x: number, y: number, z: number): THREE.Quaternion {
    return _q2.setFromEuler(_e.set(x, y, z, 'YXZ'));
  }

  /** Setter beinet slik at det er dreid `d` fra hvilestillingen (i modellens rom, uansett hva forelderen gjør). */
  private place(r: Rig, d: THREE.Quaternion): void {
    const par = r.parent!;
    r.d.copy(d);
    r.p.copy(r.home).sub(par.home).applyQuaternion(par.d).add(par.p);
    r.bone.quaternion.copy(par.d).multiply(par.rest).invert().multiply(r.d).multiply(r.rest);
  }

  /** Dreier beinet `delta` (i modellens rom) i forhold til forelderen. */
  private bend(r: Rig, delta: THREE.Quaternion): void {
    this.place(r, _q3.copy(r.parent!.d).multiply(delta));
  }

  private apply(dt: number): void {
    const p = this.pose;
    const R = this.rigs;
    const look = this.look;

    // --- Hofte og rygg -----------------------------------------------------------------
    R.Pelvis.bone.position.set(R.Pelvis.home.x + p.px, R.Pelvis.home.y + p.py, R.Pelvis.home.z + p.pz);
    this.place(R.Pelvis, this.euler(p.prx, p.pry, p.prz));
    R.Pelvis.p.copy(R.Pelvis.bone.position);
    // Ryggen deler bøyen på tre ledd
    const third = this.euler(p.sx / 3, p.sy / 3, p.sz / 3).clone();
    this.bend(R.Spine1, third);
    this.bend(R.Spine2, third);
    this.bend(R.Chest, third);
    // Pusten: brystkassa senker seg litt når den fylles
    R.Chest.bone.position.copy(R.Chest.offset).add(_v.set(0, -0.004 * p.breath, 0).applyQuaternion(R.Spine2.restInv));

    // --- Nakke og hode -----------------------------------------------------------------
    // Nakken tar litt under halvparten av blikket, hodet resten
    const half = this.euler((p.nx - look.pitch * 0.35) / 2, (p.ny + look.yaw * 0.45) / 2, p.nz / 2).clone();
    this.bend(R.Neck1, half);
    this.bend(R.Neck2, half);
    // Hodet holdes i ro i forhold til bakken, ikke nakken
    this.place(R.Head, this.euler(p.hx - look.pitch, p.hy + look.yaw, p.hz));
    // Øynene: snuten peker ned, men blikket er løftet. Pupillene ligger derfor høyt i øyet.
    this.model.eyes((HEAD_DROOP + p.hx - look.pitch) * 0.85 + look.pitch * 0.33, look.yaw * 0.25);
    this.bend(R.Jaw, this.euler(Math.max(-0.06, p.jaw), 0, 0));
    this.bend(R['Ear.L'], this.euler(-p.earL, 0, p.earL * 0.3));
    this.bend(R['Ear.R'], this.euler(-p.earR, 0, -p.earR * 0.3));

    // --- Beina: løses fra der potene står ----------------------------------------------
    for (const leg of this.legs) {
      const n = leg.name;
      if (!leg.hind) this.shoulder(leg, n === 'fl' ? p.scL : p.scR, p[`${n}z`]);
      this.solve(leg, p[`${n}x`], p[`${n}y`], p[`${n}z`], p[`${n}p`], p[`${n}w`]);
    }

    this.sway(dt);
    this.swing(dt);
  }

  /** Skulderbladet: skyves opp når beinet bærer vekt, og vippes fram og tilbake med beinet. */
  private shoulder(leg: Leg, rise: number, reach: number): void {
    const blade = leg.upper.parent!;
    const chest = blade.parent!;
    this.bend(blade, this.euler(-reach * 0.3, 0, 0));
    _v.set(0, rise, 0);
    blade.bone.position.copy(blade.offset).add(_w.copy(_v).applyQuaternion(chest.restInv));
    blade.p.add(_v.applyQuaternion(chest.d));
  }

  private solve(leg: Leg, x: number, y: number, z: number, pitch: number, wrist: number): void {
    const up = leg.upper.parent!;
    // Øverste ledd følger kroppen (skulderbladet eller hofta)
    _j1.copy(leg.upper.home).sub(up.home).applyQuaternion(up.d).add(up.p);
    // Poten står der gangarten sier, uansett hva kroppen gjør
    _p4.set(leg.paw.home.x + leg.side * x, leg.paw.home.y + y, leg.paw.home.z + z);
    // Mellomfoten: vinkelen kommer fra gangarten. Da vet vi hvor håndleddet (eller hasen) må være.
    _foot.copy(leg.footDir).applyAxisAngle(X, wrist);
    _j3.copy(_p4).addScaledVector(_foot, -leg.l3);
    _dir.subVectors(_j3, _j1);
    const { along, out, reach } = twoBone(leg.l1, leg.l2, _dir.length());
    _dir.normalize();
    // Albuen peker bakover, kneet framover, og begge litt ut fra kroppen
    _pole.set(leg.side * (leg.hind ? 0.22 : 0.12), 0, leg.hind ? 1 : -1);
    _perp.copy(_pole).addScaledVector(_dir, -_pole.dot(_dir)).normalize();
    _j2.copy(_j1).addScaledVector(_dir, along).addScaledVector(_perp, out);
    _j3.copy(_j1).addScaledVector(_dir, reach);

    // Hvert ledd: start fra hvilestillingen slik leddet over har dreid den, og rett det inn mot neste ledd
    this.aim(leg.upper, up.d, _v.subVectors(_j2, _j1).normalize(), qUpper);
    leg.upper.bone.quaternion.copy(_q.copy(up.d).multiply(up.rest).invert()).multiply(qUpper);
    this.aim(leg.lower, qCarry.copy(qUpper).multiply(leg.upper.restInv), _v.subVectors(_j3, _j2).normalize(), qLower);
    leg.lower.bone.quaternion.copy(_q.copy(qUpper).invert()).multiply(qLower);
    this.aim(leg.foot, qCarry.copy(qLower).multiply(leg.lower.restInv), _foot, qFoot);
    leg.foot.bone.quaternion.copy(_q.copy(qLower).invert()).multiply(qFoot);
    // Poten ligger flatt uansett hva beinet gjør: bare tærne ned
    qPaw.setFromAxisAngle(X, pitch).multiply(leg.paw.rest);
    leg.paw.bone.quaternion.copy(_q.copy(qFoot).invert()).multiply(qPaw);
  }

  /** Beinets rotasjon i modellens rom når det pekes mot `to`. `carried` er dreiningen det arver fra leddet over. */
  private aim(r: Rig, carried: THREE.Quaternion, to: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
    out.copy(carried).multiply(r.rest);
    // Beina i modellen peker langs sin egen y-akse
    _w.set(0, 1, 0).applyQuaternion(out);
    return out.premultiply(_q.setFromUnitVectors(_w, to));
  }

  /** Halen: hvert ledd følger posituren på sin egen fjær, tregere jo lenger ut. Svinger kroppen, henger halen etter. */
  private sway(dt: number): void {
    const p = this.pose;
    // Hvor fort ulven snur seg (i verden)
    this.group.updateWorldMatrix(true, false);
    const e = this.group.matrixWorld.elements;
    const heading = Math.atan2(e[8]!, e[10]!);
    if (this.heading !== null && dt > 0) {
      const turned = Math.atan2(Math.sin(heading - this.heading), Math.cos(heading - this.heading));
      this.turnRate += (turned / dt - this.turnRate) * Math.min(1, dt * 8);
    } else this.turnRate = 0;
    this.heading = heading;
    const drag = Math.max(-0.5, Math.min(0.5, this.turnRate * 0.16));
    this.tail.forEach((t, i) => {
      const [lift, side, curl, omega, zeta] = TAIL[i]!;
      const pitch = p.tx * lift + p.tc * curl;
      const yaw = p.ty * side + drag * (0.4 + 0.2 * i);
      if (dt > 0 && this.jiggle) {
        [t.pitch, t.vPitch] = springStep(t.pitch, t.vPitch, pitch, omega, zeta, dt);
        [t.yaw, t.vYaw] = springStep(t.yaw, t.vYaw, yaw, omega, zeta, dt);
      } else {
        t.pitch = pitch;
        t.yaw = yaw;
        t.vPitch = t.vYaw = 0;
      }
      this.bend(t.rig, _q2.setFromAxisAngle(t.axis, t.yaw).multiply(_q.setFromAxisAngle(X, t.pitch)));
    });
  }

  /** Lenka i halsbåndet: to ledd som henger i tyngdekraften (i verden) og slenger når ulven beveger seg. */
  private swing(dt: number): void {
    const R = this.rigs;
    const neck = R.Neck2;
    const c1 = R.Chain1;
    const c2 = R.Chain2;
    // Festet i halsbåndet følger nakken
    c1.p.copy(c1.home).sub(neck.home).applyQuaternion(neck.d).add(neck.p);
    this.group.updateWorldMatrix(true, false);
    const world = _m.multiplyMatrices(this.group.matrixWorld, this.model.root.matrix);
    _inv.copy(world).invert();
    const anchor = _j1.copy(c1.p).applyMatrix4(world);
    const [l1, l2] = [this.linkLength[0] * this.scale, this.linkLength[1] * this.scale];
    const [a, b] = this.link;
    const [aWas, bWas] = this.linkWas;
    // Settes den ned et helt annet sted (flyttet i sandkassa), skal ikke lenka slenge etter
    this.group.getWorldPosition(_w);
    if (this.shown && this.shown.distanceToSquared(_w) > 9 * this.scale * this.scale) this.linked = false;
    (this.shown ??= new THREE.Vector3()).copy(_w);
    if (!this.linked || !this.jiggle || dt <= 0) {
      a.copy(anchor).y -= l1;
      b.copy(a).y -= l2;
      aWas.copy(a);
      bWas.copy(b);
      this.linked = true;
    } else {
      const steps = Math.min(8, Math.max(1, Math.ceil(dt / (1 / 120))));
      const h = dt / steps;
      const keep = Math.exp(-CHAIN.drag * h);
      for (let s = 0; s < steps; s++) {
        for (const [at, was] of [[a, aWas], [b, bWas]] as const) {
          _v.subVectors(at, was).multiplyScalar(keep);
          was.copy(at);
          at.add(_v);
          at.y -= CHAIN.gravity * this.scale * h * h;
        }
        for (let pass = 0; pass < 3; pass++) {
          // Leddene er stive: holder lengden sin
          a.sub(anchor).setLength(l1).add(anchor);
          _v.subVectors(b, a);
          const off = (_v.length() - l2) / (_v.length() || 1);
          a.addScaledVector(_v, off * 0.35);
          b.addScaledVector(_v, -off * 0.65);
          a.sub(anchor).setLength(l1).add(anchor);
          // Og de kan ikke gå inn i brystpelsen
          this.guard(a, world);
          this.guard(b, world);
        }
      }
    }
    // Pek de to beina langs lenka
    _j2.copy(a).applyMatrix4(_inv);
    _j3.copy(b).applyMatrix4(_inv);
    this.aim(c1, neck.d, _v.subVectors(_j2, c1.p).normalize(), qUpper);
    c1.bone.quaternion.copy(_q.copy(neck.d).multiply(neck.rest).invert()).multiply(qUpper);
    this.aim(c2, qCarry.copy(qUpper).multiply(c1.restInv), _v.subVectors(_j3, _j2).normalize(), qLower);
    c2.bone.quaternion.copy(_q.copy(qUpper).invert()).multiply(qLower);
  }

  /** Holder et punkt på lenka (i verden) foran brystet. */
  private guard(at: THREE.Vector3, world: THREE.Matrix4): void {
    const chest = this.rigs.Chest;
    // Punktet slik det ligger i forhold til brystet i hvilestillingen
    _foot.copy(at).applyMatrix4(_inv).sub(chest.p).applyQuaternion(_q.copy(chest.d).invert()).add(chest.home);
    if (_foot.z >= CHAIN.guard) return;
    _foot.z = CHAIN.guard;
    at.copy(_foot).sub(chest.home).applyQuaternion(chest.d).add(chest.p).applyMatrix4(world);
  }

  /**
   * Låser blikket på et punkt i verden (null = rett fram igjen). Snuten pekes
   * ikke helt mot målet: ulven ser opp på det under brynene.
   */
  lookAt(point: THREE.Vector3 | null): void {
    if (!point) {
      this.gaze.yaw = this.gaze.pitch = 0;
      return;
    }
    const head = this.rigs.Head;
    this.group.updateWorldMatrix(true, false);
    _inv.multiplyMatrices(this.group.matrixWorld, this.model.root.matrix).invert();
    _v.copy(point).applyMatrix4(_inv).sub(head.p);
    this.gaze.yaw = Math.atan2(_v.x, _v.z) - this.pose.hy;
    // I hvilestillingen peker snuten litt ned (HEAD_DROOP)
    this.gaze.pitch = 0.75 * (Math.atan2(_v.y, Math.hypot(_v.x, _v.z)) + HEAD_DROOP + this.pose.hx);
  }

  /** Der en pote står akkurat nå (verden). */
  pawWorld(name: LegName, out: THREE.Vector3): THREE.Vector3 {
    const p = this.pose;
    const leg = this.legs[LEGS.indexOf(name)]!;
    this.group.updateWorldMatrix(true, false);
    out.set(leg.paw.home.x + leg.side * p[`${name}x`], 0, leg.paw.home.z + p[`${name}z`] + 0.06);
    return out.applyQuaternion(this.model.root.quaternion).applyMatrix4(this.group.matrixWorld);
  }

  /** Snuten (verden): der et bitt treffer, og der blikket går ut fra. */
  muzzleWorld(out: THREE.Vector3): THREE.Vector3 {
    const head = this.rigs.Head;
    this.group.updateWorldMatrix(true, false);
    out.set(0, -0.04, 0.26).applyQuaternion(head.d).add(head.p);
    return out.applyQuaternion(this.model.root.quaternion).applyMatrix4(this.group.matrixWorld);
  }

  /** Rydder opp. Figuren blir stående der den er (en kløyvd ulv tegnes videre som to halvdeler). */
  dispose(): void {
    this.model.dispose();
  }
}
