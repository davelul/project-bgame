/**
 * Lyder for livet: et dunk og et lite magisk «knekk» når du blir skadet,
 * hjerteslag når livet er lavt, synkende klokker når du besvimer og en
 * lys tone når du våkner igjen.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class HealthSounds {
  constructor(private readonly audio: AudioEngine) {}

  private out(): { ctx: AudioContext; out: AudioNode; t: number } | null {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return null;
    return { ctx, out: this.audio.bus('sfx'), t: ctx.currentTime + 0.005 };
  }

  /** `amount` = hvor mye liv du mistet. */
  hurt(amount: number): void {
    const o = this.out();
    if (!o) return;
    const { ctx, out, t } = o;
    const k = Math.min(1, amount / 40);
    // Dunk i kroppen
    ping(ctx, out, t, 'sine', 130, 55, 0.35 + k * 0.35, 0.25);
    noiseBurst(this.audio, out, t, 'lowpass', 900, 200, 0.7, 0.003, 0.18, 0.25 + k * 0.3, 'brown');
    // Skurrende, synkende tone (to toner som slår mot hverandre)
    ping(ctx, out, t + 0.01, 'triangle', 620, 380, 0.07 + k * 0.05, 0.3);
    ping(ctx, out, t + 0.01, 'triangle', 660, 395, 0.06 + k * 0.05, 0.3);
  }

  /** Ett hjerteslag (to dunk). */
  heartbeat(strength: number): void {
    const o = this.out();
    if (!o) return;
    const { ctx, out, t } = o;
    const g = 0.12 + strength * 0.25;
    ping(ctx, out, t, 'sine', 62, 45, g, 0.16);
    ping(ctx, out, t + 0.18, 'sine', 56, 42, g * 0.7, 0.18);
  }

  /** Klokker som synker når magikeren besvimer. */
  faint(): void {
    const o = this.out();
    if (!o) return;
    const { ctx, out, t } = o;
    const notes = [784, 659, 523, 392, 330];
    notes.forEach((f, i) => {
      ping(ctx, out, t + i * 0.16, 'sine', f, f, 0.09, 1.1);
      ping(ctx, out, t + i * 0.16, 'sine', f * 2.01, f * 2.01, 0.025, 0.6);
    });
    noiseBurst(this.audio, out, t, 'bandpass', 1200, 250, 1.2, 0.3, 1.2, 0.12, 'pink');
    ping(ctx, out, t, 'sine', 90, 40, 0.4, 0.9);
  }

  /** Lys, stigende tone når du våkner ved startpunktet. */
  wake(): void {
    const o = this.out();
    if (!o) return;
    const { ctx, out, t } = o;
    [523, 659, 784, 1047].forEach((f, i) => {
      ping(ctx, out, t + i * 0.09, 'sine', f, f, 0.07, 0.9);
      ping(ctx, out, t + i * 0.09, 'triangle', f * 2, f * 2, 0.015, 0.4);
    });
    noiseBurst(this.audio, out, t, 'highpass', 5000, 0, 0.7, 0.2, 0.8, 0.04, 'white');
  }
}
