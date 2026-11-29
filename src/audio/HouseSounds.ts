/**
 * Lyder i husene: en knirkende dør som går opp, og et lite dunk når den
 * smekker igjen.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class HouseSounds {
  constructor(private readonly audio: AudioEngine) {}

  door(x: number, y: number, z: number, open: boolean): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 4, 60);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    // Knirk: en rå tone som vingler i høyden gjennom et smalt filter
    const dur = open ? 0.55 : 0.4;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const base = (open ? 210 : 260) * (0.92 + Math.random() * 0.16);
    o.frequency.setValueAtTime(base, t);
    for (let i = 1; i <= 6; i++) o.frequency.linearRampToValueAtTime(base * (1 + (Math.random() - 0.3) * 0.35), t + (dur * i) / 6);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1400;
    bp.Q.value = 6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.06);
    g.gain.setValueAtTime(0.05, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(bp).connect(g).connect(p);
    o.start(t);
    o.stop(t + dur + 0.05);
    // Klikk i klinken
    noiseBurst(this.audio, p, t, 'bandpass', 2600, 1800, 4, 0.001, 0.03, 0.15, 'white');
    if (!open) {
      // Døra slår igjen
      const at = t + dur * 0.85;
      ping(ctx, p, at, 'sine', 110, 55, 0.35, 0.18);
      noiseBurst(this.audio, p, at, 'lowpass', 900, 200, 1, 0.002, 0.12, 0.3, 'pink');
    }
  }
}
