/**
 * Animasjonene til lærlingen, som ren matematikk (ingen Three.js), så de kan
 * testes. En positur sier hvor bekkenet, føttene, hendene og staven skal være
 * (i figurens eget rom: -Z er fremover, +X er høyre, y = 0 er bakken).
 * Apprentice.ts finner leddvinklene ut fra dette, så føttene står støtt i
 * bakken og hendene faktisk griper rundt staven.
 */
import { ECLIPSE_T, liftAt } from '../../magic/eclipseMath';

export type Vec = [number, number, number];

export interface Pose {
  /** Hele figuren løftet over bakken (hopp og sveving). */
  lift: number;
  pelvis: Vec;
  /** Three-vinkler: x < 0 lener fremover, y > 0 snur mot venstre. */
  pelvisRot: Vec;
  spine: Vec;
  head: Vec;
  /** Anklene. */
  footL: Vec;
  footR: Vec;
  /** [tærne ned, tærne ut til venstre, 0]. */
  footRotL: Vec;
  footRotR: Vec;
  /** Retningen knærne peker. */
  kneeL: Vec;
  kneeR: Vec;
  /** Frie hender: håndleddet i forhold til skulderen. */
  handL: Vec;
  handR: Vec;
  /** [bøy mot håndflaten, vri (håndflaten frem når armen henger), 0]. */
  handRotL: Vec;
  handRotR: Vec;
  /** Retningen albuene peker. */
  elbowL: Vec;
  elbowR: Vec;
  /** 0–1: hvor fast hånden holder i staven, og hvor på staven (meter fra bunnen). */
  gripL: number;
  gripR: number;
  tL: number;
  tR: number;
  /** Bunnen av staven, og retningen fra bunn til topp. */
  staffPos: Vec;
  staffDir: Vec;
  /** Fingrene: 5 × bøy ved knoken, 5 × bøy i fingeren, sprik. Tommel først. */
  fingersL: number[];
  fingersR: number[];
  /** Hvor sterkt runene og krystallen lyser, og om lyset er gyllent (1) eller cyan (0). */
  glow: number;
  gold: number;
  /** Gnister rundt klohånden, og lysspor etter staven. */
  spark: number;
  trail: number;
  /** Oppdrift (sveving) og fartsvind (m/s) som drar i hår, flasker og tunika. */
  updraft: number;
  wind: number;
}

export const FINGERS = {
  relax: [0.3, 0.3, 0.36, 0.42, 0.48, 0.3, 0.35, 0.4, 0.45, 0.5, 0],
  open: [0.05, 0.04, 0.03, 0.05, 0.08, 0.1, 0.08, 0.08, 0.1, 0.12, 0.6],
  fist: [0.75, 1.2, 1.25, 1.25, 1.25, 0.7, 1.3, 1.3, 1.3, 1.3, 0],
  claw: [0.1, 0.3, 0.28, 0.3, 0.34, 0.9, 1.2, 1.2, 1.2, 1.2, 1],
  snapPre: [0.8, 0.35, 0.95, 1.3, 1.35, 0.55, 0.5, 0.95, 1.3, 1.3, 0],
  snapPost: [0.65, 0.25, 1.5, 1.3, 1.35, 0.4, 0.35, 1.25, 1.3, 1.3, 0],
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Myk start og stopp. */
export const ease = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeIn = (t: number) => Math.pow(clamp01(t), 3);
/** Snert: skyter av gårde og bremser mykt inn (utløsningen i et slag eller et kast). */
const snapOut = (t: number) => (1 - Math.pow(2, -9 * clamp01(t))) / (1 - Math.pow(2, -9));
/** Går litt forbi målet og faller så på plass (etterheng). */
const overshoot = (t: number) => {
  const k = clamp01(t) - 1;
  return 1 + 2.5 * k * k * k + 1.5 * k * k;
};
/** To–tre sinuser i utakt: en rolig, levende bevegelse som aldri gjentar seg helt likt. */
const drift = (time: number, f: number, seed: number) => Math.sin(time * f + seed) * 0.6 + Math.sin(time * f * 2.09 + seed * 2.3) * 0.28 + Math.sin(time * f * 0.47 + seed * 0.7) * 0.12;
const TAU = Math.PI * 2;

function norm(v: Vec): Vec {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Blander to positurer (0 = a, 1 = b). */
export function blend(a: Pose, b: Pose, t: number): Pose {
  const out = {} as Record<string, unknown>;
  const A = a as unknown as Record<string, number | number[]>;
  const Bp = b as unknown as Record<string, number | number[]>;
  for (const key of Object.keys(A)) {
    const x = A[key]!;
    const y = Bp[key]!;
    out[key] = typeof x === 'number' ? lerp(x, y as number, t) : x.map((v, i) => lerp(v, (y as number[])[i]!, t));
  }
  const p = out as unknown as Pose;
  p.staffDir = norm(p.staffDir);
  return p;
}

function make(base: Pose, over: Partial<Pose>): Pose {
  return { ...base, ...over };
}

/** Står selvsikkert i kontrapost med staven plantet naturlig ved siden av seg (som i concept art). */
export const STAND: Pose = {
  lift: 0,
  pelvis: [0.022, 0.932, 0.008],
  pelvisRot: [-0.015, -0.18, 0.03],
  spine: [0.055, 0.14, -0.026],
  head: [-0.02, 0.05, -0.008],
  footL: [-0.145, 0.09, -0.095],
  footR: [0.15, 0.09, 0.075],
  footRotL: [0, 0.24, 0],
  footRotR: [0, -0.32, 0],
  kneeL: [-0.24, 0, -1],
  kneeR: [0.28, 0, -1],
  handL: [-0.088, -0.465, -0.145],
  handR: [0.045, -0.48, 0.02],
  handRotL: [0.16, 0.28, 0],
  handRotR: [0.1, 0, 0],
  elbowL: [-0.44, 0.02, 0.88],
  elbowR: [0.46, -0.22, 0.85],
  gripL: 0,
  gripR: 1,
  tL: 0.9,
  tR: 1.15,
  staffPos: [0.29, 0, -0.19],
  staffDir: norm([0.048, 1, -0.055]),
  fingersL: FINGERS.relax,
  fingersR: FINGERS.relax,
  glow: 0,
  gold: 0,
  spark: 0,
  trail: 0,
  updraft: 0,
  wind: 0,
};

function idle(time: number): Pose {
  // Levende, rolig pust, selvsikker vektoverføring og våkent blikk
  const breath = Math.sin(time * 1.85) * 0.7 + Math.sin(time * 0.83 + 1) * 0.3;
  const shift = drift(time, 0.41, 0.4);
  const look = drift(time, 0.33, 2.1);
  return make(STAND, {
    pelvis: [0.022 + shift * 0.014, 0.932 + breath * 0.004 - Math.abs(shift) * 0.004, 0.008 + 0.004 * drift(time, 0.5, 5)],
    pelvisRot: [-0.015, -0.18 + shift * 0.028, 0.03 - shift * 0.028],
    spine: [0.055 + breath * 0.02, 0.14 + look * 0.04 - shift * 0.025, -0.026 + shift * 0.03],
    head: [-0.02 - breath * 0.015 + drift(time, 0.57, 3.3) * 0.024, 0.05 + look * 0.1, -0.008 - shift * 0.02],
    handL: [-0.088 - shift * 0.01, -0.465 + breath * 0.008, -0.145 + drift(time, 0.7, 1.2) * 0.015],
    handRotL: [0.16 + breath * 0.035, 0.28 + 0.05 * shift, 0],
    staffDir: norm([0.048 + shift * 0.012, 1, -0.055 + breath * 0.008]),
  });
}

// --- Gå, løpe, sprinte --------------------------------------------------------

interface Gait {
  /** Steg i sekundet delt på to: hele sykluser (venstre + høyre) per sekund. */
  freq: number;
  /** Hvor langt foran og bak kroppen foten er i bakken. */
  front: number;
  back: number;
  /** Andel av syklusen foten står i bakken. */
  stance: number;
  lift: number;
  /** Hvor mye tærne peker opp i det hælen treffer, og ned i frasparket. */
  strike: number;
  toeOff: number;
  pelvisY: number;
  bob: number;
  bobShift: number;
  sway: number;
  yaw: number;
  lean: number;
  /** Armsving: midtpunkt og utslag (radianer), og hvor bøyd albuen er. */
  armMid: number;
  arm: number;
  elbow: number;
}

export const GAITS: Record<'walk' | 'run' | 'sprint' | 'backpedal', Gait> = {
  walk: { freq: 0.98, front: 0.29, back: 0.35, stance: 0.6, lift: 0.075, strike: 0.3, toeOff: 0.75, pelvisY: 0.916, bob: 0.024, bobShift: 0.02, sway: 0.032, yaw: 0.15, lean: 0.04, armMid: 0.02, arm: 0.54, elbow: 0.26 },
  run: { freq: 1.45, front: 0.23, back: 0.51, stance: 0.37, lift: 0.21, strike: 0.08, toeOff: 1.0, pelvisY: 0.884, bob: 0.038, bobShift: 0.185, sway: 0.015, yaw: 0.19, lean: 0.24, armMid: -0.14, arm: 0.62, elbow: 0.98 },
  sprint: { freq: 1.85, front: 0.24, back: 0.62, stance: 0.29, lift: 0.28, strike: -0.05, toeOff: 1.15, pelvisY: 0.85, bob: 0.042, bobShift: 0.145, sway: 0.01, yaw: 0.24, lean: 0.46, armMid: -0.18, arm: 0.82, elbow: 1.12 },
  backpedal: { freq: 1.32, front: 0.24, back: 0.34, stance: 0.5, lift: 0.135, strike: 0.14, toeOff: 0.58, pelvisY: 0.885, bob: 0.024, bobShift: 0.12, sway: 0.022, yaw: 0.14, lean: 0.13, armMid: 0.08, arm: 0.42, elbow: 0.58 },
};

/** Farten bakken må gli bakover med for at føttene ikke skal skli. */
export function gaitSpeed(g: Gait): number {
  return ((g.front + g.back) * g.freq) / g.stance;
}

/** Fotens bane gjennom én syklus (u = 0 er i det hælen treffer bakken foran). */
export function footPath(g: Gait, u: number): { z: number; y: number; pitch: number } {
  u = u - Math.floor(u);
  if (u < g.stance) {
    const k = u / g.stance;
    let pitch = 0;
    if (k < 0.16) pitch = -g.strike * (1 - k / 0.16);
    else if (k > 0.5) pitch = g.toeOff * Math.pow((k - 0.5) / 0.5, 1.5);
    return { z: -g.front + (g.front + g.back) * k, y: 0.09 + 0.13 * Math.sin(Math.max(0, pitch)), pitch };
  }
  const k = (u - g.stance) / (1 - g.stance);
  const e = ease(k);
  const off = 0.13 * Math.sin(g.toeOff);
  return {
    z: g.back - (g.front + g.back) * e,
    y: 0.09 + off * (1 - k) * (1 - k) + g.lift * Math.sin(Math.PI * Math.pow(k, 0.75)),
    // Ankelen er slakk: tærne henger litt i svinget før foten vippes opp til nedslaget
    pitch: lerp(g.toeOff, -g.strike, ease(k * 1.15)) + 0.16 * Math.sin(Math.PI * k) * (1 - k),
  };
}

/**
 * Fotens bane under backpedal (bevegelse bakover +Z mens magikeren ser fremover -Z):
 * Foten lander mykt på forfoten bak (+back), glir FREMOVER (-Z) mot bakken mens den
 * bærer vekt, løfter seg og strekker seg bakover for neste steg.
 */
export function backFootPath(g: Gait, u: number): { z: number; y: number; pitch: number } {
  u = u - Math.floor(u);
  if (u < g.stance) {
    const k = u / g.stance;
    let pitch = 0;
    // Lander på tåballen bak (+pitch), ruller flatt og skyver fra foran
    if (k < 0.24) pitch = g.toeOff * 0.75 * Math.pow(1 - k / 0.24, 1.4);
    else if (k > 0.76) pitch = -g.strike * ((k - 0.76) / 0.24);
    return { z: g.back - (g.front + g.back) * k, y: 0.09 + 0.08 * Math.sin(Math.max(0, pitch)), pitch };
  }
  const k = (u - g.stance) / (1 - g.stance);
  const e = ease(k);
  return {
    z: -g.front + (g.front + g.back) * e,
    y: 0.09 + g.lift * Math.sin(Math.PI * Math.pow(k, 0.85)),
    pitch: lerp(-g.strike, g.toeOff * 0.75, ease(k)) + 0.14 * Math.sin(Math.PI * k),
  };
}

function shoulderGuess(pelvisY: number, lean: number, side: number): Vec {
  return [side * 0.185, pelvisY + 0.04 + 0.4 * Math.cos(lean), -0.4 * Math.sin(lean)];
}

function gaitPose(kind: 'walk' | 'run' | 'sprint' | 'backpedal', t: number): Pose {
  const g = GAITS[kind];
  const isBack = kind === 'backpedal';
  const ph = t * g.freq;
  const phi = TAU * ph;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  /** Samme sving, litt senere: bevegelsen forplanter seg utover i kroppen som en pisk. */
  const late = (d: number) => Math.cos(phi - d);
  const L = isBack ? backFootPath(g, ph) : footPath(g, ph);
  const R = isBack ? backFootPath(g, ph + 0.5) : footPath(g, ph + 0.5);
  // Hofta synker i det foten treffer bakken og løfter seg midt i steget
  const pelvisY = g.pelvisY - g.bob * Math.cos(2 * TAU * (ph - g.bobShift));
  // Venstre arm pumper rent frem-og-tilbake langs siden (aldri på tvers over brystet eller borti hofteflaskene!)
  const mid = g.armMid + 0.34 * g.lean + (kind === 'walk' ? 0.08 : 0);
  const dirSign = isBack ? -1 : 1;
  const th = mid - dirSign * g.arm * c;
  const thLate = mid - dirSign * g.arm * late(0.45);
  const bend = g.elbow + (kind === 'walk' ? 0.14 + 0.22 * Math.max(0, Math.sin(thLate)) : 0.18 * Math.sin(thLate - g.armMid));
  const fore = th + bend + 0.58 * (thLate - th);
  const handL: Vec = isBack
    ? [
        -0.16 - 0.022 * Math.max(0, -Math.sin(th)),
        -0.31 - 0.07 * Math.cos(th) - 0.11 * Math.cos(fore),
        -0.2 - 0.14 * Math.sin(th) - 0.12 * Math.sin(fore),
      ]
    : [
        // Tydelig klar av både hofteflaskene og brystkassa selv når overkroppen kontraroterer!
        kind === 'walk'
          ? -0.142 - 0.025 * Math.max(0, -Math.sin(th))
          : -0.145 - 0.032 * Math.max(0, -Math.sin(th)),
        -0.29 * Math.cos(th) - 0.255 * Math.cos(fore),
        -0.29 * Math.sin(th) - 0.255 * Math.sin(fore),
      ];
  const wrist = 0.12 - 0.3 * g.arm * Math.sin(phi - 0.85);
  const roll = kind === 'walk' ? 0.06 : kind === 'run' ? 0.055 : isBack ? 0.045 : 0.048;
  const pump = kind === 'walk' ? 0.018 : kind === 'run' ? 0.036 : isBack ? 0.022 : 0.045;
  const sh = shoulderGuess(pelvisY, g.lean, 1);
  let staffPos: Vec;
  let staffDir: Vec;
  let tR: number;
  if (kind === 'walk') {
    // Vandrestav: rolig, selvsikker rytme godt ut på høyre side
    const plant = 0.56;
    const u = ph - Math.floor(ph);
    let bz: number;
    let by = 0;
    if (u < plant) bz = -0.38 + ((g.front + g.back) / g.stance) * u;
    else {
      const k = (u - plant) / (1 - plant);
      const end = -0.38 + ((g.front + g.back) / g.stance) * plant;
      bz = lerp(end, -0.38, ease(k));
      by = 0.09 * Math.sin(Math.PI * k);
    }
    staffPos = [0.35, by, bz];
    const hand: Vec = [0.32, pelvisY + 0.19, -0.14 + 0.3 * (bz + 0.12)];
    staffDir = norm([hand[0] - staffPos[0] + 0.04, hand[1] - staffPos[1], hand[2] - staffPos[2] - 0.05]);
    tR = 1.14;
  } else if (kind === 'backpedal') {
    // Kampklar backpedal: staven holdes skrått frem-ut på høyre side, klar til å skyte mens han trekker seg bakover
    staffDir = norm([0.15 + 0.03 * Math.sin(phi - 0.7), 0.72 + 0.04 * Math.cos(2 * phi - 0.5), -0.68 - 0.05 * late(0.7)]);
    tR = 0.92;
    const hand: Vec = [sh[0] + 0.16, sh[1] - 0.24 + 0.022 * Math.cos(2 * TAU * ph), sh[2] - 0.24 + 0.045 * c];
    staffPos = [hand[0] - staffDir[0] * tR, hand[1] - staffDir[1] * tR, hand[2] - staffDir[2] * tR];
  } else if (kind === 'run') {
    // Atletisk løp: staven bæres skrått frem-ut til høyre, helt klar av høyre lår og kne!
    staffDir = norm([0.18 + 0.04 * Math.sin(phi - 0.85), 0.66 + 0.06 * Math.cos(2 * phi - 0.6), -0.73 - 0.08 * late(0.85)]);
    tR = 0.88;
    const hand: Vec = [sh[0] + 0.17, sh[1] - 0.28 + 0.03 * Math.cos(2 * TAU * ph), sh[2] - 0.24 - 0.07 * c];
    staffPos = [hand[0] - staffDir[0] * tR, hand[1] - staffDir[1] * tR, hand[2] - staffDir[2] * tR];
  } else {
    // Heroisk sprint: lav, strømlinjeformet og skrått fremover langs høyre side
    staffDir = norm([0.12 + 0.04 * Math.sin(phi - 0.85), 0.22 + 0.06 * Math.sin(2 * phi - 0.85), -0.96]);
    tR = 0.94;
    const hand: Vec = [0.35, pelvisY + 0.02, -0.15 - 0.14 * c];
    staffPos = [hand[0] - staffDir[0] * tR, hand[1] - staffDir[1] * tR, hand[2] - staffDir[2] * tR];
  }
  const footX = kind === 'walk' ? 0.105 : isBack ? 0.112 : 0.098;
  return make(STAND, {
    // Hofta driver steget: myk vektforskyvning, brystet kontraroterer og hodet holder blikket fokusert fremover
    pelvis: [-g.sway * s, pelvisY, -0.05 * g.lean],
    pelvisRot: [-g.lean * 0.4 + pump * 0.4 * Math.cos(2 * phi + 0.5), -dirSign * g.yaw * c, -roll * s],
    spine: [-g.lean * 0.6 + pump * Math.cos(2 * phi - 0.9), dirSign * g.yaw * 1.5 * late(0.3), roll * 0.9 * Math.sin(phi - 0.3)],
    head: [g.lean * 0.82 - pump * 0.7 * Math.cos(2 * phi - 1.5), -dirSign * g.yaw * 0.65 * late(0.6), -roll * 0.4 * Math.sin(phi - 0.6)],
    footL: [-footX, L.y, L.z],
    footR: [footX, R.y, R.z],
    footRotL: [L.pitch, 0.08, 0],
    footRotR: [R.pitch, -0.08, 0],
    kneeL: [-0.14, 0, -1],
    kneeR: [0.14, 0, -1],
    handL,
    handRotL: [wrist, kind === 'walk' ? 0.02 : isBack ? 0.25 : 0.06, 0],
    handRotR: [0.12 + 0.12 * Math.sin(phi - 0.85), 0, 0],
    // Albuen peker naturlig rett bakover og svakt utover langs ribbeina
    elbowL: kind === 'walk' ? [-0.46, -0.1, 0.88] : isBack ? [-0.58, -0.22, 0.78] : [-0.44, -0.32, 0.84],
    elbowR: kind === 'sprint' ? [0.55, 0.32, 0.88] : [0.48, -0.22, 0.86],
    tR,
    staffPos,
    staffDir,
    fingersL: kind === 'walk' || isBack ? FINGERS.relax : FINGERS.fist,
    wind: isBack ? 0 : gaitSpeed(g),
  });
}

// --- Hopp og sveving -------------------------------------------------------------

const oneHandStaff = (grip: Vec, dir: Vec, tR = 0.95): Partial<Pose> => {
  const d = norm(dir);
  return { staffDir: d, staffPos: [grip[0] - d[0] * tR, grip[1] - d[1] * tR, grip[2] - d[2] * tR], tR, gripR: 1, gripL: 0 };
};

const CROUCH = make(STAND, {
  pelvis: [0.01, 0.76, 0.03],
  pelvisRot: [-0.26, -0.14, 0],
  spine: [-0.26, 0.1, 0],
  head: [0.24, 0.04, 0],
  footL: [-0.15, 0.09, -0.12],
  footR: [0.16, 0.09, 0.1],
  handL: [-0.18, -0.26, -0.24],
  handRotL: [0.1, 0.4, 0],
  elbowL: [-0.65, -0.25, 0.7],
  elbowR: [0.55, -0.25, 0.8],
  ...oneHandStaff([0.34, 0.98, -0.14], [0.22, 0.72, -0.66], 0.94),
  fingersL: FINGERS.open,
});

function airPose(up: number): Pose {
  // Heroisk anime-hopp: én hånd sveiper krystallstaven skrått ut-ned til høyre, venstre arm bøyd atletisk for balanse!
  const fall = clamp01(-up);
  const grip: Vec = [0.36, lerp(1.12, 1.04, fall), lerp(-0.1, -0.02, fall)];
  const dir: Vec = [0.28, lerp(0.56, 0.74, fall), lerp(-0.78, -0.62, fall)];
  return make(STAND, {
    pelvis: [0.01, 0.95, 0],
    pelvisRot: [-0.14 + 0.08 * fall, -0.14, 0],
    spine: [-0.14 + 0.1 * fall, 0.12, 0],
    head: [0.08 - 0.16 * fall, 0.04, 0],
    footL: [-0.12, lerp(0.46, 0.28, fall), lerp(-0.28, -0.18, fall)],
    footR: [0.13, lerp(0.24, 0.14, fall), lerp(0.32, 0.2, fall)],
    footRotL: [lerp(0.45, 0.35, fall), 0.12, 0],
    footRotR: [lerp(0.82, 0.45, fall), -0.14, 0],
    handL: [-0.26, lerp(-0.22, -0.12, fall), lerp(-0.24, -0.16, fall)],
    handRotL: [0.14, 0.32, 0],
    elbowL: [-0.76, -0.44, 0.48],
    elbowR: [0.66, -0.3, 0.72],
    ...oneHandStaff(grip, dir, 0.92),
    fingersL: FINGERS.relax,
  });
}

const JUMP_T = { crouch: 0.22, air: 0.98, land: 1.14, end: 1.6 };

function jump(t: number, time: number): Pose {
  const T = JUMP_T;
  // Oppspenning: synker litt forbi huk før satsen
  if (t < T.crouch) return blend(idle(time), CROUCH, overshoot(t / T.crouch));
  if (t < T.air) {
    const s = (t - T.crouch) / (T.air - T.crouch);
    const p = airPose(1 - 2 * s);
    p.lift = 4 * 0.72 * s * (1 - s);
    // Skyter fart ut i satsen, og gjør seg klar til å lande
    const k = s < 0.2 ? snapOut(s / 0.2) : s > 0.86 ? 1 - ease((s - 0.86) / 0.14) * 0.6 : 1;
    const from = make(CROUCH, { pelvis: [0, 0.95, 0], pelvisRot: [-0.1, -0.1, 0], footRotL: [0.75, 0.12, 0], footRotR: [0.75, -0.12, 0], lift: p.lift });
    return blend(from, p, k);
  }
  // Landingen: knærne tar imot støtet, så retter han seg opp litt for høyt og faller til ro
  const deep = make(CROUCH, { pelvis: [0.01, 0.7, 0.04], spine: [-0.34, 0.1, 0], head: [0.3, 0.04, 0] });
  if (t < T.land) return blend(make(CROUCH, { pelvis: [0, 0.9, 0] }), deep, snapOut((t - T.air) / (T.land - T.air)));
  return blend(deep, idle(time), overshoot((t - T.land) / (T.end - T.land)));
}

function hover(_t: number, time: number): Pose {
  // Grasiøs Ghibli-sveving: asymmetriske bein (ett kne bøyd opp, ett strakt), balanserte åpne magi-armer klar av hofte/sekk!
  const bob = Math.sin(time * 1.7) * 0.65 + Math.sin(time * 2.9 + 1) * 0.35;
  const sway = drift(time, 0.8, 0.3);
  const turn = drift(time, 0.36, 4);
  const armL = drift(time, 1.1, 1.7);
  const armR = drift(time, 0.93, 3.9);
  return make(STAND, {
    lift: 0.44 + 0.055 * bob,
    pelvis: [0.014 * sway, 0.95, 0.01 * turn],
    pelvisRot: [0.05 + 0.03 * sway, -0.14 + 0.06 * turn, 0.03 * bob],
    spine: [0.09 + 0.025 * Math.sin(time * 1.7 - 0.5), 0.12 + 0.05 * sway - 0.04 * turn, -0.025 * Math.sin(time * 1.7 - 0.4)],
    head: [-0.07 + 0.025 * Math.sin(time * 1.7 - 0.9), 0.04 + 0.07 * drift(time, 0.5, 2), 0.025 * sway],
    // Asymmetriske sveve-bein: venstre kne løftet mykt frem, høyre henger avslappet bakover
    footL: [-0.11, 0.28 + 0.018 * Math.sin(time * 1.7 - 1.1), -0.16 - 0.025 * drift(time, 0.9, 1)],
    footR: [0.11, 0.1 + 0.015 * Math.sin(time * 1.7 - 1.6), 0.12 + 0.03 * drift(time, 0.75, 2.6)],
    footRotL: [0.68 + 0.1 * Math.sin(time * 1.7 - 1.4), 0.14, 0],
    footRotR: [0.8 + 0.1 * Math.sin(time * 1.7 - 1.9), -0.16, 0],
    kneeL: [-0.24, 0, -1],
    kneeR: [0.18, 0, -1],
    // Begge armer flyter elegant ut-og-ned til siden med glødende håndflater, helt klar av sekken og flaskene
    handL: [-0.33 - 0.02 * armL, -0.27 + 0.025 * Math.sin(time * 1.7 - 0.8), -0.16 + 0.025 * drift(time, 0.6, 5)],
    handR: [0.27 + 0.02 * armR, -0.32 + 0.02 * Math.sin(time * 1.7 - 1.1), -0.14 + 0.02 * drift(time, 0.68, 0.9)],
    handRotL: [-0.16 + 0.08 * Math.sin(time * 1.7 - 1.4), 0.72 + 0.08 * armL, 0],
    handRotR: [-0.15 + 0.1 * Math.sin(time * 1.7 - 1.7), 0.85 + 0.08 * armR, 0],
    elbowL: [-0.76, -0.26, 0.58],
    elbowR: [0.66, -0.25, 0.72],
    gripR: 0,
    staffPos: [0.54, 0.12 + 0.045 * Math.sin(time * 1.3 + 1), 0.08],
    staffDir: norm([0.12 + 0.05 * Math.sin(time * 0.7), 0.98, -0.1 + 0.05 * Math.cos(time * 0.9)]),
    fingersL: FINGERS.open,
    fingersR: FINGERS.open,
    glow: 0.85 + 0.15 * Math.sin(time * 3.1),
    updraft: 1,
  });
}

// --- Trylling ---------------------------------------------------------------------

type Key = [number, Pose, ((t: number) => number)?];

/** Går gjennom nøkkelposiiturer: [tid, positur, kurve inn mot denne]. */
function seq(t: number, keys: Key[]): Pose {
  if (t <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, p1, curve] = keys[i]!;
    if (t <= t1) {
      const [t0, p0] = keys[i - 1]!;
      return blend(p0, p1, (curve ?? ease)((t - t0) / (t1 - t0)));
    }
  }
  return keys[keys.length - 1]![1];
}

function raise(t: number, time: number): Pose {
  // Heroisk skjold-/sol-løft: bred, jordet kraftstilling, høyre arm støter staven mot himmelen og venstre hånd kanaliserer fremover!
  const pulse = 0.85 + 0.15 * Math.sin(time * 9);
  const stance: Partial<Pose> = {
    footL: [-0.25, 0.09, -0.24],
    footR: [0.26, 0.09, 0.22],
    footRotL: [0, 0.3, 0],
    footRotR: [0, -0.42, 0],
    kneeL: [-0.32, 0, -1],
    kneeR: [0.38, 0, -1],
    gold: 1,
  };
  const ready = make(STAND, {
    ...stance,
    pelvis: [0.02, 0.81, 0.02],
    pelvisRot: [-0.08, -0.24, 0],
    spine: [-0.14, 0.18, 0],
    head: [0.1, 0.08, 0],
    ...oneHandStaff([0.28, 1.04, -0.28], [0.18, 0.86, -0.46], 0.96),
    handL: [-0.16, -0.26, -0.32],
    handRotL: [-0.18, 0.85, 0],
    elbowL: [-0.68, -0.45, 0.52],
    elbowR: [0.68, -0.3, 0.6],
    fingersL: FINGERS.open,
    glow: 0.35,
  });
  const low = make(ready, {
    pelvis: [0.02, 0.77, 0.03],
    spine: [-0.2, 0.2, 0],
    ...oneHandStaff([0.26, 0.96, -0.3], [0.16, 0.8, -0.56], 0.96),
  });
  const up = make(ready, {
    pelvis: [0.01, 0.875, -0.02],
    pelvisRot: [-0.02, -0.24, 0],
    spine: [0.11, 0.22, -0.03],
    head: [0.16, 0.04, 0],
    ...oneHandStaff([0.33, 1.63, -0.22], [0.2, 0.95, -0.22], 0.82),
    handL: [-0.24, -0.24, -0.34],
    handRotL: [-0.22, 0.82, 0],
    elbowL: [-0.72, -0.48, 0.5],
    elbowR: [0.75, -0.1, 0.45],
    fingersL: FINGERS.open,
    glow: pulse,
  });
  const over = make(up, {
    pelvis: [0.01, 0.89, -0.03],
    spine: [0.16, 0.24, -0.04],
    head: [0.22, 0.04, 0],
    ...oneHandStaff([0.34, 1.69, -0.2], [0.22, 0.96, -0.18], 0.82),
  });
  return seq(t, [[0, idle(time)], [0.22, low, ease], [0.42, over, snapOut], [0.6, up], [1.15, up], [1.42, ready], [1.75, idle(time), overshoot]]);
}

function claw(t: number, time: number): Pose {
  const shake = Math.sin(time * 47) * 0.006;
  const low: Partial<Pose> = {
    footL: [-0.16, 0.09, -0.44],
    footR: [0.2, 0.1, 0.38],
    footRotL: [0, 0.12, 0],
    footRotR: [0.1, -0.62, 0],
    kneeL: [-0.22, 0, -1],
    kneeR: [0.55, 0, -1],
    elbowR: [0.68, -0.25, 0.78],
    gold: 0,
  };
  const wind = make(STAND, {
    ...low,
    pelvis: [0.02, 0.84, 0.02],
    pelvisRot: [-0.06, -0.18, 0],
    spine: [-0.08, 0.28, 0],
    head: [0.05, -0.14, 0],
    handL: [-0.08, -0.1, -0.2],
    handRotL: [-0.55, -1.35, 0],
    elbowL: [-0.65, -0.75, 0.45],
    fingersL: FINGERS.claw,
    ...oneHandStaff([0.38, 1.08, 0.08], [0.26, 0.42, -0.86], 0.96),
    glow: 0.5,
  });
  const out = make(wind, {
    pelvis: [-0.02, 0.77, -0.12],
    pelvisRot: [-0.14, -0.3, 0],
    spine: [-0.18, -0.28, 0],
    head: [0.2, 0.42, 0],
    handL: [0.08 + shake, -0.06, -0.52],
    handRotL: [-1.05, -1.5, 0],
    elbowL: [-0.55, -0.65, 0.35],
    ...oneHandStaff([0.38, 1.04, 0.02], [0.28, 0.36, -0.88], 0.96),
    glow: 1,
    spark: 1,
  });
  const push = make(out, { handL: [0.11, -0.04, -0.56], pelvis: [-0.02, 0.75, -0.16], spine: [-0.24, -0.34, 0], handRotL: [-1.2, -1.5, 0] });
  return seq(t, [[0, idle(time)], [0.26, wind, overshoot], [0.38, push, snapOut], [0.54, out], [1.05, out], [1.5, idle(time), overshoot]]);
}

function slam(t: number, time: number): Pose {
  const high = make(STAND, {
    pelvis: [0.01, 0.94, 0.02],
    pelvisRot: [-0.02, -0.12, 0],
    spine: [0.12, 0.1, 0],
    head: [-0.05, 0.02, 0],
    footRotL: [0.32, 0.18, 0],
    footRotR: [0.32, -0.18, 0],
    footL: [-0.14, 0.13, -0.04],
    footR: [0.14, 0.13, 0.04],
    staffPos: [0.06, 0.62, -0.36],
    staffDir: norm([0.04, 0.99, 0.08]),
    tR: 1.0,
    tL: 0.72,
    gripL: 1,
    elbowL: [-0.65, -0.4, 0.55],
    elbowR: [0.65, -0.4, 0.55],
    glow: 0.5,
    gold: 0.6,
  });
  const down = make(high, {
    pelvis: [0, 0.52, -0.02],
    pelvisRot: [-0.18, -0.08, 0],
    spine: [-0.28, 0.06, 0],
    head: [0.26, 0.02, 0],
    footL: [-0.14, 0.09, -0.34],
    footRotL: [0, 0.08, 0],
    kneeL: [-0.22, 0.3, -1],
    footR: [0.14, 0.145, 0.54],
    footRotR: [1.25, -0.08, 0],
    kneeR: [0.14, -1, -0.3],
    staffPos: [0.1, 0, -0.52],
    staffDir: norm([0.04, 0.98, -0.16]),
    tR: 0.92,
    tL: 0.64,
    elbowL: [-0.52, -0.52, 0.5],
    elbowR: [0.55, -0.42, 0.55],
    glow: 1,
    gold: 0.5,
  });
  const sink = make(down, { pelvis: [0, 0.49, -0.02], spine: [-0.36, 0.06, 0], head: [0.36, 0.02, 0] });
  const rebound = make(down, { pelvis: [0, 0.55, -0.02], spine: [-0.22, 0.06, 0], head: [0.18, 0.02, 0], glow: 0.8 });
  const settle = make(down, { pelvis: [0, 0.525, -0.02], spine: [-0.26, 0.06, 0], glow: 0.6 });
  return seq(t, [
    [0, idle(time)], [0.3, high, overshoot], [0.42, down, easeIn], [0.47, down], [0.56, sink, easeOut], [0.72, rebound], [0.9, settle], [1.05, settle], [1.5, idle(time), overshoot],
  ]);
}

function snap(t: number, time: number): Pose {
  // Selvsikkert, stilig fingerknips ut i fri luft foran venstre skulder (aldri inne i egen hake!)
  const base = make(idle(time), {
    pelvis: [0.02, 0.935, 0.008],
    pelvisRot: [-0.015, -0.16, 0.025],
    spine: [0.05, 0.14, -0.02],
    staffPos: [0.29, 0, -0.19],
    staffDir: norm([0.048, 1, -0.055]),
    tR: 1.15,
    elbowR: [0.46, -0.22, 0.85],
  });
  const upPre = make(base, {
    handL: [-0.15, -0.04, -0.44],
    handRotL: [0.2, 0.9, 0],
    elbowL: [-0.52, -0.68, 0.38],
    head: [-0.02, 0.1, 0],
    fingersL: FINGERS.snapPre,
    glow: 0.4,
  });
  const cock = make(upPre, { handL: [-0.17, -0.02, -0.4], handRotL: [-0.12, 0.9, 0], spine: [0.07, 0.18, -0.02] });
  const post = make(upPre, { fingersL: FINGERS.snapPost, handL: [-0.13, -0.06, -0.47], handRotL: [0.48, 0.9, 0], head: [0.04, 0.1, 0], spine: [0.03, 0.1, -0.02], glow: 1 });
  const after = make(post, { handL: [-0.15, -0.045, -0.44], handRotL: [0.26, 0.9, 0], head: [-0.01, 0.08, 0], glow: 0.35 });
  return seq(t, [[0, idle(time)], [0.3, upPre, overshoot], [0.46, cock], [0.5, post, snapOut], [0.85, after], [1.25, idle(time), overshoot]]);
}

const CUT_T = { wind: 0.34, swing: 0.56, hold: 0.9, end: 1.35 };

/**
 * `roll` vrir hele svingen rundt retningen han ser (radianer, mot klokka sett
 * bakfra): 0 = fra høyre mot venstre, π = fra venstre mot høyre, π/2 = ovenfra
 * og ned, −π/2 = nedenfra og opp.
 */
function cutAt(k: number, extra: number, roll = 0): Pose {
  // Bred, feiende tohånds-sving med god avstand mellom hendene (tL = 0.50, tR = 0.90) — ingen knyttede armer!
  const a = lerp(2.05, -1.75, k) - extra;
  const e = lerp(0.45, -0.18, k);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const turn = (v: Vec): Vec => [v[0] * cr - v[1] * sr, v[0] * sr + v[1] * cr, v[2]];
  const dir: Vec = turn(norm([Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]));
  const ha = a * 0.5;
  const off = turn([Math.sin(ha) * 0.44, -0.04 - 0.12 * k, 0]);
  const g: Vec = [off[0], 1.24 + off[1] * (off[1] < 0 ? 0.7 : 1), -0.08 - Math.cos(ha) * 0.42];
  const tw = lerp(-0.52, 0.58, k);
  return make(STAND, {
    pelvis: [lerp(0.04, -0.04, k), 0.83, lerp(0.03, -0.05, k)],
    pelvisRot: [-0.06, lerp(-0.28, 0.4, k), 0],
    spine: [-0.1 - tw * sr * 0.45, tw * cr, 0],
    head: [0.08 + tw * sr * 0.25, -tw * cr * 0.85, 0],
    footL: [-0.22, 0.09, -0.28],
    footR: [0.24, 0.09 + 0.04 * k, 0.3],
    footRotL: [0, 0.3, 0],
    footRotR: [0.35 * k, lerp(-0.72, -0.2, k), 0],
    kneeL: [-0.3, 0, -1],
    kneeR: [0.4, 0, -1],
    staffDir: dir,
    staffPos: [g[0] - dir[0] * 0.7, g[1] - dir[1] * 0.7, g[2] - dir[2] * 0.7],
    tR: 0.9,
    tL: 0.5,
    gripL: 1,
    elbowL: [-0.82, -0.45, 0.45],
    elbowR: [0.82, -0.45, 0.45],
    glow: 0.9,
  });
}

function cut(t: number, time: number): Pose {
  const T = CUT_T;
  // Oppspenning: trekker staven bakover, og et lite stykke ekstra rett før hugget
  if (t < T.wind) return blend(idle(time), cutAt(0, 0), overshoot(t / T.wind) + 0.06 * easeIn(t / T.wind));
  if (t < T.swing) {
    const k = (t - T.wind) / (T.swing - T.wind);
    // Hugget: skyter fart med en gang
    const p = cutAt(-0.06 + 1.06 * (1 - Math.pow(1 - k, 2.4)), 0);
    p.trail = 1;
    return p;
  }
  // Etterheng: staven går forbi, svinger litt tilbake og faller til ro
  const follow = (k: number) => 0.22 * (1 - Math.exp(-7 * k) * Math.cos(9 * k));
  if (t < T.hold) {
    const k = (t - T.swing) / (T.hold - T.swing);
    const p = cutAt(1, follow(k));
    p.trail = 1 - clamp01(k * 2.5);
    p.glow = 0.9 - 0.4 * k;
    return p;
  }
  return blend(cutAt(1, follow(1)), idle(time), ease((t - T.hold) / (T.end - T.hold)));
}

export type ClipName = 'idle' | 'walk' | 'run' | 'sprint' | 'backpedal' | 'jump' | 'hover' | 'rise' | 'fall' | 'land' | 'raise' | 'claw' | 'slam' | 'snap' | 'cut';

export interface Clip {
  /** Engelsk navn til knappene. */
  label: string;
  /** Sekunder. 0 = går i ring uten slutt. */
  duration: number;
  /** Hendelser underveis (lyd og effekter): [tid, navn]. */
  events: [number, string][];
  pose: (t: number, time: number) => Pose;
}

export const CLIPS: Record<ClipName, Clip> = {
  idle: { label: 'Idle', duration: 0, events: [], pose: (_t, time) => idle(time) },
  walk: { label: 'Walk', duration: 0, events: [], pose: (t) => gaitPose('walk', t) },
  run: { label: 'Run', duration: 0, events: [], pose: (t) => gaitPose('run', t) },
  sprint: { label: 'Sprint', duration: 0, events: [], pose: (t) => gaitPose('sprint', t) },
  backpedal: { label: 'Backpedal', duration: 0, events: [], pose: (t) => gaitPose('backpedal', t) },
  jump: { label: 'Jump', duration: JUMP_T.end, events: [[JUMP_T.air, 'land']], pose: jump },
  hover: { label: 'Hover', duration: 0, events: [], pose: hover },
  // I spillet styrer fysikken hoppet: da brukes bare stillingene i lufta og landingen
  rise: { label: 'In the air: rising', duration: 0, events: [], pose: () => airPose(0.8) },
  fall: { label: 'In the air: falling', duration: 0, events: [], pose: () => airPose(-0.9) },
  land: { label: 'Landing', duration: JUMP_T.end - JUMP_T.air, events: [], pose: (t, time) => jump(t + JUMP_T.air, time) },
  raise: { label: 'Cast: raise staff', duration: 1.75, events: [[0.42, 'raise']], pose: raise },
  claw: { label: 'Cast: claw', duration: 1.5, events: [[0.38, 'claw']], pose: claw },
  slam: { label: 'Cast: ground slam', duration: 1.5, events: [[0.43, 'slam']], pose: slam },
  snap: { label: 'Cast: snap', duration: 1.25, events: [[0.49, 'snap']], pose: snap },
  cut: { label: 'Cast: cut', duration: CUT_T.end, events: [[CUT_T.wind, 'cut']], pose: cut },
};

// --- Kjappe kast i spillet ------------------------------------------------------

/** Formlene kastes midt i løpet: da legges bare overkroppen fra trylle-stillingen oppå gangen. */
export type CastKind = 'thrust' | 'raise' | 'claw' | 'slam' | 'snap' | 'cut' | 'charge' | 'fire' | 'cutAim' | 'cleave' | 'eclipse' | 'solar';

/** Når kraftstøtet forlater staven (s etter at kastet startet). */
export const THRUST_RELEASE = 0.08;
/** Ildkula: flammen flyr fra venstre hånd til staven, og skytes (s etter at knappen slippes). */
export const FIRE_T = { transfer: 0.2, launch: 0.24, thrust: 0.34, end: 0.74 };

/** Staven holdt i høyre hånd med grepet i `grip` og retningen `dir`. */
function lance(grip: Vec, dir: Vec, t = 0.92): Partial<Pose> {
  const d = norm(dir);
  return { staffPos: [grip[0] - d[0] * t, grip[1] - d[1] * t, grip[2] - d[2] * t], staffDir: d, gripR: 1, tR: t };
}

/**
 * Kraftstøtet i tre steg: sikt (staven trekkes kjapt litt bakover og kroppen
 * vrir seg), støt (staven rett fram som en lanse) og rekyl (tuppen hever seg
 * litt og trekker et lysbånd etter seg). `c` er tiden siden kastet startet.
 */
function thrust(c: number): Pose {
  const aim = make(STAND, {
    spine: [-0.05, -0.18, 0],
    head: [0.06, 0.14, 0],
    ...lance([0.25, 1.24, -0.3], [0.07, 0.34, -1]),
    gripL: 0,
    handL: [-0.08, -0.4, -0.12],
    handRotL: [0.2, 0.3, 0],
    elbowL: [-0.8, 0, 0.6],
    elbowR: [0.9, -0.3, 0.6],
    fingersL: FINGERS.relax,
    glow: 0.65,
    gold: 0,
    trail: 0,
  });
  const out = make(aim, {
    spine: [-0.22, 0.2, 0],
    head: [0.12, -0.14, 0],
    ...lance([0.2, 1.3, -0.58], [0.03, 0.2, -1]),
    handL: [-0.24, -0.34, 0.22],
    handRotL: [0.3, 0.6, 0],
    elbowL: [-0.8, 0, 0.7],
    elbowR: [0.9, -0.5, 0.3],
    fingersL: FINGERS.open,
    glow: 1,
    trail: 0.6,
  });
  const recoil = make(out, {
    spine: [-0.1, 0.06, 0],
    head: [0.08, -0.04, 0],
    ...lance([0.21, 1.33, -0.44], [0.04, 0.38, -1]),
    handL: [-0.16, -0.4, 0.1],
    glow: 0.35,
    trail: 0,
  });
  return seq(c, [[0, aim], [0.06, aim], [0.14, out, snapOut], [0.2, out], [0.34, recoil]]);
}

/** Skulderen til venstre arm når han står (meter fra bakken), til å regne ut hvor hånden skal. */
const SHOULDER_L: Vec = [-0.168, 1.42, 0];
const STAFF_LEN = 1.95;

/**
 * Ildkula lades: han tenner en vill flamme i den åpne venstre hånden foran
 * brystet (staven lavt og rolig i høyre), og krummer så fingrene rundt den
 * mens den samler seg og staven løftes klar. `level` er ladingen (0–1).
 */
function charge(level: number, time: number): Pose {
  const ignite = make(STAND, {
    spine: [-0.04, 0.16, 0],
    head: [0.16, 0.2, 0],
    ...lance([0.36, 0.98, 0.02], [0.12, 1, 0.34], 1.0),
    gripL: 0,
    // Hånden litt ut til venstre, så flammen synes forbi skulderen også bakfra
    handL: [-0.1, -0.15, -0.38],
    handRotL: [-0.25, 1.5, 0],
    elbowL: [-0.6, -1, 0.2],
    elbowR: [0.8, -0.2, 0.8],
    fingersL: FINGERS.open,
    glow: 0.4,
    gold: 1,
  });
  // Hånden dirrer av å holde på ilden
  const shake = Math.sin(time * 41) * 0.005 + Math.sin(time * 29 + 1) * 0.004;
  const half = FINGERS.open.map((v, i) => lerp(v, FINGERS.claw[i]!, 0.55));
  const control = make(ignite, {
    spine: [-0.08, 0.12, 0],
    head: [0.14, 0.14, 0],
    ...lance([0.37, 1.16, -0.1], [0.1, 1, -0.2], 1.0),
    handL: [-0.12 + shake, -0.11 + shake * 0.6, -0.4],
    elbowR: [0.9, -0.2, 0.5],
    fingersL: half,
    glow: 0.95,
  });
  const k = clamp01(level);
  if (k < 0.35) return blend(ignite, make(ignite, { glow: 0.65 }), k / 0.35);
  return blend(make(ignite, { glow: 0.65 }), control, ease((k - 0.35) / 0.65));
}

/**
 * Ildkula skytes: staven føres skrått fram foran kroppen mens venstre hånd
 * sveiper flammen inn på krystallen, så et eksplosivt støt fram med venstre
 * arm slått bakover, og til slutt fjærer staven opp av rekylen.
 */
function fire(c: number, time: number): Pose {
  const from = charge(1, time);
  // Staven skrått fram: tuppen foran venstre skulder, der hånden møter den
  const across = lance([0.2, 1.16, -0.4], [-0.42, 0.62, -0.5], 1.0);
  const d = across.staffDir!;
  const b = across.staffPos!;
  const tip: Vec = [b[0] + d[0] * STAFF_LEN, b[1] + d[1] * STAFF_LEN, b[2] + d[2] * STAFF_LEN];
  const give = make(from, {
    spine: [-0.1, 0.02, 0],
    head: [0.08, 0.1, 0],
    ...across,
    handL: [tip[0] - SHOULDER_L[0] + 0.02, tip[1] - SHOULDER_L[1] - 0.1, tip[2] - SHOULDER_L[2] + 0.07],
    handRotL: [-0.1, 1.2, 0],
    elbowL: [-0.9, -0.5, 0.2],
    elbowR: [0.9, -0.4, 0.4],
    fingersL: FINGERS.open,
    glow: 1,
    gold: 1,
  });
  const launch = make(give, {
    spine: [-0.26, 0.24, 0],
    head: [0.16, -0.16, 0],
    ...lance([0.2, 1.3, -0.62], [0.03, 0.18, -1]),
    handL: [-0.3, -0.26, 0.42],
    handRotL: [0.3, 0.7, 0],
    elbowL: [-0.9, 0.2, 0.7],
    elbowR: [0.9, -0.5, 0.3],
    trail: 0.6,
    wind: 7,
  });
  const recoil = make(launch, {
    spine: [-0.04, 0.04, 0],
    head: [0.06, -0.04, 0],
    ...lance([0.22, 1.36, -0.36], [0.05, 0.62, -1]),
    handL: [-0.14, -0.42, 0.12],
    fingersL: FINGERS.relax,
    glow: 0.5,
    trail: 0,
    wind: 0,
  });
  const rest = make(recoil, { ...lance([0.24, 1.26, -0.34], [0.05, 0.75, -0.8]), glow: 0.1 });
  return seq(c, [[0, from], [FIRE_T.transfer, give, ease], [FIRE_T.launch, give], [FIRE_T.thrust, launch, snapOut], [0.5, recoil, overshoot], [FIRE_T.end, rest]]);
}

/** Dimensjonskuttet: hugget (0 til `swing`), og så lenge holder han etterhenget før han slapper av. */
export const CLEAVE_T = { swing: 0.14, hold: 0.62, end: 1.05 };

/** Mens kuttet merkes av: staven trukket tilbake, klar til å hugge den veien streken går. */
function cutAim(roll: number, time: number): Pose {
  const p = cutAt(-0.04 + Math.sin(time * 37) * 0.006, 0, roll);
  p.glow = 0.75;
  return p;
}

/** Dimensjonskuttet hugges: lynraskt gjennom, og så står han stille i etterhenget mens riften henger i lufta. */
function cleave(c: number, roll: number): Pose {
  const T = CLEAVE_T;
  if (c < T.swing) {
    const k = c / T.swing;
    const p = cutAt(-0.04 + 1.04 * (1 - Math.pow(1 - k, 2.6)), 0, roll);
    p.trail = 1;
    p.glow = 1;
    return p;
  }
  // Etterhenget: staven går så vidt forbi og blir stående
  const k = clamp01((c - T.swing) / (T.hold - T.swing));
  const p = cutAt(1, 0.16 * (1 - Math.exp(-9 * k)), roll);
  p.trail = 1 - clamp01(k * 1.6);
  p.glow = 1 - 0.5 * k;
  return p;
}

/**
 * Ultimaten Eclipse (tidslinja i magic/eclipseMath): han løfter seg fra
 * bakken med staven rett til værs som et fyrtårn, mens venstre hånd stiger
 * sakte og høytidelig fra hofta og opp mot himmelen. Fingrene krøller seg
 * til en klo som dirrer av kraft mens planeten samles. Så slår han hånden
 * og staven skarpt ned, og holder til kloden har truffet, før han daler ned.
 */
function eclipse(c: number, time: number): Pose {
  const T = ECLIPSE_T;
  const base = hover(c, time);
  const lift = liftAt(c) + 0.05 * Math.sin(time * 1.7) * Math.min(1, c);
  const reach = ease((c - 0.2) / (T.release - 0.5));
  const claw = ease((c - T.gatherFrom) / (T.gatherTo - T.gatherFrom));
  const shake = claw * (Math.sin(time * 43) * 0.012 + Math.sin(time * 31 + 1) * 0.009);
  const fingers = FINGERS.open.map((v, i) => lerp(v, FINGERS.claw[i]!, claw * 0.85));
  const up = make(base, {
    lift,
    spine: [0.1 + 0.06 * reach, -0.12, 0.02],
    head: [0.3 + 0.12 * reach, -0.1, 0],
    ...lance([0.3 + shake * 0.5, 1.62 + 0.28 * ease(c / 1.4), -0.08], [0.06, 1, -0.06], 0.7),
    elbowR: [0.9, -0.1, 0.4],
    handL: [lerp(-0.26, -0.16, reach) + shake, lerp(-0.34, 0.6, reach) + shake * 0.7, lerp(-0.28, -0.24, reach)],
    handRotL: [lerp(-0.25, -1.4, reach), lerp(1.5, 0.3, reach), 0],
    elbowL: [-0.8, lerp(-0.8, 0.1, reach), 0.4],
    gripL: 0,
    fingersL: fingers,
    glow: Math.min(1, 0.6 + 0.4 * ease(c / 2)),
    gold: 1,
    spark: claw * 0.7,
    updraft: 1,
  });
  if (c < T.release) return up;
  // Slaget: hånden og staven skarpt ned mot bakken der kloden skal treffe
  const down = make(up, {
    lift,
    spine: [-0.32, -0.05, 0],
    head: [0.08, 0, 0],
    ...lance([0.32, 1.22, -0.5], [0.06, -0.25, -1], 0.9),
    elbowR: [0.9, -0.3, 0.3],
    handL: [-0.1, -0.08, -0.62],
    handRotL: [-0.2, 0.2, 0],
    elbowL: [-0.9, -0.3, 0.3],
    fingersL: FINGERS.open,
    glow: 1,
    spark: 0,
    trail: 1,
    wind: 6,
  });
  const k = (c - T.release) / 0.16;
  if (k < 1) return blend(up, down, snapOut(k));
  // Holder slaget, så faller armene rolig mens han daler ned
  const rest = make(base, { lift, glow: 0.4, gold: 1, updraft: 1 - ease((c - T.landFrom) / (T.end - T.landFrom)) });
  const settle = ease((c - T.impact - 0.4) / 1.2);
  const held = make(down, { lift, trail: 1 - ease((c - T.release - 0.16) / 0.3), wind: 0 });
  return blend(held, rest, settle);
}

const UPPER: (keyof Pose)[] = ['spine', 'head', 'handL', 'handR', 'handRotL', 'handRotR', 'elbowL', 'elbowR', 'gripL', 'gripR', 'tL', 'tR', 'staffPos', 'staffDir', 'fingersL', 'fingersR', 'glow', 'gold', 'spark', 'trail'];
/** Kast med den ledige venstrehånden: staven bæres som før. */
const LEFT: (keyof Pose)[] = ['head', 'handL', 'handRotL', 'elbowL', 'gripL', 'fingersL', 'glow', 'gold', 'spark'];

/** Kort kast: snert inn, hold et øyeblikk, og slipp rolig. */
const quick = (c: number) => (c < 0.09 ? ease(c / 0.09) : c < 0.3 ? 1 : 1 - ease((c - 0.3) / 0.36));
const WITH_WIND: (keyof Pose)[] = [...UPPER, 'wind'];

interface Cast {
  keys: (keyof Pose)[];
  /** `c` = tiden siden kastet startet (s), `level` = ladingen for kast som holdes. */
  pose: (time: number, c: number, level: number) => Pose;
  /** Hvor mye av kastet som legges oppå gangen (0–1). */
  weight: (c: number) => number;
  /** Så lenge varer det (s). Uendelig = holdes til det slippes. */
  duration: number;
}

/**
 * Solstråle: to-faset Ghibli-kanalisering som leses rått bakfra og fra skrå skuldervinkel!
 * - Lading (`level` 0 → 0.5): overkroppen spenner opp ut til høyre, krystallstaven heves
 *   og venstre hånd samler solenergi.
 * - Full stråle (`level` 0.5 → 1): eksplosiv tohånds lanse-støtte med overkroppen vridd
 *   3/4 åpen, staven skjøvet markant frem-ut til høyre så både stav, runer og stråle
 *   står sylskarpt utenfor ryggsekken, mens kraftig rekylvind pisker hår og tunika bakover!
 */
function solar(level: number, time: number): Pose {
  const chargeK = ease(clamp01(level / 0.5));
  const fireK = ease(clamp01((level - 0.45) / 0.32));
  const vib = (0.003 + fireK * 0.01) * Math.sin(time * 51) + fireK * 0.004 * Math.sin(time * 83);
  const vib2 = (0.003 + fireK * 0.008) * Math.cos(time * 43 + 1.1);
  const breath = Math.sin(time * 7) * 0.008 * fireK;

  const windup = make(STAND, {
    spine: [0.05 * chargeK, -0.26 * chargeK, 0.04 * chargeK],
    head: [0.06, 0.2 * chargeK, -0.02],
    ...lance([0.38 + vib * 0.5, 1.4 + vib2 * 0.5, -0.28], [0.14, 0.36, -0.92], 0.78),
    gripL: 0,
    handL: [-0.26, -0.06, -0.34],
    handRotL: [-0.25, 0.95, 0],
    elbowL: [-0.78, -0.28, 0.48],
    elbowR: [0.85, -0.22, 0.45],
    fingersL: FINGERS.open,
    glow: 0.55 + chargeK * 0.35,
    gold: 1,
    spark: 0,
    wind: 2.2,
  });

  const channel = make(STAND, {
    // Overkroppen vridd 3/4 åpen, lavere tohåndsgrep så skaftet går helt klar av sekken og krystallen peker langt frem!
    spine: [-0.15 + breath, 0.42, -0.04],
    head: [0.1, -0.36, 0.03],
    ...lance([0.38 + vib, 1.32 + vib2, -0.52], [0.06 + vib * 0.5, 0.06 + vib2 * 0.5, -1], 0.72),
    gripL: 0.95,
    tL: 0.34,
    handL: [0.12, -0.18, -0.34],
    handRotL: [-0.12, 0.8, 0],
    elbowL: [-0.55, -0.58, 0.42],
    elbowR: [0.92, -0.26, 0.25],
    fingersL: FINGERS.fist,
    glow: 1,
    gold: 1,
    spark: 0,
    wind: 11.5,
  });

  return blend(windup, channel, fireK);
}

const CASTS: Record<CastKind, Cast> = {
  thrust: { keys: UPPER, pose: (_time, c) => thrust(c), weight: (c) => (c < 0.04 ? ease(c / 0.04) : c < 0.3 ? 1 : 1 - ease((c - 0.3) / 0.3)), duration: 0.6 },
  raise: { keys: UPPER, pose: (time) => raise(0.8, time), weight: quick, duration: 0.66 },
  slam: { keys: UPPER, pose: (time) => slam(0.46, time), weight: quick, duration: 0.66 },
  cut: { keys: UPPER, pose: (time) => cut(CUT_T.wind + 0.08, time), weight: quick, duration: 0.66 },
  claw: { keys: LEFT, pose: (time) => claw(0.5, time), weight: quick, duration: 0.66 },
  snap: { keys: LEFT, pose: (time) => snap(0.52, time), weight: quick, duration: 0.66 },
  charge: { keys: UPPER, pose: (time, _c, level) => charge(level, time), weight: (c) => ease(c / 0.16), duration: Infinity },
  cutAim: { keys: UPPER, pose: (time, _c, level) => cutAim(level, time), weight: (c) => ease(c / 0.14), duration: Infinity },
  cleave: { keys: UPPER, pose: (_time, c, level) => cleave(c, level), weight: (c) => (c < CLEAVE_T.hold ? 1 : 1 - ease((c - CLEAVE_T.hold) / (CLEAVE_T.end - CLEAVE_T.hold))), duration: CLEAVE_T.end },
  fire: { keys: WITH_WIND, pose: (time, c) => fire(c, time), weight: (c) => (c < 0.6 ? 1 : 1 - ease((c - 0.6) / 0.34)), duration: 0.94 },
  eclipse: { keys: Object.keys(STAND) as (keyof Pose)[], pose: (time, c) => eclipse(c, time), weight: (c) => ease(c / 0.3) * (1 - ease((c - ECLIPSE_T.end + 0.45) / 0.45)), duration: ECLIPSE_T.end },
  solar: { keys: WITH_WIND, pose: (time, _c, level) => solar(level, time), weight: (c) => ease(c / 0.14), duration: Infinity },
};

/** Hvor lenge et kast varer (s). */
export const castDuration = (kind: CastKind): number => CASTS[kind].duration;

/** Legger et kast oppå en positur: beina og hofta fortsetter med sitt. `c` er tiden siden kastet startet. */
export function castOver(base: Pose, kind: CastKind, c: number, time: number, level = 0): Pose {
  const cast = CASTS[kind];
  const w = cast.weight(c);
  if (w <= 0) return base;
  const top = cast.pose(time, c, level) as unknown as Record<string, number | number[]>;
  const out = { ...base } as unknown as Record<string, number | number[]>;
  for (const key of cast.keys) {
    const a = out[key]!;
    const b = top[key]!;
    out[key] = typeof a === 'number' ? lerp(a, b as number, w) : a.map((v, i) => lerp(v, (b as number[])[i]!, w));
  }
  const p = out as unknown as Pose;
  p.staffDir = norm(p.staffDir);
  return p;
}
