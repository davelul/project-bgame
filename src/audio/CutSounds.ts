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

  /** Riften står stille: luften trekkes inn mot den, med en tynn klinge-klang. */
  inhale(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, out, t, 'bandpass', 500, 4200, 2.2, 0.12, 0.05, 0.2, 'white');
    ping(ctx, out, t, 'sine', 3520, 3951, 0.05, 0.22);
    ping(ctx, out, t + 0.01, 'triangle', 5274, 5588, 0.025, 0.18);
  }

  /** Rommet revner mens tiden står: et tørt, hardt smekk som i glass, og en tone som faller ned i dypet. */
  rend(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, out, t, 'highpass', 7000, 2500, 0.9, 0.001, 0.07, 0.45, 'white');
    ping(ctx, out, t, 'sine', 4186, 3136, 0.07, 0.9);
    ping(ctx, out, t, 'sine', 180, 38, 0.45, 0.9);
    ping(ctx, out, t + 0.03, 'triangle', 1318, 311, 0.06, 0.5);
  }

  /** Tiden slipper taket: et hardt knall, en dyp dønning og en lang, skarp klang. */
  cleave(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, out, t, 'highpass', 5000, 900, 0.8, 0.002, 0.16, 0.5, 'white');
    noiseBurst(this.audio, out, t, 'lowpass', 900, 70, 0.9, 0.004, 0.75, 0.6, 'white');
    ping(ctx, out, t, 'sine', 92, 34, 0.5, 0.7);
    ping(ctx, out, t, 'sawtooth', 220, 55, 0.12, 0.35);
    ping(ctx, out, t + 0.01, 'sine', 2093, 1568, 0.09, 1.3);
    ping(ctx, out, t + 0.02, 'triangle', 3136, 2349, 0.05, 1.0);
    // Knitring mens riften lukker seg
    for (let i = 0; i < 7; i++) noiseBurst(this.audio, out, t + 0.35 + i * 0.13 + Math.random() * 0.05, 'highpass', 7000, 4000, 2, 0.001, 0.03, 0.07, 'white');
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
