/**
 * Fjelltrollet i bevegelse. Det er skogstrollet i fjellskala (samme skjelett,
 * fjærer og beinløsning, se ForestTroll), men posituren styres av hva sjefen
 * gjør: `act` og `actT` settes av TrollBoss, og hvert angrep er noen få
 * nøkkelpositurer som fjærene binder sammen, så slagene får tyngde.
 *
 * +X er trollets høyre, −Z er fremover. Positive vinkler i rygg og hode
 * lener bakover, og «y» dreier mot venstre.
 */
import * as THREE from 'three';
import { DEATH, ease, easeIn, easeOut, ForestTroll, idle, make, mix, REEL, TROLL_GAIT, walk, type TrollPose } from '../forestTroll/ForestTroll';
import { MOUNTAIN_SCALE, mountainTrollModel, TROLL_BODY } from '../forestTroll/TrollModel';

export type BossAct = 'walk' | 'slam' | 'swipe' | 'grab' | 'hold' | 'throw' | 'boulder' | 'tree' | 'stomp' | 'roar' | 'transform';

/** Skrittene er lengre enn skogstrollets. */
const STRIDE = 1.25;
/** Farten (m/s) trollet går med når gangen spilles i vanlig tempo. */
export const MOUNTAIN_PACE = (((TROLL_GAIT.front + TROLL_GAIT.back) * STRIDE * TROLL_GAIT.freq) / TROLL_GAIT.stance) * MOUNTAIN_SCALE;

type Curve = (t: number) => number;
type Key = [number, TrollPose, Curve];

function keyed(keys: Key[], t: number): TrollPose {
  for (let i = 1; i < keys.length; i++) {
    const [t1, p1, curve] = keys[i]!;
    if (t <= t1) {
      const [t0, p0] = keys[i - 1]!;
      return mix(p0, p1, curve((t - t0) / Math.max(1e-4, t1 - t0)));
    }
  }
  return keys[keys.length - 1]![1];
}

/** Klubba bæres lavt foran ham i høyre neve. */
const CARRY = { aRx: 0.34, aRz: 0.24, eR: 0.6, wR: 0, gR: 1.35, club: 1.42 };
const ANKLE = TROLL_BODY.ankle;

function slam(b: TrollPose, t: number, wind: number): TrollPose {
  // Lener seg tungt bakover med furua høyt over hodet, så rett ned i bakken foran seg
  const up = make(b, {
    py: 0.6, pz: 0.05, prx: 0.06, sx: 0.16, cx: 0.22, hx: 0.22, jaw: 0.55,
    aRx: 2.7, aRz: 0.2, eR: 0.75, wR: 0.25, gR: 1.4, club: 1.25,
    aLx: 2.45, aLz: 0.12, eL: 1.05, wL: 0.2, gL: 1.2, lx: -0.31, rx: 0.31,
  });
  const peak = make(up, { py: 0.61, sx: 0.22, cx: 0.28, aRx: 2.9, eR: 0.9, aLx: 2.6, jaw: 0.75, club: 1.1 });
  const down = make(b, {
    py: 0.5, pz: -0.03, prx: -0.15, sx: -0.26, cx: -0.2, hx: 0.3, jaw: 0.3,
    aRx: -0.55, aRz: 0.06, eR: 1.5, wR: 0, gR: 1.4, club: 0.42,
    aLx: 0.75, aLz: 0.1, eL: 0.7, wL: 0, gL: 1.2, lx: -0.31, rx: 0.31,
  });
  // Knærne gir etter i det klubba treffer
  const sink = make(down, { py: 0.45, sx: -0.34, cx: -0.27, hx: 0.24, jaw: 0.15, club: 0.46 });
  const rest = make(down, { py: 0.49, sx: -0.22, cx: -0.18, hx: 0.34 });
  return keyed(
    [[0, b, ease], [wind * 0.62, up, ease], [wind - 0.1, peak, easeOut], [wind, down, easeIn], [wind + 0.12, sink, easeOut], [wind + 0.4, rest, ease], [wind + 0.9, b, ease]],
    t,
  );
}

function swipe(b: TrollPose, t: number, wind: number): TrollPose {
  // Vrir hele overkroppen til høyre med klubba lavt og langt bak, og pisker den rundt mot venstre
  const back = make(b, {
    py: 0.55, pry: -0.22, sx: -0.1, sy: -0.5, cy: -0.42, hy: 0.5, jaw: 0.4,
    aRx: 0.3, aRz: 1.1, eR: 0.35, wR: 0, gR: 1.4, club: 0.95,
    aLx: 0.7, aLz: 0.45, eL: 0.9, gL: 0.9,
  });
  const coil = make(back, { sy: -0.58, cy: -0.5, aRx: 0.2, aRz: 1.2 });
  const thru = make(b, {
    py: 0.52, pry: 0.24, sx: -0.24, sy: 0.55, cy: 0.5, hy: -0.35, jaw: 0.6,
    aRx: 0.75, aRz: -0.3, eR: 0.2, wR: -0.1, gR: 1.4, club: 0.72,
    aLx: -0.35, aLz: 0.7, eL: 0.7, gL: 0.9,
  });
  return keyed([[0, b, ease], [wind * 0.75, back, ease], [wind, coil, ease], [wind + 0.2, thru, ease], [wind + 0.45, thru, ease], [wind + 0.8, b, ease]], t);
}

function grab(b: TrollPose, t: number, wind: number): TrollPose {
  // Venstre kjempehånd åpnes bredt, og feier lavt langs bakken mot deg
  const open = make(b, { py: 0.54, sx: -0.2, cx: -0.15, sy: 0.3, cy: 0.2, hy: -0.3, jaw: 0.35, aLx: 0.5, aLz: 0.95, eL: 0.5, wL: -0.2, gL: -0.15 });
  const sweep = make(b, { py: 0.44, pz: -0.04, prx: -0.3, sx: -0.6, cx: -0.48, sy: -0.2, cy: -0.15, hx: 0.6, jaw: 0.5, aLx: 1.2, aLz: 0.02, eL: 0.12, wL: -0.25, gL: -0.1 });
  const shut = make(sweep, { gL: 1.3, wL: 0.2 });
  return keyed([[0, b, ease], [wind * 0.55, open, ease], [wind, sweep, easeIn], [wind + 0.1, shut, easeOut], [wind + 0.45, shut, ease], [wind + 0.8, b, ease]], t);
}

function hold(b: TrollPose, time: number, jolt: number): TrollPose {
  // Løfter deg opp foran det snerrende fjeset. Hvert trykk rykker i hånda og løsner grepet litt.
  const j = Math.sin(time * 31) * jolt;
  return make(b, {
    py: 0.59, sx: 0.06, cx: 0.1, hx: 0.02, hy: 0.22, hz: -0.1 + j * 0.05, jaw: 0.55 + Math.sin(time * 8) * 0.18,
    aLx: 1.6 + j * 0.12, aLz: 0.12 + j * 0.06, eL: 1.3, wL: 0.2 + j * 0.2, gL: 1.15 - jolt * 0.45,
  });
}

function fling(b: TrollPose, t: number, time: number): TrollPose {
  const from = hold(b, time, 0);
  const back = make(b, { py: 0.6, sx: 0.16, cx: 0.2, sy: 0.22, cy: 0.35, hy: -0.3, jaw: 0.8, aLx: 2.9, aLz: 0.25, eL: 0.95, gL: 1.2 });
  const out = make(b, { py: 0.5, sx: -0.36, cx: -0.3, sy: -0.25, cy: -0.4, hy: 0.3, jaw: 0.4, aLx: 1.3, aLz: 0.05, eL: 0.1, wL: -0.3, gL: -0.1 });
  return keyed([[0, from, ease], [0.3, back, easeOut], [0.47, out, easeIn], [0.7, out, ease], [1, b, ease]], t);
}

function dig(b: TrollPose, t: number, wind: number): TrollPose {
  // Bøyer seg dypt, slår neven i bakken og river opp, løfter det over hodet og slenger
  const down = make(b, { py: 0.44, prx: -0.3, sx: -0.62, cx: -0.46, sy: 0.15, hx: 0.5, jaw: 0.3, aLx: 0.95, aLz: 0.1, eL: 0.08, gL: 1.3 });
  const pull = make(down, { py: 0.47, sx: -0.5, aLx: 1.05, eL: 0.5 });
  const lift = make(b, { py: 0.6, sx: 0.18, cx: 0.22, sy: 0.15, cy: 0.3, hx: 0.2, hy: -0.2, jaw: 0.65, aLx: 2.75, aLz: 0.28, eL: 0.6, gL: 1.25 });
  const out = make(b, { py: 0.5, sx: -0.4, cx: -0.3, sy: -0.2, cy: -0.36, hy: 0.25, jaw: 0.4, aLx: 1.2, aLz: 0.05, eL: 0.1, wL: -0.3, gL: -0.1 });
  return keyed([[0, b, ease], [wind * 0.27, down, easeIn], [wind * 0.42, pull, easeOut], [wind * 0.85, lift, ease], [wind - 0.05, lift, ease], [wind + 0.12, out, easeIn], [wind + 0.35, out, ease], [wind + 0.7, b, ease]], t);
}

function stomp(b: TrollPose, t: number, wind: number): TrollPose {
  // Vekta over på venstre bein, høyre fot høyt med armene ut for balanse, og så rett ned
  const lift = make(b, {
    px: -0.1, py: 0.585, prz: -0.07, sx: 0.1, sz: -0.1, cx: 0.12, hx: 0.1, jaw: 0.4,
    rx: 0.3, ry: 0.42, rz: -0.14, rp: -0.35, aLx: 0.3, aLz: 0.85, eL: 0.6, aRz: 0.75, eR: 0.7,
  });
  const down = make(b, {
    px: 0.04, py: 0.5, prz: 0.04, prx: -0.2, sx: -0.3, cx: -0.22, hx: 0.3, jaw: 0.2,
    rx: 0.3, ry: ANKLE, rz: -0.26, rp: 0, aLx: 0.2, aLz: 0.5, eL: 0.4, aRz: 0.45,
  });
  const sink = make(down, { py: 0.46 });
  return keyed([[0, b, ease], [wind * 0.6, lift, ease], [wind - 0.07, make(lift, { ry: 0.46 }), ease], [wind, down, easeIn], [wind + 0.1, sink, easeOut], [wind + 0.4, down, ease], [wind + 0.8, b, ease]], t);
}

function roar(b: TrollPose, t: number, time: number, length: number): TrollPose {
  // Kaster hodet bakover, gaper vidt og spenner brystkassen
  const shake = Math.sin(time * 37) * 0.02;
  const back = make(b, {
    py: 0.6, pz: 0.04, sx: 0.2, cx: 0.3 + shake, hx: 0.6 + shake * 2, hz: shake * 3, jaw: 1, breath: 1.6,
    aLx: -0.25, aLz: 0.85, eL: 1.0, gL: 1.35, aRx: -0.2, aRz: 0.9, eR: 0.95, wR: 0.2, club: 0.55, lx: -0.33, rx: 0.33,
  });
  return keyed([[0, b, ease], [0.35, back, easeOut], [length - 0.4, back, ease], [length, b, ease]], t);
}

function transform(b: TrollPose, t: number, time: number, length: number): TrollPose {
  // Krummer seg sammen mens steinen kryper over ham, og reiser seg så som steinkjempe
  const shake = Math.sin(time * 43) * 0.025 * Math.min(1, t / 0.4);
  const curl = make(b, { py: 0.48, prx: -0.2, sx: -0.45 + shake, cx: -0.4, hx: -0.1, jaw: 0.3, aLx: 0.9, aLz: 0.1, eL: 1.5, gL: 1.4, aRx: 0.9, aRz: 0.1, eR: 1.3, club: 1.5, hz: shake * 2 });
  const rise = make(b, {
    py: 0.61, pz: 0.04, sx: 0.22, cx: 0.32 + shake, hx: 0.55, hz: shake * 3, jaw: 1, breath: 1.8,
    aLx: -0.3, aLz: 0.95, eL: 1.05, gL: 1.4, aRx: -0.25, aRz: 1.0, eR: 1.0, club: 0.55, lx: -0.34, rx: 0.34,
  });
  return keyed([[0, b, ease], [0.75, curl, ease], [1.15, curl, ease], [1.5, rise, easeOut], [length - 0.3, rise, ease], [length, b, ease]], t);
}

const AMBER = new THREE.Color('#ffb84d');
const _v = new THREE.Vector3();

export class MountainTroll extends ForestTroll {
  /** Hva sjefen gjør, og hvor lenge han har holdt på (s). Settes av TrollBoss. */
  act: BossAct = 'walk';
  actT = 0;
  /** Hvor lenge oppspenningen til angrepet varer (s). */
  wind = 1;
  /** Hvor lenge brølet eller forvandlingen varer (s). */
  length = 2;
  /** Gangen: hvor mye han går (0–1) og hvor langt i skrittene han er (tid i gang-animasjonen). */
  walkK = 0;
  walkT = 0;
  /** Fase to (0–1): steinhud med glødende sprekker. */
  rage = 0;
  /** Rykk i hånda når du vrir deg (dør ut av seg selv). */
  jolt = 0;

  constructor() {
    super(mountainTrollModel(), MOUNTAIN_SCALE);
    this.group.name = 'mountainTroll';
    this.reelPose = make(REEL, { py: 0.5, pz: 0.14, sx: 0.26, hx: 0.55, aRx: 0.1, aRz: 0.55, eR: 0.9, gR: 1.3, club: 1.2, rz: 0.3 });
    this.model.eyeMaterial.color.copy(AMBER);
    for (const s of this.model.eyeGlow) {
      s.material.color.set('#ff9d2e');
      s.scale.setScalar(0.11);
    }
  }

  /** Bytter angrep (eller tilbake til å gå). */
  setAct(act: BossAct, wind = 1, length = 2): void {
    this.act = act;
    this.actT = 0;
    this.wind = wind;
    this.length = length;
    this.switched = true;
  }

  /** Hvilken fot som nettopp ble satt ned mens `walkT` gikk fra `before` til nå: −1 venstre, 1 høyre, 0 ingen. */
  stepped(before: number): -1 | 0 | 1 {
    const a = Math.floor(before * TROLL_GAIT.freq * 2);
    const b = Math.floor(this.walkT * TROLL_GAIT.freq * 2);
    if (a === b) return 0;
    return b % 2 === 0 ? -1 : 1;
  }

  protected target(): { pose: TrollPose; haste: number } {
    const time = this.time;
    // Grunnposituren: står og puster, eller går med lange, tunge skritt, med klubba lavt foran seg
    let b = idle(time);
    if (this.walkK > 0.01) {
      const w = walk(this.walkT);
      w.lz *= STRIDE;
      w.rz *= STRIDE;
      w.py -= 0.022;
      b = mix(b, w, Math.min(1, this.walkK));
    }
    const k = 0.8;
    b.aRx += (CARRY.aRx - b.aRx) * k;
    b.aRz += (CARRY.aRz - b.aRz) * k;
    b.eR += (CARRY.eR - b.eR) * k;
    b.wR = CARRY.wR;
    b.gR = CARRY.gR;
    b.club = CARRY.club + Math.sin(time * 1.2) * 0.02;
    const t = this.actT;
    let pose = b;
    let haste = 1;
    switch (this.act) {
      case 'slam':
        pose = slam(b, t + 0.07, this.wind);
        haste = 2.4;
        break;
      case 'swipe':
        pose = swipe(b, t, this.wind);
        haste = 2.3;
        break;
      case 'grab':
        pose = grab(b, t, this.wind);
        haste = 2.2;
        break;
      case 'hold':
        pose = hold(b, time, this.jolt);
        haste = 1.6;
        break;
      case 'throw':
        pose = fling(b, t, time);
        haste = 2.6;
        break;
      case 'boulder':
      case 'tree':
        pose = dig(b, t, this.wind);
        haste = 2;
        break;
      case 'stomp':
        pose = stomp(b, t, this.wind);
        haste = 2.2;
        break;
      case 'roar':
        pose = roar(b, t, time, this.length);
        haste = 1.5;
        break;
      case 'transform':
        pose = transform(b, t, time, this.length);
        haste = 1.5;
        break;
    }
    return { pose, haste };
  }

  update(dt: number): void {
    this.jolt = Math.max(0, this.jolt - dt * 4);
    if (this.death < 0) {
      // Fase to: kald stein med sprekker som gløder og pulserer
      const u = this.model.uniforms;
      u.petrify.value = 0.92 * this.rage;
      u.crack.value = 0.78 * this.rage;
      u.glow.value = this.rage * (0.8 + 0.18 * Math.sin(this.time * 3));
    }
    super.update(dt);
  }

  protected dying(td: number, dt: number): void {
    super.dying(td, dt);
    // Var han steinkjempe, slukner gløden og sprekkene trekker seg sammen før de åpner seg igjen og han knuses
    const u = this.model.uniforms;
    u.petrify.value = Math.max(u.petrify.value, 0.92 * this.rage);
    u.glow.value = this.rage * 0.8 * (1 - ease(td / 0.75));
    if (td < DEATH.crack) u.crack.value = 0.78 * this.rage * (1 - 0.7 * ease(td / DEATH.stone));
    else u.crack.value = Math.max(u.crack.value, 0.3 * this.rage);
  }

  revive(): void {
    super.revive();
    this.model.eyeMaterial.color.copy(AMBER);
    this.model.heldRock.visible = this.model.heldTree.visible = false;
  }

  protected apply(p: TrollPose, dt: number): void {
    super.apply(p, dt);
    // Rotklumpen går aldri gjennom bakken: vipp klubba opp til den ligger oppå
    const club = this.model.club;
    const floor = (this.groundY ?? this.group.position.y) + 0.14 * this.scale;
    for (let i = 0; i < 24; i++) {
      club.updateWorldMatrix(false, true);
      if (this.model.clubHead.getWorldPosition(_v).y >= floor) break;
      club.rotation.x += 0.04;
    }
    // Furuene på ryggen svaier etter når han tramper og slår
    const sw = this.sway;
    this.model.pines.forEach((g, i) => {
      g.rotation.x = sw.x * 0.55 + Math.sin(this.time * 1.3 + i * 1.9) * 0.025;
      g.rotation.z = sw.z * 0.55 + Math.sin(this.time * 1.1 + i * 2.7) * 0.025;
    });
  }
}
