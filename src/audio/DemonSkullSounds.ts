/**
 * Lydene til Demon Skull, bygget i kode som de fleste andre lydene:
 *
 *   brand    seglet brenner seg inn i offeret: fresing, og en mørk tone som stiger
 *   consume  offeret blir til aske: et sug og et dunk
 *   tear     riften skjæres opp: tøy som revner, og en dyp dur fra den andre siden
 *   roar     skallen brøler: en ru, dyp stemme som faller
 *   gaze     blikket låser seg: en tynn, stigende hvin
 *   blast    smellet: et tørt drønn med et hult ekko
 *   gulp     en sjel slukes: et kort, mørkt sukk
 *   vanish   skallen brenner bort: glør som freser ut
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst } from './noise';

export class DemonSkullSounds {
  constructor(private readonly audio: AudioEngine) {}

  private at(x: number, y: number, z: number, ref = 6, max = 90): { ctx: AudioContext; out: AudioNode; t: number } | null {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return null;
    const p = this.audio.panner(x, y, z, ref, max);
    p.connect(this.audio.bus('sfx'));
    return { ctx, out: p, t: ctx.currentTime + 0.005 };
  }

  /** En tone som glir fra `f0` til `f1` og dør ut. */
  private tone(ctx: AudioContext, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, attack: number, decay: number, gain: number, cutoff = 0): void {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + attack + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    if (cutoff > 0) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cutoff;
      o.connect(lp).connect(g).connect(out);
    } else o.connect(g).connect(out);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  brand(x: number, y: number, z: number): void {
    const s = this.at(x, y, z);
    if (!s) return;
    noiseBurst(this.audio, s.out, s.t, 'bandpass', 2600, 5200, 2.5, 0.25, 0.4, 0.1, 'white');
    this.tone(s.ctx, s.out, s.t, 'sawtooth', 48, 96, 0.5, 0.15, 0.2, 420);
    this.tone(s.ctx, s.out, s.t, 'sine', 62, 124, 0.5, 0.15, 0.22);
  }

  consume(x: number, y: number, z: number): void {
    const s = this.at(x, y, z);
    if (!s) return;
    noiseBurst(this.audio, s.out, s.t, 'bandpass', 500, 2600, 1.2, 0.02, 0.45, 0.3, 'pink');
    this.tone(s.ctx, s.out, s.t, 'sine', 120, 38, 0.005, 0.35, 0.5);
    // Sjelen som rives opp: en blek tone som stiger
    this.tone(s.ctx, s.out, s.t + 0.03, 'sine', 420, 1500, 0.08, 0.34, 0.07);
    this.tone(s.ctx, s.out, s.t + 0.03, 'triangle', 630, 2250, 0.08, 0.34, 0.035);
  }

  tear(x: number, y: number, z: number): void {
    const s = this.at(x, y, z);
    if (!s) return;
    // Lufta revner: korte rykk av støy etter hverandre
    for (let i = 0; i < 7; i++) noiseBurst(this.audio, s.out, s.t + i * 0.035 + Math.random() * 0.012, 'bandpass', 1400 + Math.random() * 2600, 700, 4, 0.003, 0.07, 0.2, 'white');
    noiseBurst(this.audio, s.out, s.t, 'lowpass', 160, 60, 0.8, 0.3, 1.2, 0.5, 'brown');
    this.tone(s.ctx, s.out, s.t, 'sawtooth', 41, 33, 0.4, 1.0, 0.22, 260);
  }

  roar(x: number, y: number, z: number, size = 1): void {
    const s = this.at(x, y, z, 8, 110);
    if (!s) return;
    const { ctx, out, t } = s;
    const base = 96 / (0.75 + 0.35 * size);
    // Stemmen: to ru toner litt ved siden av hverandre, som skjelver
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.42, t + 0.06);
    g.gain.setValueAtTime(0.42, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    const growl = ctx.createOscillator();
    growl.type = 'sine';
    growl.frequency.value = 31;
    const depth = ctx.createGain();
    depth.gain.value = 0.3;
    growl.connect(depth).connect(g.gain);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(500, t);
    f.frequency.linearRampToValueAtTime(1300, t + 0.14);
    f.frequency.exponentialRampToValueAtTime(260, t + 0.9);
    for (const detune of [1, 1.013, 0.5]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * detune * 1.25, t);
      o.frequency.exponentialRampToValueAtTime(base * detune * 0.62, t + 0.9);
      o.connect(f);
      o.start(t);
      o.stop(t + 1);
    }
    f.connect(g).connect(out);
    growl.start(t);
    growl.stop(t + 1);
    noiseBurst(this.audio, out, t, 'bandpass', 700, 240, 1.4, 0.05, 0.8, 0.3, 'pink');
  }

  gaze(x: number, y: number, z: number): void {
    const s = this.at(x, y, z);
    if (!s) return;
    this.tone(s.ctx, s.out, s.t, 'sine', 700, 2400, 0.7, 0.1, 0.05);
    this.tone(s.ctx, s.out, s.t, 'triangle', 1050, 3600, 0.7, 0.1, 0.02);
    noiseBurst(this.audio, s.out, s.t, 'bandpass', 3000, 6500, 6, 0.65, 0.12, 0.035, 'white');
  }

  blast(x: number, y: number, z: number, size = 1): void {
    const s = this.at(x, y, z, 9, 130);
    if (!s) return;
    const { ctx, out, t } = s;
    const k = 0.75 + 0.25 * size;
    // Det tørre smellet, drønnet under, og et hult ekko som fra en hule
    noiseBurst(this.audio, out, t, 'highpass', 900, 0, 0.7, 0.002, 0.12, 0.5, 'white');
    noiseBurst(this.audio, out, t, 'lowpass', 900 / k, 70, 0.8, 0.004, 0.9, 0.85, 'brown');
    this.tone(ctx, out, t, 'sine', 150 / k, 30, 0.004, 0.6, 0.8);
    this.tone(ctx, out, t + 0.02, 'sawtooth', 70 / k, 38, 0.02, 0.5, 0.2, 300);
    noiseBurst(this.audio, out, t + 0.16, 'bandpass', 320, 180, 3, 0.05, 0.8, 0.16, 'pink');
  }

  gulp(x: number, y: number, z: number): void {
    const s = this.at(x, y, z, 4, 50);
    if (!s) return;
    this.tone(s.ctx, s.out, s.t, 'sine', 520, 150, 0.01, 0.16, 0.06);
    noiseBurst(this.audio, s.out, s.t, 'bandpass', 900, 300, 2, 0.01, 0.12, 0.05, 'pink');
  }

  vanish(x: number, y: number, z: number): void {
    const s = this.at(x, y, z);
    if (!s) return;
    noiseBurst(this.audio, s.out, s.t, 'bandpass', 3200, 900, 1.6, 0.2, 0.9, 0.12, 'white');
    this.tone(s.ctx, s.out, s.t, 'sawtooth', 90, 40, 0.1, 0.8, 0.12, 300);
  }
}
