/**
 * Lydene for exp: et lite klokkespill når du tar en kule (tonen går opp når
 * du tar mange etter hverandre), og en fanfare når du går opp et nivå.
 * Tar du mange kuler i samme øyeblikk, blir det én lyd, ikke ti.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

/** En dur-pentaton skala oppover (Hz): det låter fint uansett hvor rekka stopper. */
const SCALE = [784, 880, 988, 1175, 1319, 1568, 1760, 1976, 2349, 2637, 3136];

export class ExpSounds {
  private combo = 0;
  private sinceLast = 9;
  private pending = 0;
  private pendingTier = 0;

  constructor(private readonly audio: AudioEngine) {}

  /** En kule er tatt (lyden spilles i `update`, høyst én per frame). */
  pickup(tier: number): void {
    this.pending++;
    this.pendingTier = Math.max(this.pendingTier, tier);
  }

  update(dt: number): void {
    this.sinceLast += dt;
    if (this.sinceLast > 0.6) this.combo = 0;
    if (this.pending === 0) return;
    // Ikke tettere enn ca. 25 i sekundet
    if (this.sinceLast < 0.04) return;
    const ctx = this.audio.ctx;
    const n = this.pending;
    const tier = this.pendingTier;
    this.pending = 0;
    this.pendingTier = 0;
    if (!ctx || !this.audio.ready) return;
    this.sinceLast = 0;
    this.combo = Math.min(SCALE.length - 1, this.combo + 1);
    const f = SCALE[this.combo]!;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    const g = Math.min(0.16, 0.09 + n * 0.01 + tier * 0.015);
    ping(ctx, out, t, 'sine', f, f, g, 0.22 + tier * 0.04);
    ping(ctx, out, t + 0.012, 'triangle', f * 2, f * 2, g * 0.25, 0.1);
    // Store kuler: en ekstra klang en kvint over
    if (tier >= 2) ping(ctx, out, t + 0.05, 'sine', f * 1.5, f * 1.5, g * 0.6, 0.35);
  }

  levelUp(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.01;
    // Glitrende sus oppover og en lys akkord som ringer ut
    noiseBurst(this.audio, out, t, 'bandpass', 1500, 7000, 3, 0.15, 0.5, 0.16, 'pink');
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      ping(ctx, out, t + i * 0.07, 'triangle', f, f, 0.12, 0.7);
      ping(ctx, out, t + i * 0.07, 'sine', f * 2, f * 2, 0.05, 0.5);
    });
    ping(ctx, out, t + 0.3, 'sine', 1568, 1568, 0.1, 1.3);
    ping(ctx, out, t + 0.3, 'sine', 2093, 2093, 0.07, 1.5);
  }
}
