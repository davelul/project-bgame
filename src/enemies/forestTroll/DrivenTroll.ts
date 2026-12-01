/**
 * Skogstrollet slik det går rundt i spillet: samme kropp og fjærer som i
 * forhåndsvisningen (se ForestTroll), men posituren styres av reglene i
 * Troll: hvor fort det går, og hvor langt det er kommet i slaget.
 */
import { ForestTroll, idle, mix, slam, SLAM_AT, SLAM_END, TROLL_GAIT, walk, type TrollPose } from './ForestTroll';
import type { TrollModel } from './TrollModel';

/** Skrittene er lengre enn i forhåndsvisningen, og enda lengre når det jager, så det ikke tripper. */
const STRIDE = 1.5;
const STRIDE_RUN = 2.1;

export type TrollPhase = 'none' | 'windup' | 'recover';

export class DrivenTroll extends ForestTroll {
  /** Gangen: hvor mye det går (0–1) og hvor langt i skrittene det er (tid i gang-animasjonen). */
  walkK = 0;
  walkT = 0;
  /** Slaget: løfter nevene, eller står etter slaget. `phaseK` er hvor langt i fasen (0–1). */
  phase: TrollPhase = 'none';
  phaseK = 0;
  /** Hvor hardt det jager (0 = tusler, 1 = full fart): lengre steg og mer framoverlent. */
  hurry = 0;

  constructor(model: TrollModel, scale: number) {
    super(model, scale);
  }

  private get stride(): number {
    return STRIDE + (STRIDE_RUN - STRIDE) * this.hurry;
  }

  /** Farten (m/s i verden) trollet går med når gangen spilles i vanlig tempo. */
  get pace(): number {
    return (((TROLL_GAIT.front + TROLL_GAIT.back) * this.stride * TROLL_GAIT.freq) / TROLL_GAIT.stance) * this.scale;
  }

  setPhase(phase: TrollPhase): void {
    if (phase === this.phase) return;
    this.phase = phase;
    this.phaseK = 0;
    this.switched = true;
  }

  /** Hvilken fot som nettopp ble satt ned mens `walkT` gikk fra `before` til nå: −1 venstre, 1 høyre, 0 ingen. */
  stepped(before: number): -1 | 0 | 1 {
    const a = Math.floor(before * TROLL_GAIT.freq * 2);
    const b = Math.floor(this.walkT * TROLL_GAIT.freq * 2);
    if (a === b) return 0;
    return b % 2 === 0 ? -1 : 1;
  }

  protected target(): { pose: TrollPose; haste: number } {
    const time = this.time;
    if (this.phase === 'windup') return { pose: slam(Math.min(1, this.phaseK + 0.1) * SLAM_AT, time), haste: 2.3 };
    if (this.phase === 'recover') return { pose: slam(SLAM_AT + this.phaseK * (SLAM_END - SLAM_AT), time), haste: 2.3 };
    let pose = idle(time);
    if (this.walkK > 0.01) {
      const w = walk(this.walkT);
      w.lz *= this.stride;
      w.rz *= this.stride;
      // Lange steg krever lavere hofte, og det lener seg mer fram jo fortere det går
      w.py -= 0.035 + 0.035 * this.hurry;
      w.sx -= 0.14 * this.hurry;
      w.prx -= 0.06 * this.hurry;
      pose = mix(pose, w, Math.min(1, this.walkK));
    }
    return { pose, haste: 1 + 0.6 * this.hurry };
  }
}
