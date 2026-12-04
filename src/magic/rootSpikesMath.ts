/**
 * Root Spikes: reglene for røttene som skyter opp av bakken under den tetteste
 * flokken. Rene regnestykker, så de kan testes uten nettleser. Tegningen står
 * i RootSpikes.ts, og koblingen til monstrene i rootSpikesCast.ts.
 *
 * Bestemt med Petter: passiv formel. Med jevne mellomrom bryter røtter opp
 * der monstrene står tettest, skader alle i området og holder dem fast en
 * liten stund. Hvor ofte står som ventetiden til formelen i spells.ts.
 */
import { tune } from '../balance/tune';

export const ROOT_SPIKES = tune('spells', 'ROOT_SPIKES', {
  /** Skade på hvert monster i området. */
  damage: 90,
  /** Radius på området røttene bryter opp i (m), før kort. */
  radius: 2.5,
  /** Så lenge holdes monstrene fast (s). Sjefer holdes ikke fast. */
  root: 1,
  /** Så langt fra magikeren kan flokken stå (m). */
  reach: 16,
  /** Tid fra bakken begynner å lyse til røttene bryter opp (s). */
  warn: 0.3,
  /** Hvor mange store røtter som bryter opp i et område med vanlig radius. */
  spikes: 12,
  /** Hvor høye de største røttene blir (m). */
  height: 2.6,
});

/** Flest steder vi prøver som midtpunkt (er det flere monstre enn dette, prøves annenhver, hver tredje osv.). */
const TRIES = 160;

/**
 * Finner stedet der monstrene står tettest. `pts` er monstrene som en flat
 * liste (x, z og størrelse for hvert), og `n` er hvor mange det er. Hvert
 * monster prøves som midtpunkt: vi teller hvor mange som rekkes innen `radius`
 * meter (målt til kanten av monsteret). Stedet med flest vinner, og står to
 * likt, vinner det som er nærmest (`px`, `pz`) (magikeren). Midten av de som
 * rekkes skrives i `out`, og svaret er hvor mange det var (0: ingen monstre).
 */
export function densestSpot(pts: ArrayLike<number>, n: number, radius: number, px: number, pz: number, out: { x: number; z: number }): number {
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
    const dist = Math.hypot(x - px, z - pz);
    if (count < bestCount || (count === bestCount && dist >= bestDist)) continue;
    best = i;
    bestCount = count;
    bestDist = dist;
  }
  if (best < 0) return 0;
  // Midten av flokken, så røttene treffer flest mulig
  const bx = pts[best * 3]!;
  const bz = pts[best * 3 + 1]!;
  let sx = 0;
  let sz = 0;
  let m = 0;
  for (let j = 0; j < n; j++) {
    if (Math.hypot(pts[j * 3]! - bx, pts[j * 3 + 1]! - bz) - pts[j * 3 + 2]! > radius) continue;
    sx += pts[j * 3]!;
    sz += pts[j * 3 + 1]!;
    m++;
  }
  out.x = sx / m;
  out.z = sz / m;
  return bestCount;
}

/** Hvor mange store røtter et område med denne radiusen får (større område, flere røtter). */
export function spikeCount(radius: number): number {
  const k = radius / ROOT_SPIKES.radius;
  return Math.max(4, Math.round(ROOT_SPIKES.spikes * k * k));
}
