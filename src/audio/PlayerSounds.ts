/**
 * Lydene magikeren lager selv: fottrinn (forskjellig på gress, stein,
 * gjørme og vann), sus når du hopper og et dunk når du lander.
 * Alt bygges av støy og toner, ingen lydfiler.
 */
import type { Foot } from '../player/wizard/pose';
import type { AudioEngine } from './AudioEngine';
import type { Surface } from './surface';

interface NoiseHit {
  type: BiquadFilterType;
  f0: number;
  f1?: number;
  q: number;
  attack: number;
  decay: number;
  gain: number;
  delay?: number;
  noise?: 'white' | 'pink' | 'brown';
}

export class PlayerSounds {
  constructor(private readonly audio: AudioEngine) {}

  private get ok(): boolean {
    return this.audio.ready;
  }

  footstep(surface: Surface, foot: Foot, speed: number): void {
    if (!this.ok) return;
    const run = Math.min(1, Math.max(0, (speed - 4.6) / 3.6));
    const loud = 0.55 + run * 0.45;
    const pan = foot === 'left' ? -0.12 : 0.12;
    const v = 0.85 + Math.random() * 0.3; // litt variasjon i hvert steg
    const p = 0.9 + Math.random() * 0.2;
    const out = this.panned(pan);
    switch (surface) {
      case 'grass':
        // Knasing i gresset: to små støystøt + et mykt dunk
        this.noise(out, { type: 'bandpass', f0: 3200 * p, q: 0.9, attack: 0.004, decay: 0.07, gain: 0.32 * loud * v });
        this.noise(out, { type: 'bandpass', f0: 2200 * p, q: 1.2, attack: 0.004, decay: 0.09, gain: 0.22 * loud * v, delay: 0.025 });
        this.thump(out, 95 * p, 0.06, 0.25 * loud * v);
        break;
      case 'stone':
        // Hardt klikk og kort klang
        this.noise(out, { type: 'bandpass', f0: 1800 * p, q: 3, attack: 0.001, decay: 0.035, gain: 0.45 * loud * v });
        this.noise(out, { type: 'highpass', f0: 4500, q: 0.7, attack: 0.001, decay: 0.02, gain: 0.18 * loud * v });
        this.thump(out, 140 * p, 0.05, 0.3 * loud * v);
        break;
      case 'wood':
        // Hult trinn på et tregulv: kort knakk og en dyp, hul klang
        this.noise(out, { type: 'bandpass', f0: 900 * p, q: 2.5, attack: 0.002, decay: 0.05, gain: 0.35 * loud * v });
        this.noise(out, { type: 'lowpass', f0: 450 * p, q: 6, attack: 0.003, decay: 0.12, gain: 0.3 * loud * v, noise: 'pink' });
        this.thump(out, 115 * p, 0.09, 0.38 * loud * v);
        break;
      case 'mud':
        // Squelch: dempet støy som synker i tone
        this.noise(out, { type: 'lowpass', f0: 900 * p, f1: 300, q: 4, attack: 0.01, decay: 0.14, gain: 0.5 * loud * v, noise: 'pink' });
        this.thump(out, 80 * p, 0.08, 0.25 * loud * v);
        break;
      case 'water':
        // Plask: lys sprut + bobler
        this.noise(out, { type: 'bandpass', f0: 1600 * p, f1: 700, q: 1.2, attack: 0.005, decay: 0.18, gain: 0.45 * loud * v });
        this.noise(out, { type: 'highpass', f0: 3500, q: 0.6, attack: 0.003, decay: 0.12, gain: 0.15 * loud * v, delay: 0.02 });
        for (let i = 0; i < 2; i++) this.bubble(out, 0.04 + Math.random() * 0.1, 0.06 * loud);
        break;
    }
  }

  jump(surface: Surface): void {
    if (!this.ok) return;
    const out = this.panned(0);
    // Avspark med begge føtter + sus fra kappen
    this.footstep(surface, 'left', 7);
    this.noise(out, { type: 'bandpass', f0: 500, f1: 1400, q: 1.5, attack: 0.04, decay: 0.25, gain: 0.16, noise: 'pink' });
  }

  /** `fallSpeed` i m/s. Hardere fall gir dypere og kraftigere dunk. */
  land(surface: Surface, fallSpeed: number): void {
    if (!this.ok || fallSpeed < 2) return;
    const k = Math.min(1, (fallSpeed - 2) / 14);
    const out = this.panned(0);
    this.footstep(surface, 'left', 5 + k * 4);
    this.footstep(surface, 'right', 5 + k * 4);
    this.thump(out, 75 - k * 25, 0.12 + k * 0.15, 0.3 + k * 0.6);
    this.noise(out, { type: 'lowpass', f0: 700, q: 0.7, attack: 0.003, decay: 0.1 + k * 0.2, gain: 0.15 + k * 0.45, noise: 'brown' });
    if (surface === 'water') this.noise(out, { type: 'bandpass', f0: 1200, f1: 500, q: 1, attack: 0.01, decay: 0.35, gain: 0.3 + k * 0.4 });
  }

  // --- byggeklosser ------------------------------------------------------

  private panned(pan: number): AudioNode {
    const ctx = this.audio.ctx!;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(this.audio.bus('sfx'));
    // Kobles fra av seg selv når lyden er ferdig (søppelinnsamling)
    return p;
  }

  private noise(out: AudioNode, h: NoiseHit): void {
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime + 0.005 + (h.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noiseBuffer(h.noise ?? 'white');
    // Start et tilfeldig sted i støyen så stegene ikke blir like
    const offset = Math.random() * (src.buffer.duration - 1);
    const f = ctx.createBiquadFilter();
    f.type = h.type;
    f.Q.value = h.q;
    f.frequency.setValueAtTime(h.f0, t);
    if (h.f1) f.frequency.exponentialRampToValueAtTime(h.f1, t + h.attack + h.decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(h.gain, t + h.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + h.attack + h.decay);
    src.connect(f).connect(g).connect(out);
    src.start(t, offset);
    src.stop(t + h.attack + h.decay + 0.05);
  }

  private thump(out: AudioNode, freq: number, dur: number, gain: number): void {
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime + 0.005;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.6, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + dur * 0.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private bubble(out: AudioNode, delay: number, gain: number): void {
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime + delay;
    const f = 500 + Math.random() * 700;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(f * 2, t + 0.06);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.1);
  }
}
