import * as THREE from 'three';

import { GLUTTON_BONES, GluttonModel, type GluttonAsset, type GluttonBone } from './GluttonModel';
import {
  add, CH, chomp, CHOMP, clamp01, cycleLength, gaitSpeed, idle, mawAngles, mix, REST, roar, ROAR, SOFT, spring, springStep, trot, TROT, waddle, WADDLE,
  type GluttonPose,
} from './gluttonMath';

/**
 * Storeteren i bevegelse. Samme oppskrift som skogstrollet: posituren er tall
 * (hvor hofta og føttene er, og vinklene i rygg, hode og armer), beina løses
 * fra der føttene skal stå, og alt følger posituren gjennom fjærer.
 *
 * Forskjellen er at kroppen er en ferdig modell med sitt eget skjelett. Hvert
 * bein får derfor vinklene sine i modellens rom (fram, opp, til siden), uansett
 * hvilken vei beinet selv peker, og de myke beina i mage, flanker, bryst og
 * rumpe henger etter kroppen på hver sin fjær, så flesket disser.
 */
export type GluttonClip = 'idle' | 'walk' | 'run' | 'chomp' | 'roar';

/** Et bein med hvilestillingen sin (i modellens rom). */
interface Rig {
  bone: THREE.Bone;
  /** Rotasjonen i forhold til forelderen i hvilestillingen. */
  local: THREE.Quaternion;
  /** Rotasjonen i modellens rom i hvilestillingen, og den omvendte. */
  rest: THREE.Quaternion;
  restInv: THREE.Quaternion;
  /** Plassen i modellens rom og i forhold til forelderen i hvilestillingen. */
  home: THREE.Vector3;
  offset: THREE.Vector3;
}

interface Leg {
  thigh: Rig;
  shin: Rig;
  foot: Rig;
  toes: Rig;
  l1: number;
  l2: number;
  side: 1 | -1;
}

interface Soft {
  rig: Rig;
  parent: Rig;
  omega: number;
  zeta: number;
  max: number;
  /** Punktet som svinger (i verden), og farten. */
  x: THREE.Vector3;
  v: THREE.Vector3;
  started: boolean;
  /** Hvor pusten skyver det (i forelderens rom). */
  breath: THREE.Vector3;
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _hip = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _ankle = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const TURN = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);

export class GluttonFigure {
  /** Settes i verden: står i origo med føttene på y = 0 og ser mot −z, som de andre monstrene. */
  readonly group = new THREE.Group();
  readonly model: GluttonModel;
  /** Hvor mye større enn modellen (3 m høy) den er i verden. */
  readonly scale: number;
  /** Hvor hardt den jager: 0 = vagger, 1 = lunter. */
  hurry = 0;
  /** Av på lang avstand: da står flesket stille (sparer litt regning når de er mange). */
  jiggle = true;
  /** Foten som ble satt ned i denne oppdateringen (1 venstre, −1 høyre, 0 ingen). */
  stepped: -1 | 0 | 1 = 0;
  /** Hver gang en fot settes ned: hvilken (1 venstre, −1 høyre) og hvor hardt (0–1), til lyd og støv. */
  onStep?: (side: -1 | 1, weight: number) => void;
  /** Hvor langt i skrittene den er: hele sykluser, venstre fot settes ned på hvert hele tall. */
  stride = 0;
  /** Kalles når magemunnen smeller igjen i et glefs. */
  onBite: (() => void) | null = null;
  clip: GluttonClip = 'idle';
  time = 0;
  /** Posituren slik den er nå (etter fjærene). */
  readonly pose: GluttonPose = { ...REST };
  private readonly vel: GluttonPose = { ...REST };
  private readonly rigs = {} as Record<GluttonBone, Rig>;
  private readonly legs: Record<'L' | 'R', Leg>;
  private readonly soft: Soft[] = [];
  private moveK = 0;
  private shown: THREE.Vector3 | null = null;
  private one: { kind: 'chomp' | 'roar'; t: number; bitten: boolean } | null = null;
  private previewSpeed = 0;
  /** Samlet dreining i modellens rom for beina vi regner videre fra. */
  private readonly dPelvis = new THREE.Quaternion();
  private readonly dAbdomen = new THREE.Quaternion();
  private readonly dSpine = new THREE.Quaternion();
  private readonly dChest = new THREE.Quaternion();
  private readonly dNeck = new THREE.Quaternion();
  private readonly pelvisAt = new THREE.Vector3();

  constructor(asset: GluttonAsset, scale = 1) {
    this.scale = scale;
    this.model = new GluttonModel(asset);
    // Modellen ser mot +z, monstrene i spillet mot −z
    this.model.root.quaternion.copy(TURN);
    this.group.add(this.model.root);
    this.group.scale.setScalar(scale);
    this.group.name = 'glutton';

    // Hvilestillingen til hvert bein, i modellens rom
    this.model.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.model.root.matrixWorld).invert();
    for (const name of GLUTTON_BONES) {
      const bone = this.model.bones[name];
      _m.multiplyMatrices(inv, bone.matrixWorld);
      const rest = new THREE.Quaternion().setFromRotationMatrix(_m);
      this.rigs[name] = {
        bone,
        local: bone.quaternion.clone(),
        rest,
        restInv: rest.clone().invert(),
        home: new THREE.Vector3().setFromMatrixPosition(_m),
        offset: bone.position.clone(),
      };
    }
    const leg = (s: 'L' | 'R'): Leg => {
      const thigh = this.rigs[`Thigh.${s}`];
      const shin = this.rigs[`Shin.${s}`];
      const foot = this.rigs[`Foot.${s}`];
      return { thigh, shin, foot, toes: this.rigs[`Toes.${s}`], l1: thigh.home.distanceTo(shin.home), l2: shin.home.distanceTo(foot.home), side: s === 'L' ? 1 : -1 };
    };
    this.legs = { L: leg('L'), R: leg('R') };
    for (const [name, omega, zeta, max] of SOFT) {
      const rig = this.rigs[name as GluttonBone];
      const parent = rig.bone.parent === this.rigs.Pelvis.bone ? this.rigs.Pelvis : rig.bone.parent === this.rigs.Chest.bone ? this.rigs.Chest : this.rigs.Abdomen;
      // Pusten skyver magen og brystet fram og flankene ut
      const breath = name === 'Soft.Belly' ? new THREE.Vector3(0, 0.006, 0.035) : name.includes('Pectoral') ? new THREE.Vector3(0, 0.008, 0.016) : name.includes('Flank') ? new THREE.Vector3(Math.sign(rig.home.x) * 0.014, 0, 0.004) : new THREE.Vector3();
      this.soft.push({ rig, parent, omega, zeta, max, x: new THREE.Vector3(), v: new THREE.Vector3(), started: false, breath });
    }
    this.update(0);
  }

  /** Kroppen (modellen og materialene). */
  get body(): GluttonModel {
    return this.model;
  }

  /** Naturlig fart (m/s i verden) for gangarten den har nå. */
  get pace(): number {
    return (cycleLength(WADDLE) * WADDLE.freq * (1 - this.hurry) + cycleLength(TROT) * TROT.freq * this.hurry) * this.scale;
  }

  /** Farten bakken skal gli med i forhåndsvisningen (m/s). */
  get speed(): number {
    return this.previewSpeed;
  }

  /** Forhåndsvisningen: velg hva den gjør. Glefs og brøl spilles én gang oppå det den holdt på med. */
  play(clip: GluttonClip): void {
    if (clip === 'chomp' || clip === 'roar') {
      this.one = { kind: clip, t: 0, bitten: false };
      return;
    }
    this.clip = clip;
  }

  /** Glefser med magemunnen (smeller igjen etter `CHOMP.bite` sekunder). */
  chomp(): void {
    this.one = { kind: 'chomp', t: 0, bitten: false };
  }

  roar(): void {
    this.one = { kind: 'roar', t: 0, bitten: false };
  }

  /** Spiller den et glefs eller et brøl nå? */
  get busy(): boolean {
    return this.one !== null;
  }

  /**
   * Flytter tiden fram. `groundSpeed` er farten den faktisk har over bakken
   * (m/s i verden): stegene følger den, så føttene ikke sklir. Uten fart
   * oppgitt går den i naturlig tempo for det forhåndsvisningen har valgt.
   */
  update(dt: number, groundSpeed?: number): void {
    this.time += dt;
    let speed = groundSpeed;
    if (speed === undefined) {
      this.hurry += ((this.clip === 'run' ? 1 : 0) - this.hurry) * Math.min(1, dt * 2.5);
      speed = this.clip === 'idle' ? 0 : this.pace;
    } else {
      // Gangarten glir etter farten: rundt gangfart vagger den, opp mot løpsfart lunter den
      const walk = gaitSpeed(WADDLE) * this.scale;
      const run = gaitSpeed(TROT) * this.scale;
      const hurry = clamp01((speed - walk * 1.12) / (run * 0.92 - walk * 1.12));
      this.hurry += (hurry - this.hurry) * Math.min(1, dt * 2.4);
    }
    const moving = speed > 0.03 * this.scale;
    this.moveK += ((moving ? 1 : 0) - this.moveK) * Math.min(1, dt * (moving ? 3.2 : 4.5));
    if (this.moveK < 0.002) this.moveK = 0;
    this.previewSpeed = speed * (groundSpeed === undefined ? this.moveK : 1);

    // Stegene: så langt den har gått, delt på hvor langt én syklus rekker
    this.stepped = 0;
    if (this.moveK > 0) {
      const length = (cycleLength(WADDLE) * (1 - this.hurry) + cycleLength(TROT) * this.hurry) * this.scale;
      const before = Math.floor(this.stride * 2);
      this.stride += (this.previewSpeed * dt) / length;
      const after = Math.floor(this.stride * 2);
      if (after !== before && this.moveK > 0.3) {
        this.stepped = after % 2 === 0 ? 1 : -1;
        this.onStep?.(this.stepped, 0.6 + 0.4 * this.hurry);
      }
    }

    let target = idle(this.time);
    if (this.moveK > 0) {
      const gait = this.hurry <= 0.001 ? waddle(this.stride) : this.hurry >= 0.999 ? trot(this.stride) : mix(waddle(this.stride), trot(this.stride), this.hurry);
      target = mix(target, gait, this.moveK);
    }
    if (this.one) {
      this.one.t += dt;
      const o = this.one;
      target = add(target, o.kind === 'chomp' ? chomp(o.t) : roar(o.t));
      if (o.kind === 'chomp' && !o.bitten && o.t >= CHOMP.bite) {
        o.bitten = true;
        this.onBite?.();
      }
      if (o.t >= (o.kind === 'chomp' ? CHOMP.time : ROAR.time)) this.one = null;
    }

    if (dt > 0) {
      for (const c of CH) {
        const [omega, zeta] = spring(c);
        const [x, v] = springStep(this.pose[c], this.vel[c], target[c], omega, zeta, dt);
        this.pose[c] = x;
        this.vel[c] = v;
      }
    } else Object.assign(this.pose, target);
    this.apply(dt);
  }

  /** Hopper rett til posituren uten at fjærene henger etter (når den settes ut i verden). */
  settle(): void {
    for (const c of CH) this.vel[c] = 0;
    for (const s of this.soft) s.started = false;
    this.shown = null;
    this.update(0);
  }

  /** Setter beinets rotasjon ut fra dreiningen `delta` i modellens rom, i forhold til forelderen. */
  private turn(r: Rig, delta: THREE.Quaternion): void {
    r.bone.quaternion.copy(r.local).multiply(_q.copy(r.restInv).multiply(delta).multiply(r.rest));
  }

  private euler(x: number, y: number, z: number): THREE.Quaternion {
    return _q2.setFromEuler(_e.set(x, y, z, 'YXZ'));
  }

  private apply(dt: number): void {
    const p = this.pose;
    const R = this.rigs;

    // --- Hofte, rygg og hode --------------------------------------------------------
    this.dPelvis.copy(this.euler(p.prx, p.pry, p.prz));
    this.pelvisAt.set(R.Pelvis.home.x + p.px, R.Pelvis.home.y + p.py, R.Pelvis.home.z + p.pz);
    R.Pelvis.bone.position.copy(this.pelvisAt);
    this.turn(R.Pelvis, this.dPelvis);
    // Magen og ryggen deler bøyen mellom seg
    const half = this.euler(p.sx * 0.5, p.sy * 0.5, p.sz * 0.5).clone();
    this.turn(R.Abdomen, half);
    this.dAbdomen.copy(this.dPelvis).multiply(half);
    this.turn(R.Spine, half);
    this.dSpine.copy(this.dAbdomen).multiply(half);
    const chest = this.euler(p.cx, p.cy, p.cz).clone();
    this.turn(R.Chest, chest);
    this.dChest.copy(this.dSpine).multiply(chest);
    const neck = this.euler(p.hx * 0.4, p.hy * 0.4, p.hz * 0.4).clone();
    this.turn(R.Neck, neck);
    this.dNeck.copy(this.dChest).multiply(neck);
    this.turn(R.Head, this.euler(p.hx * 0.6, p.hy * 0.6, p.hz * 0.6));

    // --- Magemunnen -----------------------------------------------------------------
    const maw = mawAngles(p.maw);
    this.turn(R['Maw.Upper'], this.euler(maw.upper, 0, 0));
    this.turn(R['Maw.Lower'], this.euler(maw.lower, 0, 0));

    // --- Armene: skulderen løftes litt med armen, så albue og håndledd ---------------
    for (const s of ['L', 'R'] as const) {
      const side = s === 'L' ? 1 : -1;
      const ax = s === 'L' ? p.aLx : p.aRx;
      const az = s === 'L' ? p.aLz : p.aRz;
      const e = s === 'L' ? p.eL : p.eR;
      const w = s === 'L' ? p.wL : p.wR;
      this.turn(R[`Clavicle.${s}`], this.euler(-ax * 0.15, 0, side * az * 0.25));
      this.turn(R[`UpperArm.${s}`], this.euler(-ax * 0.85, 0, side * az * 0.75));
      // Albuen bøyer underarmen fram og litt inn foran magen
      this.turn(R[`Forearm.${s}`], this.euler(-e, -side * e * 0.18, 0));
      this.turn(R[`Hand.${s}`], this.euler(-w, 0, 0));
    }

    // --- Beina: løses fra der føttene står ------------------------------------------
    this.solve(this.legs.L, p.lx, p.ly, p.lz, p.lp, p.lyaw);
    this.solve(this.legs.R, p.rx, p.ry, p.rz, p.rp, p.ryaw);

    // --- Flesket -------------------------------------------------------------------
    this.wobble(dt, p.breath);
  }

  private solve(leg: Leg, fx: number, fy: number, fz: number, pitch: number, yaw: number): void {
    const R = this.rigs;
    // Hofteleddet følger hofta
    _hip.copy(leg.thigh.home).sub(R.Pelvis.home).applyQuaternion(this.dPelvis).add(this.pelvisAt);
    _ankle.set(leg.foot.home.x + fx, leg.foot.home.y + fy, leg.foot.home.z + fz);
    _dir.subVectors(_ankle, _hip);
    const reach = leg.l1 + leg.l2;
    const d = Math.min(Math.max(_dir.length(), 0.05), reach * 0.9995);
    _dir.normalize();
    // Kneet peker fram og ut til siden
    _pole.set(leg.side * 0.5, 0, 1).applyQuaternion(this.dPelvis);
    _perp.copy(_pole).addScaledVector(_dir, -_pole.dot(_dir)).normalize();
    const x = (leg.l1 * leg.l1 - leg.l2 * leg.l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, leg.l1 * leg.l1 - x * x));
    _knee.copy(_hip).addScaledVector(_dir, x).addScaledVector(_perp, h);
    _ankle.copy(_hip).addScaledVector(_dir, d);

    // Låret: start fra hvilestillingen (slik hofta har dreid den), og rett det inn mot kneet
    const thigh = this.aim(leg.thigh, this.dPelvis, _v.subVectors(_knee, _hip).normalize(), qThigh);
    leg.thigh.bone.quaternion.copy(_q.copy(this.dPelvis).multiply(R.Pelvis.rest).invert()).multiply(thigh);
    // Leggen: start fra slik låret har dreid den
    dLimb.copy(thigh).multiply(leg.thigh.restInv);
    const shin = this.aim(leg.shin, dLimb, _v.subVectors(_ankle, _knee).normalize(), qShin);
    leg.shin.bone.quaternion.copy(_q.copy(thigh).invert()).multiply(shin);
    // Foten står flatt uansett hva hofta gjør: bare tå-ned og tå-ut
    qFoot.setFromEuler(_e.set(pitch, leg.side * yaw, 0, 'YXZ')).multiply(leg.foot.rest);
    leg.foot.bone.quaternion.copy(_q.copy(shin).invert()).multiply(qFoot);
    // Tærne blir liggende i bakken når hælen løftes
    this.turn(leg.toes, this.euler(-Math.max(0, pitch) * 0.9, 0, 0));
  }

  /** Beinets rotasjon i modellens rom når det pekes mot `to`. `carried` er dreiningen det arver fra forelderen. */
  private aim(r: Rig, carried: THREE.Quaternion, to: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
    out.copy(carried).multiply(r.rest);
    // Beina i modellen peker langs sin egen y-akse
    _w.set(0, 1, 0).applyQuaternion(out);
    return out.premultiply(_q.setFromUnitVectors(_w, to));
  }

  /** De myke beina henger etter kroppen på hver sin fjær (i verden, så også snuing og bråstopp setter flesket i sving). */
  private wobble(dt: number, breath: number): void {
    this.group.updateWorldMatrix(true, false);
    const world = _m.multiplyMatrices(this.group.matrixWorld, this.model.root.matrix);
    // Settes den ned et helt annet sted (flyttet i sandkassa), skal ikke flesket slenge etter
    this.group.getWorldPosition(_w);
    if (this.shown && this.shown.distanceToSquared(_w) > 9 * this.scale * this.scale) for (const s of this.soft) s.started = false;
    (this.shown ??= new THREE.Vector3()).copy(_w);
    const groupQ = this.group.getWorldQuaternion(qGroup).multiply(this.model.root.quaternion);
    for (const s of this.soft) {
      const d = s.parent === this.rigs.Pelvis ? this.dPelvis : s.parent === this.rigs.Chest ? this.dChest : this.dAbdomen;
      // Der beinet ville vært uten svinging, i modellens rom og i verden
      const parentAt = s.parent === this.rigs.Pelvis ? this.pelvisAt : this.jointAt(s.parent, _v);
      _dir.copy(s.rig.home).sub(s.parent.home).applyQuaternion(d).add(parentAt).applyMatrix4(world);
      if (!s.started || !this.jiggle || dt <= 0) {
        s.x.copy(_dir);
        s.v.set(0, 0, 0);
        s.started = true;
      } else {
        const h = Math.min(dt, 0.25 / s.omega);
        let left = dt;
        while (left > 1e-6) {
          const k = Math.min(h, left);
          s.v.x += (s.omega * s.omega * (_dir.x - s.x.x) - 2 * s.zeta * s.omega * s.v.x) * k;
          s.v.y += (s.omega * s.omega * (_dir.y - s.x.y) - 2 * s.zeta * s.omega * s.v.y) * k;
          s.v.z += (s.omega * s.omega * (_dir.z - s.x.z) - 2 * s.zeta * s.omega * s.v.z) * k;
          s.x.addScaledVector(s.v, k);
          left -= k;
        }
      }
      // Hvor langt det henger etter, tilbake i forelderens rom
      _perp.subVectors(s.x, _dir).divideScalar(this.scale);
      const far = _perp.length();
      if (far > s.max) {
        _perp.multiplyScalar(s.max / far);
        s.x.copy(_dir).addScaledVector(_perp, this.scale);
      }
      _perp.applyQuaternion(_q.copy(groupQ).invert()).applyQuaternion(_q.copy(d).multiply(s.parent.rest).invert());
      s.rig.bone.position.copy(s.rig.offset).add(_perp).addScaledVector(s.breath, breath);
    }
  }

  /** Plassen til et bein i overkroppen, i modellens rom (hofta → magen → ryggen → brystet). */
  private jointAt(r: Rig, out: THREE.Vector3): THREE.Vector3 {
    const R = this.rigs;
    out.copy(R.Abdomen.home).sub(R.Pelvis.home).applyQuaternion(this.dPelvis).add(this.pelvisAt);
    if (r === R.Abdomen) return out;
    out.add(_w.copy(R.Spine.home).sub(R.Abdomen.home).applyQuaternion(this.dAbdomen));
    out.add(_w.copy(R.Chest.home).sub(R.Spine.home).applyQuaternion(this.dSpine));
    return out;
  }

  /** Midt i magemunnen (verden), der et bitt treffer. */
  mawWorld(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateWorldMatrix(true, false);
    this.jointAt(this.rigs.Abdomen, out);
    out.add(_w.set(0, 0.03, 0.75).applyQuaternion(this.dAbdomen));
    return out.applyQuaternion(this.model.root.quaternion).applyMatrix4(this.group.matrixWorld);
  }

  /** Der en fot står akkurat nå (verden). */
  footWorld(side: -1 | 1, out: THREE.Vector3): THREE.Vector3 {
    const p = this.pose;
    const foot = this.legs[side === 1 ? 'L' : 'R'].foot;
    this.group.updateWorldMatrix(true, false);
    out.set(foot.home.x + (side === 1 ? p.lx : p.rx), 0, foot.home.z + (side === 1 ? p.lz : p.rz) + 0.2);
    return out.applyQuaternion(this.model.root.quaternion).applyMatrix4(this.group.matrixWorld);
  }

  /** Rydder opp. Figuren blir stående der den er (en kløyvd storeter tegnes videre som to halvdeler). */
  dispose(): void {
    this.model.dispose();
  }
}

const qThigh = new THREE.Quaternion();
const qShin = new THREE.Quaternion();
const qFoot = new THREE.Quaternion();
const qGroup = new THREE.Quaternion();
const dLimb = new THREE.Quaternion();
