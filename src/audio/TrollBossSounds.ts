/**
 * Lydene til The Troll: skritt som får bakken til å dunke, et brøl som
 * ruller over skogen, sus når furua svinges, brak når den treffer, stein
 * som rives løs, et tre som knekker, steinpigger som skyter opp, og knas og
 * knitring når han blir til stein og dør.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class TrollBossSounds {
  constructor(private readonly audio: AudioEngine) {}

  private at(x: number, y: number, z: number, ref = 8, max = 140): { ctx: AudioContext; out: PannerNode; t: number } | null {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return null;
    const out = this.audio.panner(x, y, z, ref, max);
    out.connect(this.audio.bus('sfx'));
    return { ctx, out, t: ctx.currentTime + 0.005 };
  }

  /** En dyp, brummende stemme som glir fra `f0` til `f1`. */
  private voice(ctx: AudioContext, out: AudioNode, t: number, f0: number, f1: number, len: number, gain: number, cutoff = 500): void {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f1, t + len);
    const vib = ctx.createOscillator();
    vib.frequency.value = 5 + Math.random() * 2;
    const vibG = ctx.createGain();
    vibG.gain.value = f0 * 0.05;
    vib.connect(vibG).connect(o.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.linearRampToValueAtTime(cutoff * 0.5, t + len);
    f.Q.value = 4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.1);
    g.gain.setValueAtTime(gain, t + len * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    vib.start(t);
    o.stop(t + len + 0.05);
    vib.stop(t + len + 0.05);
  }

  /** Et skritt: et dypt dunk (og grus når han er av stein). */
  step(x: number, y: number, z: number, stone: boolean): void {
    const a = this.at(x, y, z, 6, 90);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sine', 52 + Math.random() * 10, 28, 0.5, 0.4);
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 380, 90, 1, 0.004, 0.25, 0.35, 'brown');
    if (stone) noiseBurst(this.audio, a.out, a.t + 0.02, 'bandpass', 1600, 700, 1.5, 0.002, 0.3, 0.15, 'white');
  }

  /** Brølet: langt, dypt og rungende. */
  roar(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 14, 220);
    if (!a) return;
    this.voice(a.ctx, a.out, a.t, 70, 52, 1.7, 0.5, 620);
    this.voice(a.ctx, a.out, a.t + 0.04, 106, 78, 1.6, 0.3, 800);
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 500, 260, 1.2, 0.15, 1.6, 0.3, 'pink');
  }

  /** Et grynt når han løfter noe tungt. */
  grunt(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    this.voice(a.ctx, a.out, a.t, 92, 70, 0.45, 0.35, 450);
  }

  /** Furua svinges gjennom lufta. */
  whoosh(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 6, 80);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 300, 1400, 1.4, 0.08, 0.35, 0.35, 'pink');
  }

  /** Furua i bakken: et brak og en rumling. */
  slam(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 10, 160);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sine', 60, 24, 0.9, 0.9);
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 900, 80, 1, 0.003, 0.9, 0.7, 'brown');
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 1800, 400, 1.5, 0.002, 0.35, 0.35, 'white');
    // Greiner som knekker
    for (let i = 0; i < 6; i++) noiseBurst(this.audio, a.out, a.t + 0.03 + Math.random() * 0.25, 'bandpass', 2400 + Math.random() * 1600, 0, 5, 0.001, 0.03, 0.12, 'white');
  }

  /** Stein eller et tre rives opp av bakken. */
  rip(x: number, y: number, z: number, wood: boolean): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 600, 150, 1, 0.05, 0.8, 0.45, 'brown');
    if (wood) {
      for (let i = 0; i < 9; i++) noiseBurst(this.audio, a.out, a.t + i * 0.07 + Math.random() * 0.04, 'bandpass', 1500 + Math.random() * 1500, 0, 6, 0.001, 0.05, 0.22, 'white');
      ping(a.ctx, a.out, a.t + 0.5, 'square', 220, 90, 0.08, 0.3);
    } else {
      for (let i = 0; i < 6; i++) noiseBurst(this.audio, a.out, a.t + i * 0.09, 'bandpass', 900 + Math.random() * 700, 0, 3, 0.002, 0.08, 0.2, 'pink');
    }
  }

  /** Noe tungt slenges av gårde. */
  throw(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    this.voice(a.ctx, a.out, a.t, 110, 80, 0.35, 0.3, 500);
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 250, 1100, 1.3, 0.05, 0.4, 0.3, 'pink');
  }

  /** Noe tungt lander: kampestein eller stokk. */
  thud(x: number, y: number, z: number, wood: boolean): void {
    const a = this.at(x, y, z, 6, 110);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sine', wood ? 85 : 55, 30, 0.6, 0.45);
    noiseBurst(this.audio, a.out, a.t, 'lowpass', wood ? 1200 : 600, 120, 1, 0.003, 0.4, 0.45, 'brown');
    if (wood) ping(a.ctx, a.out, a.t, 'triangle', 180, 120, 0.15, 0.25);
  }

  /** Et rullende dunk (kampesteinen eller stokken går over ujevn bakke). */
  roll(x: number, y: number, z: number, wood: boolean): void {
    const a = this.at(x, y, z, 4, 60);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', wood ? 700 : 400, 100, 1, 0.01, 0.22, 0.18, 'brown');
  }

  /** Steinpigger skyter opp. */
  spike(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 4, 70);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 1300, 500, 2, 0.002, 0.18, 0.25, 'white');
    ping(a.ctx, a.out, a.t, 'sine', 120, 60, 0.2, 0.18);
  }

  /** Bakken sprekker (varsel før piggene). */
  crack(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 4, 70);
    if (!a) return;
    for (let i = 0; i < 5; i++) noiseBurst(this.audio, a.out, a.t + i * 0.05, 'bandpass', 2200 + Math.random() * 1500, 0, 5, 0.001, 0.03, 0.12, 'white');
  }

  /** Han griper deg: et grynt og et klask. */
  grab(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 900, 200, 1, 0.003, 0.15, 0.4, 'pink');
    this.voice(a.ctx, a.out, a.t + 0.05, 85, 120, 0.5, 0.3, 500);
  }

  /** Du vrir deg i hånda hans. */
  struggle(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 2, 30);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 600 + Math.random() * 400, 1500, 1.5, 0.005, 0.1, 0.18, 'pink');
  }

  /** Fase to: knasing og knitring mens han blir til stein. */
  petrify(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 14, 200);
    if (!a) return;
    this.voice(a.ctx, a.out, a.t, 60, 40, 2.2, 0.45, 500);
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 500, 120, 1, 0.3, 2, 0.4, 'brown');
    for (let i = 0; i < 26; i++) noiseBurst(this.audio, a.out, a.t + Math.random() * 2, 'bandpass', 1200 + Math.random() * 2500, 0, 4, 0.001, 0.05, 0.16, 'white');
  }

  hurt(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    this.voice(a.ctx, a.out, a.t, 95 + Math.random() * 20, 75, 0.3, 0.25, 450);
  }

  /** Dør: et siste, synkende brøl, og så raser han sammen. */
  die(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 16, 240);
    if (!a) return;
    this.voice(a.ctx, a.out, a.t, 80, 30, 2.4, 0.5, 600);
    noiseBurst(this.audio, a.out, a.t + 1.2, 'lowpass', 700, 60, 1, 0.05, 2.5, 0.8, 'brown');
    for (let i = 0; i < 30; i++) noiseBurst(this.audio, a.out, a.t + 1.2 + Math.random() * 2.2, 'bandpass', 600 + Math.random() * 2000, 0, 3, 0.002, 0.12, 0.2, 'pink');
  }
}
