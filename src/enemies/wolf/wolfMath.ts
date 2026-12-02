/**
 * Tallene bak ulven: posituren som tall, gangartene og fjærene. Ingenting her
 * tegner noe, så alt kan testes uten nettleser.
 *
 * Rommet er modellens eget: +z er fram (snuten), +x er ulvens venstre side, og
 * målene er meter slik modellen er laget (1,1 m over skuldrene).
 */

/** Leddene i hvilestillingen, slik skjelettet er satt inn (se scripts/rig-wolf.mjs). Venstre side; høyre er speilet. */
export const WOLF_BODY = {
  /** Høyden over skuldrene, og lengden fra snute til halespiss. */
  height: 1.1,
  length: 2,
  pelvis: { x: 0, y: 0.955, z: -0.5 },
  /** Forbeinet: skulderbladets topp, skulderleddet, albuen, håndleddet og poteleddet. */
  scapula: { x: 0.085, y: 1.12, z: 0.3 },
  shoulder: { x: 0.14, y: 0.815, z: 0.5 },
  elbow: { x: 0.132, y: 0.6, z: 0.3 },
  wrist: { x: 0.102, y: 0.24, z: 0.348 },
  frontPaw: { x: 0.128, y: 0.085, z: 0.385 },
  /** Bakbeinet: hofteleddet, kneet, hasen og poteleddet. */
  hip: { x: 0.12, y: 0.9, z: -0.6 },
  knee: { x: 0.18, y: 0.5, z: -0.47 },
  hock: { x: 0.183, y: 0.3, z: -0.7 },
  hindPaw: { x: 0.235, y: 0.085, z: -0.62 },
  /** Fra poteleddet fram til tærne: poten vipper om tærne når hælen løftes. */
  toes: 0.13,
};

/** Beina i den rekkefølgen de settes ned i skrittgang: venstre bak, venstre fram, høyre bak, høyre fram. */
export const LEGS = ['hl', 'fl', 'hr', 'fr'] as const;
export type LegName = (typeof LEGS)[number];

export const CH = [
  // Hofta: flyttet fra hvilestillingen, og vinklene (x > 0 lener fram, y > 0 snur mot venstre, z > 0 løfter venstre side)
  'px', 'py', 'pz', 'prx', 'pry', 'prz',
  // Ryggen fra hofta fram til brystet, og nakken (samme fortegn som hofta, i forhold til det bak)
  'sx', 'sy', 'sz', 'nx', 'ny', 'nz',
  // Hodet: vinklene i forhold til bakken, ikke nakken. Blikket står stille selv om kroppen under det beveger seg.
  'hx', 'hy', 'hz',
  // Kjeven (0 = slik den er formet, på gløtt rundt sverdet; > 0 åpner), ørene (> 0 legges bakover) og pusten
  'jaw', 'earL', 'earR', 'breath',
  // Halen: løftet (0 = henger som i modellen), til venstre (+) og krøllet oppover mot spissen
  'tx', 'ty', 'tc',
  // Skulderbladene: hvor høyt de skyves opp over ryggen (m) når beinet bærer vekt
  'scL', 'scR',
  // Potene: flyttet fra hvilestillingen (x er ut fra kroppen), tærne ned (+), og hvor mye håndleddet/hasen er bøyd
  'hlx', 'hly', 'hlz', 'hlp', 'hlw',
  'flx', 'fly', 'flz', 'flp', 'flw',
  'hrx', 'hry', 'hrz', 'hrp', 'hrw',
  'frx', 'fry', 'frz', 'frp', 'frw',
] as const;
export type Ch = (typeof CH)[number];
export type WolfPose = Record<Ch, number>;

export const REST: WolfPose = Object.fromEntries(CH.map((c) => [c, 0])) as WolfPose;

export const mix = (a: WolfPose, b: WolfPose, t: number): WolfPose => {
  const out = {} as WolfPose;
  for (const k of CH) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
};
/** Legger `b` oppå `a` (for knurringen, som spilles oppå gange og pust). */
export const add = (a: WolfPose, b: Partial<WolfPose>, w = 1): WolfPose => {
  const out = { ...a };
  for (const k of Object.keys(b) as Ch[]) out[k] += b[k]! * w;
  return out;
};
export const make = (over: Partial<WolfPose>): WolfPose => ({ ...REST, ...over });
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const ease = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Rolig, uregelmessig bølge mellom −1 og 1 (flere sinuser i utakt). */
export const drift = (time: number, f: number, seed: number) => Math.sin(time * f + seed) * 0.6 + Math.sin(time * f * 2.09 + seed * 2.3) * 0.28 + Math.sin(time * f * 0.47 + seed * 0.7) * 0.12;
const TAU = Math.PI * 2;
const frac = (v: number) => v - Math.floor(v);

/**
 * Fjærene: [hvor fort kanalen følger (rad/s), demping (1 = uten overslag)].
 * Potene følger tett (de skal stå i ro mot bakken), kroppen er tyngre, og
 * nakke, ører og kjeve henger etter og svinger litt over.
 */
export function spring(ch: Ch): [number, number] {
  if (ch === 'jaw') return [24, 0.6];
  if (ch === 'breath') return [8, 1];
  if (ch.startsWith('ear')) return [22, 0.5];
  if (ch.startsWith('sc')) return [16, 0.9];
  if (ch[0] === 'p') return [14, 0.9];
  if (ch[0] === 's') return [10, 0.8];
  if (ch[0] === 'n') return [8, 0.75];
  if (ch[0] === 't') return [7, 0.7];
  if (ch === 'hx' || ch === 'hy' || ch === 'hz') return [9, 0.8];
  return [60, 1];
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

/**
 * Et bein med to ledd som skal rekke `d` (hofte til hase, eller skulder til
 * håndledd). Gir hvor langt ut langs linja mellomleddet ligger, og hvor langt
 * til siden for den. Er `d` lenger enn beinet, strekkes det helt ut.
 */
export function twoBone(l1: number, l2: number, d: number): { along: number; out: number; reach: number } {
  const reach = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-4), (l1 + l2) * 0.9995);
  const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  return { along, out: Math.sqrt(Math.max(0, l1 * l1 - along * along)), reach };
}

// --- Gangartene ---------------------------------------------------------------------

export interface Gait {
  /** Hele skritt-sykluser (alle fire potene én gang) i sekundet i naturlig tempo. */
  freq: number;
  /** Hvor langt kroppen flytter seg mens én pote står i bakken (m). */
  reach: number;
  /** Hvor stor del av syklusen hver pote står i bakken. */
  stance: number;
  /** Hvor høyt poten løftes (m). */
  lift: number;
  /** Hvor mye poten foldes inn under beinet når den løftes (0–1). */
  fold: number;
  /** Hvor lenge poten holdes i lufta før den settes forsiktig ned (0 = jevnt steg, 1 = den lister seg). */
  hover: number;
  /** Når hver pote settes ned, som del av syklusen: venstre bak, venstre fram, høyre bak, høyre fram. */
  offsets: readonly [number, number, number, number];
}

/** Listegangen på jakt: lav kropp, ett bein om gangen, og poten holdes i lufta før den settes stille ned. */
export const STALK: Gait = { freq: 0.62, reach: 0.44, stance: 0.76, lift: 0.14, fold: 1, hover: 1, offsets: [0, -0.25, -0.5, -0.75] };
/** Vanlig skrittgang. */
export const WALK: Gait = { freq: 1.25, reach: 0.6, stance: 0.64, lift: 0.075, fold: 0.55, hover: 0, offsets: [0, -0.25, -0.5, -0.75] };
/** Trav: beina går i kryss, to og to. */
export const TROT: Gait = { freq: 2.5, reach: 0.64, stance: 0.46, lift: 0.12, fold: 0.85, hover: 0, offsets: [0, -0.5, -0.5, 0] };

/** Meter kroppen flytter seg på én hel syklus (ved modellens egen størrelse). */
export const cycleLength = (g: Gait) => g.reach / g.stance;
/** Naturlig fart (m/s ved modellens egen størrelse). */
export const gaitSpeed = (g: Gait) => cycleLength(g) * g.freq;
/** Hvor langt i sitt eget steg en pote er (0 = settes ned) når syklusen står på `phase`. */
export const legPhase = (phase: number, g: Gait, leg: number) => frac(phase + g.offsets[leg]!);
/** Står poten i bakken? */
export const planted = (phase: number, g: Gait, leg: number) => legPhase(phase, g, leg) < g.stance;

export interface PawAt {
  x: number;
  y: number;
  z: number;
  /** Tærne ned (rad). */
  pitch: number;
  /** Håndleddet eller hasen bøyd (rad). */
  wrist: number;
}

/**
 * Potens bane gjennom ett steg (u = 0 når den settes ned foran). I bakken
 * glir den rett bakover med bakken. På slutten løftes hælen, så foldes poten
 * inn og beinet føres fram, og til sist strekkes den fram og settes ned med
 * tærne først.
 */
export function pawPath(u: number, g: Gait, hind: boolean): PawAt {
  u = frac(u);
  // Forbeina rekker litt lenger fram enn bak, bakbeina skyver litt lenger bak
  const lead = hind ? 0.47 : 0.56;
  const toeOff = hind ? 0.45 : 0.55;
  const heel = (pitch: number) => WOLF_BODY.toes * Math.sin(pitch) * 0.7;
  if (u < g.stance) {
    const k = u / g.stance;
    const e = k > 0.8 ? Math.pow((k - 0.8) / 0.2, 1.5) : 0;
    const pitch = toeOff * e;
    // Under vekt gir håndleddet etter. Hasen bøyes litt, og strekkes ut i fraskyvet.
    const load = Math.sin(Math.PI * k);
    return { x: 0, y: heel(pitch), z: g.reach * (lead - k), pitch, wrist: (hind ? 0.05 : -0.1) * load + (hind ? 0.22 : 0.25) * e };
  }
  const k = (u - g.stance) / (1 - g.stance);
  // Fram: fort i begynnelsen, og jo mer den lister seg, jo lenger henger poten der framme før den settes ned
  const forward = lerp(ease(k), 1 - Math.pow(1 - k, 2.6), g.hover);
  const up = ease(k / 0.3) * (1 - ease((k - 0.5 - 0.22 * g.hover) / (0.5 - 0.22 * g.hover)));
  // Poten henger slapt mens beinet føres fram, og strekkes fram med tærne litt opp rett før den settes ned
  const limp = (hind ? 0.75 : 1.15) * (0.55 + 0.45 * g.fold);
  const pitch = k < 0.3 ? lerp(toeOff, limp, ease(k / 0.3)) : k < 0.8 ? lerp(limp, -0.12, ease((k - 0.3) / 0.5)) : lerp(-0.12, 0, ease((k - 0.8) / 0.2));
  let wrist: number;
  if (hind) {
    // Hasen: poten henger etter i løftet, og føres så fram under kroppen
    const trail = 0.22 + 0.3 * g.fold;
    wrist = k < 0.25 ? lerp(0.22, trail, ease(k / 0.25)) : k < 0.8 ? lerp(trail, -0.22, ease((k - 0.25) / 0.55)) : lerp(-0.22, 0, ease((k - 0.8) / 0.2));
  } else {
    // Håndleddet: foldes helt inn (poten opp under albuen), og strekkes ut igjen
    const tuck = 0.35 + 0.95 * g.fold;
    wrist = k < 0.35 ? lerp(0.25, tuck, ease(k / 0.35)) : k < 0.85 ? lerp(tuck, -0.1, ease((k - 0.35) / 0.5)) : lerp(-0.1, 0, ease((k - 0.85) / 0.15));
  }
  return {
    // Poten føres litt inn under kroppen på vei fram
    x: -0.02 * Math.sin(Math.PI * k),
    y: heel(toeOff) * (1 - ease(k * 3.5)) + g.lift * up,
    z: g.reach * (lead - 1) + g.reach * forward,
    pitch,
    wrist,
  };
}

/** Hvor mye vekt et forbein bærer (0–1): topper midt i støttefasen. Skulderbladet skyves opp av det. */
export function load(u: number, g: Gait): number {
  u = frac(u);
  return u < g.stance ? Math.sin((Math.PI * u) / g.stance) : 0;
}

/** Setter potene i posituren for en gangart. */
function legs(phase: number, g: Gait): Partial<WolfPose> {
  const out: Partial<WolfPose> = {};
  LEGS.forEach((leg, i) => {
    const p = pawPath(phase + g.offsets[i]!, g, leg[0] === 'h');
    out[`${leg}x`] = p.x;
    out[`${leg}y`] = p.y;
    out[`${leg}z`] = p.z;
    out[`${leg}p`] = p.pitch;
    out[`${leg}w`] = p.wrist;
  });
  return out;
}

/** Midt i løftet til venstre bakbein (da ligger vekta lengst til høyre), som del av syklusen. */
const swingMid = (g: Gait) => (1 + g.stance) / 2 - g.offsets[0];

/**
 * Jaktstillingen: kroppen senket mellom skulderbladene, nakken strukket
 * fram og ned så hodet ligger under rygglinja, og blikket løftet og låst
 * framover. Halen lav og stiv, ørene spisset.
 */
const CROUCH: Partial<WolfPose> = {
  py: -0.15, prx: 0.07, pz: -0.02,
  sx: -0.03,
  nx: 1.0,
  hx: 0.1,
  earL: -0.12, earR: -0.12,
  tx: 0.32, tc: -0.1,
};

/** Står og puster: vekta flytter seg, hodet ser seg rolig om, ørene vipper og halen svaier. */
export function stand(time: number): WolfPose {
  const b = Math.sin(time * 1.5) * 0.8 + Math.sin(time * 0.61 + 1) * 0.2;
  const shift = drift(time, 0.21, 0.6);
  const look = drift(time, 0.17, 2.2);
  // Av og til vipper det ene øret
  const flick = (seed: number) => Math.max(0, Math.sin(time * 0.83 + seed) - 0.93) / 0.07;
  return make({
    px: shift * 0.02, py: b * 0.004 - Math.abs(shift) * 0.006, prz: -shift * 0.018, pry: shift * 0.012,
    sx: -b * 0.006, sz: shift * 0.014, breath: b,
    nx: 0.04 + drift(time, 0.23, 4) * 0.06, ny: look * 0.22, nz: -look * 0.04,
    hx: drift(time, 0.31, 5) * 0.08, hy: look * 0.5, hz: drift(time, 0.27, 1) * 0.05,
    earL: flick(1) * 0.5 - Math.max(0, look) * 0.1, earR: flick(3.4) * 0.5 - Math.max(0, -look) * 0.1,
    jaw: Math.max(0, drift(time, 0.4, 7)) * 0.04,
    tx: 0.03 + b * 0.01, ty: drift(time, 0.55, 3) * 0.3, tc: 0.05,
    scL: Math.max(0, shift) * 0.012, scR: Math.max(0, -shift) * 0.012,
  });
}

/** Står i jaktstilling og stirrer: helt stille, bare pusten og halespissen rører seg. */
export function watch(time: number): WolfPose {
  const b = Math.sin(time * 2.1) * 0.8 + Math.sin(time * 0.83 + 1) * 0.2;
  const shift = drift(time, 0.14, 1.7);
  const twitch = Math.max(0, Math.sin(time * 0.71 + 2) - 0.9) / 0.1;
  return make({
    ...CROUCH,
    px: shift * 0.012, py: CROUCH.py! + b * 0.003, prz: -shift * 0.01,
    sx: CROUCH.sx! - b * 0.006, breath: b,
    hx: CROUCH.hx! + drift(time, 0.2, 5) * 0.015, hy: drift(time, 0.11, 3) * 0.04,
    earL: -0.12 + twitch * 0.35, earR: -0.12,
    ty: drift(time, 0.9, 3) * 0.05 + Math.sin(time * 5.3) * 0.03 * Math.max(0, drift(time, 0.3, 9)), tx: CROUCH.tx! + b * 0.008,
    scL: 0.03 + Math.max(0, shift) * 0.012, scR: 0.03 + Math.max(0, -shift) * 0.012,
    // Bredbeint og klar til sprang
    flx: 0.012, frx: 0.012,
  });
}

/**
 * Lister seg fram på jakt. `phase` teller hele sykluser, og venstre bakpote
 * settes ned på hele tall. Kroppen glir jevnt og lavt, skulderbladene pumper
 * opp over ryggen for hvert steg, og hodet står helt stille i lufta.
 */
export function stalk(phase: number): WolfPose {
  const g = STALK;
  const phi = TAU * phase;
  const side = Math.cos(TAU * (phase - swingMid(g)));
  // Hofta svinger med bakbeina, skuldrene med forbeina (et kvart steg etter): ryggen bukter seg
  const hipYaw = -0.065 * Math.cos(phi);
  const chestYaw = -0.05 * Math.cos(phi - TAU * 0.25);
  const loadL = load(phase + g.offsets[1], g);
  const loadR = load(phase + g.offsets[3], g);
  return make({
    ...CROUCH,
    ...legs(phase, g),
    // Vekta legges over på de beina som står, vekk fra det som løftes
    px: -0.024 * side, py: CROUCH.py! + 0.006 * Math.cos(2 * phi + 0.6), prz: -0.028 * side, pry: hipYaw,
    sy: chestYaw - hipYaw, sz: 0.03 * side + 0.035 * (loadL - loadR), sx: CROUCH.sx! + 0.012 * Math.cos(2 * phi),
    // Nakken tar opp buktingen, så snuten peker rett fram
    nx: CROUCH.nx! + 0.02 * Math.cos(2 * phi + 1), ny: -chestYaw * 0.8, nz: -0.02 * (loadL - loadR),
    hx: CROUCH.hx!, hy: 0, hz: 0,
    scL: 0.008 + 0.052 * loadL, scR: 0.008 + 0.052 * loadR,
    tx: CROUCH.tx! + 0.02 * Math.cos(2 * phi), ty: 0.07 * Math.cos(phi - 1.2), breath: 0.4 * Math.cos(2 * phi),
  });
}

/** Vanlig skrittgang: rolig og oppreist, hodet nikker lett og halen svaier. */
export function walk(phase: number): WolfPose {
  const g = WALK;
  const phi = TAU * phase;
  const side = Math.cos(TAU * (phase - swingMid(g)));
  const hipYaw = -0.075 * Math.cos(phi);
  const chestYaw = -0.055 * Math.cos(phi - TAU * 0.25);
  const loadL = load(phase + g.offsets[1], g);
  const loadR = load(phase + g.offsets[3], g);
  return make({
    ...legs(phase, g),
    px: -0.018 * side, py: -0.018 + 0.012 * Math.cos(2 * phi + 0.4), prz: -0.035 * side, pry: hipYaw, prx: 0.01 + 0.012 * Math.cos(2 * phi - 0.6),
    sy: chestYaw - hipYaw, sz: 0.04 * side + 0.03 * (loadL - loadR), sx: 0.01 * Math.cos(2 * phi + 1),
    nx: 0.2 + 0.035 * Math.cos(2 * phi - 0.9), ny: -chestYaw * 0.7,
    hx: 0.07 + 0.03 * Math.cos(2 * phi - 1.6), hy: 0, hz: 0.02 * side,
    earL: 0.05, earR: 0.05,
    scL: 0.035 * loadL, scR: 0.035 * loadR,
    tx: 0.1 + 0.03 * Math.cos(2 * phi), ty: 0.22 * Math.cos(phi - 0.9), tc: 0.05, breath: 0.5 * Math.cos(2 * phi),
  });
}

/** Trav: kroppen fjærer to ganger per syklus, nakken strekkes fram og halen står rett ut. */
export function trot(phase: number): WolfPose {
  const g = TROT;
  const phi = TAU * phase;
  // Midt i støttefasen til hvert kryssende par er kroppen lavest
  const bounce = Math.cos(2 * TAU * (phase - g.stance / 2));
  const hipYaw = -0.05 * Math.cos(phi + 0.5);
  const loadL = load(phase + g.offsets[1], g);
  const loadR = load(phase + g.offsets[3], g);
  return make({
    ...legs(phase, g),
    py: -0.05 - 0.022 * bounce, pz: 0.02, prx: 0.03 + 0.014 * Math.cos(2 * phi + 0.3), pry: hipYaw, prz: 0.025 * Math.sin(phi),
    sy: -2 * hipYaw * 0.8, sx: -0.02 + 0.016 * bounce, sz: -0.03 * Math.sin(phi),
    nx: 0.42 + 0.03 * Math.cos(2 * phi - 0.8), ny: hipYaw * 0.4,
    hx: 0.18 + 0.02 * Math.cos(2 * phi - 1.5), hy: 0, hz: 0,
    earL: 0.3, earR: 0.3, jaw: 0.03,
    scL: 0.04 * loadL, scR: 0.04 * loadR,
    tx: 0.62 + 0.05 * bounce, ty: 0.12 * Math.cos(phi - 1), tc: 0.12, breath: 0.8 * Math.cos(2 * phi),
  });
}

/** Hvor lenge knurringen varer (s). */
export const SNARL = { time: 1.9 };

/** Knurrer: ørene legges flatt, leppene trekkes fra tennene rundt sverdet, og hodet senkes og dirrer. Legges oppå posituren. */
export function snarl(t: number): Partial<WolfPose> {
  const on = ease(t / 0.28) * (1 - ease((t - 1.3) / 0.6));
  const shake = on * Math.sin(t * 41) * (0.6 + 0.4 * Math.sin(t * 13));
  return {
    jaw: 0.2 * on + 0.02 * shake,
    earL: 0.75 * on, earR: 0.75 * on,
    nx: 0.07 * on, hx: 0.05 * on + 0.006 * shake, hz: 0.012 * shake, hy: 0.01 * shake,
    py: -0.012 * on, sx: -0.02 * on,
    tx: 0.1 * on, scL: 0.012 * on, scR: 0.012 * on,
  };
}

/** Halen henger etter: [hvor mye av løftet hvert ledd tar, av svingen til siden, av krøllen, fjærens fart (rad/s) og demping]. */
export const TAIL: readonly [number, number, number, number, number][] = [
  [0.55, 0.3, 0.1, 11, 0.6],
  [0.25, 0.3, 0.25, 8.5, 0.5],
  [0.12, 0.25, 0.3, 7, 0.45],
  [0.08, 0.25, 0.35, 5.8, 0.4],
];

/**
 * Lenka i halsbåndet: lengden på det nederste leddet (m), tyngdekraft (m/s²),
 * hvor mye farten dempes i sekundet, og hvor langt fram brystpelsen rekker
 * (lenka holdes foran den).
 */
export const CHAIN = { tip: 0.167, gravity: 9.8, drag: 2.2, guard: 0.765 };
