/**
 * Lyder når ting knuses: tre som brekker og splintrer, stein som sprekker,
 * jernbånd som klinger, og småbiter som skrangler mot bakken etterpå.
 * Alt er laget av støy og toner, og kommer fra riktig sted i verden.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export type BreakMaterial = 'wood' | 'stone' | 'metal';

export class BreakSounds {
  constructor(private readonly audio: AudioEngine) {}

  /** Tre som knekker. `big` 0–1: en liten kasse er spinkel, en tønne er tung. */
  wood(x: number, y: number, z: number, big: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 4, 90);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    const v = 0.92 + Math.random() * 0.16;
    // Selve knekket: skarpt og tørt
    noiseBurst(this.audio, p, t, 'bandpass', 2600 * v, 900, 0.9, 0.001, 0.09, 0.75, 'white');
    // Kroppen i treverket
    noiseBurst(this.audio, p, t, 'lowpass', 900, 250, 0.7, 0.003, 0.28 + big * 0.2, 0.55 + big * 0.3, 'brown');
    ping(ctx, p, t, 'sine', 140 * v - big * 30, 60, 0.45 + big * 0.25, 0.22 + big * 0.15);
    // Treklang fra plankene
    for (const [mul, g] of [[1, 0.18], [2.4, 0.08], [4.1, 0.04]] as const) {
      ping(ctx, p, t + 0.004, 'triangle', 260 * v * mul * 1.05, 260 * v * mul, g, 0.18);
    }
    // Splinter og planker som knaker etter hverandre
    const n = 5 + Math.round(big * 4);
    for (let i = 0; i < n; i++) {
      const d = 0.015 + Math.random() * (0.12 + big * 0.1);
      noiseBurst(this.audio, p, t + d, 'bandpass', 1800 + Math.random() * 3500, 0, 2.5, 0.001, 0.02 + Math.random() * 0.04, 0.12 + Math.random() * 0.18, 'white');
    }
  }

  /** Stein som sprekker: tungt knas og grus. */
  stone(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 4, 100);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, p, t, 'lowpass', 2400, 300, 0.8, 0.002, 0.35, 0.9, 'brown');
    noiseBurst(this.audio, p, t, 'bandpass', 3500, 1200, 1.2, 0.001, 0.12, 0.35, 'white');
    ping(ctx, p, t, 'sine', 95, 45, 0.6, 0.3);
    for (let i = 0; i < 9; i++) {
      const d = 0.02 + Math.random() * 0.25;
      noiseBurst(this.audio, p, t + d, 'bandpass', 2500 + Math.random() * 4000, 0, 4, 0.001, 0.015 + Math.random() * 0.03, 0.08 + Math.random() * 0.12, 'white');
    }
  }

  /** Jernbånd som slipper og klinger. */
  metal(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 3, 80);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.03;
    const v = 0.95 + Math.random() * 0.1;
    // Uharmoniske deltoner, som en ring av jern
    for (const [f, g, d] of [[510, 0.07, 0.9], [1290, 0.05, 0.6], [2170, 0.03, 0.4], [3380, 0.015, 0.25]] as const) {
      ping(ctx, p, t, 'sine', f * v, f * v, g, d);
    }
    noiseBurst(this.audio, p, t, 'highpass', 4000, 0, 0.7, 0.001, 0.04, 0.08, 'white');
  }

  /** En bit som treffer noe. `strength` 0–1. */
  clatter(x: number, y: number, z: number, strength: number, material: BreakMaterial): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const k = Math.min(1, Math.max(0, strength));
    const p = this.audio.panner(x, y, z, 2, 40);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    const v = 0.85 + Math.random() * 0.3;
    const gain = 0.06 + k * 0.22;
    if (material === 'wood') {
      ping(ctx, p, t, 'triangle', 420 * v, 380 * v, gain, 0.09);
      ping(ctx, p, t, 'triangle', 1050 * v, 980 * v, gain * 0.35, 0.05);
      noiseBurst(this.audio, p, t, 'bandpass', 1500 * v, 0, 1.6, 0.001, 0.03, gain * 0.7, 'white');
    } else if (material === 'stone') {
      noiseBurst(this.audio, p, t, 'bandpass', 2200 * v, 0, 2, 0.001, 0.035, gain * 1.2, 'white');
      ping(ctx, p, t, 'sine', 700 * v, 500 * v, gain * 0.4, 0.04);
    } else {
      ping(ctx, p, t, 'sine', 900 * v, 900 * v, gain * 0.5, 0.3);
      ping(ctx, p, t, 'sine', 2300 * v, 2300 * v, gain * 0.3, 0.2);
    }
  }
}
