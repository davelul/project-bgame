/**
 * Demon Skull: reglene for demonskallen du tilkaller ved å ofre et monster
 * (se concept-art/spells/demon-skull.md). Rene regnestykker, så de kan testes
 * uten nettleser. Klokka og slagene står i DemonSkull.ts, tegningen i
 * DemonSkullFx.ts, og koblingen til monstrene i demonSkullCast.ts.
 *
 * Bestemt med Petter:
 * - Du ofrer et vanlig monster (aldri en sjef). Det brenner opp, og sjelen
 *   river opp en rift som skallen kommer ut av.
 * - Skallen er permanent når den først er tilkalt, og følger etter deg.
 * - Hvert 10. sekund sprenger den et monster, og alle rundt tar skade.
 *   Kort gjør pausen kortere.
 * - Størrelsen på offeret bestemmer styrken på smellene (skade og radius).
 */
import { tune } from '../balance/tune';

/** Hvor stort offeret var: bestemmer hvor sterk skallen blir. */
export type SkullTier = 'small' | 'medium' | 'large';

/** Styrken på skallen for én størrelse på offeret. */
export interface SkullStats {
  /** Skade på monsteret skallen sprenger. */
  target: number;
  /** Skade på alle andre innenfor smellet. */
  splash: number;
  /** Radius på smellet (m), før kort. */
  splashRadius: number;
  /** Hvor stor skallen er (bredden på hodeskallen uten horn, i meter). */
  skullSize: number;
}

export const DEMON_SKULL = tune('spells', 'DEMON_SKULL', {
  /** Så langt unna kan offeret stå (m). */
  range: 36,
  /** Så nær siktet må et monster være for å bli pekt ut (m, i tillegg til størrelsen på monsteret). */
  slack: 0.9,
  /** Tid mellom hvert smell (s), før kort. */
  interval: 10,
  /** Kortere enn dette blir pausen aldri, uansett hvor mange kort du tar (s). */
  minInterval: 4,
  /** Det første smellet kommer så lenge etter at skallen er ute av riften (s). */
  firstBlast: 2.5,
  /** Skallen ser etter mål så langt fra seg selv (m). */
  reach: 24,
  /** Kan elites ofres? 1 = ja, 0 = nei. Sjefer kan aldri ofres. */
  elites: 1,
  /** Så hardt dyttes monstrene rundt smellet (m/s). */
  knock: 7,
  /** Skallen svever så langt til høyre for deg (m). */
  hoverSide: 1.45,
  /** Skallen svever så høyt over bakken du står på (m). */
  hoverUp: 2.55,
  /** Skallen svever så langt bak deg (m). */
  hoverBack: 0.25,
  /** Så mye er skallen vridd inn mot deg mens den svever (radianer), så du ser ansiktet og ikke bakhodet. */
  hoverTurn: 0.95,
  /** Hvor fort skallen tar deg igjen når du løper (høyere = tettere på). */
  follow: 3.2,
  /** Riften åpner seg så høyt over offeret (m). */
  riftUp: 2.3,
  /** Et lite offer: slimklatter, edderkoppunger og små slim. */
  small: { target: 400, splash: 250, splashRadius: 4, skullSize: 0.42 } as SkullStats,
  /** Et middels offer: biller, edderkopper og store slim. */
  medium: { target: 550, splash: 350, splashRadius: 5, skullSize: 0.54 } as SkullStats,
  /** Et stort offer: troll, Leshy, Glutton og elites. */
  large: { target: 750, splash: 480, splashRadius: 6, skullSize: 0.7 } as SkullStats,
});

/** Tidslinja for ofringen og angrepet (sekunder). Dette er animasjon, ikke balanse. */
export const SKULL_T = {
  /** Offeret brenner opp til aske (fra klikket). */
  consume: 0.6,
  /** Sjelen har steget opp og skjærer riften. */
  tear: 1.0,
  /** Tilkallingen spilles så mye fortere enn i konseptet. */
  summonSpeed: 1.3,
  /** Skallen låser blikket på målet så lenge før den spenner seg. */
  lock: 0.4,
  /** Smellet kommer så langt ut i angrepet (etter låsingen). */
  strike: 0.42,
  /** Den gamle skallen brenner bort så mye fortere når du ofrer på nytt. */
  despawnSpeed: 2.2,
  /** Finner ikke skallen noe mål, ser den etter på nytt så ofte. */
  retry: 0.4,
} as const;

export const IDLE_CHATTER = 4.6;
export const ATTACK_LEN = 1.3;
export const SUMMON_LEN = 2.6;
export const DESPAWN_LEN = 2.4;

/** Hvor lenge hele ofringen varer, fra klikket til skallen svever fritt (s). */
export const RITUAL_LEN = SKULL_T.tear + SUMMON_LEN / SKULL_T.summonSpeed;

/**
 * Hvor stort et offer er. `kind` er typen monster (både de store monstrene og
 * svermen), `elite` om det er en elite, og `slimeSize` størrelsen på et slim
 * (0–2).
 */
export function sacrificeTier(kind: string, elite = false, slimeSize = 0): SkullTier {
  if (elite || kind === 'troll' || kind === 'leshy' || kind === 'glutton') return 'large';
  if (kind === 'beetle' || kind === 'spider' || kind === 'wolf' || (kind === 'slime' && slimeSize >= 2)) return 'medium';
  return 'small';
}

/** Tid mellom smellene (s) når ventetiden er ganget med `mul` (kort og fokus). */
export function blastInterval(mul: number): number {
  return Math.max(DEMON_SKULL.minInterval, DEMON_SKULL.interval * mul);
}

/** Flest monstre vi prøver som mål (er det flere, prøves annenhver, hver tredje osv.). */
const TRIES = 160;

/**
 * Velger hvem skallen sprenger: monsteret med flest andre innenfor `radius`
 * meter, så smellet tar flest mulig. `pts` er monstrene som en flat liste (x,
 * z og størrelse for hvert), og `n` er hvor mange det er. Står to likt, vinner
 * det som er nærmest skallen i (`sx`, `sz`). Svarer med plassen i lista, eller
 * −1 om lista er tom.
 */
export function crowdedTarget(pts: ArrayLike<number>, n: number, radius: number, sx: number, sz: number): number {
  let best = -1;
  let bestCount = 0;
  let bestDist = Infinity;
  const stride = Math.max(1, Math.ceil(n / TRIES));
  for (let i = 0; i < n; i += stride) {
    const x = pts[i * 3]!;
    const z = pts[i * 3 + 1]!;
    let count = 0;
    for (let j = 0; j < n; j++) {
      if (Math.hypot(pts[j * 3]! - x, pts[j * 3 + 1]! - z) - pts[j * 3 + 2]! <= radius) count++;
    }
    const dist = Math.hypot(x - sx, z - sz);
    if (count < bestCount || (count === bestCount && dist >= bestDist)) continue;
    best = i;
    bestCount = count;
    bestDist = dist;
  }
  return best;
}

/**
 * Hvor nær en siktelinje går et punkt. Linja starter i (`ox`, `oy`, `oz`) og
 * peker langs (`dx`, `dy`, `dz`) (lengde 1). Skriver hvor langt ut langs linja
 * punktet ligger i `out.along`, og hvor langt til siden i `out.off`. Punkter
 * bak starten eller lenger ute enn `max` gir false.
 */
export function nearRay(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, x: number, y: number, z: number, out: { along: number; off: number }): boolean {
  const px = x - ox;
  const py = y - oy;
  const pz = z - oz;
  const along = px * dx + py * dy + pz * dz;
  if (along < 0 || along > max) return false;
  out.along = along;
  out.off = Math.hypot(px - dx * along, py - dy * along, pz - dz * along);
  return true;
}

// --- Bevegelsene -------------------------------------------------------------

/**
 * Stillingen til skallen i ett øyeblikk. Flytting (`dx`, `dy`, `dz`) er i
 * skallens egne enheter (1 ≈ halve bredden på hodeskallen) ut fra der den
 * svever, og `dz` er rett frem. `jaw` er hvor åpen kjeven er (radianer), `drop`
 * hvor langt den henger under skallen, `eye` styrken på ilden i øynene, `crack`
 * hvor mye sprekkene gløder (0–1), `dissolve` hvor mye som er brent bort (0–1),
 * `rift` hvor åpen riften er (0–1), `clip` om skallen skal skjæres av i riften,
 * `roar` hvor langt brølet har nådd (0–1, 0 = ikke noe brøl), `ghost` etterbildet
 * av seglet (0–1), og `on` om skallen vises i det hele tatt.
 */
export interface SkullPose {
  dx: number;
  dy: number;
  dz: number;
  yaw: number;
  pitch: number;
  roll: number;
  jaw: number;
  drop: number;
  eye: number;
  crack: number;
  dissolve: number;
  rift: number;
  clip: number;
  roar: number;
  ghost: number;
  on: number;
}

const cl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t: number, a: number, b: number) => cl((t - a) / (b - a));
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const inOut = (x: number) => x * x * (3 - 2 * x);
const outBack = (x: number) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const BLENDED = ['dx', 'dy', 'dz', 'yaw', 'pitch', 'roll', 'jaw', 'drop', 'eye', 'crack'] as const;

export function restPose(): SkullPose {
  return { dx: 0, dy: 0, dz: 0, yaw: 0, pitch: 0, roll: 0, jaw: 0.07, drop: 0.06, eye: 1, crack: 0.12, dissolve: 0, rift: 0, clip: 0, roar: 0, ghost: 0, on: 1 };
}

/** Glir fra stillingen `a` til `b` (`k` 0–1). Det som bare er av eller på følger `b`. */
function blend(a: SkullPose, b: SkullPose, k: number): SkullPose {
  const o = { ...b };
  for (const key of BLENDED) o[key] = mix(a[key], b[key], k);
  return o;
}

/** Hover: sakte duving, hodet speider, kjeven henger etter og klaprer av og til. */
export function idlePose(t: number): SkullPose {
  const p = restPose();
  p.dy = 0.09 * Math.sin(t * 1.7) + 0.035 * Math.sin(t * 2.9 + 1);
  p.yaw = 0.42 * Math.sin(t * 0.62) + 0.1 * Math.sin(t * 1.31 + 0.4);
  p.pitch = 0.07 * Math.sin(t * 0.9 + 0.5);
  p.roll = 0.05 * Math.sin(t * 0.7 + 2);
  p.drop = 0.07 + 0.045 * Math.sin(t * 1.7 - 0.9);
  p.jaw = 0.07 + 0.04 * Math.sin(t * 1.7 - 1.3);
  const ch = t % IDLE_CHATTER;
  if (ch > 3.6 && ch < 4.25) {
    const k = (ch - 3.6) / 0.65;
    p.jaw += 0.28 * Math.abs(Math.sin(k * Math.PI * 4)) * (1 - k * 0.4);
  }
  p.eye = 0.95 + 0.12 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
  return p;
}

/**
 * Angrep: skallen snur seg mot målet (`aim` radianer til siden, `tilt` ned),
 * spenner seg, biter til (smellet kommer `SKULL_T.strike` ut), og kastes
 * tilbake med klaprende kjeve.
 */
export function attackPose(t: number, tIdle: number, aim: number, tilt = 0): SkullPose {
  const idle = idlePose(tIdle);
  const p = restPose();
  const a = outCubic(seg(t, 0, 0.36));
  const s = outCubic(seg(t, 0.38, 0.46));
  const r = Math.max(t - 0.46, 0);
  const rec = t > 0.46 ? 1 : 0;
  const turn = outBack(seg(t, 0, 0.24));
  p.yaw = aim * turn;
  p.pitch = tilt * Math.min(1, turn) - 0.26 * a * (1 - s) + 0.22 * s * Math.exp(-r * 5) - 0.1 * rec * Math.exp(-r * 3) * Math.sin(r * 12);
  p.dz = rec ? 0.55 * Math.exp(-r * 5) * Math.cos(r * 13) : -0.34 * a + 0.9 * s;
  p.dy = idle.dy * (1 - a) + 0.06 * a;
  p.roll = rec * 0.13 * Math.exp(-r * 4) * Math.sin(r * 17);
  p.jaw = rec ? 0.16 + 0.85 * Math.exp(-r * 6) + 0.3 * Math.exp(-r * 2.2) * Math.abs(Math.sin(r * 19)) : mix(mix(0.07, -0.03, a), 1.05, s);
  p.drop = rec ? 0.1 + 0.05 * Math.exp(-r * 4) : mix(mix(0.1, 0.02, a), 0.15, s);
  p.eye = rec ? 1 + 1.0 * Math.exp(-r * 4.5) : mix(1 - 0.5 * a, 2.0, s);
  p.crack = rec ? 0.12 + 0.88 * Math.exp(-r * 2.4) : a;
  const roar = t > 0.4 ? cl((t - 0.4) / 0.55, 0.001, 1) : 0;
  let o = blend(idle, p, seg(t, 0, 0.1));
  o = blend(o, idlePose(tIdle), inOut(seg(t, 0.95, ATTACK_LEN)));
  o.roar = roar;
  return o;
}

/** Tilkalling: en flenge i lufta, riften åpner seg, hornene kommer først, brølet, og riften klapper sammen. */
export function summonPose(t: number, tIdle: number): SkullPose {
  const p = restPose();
  p.rift = t < 0.35 ? 0.03 + 0.11 * seg(t, 0, 0.35) : t < 1.55 ? mix(0.14, 1, outCubic(seg(t, 0.35, 0.85))) : 1 - inOut(seg(t, 1.55, 2.0));
  const k = outCubic(seg(t, 0.55, 1.5));
  p.dz = -3.5 * (1 - k);
  p.pitch = 0.75 * (1 - outCubic(seg(t, 0.75, 1.65)));
  p.clip = t < 1.95 ? 1 : 0;
  const roar = Math.sin(Math.PI * seg(t, 1.45, 2.05));
  p.jaw = mix(-0.02, 1.1, Math.pow(roar, 0.6));
  p.drop = mix(0.03, 0.16, roar);
  p.eye = mix(0.55, 2.0, roar) + 0.4 * seg(t, 1.9, 2.3) * (1 - roar);
  p.crack = 1 - 0.88 * seg(t, 1.9, 2.5);
  p.roll = 0.05 * Math.sin(t * 9) * (1 - k);
  p.roar = t > 1.5 ? cl((t - 1.5) / 0.65, 0.001, 1) : 0;
  p.on = t > 0.5 ? 1 : 0;
  const o = blend(p, idlePose(tIdle), inOut(seg(t, 2.05, SUMMON_LEN)));
  o.rift = p.rift;
  o.clip = p.clip;
  o.roar = p.roar;
  o.on = p.on;
  return o;
}

/** Avskjed: en siste latter, ilden dør, skallen brenner bort fra hornene og ned, og seglet henger igjen et øyeblikk. */
export function despawnPose(t: number, tIdle: number): SkullPose {
  const idle = idlePose(tIdle);
  const p = restPose();
  p.yaw = idle.yaw * (1 - seg(t, 0, 0.5));
  p.pitch = -0.18 * Math.sin(Math.PI * seg(t, 0, 0.9));
  p.dy = idle.dy + 0.25 * inOut(seg(t, 0.6, 2.2));
  p.jaw = 0.1 + 0.34 * Math.abs(Math.sin(t * Math.PI * 6)) * (1 - seg(t, 0.55, 0.8)) + 0.4 * seg(t, 0.8, 1.4);
  p.drop = 0.1 + 1.9 * Math.pow(seg(t, 0.8, 1.8), 2);
  p.eye = (1 - 0.85 * seg(t, 0.45, 1.0)) * (0.75 + 0.25 * Math.sin(t * 40)) + 0.9 * Math.exp(-Math.pow((t - 1.08) / 0.06, 2));
  if (t > 1.25) p.eye = 0;
  p.crack = seg(t, 0.15, 0.9);
  p.dissolve = seg(t, 0.85, 2.05);
  p.ghost = seg(t, 1.25, 1.6) * (1 - seg(t, 1.95, DESPAWN_LEN));
  p.on = t < 2.1 ? 1 : 0;
  return blend(idle, p, seg(t, 0, 0.12));
}

/** Korteste vei fra vinkelen `from` til `to` (radianer, mellom −π og π). */
export function turnTo(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Skjermen under ofringen (`t` sekunder etter klikket, `summoned` = skallen
 * har brølt): hvor mye fargene tappes ut av verden (`drain` 0–1), og hvor mye
 * tiden bremses (`slow` 0–1, 1 = vanlig fart).
 */
export function ritualLook(t: number): { drain: number; slow: number } {
  const roarAt = SKULL_T.tear + 1.5 / SKULL_T.summonSpeed;
  const drain = inOut(seg(t, 0, 0.35)) * (1 - inOut(seg(t, roarAt - 0.1, roarAt + 0.5)));
  // Tiden henger et øyeblikk idet offeret brenner opp
  const dip = Math.exp(-Math.pow((t - SKULL_T.consume) / 0.16, 2));
  return { drain: drain * 0.85, slow: 1 - 0.7 * dip };
}
