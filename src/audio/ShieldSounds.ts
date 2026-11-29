/**
 * Lyder for kraftskjoldet: en glassaktig, stigende klang når det settes opp,
 * en rolig summing mens det står, klingende «pling» når noe preller av, og
 * et lite «pop» når det forsvinner.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class ShieldSounds {
  private hum: { gain: GainNode; trem: OscillatorNode; oscs: OscillatorNode[] } | null = null;

  constructor(private readonly audio: AudioEngine) {}

  /** Skjoldet settes opp. */
  raise(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    // Sus som stiger
    noiseBurst(this.audio, out, t, 'bandpass', 500, 3200, 1.4, 0.12, 0.3, 0.22, 'pink');
    // Akkord som ringer opp, tone for tone
    [392, 523.3, 659.3, 784].forEach((f, i) => {
      const at = t + i * 0.045;
      ping(ctx, out, at, 'sine', f * 0.5, f, 0.06, 1.1);
      ping(ctx, out, at, 'triangle', f * 2, f * 2, 0.018, 0.7);
    });
    this.startHum();
  }

  /** Skjoldet forsvinner. `broke` = det ble knust av treff. */
  lower(broke: boolean): void {
    this.stopHum();
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    if (broke) {
      // Glass som brister
      noiseBurst(this.audio, out, t, 'highpass', 2500, 0, 0.8, 0.002, 0.5, 0.35, 'white');
      for (let i = 0; i < 9; i++) {
        ping(ctx, out, t + Math.random() * 0.25, 'sine', 1800 + Math.random() * 3000, 0, 0.03 + Math.random() * 0.03, 0.3 + Math.random() * 0.3);
      }
      ping(ctx, out, t, 'sine', 300, 90, 0.18, 0.5);
    } else {
      // Mykt «pop» og en klang som synker
      ping(ctx, out, t, 'sine', 900, 220, 0.12, 0.25);
      noiseBurst(this.audio, out, t, 'bandpass', 2400, 600, 1.2, 0.005, 0.18, 0.12, 'pink');
      [784, 587.3, 392].forEach((f, i) => ping(ctx, out, t + 0.03 + i * 0.05, 'sine', f, f, 0.035, 0.5));
    }
  }

  /** Noe preller av skjoldet i (x, y, z). `strength` 0–1. */
  deflect(x: number, y: number, z: number, strength: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 5, 90);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    const k = Math.min(1, Math.max(0.15, strength));
    const base = 520 + Math.random() * 160;
    ping(ctx, p, t, 'sine', base * 2.2, base, 0.22 * k, 0.6);
    ping(ctx, p, t, 'sine', base * 3.01, base * 3.01, 0.08 * k, 0.9);
    ping(ctx, p, t, 'triangle', base * 4.2, base * 4.2, 0.04 * k, 0.4);
    noiseBurst(this.audio, p, t, 'bandpass', 3000, 1200, 2, 0.002, 0.12, 0.2 * k, 'white');
  }

  /** Lav summing mens skjoldet står. `level` 0–1 (svakere når skjoldet er nesten tomt). */
  setLevel(level: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.hum) return;
    this.hum.gain.gain.setTargetAtTime(0.025 + 0.035 * level, ctx.currentTime, 0.2);
    this.hum.trem.frequency.setTargetAtTime(level < 0.25 ? 9 : 3.5, ctx.currentTime, 0.3);
  }

  private startHum(): void {
    const ctx = this.audio.ctx;
    if (!ctx || this.hum) return;
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.06, t + 0.4);
    // Svak skjelving i lyden
    const trem = ctx.createOscillator();
    trem.frequency.value = 3.5;
    const tremGain = ctx.createGain();
    tremGain.gain.value = 0.012;
    trem.connect(tremGain).connect(gain.gain);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const oscs = [196, 293.7, 197.2].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 1 ? 'triangle' : 'sine';
      o.frequency.value = f;
      o.connect(lp);
      o.start(t);
      return o;
    });
    lp.connect(gain).connect(this.audio.bus('sfx'));
    trem.start(t);
    this.hum = { gain, trem, oscs };
  }

  private stopHum(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.hum) return;
    const t = ctx.currentTime;
    const h = this.hum;
    h.gain.gain.cancelScheduledValues(t);
    h.gain.gain.setTargetAtTime(0, t, 0.06);
    for (const o of h.oscs) o.stop(t + 0.4);
    h.trem.stop(t + 0.4);
    this.hum = null;
  }
}
