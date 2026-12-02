/**
 * Regnestykkene bak kraftstøtet, uten grafikk og fysikkmotor, så de kan testes.
 */
import type { DamageElement } from '../fx/damageMath';
import { tune } from '../balance/tune';

export const BLAST = tune('spells', 'BLAST', {
  /** Fart på kulen (m/s). */
  speed: 34,
  /** Hvor langt kulen kan fly før den løser seg opp (m). */
  range: 70,
} as const);

/**
 * Et smell: hvor langt det når, hvor hardt det dytter og hvor mye vondt det
 * gjør. Kraftstøtet og ildkula bruker samme regnestykker med ulike tall.
 */
export interface Explosion {
  /** Radius på trykkbølgen (m). */
  radius: number;
  /** Fartsendring (m/s) for en ting rett ved treffet. */
  strength: number;
  /** Ekstra løft oppover. */
  lift: number;
  /** Skade på ting (tønner, kasser …) rett ved treffet. */
  damage: number;
  /** Hvor langt skaden når, i tillegg til tingens størrelse (m). */
  damageReach: number;
  /** Skade på magikeren selv rett ved treffet. */
  selfDamage: number;
  /** Hvor langt skaden på magikeren selv når (m). */
  selfReach: number;
  /** Elementet (fargen på skadetallene). Uten = ren kraft. */
  element?: DamageElement;
  /**
   * Stagger: monstre som treffes tar `bonus` (andel) mer skade fra alt i
   * `seconds` sekunder etterpå. Smellet som setter den får ikke bonusen selv.
   */
  stagger?: { bonus: number; seconds: number };
}

/** Stagger fra Force Blast: de som treffes vakler, og tar mer skade fra alt en liten stund. */
export const STAGGER = tune('spells', 'STAGGER', {
  /** Så mye mer skade tar de (andel). */
  bonus: 0.2,
  /** Hvor lenge det varer (s). */
  seconds: 3,
});

export const FORCE_EXPLOSION: Explosion = tune('spells', 'FORCE_EXPLOSION', {
  radius: 5.5,
  strength: 13,
  lift: 0.8,
  damage: 70,
  damageReach: 1.98,
  /** Force Blast skader ikke deg selv: med så stor radius ville du truffet deg selv hele tiden. */
  selfDamage: 0,
  selfReach: 2.52,
});

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Dytt (impuls) som gis til en ting med massen `mass` som står i `pos`, når
 * trykkbølgen smeller i `center`. Myk kurve: fullt dytt nær midten, null ved
 * kanten. Returnerer null hvis tingen er utenfor rekkevidde.
 */
export function blastImpulse(center: Vec3, pos: Vec3, mass: number, e: Pick<Explosion, 'radius' | 'strength' | 'lift'> = FORCE_EXPLOSION): Vec3 | null {
  const dx = pos.x - center.x;
  const dy = pos.y - center.y;
  const dz = pos.z - center.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist >= e.radius) return null;
  const falloff = 1 - dist / e.radius;
  const k = falloff * falloff * (3 - 2 * falloff); // smoothstep
  // Retning ut fra treffpunktet. Rett oppå: rett opp.
  let nx = 0;
  let ny = 1;
  let nz = 0;
  if (dist > 1e-4) {
    nx = dx / dist;
    ny = dy / dist;
    nz = dz / dist;
  }
  ny = Math.max(ny, 0) + e.lift;
  const len = Math.hypot(nx, ny, nz);
  const dv = e.strength * k; // fartsendring
  return { x: (nx / len) * dv * mass, y: (ny / len) * dv * mass, z: (nz / len) * dv * mass };
}

/** Enkel nedtelling for hvor ofte man kan skyte. */
export class Cooldown {
  private left = 0;
  constructor(private readonly duration: number) {}
  update(dt: number): void {
    this.left = Math.max(0, this.left - dt);
  }
  get ready(): boolean {
    return this.left <= 0;
  }
  /** Prøver å bruke den. Returnerer true hvis det gikk. */
  trigger(): boolean {
    if (this.left > 0) return false;
    this.left = this.duration;
    return true;
  }
}

/** Ildkula: tregere enn kraftstøtet, men smeller mye kraftigere. */
export const FIRE = tune('spells', 'FIRE', {
  /** Fart på kula (m/s), og hvor langt den kan fly (m). */
  speed: 26,
  range: 80,
} as const);

/** Ildkula må lades i hånden før den kan skytes. */
export const FIRE_CHARGE = tune('spells', 'FIRE_CHARGE', {
  /** Så lenge må knappen holdes før flammen er under kontroll (s). Slippes den før, slukner flammen. */
  time: 0.65,
  /** Så fort han går mens han lader (1 = vanlig fart). */
  slow: 0.8,
} as const);

export const FIRE_EXPLOSION: Explosion = tune('spells', 'FIRE_EXPLOSION', {
  element: 'fire',
  radius: 9,
  strength: 13,
  lift: 1.1,
  damage: 350,
  damageReach: 4.2,
  selfDamage: 22,
  selfReach: 3.8,
});

/**
 * Det ildkula gjør med hus, kasser og andre ting. Holdt for seg selv, så
 * verden ikke knuses mer selv om smellet mot monstre er blitt større.
 */
export const FIRE_PROPS = tune('spells', 'FIRE_PROPS', {
  /** Skade på ting rett ved treffet. */
  damage: 160,
  /** Hvor langt skaden på ting når, i tillegg til tingens størrelse (m). */
  damageReach: 4.2,
} as const);

/** Meteoren: faller fra himmelen dit du sikter. */
export const METEOR = tune('spells', 'METEOR', {
  /** Hvor langt unna du kan kalle den ned (m). */
  range: 90,
  /** Hvor lenge den faller (s). */
  fall: 1.7,
  /** Hvor høyt oppe den starter (m). */
  height: 55,
  /** Hvor langt til siden den starter (m), så den kommer på skrå. */
  side: 30,
  /** Størrelsen på steinen (m). */
  size: 1.5,
  /** Radius på kula som biter av alt der den treffer (m). */
  bite: 3,
  /** Ventetid mellom hver meteor (s). */
  cooldown: 6,
} as const);

export const METEOR_EXPLOSION: Explosion = tune('spells', 'METEOR_EXPLOSION', {
  element: 'fire',
  radius: 11,
  strength: 22,
  lift: 1.5,
  damage: 400,
  damageReach: 7,
  selfDamage: 80,
  selfReach: 9,
});

/**
 * Hvor meteoren er når `t` (0..1) av fallet er gått: fra `start` mot
 * `target`, fortere og fortere.
 */
export function meteorPath(start: Vec3, target: Vec3, t: number): Vec3 {
  const k = Math.pow(Math.min(1, Math.max(0, t)), 1.6);
  return { x: start.x + (target.x - start.x) * k, y: start.y + (target.y - start.y) * k, z: start.z + (target.z - start.z) * k };
}

/** Hvor hardt kameraet rister for et smell i avstand `dist` (0..1). */
export function shakeAt(dist: number, radius: number = METEOR_EXPLOSION.radius): number {
  return Math.max(0, Math.min(1, 1.15 - dist / (radius * 4)));
}
