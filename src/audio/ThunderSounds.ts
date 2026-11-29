/**
 * Torden: et skarpt knall når lynet slår ned nær deg, og en lang, dyp
 * rumling som ruller over himmelen. Langt unna hører du bare rumlingen,
 * og den kommer litt etter glimtet (lyden går saktere enn lyset).
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst } from './noise';

export class ThunderSounds {
  constructor(private readonly audio: AudioEngine) {}

  /** Lynet slo ned i (x, y, z), `dist` meter unna, og lyden når fram etter `delay` sekunder. */
  strike(x: number, y: number, z: number, dist: number, delay: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const t = ctx.currentTime + 0.01 + delay;
    const near = Math.max(0, 1 - dist / 45);
    const loud = 0.35 + 0.65 * Math.max(0, 1 - dist / 140);
    const panner = this.audio.panner(x, Math.min(y + 8, 40), z, 40, 600);
    panner.connect(this.audio.bus('sfx'));

    // Knallet: hvit støy som sprekker, bare når det er nært
    if (near > 0) {
      noiseBurst(this.audio, panner, t, 'highpass', 1800, 600, 0.7, 0.002, 0.35, 0.9 * near, 'white');
      noiseBurst(this.audio, panner, t + 0.01, 'lowpass', 2400, 180, 0.8, 0.004, 0.8, 1.1 * near, 'pink');
    }

    // Rumlingen: brun støy som buldrer i flere bølger
    const len = 3.5 + Math.random() * 2.5 + (1 - near) * 1.5;
    const src = ctx.createBufferSource();
    src.buffer = this.audio.noiseBuffer('brown');
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(near > 0.3 ? 900 : 380, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    // Langt unna bygger rumlingen seg opp; nært smeller den med en gang
    g.gain.exponentialRampToValueAtTime(1.1 * loud, t + (near > 0.3 ? 0.05 : 0.5));
    let at = t + 0.6;
    while (at < t + len - 0.8) {
      // Nye bølger av buldring
      const peak = loud * (0.5 + Math.random() * 0.6) * (1 - (at - t) / len);
      g.gain.exponentialRampToValueAtTime(Math.max(0.02, peak), at + 0.25);
      at += 0.5 + Math.random() * 0.8;
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(filter).connect(g).connect(panner);
    src.start(t, Math.random() * 3);
    src.stop(t + len + 0.1);
  }
}
