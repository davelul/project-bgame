import * as THREE from 'three';

import { solveLimb } from '../../player/apprentice/Apprentice';
import { TrollDebris } from './TrollDebris';
import { TROLL_BODY, TrollModel } from './TrollModel';

/**
 * Skogstrollet i bevegelse. Samme oppskrift som trollmannslærlingen:
 * posituren er tall (hvor hofta og føttene er, og vinklene i rygg, hode og
 * armer), beina løses fra der føttene skal stå, og alt følger posituren
 * gjennom fjærer. Her er fjærene mye slakkere, så trollet får tyngde: armene
 * pendler etter, hodet vugger, og overkroppen henger igjen i hvert steg.
 *
 * Når trollet dør, sjangler det bakover mens det blir til stein fra føttene
 * og hendene og opp, står et øyeblikk som statue, sprekker opp og knuses.
 */
const CH = [
  // Hofta: plass og vinkler (x < 0 lener fremover, y > 0 snur mot venstre)
  'px', 'py', 'pz', 'prx', 'pry', 'prz',
  // Rygg, bryst, hode og kjeve
  'sx', 'sy', 'sz', 'cx', 'cy', 'cz', 'hx', 'hy', 'hz', 'jaw', 'breath',
  // Armene: frem (+) / bak, ut fra kroppen, albue, håndledd og knyttneve
  'aLx', 'aLz', 'eL', 'wL', 'gL', 'aRx', 'aRz', 'eR', 'wR', 'gR',
  // Vridning av overarmen rundt sin egen akse, og klubba i høyre neve (bare fjelltrollet): 0 = ut av neven som en forlengelse av armen
  'aLy', 'aRy', 'club',
  // Føttene (anklene): plass, og tærne ned (+)
  'lx', 'ly', 'lz', 'lp', 'rx', 'ry', 'rz', 'rp',
] as const;
export type Ch = (typeof CH)[number];
export type TrollPose = Record<Ch, number>;

export const REST: TrollPose = {
  px: 0, py: 0.585, pz: 0.02, prx: -0.06, pry: 0, prz: 0,
  sx: -0.1, sy: 0, sz: 0, cx: -0.08, cy: 0, cz: 0, hx: 0.14, hy: 0, hz: 0, jaw: 0.04, breath: 0,
  aLx: 0.14, aLz: 0.2, eL: 0.3, wL: 0.12, gL: 0.5, aRx: 0.14, aRz: 0.2, eR: 0.3, wR: 0.12, gR: 0.5,
  aLy: 0, aRy: 0, club: 1.45,
  lx: -0.27, ly: TROLL_BODY.ankle, lz: 0.02, lp: 0, rx: 0.27, ry: TROLL_BODY.ankle, rz: 0.02, rp: 0,
};

/** Fjærene: [stivhet, demping, følger hele tiden]. Lavere tall = tyngre og tregere. */
function spring(ch: Ch): [number, number, boolean] {
  if (ch[0] === 'p' || ch[0] === 'l' || ch[0] === 'r') return [8, 1, false];
  if (ch[0] === 's') return [9.5, 0.75, true];
  if (ch[0] === 'c') return [8.5, 0.7, true];
  if (ch[0] === 'h') return [6.5, 0.55, true];
  if (ch[0] === 'a') return [8, 0.55, true];
  if (ch[0] === 'e') return [7, 0.5, true];
  if (ch[0] === 'w') return [6, 0.42, true];
  return [11, 1, true];
}

export const mix = (a: TrollPose, b: TrollPose, t: number): TrollPose => {
  const out = {} as TrollPose;
  for (const k of CH) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
};
export const make = (base: TrollPose, over: Partial<TrollPose>): TrollPose => ({ ...base, ...over });
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const ease = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
export const easeIn = (t: number) => Math.pow(clamp01(t), 3);
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
export const overshoot = (t: number) => {
  const k = clamp01(t) - 1;
  return 1 + 2.5 * k * k * k + 1.5 * k * k;
};
export const drift = (time: number, f: number, seed: number) => Math.sin(time * f + seed) * 0.6 + Math.sin(time * f * 2.09 + seed * 2.3) * 0.28 + Math.sin(time * f * 0.47 + seed * 0.7) * 0.12;
const TAU = Math.PI * 2;

export function idle(time: number): TrollPose {
  // Tung, langsom pust, vekta som flytter seg, og hodet som vugger
  const b = Math.sin(time * 1.2) * 0.75 + Math.sin(time * 0.53 + 1) * 0.25;
  const shift = drift(time, 0.21, 0.6);
  const look = drift(time, 0.16, 2.2);
  return make(REST, {
    px: shift * 0.04, py: REST.py + b * 0.007 - Math.abs(shift) * 0.01, prz: -shift * 0.035, pry: shift * 0.03,
    sx: REST.sx - b * 0.02, sz: shift * 0.05, sy: look * 0.04,
    cx: REST.cx + b * 0.045, cz: shift * 0.02, breath: b,
    hx: REST.hx - b * 0.035 + drift(time, 0.4, 4) * 0.05, hy: look * 0.2, hz: -shift * 0.06 + drift(time, 0.33, 1) * 0.04,
    jaw: 0.05 + Math.max(0, b) * 0.05,
    aLx: REST.aLx + drift(time, 0.35, 3) * 0.05 - b * 0.02, aRx: REST.aRx + drift(time, 0.31, 5) * 0.05 - b * 0.02,
    aLz: REST.aLz + b * 0.035, aRz: REST.aRz + b * 0.035,
    eL: REST.eL + drift(time, 0.45, 6) * 0.05, eR: REST.eR + drift(time, 0.4, 8) * 0.05,
    gL: 0.5 + drift(time, 0.5, 9) * 0.12, gR: 0.5 + drift(time, 0.43, 2) * 0.12,
  });
}

export const TROLL_GAIT = { freq: 0.52, front: 0.2, back: 0.25, stance: 0.64, lift: 0.1 };

/** Fotens bane gjennom ett steg (u = 0 når hælen settes ned foran). */
function footPath(u: number): { z: number; y: number; pitch: number } {
  const g = TROLL_GAIT;
  u -= Math.floor(u);
  if (u < g.stance) {
    const k = u / g.stance;
    const pitch = k < 0.14 ? -0.22 * (1 - k / 0.14) : k > 0.62 ? 0.5 * Math.pow((k - 0.62) / 0.38, 1.6) : 0;
    return { z: -g.front + (g.front + g.back) * k, y: TROLL_BODY.ankle + 0.1 * Math.sin(Math.max(0, pitch)), pitch };
  }
  const k = (u - g.stance) / (1 - g.stance);
  return { z: g.back - (g.front + g.back) * ease(k), y: TROLL_BODY.ankle + 0.048 * (1 - k) * (1 - k) + g.lift * Math.sin(Math.PI * Math.pow(k, 0.8)), pitch: 0.5 + (-0.22 - 0.5) * ease(k * 1.1) };
}

export function walk(t: number): TrollPose {
  const phi = TAU * t * TROLL_GAIT.freq;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const L = footPath(phi / TAU);
  const R = footPath(phi / TAU + 0.5);
  return make(REST, {
    // Hofta vugger tungt over støttebeinet, synker i hvert nedslag og dreier med det fremre beinet
    px: -0.085 * Math.sin(phi + 0.25), py: 0.578 - 0.032 * Math.cos(2 * (phi - 0.45)), pz: 0.0,
    prx: -0.1 + 0.025 * Math.cos(2 * phi), pry: -0.15 * c, prz: -0.075 * s,
    // Overkroppen lener seg over støttebeinet og dreier motsatt vei, litt senere
    sx: -0.12 + 0.03 * Math.cos(2 * phi - 0.8), sy: 0.2 * Math.cos(phi - 0.4), sz: 0.13 * Math.sin(phi - 0.35),
    cx: -0.1 + 0.035 * Math.cos(2 * phi - 1.2), cy: 0.1 * Math.cos(phi - 0.75), cz: 0.05 * Math.sin(phi - 0.7),
    hx: 0.16 + 0.04 * Math.cos(2 * phi - 1.8), hy: -0.24 * Math.cos(phi - 1.0), hz: -0.1 * Math.sin(phi - 1.0),
    jaw: 0.06 + 0.04 * Math.max(0, Math.cos(2 * phi - 1.4)),
    // Armene henger slapt og pendler etter: overarm, så albue, så håndledd
    aLx: 0.12 - 0.34 * Math.cos(phi - 0.6), aRx: 0.12 + 0.34 * Math.cos(phi - 0.6),
    aLz: 0.22 - 0.06 * s, aRz: 0.22 + 0.06 * s,
    eL: 0.34 - 0.2 * Math.cos(phi - 1.3), eR: 0.34 + 0.2 * Math.cos(phi - 1.3),
    wL: 0.12 - 0.28 * Math.cos(phi - 2.0), wR: 0.12 + 0.28 * Math.cos(phi - 2.0),
    lx: -0.26, ly: L.y, lz: L.z, lp: L.pitch, rx: 0.26, ry: R.y, rz: R.z, rp: R.pitch,
  });
}

export const SLAM_AT = 1.38;
export const SLAM_END = 3.1;

export function slam(t: number, time: number): TrollPose {
  // Lang oppspenning: opp på beina, begge nevene høyt over hodet, ryggen bakover og et brøl
  const up = make(REST, {
    py: 0.61, pz: 0.05, prx: 0.05, sx: 0.14, cx: 0.2, hx: 0.3, jaw: 0.75,
    aLx: 2.85, aRx: 2.85, aLz: 0.28, aRz: 0.28, eL: 0.95, eR: 0.95, wL: 0.3, wR: 0.3, gL: 1.35, gR: 1.35,
    lx: -0.3, rx: 0.3,
  });
  const peak = make(up, { py: 0.615, sx: 0.2, cx: 0.26, hx: 0.36, aLx: 3.0, aRx: 3.0, eL: 1.1, eR: 1.1, jaw: 0.85 });
  // Slaget: hele overkroppen kastes frem og ned, nevene i bakken foran føttene
  const down = make(up, {
    py: 0.45, pz: -0.04, prx: -0.32, sx: -0.5, cx: -0.42, hx: 0.62, jaw: 0.3,
    aLx: 1.82, aRx: 1.82, aLz: 0.1, aRz: 0.1, eL: 0.12, eR: 0.12, wL: -0.2, wR: -0.2,
  });
  const sink = make(down, { py: 0.41, sx: -0.58, cx: -0.5, hx: 0.5, eL: 0.3, eR: 0.3, jaw: 0.15 });
  const rest = make(down, { py: 0.46, sx: -0.44, cx: -0.38, hx: 0.66, eL: 0.2, eR: 0.2, jaw: 0.12 });
  const keys: [number, TrollPose, (t: number) => number][] = [
    [0, idle(time), ease], [0.85, up, ease], [1.14, peak, easeOut], [SLAM_AT, down, easeIn], [1.56, sink, easeOut], [1.85, rest, ease], [2.2, rest, ease], [SLAM_END, idle(time), overshoot],
  ];
  for (let i = 1; i < keys.length; i++) {
    const [t1, p1, curve] = keys[i]!;
    if (t <= t1) {
      const [t0, p0] = keys[i - 1]!;
      return mix(p0, p1, curve((t - t0) / (t1 - t0)));
    }
  }
  return idle(time);
}

/** Dødsøyeblikket: sjangler bakover med armene ut og et siste brøl. */
export const REEL = make(REST, {
  py: 0.6, pz: 0.11, prx: 0.1, pry: 0.12, prz: 0.04, sx: 0.2, sy: 0.1, sz: -0.06, cx: 0.2, cz: -0.05, hx: 0.5, hy: 0.25, hz: 0.1, jaw: 0.9,
  aLx: -0.15, aLz: 0.6, eL: 0.75, wL: 0.3, gL: 0.05, aRx: 0.4, aRz: 0.5, eR: 1.0, wR: 0.2, gR: 0.1,
  rz: 0.26, rx: 0.3, lz: -0.02,
});

export type TrollClip = 'idle' | 'walk' | 'slam';
export const DEATH = { stone: 0.9, crack: 1.7, shatter: 2.4, end: 2.4 + 9.2 };

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _lower = new THREE.Quaternion();
const _eu = new THREE.Euler();
const EYE = new THREE.Color('#ffc93a');

export class ForestTroll {
  readonly group = new THREE.Group();
  readonly debris = new TrollDebris();
  /** Høyden på bakken under trollet (verden). Settes av den som eier det hvis trollet ikke står i `group` sin høyde. */
  groundY: number | null = null;
  clip: TrollClip = 'idle';
  pose: TrollPose = REST;
  /** Tid i animasjonen som spilles. */
  t = 0;
  /** Kalles ved 'slam' (nevene treffer bakken), 'step' og 'shatter' (med styrke for kameraristing). */
  onEvent?: (name: 'slam' | 'step' | 'shatter', strength: number) => void;
  /** Sekunder siden trollet døde, eller −1 mens det lever. */
  death = -1;
  protected time = 0;
  private loop: TrollClip = 'idle';
  private val: Partial<Record<Ch, number>> | null = null;
  private vel = {} as Record<Ch, number>;
  private out = {} as Record<Ch, number>;
  protected switched = false;
  protected shattered = false;
  /** Posituren i dødsøyeblikket. */
  protected reelPose: TrollPose = REEL;
  private crumbs = 0;
  private lastStep = 0;
  private readonly rest: { shoulderY: number };
  private readonly headAt = new THREE.Vector3();
  protected readonly sway = { x: 0, z: 0, vx: 0, vz: 0 };
  protected readonly rng = (() => {
    let a = 9;
    return () => ((a = (a * 16807) % 2147483647) / 2147483647);
  })();

  constructor(
    readonly model = new TrollModel(),
    /** Hvor mye større enn modellen trollet er i verden. */
    readonly scale = TROLL_BODY.scale,
  ) {
    this.group.add(this.model.root);
    this.group.name = 'forestTroll';
    this.model.root.scale.setScalar(scale);
    this.rest = { shoulderY: this.model.joints.shoulderL.position.y };
  }

  /** Farten bakken må gli bakover med når trollet går (m/s i verden). */
  get speed(): number {
    const g = TROLL_GAIT;
    return this.clip === 'walk' && this.death < 0 ? (((g.front + g.back) * g.freq) / g.stance) * this.scale : 0;
  }

  /** Har statuen knust? */
  get broken(): boolean {
    return this.shattered;
  }

  get alive(): boolean {
    return this.death < 0;
  }

  play(name: TrollClip): void {
    if (this.death >= 0) this.revive();
    this.clip = name;
    this.t = 0;
    this.switched = true;
    if (name !== 'slam') this.loop = name;
  }

  /** Samme som `play`, med navnene fra beskrivelsen. */
  setState(state: string): void {
    if (state === 'die' || state === 'death') this.die();
    else if (state === 'attack' || state === 'slam') this.play('slam');
    else if (state === 'walk' || state === 'idle') this.play(state);
  }

  die(): void {
    if (this.death >= 0) return;
    this.death = 0;
    this.crumbs = 0;
  }

  revive(): void {
    const m = this.model;
    this.death = -1;
    this.shattered = false;
    m.root.visible = true;
    m.root.position.set(0, 0, 0);
    m.uniforms.petrify.value = 0;
    m.uniforms.crack.value = 0;
    m.uniforms.glow.value = 0;
    m.eyeMaterial.color.copy(EYE);
    for (const s of m.eyeGlow) s.material.opacity = 0.55;
    m.glowCaps.emissiveIntensity = 0.55;
    this.debris.clear();
    this.val = null;
  }

  update(dt: number): void {
    dt = Math.min(dt, 1 / 20);
    if (dt <= 0) return;
    this.debris.update(dt);
    let animDt = dt;
    let reel = 0;
    if (this.death >= 0) {
      this.death += dt;
      const td = this.death;
      // Bevegelsen sakker ned til den stopper helt, mens steinen kryper oppover
      animDt = dt * Math.pow(Math.max(0, 1 - td / DEATH.stone), 1.3);
      reel = ease(td / 0.5);
      this.dying(td, dt);
      if (this.shattered) return;
    }
    this.time += animDt;
    this.t += animDt;
    const next = this.target(animDt);
    let target = next.pose;
    if (reel > 0) target = mix(target, this.reelPose, reel);
    if (animDt > 1e-6) this.pose = this.follow(target, animDt, next.haste);
    this.apply(this.pose, animDt);
  }

  /** Posituren trollet vil ha akkurat nå, og hvor kjapt det skal følge den (1 = rolig). */
  protected target(animDt: number): { pose: TrollPose; haste: number } {
    let target: TrollPose;
    if (this.clip === 'slam') {
      if (this.t - animDt < SLAM_AT && this.t >= SLAM_AT) this.onEvent?.('slam', 0.6);
      if (this.t >= SLAM_END) {
        this.clip = this.loop;
        this.t = 0;
        this.switched = true;
      }
    }
    if (this.clip === 'slam') target = slam(this.t, this.time);
    else if (this.clip === 'walk') {
      target = walk(this.t);
      const step = Math.floor(this.t * TROLL_GAIT.freq * 2);
      if (step !== this.lastStep) {
        this.lastStep = step;
        this.onEvent?.('step', 0.12);
      }
    } else target = idle(this.time);
    return { pose: target, haste: this.clip === 'slam' ? 1.7 : 1 };
  }

  /** De fire stegene i døden: forsteining, statue, sprekker og knusing. */
  protected dying(td: number, dt: number): void {
    const m = this.model;
    const u = m.uniforms;
    u.petrify.value = ease(td / DEATH.stone);
    const fade = 1 - ease(td / 0.75);
    m.eyeMaterial.color.copy(EYE).multiplyScalar(fade).lerp(_col.set('#3a3936'), 1 - fade);
    for (const s of m.eyeGlow) s.material.opacity = 0.55 * fade;
    m.glowCaps.emissiveIntensity = 0.55 * fade;
    if (td >= DEATH.crack && !this.shattered) {
      const k = clamp01((td - DEATH.crack) / (DEATH.shatter - DEATH.crack));
      u.crack.value = k;
      // Statuen dirrer mer og mer
      const amp = 0.012 * k * k;
      const r = this.rng;
      m.root.position.set((r() - 0.5) * 2 * amp, (r() - 0.5) * amp, (r() - 0.5) * 2 * amp).multiplyScalar(this.scale);
      // Grus og støv drysser fra skuldrene
      this.crumbs += dt * (8 + 50 * k);
      while (this.crumbs >= 1) {
        this.crumbs -= 1;
        const from = m.shoulders[Math.floor(r() * m.shoulders.length)]!;
        const p = m.joints.chest.localToWorld(_a.copy(from).add(_b.set((r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.3)));
        this.debris.crumb(p, 0.023 * this.scale, this.groundY ?? this.group.position.y);
        if (r() < 0.25) this.debris.puff(p, 0.19 * this.scale, _b.set((r() - 0.5) * 0.4, -0.5, (r() - 0.5) * 0.4), 0.9, 0.35);
      }
    }
    if (td >= DEATH.shatter && !this.shattered) {
      this.shattered = true;
      this.group.updateMatrixWorld(true);
      const points = m.volume.map((v) => ({ p: v.bone.localToWorld(v.at.clone()), size: v.size * this.scale * (v.kind === 'rock' ? 0.85 : 0.7), kind: v.kind }));
      const center = m.joints.spine.getWorldPosition(new THREE.Vector3());
      m.root.visible = false;
      this.debris.burst(points, center, this.groundY ?? this.group.position.y);
      this.onEvent?.('shatter', 1);
    }
  }

  /** Lar posituren følge målet gjennom fjærene (se `spring`). */
  protected follow(target: TrollPose, dt: number, haste: number): TrollPose {
    if (!this.val) {
      this.val = {};
      for (const k of CH) {
        this.val[k] = spring(k)[2] ? target[k] : 0;
        this.vel[k] = 0;
        this.out[k] = target[k];
      }
    }
    const val = this.val as Record<Ch, number>;
    if (this.switched) {
      this.switched = false;
      for (const k of CH) {
        if (spring(k)[2]) continue;
        val[k] = this.out[k] - target[k];
        this.vel[k] = 0;
      }
    }
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    const res = {} as TrollPose;
    for (const k of CH) {
      const [w0, zeta, soft] = spring(k);
      const w = soft ? w0 * haste : w0;
      const goal = soft ? target[k] : 0;
      for (let n = 0; n < steps; n++) {
        this.vel[k] += (w * w * (goal - val[k]) - 2 * zeta * w * this.vel[k]) * h;
        val[k] += this.vel[k] * h;
      }
      res[k] = this.out[k] = soft ? val[k] : target[k] + val[k];
    }
    return res;
  }

  protected apply(p: TrollPose, dt: number): void {
    const j = this.model.joints;
    const B = TROLL_BODY;
    j.pelvis.position.set(p.px, p.py, p.pz);
    j.pelvis.rotation.set(p.prx, p.pry, p.prz, 'YXZ');
    j.spine.rotation.set(p.sx, p.sy, p.sz, 'YXZ');
    j.chest.rotation.set(p.cx, p.cy, p.cz, 'YXZ');
    // Pusten: brystkassen utvider seg og skuldrene hever seg
    j.chest.scale.set(1 + 0.012 * p.breath, 1 + 0.01 * p.breath, 1 + 0.03 * p.breath);
    j.head.rotation.set(p.hx, p.hy, p.hz, 'YXZ');
    j.head.scale.set(1 / j.chest.scale.x, 1 / j.chest.scale.y, 1 / j.chest.scale.z);
    j.jaw.rotation.x = -p.jaw * 0.42;
    j.jaw.position.z = -0.02 - p.jaw * 0.012;
    const arm = (s: number, sh: THREE.Bone, el: THREE.Bone, ha: THREE.Bone, fi: THREE.Bone, ax: number, az: number, e: number, w: number, g: number, ay: number) => {
      sh.position.y = this.rest.shoulderY + 0.014 * p.breath;
      sh.rotation.set(ax, s * ay, s * az, 'XZY');
      el.rotation.set(e, 0, 0);
      ha.rotation.set(w, 0, 0);
      fi.rotation.set(0, 0, -s * g * 0.9);
    };
    arm(-1, j.shoulderL, j.elbowL, j.handL, j.fingersL, p.aLx, p.aLz, p.eL, p.wL, p.gL, p.aLy);
    arm(1, j.shoulderR, j.elbowR, j.handR, j.fingersR, p.aRx, p.aRz, p.eR, p.wR, p.gR, p.aRy);
    this.model.club.rotation.x = p.club;

    // Beina løses fra der føttene skal stå
    this.group.updateMatrixWorld(true);
    const root = this.model.root;
    const scale = root.getWorldScale(_a).x;
    const rootQ = root.getWorldQuaternion(_q);
    const leg = (s: number, th: THREE.Bone, kn: THREE.Bone, fo: THREE.Bone, x: number, y: number, z: number, pitch: number) => {
      const S = th.getWorldPosition(new THREE.Vector3());
      const T = root.localToWorld(new THREE.Vector3(x, y, z));
      _pole.set(s * 0.35, 0, -1).applyQuaternion(rootQ);
      solveLimb(th, kn, S, T, B.thigh * scale, B.shin * scale, _pole, true, _lower);
      _q2.copy(rootQ).multiply(new THREE.Quaternion().setFromEuler(_eu.set(-pitch, -s * 0.22, 0, 'YXZ')));
      fo.quaternion.copy(_lower).invert().multiply(_q2);
    };
    leg(-1, j.thighL, j.kneeL, j.footL, p.lx, p.ly, p.lz, p.lp);
    leg(1, j.thighR, j.kneeR, j.footR, p.rx, p.ry, p.rz, p.rp);

    // Nevene går aldri gjennom bakken: bøy albuen til de ligger oppå
    const floor = (this.groundY ?? this.group.position.y) + 0.1 * scale;
    for (const [sh, el, fi] of [[j.shoulderL, j.elbowL, j.fingersL], [j.shoulderR, j.elbowR, j.fingersR]] as const) {
      for (let i = 0; i < 8; i++) {
        sh.updateWorldMatrix(false, true);
        if (fi.getWorldPosition(_a).y >= floor) break;
        el.rotation.x += 0.07;
        sh.rotation.x += 0.02;
      }
    }

    // Skjegg og manke henger etter hodet
    if (dt > 1e-6) {
      const now = j.head.getWorldPosition(_a);
      const v = _b.subVectors(now, this.headAt).divideScalar(dt * scale);
      this.headAt.copy(now);
      if (v.lengthSq() < 100) {
        v.applyQuaternion(j.head.getWorldQuaternion(_q2).invert());
        const sw = this.sway;
        const k = 70;
        const c = 5;
        sw.vx += (k * (v.z * 0.22 - sw.x) - c * sw.vx) * dt;
        sw.vz += (k * (-v.x * 0.22 - sw.z) - c * sw.vz) * dt;
        sw.x += sw.vx * dt;
        sw.z += sw.vz * dt;
        const lim = (a: number) => Math.max(-0.5, Math.min(0.5, a));
        // Skjegget henger rett ned selv om hodet og kjeven vipper
        this.model.beard.rotation.set(lim(sw.x) - p.hx * 0.5 + p.jaw * 0.3, 0, lim(sw.z) - p.hz * 0.6);
        this.model.mane.rotation.set(lim(sw.x * 0.7) - p.hx * 0.35, 0, lim(sw.z * 0.7) - p.hz * 0.4);
      }
    }
  }

  /** Midt mellom nevene (verden): her treffer slaget bakken. */
  fists(out: THREE.Vector3): THREE.Vector3 {
    const j = this.model.joints;
    return out.copy(j.fingersL.getWorldPosition(_a)).add(j.fingersR.getWorldPosition(_b)).multiplyScalar(0.5);
  }
}

const _col = new THREE.Color();
