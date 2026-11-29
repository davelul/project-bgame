/**
 * Lyder for svermen. Med hundrevis av monstre kan ikke hvert av dem ha sin
 * egen lyd, så her er det et tak: noen få korte lyder per sekund for dem
 * som dør og biter, og én sammenhengende summing av mange små bein og
 * slimklask som blir sterkere jo flere som er nær deg.
 */
import type { SwarmKind } from '../enemies/swarmMath';
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

/** Høyst så mange korte lyder per sekund fra svermen. */
const PER_SECOND = 14;

export class SwarmSounds {
  private budget = PER_SECOND;
  private hum?: { gain: GainNode; filter: BiquadFilterNode; tick: GainNode };

  constructor(private readonly audio: AudioEngine) {
    audio.onReady(() => this.start());
  }

  private start(): void {
    const a = this.audio;
    const ctx = a.ctx!;
    // Summing: myk brus av mange små føtter, og et tikkende lag for edderkoppene
    const src = ctx.createBufferSource();
    src.buffer = a.noiseBuffer('pink');
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(a.bus('sfx'));
    src.start();
    const tickSrc = ctx.createBufferSource();
    tickSrc.buffer = a.noiseBuffer('white');
    tickSrc.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3800;
    // Tikkingen pulserer raskt, som mange små bein
    const tick = ctx.createGain();
    tick.gain.value = 0;
    const am = ctx.createGain();
    am.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 23;
    const depth = ctx.createGain();
    depth.gain.value = 0.5;
    lfo.connect(depth).connect(am.gain);
    tickSrc.connect(hp).connect(am).connect(tick).connect(a.bus('sfx'));
    tickSrc.start();
    lfo.start();
    this.hum = { gain, filter, tick };
  }

  /**
   * Hvor mange som er nær deg nå (vektet etter avstand), og hvor stor andel
   * av dem som er edderkopper. Kalles hver frame.
   */
  update(dt: number, near: number, spiders: number): void {
    this.budget = Math.min(PER_SECOND, this.budget + dt * PER_SECOND);
    const h = this.hum;
    const ctx = this.audio.ctx;
    if (!h || !ctx || !this.audio.ready) return;
    const t = ctx.currentTime;
    const k = Math.min(1, near / 40);
    h.gain.gain.setTargetAtTime(k * 0.09, t, 0.4);
    h.filter.frequency.setTargetAtTime(700 + k * 600, t, 0.4);
    h.tick.gain.setTargetAtTime(k * spiders * 0.05, t, 0.4);
  }

  private take(): boolean {
    if (this.budget < 1) return false;
    this.budget -= 1;
    return true;
  }

  private at(x: number, y: number, z: number): { ctx: AudioContext; out: PannerNode; t: number } | null {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready || !this.take()) return null;
    const out = this.audio.panner(x, y, z, 3, 45);
    out.connect(this.audio.bus('sfx'));
    return { ctx, out, t: ctx.currentTime + 0.005 + Math.random() * 0.02 };
  }

  die(kind: SwarmKind, x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    const v = 0.85 + Math.random() * 0.3;
    if (kind === 'slimeling') {
      // Lite, vått plopp
      noiseBurst(this.audio, a.out, a.t, 'lowpass', 1600 * v, 200, 0.9, 0.002, 0.16, 0.3, 'white');
      ping(a.ctx, a.out, a.t, 'sine', 380 * v, 120, 0.2, 0.14);
    } else if (kind === 'spiderling') {
      // Tørt knas og et lite pip
      noiseBurst(this.audio, a.out, a.t, 'bandpass', 3000 * v, 0, 3, 0.001, 0.05, 0.22, 'white');
      ping(a.ctx, a.out, a.t, 'triangle', 1800 * v, 900, 0.05, 0.1);
    } else {
      // Skallet knekker
      noiseBurst(this.audio, a.out, a.t, 'bandpass', 1400 * v, 500, 2, 0.001, 0.12, 0.35, 'white');
      ping(a.ctx, a.out, a.t, 'square', 260 * v, 140, 0.06, 0.12);
      noiseBurst(this.audio, a.out, a.t + 0.05, 'highpass', 4000, 0, 1, 0.001, 0.06, 0.12, 'white');
    }
  }

  bite(kind: SwarmKind, x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    if (kind === 'slimeling') ping(a.ctx, a.out, a.t, 'sine', 260, 480, 0.16, 0.12);
    else noiseBurst(this.audio, a.out, a.t, 'bandpass', kind === 'beetle' ? 1800 : 3200, 0, 4, 0.001, 0.03, 0.2, 'white');
  }
}
