/**
 * Lydene til The Spider: tunge, tørre skritt, et dypt hvesende skrik når
 * hun blir sint, «thwip» når hun skyter nett, «splat» når de lander, et
 * vått plopp når hun legger egg, knas når de klekkes, susing når hun
 * spruter gift, og kjever som smeller.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class SpiderBossSounds {
  constructor(private readonly audio: AudioEngine) {}

  private at(x: number, y: number, z: number, ref = 6, max = 90): { ctx: AudioContext; out: PannerNode; t: number } | null {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return null;
    const out = this.audio.panner(x, y, z, ref, max);
    out.connect(this.audio.bus('sfx'));
    return { ctx, out, t: ctx.currentTime + 0.005 };
  }

  /** Et bein som settes ned: et dempet, tørt dunk. */
  step(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 4, 50);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 500, 160, 1, 0.002, 0.09, 0.12, 'brown');
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 2600, 0, 4, 0.001, 0.02, 0.04, 'white');
  }

  /** Lader et angrep: et langt, dypt hvesende «hhhsss». */
  hiss(x: number, y: number, z: number, dur = 0.7): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 1800, 3800, 1.2, 0.12, dur, 0.28, 'pink');
    noiseBurst(this.audio, a.out, a.t, 'highpass', 5000, 0, 1, 0.1, dur, 0.1, 'white');
  }

  /** Fase to: et skingrende skrik med knitring. */
  screech(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 10, 140);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sawtooth', 620, 1500, 0.16, 0.9);
    ping(a.ctx, a.out, a.t + 0.05, 'square', 930, 1900, 0.06, 0.8);
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 2200, 900, 1.5, 0.05, 1.2, 0.35, 'white');
    for (let i = 0; i < 14; i++) noiseBurst(this.audio, a.out, a.t + 0.1 + i * 0.07, 'bandpass', 3000 + Math.random() * 2000, 0, 6, 0.001, 0.025, 0.08, 'white');
  }

  /** Skyter en nettklump: «thwip». */
  shoot(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 3000, 900, 3, 0.002, 0.12, 0.16, 'white');
    ping(a.ctx, a.out, a.t, 'triangle', 1200, 500, 0.05, 0.1);
  }

  /** Nettet lander: et klissete «splat». */
  splat(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 4, 60);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 1400, 300, 1, 0.002, 0.16, 0.2, 'pink');
    ping(a.ctx, a.out, a.t, 'sine', 260, 120, 0.12, 0.12);
  }

  /** Du sitter fast i nettet. */
  stuck(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 2, 30);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 900, 2400, 2, 0.01, 0.3, 0.2, 'pink');
    ping(a.ctx, a.out, a.t, 'triangle', 500, 300, 0.08, 0.25);
  }

  /** Du rykker i nettet: et kort, klissete rusk. */
  struggle(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 2, 30);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 1200 + Math.random() * 900, 2600, 2, 0.004, 0.09, 0.14, 'pink');
    ping(a.ctx, a.out, a.t, 'triangle', 700 + Math.random() * 200, 420, 0.04, 0.08);
  }

  /** Legger egg: et vått plopp. */
  lay(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sine', 180, 520, 0.22, 0.18);
    noiseBurst(this.audio, a.out, a.t, 'lowpass', 900, 200, 1, 0.005, 0.2, 0.18, 'pink');
  }

  /** En eggsekk klekkes: knas og mange små klikk. */
  hatch(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 4, 60);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 1800, 700, 2, 0.002, 0.25, 0.25, 'white');
    for (let i = 0; i < 10; i++) noiseBurst(this.audio, a.out, a.t + 0.08 + Math.random() * 0.5, 'bandpass', 3200 + Math.random() * 2500, 0, 6, 0.001, 0.02, 0.07, 'white');
  }

  /** Giftsprut: et vått sus. */
  spray(x: number, y: number, z: number, dur: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 1400, 600, 0.9, 0.05, dur, 0.3, 'pink');
    for (let i = 0; i < 8; i++) noiseBurst(this.audio, a.out, a.t + i * (dur / 8), 'lowpass', 700, 200, 1, 0.003, 0.08, 0.08, 'brown');
  }

  /** Kjevene smeller sammen. */
  bite(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 1600, 0, 4, 0.001, 0.05, 0.4, 'white');
    noiseBurst(this.audio, a.out, a.t + 0.06, 'bandpass', 2100, 0, 4, 0.001, 0.05, 0.35, 'white');
    ping(a.ctx, a.out, a.t, 'square', 320, 160, 0.08, 0.1);
  }

  /** Et bein stikker ned i bakken: sus og et hardt dunk. */
  stab(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 6, 70);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t - 0.004, 'bandpass', 900, 2600, 1.5, 0.002, 0.08, 0.12, 'white');
    noiseBurst(this.audio, a.out, a.t + 0.06, 'lowpass', 420, 90, 1, 0.002, 0.22, 0.4, 'brown');
    noiseBurst(this.audio, a.out, a.t + 0.06, 'bandpass', 1900, 0, 3, 0.001, 0.04, 0.2, 'white');
    ping(a.ctx, a.out, a.t + 0.06, 'sine', 110, 45, 0.25, 0.2);
  }

  /** En nettvegg rives ned. */
  tear(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 4, 60);
    if (!a) return;
    noiseBurst(this.audio, a.out, a.t, 'highpass', 2000, 0, 1, 0.005, 0.35, 0.18, 'white');
    for (let i = 0; i < 5; i++) ping(a.ctx, a.out, a.t + i * 0.05, 'triangle', 1400 - i * 150, 600, 0.03, 0.06);
  }

  hurt(x: number, y: number, z: number): void {
    const a = this.at(x, y, z);
    if (!a) return;
    const f = 500 + Math.random() * 150;
    ping(a.ctx, a.out, a.t, 'sawtooth', f, f * 1.6, 0.06, 0.18);
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 2500, 0, 2, 0.002, 0.1, 0.12, 'white');
  }

  /** Dør: et langt, synkende skrik og tørt knas. */
  die(x: number, y: number, z: number): void {
    const a = this.at(x, y, z, 10, 140);
    if (!a) return;
    ping(a.ctx, a.out, a.t, 'sawtooth', 1300, 140, 0.18, 1.6);
    noiseBurst(this.audio, a.out, a.t, 'bandpass', 1800, 400, 1.5, 0.02, 1.4, 0.3, 'pink');
    for (let i = 0; i < 12; i++) noiseBurst(this.audio, a.out, a.t + 0.2 + Math.random() * 1.2, 'bandpass', 2500 + Math.random() * 2000, 0, 6, 0.001, 0.03, 0.08, 'white');
  }
}
