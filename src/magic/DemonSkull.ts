/**
 * Demon Skull: klokka og reglene (se demonSkullMath.ts). Tegner ingenting og
 * vet ingenting om monstrene: den som bruker klassen (spillet eller
 * forhåndsvisningen) gjør det som skal skje i hvert slag `tick` gir:
 *
 *   consume   offeret brenner opp nå (fjern det, og slipp sjelen løs)
 *   tear      sjelen har steget opp og skjærer riften
 *   roar      skallen er ute og brøler
 *   seek      skallen vil sprenge noe: finn et mål og kall `attack`
 *   detonate  smellet (gjør skaden rundt `target`)
 *   gone      den gamle skallen er brent bort
 *
 * Skallen er permanent. Ofrer du på nytt, brenner den gamle bort mens den nye
 * blir tilkalt.
 */
import { ATTACK_LEN, attackPose, blastInterval, DEMON_SKULL, DESPAWN_LEN, despawnPose, idlePose, restPose, RITUAL_LEN, ritualLook, SKULL_T, SUMMON_LEN, summonPose, turnTo, type SkullPose, type SkullTier } from './demonSkullMath';

export type SkullBeat = 'consume' | 'tear' | 'roar' | 'seek' | 'detonate' | 'gone';
export type SkullPhase = 'none' | 'ritual' | 'hover' | 'attack';

export class DemonSkull {
  phase: SkullPhase = 'none';
  /** Tid i fasen (s). */
  t = 0;
  /** Skallens egen klokke (duvingen). */
  clock = 0;
  /** Størrelsen på skallen som svever nå, og på den som er på vei. */
  tier: SkullTier = 'small';
  next: SkullTier = 'small';
  /** Tid til neste smell (s). */
  wait = 0;
  /** Den gamle skallen brenner bort: hvor langt den er kommet (s), −1 = ingen. */
  old = -1;
  /** Der offeret sto (på bakken). */
  readonly at = { x: 0, y: 0, z: 0 };
  /** Der skallen svever, og hvilken vei den vender. */
  readonly home = { x: 0, y: 0, z: 0 };
  yaw = 0;
  /** Det den sikter på (midten av monsteret) og hvor stort smellet blir (m). */
  readonly target = { x: 0, y: 0, z: 0 };
  radius = 0;
  /** Verdens tid går så fort akkurat nå (1 = vanlig). */
  timeScale = 1;
  private readonly beats: SkullBeat[] = [];
  private fresh = false;

  /** Finnes det en skalle (eller er en på vei)? */
  get active(): boolean {
    return this.phase !== 'none';
  }
  /** Midt i en ofring? */
  get busy(): boolean {
    return this.phase === 'ritual';
  }
  /** Svever skallen fritt (ferdig tilkalt)? */
  get out(): boolean {
    return this.phase === 'hover' || this.phase === 'attack';
  }
  /** Låser blikket på målet (0–1), til smellet. */
  get gaze(): number {
    if (this.phase !== 'attack') return 0;
    return Math.min(1, this.t / (SKULL_T.lock + SKULL_T.strike));
  }
  /** Sekunder siden smellet i dette angrepet (negativ før). */
  get sinceBlast(): number {
    return this.phase === 'attack' ? this.t - SKULL_T.lock - SKULL_T.strike : -1;
  }
  /** Hvor langt ut i tilkallingen vi er (s, i konseptets tid), −1 før riften. */
  get summonT(): number {
    return this.phase === 'ritual' && this.t >= SKULL_T.tear ? (this.t - SKULL_T.tear) * SKULL_T.summonSpeed : -1;
  }

  /**
   * Ofrer monsteret som står i (`x`, `y`, `z`) (bakken under det). Skallen
   * kommer ut over det, vendt mot (`px`, `pz`) (magikeren). Gir false midt i
   * en ofring.
   */
  sacrifice(x: number, y: number, z: number, tier: SkullTier, px: number, pz: number): boolean {
    if (this.phase === 'ritual') return false;
    // Den gamle skallen brenner bort mens den nye er på vei
    if (this.out) this.old = 0;
    this.phase = 'ritual';
    this.t = 0;
    this.next = tier;
    this.at.x = x;
    this.at.y = y;
    this.at.z = z;
    this.faceX = px;
    this.faceZ = pz;
    this.fresh = false;
    return true;
  }
  private faceX = 0;
  private faceZ = 0;

  /** Skallen går løs på det som står i (`x`, `y`, `z`). Smellet får `radius` meter. Gir false om den ikke svever fritt. */
  attack(x: number, y: number, z: number, radius: number): boolean {
    if (this.phase !== 'hover') return false;
    this.phase = 'attack';
    this.t = 0;
    this.radius = radius;
    this.aimAt(x, y, z);
    return true;
  }

  /** Målet har flyttet seg (før smellet følger blikket etter). */
  aimAt(x: number, y: number, z: number): void {
    this.target.x = x;
    this.target.y = y;
    this.target.z = z;
  }

  /**
   * Skallen følger magikeren, som står i (`px`, `py`, `pz`) og vender `facing`
   * (radianer rundt y, 0 = mot +z). Under tilkallingen står den over offeret.
   */
  follow(dt: number, px: number, py: number, pz: number, facing: number): void {
    const h = this.home;
    if (this.phase === 'ritual' && this.t >= SKULL_T.tear && !this.fresh) {
      // Riften åpner seg over offeret, og skallen kommer ut mot deg
      this.fresh = true;
      h.x = this.at.x;
      h.y = this.at.y + DEMON_SKULL.riftUp;
      h.z = this.at.z;
      this.yaw = Math.atan2(this.faceX - h.x, this.faceZ - h.z);
    }
    if (this.phase === 'ritual' || this.phase === 'none') return;
    const sin = Math.sin(facing);
    const cos = Math.cos(facing);
    // Høyre for magikeren (når han vender mot +z, er høyre −x)
    const sx = px - cos * DEMON_SKULL.hoverSide - sin * DEMON_SKULL.hoverBack;
    const sz = pz + sin * DEMON_SKULL.hoverSide - cos * DEMON_SKULL.hoverBack;
    const sy = py + DEMON_SKULL.hoverUp;
    const far = Math.hypot(sx - h.x, sy - h.y, sz - h.z);
    // Teleporterer du langt, er den der med en gang
    const k = far > 45 ? 1 : 1 - Math.exp(-DEMON_SKULL.follow * dt);
    h.x += (sx - h.x) * k;
    h.y += (sy - h.y) * k;
    h.z += (sz - h.z) * k;
    // Den vender samme vei som deg, men vridd inn mot deg så du ser ansiktet fra siden
    this.yaw += turnTo(this.yaw, facing + DEMON_SKULL.hoverTurn) * (1 - Math.exp(-2.4 * dt));
  }

  /**
   * Ett steg. `dt` er verdens tid, `real` ekte tid (ofringen går i ekte tid,
   * for den bremser selv verden), og `mul` er hva ventetiden er ganget med
   * (kort og fokus). Gir slagene som skjedde i steget.
   */
  tick(dt: number, real: number, mul = 1): SkullBeat[] {
    const beats = this.beats;
    beats.length = 0;
    this.timeScale = 1;
    this.clock += dt;
    if (this.old >= 0) {
      this.old += real * SKULL_T.despawnSpeed;
      if (this.old >= DESPAWN_LEN) {
        this.old = -1;
        beats.push('gone');
      }
    }
    if (this.phase === 'ritual') {
      const before = this.t;
      this.t += real;
      const roarAt = SKULL_T.tear + 1.5 / SKULL_T.summonSpeed;
      if (before < SKULL_T.consume && this.t >= SKULL_T.consume) beats.push('consume');
      if (before < SKULL_T.tear && this.t >= SKULL_T.tear) {
        beats.push('tear');
        this.tier = this.next;
        if (this.old >= 0) {
          this.old = -1;
          beats.push('gone');
        }
      }
      if (before < roarAt && this.t >= roarAt) beats.push('roar');
      this.timeScale = ritualLook(this.t).slow;
      if (this.t >= RITUAL_LEN) {
        this.phase = 'hover';
        this.t = 0;
        this.wait = DEMON_SKULL.firstBlast;
      }
    } else if (this.phase === 'hover') {
      this.t += dt;
      this.wait -= dt;
      if (this.wait <= 0) {
        beats.push('seek');
        this.wait = SKULL_T.retry;
      }
    } else if (this.phase === 'attack') {
      const at = SKULL_T.lock + SKULL_T.strike;
      const before = this.t;
      this.t += dt;
      if (before < at && this.t >= at) beats.push('detonate');
      if (this.t >= SKULL_T.lock + ATTACK_LEN) {
        this.phase = 'hover';
        this.t = 0;
        this.wait = Math.max(0, blastInterval(mul) - SKULL_T.lock - ATTACK_LEN);
      }
    }
    return beats;
  }

  /** Stillingen akkurat nå. */
  pose(): SkullPose {
    if (this.phase === 'ritual') {
      if (this.t >= SKULL_T.tear) return summonPose((this.t - SKULL_T.tear) * SKULL_T.summonSpeed, this.clock);
      if (this.old >= 0) return despawnPose(this.old, this.clock);
      const p = restPose();
      p.on = 0;
      return p;
    }
    if (this.phase === 'attack') {
      const h = this.home;
      const dx = this.target.x - h.x;
      const dz = this.target.z - h.z;
      const aim = turnTo(this.yaw, Math.atan2(dx, dz));
      const tilt = Math.atan2(h.y - this.target.y, Math.max(0.5, Math.hypot(dx, dz)));
      return attackPose(Math.max(0, this.t - SKULL_T.lock), this.clock, aim, Math.min(1.1, Math.max(-0.5, tilt)));
    }
    if (this.phase === 'hover') return idlePose(this.clock);
    const p = restPose();
    p.on = 0;
    return p;
  }

  /** Hvor mye fargene tappes ut av verden akkurat nå (0–1). */
  get drain(): number {
    return this.phase === 'ritual' ? ritualLook(this.t).drain : 0;
  }

  /** Skallen forsvinner uten videre (ny runde). */
  reset(): void {
    this.phase = 'none';
    this.t = 0;
    this.old = -1;
    this.wait = 0;
    this.timeScale = 1;
    this.beats.length = 0;
  }
}

export { SUMMON_LEN };
