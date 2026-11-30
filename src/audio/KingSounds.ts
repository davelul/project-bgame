/**
 * Lydene til Slimkongen: dype, blobbete «blopp» når han hopper, et dunk når
 * han lander, «ptøh» når han spytter, et rap når han har slukt deg, fnising
 * og en høy, sint lyd når han blir rasende.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class KingSounds {
  constructor(private readonly audio: AudioEngine) {}

  private at(x: number, y: number, z: number, ref = 6, max = 90): { ctx: AudioContext; out: PannerNode; t: number } | null {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return null;
    const out = this.audio.panner(x, y, z, ref, max);
    out.connect(this.audio.bus('sfx'));
    return { ctx, out, t: ctx.currentTime + 0.005 };
  }

  /** En tone som glir sakte (lengre glid enn `ping`). */
  private glide(ctx: AudioContext, out: AudioNode, t: number, type: OscillatorType, f0: number, f1: number, gain: number, dur: number, wobble = 0): void {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    if (wobble > 0) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = wobble;
      lg.gain.value = f0 * 0.12;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.setValueAtTime(gain, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** `size` 1 = den store, 0.55 = en liten konge (lysere stemme). */
  hop(x: number, y: number, z: number, size = 1): void {
    const a = this.at(x, y, z);
    if (!a) return;
    const f = 150 / size;
    this.glide(a.ctx, a.out, a.t, 'sine', f * 0.7, f * 1.6, 0.32, 0.22);
  }

  land(x: number, y: number, z: number, size = 1, big = false): void {
    const a = this.at(x, y, z, big ? 10 : 6, 120);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 700, 90, 1, 0.004, big ? 0.6 : 0.3, big ? 0.9 : 0.45, 'brown');
    ping(a.ctx, a.out, a.t, 'sine', (big ? 70 : 100) / size, 35, big ? 0.6 : 0.35, big ? 0.7 : 0.35);
    // Vått klask oppå
    noiseBurst(this.audio, a.out, a.t + 0.02, 'bandpass', 900, 300, 1.2, 0.005, 0.25, 0.3, 'pink');
  }

  /** Han synker sammen før det store hoppet: en dyp, stigende brumming. */
  charge(x: number, y: number, z: number, dur: number, size = 1): void {
    const a = this.at(x, y, z);
    if (!a) return;
    this.glide(a.ctx, a.out, a.t, 'triangle', 60 / size, 140 / size, 0.22, dur, 9);
  }

  spit(x: number, y: number, z: number, size = 1): void {
    const a = this.at(x, y, z);
    if (!a) return;
    // «Pt…»
    noiseBurst(this.audio, a.out, a.t, 'highpass', 2500, 0, 1, 0.002, 0.05, 0.35, 'white');
    // «…øh!»
    this.glide(a.ctx, a.out, a.t + 0.05, 'sawtooth', 260 / size, 140 / size, 0.12, 0.25);
    noiseBurst(this.audio, a.out, a.t + 0.05, 'lowpass', 1200, 300, 1, 0.005, 0.25, 0.4, 'pink');
  }

  /** Munnen åpnes stort: et sugende «hhhaaamm». */
  gulp(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 400, 1600, 2, 0.15, 0.35, 0.4, 'pink');
    this.glide(a.ctx, a.out, a.t + 0.3, 'sine', 120, 60, 0.4, 0.3);
  }

  /** Et skikkelig rap etter at han har slukt deg. */
  burp(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    this.glide(a.ctx, a.out, a.t, 'sawtooth', 95, 70, 0.22, 0.6, 28);
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 500, 200, 2, 0.02, 0.55, 0.35, 'brown');
  }

  /** Søt fnising: små, lyse «hihihi». */
  giggle(x: number, y: number, z: number, size = 1): void {
    const a = this.at(x, y, z);
    if (!a) return;
    for (let i = 0; i < 4; i++) {
      const f = (330 + i * 25) / size;
      ping(a.ctx, a.out, a.t + i * 0.11, 'triangle', f * 1.3, f, 0.12, 0.09);
    }
  }

  /** Han blir rasende: et høyt, sint brøl som går opp i en boblende sky. */
  rage(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 12, 140);
    if (!a) return;
    this.glide(a.ctx, a.out, a.t, 'sawtooth', 80, 190, 0.3, 1.4, 14);
    this.glide(a.ctx, a.out, a.t, 'square', 120, 260, 0.12, 1.4, 11);
    noiseBurst(this.audio, a.out, a.t + 0.2, 'highpass', 1500, 4000, 1, 0.3, 1.2, 0.3, 'white');
  }

  hurt(x: number, y: number, z: number, size = 1): void {
    const a = this.at(x, y, z);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'triangle', 300 / size, 170 / size, 0.12, 0.16);
  }

  /** Den store revner og deler seg. */
  split(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 12, 140);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 2000, 120, 0.8, 0.005, 0.7, 0.9, 'white');
    this.glide(a.ctx, a.out, a.t, 'sine', 200, 40, 0.45, 0.6);
    for (let i = 0; i < 10; i++) {
      const f = 300 + Math.random() * 600;
      ping(a.ctx, a.out, a.t + 0.1 + Math.random() * 0.5, 'sine', f, f * 1.8, 0.06, 0.06);
    }
  }
}
