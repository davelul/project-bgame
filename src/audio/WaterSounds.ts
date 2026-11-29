/**
 * Vannlyder: plask når noe treffer dammen (større og dypere for tunge
 * ting), bobler etterpå, og fresing når ild treffer vann.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class WaterSounds {
  private last = 0;

  constructor(private readonly audio: AudioEngine) {}

  /** Plask i (x, y, z). `size` 0–1. */
  splash(x: number, y: number, z: number, size: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    // Mange plask samtidig blir bare støy
    if (ctx.currentTime - this.last < 0.04 && size < 0.6) return;
    this.last = ctx.currentTime;
    const panner = this.audio.panner(x, y, z, 4, 90);
    panner.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    const k = Math.max(0.1, Math.min(1, size));
    // Selve plasket: sus som faller i tone
    noiseBurst(this.audio, panner, t, 'bandpass', 1600 - k * 700, 280, 0.9, 0.006, 0.18 + k * 0.45, 0.25 + k * 0.55, 'white');
    // Dypt «blopp» for store ting
    if (k > 0.4) ping(ctx, panner, t, 'sine', 180 - k * 60, 70, 0.25 * k, 0.35);
    // Bobler etterpå
    const bubbles = 2 + Math.round(k * 5);
    for (let i = 0; i < bubbles; i++) {
      const f = 500 + Math.random() * 900;
      const at = t + 0.08 + Math.random() * (0.25 + k * 0.4);
      ping(ctx, panner, at, 'sine', f, f * 1.9, 0.04 + Math.random() * 0.05, 0.06);
    }
  }

  /** Ild som slukkes i vannet: fresing og litt damp. */
  fizzle(x: number, y: number, z: number, size = 1): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const panner = this.audio.panner(x, y, z, 4, 80);
    panner.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, panner, t, 'highpass', 3500, 6000, 0.6, 0.02, 0.7 * size + 0.2, 0.35 * size, 'white');
    noiseBurst(this.audio, panner, t + 0.03, 'bandpass', 1800, 900, 1.2, 0.05, 0.6 * size, 0.15 * size, 'pink');
  }
}
