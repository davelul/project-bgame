/**
 * Lyder for edderkopper: små, tørre klikk fra mange bein når de løper,
 * et hvesende «sss» når de ser deg, et sus når de hopper, et klikk av
 * kjevene når de biter, et pip når de blir truffet, og et lite skrik når
 * de dør.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class SpiderSounds {
  constructor(private readonly audio: AudioEngine) {}

  private at(x: number, y: number, z: number, ref = 2, max = 40): { ctx: AudioContext; out: PannerNode; t: number } | null {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return null;
    const out = this.audio.panner(x, y, z, ref, max);
    out.connect(this.audio.bus('sfx'));
    return { ctx, out, t: ctx.currentTime + 0.005 };
  }

  /** Noen raske klikk fra beina. `speed` 0–1. */
  skitter(x: number, y: number, z: number, speed: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    const n = 3 + Math.round(speed * 3);
    for (let i = 0; i < n; i++) {
      const t = a.t + i * 0.035 + Math.random() * 0.015;
      noiseBurst(this.audio, a.out, t, 'bandpass', 3200 + Math.random() * 2500, 0, 6, 0.001, 0.018, 0.05 + speed * 0.04, 'white');
    }
  }

  /** Har sett deg: et hvesende «sss». */
  hiss(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 3, 50);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'highpass', 4200, 2600, 1.5, 0.05, 0.6, 0.22, 'white');
    for (let i = 0; i < 5; i++) noiseBurst(this.audio, a.out, a.t + 0.05 + i * 0.06, 'bandpass', 2400, 0, 8, 0.001, 0.02, 0.07, 'white');
  }

  /** Dukker seg og hopper: et kort sus. */
  pounce(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 3, 50);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 900, 3000, 1.2, 0.04, 0.25, 0.18, 'pink');
    noiseBurst(this.audio, a.out, a.t, 'highpass', 5000, 0, 1, 0.01, 0.2, 0.08, 'white');
  }

  land(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 1200, 300, 1, 0.003, 0.08, 0.12, 'pink');
    this.skitter(x, y, z, 0.2);
  }

  /** Kjevene klikker sammen. */
  bite(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 2800, 0, 5, 0.001, 0.03, 0.25, 'white');
    noiseBurst(this.audio, a.out, a.t + 0.07, 'bandpass', 3400, 0, 5, 0.001, 0.03, 0.22, 'white');
    ping(a.ctx, a.out, a.t, 'square', 900, 500, 0.04, 0.05);
  }

  hurt(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    const f = 1500 + Math.random() * 400;
    ping(a.ctx, a.out, a.t, 'triangle', f, f * 1.4, 0.12, 0.12);
    noiseBurst(this.audio, a.out, a.t, 'highpass', 3500, 0, 1, 0.002, 0.08, 0.1, 'white');
  }

  /** Dør: et lite skrik og tørt knas. */
  die(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 3, 55);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sawtooth', 1900, 700, 0.09, 0.35);
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 2200, 800, 2, 0.002, 0.25, 0.22, 'white');
    for (let i = 0; i < 6; i++) noiseBurst(this.audio, a.out, a.t + 0.05 + Math.random() * 0.3, 'bandpass', 3000 + Math.random() * 2000, 0, 6, 0.001, 0.02, 0.06, 'white');
  }
}
