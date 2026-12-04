/**
 * Root Spikes: koblingen mellom røttene (RootSpikes.ts), reglene
 * (rootSpikesMath.ts) og monstrene. Finner hvor monstrene står tettest,
 * varsler utbruddet der, og gjør skaden og holder dem fast når røttene bryter
 * opp.
 *
 * Listene her brukes om igjen for hvert utbrudd, så ingenting lages på nytt
 * mens spillet går.
 */
import type { Monsters } from '../enemies/Monsters';
import type { BlastModifiers, Swarm } from '../enemies/Swarm';
import type { RootSpikes } from './RootSpikes';
import { densestSpot, ROOT_SPIKES } from './rootSpikesMath';

export class RootSpikesCaster {
  /** Skaden, fastlåsingen og kritiske treff for utbruddet som er på vei. Settes av `cast`. */
  private damage = ROOT_SPIKES.damage;
  private root = ROOT_SPIKES.root;
  private mods: BlastModifiers | undefined;
  private readonly pts: number[] = [];
  private readonly ids: number[] = [];
  private readonly spot = { x: 0, z: 0 };

  constructor(
    private readonly fx: RootSpikes,
    private readonly swarm: Swarm,
    private readonly monsters: Monsters,
  ) {
    fx.onErupt = (x, _y, z, radius) => {
      this.swarm.spikes(x, z, radius, this.damage, this.root, 'physical', this.mods);
      this.monsters.spikes(x, z, radius, this.damage, this.root, 'physical', this.mods);
    };
  }

  /** Står det noe innen rekkevidde fra (`x`, `z`)? */
  inReach(x: number, z: number): boolean {
    if (this.swarm.countNear(x, z, ROOT_SPIKES.reach) > 0) return true;
    for (const m of this.monsters.list) {
      if (m.dead) continue;
      const c = m.centre();
      if (Math.hypot(c.x - x, c.z - z) - m.radius <= ROOT_SPIKES.reach) return true;
    }
    return false;
  }

  /**
   * Varsler et utbrudd der monstrene står tettest innen rekkevidde fra
   * magikeren i (`px`, `pz`). Området har `radius` meter, hvert monster i det
   * tar `damage` skade og holdes fast i `root` sekunder. Svarer med hvor mange
   * monstre som sto i området da det ble valgt (0: ingen innen rekkevidde).
   */
  cast(px: number, pz: number, radius: number, damage: number, root: number, mods?: BlastModifiers): number {
    const { pts, ids, spot } = this;
    pts.length = 0;
    ids.length = 0;
    this.swarm.gather(px, pz, ROOT_SPIKES.reach, pts, ids);
    for (const m of this.monsters.list) {
      if (m.dead) continue;
      const c = m.centre();
      if (Math.hypot(c.x - px, c.z - pz) - m.radius > ROOT_SPIKES.reach) continue;
      pts.push(c.x, c.z, m.radius);
      ids.push(-1);
    }
    const n = densestSpot(pts, ids.length, radius, px, pz, spot);
    if (n <= 0) return 0;
    this.damage = damage;
    this.root = root;
    this.mods = mods;
    this.fx.burst(spot.x, spot.z, radius, root);
    return n;
  }
}
