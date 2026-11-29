/**
 * Lyder for ildkula: et brølende «fwoosh» når den skytes, og et dypt smell
 * med knitrende flammer når den treffer.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class FireSounds {
  /** Brølet fra en brann som pågår (én lydkilde som flyttes dit brannen er). */
  private blaze: { gain: GainNode; panner: PannerNode; filter: BiquadFilterNode } | null = null;

  constructor(private readonly audio: AudioEngine) {}

  /**
   * Hvor kraftig brannen er (0–1) og hvor den er. Kalles jevnlig. Lager et
   * dovent brus og knitring fra stedet.
   */
  setBlaze(intensity: number, x: number, y: number, z: number, dt: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    if (!this.blaze) {
      if (intensity <= 0) return;
      const src = ctx.createBufferSource();
      src.buffer = this.audio.noiseBuffer('brown');
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 500;
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = this.audio.panner(x, y, z, 8, 140);
      src.connect(filter).connect(gain).connect(panner).connect(this.audio.bus('sfx'));
      src.start();
      this.blaze = { gain, panner, filter };
    }
    const t = ctx.currentTime;
    const k = Math.min(1, Math.max(0, intensity));
    this.blaze.gain.gain.setTargetAtTime(k * 0.7, t, 0.4);
    this.blaze.filter.frequency.setTargetAtTime(350 + k * 700 + Math.random() * 150, t, 0.2);
    this.blaze.panner.positionX.setTargetAtTime(x, t, 0.3);
    this.blaze.panner.positionY.setTargetAtTime(y, t, 0.3);
    this.blaze.panner.positionZ.setTargetAtTime(z, t, 0.3);
    // Knitring: flere klikk jo større brannen er
    const clicks = k * 30 * dt;
    let n = Math.floor(clicks) + (Math.random() < clicks % 1 ? 1 : 0);
    while (n-- > 0) {
      const d = Math.random() * dt;
      noiseBurst(this.audio, this.blaze.panner, t + 0.01 + d, 'bandpass', 1200 + Math.random() * 5000, 0, 3, 0.001, 0.008 + Math.random() * 0.03, (0.08 + Math.random() * 0.22) * (0.4 + k * 0.6), 'white');
    }
    // Av og til et dypere knekk (en grein som brenner av)
    if (Math.random() < k * dt * 0.6) {
      noiseBurst(this.audio, this.blaze.panner, t + 0.01, 'bandpass', 700, 0, 1.5, 0.001, 0.06, 0.35 * k, 'white');
      ping(ctx, this.blaze.panner, t + 0.01, 'triangle', 240, 200, 0.06 * k, 0.12);
    }
  }

  cast(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    // Flammen tar fyr: brus som stiger
    noiseBurst(this.audio, out, t, 'lowpass', 250, 1600, 0.9, 0.06, 0.45, 0.55, 'brown');
    noiseBurst(this.audio, out, t, 'bandpass', 700, 2400, 0.8, 0.03, 0.35, 0.2, 'pink');
    // Lav, varm tone under
    ping(ctx, out, t, 'sawtooth', 70, 110, 0.06, 0.35);
    this.crackle(out, t, 0.4, 6, 0.1);
  }

  explode(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 6, 160);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    // Dypt smell
    ping(ctx, p, t, 'sine', 95, 28, 1.0, 0.8);
    ping(ctx, p, t, 'triangle', 55, 30, 0.35, 0.6);
    noiseBurst(this.audio, p, t, 'lowpass', 2200, 180, 0.7, 0.004, 0.9, 1.0, 'brown');
    noiseBurst(this.audio, p, t, 'highpass', 2500, 0, 0.7, 0.002, 0.15, 0.25, 'white');
    // Flammene brøler og dør ut
    noiseBurst(this.audio, p, t + 0.05, 'bandpass', 600, 250, 0.6, 0.12, 1.4, 0.45, 'pink');
    this.crackle(p, t + 0.08, 1.6, 22, 0.16);
  }

  /** Knitring: mange korte klikk spredt utover. */
  private crackle(out: AudioNode, t: number, length: number, count: number, gain: number): void {
    for (let i = 0; i < count; i++) {
      const d = Math.pow(Math.random(), 1.6) * length;
      const fade = 1 - d / length;
      noiseBurst(this.audio, out, t + d, 'bandpass', 1500 + Math.random() * 4500, 0, 3, 0.001, 0.01 + Math.random() * 0.025, gain * (0.4 + Math.random() * 0.6) * fade, 'white');
    }
  }
}
