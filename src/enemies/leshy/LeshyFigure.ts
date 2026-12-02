import * as THREE from 'three';

import { LeshyBody, type LeshyAsset } from './LeshyModel';
import { LeshyRig } from './LeshyRig';
import { clamp01, idle, LESHY_CHANNELS, mix, run, RUN, speedOf, strideOf, walk, WALK, type Ch, type LeshyPose } from './leshyPoses';

/**
 * Leshy i bevegelse. Samme oppskrift som trollene: posituren er tall, og
 * kroppen følger dem gjennom fjærer. Hofte og føtter følger nøyaktig (ellers
 * sklir føttene), mens rygg, hode, skuldre og armer henger slakt etter, så
 * han får tyngde: armene pendler etter kroppen og geviret nikker etter hvert
 * nedslag.
 *
 * Skrittene følger farten han faktisk har (`move`), så føttene står i ro mot
 * bakken. Rundt gangfart går han, og opp mot løpsfart glir det over i
 * stormløpet.
 */

/** Farten gangen og løpet er laget for (m/s på modellen, før `scale`). */
export const LESHY_WALK_SPEED = speedOf(WALK);
export const LESHY_RUN_SPEED = speedOf(RUN);

/** Fjærene: [stivhet, demping, følger hele tiden]. Lavere tall = tyngre og tregere. */
function spring(ch: Ch): [number, number, boolean] {
  const c = ch[0];
  if (c === 'p' || c === 'l' || c === 'r') return [7, 1, false];
  if (c === 's') return [10, 0.7, true];
  if (c === 'h') return [7, 0.55, true];
  if (c === 'c') return [9, 0.6, true];
  if (c === 'a') return [8, 0.55, true];
  if (c === 'e') return [7, 0.5, true];
  return [6, 0.42, true];
}

export class LeshyFigure {
  /** Føttene i origo, og han ser mot −z som alt annet i spillet. */
  readonly group = new THREE.Group();
  readonly body: LeshyBody;
  readonly rig: LeshyRig;
  /** Hvor mye større enn modellen (3 m) han er. */
  readonly scale: number;
  /** Hvor mye han går (0–1), og hvor mye av gangen som er løp (0–1). */
  walkK = 0;
  hurry = 0;
  /** Hvor langt i skrittene han er: hele skritt, venstre fot settes ned på hvert hele tall. */
  stride = 0;
  /** Tiden han har levd (s), for pust og småbevegelser. */
  time = 0;
  /** Hver gang en fot settes ned: hvilken (−1 høyre, 1 venstre) og hvor hardt (0–1). */
  onStep?: (side: -1 | 1, weight: number) => void;
  private speed = 0;
  private val: Record<Ch, number> | null = null;
  private readonly vel = {} as Record<Ch, number>;
  private readonly out = {} as Record<Ch, number>;
  private settle = false;

  constructor(asset: LeshyAsset, scale = 1) {
    this.scale = scale;
    this.body = new LeshyBody(asset);
    this.rig = new LeshyRig(this.body);
    // Mixamo-figurer ser mot +z
    this.body.root.rotation.y = Math.PI;
    this.group.add(this.body.root);
    this.group.scale.setScalar(scale);
    this.group.name = 'leshy';
  }

  /** Hvor langt han kommer på ett helt skritt nå (m i verden). */
  get strideLength(): number {
    return (strideOf(WALK) + (strideOf(RUN) - strideOf(WALK)) * this.hurry) * this.scale;
  }

  /** Fortell hvor fort han beveger seg (m/s i verden). Skrittene og gangarten følger farten. */
  move(speed: number): void {
    this.speed = Math.max(0, speed);
  }

  /** Posituren han skal mot akkurat nå. */
  private target(): LeshyPose {
    let pose = idle(this.time);
    if (this.walkK > 0.002) {
      let gait = walk(this.stride);
      if (this.hurry > 0.002) gait = mix(gait, run(this.stride), this.hurry);
      pose = mix(pose, gait, this.walkK);
    }
    return pose;
  }

  /** Lar posituren følge målet gjennom fjærene (se `spring`). */
  private follow(target: LeshyPose, dt: number, haste: number): LeshyPose {
    if (!this.val) {
      this.val = {} as Record<Ch, number>;
      for (const k of LESHY_CHANNELS) {
        this.val[k] = spring(k)[2] ? target[k] : 0;
        this.vel[k] = 0;
        this.out[k] = target[k];
      }
    }
    const val = this.val;
    if (this.settle) {
      this.settle = false;
      for (const k of LESHY_CHANNELS) {
        if (spring(k)[2]) continue;
        val[k] = this.out[k] - target[k];
        this.vel[k] = 0;
      }
    }
    const steps = Math.max(1, Math.min(8, Math.ceil(dt / (1 / 120))));
    const h = dt / steps;
    const res = {} as LeshyPose;
    for (const k of LESHY_CHANNELS) {
      const [w0, zeta, soft] = spring(k);
      const w = soft ? w0 * haste : w0;
      const goal = soft ? target[k] : 0;
      let x = val[k];
      let v = this.vel[k];
      for (let n = 0; n < steps; n++) {
        v += (w * w * (goal - x) - 2 * zeta * w * v) * h;
        x += v * h;
      }
      val[k] = x;
      this.vel[k] = v;
      res[k] = this.out[k] = soft ? x : target[k] + x;
    }
    return res;
  }

  /** Posituren hopper (f.eks. når han settes ut): la den gli på plass i stedet. */
  snap(): void {
    this.settle = true;
  }

  update(dt: number): void {
    this.time += dt;
    const scale = this.scale;
    const walkSpeed = LESHY_WALK_SPEED * scale;
    const runSpeed = LESHY_RUN_SPEED * scale;
    // Gangarten glir etter farten: tungt i gang, og tungt å stanse
    const walkK = clamp01(this.speed / (walkSpeed * 0.55));
    const hurry = clamp01((this.speed - walkSpeed * 1.1) / (runSpeed * 0.92 - walkSpeed * 1.1));
    this.walkK += (walkK - this.walkK) * Math.min(1, dt * 3.2);
    this.hurry += (hurry - this.hurry) * Math.min(1, dt * 2.4);

    const before = this.stride;
    this.stride += (dt * this.speed) / this.strideLength;
    if (this.walkK > 0.3) {
      const a = Math.floor(before * 2);
      const b = Math.floor(this.stride * 2);
      if (a !== b) this.onStep?.(b % 2 === 0 ? 1 : -1, 0.55 + 0.45 * this.hurry);
    }

    const pose = this.follow(this.target(), dt, 1 + 0.7 * this.hurry);
    this.rig.apply(pose);
    // Krystallhjertet slår sakte, og fortere når han stormer
    const beat = Math.pow(Math.max(0, Math.sin(this.time * (1.7 + 2.2 * this.hurry))), 3);
    this.body.uniforms.glow.value = 1.05 + 0.5 * beat + 0.35 * this.hurry;
  }

  /** Der en fot står akkurat nå (verden). */
  footWorld(side: -1 | 1, out: THREE.Vector3): THREE.Vector3 {
    return this.body.bones[side === 1 ? 'LeftToeBase' : 'RightToeBase'].getWorldPosition(out);
  }

  dispose(): void {
    this.body.dispose();
  }
}
