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
 *   6.1      nedslag: planeten borer seg ned i bakken, og tiden stopper
 *   6.1–6.65 stillstand: verden står som en tusjtegning mens bakken sprekker
 *   6.65     smellet: sjokkbølgen farer ut over hele kartet, river ned
 *            trærne, knuser alt som kan knuses og tar med seg monstrene
 *   8.6–10.6 sola kommer tilbake, han daler ned igjen
 *
 * Knappen holdes for å kanalisere fram til planeten er samlet (`hold`).
 * Slippes den før, brytes formelen (`breakLook` osv.).
 */
import { tune } from '../balance/tune';

export const ECLIPSE = tune('spells', 'ECLIPSE', {
  /** Så langt foran deg planeten slippes ned (m): nærmest og lengst unna. */
  nearest: 30,
  farthest: 48,
  /** Så høyt over bakken planeten samles (m). */
  height: 30,
  /** Planeten: størrelsen den starter og ender med (radius, m). */
  startRadius: 1.4,
  endRadius: 7.5,
  /** Trær og steiner rives opp så langt unna magikeren (m). */
  gatherRadius: 34,
  /** Så mange trær fra skogen som kan rives opp (de er borte resten av runden). */
  maxTrees: 14,
  /** Så langt ut sjokkbølgen farer (m): hele kartet, uansett hvor planeten treffer. */
  waveRadius: 340,
  /** Løvet på trærne suges opp i planeten så langt unna magikeren (m), så himmelen er fri. */
  leafRadius: 62,
  /** Løse ting slenges av gårde med denne farten når bølgen når dem (m/s). */
  wavePush: 26,
  /** Så stor del av livet en sjef mister i nedslaget. */
  bossShare: 0.15,
  /** Ventetid hvis du slipper knappen før planeten er samlet (s). */
  breakCooldown: 12,
  /** Krateret der planeten treffer (m). */
  craterRadius: 12,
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
  /** Stillstanden etter treffet varer hit; da smeller det, og sjokkbølgen farer ut. */
  burst: 6.65,
  waveEnd: 9.7,
  clearFrom: 8.6,
  clearTo: 10.6,
  landFrom: 9.2,
  end: 11,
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
  return outQuad(span(t, T.burst, T.waveEnd));
}

/** Hvor mye kameraet rister (0–1). */
export function eclipseShake(t: number): number {
  const T = ECLIPSE_T;
  if (t < T.gatherFrom) return 0.03 * span(t, 0.2, T.rise);
  if (t < T.hush) return 0.04 + 0.14 * span(t, T.gatherFrom, T.gatherTo);
  if (t < T.release) return 0;
  if (t < T.impact) return 0.12 + 0.3 * span(t, T.release, T.impact);
  // Treffet er ett hardt rykk, så dirrer bakken svakt i stillstanden før alt ryker
  if (t < T.burst) return Math.max(0.1, 0.8 * Math.exp(-(t - T.impact) / 0.06));
  return Math.exp(-(t - T.burst) / 1.1);
}

/** Hvor fort verden går (1 = vanlig): pusten holdes før slippet, tiden står stille i nedslaget, og smellet ruller ut i sakte film. */
export function eclipseTimeScale(t: number): number {
  const T = ECLIPSE_T;
  if (t < T.hush - 0.1) return 1;
  if (t < T.release) return 1 - 0.7 * span(t, T.hush - 0.1, T.hush + 0.05);
  if (t < T.impact) return 0.3 + 0.7 * span(t, T.release, T.release + 0.3);
  if (t < T.burst) return 0.02;
  return 0.3 + 0.7 * smooth((t - T.burst) / 1.1);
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
  // Smellet: kameraet kastes bakover
  out.back += t >= T.burst ? 2.2 * Math.exp(-(t - T.burst) / 0.7) : 0;
  const punch = t >= T.burst ? 16 * Math.exp(-(t - T.burst) / 0.3) : 0;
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
  /** Sjokkbølgen over skjermen: hvor langt ringen er kommet (skjermhøyder) og hvor sterkt den bøyer bildet. */
  shock: number;
  shockAmount: number;
}

export function eclipseScreen(t: number, out: EclipseScreen): EclipseScreen {
  const T = ECLIPSE_T;
  const a = eclipseAmount(t);
  out.sun = a;
  out.lens = a * (0.55 + 0.45 * span(t, T.gatherFrom, T.gatherTo)) * (t > T.burst ? Math.exp(-(t - T.burst) / 0.4) : 1);
  const s = t - T.impact;
  const b = t - T.burst;
  const drop = span(t, T.release, T.release + 0.12) * (s < 0 ? 1 : Math.exp(-s / 0.1));
  // Fartsstrekene kommer tilbake i smellet, og peker da ut fra nedslaget
  out.lines = Math.max(drop, b >= 0 ? 0.9 * Math.exp(-b / 0.5) : 0);
  // Treffet: ett bilde negativt, så står verden som tusj i to farger. Smellet: ett
  // negativt bilde til, en hvit-gull blits, og fargene kommer tilbake
  out.invert = (s >= 0 && s < 0.07) || (b >= 0 && b < 0.05) ? 1 : 0;
  out.flash = b >= 0.05 ? 0.85 * Math.exp(-(b - 0.05) / 0.16) : s >= 0.07 && b < 0 ? 0.12 * Math.exp(-(s - 0.07) / 0.1) : 0;
  if (out.flash < 0.004) out.flash = 0;
  out.duo = b >= 0 ? clamp01(1 - b / 0.5) : s >= 0 ? 1 : t >= T.hush ? 0.35 * span(t, T.hush, T.release) : 0;
  out.aberr = Math.max(drop * 0.6, b >= 0 ? Math.exp(-b / 0.5) : s >= 0 ? 0.45 : 0);
  out.shock = b >= 0 ? b * 1.9 : 0;
  out.shockAmount = b >= 0 ? Math.exp(-b / 0.55) * (1 - smooth(b / 1.6)) : 0;
  return out;
}

/** Når formelen brytes `s` sekunder etter at knappen ble sluppet: alt trekker seg tilbake. */
export function breakFade(s: number): number {
  return 1 - smooth(s / BREAK_T);
}

/** Når noe på avstand `d` fra nedslaget nås av bølgen (s etter smellet). Utenfor bølgen: når den er ferdig. */
export function waveReachTime(d: number): number {
  const T = ECLIPSE_T;
  const len = T.waveEnd - T.burst;
  const k = Math.min(1, d / ECLIPSE.waveRadius);
  // Omvendt av waveAt
  return len * (1 - Math.sqrt(1 - k));
}
