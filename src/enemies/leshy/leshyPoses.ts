/**
 * Leshys positurer: tall som sier hvor hofta og føttene er, og vinklene i
 * rygg, hode, skuldre og armer. Bare regning, ingen 3D her (se LeshyRig for
 * hvordan tallene blir til beinrotasjoner).
 *
 * Retninger: han ser mot +z, og +x er hans venstre side. Lengder er i meter
 * på modellen (han er 3 m høy), vinkler i radianer.
 *
 * Gangen er laget for å kjennes TUNG: han faller ned på hvert steg (hofta
 * synker fort rett etter at foten er satt ned, og reiser seg sakte over
 * støttebeinet), foten løftes sent og settes flatt ned, og overkropp, hode og
 * armer henger etter. Løpet er et stormløp: dypt framoverlent, geviret senket
 * som en hjort som stanger, og lange dunkende byks.
 */
const CH = [
  // Hofta: flyttet fra hvilestillingen (px mot venstre, py opp, pz fram) og vinkler
  // (prx > 0 lener fram, pry > 0 snur mot venstre, prz > 0 heller mot høyre)
  'px', 'py', 'pz', 'prx', 'pry', 'prz',
  // Ryggen (hele bøyen fra hofte til bryst) og hodet i forhold til brystet
  'sx', 'sy', 'sz', 'hx', 'hy', 'hz',
  // Skuldrene (kragebeina): fram (+) og opp (+)
  'cLy', 'cLz', 'cRy', 'cRz',
  // Armene: fram (+) / bak, ut fra kroppen, vridd så albuen peker ut, albue og håndledd
  'aLx', 'aLz', 'aLy', 'eL', 'wL', 'aRx', 'aRz', 'aRy', 'eR', 'wR',
  // Føttene: hvor sålen står (x, z), hvor høyt den er løftet (y), tærne ned (+) og tærne ut
  'lx', 'ly', 'lz', 'lp', 'lw', 'rx', 'ry', 'rz', 'rp', 'rw',
] as const;
export const LESHY_CHANNELS: readonly Ch[] = CH;
export type Ch = (typeof CH)[number];
export type LeshyPose = Record<Ch, number>;

/** Der føttene står i modellens hvilestilling. */
export const FOOT_REST = { x: 0.29, z: -0.074 };

export const REST: LeshyPose = {
  px: 0, py: -0.035, pz: 0.01, prx: 0.03, pry: 0, prz: 0,
  sx: 0.1, sy: 0, sz: 0, hx: -0.04, hy: 0, hz: 0,
  cLy: 0.04, cLz: -0.03, cRy: 0.04, cRz: -0.03,
  aLx: 0.1, aLz: 0.2, aLy: 0.25, eL: 0.42, wL: 0.12, aRx: 0.1, aRz: 0.2, aRy: 0.25, eR: 0.42, wR: 0.12,
  lx: 0.25, ly: 0, lz: FOOT_REST.z + 0.02, lp: 0, lw: 0.1, rx: -0.25, ry: 0, rz: FOOT_REST.z + 0.02, rp: 0, rw: 0.1,
};

export const mix = (a: LeshyPose, b: LeshyPose, t: number): LeshyPose => {
  const out = {} as LeshyPose;
  for (const k of CH) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
};
const make = (base: LeshyPose, over: Partial<LeshyPose>): LeshyPose => ({ ...base, ...over });
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const ease = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
/** Rolig, ujevn drift (sum av tre sinuser), for alt som skal leve uten å gå i takt. */
const drift = (time: number, f: number, seed: number) => Math.sin(time * f + seed) * 0.6 + Math.sin(time * f * 2.09 + seed * 2.3) * 0.28 + Math.sin(time * f * 0.47 + seed * 0.7) * 0.12;
const TAU = Math.PI * 2;
const frac = (v: number) => v - Math.floor(v);

/** Står og vokter: tung, langsom pust, vekta som flytter seg, og geviret som vugger når han ser seg om. */
export function idle(time: number): LeshyPose {
  const b = Math.sin(time * 0.95) * 0.8 + Math.sin(time * 0.41 + 1) * 0.2;
  const shift = drift(time, 0.17, 0.6);
  const look = drift(time, 0.13, 2.2);
  return make(REST, {
    px: shift * 0.05, py: REST.py + b * 0.008 - Math.abs(shift) * 0.012, prz: shift * 0.03, pry: shift * 0.03,
    sx: REST.sx - b * 0.022, sy: look * 0.06, sz: -shift * 0.045,
    hx: REST.hx + b * 0.02 + drift(time, 0.31, 4) * 0.05, hy: look * 0.3, hz: shift * 0.04 + drift(time, 0.27, 1) * 0.05,
    cLz: REST.cLz + b * 0.035, cRz: REST.cRz + b * 0.035,
    aLx: REST.aLx + drift(time, 0.3, 3) * 0.05, aRx: REST.aRx + drift(time, 0.26, 5) * 0.05,
    aLz: REST.aLz + b * 0.025, aRz: REST.aRz + b * 0.025,
    eL: REST.eL + drift(time, 0.4, 6) * 0.07, eR: REST.eR + drift(time, 0.35, 8) * 0.07,
    wL: REST.wL + drift(time, 0.5, 9) * 0.12, wR: REST.wR + drift(time, 0.43, 2) * 0.12,
  });
}

export interface Gait {
  /** Hele skritt (venstre + høyre) i sekundet når gangen spilles i sin egen fart. */
  freq: number;
  /** Hvor langt foran og bak hofta foten settes ned og løftes (m). */
  front: number;
  back: number;
  /** Andelen av skrittet foten står i bakken. Under 0,5 svever han mellom stegene. */
  stance: number;
  /** Hvor høyt foten løftes (m). */
  lift: number;
  /** Tærne opp i nedslaget, og hælen opp i frasparket (rad). */
  strike: number;
  push: number;
  /** Hvor langt fra midten føttene settes (m). */
  width: number;
}

export const WALK: Gait = { freq: 0.5, front: 0.5, back: 0.6, stance: 0.66, lift: 0.19, strike: 0.07, push: 0.5, width: 0.21 };
export const RUN: Gait = { freq: 0.86, front: 0.5, back: 0.71, stance: 0.43, lift: 0.24, strike: 0, push: 0.8, width: 0.17 };

/** Hvor langt han kommer på ett helt skritt (m), og farten gangen har når den spilles i sin egen takt (m/s). */
export const strideOf = (g: Gait) => (g.front + g.back) / g.stance;
export const speedOf = (g: Gait) => strideOf(g) * g.freq;

/**
 * Fotens bane gjennom ett skritt (u = 0 når foten settes ned foran). I bakken
 * glir den jevnt bakover (det er det som flytter ham fram). I lufta løftes
 * den sent, henger et øyeblikk foran ham og settes flatt og tungt ned.
 */
export function footPath(u: number, g: Gait): { z: number; y: number; pitch: number } {
  u = frac(u);
  if (u < g.stance) {
    const k = u / g.stance;
    const pitch = k < 0.1 ? -g.strike * (1 - k / 0.1) : k > 0.58 ? g.push * Math.pow((k - 0.58) / 0.42, 1.7) : 0;
    return { z: g.front - (g.front + g.back) * k, y: 0, pitch };
  }
  const k = (u - g.stance) / (1 - g.stance);
  // Framme i god tid (ved k = 0,85), så den henger over bakken før den faller
  const reach = ease(k / 0.85);
  const up = Math.sin(Math.PI * Math.pow(k, 1.35));
  return { z: -g.back + (g.front + g.back) * reach, y: g.lift * Math.pow(Math.max(0, up), 0.85), pitch: g.push + (-g.strike - g.push) * ease(k * 1.25) };
}

/**
 * Nedslaget: 0 i det foten treffer, fort ned til 1 (kroppen faller ned på
 * beinet), og så sakte tilbake mens han reiser seg over støttebeinet.
 * `c` er hvor langt han er kommet i steget (0–1, ett steg = ett bein).
 */
export function thud(c: number, drop = 0.2): number {
  c = frac(c);
  return c < drop ? easeOut(c / drop) : 1 - ease((c - drop) / (1 - drop));
}

/**
 * Bykset i løpet: 0 midt i svevet, ned til 1 når beinet har tatt imot hele
 * vekta (litt etter nedslaget), og opp igjen i frasparket.
 */
export function bounce(c: number): number {
  const x = Math.pow(frac(c + 0.07), 0.75);
  return Math.pow(Math.sin(Math.PI * x), 2);
}

/**
 * Går: sakte og tungt. `u` teller hele skritt (venstre fot settes ned på
 * hvert hele tall, høyre midt mellom).
 */
export function walk(u: number): LeshyPose {
  const g = WALK;
  const phi = TAU * u;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const L = footPath(u, g);
  const R = footPath(u + 0.5, g);
  // Hvert steg (to per skritt): fallet ned på foten, og det samme litt senere for det som henger etter
  const fall = thud(u * 2);
  const late = thud(u * 2 - 0.12);
  const later = thud(u * 2 - 0.22);
  // Hvilken side som nettopp tok imot vekta: +1 venstre, −1 høyre (glir mykt over)
  const side = Math.sin(phi - 0.3);
  return make(REST, {
    // Hofta: over støttebeinet, faller i hvert nedslag, og bremser litt opp
    px: 0.105 * side, py: -0.085 - 0.075 * fall, pz: 0.035 - 0.03 * fall,
    prx: 0.07 + 0.035 * fall, pry: -0.17 * c, prz: 0.06 * side,
    // Overkroppen dukker etter i nedslaget, heller over støttebeinet og dreier mot hofta
    sx: 0.16 + 0.07 * late, sy: 0.3 * Math.cos(phi - 0.35), sz: -0.1 * Math.sin(phi - 0.5),
    // Hodet holder blikket fram, men geviret nikker og vugger etter
    hx: -0.1 + 0.06 * later - 0.05 * late, hy: -0.1 * Math.cos(phi - 0.7), hz: 0.07 * Math.sin(phi - 0.9),
    // Skuldrene faller med nedslaget på sin side og løftes igjen
    cLz: -0.02 - 0.11 * late * Math.max(0, side), cRz: -0.02 - 0.11 * late * Math.max(0, -side),
    cLy: 0.04 - 0.1 * c, cRy: 0.04 + 0.1 * c,
    // Armene henger tungt og pendler etter, motsatt av beina: overarm, så albue, så håndledd
    aLx: 0.0 - 0.17 * Math.cos(phi - 0.5), aRx: 0.0 + 0.17 * Math.cos(phi - 0.5),
    aLz: 0.2 + 0.05 * s, aRz: 0.2 - 0.05 * s,
    eL: 0.36 - 0.12 * Math.cos(phi - 1.2) + 0.08 * late, eR: 0.36 + 0.12 * Math.cos(phi - 1.2) + 0.08 * late,
    wL: 0.1 - 0.2 * Math.cos(phi - 1.9), wR: 0.1 + 0.2 * Math.cos(phi - 1.9),
    lx: g.width, ly: L.y, lz: FOOT_REST.z + L.z, lp: L.pitch, lw: 0.14,
    rx: -g.width, ry: R.y, rz: FOOT_REST.z + R.z, rp: R.pitch, rw: 0.14,
  });
}

/**
 * Stormløpet: dypt framoverlent med geviret senket, armene ut og bak, og
 * tunge byks der hele kroppen presses sammen i hvert nedslag.
 */
export function run(u: number): LeshyPose {
  const g = RUN;
  const phi = TAU * u;
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const L = footPath(u, g);
  const R = footPath(u + 0.5, g);
  const fall = bounce(u * 2);
  const late = bounce(u * 2 - 0.14);
  const later = bounce(u * 2 - 0.26);
  const side = Math.sin(phi - 0.2);
  return make(REST, {
    px: 0.07 * side, py: -0.125 - 0.1 * fall, pz: 0.1 - 0.04 * fall,
    prx: 0.3 + 0.06 * fall, pry: -0.22 * c, prz: 0.07 * side,
    sx: 0.3 + 0.1 * late, sy: 0.36 * Math.cos(phi - 0.3), sz: -0.09 * Math.sin(phi - 0.4),
    // Hodet senket: geviret peker fram som på en hjort som stanger
    hx: 0.02 + 0.09 * later - 0.06 * late, hy: -0.1 * Math.cos(phi - 0.6), hz: 0.06 * Math.sin(phi - 0.8),
    cLz: 0.05 - 0.14 * late * Math.max(0, side), cRz: 0.05 - 0.14 * late * Math.max(0, -side),
    cLy: 0.1 - 0.2 * c, cRy: 0.1 + 0.2 * c,
    // Armene ut og bak, bøyd, med klørne hengende etter
    aLx: -0.3 - 0.38 * Math.cos(phi - 0.35), aRx: -0.3 + 0.38 * Math.cos(phi - 0.35),
    aLz: 0.42 + 0.06 * s, aRz: 0.42 - 0.06 * s, aLy: 0.5, aRy: 0.5,
    eL: 1.0 - 0.3 * Math.cos(phi - 0.9) + 0.15 * late, eR: 1.0 + 0.3 * Math.cos(phi - 0.9) + 0.15 * late,
    wL: 0.25 - 0.35 * Math.cos(phi - 1.6), wR: 0.25 + 0.35 * Math.cos(phi - 1.6),
    lx: g.width, ly: L.y, lz: FOOT_REST.z + L.z, lp: L.pitch, lw: 0.08,
    rx: -g.width, ry: R.y, rz: FOOT_REST.z + R.z, rp: R.pitch, rw: 0.08,
  });
}
