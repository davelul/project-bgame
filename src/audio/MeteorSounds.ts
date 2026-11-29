/**
 * Lyder for meteoren: en dyp tone når den kalles ned, et brøl som vokser
 * mens den faller (og følger steinen), og et enormt smell med rumling og
 * steiner som regner ned.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class MeteorSounds {
  private roar: { panner: PannerNode; gain: GainNode; src: AudioBufferSourceNode; filter: BiquadFilterNode; whistle: OscillatorNode } | null = null;

  constructor(private readonly audio: AudioEngine) {}

  /** Du kaller den ned: en dyp, magisk tone. */
  call(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    ping(ctx, out, t, 'sine', 196, 98, 0.18, 1.2);
    ping(ctx, out, t + 0.02, 'triangle', 392, 294, 0.06, 0.9);
    noiseBurst(this.audio, out, t, 'bandpass', 300, 1800, 2, 0.4, 0.6, 0.12, 'pink');
  }

  /** Steinen begynner å falle i (x, y, z). Brølet vokser over `fall` sekunder. */
  start(x: number, y: number, z: number, fall: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    this.stop();
    const panner = this.audio.panner(x, y, z, 10, 300);
    panner.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.01;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.8, t + fall);
    gain.connect(panner);
    // Brølende luft: brun støy som blir lysere jo nærmere den kommer
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noiseBuffer('brown');
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(250, t);
    filter.frequency.exponentialRampToValueAtTime(2400, t + fall);
    src.connect(filter).connect(gain);
    src.start(t);
    // Plystring som synker
    const whistle = ctx.createOscillator();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(1400, t);
    whistle.frequency.exponentialRampToValueAtTime(380, t + fall);
    const wg = ctx.createGain();
    wg.gain.value = 0.05;
    whistle.connect(wg).connect(gain);
    whistle.start(t);
    this.roar = { panner, gain, src, filter, whistle };
  }

  /** Brølet følger steinen. */
  move(x: number, y: number, z: number): void {
    const p = this.roar?.panner;
    if (!p) return;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else p.setPosition(x, y, z);
  }

  /** Slutter å brøle (rett før smellet). */
  stop(): void {
    const r = this.roar;
    const ctx = this.audio.ctx;
    if (!r || !ctx) return;
    const t = ctx.currentTime;
    r.gain.gain.cancelScheduledValues(t);
    r.gain.gain.setValueAtTime(r.gain.gain.value, t);
    r.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    r.src.stop(t + 0.1);
    r.whistle.stop(t + 0.1);
    this.roar = null;
  }

  /** Smellet når den treffer. */
  impact(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    this.stop();
    const p = this.audio.panner(x, y, z, 14, 400);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    // Knall og et dypt, langt dunk
    noiseBurst(this.audio, p, t, 'highpass', 1800, 0, 0.7, 0.002, 0.25, 0.6, 'white');
    ping(ctx, p, t, 'sine', 80, 24, 1.4, 1.8);
    ping(ctx, p, t, 'triangle', 46, 22, 0.6, 1.4);
    noiseBurst(this.audio, p, t, 'lowpass', 2600, 120, 0.7, 0.005, 1.6, 1.4, 'brown');
    // Rumling som ruller videre
    noiseBurst(this.audio, p, t + 0.1, 'lowpass', 400, 60, 1, 0.3, 2.8, 0.8, 'brown');
    // Jord og stein som regner ned
    for (let i = 0; i < 40; i++) {
      const d = 0.4 + Math.pow(Math.random(), 0.8) * 2.4;
      const fade = 1 - d / 3;
      noiseBurst(this.audio, p, t + d, 'bandpass', 600 + Math.random() * 2500, 0, 2.5, 0.002, 0.03 + Math.random() * 0.06, 0.18 * fade * (0.4 + Math.random() * 0.6), 'white');
    }
  }
}
