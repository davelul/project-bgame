/**
 * Chain Spark: koblingen mellom lynet (ChainSpark.ts), reglene
 * (chainSparkMath.ts) og monstrene. Finner hvem som står nær nok, velger
 * kjeden, og gjør skaden når lynet når hvert monster.
 *
 * Listene her brukes om igjen for hvert lyn, så ingenting lages på nytt mens
 * spillet går.
 */
import type { Monster } from '../enemies/Monster';
import type { Monsters } from '../enemies/Monsters';
import type { BlastModifiers, Swarm } from '../enemies/Swarm';
import type { ChainSpark } from './ChainSpark';
import { CHAIN_SPARK, pickChain } from './chainSparkMath';

/** Lenger unna magikeren enn dette leter vi ikke etter mål (m), uansett hvor mange hopp lynet har. */
const SEARCH = 45;

export class ChainSparkCaster {
  /** Skaden på hvert monster, og kritiske treff og ekstra skade mot sjefer. Settes av `cast`. */
  private damage = CHAIN_SPARK.damage;
  private mods: BlastModifiers | undefined;
  private readonly pts: number[] = [];
  private readonly ids: number[] = [];
  private readonly refs: (Monster | null)[] = [];
  private readonly picked: number[] = [];
  private readonly chainIds: number[] = [];
  private readonly chainRefs: (Monster | null)[] = [];

  constructor(
    private readonly fx: ChainSpark,
    private readonly swarm: Swarm,
    private readonly monsters: Monsters,
  ) {
    fx.onStrike = (id, ref, fromX, fromZ, at) => {
      if (ref) {
        const m = ref as Monster;
        if (!this.monsters.strike(m, this.damage, 'lightning', this.mods)) return false;
        const c = m.centre();
        at.set(c.x, c.y, c.z, m.radius);
        return true;
      }
      // Sverm-monsteret må fortsatt stå omtrent der lynet siktet
      return this.swarm.strike(id, fromX, fromZ, Math.max(CHAIN_SPARK.reach, CHAIN_SPARK.jump) + 6, this.damage, CHAIN_SPARK.knock, 'lightning', at, this.mods);
    };
  }

  /** Står det noe innen rekkevidde for det første slaget fra (`x`, `z`)? */
  inReach(x: number, z: number): boolean {
    if (this.swarm.countNear(x, z, CHAIN_SPARK.reach) > 0) return true;
    for (const m of this.monsters.list) {
      if (m.dead) continue;
      const c = m.centre();
      if (Math.hypot(c.x - x, c.z - z) - m.radius <= CHAIN_SPARK.reach) return true;
    }
    return false;
  }

  /**
   * Slår et lyn fra (`ox`, `oy`, `oz`) (tuppen av staven) til det nærmeste
   * monsteret og videre med `jumps` hopp. Hvert treff gjør `damage` skade.
   * Svarer med hvor mange monstre kjeden går gjennom (0: ingen innen rekkevidde).
   */
  cast(ox: number, oy: number, oz: number, jumps: number, damage: number, mods?: BlastModifiers): number {
    const { pts, ids, refs, picked, chainIds, chainRefs } = this;
    pts.length = 0;
    ids.length = 0;
    refs.length = 0;
    const hits = 1 + Math.max(0, jumps);
    const search = Math.min(SEARCH, CHAIN_SPARK.reach + CHAIN_SPARK.jump * jumps + 2);
    this.swarm.gather(ox, oz, search, pts, ids);
    while (refs.length < ids.length) refs.push(null);
    for (const m of this.monsters.list) {
      if (m.dead) continue;
      const c = m.centre();
      if (Math.hypot(c.x - ox, c.z - oz) - m.radius > search) continue;
      pts.push(c.x, c.z, m.radius);
      ids.push(-1);
      refs.push(m);
    }
    const n = pickChain(ox, oz, pts, ids.length, CHAIN_SPARK.reach, CHAIN_SPARK.jump, hits, picked);
    if (n <= 0) {
      refs.length = 0;
      return 0;
    }
    chainIds.length = 0;
    chainRefs.length = 0;
    for (const k of picked) {
      chainIds.push(ids[k]!);
      chainRefs.push(refs[k] ?? null);
    }
    this.damage = damage;
    this.mods = mods;
    this.fx.fire(ox, oy, oz, n, chainIds, chainRefs);
    // Ikke hold på monstre lenger enn lynet varer
    refs.length = 0;
    chainRefs.length = 0;
    return n;
  }
}
