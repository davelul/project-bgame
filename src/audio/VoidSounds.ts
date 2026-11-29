/**
 * Lyder for det svarte hullet: et dypt «vuump» når det åpner seg, en
 * dirrende dur mens det lever, et sug når det spiser noe, og et smell
 * når det kollapser.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class VoidSounds {
  private drone: { gain: GainNode; nodes: AudioScheduledSourceNode[] } | null = null;

  constructor(private readonly audio: AudioEngine) {}

  /** Hullet åpner seg i (x, y, z) og durer i `life` sekunder. */
  open(x: number, y: number, z: number, life: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    this.stop();
    const p = this.audio.panner(x, y, z, 8, 200);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    // Vuump: tone som stuper, og luft som suges inn
    ping(ctx, p, t, 'sine', 260, 38, 0.7, 1.1);
    noiseBurst(this.audio, p, t, 'bandpass', 3000, 200, 1.5, 0.35, 0.5, 0.35, 'white');
    // Dur: to dype toner som slår mot hverandre, og mørk sus som pulserer
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.8);
    gain.gain.setValueAtTime(0.5, t + Math.max(0.9, life - 0.8));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + life);
    gain.connect(p);
    const nodes: AudioScheduledSourceNode[] = [];
    for (const f of [41, 43.5]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.45;
      o.connect(g).connect(gain);
      o.start(t);
      o.stop(t + life + 0.1);
      nodes.push(o);
    }
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noiseBuffer('brown');
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const wob = ctx.createGain();
    wob.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 2.3;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.35;
    lfo.connect(lfoGain).connect(wob.gain);
    src.connect(filter).connect(wob).connect(gain);
    src.start(t);
    src.stop(t + life + 0.1);
    lfo.start(t);
    lfo.stop(t + life + 0.1);
    nodes.push(src, lfo);
    this.drone = { gain, nodes };
  }

  /** Noe blir spist: et kort sug som stiger. */
  eat(x: number, y: number, z: number, big: boolean): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 6, 120);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, p, t, 'bandpass', 400, big ? 2800 : 4200, 2, 0.12, 0.12, big ? 0.3 : 0.16, 'white');
    ping(ctx, p, t + 0.18, 'sine', big ? 70 : 140, big ? 30 : 60, big ? 0.3 : 0.12, 0.25);
  }

  /** Hullet kollapser: et dypt smell. */
  collapse(x: number, y: number, z: number, amount: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    this.stop();
    const p = this.audio.panner(x, y, z, 10, 300);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    const k = 0.6 + 0.4 * Math.min(1, amount);
    ping(ctx, p, t, 'sine', 120, 26, 1.1 * k, 1.4);
    noiseBurst(this.audio, p, t, 'lowpass', 1800, 90, 0.7, 0.004, 1.2, 1.0 * k, 'brown');
    noiseBurst(this.audio, p, t, 'highpass', 3000, 0, 0.7, 0.002, 0.12, 0.3 * k, 'white');
    // Klingende ekko, som om lufta smeller sammen
    ping(ctx, p, t + 0.02, 'triangle', 880, 440, 0.08 * k, 1.2);
    ping(ctx, p, t + 0.03, 'sine', 1320, 660, 0.05 * k, 1);
  }

  /** Stopper duren (hvis den går). */
  stop(): void {
    const d = this.drone;
    const ctx = this.audio.ctx;
    if (!d || !ctx) return;
    const t = ctx.currentTime;
    d.gain.gain.cancelScheduledValues(t);
    d.gain.gain.setValueAtTime(Math.max(0.0001, d.gain.gain.value), t);
    d.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    for (const n of d.nodes) {
      try {
        n.stop(t + 0.12);
      } catch {
        // allerede stoppet
      }
    }
    this.drone = null;
  }
}
