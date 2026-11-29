/**
 * Lyder for teleportering: et «sjuup» som suger deg bort, og et glitrende
 * «pling» med et mykt dunk når du dukker opp igjen.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class TeleportSounds {
  constructor(private readonly audio: AudioEngine) {}

  /** Du forsvinner (lyden kommer fra der du var). */
  depart(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 6, 80);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    // Tone som stuper, og sus som trekkes inn
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1300, t);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.32);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(p);
    o.start(t);
    o.stop(t + 0.4);
    noiseBurst(this.audio, p, t, 'bandpass', 6000, 400, 1.8, 0.05, 0.3, 0.3, 'white');
  }

  /** Noe dukker opp i (x, y, z). */
  arrive(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.panner(x, y, z, 6, 90);
    out.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.01;
    // Mykt dunk og en luftbølge
    ping(ctx, out, t, 'sine', 140, 60, 0.3, 0.3);
    noiseBurst(this.audio, out, t, 'lowpass', 1800, 300, 0.7, 0.004, 0.25, 0.3, 'pink');
    // Glitrende arpeggio oppover
    [659.3, 830.6, 987.8, 1318.5].forEach((f, i) => {
      ping(ctx, out, t + 0.02 + i * 0.035, 'sine', f, f, 0.07, 0.5);
      ping(ctx, out, t + 0.02 + i * 0.035, 'triangle', f * 2.01, f * 2.01, 0.015, 0.35);
    });
  }

  /** Et område merkes: summende, svevende akkord. */
  mark(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    [440, 554.4, 659.3].forEach((f, i) => {
      ping(ctx, out, t + i * 0.06, 'sine', f, f * 1.003, 0.05, 0.9);
      ping(ctx, out, t + i * 0.06, 'triangle', f * 0.5, f * 0.5, 0.03, 0.7);
    });
    noiseBurst(this.audio, out, t, 'bandpass', 1500, 4000, 1.5, 0.08, 0.35, 0.12, 'pink');
  }

  /** En portal åpner seg i (x, y, z): dyp, voksende brumming med glitter. */
  portalOpen(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 8, 120);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    for (const [f0, f1, type, gain] of [[55, 110, 'sawtooth', 0.12], [82, 165, 'sine', 0.2]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + 0.9);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 700;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      o.connect(lp).connect(g).connect(p);
      o.start(t);
      o.stop(t + 1.7);
    }
    noiseBurst(this.audio, p, t, 'bandpass', 300, 2500, 1.2, 0.3, 0.9, 0.35, 'pink');
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => ping(ctx, p, t + 0.15 + i * 0.07, 'sine', f, f, 0.04, 0.8));
  }

  /** Området kuttes løs: et skarpt, glassaktig «sjing» langs kanten. `amount` 0–1 (hvor mye som ble kuttet). */
  slice(x: number, y: number, z: number, amount: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 8, 120);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    const k = 0.5 + 0.5 * Math.max(0, Math.min(1, amount));
    // Skarpt sveip, som en kniv gjennom luft
    noiseBurst(this.audio, p, t, 'highpass', 7000, 2500, 0.9, 0.002, 0.22, 0.32 * k, 'white');
    noiseBurst(this.audio, p, t + 0.02, 'bandpass', 3800, 1400, 3, 0.004, 0.3, 0.2 * k, 'white');
    // Klar, ringende tone som synker litt, og et lite knekk
    ping(ctx, p, t, 'sine', 2637, 2093, 0.07 * k, 0.6);
    ping(ctx, p, t + 0.01, 'triangle', 1318.5, 1174.7, 0.05 * k, 0.45);
    ping(ctx, p, t, 'sine', 180, 70, 0.22 * k, 0.18);
  }

  /** Noe suges opp i portalen: sus som stiger. */
  suck(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 8, 120);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, p, t, 'bandpass', 200, 3500, 1.6, 0.5, 0.7, 0.45, 'white');
    noiseBurst(this.audio, p, t, 'lowpass', 150, 900, 0.8, 0.6, 0.6, 0.5, 'brown');
  }

  /** Portalen lukker seg: kort «flupp». */
  portalClose(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 8, 120);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    ping(ctx, p, t, 'sine', 400, 70, 0.25, 0.35);
    noiseBurst(this.audio, p, t, 'lowpass', 2000, 200, 0.8, 0.005, 0.3, 0.25, 'pink');
  }

  /** Noe spyttes ut av portalen. */
  spit(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 6, 100);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    const f = 300 + Math.random() * 200;
    ping(ctx, p, t, 'sine', f * 2, f * 0.6, 0.12, 0.18);
    noiseBurst(this.audio, p, t, 'bandpass', 2500, 600, 1.5, 0.003, 0.12, 0.15, 'white');
  }

  /** Kort «nei» når det ikke finnes noe sted å lande. */
  fizzle(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    ping(ctx, out, t, 'triangle', 330, 220, 0.06, 0.18);
    noiseBurst(this.audio, out, t, 'bandpass', 2500, 800, 2, 0.003, 0.12, 0.08, 'white');
  }
}
