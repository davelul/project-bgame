/**
 * Lyder for slim: et lite «blupp» når det hopper, et klask når det lander,
 * et pip når det blir truffet, og et stort, vått splatt når det sprekker.
 * Små slim har lysere stemme enn store.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class SlimeSounds {
  constructor(private readonly audio: AudioEngine) {}

  private at(x: number, y: number, z: number, ref = 3, max = 50): { ctx: AudioContext; out: PannerNode; t: number } | null {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return null;
    const out = this.audio.panner(x, y, z, ref, max);
    out.connect(this.audio.bus('sfx'));
    return { ctx, out, t: ctx.currentTime + 0.005 };
  }

  /** `size` 0 (lite) – 2 (stort). */
  hop(x: number, y: number, z: number, size: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    const f = 520 - size * 150;
    ping(a.ctx, a.out, a.t, 'sine', f * 0.6, f * 1.5, 0.12, 0.12);
  }

  land(x: number, y: number, z: number, size: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 900 - size * 200, 200, 1.2, 0.004, 0.12 + size * 0.05, 0.25 + size * 0.1, 'pink');
    ping(a.ctx, a.out, a.t, 'sine', 160 - size * 30, 80, 0.15 + size * 0.05, 0.12);
  }

  hurt(x: number, y: number, z: number, size: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    const f = 900 - size * 220;
    ping(a.ctx, a.out, a.t, 'triangle', f, f * 0.55, 0.14, 0.18);
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 1400, 500, 2, 0.003, 0.1, 0.15, 'white');
  }

  /** Slimet biter deg: et sugende gulp. */
  bite(x: number, y: number, z: number, size: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sine', 200 - size * 40, 420 - size * 80, 0.25, 0.16);
    noiseBurst(this.audio, a.out, a.t + 0.04, 'bandpass', 700, 300, 1.5, 0.01, 0.15, 0.25, 'pink');
  }

  /** Sprekker: vått splatt og bobler. */
  pop(x: number, y: number, z: number, size: number): void {
    const a = this.at(x, y, z, 5, 70);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 1800, 160, 0.9, 0.003, 0.35 + size * 0.15, 0.55 + size * 0.15, 'white');
    ping(a.ctx, a.out, a.t, 'sine', 240 - size * 50, 60, 0.3, 0.3);
    for (let i = 0; i < 4 + size * 2; i++) {
      const f = 400 + Math.random() * 700;
      ping(a.ctx, a.out, a.t + 0.05 + Math.random() * 0.3, 'sine', f, f * 1.8, 0.05, 0.05);
    }
  }
}
