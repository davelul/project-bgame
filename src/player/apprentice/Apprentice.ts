import * as THREE from 'three';

import { ApprenticeModel, BODY, type DangleSpec } from './ApprenticeModel';
import { ECLIPSE_T } from '../../magic/eclipseMath';
import { castDuration, castOver, CLIPS, FINGERS, GAITS, STAND, type CastKind, type ClipName, type Pose, type Vec } from './poses';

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
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _capA = [new THREE.Vector3(), new THREE.Vector3()];
const _capB = [new THREE.Vector3(), new THREE.Vector3()];
const _caps = new Float64Array(14);
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _box = new THREE.Box3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _eu = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

const CYAN = new THREE.Color('#14d8f5');
const GOLD = new THREE.Color('#ffd98a');
const INK = new THREE.Color('#0e9ec0');

function basis(x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  return out.setFromRotationMatrix(_m.makeBasis(x, y, z));
}

/**
 * Løser et lem med to bein (lår + legg, overarm + underarm): fra `S` til `T`,
 * med kneet/albuen bøyd mot `pole`. Setter leddenes rotasjon, og gir
 * verdensrotasjonen til det nederste beinet i `outLower`.
 */
export function solveLimb(upper: THREE.Object3D, lower: THREE.Object3D, S: THREE.Vector3, T: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, leg: boolean, outLower: THREE.Quaternion): void {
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

/**
 * Fjæringen i overgangene. Hver del av posituren har sin egen stivhet
 * (svingninger i sekundet × 2π) og demping (1 = ingen oversving):
 * - «myke» deler (hode, rygg, frie hender, håndledd, stavens helning) følger
 *   posituren med en fjær hele tiden, så de henger litt etter og svinger
 *   bittelitt forbi i raske bevegelser,
 * - «faste» deler (hofte, føtter, stavens fot) følger posituren nøyaktig, så
 *   føttene ikke sklir; ved bytte av animasjon tar en fjær bare forskjellen
 *   mellom gammel og ny positur ned til null.
 * Hofte og bein er raskest, armer, hode og stav tregere, så de «følger med».
 */
const SPRING: Record<keyof Pose, [omega: number, zeta: number, soft: boolean]> = {
  lift: [17, 1, false], pelvis: [17, 1, false], pelvisRot: [17, 1, false],
  footL: [17, 1, false], footR: [17, 1, false], footRotL: [17, 1, false], footRotR: [17, 1, false], kneeL: [17, 1, false], kneeR: [17, 1, false],
  spine: [24, 0.7, true], head: [15, 0.55, true],
  handL: [19, 0.55, true], handR: [19, 0.55, true], handRotL: [14, 0.45, true], handRotR: [14, 0.45, true], elbowL: [14, 0.7, true], elbowR: [14, 0.7, true],
  gripL: [14, 1, false], gripR: [14, 1, false], tL: [12, 0.8, false], tR: [12, 0.8, false],
  staffPos: [11, 0.72, false], staffDir: [22, 0.5, true],
  fingersL: [18, 1, false], fingersR: [18, 1, false],
  glow: [20, 1, false], gold: [20, 1, false], spark: [30, 1, false], trail: [40, 1, false], updraft: [8, 1, false], wind: [8, 1, false],
};
const KEYS = Object.keys(SPRING) as (keyof Pose)[];
const UNIT: (keyof Pose)[] = ['gripL', 'gripR', 'glow', 'gold', 'spark', 'trail'];
type Flat = Record<string, number[]>;
const flat = (p: Pose): Flat => {
  const out: Flat = {};
  for (const k of KEYS) {
    const v = p[k];
    out[k] = typeof v === 'number' ? [v] : [...v];
  }
  return out;
};

interface DangleCollider {
  pelvis: THREE.Object3D;
  thighL: THREE.Object3D;
  pack: THREE.Object3D;
  packBackZ: number;
}

class Dangle {
  private readonly bob = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private started = false;
  constructor(readonly spec: DangleSpec, private readonly index: number, private readonly col: DangleCollider | null) {}

  reset(): void {
    this.started = false;
  }

  /** Pendelens tupp i verden (etter `update`). */
  get tip(): THREE.Vector3 {
    return this.bob;
  }
  private readonly vel = new THREE.Vector3();
  private readonly spin = new THREE.Vector3();
  private readonly fling = new THREE.Vector3();
  private readonly lastQ = new THREE.Quaternion();

  update(dt: number, air: THREE.Vector3, updraft: number, time: number): void {
    const s = this.spec;
    const j = s.joint;
    const parent = j.parent!;
    // Forelderens plass i verden er fersk: hele figuren er oppdatert, og ledd som dingler oppdaterer det som henger i dem
    parent.matrixWorld.decompose(_p, _q, _s);
    const pq = _q;
    const A = _a.copy(j.position).applyMatrix4(parent.matrixWorld);
    const restDir = _b.copy(DOWN).applyQuaternion(pq);
    const restTip = _c.copy(A).addScaledVector(restDir, s.len);
    if (!this.started) {
      this.lastQ.copy(pq);
      this.bob.copy(restTip);
      this.anchor.copy(A);
      this.vel.set(0, 0, 0);
      this.started = true;
    }
    const vA = _d.subVectors(A, this.anchor).divideScalar(dt);
    this.anchor.copy(A);
    const damp = 2 * Math.sqrt(s.stiff) * 0.28 + 1.1;
    // Hvor fort det den henger i snur seg: da slenges den utover og henger etter
    _y.copy(_p);
    const spin = this.spin;
    _q2.copy(pq).multiply(_q3.copy(this.lastQ).invert());
    if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w);
    spin.set(_q2.x, _q2.y, _q2.z).multiplyScalar(2 / dt);
    if (spin.lengthSq() > 400) spin.setLength(20);
    this.lastQ.copy(pq);
    const arm = _z.subVectors(this.bob, _y);
    // Sentrifugalkraft: −ω × (ω × r)
    const fling = this.fling.crossVectors(spin, arm).cross(spin).multiplyScalar(1.0 * (s.stiff > 400 ? 0 : 1));
    if (fling.lengthSq() > 3600) fling.setLength(60);
    const i = this.index;
    const flutter = s.light * (updraft * 3.2 + Math.min(8, air.length()) * 0.3);
    const steps = Math.max(1, Math.ceil(dt / 0.011));
    const h = dt / steps;
    const max = s.maxAngle ?? (s.stiff > 400 ? 0.08 : s.stiff > 0 ? 0.55 : 2.0);
    for (let k = 0; k < steps; k++) {
      const acc = _e.set(0, -s.gravity + updraft * s.light * (s.gravity * 0.9 + 4), 0);
      acc.addScaledVector(_x.subVectors(restTip, this.bob), s.stiff);
      acc.addScaledVector(_x.subVectors(air, this.vel), s.drag * 0.7);
      acc.add(fling);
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
    this.clampCollider(dt);
    this.orient();
  }

  /** Holder flasker garantert utenfor skjørt, lår og sekk — null klipping i alle animasjoner! */
  clampCollider(dt: number): void {
    const s = this.spec;
    const col = this.col;
    if (!col || !s.collider) return;
    const rFlask = s.radius ?? 0.038;
    if (s.collider === 'hip') {
      const l = col.pelvis.worldToLocal(_x.copy(this.bob));
      let moved = false;
      if (l.y < 0.08) {
        // Eksakt skjørt-ellipse ved flaskens høyde + flaskens egen radius + sikkerhetsmargin
        const t = Math.min(1, Math.max(0, (0.052 - l.y) / 0.325));
        const w = Math.pow(t, 0.82);
        const rx = 0.137 + (0.188 - 0.137) * w + rFlask + 0.016;
        const rz = 0.094 + (0.146 - 0.094) * w + rFlask + 0.016;
        const r = Math.hypot(l.x / rx, l.z / rz);
        if (r < 1 && r > 1e-5) {
          l.x /= r;
          l.z /= r;
          moved = true;
        }
        // Sjekk også mot venstre lår-kapsel så kneløft i løp/sprint/hopp skyver flaskene rent utover
        const thigh = col.thighL;
        _d.copy(thigh.position);
        _e.set(0, -BODY.thigh, 0).applyQuaternion(thigh.quaternion).add(thigh.position);
        const ax = _e.x - _d.x;
        const ay = _e.y - _d.y;
        const az = _e.z - _d.z;
        const len2 = ax * ax + ay * ay + az * az || 1;
        const u = Math.min(1, Math.max(0, ((l.x - _d.x) * ax + (l.y - _d.y) * ay + (l.z - _d.z) * az) / len2));
        const cx = l.x - (_d.x + ax * u);
        const cy = l.y - (_d.y + ay * u);
        const cz = l.z - (_d.z + az * u);
        const minR = 0.095 - 0.018 * u + rFlask + 0.014;
        const d2 = cx * cx + cy * cy + cz * cz;
        if (d2 < minR * minR && d2 > 1e-8) {
          const dist = Math.sqrt(d2);
          const push = (minR - dist) / dist;
          // Dytt utover mot venstre (-X) så den ikke smettes inn mellom lårene
          l.x += Math.min(cx * push, -0.002);
          l.z += cz * push * 0.7;
          moved = true;
        }
      }
      if (moved) {
        col.pelvis.localToWorld(l);
        this.vel.addScaledVector(_y.subVectors(l, this.bob), 0.5 / dt);
        this.bob.copy(l);
      }
    } else if (s.collider === 'pack') {
      // Flaskene bak på sekken holdes alltid tett utenfor selve bakflaten (+Z i sekkens rom)
      const l = col.pack.worldToLocal(_x.copy(this.bob));
      const minZ = col.packBackZ + rFlask + 0.002;
      if (l.z < minZ) {
        l.z = minZ;
        col.pack.localToWorld(l);
        this.vel.addScaledVector(_y.subVectors(l, this.bob), 0.5 / dt);
        this.bob.copy(l);
      }
    }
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
    parent.matrixWorld.decompose(_p, _q, _s);
    const pq = _q;
    const A = _a.copy(j.position).applyMatrix4(parent.matrixWorld);
    const restDir = _b.copy(DOWN).applyQuaternion(pq);
    const cur = _x.subVectors(this.bob, A).normalize();
    _q2.setFromUnitVectors(restDir, cur);
    j.quaternion.copy(_q3.copy(pq).invert()).multiply(_q2).multiply(pq);
    j.updateMatrixWorld(true);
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
  /** Fjærene: verdi og fart for hver del av posituren (se SPRING). */
  private val: Flat | null = null;
  private vel: Flat = {};
  private out: Flat = {};
  private outVel: Flat = {};
  /** Satt ved bytte av animasjon: forskjellen fra gammel til ny positur må fanges opp. */
  private switched = false;
  private readonly packBox = new THREE.Box3();
  private readonly dangles: Dangle[];
  private readonly skirtBob: Dangle;
  private readonly air = new THREE.Vector3();
  private moving = false;

  constructor() {
    this.group.add(this.model.root);
    this.group.name = 'apprentice';
    const { pelvis, thighL, pack } = this.model.joints;
    const bob = new THREE.Group();
    bob.position.set(0, 0.05, 0);
    pelvis.add(bob);
    // Sekken (med sidelommer) i ryggens rom: armene holdes utenfor, og flaskene bak holdes klar av bakflaten
    this.group.updateMatrixWorld(true);
    const spineInv = this.model.joints.spine.matrixWorld.clone().invert();
    pack.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.name === 'outline' || o.parent !== pack) return;
      mesh.geometry.computeBoundingBox();
      this.packBox.union(_box.copy(mesh.geometry.boundingBox!).applyMatrix4(_m.multiplyMatrices(spineInv, mesh.matrixWorld)));
    });
    const packBackZ = (pack.userData.packBackZ as number | undefined) ?? 0.21;
    const col: DangleCollider = { pelvis, thighL, pack, packBackZ };
    this.dangles = this.model.dangles.map((d, i) => new Dangle(d, i, d.collider ? col : null));
    this.bumpers = this.dangles.filter((d) => d.spec.radius !== undefined);
    this.skirtBob = new Dangle({ joint: bob, len: 0.3, gravity: 9.8, stiff: 40, drag: 1.6, light: 0.7 }, 40, null);
  }

  play(name: ClipName): void {
    this.again = null;
    this.start(name);
  }

  /** Hvor fort gangen spilles (1 = farten animasjonen er laget for). */
  pace = 1;
  private castKind: CastKind | null = null;
  private castT = 0;
  /** Hvor mye stivere fjærene i overkroppen er akkurat nå (1 = vanlig). */
  private haste = 1;

  /**
   * Bytter det han holder på med (stå, gå, løpe, i lufta) uten å avbryte en
   * engangsanimasjon som spilles: da går han dit når den er ferdig (`cut`
   * avbryter den likevel).
   */
  setLoop(name: ClipName, cut = false): void {
    if (CLIPS[name].duration !== 0) return;
    if (CLIPS[this.clip].duration !== 0 && !cut) this.loop = name;
    else if (this.clip !== name) {
      // Fra en gangart til en annen: fortsett i samme steg
      const keep = name in GAITS && this.clip in GAITS ? (this.t * GAITS[this.clip as 'walk'].freq) / GAITS[name as 'walk'].freq : 0;
      this.start(name);
      this.t = keep;
    }
  }

  /** Et kjapt kast oppå det han ellers gjør (spillet): overkroppen snerter til og faller tilbake. */
  cast(kind: CastKind): void {
    // Fra lading til avfyring: ingen ny start, kroppen fortsetter fra der den er
    this.castKind = kind;
    this.castT = 0;
  }

  /** Hvor langt ladingen er kommet (0–1) for kast som holdes (se `charge`), eller vinkelen på hugget for kuttet (se `cutAt`). */
  castLevel = 0;

  /** Avbryter et kast som holdes (flammen sluknet): kroppen glir tilbake. */
  stopCast(): void {
    this.castKind = null;
  }

  /** Kastet som spilles nå, og hvor lenge det har vart (s). */
  get casting(): { kind: CastKind; t: number } | null {
    return this.castKind ? { kind: this.castKind, t: this.castT } : null;
  }

  /** Hvor i steget han er (hele sykluser venstre + høyre), eller −1 når han ikke går. */
  get stride(): number {
    return this.clip in GAITS ? this.t * GAITS[this.clip as 'walk'].freq : -1;
  }

  /** Samme som `play`, med navnene fra animasjonsbeskrivelsen (`cast_slam`, `cast_slash`, ...). */
  setState(state: string): void {
    const name = STATES[state] ?? (state in CLIPS ? (state as ClipName) : null);
    if (name) this.play(name);
  }

  private start(name: ClipName): void {
    this.switched = true;
    this.clip = name;
    this.t = 0;
    if (CLIPS[name].duration === 0) this.loop = name;
  }

  /**
   * Når kroppen styres av noe annet (besvimt og slapp): bare det som henger
   * løst simuleres, så flasker, hår og tunika slenger med.
   */
  sway(dt: number): void {
    dt = Math.min(dt, 1 / 20);
    if (dt <= 0) return;
    this.time += dt;
    this.air.set(0, 0, 0);
    this.loose(this.pose, dt);
  }

  /** Etter et hopp i posisjon (teleport, ny runde): det som dingler faller til ro der han står nå. */
  resetLoose(): void {
    for (const d of this.dangles) d.reset();
    this.skirtBob.reset();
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
    this.t += dt * (this.clip in GAITS ? this.pace : 1);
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
    if (this.castKind) {
      this.castT += dt;
      if (this.castT >= castDuration(this.castKind)) this.castKind = null;
      else target = castOver(target, this.castKind, this.castT, this.time, this.castLevel);
    }
    // Et kast er kjappere enn fjærene: staven og armene får henge mindre etter mens det snerter til
    const snappy = this.castKind === 'eclipse' ? this.castT > ECLIPSE_T.release && this.castT < ECLIPSE_T.release + 0.4 : this.castKind !== null && this.castKind !== 'charge' && this.castKind !== 'cutAim' && this.castT < 0.4;
    this.haste += ((snappy ? 2.4 : 1) - this.haste) * Math.min(1, dt * (snappy ? 40 : 6));
    this.pose = this.follow(target, dt);
    this.apply(this.pose, dt);
  }

  /** Lar posituren følge målet gjennom fjærene. */
  private follow(target: Pose, dt: number): Pose {
    const tg = flat(target);
    if (!this.val) {
      this.val = {};
      for (const k of KEYS) {
        this.val[k] = SPRING[k][2] ? [...tg[k]!] : tg[k]!.map(() => 0);
        this.vel[k] = tg[k]!.map(() => 0);
        this.out[k] = [...tg[k]!];
        this.outVel[k] = tg[k]!.map(() => 0);
      }
    }
    if (this.switched) {
      // De faste delene starter fra der de er nå, med farten de har, og fjærer inn mot den nye posituren
      this.switched = false;
      for (const k of KEYS) {
        if (SPRING[k][2]) continue;
        const v = this.val[k]!;
        const w = this.vel[k]!;
        for (let i = 0; i < v.length; i++) {
          v[i] = this.out[k]![i]! - tg[k]![i]!;
          w[i] = Math.max(-6, Math.min(6, this.outVel[k]![i]!)) * 0.5;
        }
      }
    }
    const steps = Math.max(1, Math.ceil(dt / (1 / 180)));
    const h = dt / steps;
    const res = {} as Record<string, number | number[]>;
    for (const k of KEYS) {
      const [base, zeta, soft] = SPRING[k];
      const omega = soft || k === 'staffPos' || k === 'tR' ? base * this.haste : base;
      const v = this.val[k]!;
      const w = this.vel[k]!;
      const t = tg[k]!;
      const o = this.out[k]!;
      const ov = this.outVel[k]!;
      for (let i = 0; i < v.length; i++) {
        const goal = soft ? t[i]! : 0;
        for (let n = 0; n < steps; n++) {
          w[i] = w[i]! + (omega * omega * (goal - v[i]!) - 2 * zeta * omega * w[i]!) * h;
          v[i] = v[i]! + w[i]! * h;
        }
        const next = soft ? v[i]! : t[i]! + v[i]!;
        ov[i] = (next - o[i]!) / dt;
        o[i] = next;
      }
      res[k] = o.length === 1 && typeof target[k] === 'number' ? o[0]! : [...o];
    }
    const p = res as unknown as Pose;
    for (const k of UNIT) (p[k] as number) = Math.min(1, Math.max(0, p[k] as number));
    const d = p.staffDir;
    const len = Math.hypot(d[0], d[1], d[2]) || 1;
    p.staffDir = [d[0] / len, d[1] / len, d[2] / len];
    p.staffPos[1] = Math.max(0, p.staffPos[1]);
    return p;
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
    /** Flytter punktet (verden) ut til siden hvis det er inne i sekken. Sier fra om det ble flyttet. */
    const box = this.packBox;
    const clear = (P: THREE.Vector3, side: number, r: number): boolean => {
      const l = j.spine.worldToLocal(_e.copy(P));
      if (l.y < box.min.y - r || l.y > box.max.y + r || l.z < box.min.z - r) return false;
      // Litt ekstra klaring jo lenger bak armen er, så den glir mykt ut rundt hjørnet
      const depth = Math.min(1, (l.z - (box.min.z - r)) / 0.08);
      const need = Math.max(box.max.x, -box.min.x) + r * depth - 0.03 * (1 - depth);
      if (side * l.x >= need) return false;
      l.x = side * need;
      P.copy(j.spine.localToWorld(l));
      return true;
    };
    const arm = (side: 1 | -1, shoulder: THREE.Object3D, elbow: THREE.Object3D, hand: THREE.Object3D, offset: Vec, rot: Vec, poleV: Vec, w: number, t: number) => {
      const palm = -side;
      shoulder.getWorldPosition(S);
      turn(offset, T).add(S);
      turn(poleV, pole);
      if (w < 0.999) clear(T, side, 0.05);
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
      // Albuen må også gå klar av sekken: i så fall pekes den lenger ut, og armen løses på nytt
      shoulder.updateWorldMatrix(false, true);
      elbow.getWorldPosition(fore);
      if (clear(fore, side, 0.055)) {
        pole.subVectors(fore, S);
        solveLimb(shoulder, elbow, S, T, BODY.upperArm, BODY.forearm, pole, false, lowerQ);
      }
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
    // Tydelig turkis-cyan glød allerede i ro, og kraftig pulserende under svev og trylling
    const raw = Math.min(1, Math.max(0, p.glow));
    const goldAmt = Math.min(1, Math.max(0, p.gold));
    const glow = Math.min(1, 0.42 + 0.04 * Math.sin(this.time * 1.9) + raw * (0.58 + 0.14 * Math.sin(this.time * 9)));
    const color = _colA.copy(CYAN).lerp(GOLD, goldAmt);
    m.runeMaterial.color.copy(INK).lerp(color, Math.min(1, 0.35 + glow * 0.65));
    m.runeMaterial.opacity = 0.88 + 0.12 * glow;
    m.crystalMaterial.color.set('#4ce4ff').lerp(_colB.set('#ffe47a'), goldAmt);
    m.crystalMaterial.emissive.set('#08a6e8').lerp(_colB.set('#ff9b1c'), goldAmt);
    m.crystalMaterial.emissiveIntensity = 0.62 + raw * 1.45 + 0.08 * Math.sin(this.time * 2.4);
    const g = m.glows;
    for (const s of [g.handL, g.handR]) {
      if (!s) continue;
      s.material.opacity = raw * 0.6;
      s.material.color.copy(color);
      s.scale.setScalar((s.userData.size as number) * (0.8 + raw * 0.55));
    }
    if (g.crystal) {
      g.crystal.material.opacity = 0.28 + raw * 0.55;
      g.crystal.material.color.copy(color);
    }
    if (g.staffCrystal) {
      g.staffCrystal.material.opacity = 0.3 + raw * 0.55 + 0.05 * Math.sin(this.time * 2.4);
      g.staffCrystal.material.color.copy(color);
      g.staffCrystal.scale.setScalar((g.staffCrystal.userData.size as number) * (0.9 + raw * 0.5 + 0.04 * Math.sin(this.time * 2.4)));
    }
    if (g.staff) {
      m.staffMid.position.y = (p.tL + p.tR) / 2;
      g.staff.material.opacity = glow * goldAmt * p.gripL * 0.75;
    }

    if (this.moving) this.air.set(0, 0, 0);
    else this.air.set(0, 0, p.wind).applyQuaternion(rootQ);
    this.loose(p, dt);
  }

  /** Alt som dingler: flasker, amuletter, fjær, hår og tunikaen. */
  private loose(p: Pose, dt: number): void {
    this.group.updateMatrixWorld(true);
    for (const d of this.dangles) d.update(dt, this.air, p.updraft, this.time);
    // Flaskene dulter borti hverandre i stedet for å gå gjennom hverandre, og holdes utenfor kropp/sekk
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
        A.clampCollider(dt);
        B.clampCollider(dt);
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
    for (let c = 0; c < 2; c++) {
      const thigh = c === 0 ? j.thighL : j.thighR;
      _capA[c]!.copy(thigh.position);
      _capB[c]!.set(0, -BODY.thigh, 0).applyQuaternion(thigh.quaternion).add(thigh.position);
    }
    const breeze = p.updraft + Math.min(1, p.wind / 6) * 0.5;
    const lift = Math.sqrt(ox * ox + oz * oz) * 0.35;
    const t1 = this.time * 7.5;
    const t2 = this.time * 5.1;
    // Lårene som to kapsler (i hoftas rom): skjørtet legger seg utenpå dem
    const cap = _caps;
    for (let c = 0; c < 2; c++) {
      const A = _capA[c]!;
      const B = _capB[c]!;
      const o = c * 7;
      cap[o] = A.x;
      cap[o + 1] = A.y;
      cap[o + 2] = A.z;
      cap[o + 3] = B.x - A.x;
      cap[o + 4] = B.y - A.y;
      cap[o + 5] = B.z - A.z;
      cap[o + 6] = 1 / (cap[o + 3]! * cap[o + 3]! + cap[o + 4]! * cap[o + 4]! + cap[o + 5]! * cap[o + 5]!);
    }
    for (let k = 0; k < rings; k++) {
      const t = k / (rings - 1);
      const w = t * t;
      for (let s = 0; s < segs; s++) {
        const i = (k * segs + s) * 3;
        const ang = (s / segs) * Math.PI * 2;
        const flare = 1 + 0.14 * p.updraft * t + (breeze > 1e-4 ? 0.03 * breeze * t * Math.sin(ang * 4 + t1) + 0.02 * breeze * t * Math.sin(ang * 7 - t2) : 0);
        let x = rest[i]! * flare + ox * w;
        let y = rest[i + 1]! + lift * w + 0.03 * p.updraft * t;
        let z = rest[i + 2]! * flare + oz * w;
        for (let o = 0; o < 14; o += 7) {
          const dx = x - cap[o]!;
          const dy = y - cap[o + 1]!;
          const dz = z - cap[o + 2]!;
          const u = Math.min(1, Math.max(0, (dx * cap[o + 3]! + dy * cap[o + 4]! + dz * cap[o + 5]!) * cap[o + 6]!));
          const r = 0.109 - 0.02 * u;
          const cx = dx - cap[o + 3]! * u;
          const cy = dy - cap[o + 4]! * u;
          const cz = dz - cap[o + 5]! * u;
          const d2 = cx * cx + cy * cy + cz * cz;
          if (d2 < r * r && d2 > 1e-10) {
            const f = r / Math.sqrt(d2) - 1;
            x += cx * f;
            y += cy * f;
            z += cz * f;
          }
        }
        arr[i] = x;
        arr[i + 1] = y;
        arr[i + 2] = z;
      }
    }
    pos.needsUpdate = true;
    // Normalene rett fra rutenettet (rundt × nedover): mye billigere enn å regne dem ut trekant for trekant
    const nrm = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const out = nrm.array as Float32Array;
    for (let k = 0; k < rings; k++) {
      const up = (k > 0 ? k - 1 : k) * segs;
      const down = (k < rings - 1 ? k + 1 : k) * segs;
      for (let s = 0; s < segs; s++) {
        const a = (k * segs + ((s + 1) % segs)) * 3;
        const b = (k * segs + ((s + segs - 1) % segs)) * 3;
        const c = (down + s) * 3;
        const d = (up + s) * 3;
        const ux = arr[a]! - arr[b]!;
        const uy = arr[a + 1]! - arr[b + 1]!;
        const uz = arr[a + 2]! - arr[b + 2]!;
        const vx = arr[c]! - arr[d]!;
        const vy = arr[c + 1]! - arr[d + 1]!;
        const vz = arr[c + 2]! - arr[d + 2]!;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const i = (k * segs + s) * 3;
        out[i] = nx / len;
        out[i + 1] = ny / len;
        out[i + 2] = nz / len;
      }
    }
    nrm.needsUpdate = true;
  }
}

const _colA = new THREE.Color();
const _colB = new THREE.Color();
