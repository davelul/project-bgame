/**
 * Tallene bak storeteren («Glutton»): posituren som tall, gangartene og
 * fjærene. Ingenting her tegner noe, så alt kan testes uten nettleser.
 *
 * Rommet er modellens eget: +z er fram, +x er monsterets venstre side, og
 * målene er meter slik modellen er laget (3 m høy).
 */

/** Mål lest fra skjelettet i hvilestillingen (se GluttonModel). */
export const GLUTTON_BODY = {
  height: 3,
  /** Hofteleddene (der lårene sitter). */
  hip: { x: 0.377, y: 0.724, z: -0.206 },
  /** Anklene når det står i ro. */
  ankle: { x: 0.485, y: 0.172, z: -0.24 },
  thigh: 0.2883,
  shin: 0.3262,
  /** Fra ankelen fram til tåleddet: foten vipper om tåballen når hælen løftes. */
  foot: 0.4,
};

export const CH = [
  // Hofta: flyttet fra hvilestillingen, og vinklene (x > 0 lener fram, y > 0 snur mot venstre, z > 0 løfter venstre side)
  'px', 'py', 'pz', 'prx', 'pry', 'prz',
  // Mage/rygg, bryst og hode (samme fortegn som hofta)
  'sx', 'sy', 'sz', 'cx', 'cy', 'cz', 'hx', 'hy', 'hz',
  // Magemunnen (−1 = lukket, 0 = slik den er formet, 1 = på vidt gap) og pusten
  'maw', 'breath',
  // Armene: fram (+) / bak, ut fra kroppen, albue og håndledd
  'aLx', 'aLz', 'eL', 'wL', 'aRx', 'aRz', 'eR', 'wR',
  // Føttene (anklene): flyttet fra hvilestillingen, tærne ned (+) og tærne ut (+)
  'lx', 'ly', 'lz', 'lp', 'lyaw', 'rx', 'ry', 'rz', 'rp', 'ryaw',
] as const;
export type Ch = (typeof CH)[number];
export type GluttonPose = Record<Ch, number>;

export const REST: GluttonPose = Object.fromEntries(CH.map((c) => [c, 0])) as GluttonPose;

export const mix = (a: GluttonPose, b: GluttonPose, t: number): GluttonPose => {
  const out = {} as GluttonPose;
  for (const k of CH) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
};
/** Legger `b` oppå `a` (for glefs og brøl, som spilles oppå gange og pust). */
export const add = (a: GluttonPose, b: Partial<GluttonPose>, w = 1): GluttonPose => {
  const out = { ...a };
  for (const k of Object.keys(b) as Ch[]) out[k] += b[k]! * w;
  return out;
};
export const make = (over: Partial<GluttonPose>): GluttonPose => ({ ...REST, ...over });
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const ease = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeIn = (t: number) => Math.pow(clamp01(t), 3);
/** Rolig, uregelmessig bølge mellom −1 og 1 (flere sinuser i utakt). */
export const drift = (time: number, f: number, seed: number) => Math.sin(time * f + seed) * 0.6 + Math.sin(time * f * 2.09 + seed * 2.3) * 0.28 + Math.sin(time * f * 0.47 + seed * 0.7) * 0.12;
const TAU = Math.PI * 2;

/**
 * Fjærene: [hvor fort kanalen følger (rad/s), demping (1 = uten overslag)].
 * Lavere tall = tyngre. Hode, armer og håndledd henger etter og svinger over.
 */
export function spring(ch: Ch): [number, number] {
  if (ch === 'maw') return [26, 0.6];
  if (ch === 'breath') return [8, 1];
  if (ch[0] === 'l' || ch[0] === 'r') return [30, 1];
  if (ch[0] === 'p') return [16, 0.9];
  if (ch[0] === 's') return [11, 0.7];
  if (ch[0] === 'c') return [9.5, 0.62];
  if (ch[0] === 'h') return [7.5, 0.55];
  if (ch[0] === 'a') return [8.5, 0.5];
  if (ch[0] === 'e') return [7.5, 0.45];
  return [6.5, 0.4];
}

/** Ett steg av en dempet fjær mot `target`. Returnerer [verdi, fart]. */
export function springStep(x: number, v: number, target: number, omega: number, zeta: number, dt: number): [number, number] {
  // Halvimplisitt: stabil selv om et bilde tar lang tid
  const h = Math.min(dt, 0.25 / omega);
  let left = dt;
  while (left > 1e-6) {
    const s = Math.min(h, left);
    v += (omega * omega * (target - x) - 2 * zeta * omega * v) * s;
    x += v * s;
    left -= s;
  }
  return [x, v];
}

/** Kjevene i magemunnen (radianer om tverraksen) for en gitt åpning. */
export function mawAngles(maw: number): { upper: number; lower: number } {
  const m = Math.min(1.25, Math.max(-1, maw));
  // Formet halvåpen: 11,5° ned til lukket underkjeve, og den tåler godt 26° videre opp
  return m >= 0 ? { lower: m * 0.46, upper: -m * 0.2 } : { lower: m * 0.2, upper: -m * 0.075 };
}

// --- Gangartene ---------------------------------------------------------------------

export interface Gait {
  /** Hele skritt-sykluser (to steg) i sekundet i naturlig tempo. */
  freq: number;
  /** Hvor langt foran og bak hvilestillingen foten settes ned og løftes. */
  front: number;
  back: number;
  /** Hvor stor del av syklusen foten står i bakken. */
  stance: number;
  lift: number;
  /** Hvor langt foten flyttes sidelengs på vei fram (< 0 = inn under kroppen: den henger fra hofta, som da er veltet over på den andre foten). */
  swing: number;
}

/** Vaggingen: korte, brede steg der hele kroppen velter fra side til side. */
export const WADDLE: Gait = { freq: 0.78, front: 0.17, back: 0.19, stance: 0.62, lift: 0.1, swing: -0.055 };
/** Luntetravet: klumpete og framoverlent, med magen som slår for hvert steg. */
export const TROT: Gait = { freq: 1.32, front: 0.2, back: 0.22, stance: 0.52, lift: 0.13, swing: -0.03 };

/** Meter kroppen flytter seg på én hel syklus (ved modellens egen størrelse). */
export const cycleLength = (g: Gait) => (g.front + g.back) / g.stance;
/** Naturlig fart (m/s ved modellens egen størrelse). */
export const gaitSpeed = (g: Gait) => cycleLength(g) * g.freq;

export interface FootAt {
  x: number;
  y: number;
  z: number;
  pitch: number;
}

/** Fotens bane gjennom ett steg (u = 0 når den settes ned foran). Flatfotet: nesten ingen hæl–tå-rulling. */
export function footPath(u: number, g: Gait): FootAt {
  u -= Math.floor(u);
  if (u < g.stance) {
    const k = u / g.stance;
    // Hælen løftes så vidt helt på slutten, når vekta alt er over på den andre foten
    const pitch = k > 0.78 ? 0.24 * Math.pow((k - 0.78) / 0.22, 1.5) : 0;
    return { x: 0, y: GLUTTON_BODY.foot * Math.sin(pitch) * 0.55, z: g.front - (g.front + g.back) * k, pitch };
  }
  const k = (u - g.stance) / (1 - g.stance);
  const pitch = 0.24 * (1 - ease(k * 1.6));
  return {
    x: g.swing * Math.sin(Math.PI * k),
    y: GLUTTON_BODY.foot * Math.sin(pitch) * 0.55 * (1 - k) + g.lift * Math.sin(Math.PI * Math.pow(k, 0.85)),
    z: -g.back + (g.front + g.back) * ease(k),
    pitch,
  };
}

/** Står og puster: tung, langsom pust, vekta som flytter seg og munnen i magen som sikler og smatter. */
export function idle(time: number): GluttonPose {
  const b = Math.sin(time * 1.05) * 0.78 + Math.sin(time * 0.47 + 1) * 0.22;
  const shift = drift(time, 0.19, 0.6);
  const look = drift(time, 0.15, 2.2);
  // Av og til smatter magemunnen: to–tre raske åpninger
  const smack = Math.max(0, Math.sin(time * 0.37 + 0.8) - 0.82) / 0.18;
  return make({
    px: shift * 0.06, py: b * 0.008 - Math.abs(shift) * 0.012, prz: -shift * 0.03, pry: shift * 0.03,
    prx: -b * 0.008,
    sx: -b * 0.018, sz: -shift * 0.025, sy: look * 0.04,
    cx: -b * 0.035, cz: -shift * 0.02, breath: b,
    hx: b * 0.03 + drift(time, 0.4, 4) * 0.05, hy: look * 0.26, hz: shift * 0.05 + drift(time, 0.33, 1) * 0.04,
    maw: -0.12 + Math.max(0, b) * 0.22 + smack * (0.35 + 0.35 * Math.sin(time * 9)),
    aLx: drift(time, 0.33, 3) * 0.05, aRx: drift(time, 0.29, 5) * 0.05,
    aLz: b * 0.03, aRz: b * 0.03,
    eL: 0.08 + drift(time, 0.45, 6) * 0.06, eR: 0.08 + drift(time, 0.4, 8) * 0.06,
    wL: drift(time, 0.5, 9) * 0.1, wR: drift(time, 0.43, 2) * 0.1,
  });
}

/** Vagger: `phase` teller hele sykluser, og venstre fot settes ned på hele tall. */
export function waddle(phase: number): GluttonPose {
  const phi = TAU * phase;
  const L = footPath(phase, WADDLE);
  const R = footPath(phase + 0.5, WADDLE);
  // Midt i støttefasen til venstre fot (da er vekta lengst til venstre)
  const mid = TAU * WADDLE.stance * 0.5;
  const side = Math.sin(phi - mid + Math.PI / 2);
  return make({
    // Hele kroppen velter over støttefoten, og hofta på den ledige siden løftes
    px: 0.13 * side, py: -0.035 - 0.03 * Math.cos(2 * (phi - 0.55)), pz: 0.04,
    prx: 0.05 + 0.02 * Math.cos(2 * phi - 0.5), pry: -0.17 * Math.cos(phi), prz: -0.1 * side,
    // Overkroppen henger igjen og dreier mot hofta, så blikket holder seg framover
    sx: 0.03 * Math.cos(2 * phi - 1.0), sy: 0.13 * Math.cos(phi - 0.3), sz: -0.045 * Math.sin(phi - mid + Math.PI / 2 - 0.45),
    cx: 0.03 * Math.cos(2 * phi - 1.4), cy: 0.09 * Math.cos(phi - 0.6), cz: -0.03 * Math.sin(phi - mid + Math.PI / 2 - 0.8),
    // Hodet holdes i vater mens kroppen velter, og nikker tungt i hvert nedslag
    hx: 0.06 + 0.05 * Math.cos(2 * phi - 2.0), hy: 0.05 * Math.cos(phi - 1.1), hz: 0.13 * Math.sin(phi - mid + Math.PI / 2 - 0.9),
    // Magemunnen klapper i takt med stegene
    maw: 0.0 + 0.28 * Math.max(0, Math.cos(2 * (phi - 1.25))), breath: 0.3 * Math.cos(2 * phi),
    // Armene står ut fra kroppen og pendler slapt, motsatt av beina
    aLx: -0.2 * Math.cos(phi - 0.55), aRx: 0.2 * Math.cos(phi - 0.55),
    aLz: 0.05 + 0.07 * Math.max(0, side), aRz: 0.05 + 0.07 * Math.max(0, -side),
    eL: 0.12 + 0.1 * Math.max(0, -Math.cos(phi - 0.9)), eR: 0.12 + 0.1 * Math.max(0, Math.cos(phi - 0.9)),
    wL: 0.12 * Math.cos(phi - 1.5), wR: -0.12 * Math.cos(phi - 1.5),
    lx: L.x, ly: L.y, lz: L.z, lp: L.pitch, lyaw: 0.1,
    rx: -R.x, ry: R.y, rz: R.z, rp: R.pitch, ryaw: 0.1,
  });
}

/** Lunter: framoverlent med senket gevir, armene pumper og magen slår. */
export function trot(phase: number): GluttonPose {
  const phi = TAU * phase;
  const L = footPath(phase, TROT);
  const R = footPath(phase + 0.5, TROT);
  const mid = TAU * TROT.stance * 0.5;
  const side = Math.sin(phi - mid + Math.PI / 2);
  return make({
    px: 0.1 * side, py: -0.07 - 0.05 * Math.cos(2 * (phi - 0.5)), pz: 0.1,
    prx: 0.2 + 0.04 * Math.cos(2 * phi - 0.4), pry: -0.2 * Math.cos(phi), prz: -0.12 * side,
    sx: 0.06 + 0.05 * Math.cos(2 * phi - 1.0), sy: 0.16 * Math.cos(phi - 0.3), sz: -0.05 * Math.sin(phi - mid + Math.PI / 2 - 0.45),
    cx: 0.05 + 0.05 * Math.cos(2 * phi - 1.5), cy: 0.12 * Math.cos(phi - 0.6), cz: -0.04 * Math.sin(phi - mid + Math.PI / 2 - 0.8),
    hx: -0.12 + 0.08 * Math.cos(2 * phi - 2.1), hy: 0.06 * Math.cos(phi - 1.1), hz: 0.16 * Math.sin(phi - mid + Math.PI / 2 - 0.9),
    maw: 0.45 + 0.5 * Math.cos(2 * (phi - 1.2)), breath: 0.6 * Math.cos(2 * phi),
    aLx: 0.06 - 0.34 * Math.cos(phi - 0.4), aRx: 0.06 + 0.34 * Math.cos(phi - 0.4),
    aLz: 0.14 + 0.06 * Math.max(0, side), aRz: 0.14 + 0.06 * Math.max(0, -side),
    eL: 0.5 - 0.2 * Math.cos(phi - 0.7), eR: 0.5 + 0.2 * Math.cos(phi - 0.7),
    wL: 0.15 * Math.cos(phi - 1.4), wR: -0.15 * Math.cos(phi - 1.4),
    lx: L.x, ly: L.y, lz: L.z, lp: L.pitch, lyaw: 0.06,
    rx: -R.x, ry: R.y, rz: R.z, rp: R.pitch, ryaw: 0.06,
  });
}

/** Hvor lenge glefset og brølet varer (s). */
export const CHOMP = { time: 1.25, bite: 0.5 };
export const ROAR = { time: 2.6 };

/** Glefs med magemunnen: gaper og lener seg bakover, kaster magen fram og smeller igjen. Legges oppå posituren. */
export function chomp(t: number): Partial<GluttonPose> {
  const open = ease(t / 0.4);
  const bite = t < CHOMP.bite ? 0 : easeOut((t - CHOMP.bite) / 0.07);
  const out = 1 - ease((t - 0.75) / 0.5);
  const lunge = (t < CHOMP.bite ? -0.5 * open : 1 - 1.5 * ease((t - CHOMP.bite - 0.05) / 0.55) + 0.5) * out;
  return {
    maw: (1.15 * open * (1 - bite) - 1.0 * bite) * out,
    prx: -0.1 * open * (1 - bite) * out + 0.16 * bite * out, pz: 0.14 * lunge, py: -0.05 * bite * out,
    sx: -0.08 * open * (1 - bite) + 0.14 * bite * out, cx: -0.08 * open * (1 - bite) + 0.08 * bite * out,
    hx: -0.14 * open * (1 - bite) + 0.2 * bite * out,
    aLz: 0.3 * open * out, aRz: 0.3 * open * out, aLx: -0.25 * open * (1 - bite) + 0.3 * bite * out, aRx: -0.25 * open * (1 - bite) + 0.3 * bite * out,
    eL: 0.3 * open * out, eR: 0.3 * open * out,
  };
}

/** Brøl: trekker pusten, kaster hodet bak og brøler med begge munnene mens kroppen dirrer. */
export function roar(t: number): Partial<GluttonPose> {
  const draw = ease(t / 0.5) * (1 - ease((t - 0.5) / 0.18));
  const on = ease((t - 0.52) / 0.2) * (1 - ease((t - 2.0) / 0.6));
  const shake = on * Math.sin(t * 38) * (0.6 + 0.4 * Math.sin(t * 11));
  return {
    maw: -0.5 * draw + 1.2 * on + 0.06 * shake, breath: 1.5 * draw - 1.2 * on,
    py: 0.03 * draw - 0.06 * on, prx: -0.05 * draw + 0.1 * on,
    sx: -0.12 * draw + 0.1 * on, cx: -0.14 * draw + 0.12 * on + 0.012 * shake,
    hx: -0.3 * draw - 0.22 * on + 0.03 * shake, hz: 0.05 * shake,
    aLz: 0.12 * draw + 0.5 * on, aRz: 0.12 * draw + 0.5 * on,
    aLx: -0.2 * draw - 0.35 * on, aRx: -0.2 * draw - 0.35 * on,
    eL: 0.25 * draw + 0.5 * on, eR: 0.25 * draw + 0.5 * on, wL: -0.3 * on, wR: -0.3 * on,
  };
}

// --- Flesket som disser -------------------------------------------------------------

/** De myke beina: [navn, hvor fort det svinger (rad/s), demping, hvor langt det kan henge etter (m)]. */
export const SOFT: [string, number, number, number][] = [
  ['Soft.Belly', 10.5, 0.2, 0.16],
  ['Soft.Flank.L', 12.5, 0.24, 0.1],
  ['Soft.Flank.R', 12.5, 0.24, 0.1],
  ['Soft.Pectoral.L', 14, 0.22, 0.08],
  ['Soft.Pectoral.R', 14, 0.22, 0.08],
  ['Soft.Rump.L', 12, 0.26, 0.09],
  ['Soft.Rump.R', 12, 0.26, 0.09],
];

/** Avstanden fra hofteleddet til ankelen i en positur (for å sjekke at beinet rekker). */
export function legReach(p: GluttonPose, side: 'L' | 'R'): number {
  const B = GLUTTON_BODY;
  const s = side === 'L' ? 1 : -1;
  // Hofta flyttes og dreies: leddet følger med (små vinkler, så rekkefølgen betyr lite)
  const hx = s * B.hip.x;
  const hy = B.hip.y - 0.646;
  const hz = B.hip.z + 0.22;
  const cy = Math.cos(p.pry);
  const sy = Math.sin(p.pry);
  const cz = Math.cos(p.prz);
  const sz = Math.sin(p.prz);
  // Rull (om z), så dreining (om y)
  const x1 = hx * cz - hy * sz;
  const y1 = hx * sz + hy * cz;
  const x2 = x1 * cy + hz * sy;
  const z2 = -x1 * sy + hz * cy;
  const jx = x2 + p.px;
  const jy = y1 + 0.646 + p.py;
  const jz = z2 - 0.22 + p.pz;
  const ax = s * B.ankle.x + (side === 'L' ? p.lx : p.rx);
  const ay = B.ankle.y + (side === 'L' ? p.ly : p.ry);
  const az = B.ankle.z + (side === 'L' ? p.lz : p.rz);
  return Math.hypot(ax - jx, ay - jy, az - jz);
}
