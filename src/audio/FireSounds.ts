/**
 * Lyder for ildkula: et brølende «fwoosh» når den skytes, og et dypt smell
 * med knitrende flammer når den treffer.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class FireSounds {
  constructor(private readonly audio: AudioEngine) {}

  cast(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    // Flammen tar fyr: brus som stiger
    noiseBurst(this.audio, out, t, 'lowpass', 250, 1600, 0.9, 0.06, 0.45, 0.55, 'brown');
    noiseBurst(this.audio, out, t, 'bandpass', 700, 2400, 0.8, 0.03, 0.35, 0.2, 'pink');
    // Lav, varm tone under
    ping(ctx, out, t, 'sawtooth', 70, 110, 0.06, 0.35);
    this.crackle(out, t, 0.4, 6, 0.1);
  }

  explode(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 6, 160);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    // Dypt smell
    ping(ctx, p, t, 'sine', 95, 28, 1.0, 0.8);
    ping(ctx, p, t, 'triangle', 55, 30, 0.35, 0.6);
    noiseBurst(this.audio, p, t, 'lowpass', 2200, 180, 0.7, 0.004, 0.9, 1.0, 'brown');
    noiseBurst(this.audio, p, t, 'highpass', 2500, 0, 0.7, 0.002, 0.15, 0.25, 'white');
    // Flammene brøler og dør ut
    noiseBurst(this.audio, p, t + 0.05, 'bandpass', 600, 250, 0.6, 0.12, 1.4, 0.45, 'pink');
    this.crackle(p, t + 0.08, 1.6, 22, 0.16);
  }

  /** Knitring: mange korte klikk spredt utover. */
  private crackle(out: AudioNode, t: number, length: number, count: number, gain: number): void {
    for (let i = 0; i < count; i++) {
      const d = Math.pow(Math.random(), 1.6) * length;
      const fade = 1 - d / length;
      noiseBurst(this.audio, out, t + d, 'bandpass', 1500 + Math.random() * 4500, 0, 3, 0.001, 0.01 + Math.random() * 0.025, gain * (0.4 + Math.random() * 0.6) * fade, 'white');
    }
  }
}
