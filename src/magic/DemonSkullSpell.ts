/**
 * Demon Skull satt sammen: klokka (DemonSkull.ts), det du ser
 * (DemonSkullFx.ts), monstrene (demonSkullCast.ts) og lydene. Spillet og
 * forhåndsvisningen bruker begge denne, så formelen er den samme begge steder:
 *
 *   aim     mens formelen er valgt: seglet lyser over monsteret du sikter på
 *   cast    klikk: monsteret ofres, og skallen kommer ut av riften over det
 *   update  hver ramme: skallen følger deg, velger mål og sprenger dem
 *   died    hver gang et monster dør (sjelene fra smellet flyr til skallen)
 */
import * as THREE from 'three';
import type { DemonSkullSounds } from '../audio/DemonSkullSounds';
import type { Monsters } from '../enemies/Monsters';
import type { BlastModifiers, Swarm } from '../enemies/Swarm';
import { DemonSkull } from './DemonSkull';
import { DemonSkullCaster, emptyVictim } from './demonSkullCast';
import { DemonSkullFx } from './DemonSkullFx';
import { DEMON_SKULL } from './demonSkullMath';

/** Det formelen trenger fra den som eier den. */
export interface DemonSkullHost {
  groundAt(x: number, z: number): number;
  /** Skaden, radien på smellet og ventetiden ganges med dette (kort og talenter). */
  damageMul(): number;
  areaMul(): number;
  cooldownMul(): number;
  /** Kritiske treff og ekstra skade på sjefer. */
  mods(): BlastModifiers | undefined;
  /** Rister kameraet (0–1) for noe som skjer i (`x`, `z`). */
  shake(amount: number, x: number, z: number): void;
}

/** Så mange sjeler flyr høyst til skallen etter ett smell. */
const MAX_SOULS = 12;

export class DemonSkullSpell {
  readonly skull = new DemonSkull();
  readonly fx: DemonSkullFx;
  readonly caster: DemonSkullCaster;
  /** Monsteret du sikter på akkurat nå (om `aiming`). */
  readonly aimed = emptyVictim();
  aiming = false;
  private readonly victim = emptyVictim();
  private readonly target = emptyVictim();
  private collecting = false;
  private souls = 0;
  private radius = 4;

  constructor(
    swarm: Swarm,
    monsters: Monsters,
    private readonly sounds: DemonSkullSounds | null,
    private readonly host: DemonSkullHost,
  ) {
    this.caster = new DemonSkullCaster(swarm, monsters);
    this.fx = new DemonSkullFx((x, z) => host.groundAt(x, z));
    this.fx.onGulp = () => this.sounds?.gulp(this.fx.mouth.x, this.fx.mouth.y, this.fx.mouth.z);
  }

  /** Verdens tid går så fort akkurat nå (ofringen bremser den et øyeblikk). */
  get timeScale(): number {
    return this.skull.timeScale;
  }

  /**
   * Formelen er valgt og klar: finner monsteret under siktet (linja fra `from`
   * langs `dir`) og lyser det opp. Svarer om det står noe der som kan ofres.
   */
  aim(from: THREE.Vector3, dir: THREE.Vector3): boolean {
    this.aiming = !this.skull.busy && this.caster.pick(from, dir, DEMON_SKULL.range, this.aimed);
    this.fx.mark(this.aiming ? this.aimed : null, this.aimed.r);
    return this.aiming;
  }

  /** Formelen er ikke valgt (eller ikke klar): seglet slukner. */
  lower(): void {
    if (!this.aiming) return;
    this.aiming = false;
    this.fx.mark(null);
  }

  /**
   * Ofrer monsteret du sikter på. Skallen kommer ut vendt mot (`px`, `pz`)
   * (magikeren). Gir false om det ikke er noe å ofre.
   */
  cast(px: number, pz: number): boolean {
    if (!this.aiming || this.skull.busy) return false;
    const v = this.victim;
    Object.assign(v, this.aimed);
    if (!this.caster.track(v)) return false;
    const ground = this.host.groundAt(v.x, v.z);
    if (this.skull.out) this.sounds?.vanish(this.skull.home.x, this.skull.home.y, this.skull.home.z);
    if (!this.skull.sacrifice(v.x, ground, v.z, v.tier, px, pz)) return false;
    this.caster.hold(v, 4);
    this.fx.begin(v.x, v.y, v.z, v.r);
    this.sounds?.brand(v.x, v.y, v.z);
    this.aiming = false;
    this.fx.mark(null);
    return true;
  }

  /** Et monster døde i (`x`, `y`, `z`). Var det i et smell fra skallen, flyr sjelen til den. */
  died(x: number, y: number, z: number): void {
    if (!this.collecting || this.souls >= MAX_SOULS) return;
    this.souls++;
    this.fx.harvest(x, y, z);
  }

  /**
   * Hver ramme. `dt` er verdens tid og `real` ekte tid. Magikeren står i
   * (`px`, `py`, `pz`) og vender `facing` (radianer rundt y). `playing` er
   * false når spillet står stille (da skjer ingenting, men alt tegnes).
   */
  update(dt: number, real: number, playing: boolean, px: number, py: number, pz: number, facing: number, camera: THREE.Camera): void {
    const skull = this.skull;
    const fx = this.fx;
    if (playing) {
      skull.follow(dt, px, py, pz, facing);
      const stats = DEMON_SKULL[skull.tier];
      for (const beat of skull.tick(dt, real, this.host.cooldownMul())) {
        if (beat === 'consume') {
          const v = this.victim;
          this.caster.track(v);
          this.caster.sacrifice(v);
          fx.consume(v.x, v.y, v.z, v.r);
          this.sounds?.consume(v.x, v.y, v.z);
        } else if (beat === 'tear') {
          this.sounds?.tear(skull.at.x, skull.at.y + DEMON_SKULL.riftUp, skull.at.z);
        } else if (beat === 'roar') {
          fx.roar();
          const size = DEMON_SKULL[skull.tier].skullSize;
          this.sounds?.roar(skull.home.x, skull.home.y, skull.home.z, size);
          this.host.shake(0.25 + 0.3 * size, skull.home.x, skull.home.z);
        } else if (beat === 'seek') {
          this.radius = stats.splashRadius * this.host.areaMul();
          const t = this.target;
          if (this.caster.seek(skull.home.x, skull.home.z, this.radius, t) && skull.attack(t.x, t.y, t.z, this.radius)) this.sounds?.gaze(t.x, t.y, t.z);
        } else if (beat === 'detonate') {
          const t = skull.target;
          this.collecting = true;
          this.souls = 0;
          this.caster.detonate(this.target, t.x, t.y, t.z, stats, this.radius, this.host.damageMul(), this.host.mods());
          this.collecting = false;
          fx.blast(t.x, t.y, t.z, this.radius);
          this.sounds?.blast(t.x, t.y, t.z, stats.skullSize);
          this.host.shake(0.3 + 0.07 * this.radius, t.x, t.z);
        }
      }
      // Blikket følger målet til det smeller
      if (skull.phase === 'attack' && skull.sinceBlast < 0 && this.caster.track(this.target)) skull.aimAt(this.target.x, this.target.y, this.target.z);
    }
    // Ofringen går i ekte tid (den bremser selv verden), så det gjør det du ser av den også
    fx.update(playing ? (skull.busy ? real : dt) : 0, skull, skull.pose(), camera);
  }

  /** Rydder bort alt (ny runde). */
  reset(): void {
    this.skull.reset();
    this.fx.reset();
    this.aiming = false;
    this.collecting = false;
  }
}
