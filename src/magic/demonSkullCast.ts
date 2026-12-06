/**
 * Demon Skull: koblingen mellom reglene (demonSkullMath.ts) og monstrene.
 * Finner monsteret du sikter på, ofrer det, velger hvem skallen sprenger, og
 * gjør skaden i smellet.
 *
 * Listene her brukes om igjen, så ingenting lages på nytt mens spillet går.
 */
import * as THREE from 'three';
import type { Monster } from '../enemies/Monster';
import type { Monsters } from '../enemies/Monsters';
import type { BlastModifiers, Swarm } from '../enemies/Swarm';
import type { Explosion } from './blast';
import { crowdedTarget, DEMON_SKULL, sacrificeTier, type SkullStats, type SkullTier } from './demonSkullMath';

/** Et monster formelen har pekt ut (et offer, eller den skallen skal sprenge). */
export interface SkullVictim {
  /** Nummeret i svermen, eller −1 om det er et av de store monstrene (`m`). */
  id: number;
  m: Monster | null;
  /** Midten av det, og hvor stort det er (m). */
  x: number;
  y: number;
  z: number;
  r: number;
  /** Hvor stort offer det er. */
  tier: SkullTier;
}

export function emptyVictim(): SkullVictim {
  return { id: -1, m: null, x: 0, y: 0, z: 0, r: 0.5, tier: 'small' };
}

interface Vec {
  x: number;
  y: number;
  z: number;
}

export class DemonSkullCaster {
  private readonly pts: number[] = [];
  private readonly ids: number[] = [];
  private readonly big: (Monster | null)[] = [];
  private readonly near = { along: 0, off: 0 };
  private readonly near2 = { along: 0, off: 0 };
  private readonly at = { x: 0, y: 0, z: 0, w: 0 };
  private readonly point = new THREE.Vector3();

  constructor(
    private readonly swarm: Swarm,
    private readonly monsters: Monsters,
  ) {}

  /**
   * Monsteret du sikter på: det som ligger nærmest siktelinja fra `from` langs
   * `dir`, høyst `range` meter ut. Skriver det i `out` og svarer true, eller
   * false om det ikke står noe der som kan ofres.
   */
  pick(from: Vec, dir: Vec, range: number, out: SkullVictim): boolean {
    const slack = DEMON_SKULL.slack;
    const i = this.swarm.pick(from, dir, range, slack, this.near);
    const m = this.monsters.pick(from, dir, range, slack, DEMON_SKULL.elites > 0, this.near2);
    const swarmScore = i >= 0 ? this.near.along + this.near.off * 8 : Infinity;
    const bigScore = m ? this.near2.along + this.near2.off * 8 : Infinity;
    if (i < 0 && !m) return false;
    if (m && bigScore <= swarmScore) {
      out.id = -1;
      out.m = m;
    } else {
      out.id = i;
      out.m = null;
    }
    return this.track(out);
  }

  /** Oppdaterer hvor `v` er nå. False om det er borte (dødt eller fjernet). */
  track(v: SkullVictim): boolean {
    if (v.m) {
      if (v.m.dead || !this.monsters.list.includes(v.m)) return false;
      const c = v.m.centre();
      v.x = c.x;
      v.y = c.y;
      v.z = c.z;
      v.r = v.m.radius;
      v.tier = sacrificeTier(v.m.kind, v.m.elite, (v.m as { size?: number }).size ?? 0);
      return true;
    }
    if (!this.swarm.where(v.id, this.at)) return false;
    v.x = this.at.x;
    v.y = this.at.y;
    v.z = this.at.z;
    v.r = this.at.w;
    v.tier = sacrificeTier(this.swarm.kindOf(v.id));
    return true;
  }

  /** Holder offeret fast mens seglet brenner seg inn. */
  hold(v: SkullVictim, seconds: number): void {
    if (v.m) v.m.rootT = Math.max(v.m.rootT, seconds);
    else this.swarm.hold(v.id, seconds);
  }

  /** Offeret brenner opp. False om det allerede er borte. */
  sacrifice(v: SkullVictim): boolean {
    return v.m ? this.monsters.sacrifice(v.m) : this.swarm.sacrifice(v.id);
  }

  /**
   * Velger hvem skallen (som svever i (`sx`, `sz`)) sprenger: monsteret med
   * flest andre innenfor `radius` meter, blant dem som står innen rekkevidde.
   * Skriver det i `out` og svarer true, eller false om ingen er nær nok.
   */
  seek(sx: number, sz: number, radius: number, out: SkullVictim): boolean {
    const { pts, ids, big } = this;
    pts.length = 0;
    ids.length = 0;
    big.length = 0;
    const reach = DEMON_SKULL.reach;
    this.swarm.gather(sx, sz, reach, pts, ids);
    for (let i = 0; i < ids.length; i++) big.push(null);
    for (const m of this.monsters.list) {
      if (m.dead) continue;
      const c = m.centre();
      if (Math.hypot(c.x - sx, c.z - sz) - m.radius > reach) continue;
      pts.push(c.x, c.z, m.radius);
      ids.push(-1);
      big.push(m);
    }
    const best = crowdedTarget(pts, ids.length, radius, sx, sz);
    if (best < 0) return false;
    out.id = ids[best]!;
    out.m = big[best]!;
    return this.track(out);
  }

  /**
   * Smellet: `v` (om det lever ennå) tar `stats.target` i skade, og alle andre
   * innenfor `radius` meter fra (`x`, `y`, `z`) tar `stats.splash`. Skaden er
   * ganget med `damageMul`. De små kastes utover.
   */
  detonate(v: SkullVictim, x: number, y: number, z: number, stats: SkullStats, radius: number, damageMul: number, mods?: BlastModifiers): void {
    const p = this.point.set(x, y, z);
    const push: Explosion = { radius: radius * 1.15, strength: DEMON_SKULL.knock, lift: 0.7, damage: 0, damageReach: 0, selfDamage: 0, selfReach: 0 };
    this.swarm.blast(p, push);
    // Målet tar resten av skaden sin først, så får alle i ringen (målet også) det samme
    const extra = Math.max(0, stats.target - stats.splash) * damageMul;
    if (v.m) this.monsters.strike(v.m, extra, 'demon', mods);
    else if (v.id >= 0) this.swarm.strike(v.id, x, z, radius + 2, extra, 0, 'demon', this.at, mods);
    this.swarm.spikes(x, z, radius, stats.splash * damageMul, 0, 'demon', mods);
    this.monsters.spikes(x, z, radius, stats.splash * damageMul, 0, 'demon', mods);
  }
}
