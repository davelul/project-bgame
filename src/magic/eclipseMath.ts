/**
 * Regning for ultimaten Eclipse (Solformørkelse og planetskred): tidslinja,
 * kameraet, himmelen og skjermbildet, som rene tall uten grafikk, så det
 * kan testes.
 *
 * Gangen i kastet (ekte sekunder fra du trykker):
 *   0.0–1.2  lærlingen løfter seg i en gyllen aura og blir immun
 *   0.9–2.7  sola formørkes, kameraet tilter opp mot himmelen
 *   2.0–5.0  trær og steiner rives opp og samles til en planet i lufta
 *   5.0–5.25 stillhet: alt holder pusten (verden går sakte)
 *   5.25     han slår hånden ned, og planeten styrter
 *   6.1      nedslag: blendende blits, tiden fryser et øyeblikk, sjokkbølge
 *   6.9–9.2  sola kommer tilbake, han daler ned igjen
 *
 * Knappen holdes for å kanalisere fram til planeten er samlet (`hold`).
 * Slippes den før, brytes formelen (`breakLook` osv.).
 */
import { tune } from '../balance/tune';

export const ECLIPSE = tune('spells', 'ECLIPSE', {
  /** Så langt foran deg planeten slippes ned (m): nærmest og lengst unna. */
  nearest: 24,
  farthest: 42,
  /** Så høyt over bakken planeten samles (m). */
  height: 30,
  /** Planeten: størrelsen den starter og ender med (radius, m). */
  startRadius: 1.4,
  endRadius: 7.5,
  /** Trær og steiner rives opp så langt unna magikeren (m). */
  gatherRadius: 34,
  /** Så mange trær fra skogen som kan rives opp (de er borte resten av runden). */
  maxTrees: 14,
  /** Sjokkbølgen vises så langt ut (m). Alle vanlige monstre på hele kartet dør uansett. */
  waveRadius: 95,
  /** Så stor del av livet en sjef mister i nedslaget. */
  bossShare: 0.15,
  /** Ventetid hvis du slipper knappen før planeten er samlet (s). */
  breakCooldown: 12,
  /** Krateret der planeten treffer (m). */
  craterRadius: 9,
} as const);

/** Tidslinja i ekte sekunder fra du trykket. */
export const ECLIPSE_T = {
  rise: 1.2,
  darkFrom: 0.9,
  darkTo: 2.7,
  gatherFrom: 2.0,
  gatherTo: 5.0,
  /** Knappen må holdes hit; etter det går resten av seg selv. */
  hold: 5.0,
  hush: 5.0,
  release: 5.25,
  impact: 6.1,
  waveEnd: 8.3,
  clearFrom: 7.2,
  clearTo: 9.4,
  landFrom: 7.8,
  end: 9.6,
} as const;

/** Når formelen brytes: så lenge det tar før alt er borte (s). */
export const BREAK_T = 1.4;

/** Så høyt lærlingen svever (m). */
export const ECLIPSE_LIFT = 2.6;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
const outQuad = (x: number) => 1 - Math.pow(1 - clamp01(x), 2);
const span = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

/** Hvor formørket sola er (0–1). */
export function eclipseAmount(t: number): number {
  const T = ECLIPSE_T;
  return smooth(span(t, T.darkFrom, T.darkTo)) * (1 - smooth(span(t, T.clearFrom, T.clearTo)));
}

/** Hvor høyt over bakken han svever (m). */
export function liftAt(t: number): number {
  const T = ECLIPSE_T;
  const up = smooth(span(t, 0.1, T.rise)) * ECLIPSE_LIFT;
  // Slaget nedover: kroppen følger med et lite stykke
  const dip = t > T.release ? 0.35 * Math.exp(-(t - T.release) / 0.35) * clamp01((t - T.release) / 0.05) : 0;
  return up * (1 - smooth(span(t, T.landFrom, T.end - 0.15))) - dip;
}

/** Hvor stor planeten er (radius, m). Vokser i takt med det som samles. */
export function planetRadius(t: number): number {
  const T = ECLIPSE_T;
  const k = span(t, T.gatherFrom, T.gatherTo);
  return ECLIPSE.startRadius + (ECLIPSE.endRadius - ECLIPSE.startRadius) * Math.pow(smooth(k), 0.85);
}

/** Hvor langt planeten har falt (0 = i lufta, 1 = i bakken). Akselererer tungt. */
export function planetFall(t: number): number {
  const T = ECLIPSE_T;
  return Math.pow(span(t, T.release, T.impact), 2.2);
}

/** Hvor langt ut sjokkbølgen er kommet (0–1). */
export function waveAt(t: number): number {
  const T = ECLIPSE_T;
  return outQuad(span(t, T.impact, T.waveEnd));
}

/** Hvor mye kameraet rister (0–1). */
export function eclipseShake(t: number): number {
  const T = ECLIPSE_T;
  if (t < T.gatherFrom) return 0.03 * span(t, 0.2, T.rise);
  if (t < T.hush) return 0.04 + 0.14 * span(t, T.gatherFrom, T.gatherTo);
  if (t < T.release) return 0;
  if (t < T.impact) return 0.12 + 0.3 * span(t, T.release, T.impact);
  return Math.exp(-(t - T.impact) / 0.55);
}

/** Hvor fort verden går (1 = vanlig): pusten holdes før slippet, og tiden fryser i nedslaget. */
export function eclipseTimeScale(t: number): number {
  const T = ECLIPSE_T;
  if (t < T.hush - 0.1) return 1;
  if (t < T.release) return 1 - 0.7 * span(t, T.hush - 0.1, T.hush + 0.05);
  if (t < T.impact) return 0.3 + 0.7 * span(t, T.release, T.release + 0.3);
  const s = t - T.impact;
  if (s < 0.14) return 0.04;
  return 0.04 + 0.96 * smooth((s - 0.14) / 0.55);
}

/** Kameraet under kastet (blandes inn med `weight`). */
export interface EclipseCam {
  weight: number;
  /** Ønsket tilt opp/ned (radianer, + = opp). */
  pitch: number;
  /** Avstand bak magikeren (m). */
  back: number;
  /** Ekstra synsfelt (grader). */
  fov: number;
}

export function eclipseCam(t: number, out: EclipseCam): EclipseCam {
  const T = ECLIPSE_T;
  out.weight = smooth(span(t, 0.15, 1.6)) * (1 - smooth(span(t, T.clearFrom + 0.4, T.end)));
  // Opp mot den formørkede sola og planeten, så ned etter planeten når den faller
  const up = 0.5 * smooth(span(t, 0.6, T.darkTo));
  const follow = smooth(span(t, T.release, T.impact + 0.1));
  out.pitch = up + (-0.08 - up) * follow;
  // Ikke for langt bak: i tett skog havner kameraet ellers inne i løvet
  out.back = 4.4 + 2.6 * smooth(span(t, 0.3, T.darkTo)) + 1.6 * smooth(span(t, T.release, T.impact));
  const punch = t >= T.impact ? 12 * Math.exp(-(t - T.impact) / 0.18) : 0;
  out.fov = 6 * smooth(span(t, 0.8, T.darkTo)) + 4 * follow + punch;
  return out;
}

/** Slik ser formelen ut i skjermbildet (feltene er de samme som i render/PostFx EclipseLook). */
export interface EclipseScreen {
  /** Den formørkede sola (0–1): gravitasjonsbølgene rundt den. */
  sun: number;
  /** Hvor sterkt lyset bøyes rundt den svarte sola. */
  lens: number;
  /** Fartsstreker langs kantene (0–1). */
  lines: number;
  /** Tusj i to farger (indigo og gull), negativ og hvitt blaff (0–1). */
  duo: number;
  invert: number;
  flash: number;
  /** Fargekanter (rgb sklir fra hverandre). */
  aberr: number;
}

export function eclipseScreen(t: number, out: EclipseScreen): EclipseScreen {
  const T = ECLIPSE_T;
  const a = eclipseAmount(t);
  out.sun = a;
  out.lens = a * (0.55 + 0.45 * span(t, T.gatherFrom, T.gatherTo)) * (t > T.impact ? Math.exp(-(t - T.impact) / 0.4) : 1);
  const drop = span(t, T.release, T.release + 0.12) * (t < T.impact ? 1 : Math.exp(-(t - T.impact) / 0.25));
  out.lines = drop;
  const s = t - T.impact;
  // Nedslaget: ett bilde negativt, så hvitt-gull blits, så tusj i to farger mens tiden står
  out.invert = s >= 0 && s < 0.06 ? 1 : 0;
  out.flash = s >= 0.06 ? 0.55 * Math.exp(-(s - 0.06) / 0.07) : 0;
  if (out.flash < 0.004) out.flash = 0;
  out.duo = s >= 0 ? (s < 0.2 ? 1 : clamp01(1 - (s - 0.2) / 0.35)) : t >= T.hush ? 0.35 * span(t, T.hush, T.release) : 0;
  out.aberr = Math.max(drop * 0.6, s >= 0 ? Math.exp(-s / 0.3) : 0);
  return out;
}

/** Når formelen brytes `s` sekunder etter at knappen ble sluppet: alt trekker seg tilbake. */
export function breakFade(s: number): number {
  return 1 - smooth(s / BREAK_T);
}

/** Hvor monstre på avstand `d` fra nedslaget nås av bølgen (s etter nedslaget). Utenfor bølgen: når den er ferdig. */
export function waveReachTime(d: number): number {
  const T = ECLIPSE_T;
  const len = T.waveEnd - T.impact;
  const k = Math.min(1, d / ECLIPSE.waveRadius);
  // Omvendt av waveAt
  return len * (1 - Math.sqrt(1 - k));
}
