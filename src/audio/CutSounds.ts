/**
 * Lyder for kuttemagien: et svakt sus når du begynner å tegne, et skarpt
 * «svisj» når streken slippes, og en klar klang der noe blir kuttet.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class CutSounds {
  constructor(private readonly audio: AudioEngine) {}

  /** Du begynner å tegne: et lite, lyst sus. */
  draw(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, out, t, 'bandpass', 2400, 5200, 4, 0.08, 0.25, 0.05, 'white');
    ping(ctx, out, t, 'sine', 1568, 1760, 0.025, 0.3);
  }

  /** Streken slippes: luft som kløyves. `hit` = noe ble kuttet. */
  swing(hit: boolean): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, out, t, 'bandpass', 900, 5500, 1.4, 0.03, 0.22, 0.22, 'white');
    noiseBurst(this.audio, out, t + 0.02, 'highpass', 6000, 3000, 0.7, 0.01, 0.18, 0.08, 'white');
    if (!hit) ping(ctx, out, t + 0.04, 'triangle', 880, 660, 0.03, 0.25);
  }

  /** Noe blir kuttet i (x, y, z). `amount` 0..1 = hvor mye. */
  slice(x: number, y: number, z: number, amount: number, stone: boolean): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 8, 120);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.03;
    const k = 0.5 + 0.5 * Math.max(0, Math.min(1, amount));
    // Klar, ringende klang som synker litt
    ping(ctx, p, t, 'sine', stone ? 3136 : 2637, stone ? 2793 : 2093, 0.08 * k, 0.7);
    ping(ctx, p, t + 0.012, 'triangle', 1318.5, 1174.7, 0.05 * k, 0.5);
    // Treverk gir et mykt «tokk», stein et hardere knekk
    if (stone) noiseBurst(this.audio, p, t, 'highpass', 2500, 1200, 1, 0.002, 0.12, 0.25 * k, 'white');
    else ping(ctx, p, t, 'sine', 240, 90, 0.2 * k, 0.16);
    noiseBurst(this.audio, p, t, 'bandpass', 3800, 1400, 3, 0.004, 0.25, 0.15 * k, 'white');
  }
}
