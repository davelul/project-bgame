/**
 * Lyder for skogtrollet: tunge, dumpe skritt, et dypt brøl når det ser deg,
 * et grynt når det løfter klubba, et brak når den treffer bakken, sure grynt
 * når det blir truffet, og knirk og knas når det blir til stein og smuldrer.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class TrollSounds {
  constructor(private readonly audio: AudioEngine) {}

  private at(x: number, y: number, z: number, ref = 4, max = 70): { ctx: AudioContext; out: PannerNode; t: number } | null {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return null;
    const out = this.audio.panner(x, y, z, ref, max);
    out.connect(this.audio.bus('sfx'));
    return { ctx, out, t: ctx.currentTime + 0.005 };
  }

  /**
   * En brummende stemme: sagtann gjennom et lavpassfilter, med litt
   * vibrato, som glir fra `f0` til `f1`.
   */
  private voice(ctx: AudioContext, out: AudioNode, t: number, f0: number, f1: number, len: number, gain: number, cutoff = 700): void {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f1, t + len);
    const vib = ctx.createOscillator();
    vib.frequency.value = 7 + Math.random() * 3;
    const vibG = ctx.createGain();
    vibG.gain.value = f0 * 0.04;
    vib.connect(vibG).connect(o.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.linearRampToValueAtTime(cutoff * 0.6, t + len);
    f.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.06);
    g.gain.setValueAtTime(gain, t + len * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    vib.start(t);
    o.stop(t + len + 0.05);
    vib.stop(t + len + 0.05);
  }

  step(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 3, 45);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sine', 70 + Math.random() * 15, 38, 0.32, 0.22);
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 500, 120, 1, 0.004, 0.14, 0.22, 'brown');
  }

  /** Har sett deg: et dypt, langt brøl. */
  roar(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 6, 110);
    if (!a) return;
    const f = 82 + Math.random() * 14;
    this.voice(a.ctx, a.out, a.t, f, f * 0.72, 1.1, 0.32, 900);
    this.voice(a.ctx, a.out, a.t + 0.02, f * 1.49, f * 1.1, 1.0, 0.12, 1100);
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 500, 260, 1.2, 0.08, 1.0, 0.18, 'pink');
  }

  /** Løfter klubba: et anstrengt grynt. */
  windup(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    this.voice(a.ctx, a.out, a.t, 95, 125, 0.45, 0.22, 650);
  }

  /** Klubba i bakken: et tungt brak. */
  slam(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 6, 120);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sine', 95, 32, 0.8, 0.55);
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 1400, 90, 0.8, 0.003, 0.5, 0.75, 'brown');
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 2200, 700, 1.4, 0.002, 0.12, 0.3, 'white');
    // Jord og grus som drysser ned
    for (let i = 0; i < 6; i++) noiseBurst(this.audio, a.out, a.t + 0.08 + Math.random() * 0.35, 'highpass', 2500, 0, 1, 0.002, 0.04, 0.06, 'white');
  }

  hurt(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    const f = 110 + Math.random() * 30;
    this.voice(a.ctx, a.out, a.t, f * 1.2, f * 0.8, 0.28, 0.22, 800);
    ping(a.ctx, a.out, a.t, 'sine', 120, 55, 0.25, 0.15);
  }

  /** Blir til stein: et sukk som stivner, og stein som knirker. */
  petrify(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 6, 90);
    if (!a) return;
    this.voice(a.ctx, a.out, a.t, 105, 52, 1.2, 0.26, 600);
    for (let i = 0; i < 9; i++) {
      const t = a.t + 0.3 + i * 0.11 + Math.random() * 0.06;
      noiseBurst(this.audio, a.out, t, 'bandpass', 1800 + Math.random() * 1500, 0, 4, 0.002, 0.05, 0.08, 'white');
    }
  }

  /** Steinen smuldrer opp: knas og ras. */
  crumble(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 6, 90);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 2600, 180, 0.7, 0.01, 0.9, 0.55, 'pink');
    ping(a.ctx, a.out, a.t, 'sine', 70, 35, 0.4, 0.4);
    for (let i = 0; i < 14; i++) {
      const t = a.t + Math.random() * 0.7;
      noiseBurst(this.audio, a.out, t, 'bandpass', 900 + Math.random() * 2500, 0, 3, 0.002, 0.06, 0.12, 'white');
    }
  }
}
