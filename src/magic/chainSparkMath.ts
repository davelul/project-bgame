/**
 * Chain Spark: reglene for lynet som hopper fra monster til monster. Rene
 * regnestykker, så de kan testes uten nettleser. Tegningen står i
 * ChainSpark.ts, og koblingen til monstrene i chainSparkCast.ts.
 *
 * Bestemt med Petter: passiv formel. Med jevne mellomrom slår et lyn ut fra
 * staven til nærmeste monster og hopper videre til de nærmeste etter tur.
 * Hvor ofte står som ventetiden til formelen i spells.ts.
 */
import { tune } from '../balance/tune';

export const CHAIN_SPARK = tune('spells', 'CHAIN_SPARK', {
  /** Skade på hvert monster lynet treffer. */
  damage: 60,
  /** Hvor mange ganger lynet hopper videre etter det første treffet, før kort. */
  jumps: 4,
  /** Flest hopp, uansett kort. */
  maxJumps: 9,
  /** Så langt fra magikeren kan det første monsteret stå (m). */
  reach: 14,
  /** Så langt kan lynet hoppe fra ett monster til det neste (m). */
  jump: 7,
  /** Tid mellom hvert hopp (s), så en ser lynet løpe bortover flokken. */
  hop: 0.07,
  /** Dytt bort fra der lynet kom fra når det treffer (m/s). */
  knock: 1.6,
});

/** Hvor mange hopp lynet har, med `extra` fra kortene. */
export function sparkJumps(extra: number): number {
  return Math.max(0, Math.min(CHAIN_SPARK.maxJumps, Math.round(CHAIN_SPARK.jumps + extra)));
}

/**
 * Velger hvem lynet treffer, i rekkefølge. `pts` er målene som en flat liste
 * (x, z, radius for hvert), og `n` er hvor mange mål det er. Lynet starter i
 * (`sx`, `sz`): først det nærmeste målet innen `reach` meter, så det nærmeste
 * ubrukte innen `jump` meter fra det forrige, til det har truffet `maxHits`
 * eller ingen står nær nok. Avstand måles til kanten av monsteret, så store
 * monstre er lettere å nå. Skriver numrene til målene i `out` og svarer med
 * hvor mange det ble.
 */
export function pickChain(sx: number, sz: number, pts: ArrayLike<number>, n: number, reach: number, jump: number, maxHits: number, out: number[]): number {
  out.length = 0;
  let x = sx;
  let z = sz;
  let limit = reach;
  while (out.length < maxHits) {
    let best = -1;
    let bestD = limit;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(pts[i * 3]! - x, pts[i * 3 + 1]! - z) - pts[i * 3 + 2]!;
      // Jevnt løp: det første i listen vinner, så samme flokk gir samme kjede
      if (d > bestD || (d === bestD && best >= 0) || out.includes(i)) continue;
      best = i;
      bestD = d;
    }
    if (best < 0) break;
    out.push(best);
    x = pts[best * 3]!;
    z = pts[best * 3 + 1]!;
    limit = jump;
  }
  return out.length;
}
