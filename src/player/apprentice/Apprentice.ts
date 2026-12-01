import * as THREE from 'three';

import { ApprenticeModel, BODY, type DangleSpec } from './ApprenticeModel';
import { blend, CLIPS, ease, FINGERS, STAND, type ClipName, type Pose, type Vec } from './poses';

/**
 * Lærlingen i bevegelse: tar en positur (se poses.ts) og finner leddvinklene.
 * Beina og armene løses «baklengs» fra der føttene og hendene skal være, så
 * føttene står i bakken og hendene griper om staven. Alt som henger løst
 * (flasker, amuletter, fjær, hår, tunika) simuleres som små pendler, så det
 * henger etter og svinger ut av seg selv i alle bevegelser.
 */
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _e = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _eu = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

const CYAN = new THREE.Color('#8ff3ff');
const GOLD = new THREE.Color('#ffd98a');
const INK = new THREE.Color('#f1ecdf');

function basis(x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  return out.setFromRotationMatrix(_m.makeBasis(x, y, z));
}

/**
 * Løser et lem med to bein (lår + legg, overarm + underarm): fra `S` til `T`,
 * med kneet/albuen bøyd mot `pole`. Setter leddenes rotasjon, og gir
 * verdensrotasjonen til det nederste beinet i `outLower`.
 */
function solveLimb(upper: THREE.Object3D, lower: THREE.Object3D, S: THREE.Vector3, T: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, leg: boolean, outLower: THREE.Quaternion): void {
  const dir = _a.subVectors(T, S);
  const d = Math.min(Math.max(dir.length(), Math.abs(a - b) + 0.002), (a + b) * 0.9985);
  dir.normalize();
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const n = _b.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (n.lengthSq() < 1e-8) n.set(dir.y, dir.z, dir.x).addScaledVector(dir, -(dir.y * dir.x + dir.z * dir.y + dir.x * dir.z));
  n.normalize();
  const E = _c.copy(S).addScaledVector(dir, a * cosA).addScaledVector(n, a * sinA);
  const end = _d.copy(S).addScaledVector(dir, d);
  if (leg) _x.crossVectors(dir, n);
  else _x.crossVectors(n, dir);
  _x.normalize();
  _y.subVectors(S, E).normalize();
  _z.crossVectors(_x, _y);
  const qU = basis(_x, _y, _z, _q);
  _y.subVectors(E, end).normalize();
  _z.crossVectors(_x, _y);
  basis(_x, _y, _z, outLower);
  upper.parent!.getWorldQuaternion(_q2).invert();
  upper.quaternion.copy(_q2).multiply(qU);
  lower.quaternion.copy(qU).invert().multiply(outLower);
}

class Dangle {
  private readonly bob = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private started = false;
  constructor(readonly spec: DangleSpec, private readonly index: number, private readonly pelvis: THREE.Object3D | null) {}

  reset(): void {
    this.started = false;
  }

  /** Pendelens tupp i verden (etter `update`). */
  get tip(): THREE.Vector3 {
    return this.bob;
  }
  private readonly vel = new THREE.Vector3();

  update(dt: number, air: THREE.Vector3, updraft: number, time: number): void {
    const s = this.spec;
    const j = s.joint;
    const parent = j.parent!;
    const pq = parent.getWorldQuaternion(_q);
    const A = parent.localToWorld(_a.copy(j.position));
    const restDir = _b.copy(DOWN).applyQuaternion(pq);
    const restTip = _c.copy(A).addScaledVector(restDir, s.len);
    if (!this.started) {
      this.bob.copy(restTip);
      this.anchor.copy(A);
      this.vel.set(0, 0, 0);
      this.started = true;
    }
    const vA = _d.subVectors(A, this.anchor).divideScalar(dt);
    this.anchor.copy(A);
    const damp = 2 * Math.sqrt(s.stiff) * 0.42 + 1.6;
    const i = this.index;
    const flutter = s.light * (updraft * 3.2 + Math.min(8, air.length()) * 0.3);
    const steps = Math.max(1, Math.ceil(dt / 0.011));
    const h = dt / steps;
    for (let k = 0; k < steps; k++) {
      const acc = _e.set(0, -s.gravity + updraft * s.light * (s.gravity * 0.9 + 4), 0);
      acc.addScaledVector(_x.subVectors(restTip, this.bob), s.stiff);
      acc.addScaledVector(_x.subVectors(air, this.vel), s.drag);
      acc.addScaledVector(_x.subVectors(vA, this.vel), damp);
      acc.x += Math.sin(time * 7.1 + i * 1.7) * flutter;
      acc.y += Math.sin(time * 5.3 + i * 0.9) * flutter * 0.6;
      acc.z += Math.cos(time * 6.3 + i * 2.3) * flutter;
      this.vel.addScaledVector(acc, h);
      this.bob.addScaledVector(this.vel, h);
      // Snora har fast lengde
      _x.subVectors(this.bob, A);
      const len = _x.length() || 1;
      _x.multiplyScalar(s.len / len);
      // Stive ting (sekken) får bare rikke litt på seg
      const max = s.stiff > 400 ? 0.1 : s.stiff > 0 ? 0.6 : 2.2;
      const ang = _x.angleTo(restDir);
      if (ang > max) {
        _y.crossVectors(restDir, _x).normalize();
        _x.copy(restDir).multiplyScalar(s.len).applyAxisAngle(_y, max);
      }
      _y.copy(A).add(_x);
      // Fjern farten langs snora, så den ikke «pumper»
      this.vel.addScaledVector(_z.subVectors(_y, this.bob), 1 / h);
      this.bob.copy(_y);
    }
    if (this.pelvis) {
      // Flaskene på hofta holder seg utenpå tunikaen
      const l = this.pelvis.worldToLocal(_x.copy(this.bob));
      const r = Math.hypot(l.x / 0.215, l.z / 0.17);
      if (r < 1 && l.y < 0.1) {
        l.x /= r;
        l.z /= r;
        this.pelvis.localToWorld(l);
        this.vel.addScaledVector(_y.subVectors(l, this.bob), 0.5 / dt);
        this.bob.copy(l);
      }
    }
    this.orient();
  }

  /** Dytter tuppen (to flasker som dulter borti hverandre). */
  push(delta: THREE.Vector3, dt: number): void {
    this.bob.add(delta);
    this.vel.addScaledVector(delta, 0.5 / dt);
  }

  /** Snur leddet så det peker mot tuppen. */
  orient(): void {
    const j = this.spec.joint;
    const parent = j.parent!;
    const pq = parent.getWorldQuaternion(_q);
    const A = parent.localToWorld(_a.copy(j.position));
    const restDir = _b.copy(DOWN).applyQuaternion(pq);
    const cur = _x.subVectors(this.bob, A).normalize();
    _q2.setFromUnitVectors(restDir, cur);
    j.quaternion.copy(_q3.copy(pq).invert()).multiply(_q2).multiply(pq);
  }
}

/** Navnene fra animasjonsbeskrivelsen → klippene. */
const STATES: Record<string, ClipName> = {
  idle: 'idle', walk: 'walk', run: 'run', sprint: 'sprint', hover: 'hover', jump: 'jump',
  cast_raise: 'raise', cast_claw: 'claw', cast_slam: 'slam', cast_snap: 'snap', cast_slash: 'cut',
};

export class Apprentice {
  readonly group = new THREE.Group();
  readonly model = new ApprenticeModel();
  /** Posituren akkurat nå. */
  pose: Pose = STAND;
  clip: ClipName = 'idle';
  /** Spill trylleanimasjonene om igjen etter en liten pause (forhåndsvisning). */
  repeat = false;
  /** Kalles når noe skjer i animasjonen (nedslag, knips, ...). */
  onEvent?: (name: string) => void;
  /** Tid i animasjonen som spilles nå. */
  t = 0;
  private time = 0;
  /** Tilstanden som går i løkke (stå, gå, løpe, sveve): engangsanimasjoner går tilbake hit. */
  private loop: ClipName = 'idle';
  private again: ClipName | null = null;
  private wait = 0;
  private readonly bumpers: Dangle[];
  private from: Pose | null = null;
  private fade = 1;
  private readonly dangles: Dangle[];
  private readonly skirtBob: Dangle;
  private readonly air = new THREE.Vector3();
  private moving = false;

  constructor() {
    this.group.add(this.model.root);
    this.group.name = 'apprentice';
    const pelvis = this.model.joints.pelvis;
    this.dangles = this.model.dangles.map((d, i) => new Dangle(d, i, d.joint.parent === pelvis ? pelvis : null));
    const bob = new THREE.Group();
    bob.position.set(0, 0.05, 0);
    pelvis.add(bob);
    this.bumpers = this.dangles.filter((d) => d.spec.radius !== undefined);
    this.skirtBob = new Dangle({ joint: bob, len: 0.3, gravity: 9.8, stiff: 40, drag: 1.6, light: 0.7 }, 40, null);
  }

  play(name: ClipName): void {
    this.again = null;
    this.start(name);
  }

  /** Samme som `play`, med navnene fra animasjonsbeskrivelsen (`cast_slam`, `cast_slash`, ...). */
  setState(state: string): void {
    const name = STATES[state] ?? (state in CLIPS ? (state as ClipName) : null);
    if (name) this.play(name);
  }

  private start(name: ClipName): void {
    this.from = this.pose;
    this.fade = 0;
    this.clip = name;
    this.t = 0;
    if (CLIPS[name].duration === 0) this.loop = name;
  }

  /** Hvor magien kommer ut: toppen av staven. */
  tipWorld(out: THREE.Vector3): THREE.Vector3 {
    return this.model.weaponTip.getWorldPosition(out);
  }

  /**
   * `velocity` (verden, m/s) er farten figuren faktisk flytter seg med. Uten
   * den (forhåndsvisningen står på stedet) brukes farten animasjonen tilsvarer,
   * så hår, flasker og tunika likevel blåser bakover.
   */
  update(dt: number, velocity?: THREE.Vector3): void {
    dt = Math.min(dt, 1 / 20);
    if (dt <= 0) return;
    this.time += dt;
    this.moving = velocity !== undefined;
    if (this.again) {
      this.wait -= dt;
      if (this.wait <= 0) {
        const name = this.again;
        this.again = null;
        this.start(name);
      }
    }
    const clip = CLIPS[this.clip];
    const prev = this.t;
    this.t += dt;
    let target: Pose;
    if (clip.duration > 0) {
      for (const [at, name] of clip.events) if (prev < at && this.t >= at) this.onEvent?.(name);
      if (this.t < clip.duration) target = clip.pose(this.t, this.time);
      else {
        // Ferdig: gli tilbake til det han holdt på med
        if (this.repeat) {
          this.again = this.clip;
          this.wait = 0.9;
        }
        this.start(this.loop);
        target = CLIPS[this.loop].pose(0, this.time);
      }
    } else target = clip.pose(this.t, this.time);
    if (this.fade < 1 && this.from) {
      this.fade += dt / 0.24;
      this.pose = this.fade < 1 ? blend(this.from, target, ease(this.fade)) : target;
    } else this.pose = target;
    this.apply(this.pose, dt);
  }

  private apply(p: Pose, dt: number): void {
    const m = this.model;
    const j = m.joints;
    const root = m.root;
    root.position.y = p.lift;
    j.pelvis.position.set(p.pelvis[0], p.pelvis[1], p.pelvis[2]);
    j.pelvis.rotation.set(p.pelvisRot[0], p.pelvisRot[1], p.pelvisRot[2], 'YXZ');
    j.spine.rotation.set(p.spine[0], p.spine[1], p.spine[2], 'YXZ');
    j.neck.rotation.set(p.head[0] * 0.4, p.head[1] * 0.4, p.head[2] * 0.4, 'YXZ');
    j.head.rotation.set(p.head[0] * 0.6, p.head[1] * 0.6, p.head[2] * 0.6, 'YXZ');
    j.staff.position.set(p.staffPos[0], p.staffPos[1], p.staffPos[2]);
    const dir = new THREE.Vector3(p.staffDir[0], p.staffDir[1], p.staffDir[2]).normalize();
    j.staff.quaternion.setFromUnitVectors(UP, dir);
    this.group.updateMatrixWorld(true);
    const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
    const world = (v: Vec, out: THREE.Vector3) => root.localToWorld(out.set(v[0], v[1], v[2]));
    const turn = (v: Vec, out: THREE.Vector3) => out.set(v[0], v[1], v[2]).applyQuaternion(rootQ);
    const S = new THREE.Vector3();
    const T = new THREE.Vector3();
    const pole = new THREE.Vector3();
    const lowerQ = new THREE.Quaternion();
    const footQ = new THREE.Quaternion();

    // Bein
    const leg = (thigh: THREE.Object3D, knee: THREE.Object3D, foot: THREE.Object3D, target: Vec, rot: Vec, poleV: Vec) => {
      thigh.getWorldPosition(S);
      world(target, T);
      turn(poleV, pole);
      solveLimb(thigh, knee, S, T, BODY.thigh, BODY.shin, pole, true, lowerQ);
      footQ.copy(rootQ).multiply(_q3.setFromEuler(_eu.set(-rot[0], rot[1], rot[2], 'YXZ')));
      foot.quaternion.copy(lowerQ).invert().multiply(footQ);
    };
    leg(j.thighL, j.kneeL, j.footL, p.footL, p.footRotL, p.kneeL);
    leg(j.thighR, j.kneeR, j.footR, p.footR, p.footRotR, p.kneeR);

    // Armer
    const dirW = dir.clone().applyQuaternion(rootQ);
    const grip = new THREE.Vector3();
    const wrist = new THREE.Vector3();
    const gripQ = new THREE.Quaternion();
    const hx = new THREE.Vector3();
    const hy = new THREE.Vector3();
    const hz = new THREE.Vector3();
    const fore = new THREE.Vector3();
    const arm = (side: 1 | -1, shoulder: THREE.Object3D, elbow: THREE.Object3D, hand: THREE.Object3D, offset: Vec, rot: Vec, poleV: Vec, w: number, t: number) => {
      const palm = -side;
      shoulder.getWorldPosition(S);
      turn(offset, T).add(S);
      turn(poleV, pole);
      if (w > 0.001) {
        root.localToWorld(grip.set(p.staffPos[0] + dir.x * t, p.staffPos[1] + dir.y * t, p.staffPos[2] + dir.z * t));
        hz.copy(dirW).negate();
        fore.subVectors(grip, S).normalize();
        for (let i = 0; i < 2; i++) {
          hy.copy(fore).addScaledVector(hz, -fore.dot(hz)).negate();
          if (hy.lengthSq() < 1e-6) hy.set(0, 1, 0);
          hy.normalize();
          hx.crossVectors(hy, hz);
          basis(hx, hy, hz, gripQ);
          // Staven ligger i hånden, litt foran håndflaten
          wrist.set(palm * 0.024, -0.072, 0).applyQuaternion(gripQ).negate().add(grip);
          if (i === 0) {
            solveLimb(shoulder, elbow, S, wrist, BODY.upperArm, BODY.forearm, pole, false, lowerQ);
            fore.set(0, -1, 0).applyQuaternion(lowerQ);
          }
        }
        T.lerp(wrist, w);
      }
      solveLimb(shoulder, elbow, S, T, BODY.upperArm, BODY.forearm, pole, false, lowerQ);
      _q3.setFromEuler(_eu.set(0, palm * rot[1], palm * rot[0], 'YZX'));
      footQ.copy(lowerQ).multiply(_q3);
      if (w > 0.001) footQ.slerp(gripQ, w);
      hand.quaternion.copy(lowerQ).invert().multiply(footQ);
    };
    arm(-1, j.shoulderL, j.elbowL, j.handL, p.handL, p.handRotL, p.elbowL, p.gripL, p.tL);
    arm(1, j.shoulderR, j.elbowR, j.handR, p.handR, p.handRotR, p.elbowR, p.gripR, p.tR);

    // Fingre: knyttes rundt staven etter hvor fast hånden holder
    const fingers = (list: typeof m.fingers.L, pose: number[], w: number, palm: number) => {
      const f = FINGERS.fist;
      const v = (i: number) => pose[i]! + (f[i]! - pose[i]!) * w;
      const spread = v(10);
      const thumb = list[0]!;
      thumb.base.rotation.set(0.8 - v(0) * 0.35, 0, palm * (0.2 + v(0) * 0.95));
      thumb.mid.rotation.z = palm * v(5);
      for (let i = 1; i < 5; i++) {
        const fin = list[i]!;
        fin.base.rotation.set((i - 2.5) * 0.14 * spread, 0, palm * v(i));
        fin.mid.rotation.z = palm * v(5 + i);
      }
    };
    fingers(m.fingers.L, p.fingersL, p.gripL, 1);
    fingers(m.fingers.R, p.fingersR, p.gripR, -1);

    // Runene og krystallen lyser opp når han tryller
    // Svakt i ro, sterkt og pulserende i svev og trylling
    const raw = Math.min(1, Math.max(0, p.glow));
    const glow = Math.min(1, 0.1 + 0.03 * Math.sin(this.time * 1.7) + raw * (0.9 + 0.14 * Math.sin(this.time * 9)));
    const color = _colA.copy(CYAN).lerp(GOLD, Math.min(1, Math.max(0, p.gold)));
    m.runeMaterial.color.copy(INK).lerp(color, glow);
    m.runeMaterial.opacity = 0.8 + 0.2 * glow;
    m.crystalMaterial.emissiveIntensity = 0.85 + glow * 1.7;
    const g = m.glows;
    for (const s of [g.handL, g.handR]) {
      if (!s) continue;
      s.material.opacity = glow * 0.6;
      s.material.color.copy(color);
      s.scale.setScalar((s.userData.size as number) * (0.8 + glow * 0.5));
    }
    if (g.crystal) g.crystal.material.opacity = 0.3 + glow * 0.6;
    if (g.staff) {
      m.staffMid.position.y = (p.tL + p.tR) / 2;
      g.staff.material.opacity = glow * p.gold * p.gripL * 0.75;
    }

    // Alt som dingler
    this.group.updateMatrixWorld(true);
    if (this.moving) this.air.set(0, 0, 0);
    else this.air.set(0, 0, p.wind).applyQuaternion(rootQ);
    for (const d of this.dangles) d.update(dt, this.air, p.updraft, this.time);
    // Flaskene dulter borti hverandre i stedet for å gå gjennom hverandre
    const bs = this.bumpers;
    for (let a = 0; a < bs.length; a++) {
      for (let b = a + 1; b < bs.length; b++) {
        const A = bs[a]!;
        const B = bs[b]!;
        const min = A.spec.radius! + B.spec.radius!;
        const gap = _a.subVectors(B.tip, A.tip);
        const dist = gap.length();
        if (dist >= min || dist < 1e-6) continue;
        gap.multiplyScalar(((min - dist) / dist) * 0.5);
        B.push(gap, dt);
        A.push(gap.negate(), dt);
        A.orient();
        B.orient();
      }
    }
    this.skirtBob.update(dt, this.air, p.updraft, this.time);
    this.shapeSkirt(p);
  }

  /** Skjørtet på tunikaen: svaier etter bevegelsen og legger seg utenpå lårene. */
  private shapeSkirt(p: Pose): void {
    const { mesh, rest, rings, segs } = this.model.skirt;
    const j = this.model.joints;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const off = j.pelvis.worldToLocal(_a.copy(this.skirtBob.tip));
    const ox = off.x;
    const oz = off.z;
    const caps: [THREE.Vector3, THREE.Vector3][] = [];
    for (const thigh of [j.thighL, j.thighR]) {
      const A = thigh.position.clone();
      const Bv = new THREE.Vector3(0, -BODY.thigh, 0).applyQuaternion(thigh.quaternion).add(A);
      caps.push([A, Bv]);
    }
    const breeze = p.updraft + Math.min(1, p.wind / 6) * 0.5;
    const v = _b;
    const ab = _c;
    for (let k = 0; k < rings; k++) {
      const t = k / (rings - 1);
      const w = t * t;
      for (let s = 0; s < segs; s++) {
        const i = (k * segs + s) * 3;
        const ang = (s / segs) * Math.PI * 2;
        const flare = 1 + 0.14 * p.updraft * t + 0.03 * breeze * t * Math.sin(ang * 4 + this.time * 7.5) + 0.02 * breeze * t * Math.sin(ang * 7 - this.time * 5.1);
        v.set(rest[i]! * flare + ox * w, rest[i + 1]! + Math.hypot(ox, oz) * 0.35 * w + 0.03 * p.updraft * t, rest[i + 2]! * flare + oz * w);
        for (const [A, Bv] of caps) {
          ab.subVectors(Bv, A);
          const u = Math.min(1, Math.max(0, _d.subVectors(v, A).dot(ab) / ab.lengthSq()));
          const r = 0.097 - 0.02 * u + 0.012;
          _d.copy(A).addScaledVector(ab, u);
          const dist = v.distanceTo(_d);
          if (dist < r && dist > 1e-5) v.sub(_d).multiplyScalar(r / dist).add(_d);
        }
        arr[i] = v.x;
        arr[i + 1] = v.y;
        arr[i + 2] = v.z;
      }
    }
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
}

const _colA = new THREE.Color();
