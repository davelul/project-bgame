/**
 * Prosedyrisk animasjon: regner ut leddvinkler fra fart, om figuren står på
 * bakken, og tid. Ren matematikk uten Three.js, så den kan testes.
 * Vinkler er i radianer. For lemmer betyr positiv verdi «svinger fremover»,
 * for knær og albuer «bøyd», for overkroppen «lener fremover».
 */
export interface PoseInput {
  /** Horisontal fart, m/s */
  speed: number;
  grounded: boolean;
  /** Vertikal fart, m/s (positiv = oppover) */
  vy: number;
  /** Gangfase i radianer, øker med tilbakelagt distanse */
  phase: number;
  time: number;
  /** 0–1: hvor langt vi er inn i «landings-dukken» */
  land: number;
}

export interface Pose {
  hipsY: number;
  hipsTilt: number;
  spineLean: number;
  spineTwist: number;
  headPitch: number;
  thighL: number;
  thighR: number;
  kneeL: number;
  kneeR: number;
  shoulderL: number;
  shoulderR: number;
  shoulderLOut: number;
  shoulderROut: number;
  elbowL: number;
  elbowR: number;
  skirtSwing: number;
  hatSway: number;
  breathe: number;
}

export const WALK_SPEED_REF = 4.6;
export const RUN_SPEED_REF = 8.2;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Hvor mye gangsyklusen går per meter (radianer per meter). */
export function stridePhasePerMeter(speed: number): number {
  // Lengre steg når man løper
  const strideLen = lerp(1.15, 1.7, clamp01((speed - WALK_SPEED_REF) / (RUN_SPEED_REF - WALK_SPEED_REF)));
  return (Math.PI * 2) / (strideLen * 2);
}

export type Foot = 'left' | 'right';

/**
 * Hvilke føtter som treffer bakken når gangfasen går fra `prev` til `next`.
 * Beina er lengst fra hverandre ved fase π/2 + kπ: da settes fremste fot ned.
 * Ved π/2 er høyre bein fremme, ved 3π/2 venstre.
 */
export function footfallsBetween(prev: number, next: number): Foot[] {
  const out: Foot[] = [];
  if (next <= prev) return out;
  const first = Math.floor((prev - Math.PI / 2) / Math.PI) + 1;
  const last = Math.floor((next - Math.PI / 2) / Math.PI);
  for (let k = first; k <= last; k++) out.push(((k % 2) + 2) % 2 === 0 ? 'right' : 'left');
  return out;
}

export function computePose(i: PoseInput): Pose {
  const walk = clamp01(i.speed / WALK_SPEED_REF);
  const run = clamp01((i.speed - WALK_SPEED_REF) / (RUN_SPEED_REF - WALK_SPEED_REF));
  const s = Math.sin(i.phase);
  const c = Math.cos(i.phase);

  const swing = lerp(0.55, 0.9, run) * walk;
  const armSwing = lerp(0.45, 0.85, run) * walk;
  const breathe = Math.sin(i.time * 2.1) * 0.5 + 0.5;

  let p: Pose = {
    hipsY: Math.abs(c) * 0.05 * walk * (1 + run) - 0.02 * walk,
    hipsTilt: s * 0.05 * walk,
    spineLean: lerp(0.04, 0.32, run) * walk + (1 - walk) * 0.0,
    spineTwist: -s * 0.12 * walk,
    headPitch: -lerp(0.04, 0.25, run) * walk + Math.sin(i.time * 0.7) * 0.03 * (1 - walk),
    thighL: -s * swing,
    thighR: s * swing,
    // Kneet bøyes når beinet svinger fremover
    kneeL: Math.max(0, s) * swing * 1.4 + 0.05,
    kneeR: Math.max(0, -s) * swing * 1.4 + 0.05,
    shoulderL: s * armSwing,
    // Høyre arm holder staven: svinger mindre og holdes litt foran
    shoulderR: -s * armSwing * 0.45 + 0.3 + run * 0.2,
    shoulderLOut: 0.12 + breathe * 0.03 * (1 - walk),
    shoulderROut: 0.1,
    elbowL: (0.2 + run * 0.9) * walk + 0.1,
    elbowR: 0.6 + run * 0.3,
    skirtSwing: -lerp(0.05, 0.3, run) * walk + Math.sin(i.phase * 2) * 0.04 * walk,
    hatSway: -lerp(0.05, 0.35, run) * walk - Math.sin(i.time * 1.3) * 0.03,
    breathe,
  };

  if (!i.grounded) {
    // I lufta: beina trukket opp, armene ut, kappa blafrer
    const up = clamp01(i.vy / 6);
    const down = clamp01(-i.vy / 8);
    p = {
      ...p,
      hipsY: 0,
      thighL: 0.6 + up * 0.3,
      thighR: -0.15 - down * 0.2,
      kneeL: 0.9,
      kneeR: 0.35 + up * 0.4,
      shoulderL: 0.3 + up * 0.5,
      shoulderLOut: 0.45 + down * 0.4,
      shoulderR: 0.5 + up * 0.4,
      shoulderROut: 0.3 + down * 0.3,
      elbowL: 0.5,
      elbowR: 0.6,
      spineLean: p.spineLean * 0.5 + 0.05,
      skirtSwing: 0.15 + down * 0.35 - up * 0.2,
      hatSway: 0.15 + down * 0.4,
      headPitch: -0.1 + down * 0.2,
    };
  }

  if (i.land > 0) {
    // Myk landing: knærne bøyes og kroppen synker litt
    const k = Math.sin(i.land * Math.PI) * 1;
    p.hipsY -= 0.12 * k;
    p.kneeL += 0.6 * k;
    p.kneeR += 0.6 * k;
    p.thighL += 0.35 * k;
    p.thighR += 0.35 * k;
    p.spineLean += 0.2 * k;
  }
  return p;
}
