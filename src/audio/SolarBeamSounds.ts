/**
 * Lydene til Solstråle (Solar Beam), laget med Web Audio (ingen lydfiler):
 *
 * - Lading (`startWindup`): stigende krystall-overtoner og mykt suge-brus.
 * - Tenning (`ignite`): gyllent akkordstøt + kontinuerlig, varm plasma-dur
 *   med lett filtrert knitring i 3D der strålen treffer bakken/fiender.
 * - Stopp (`stop`): myk uttoning uten klikk.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';

export class SolarBeamSounds {
  private master: GainNode | null = null;
  private impactPanner: PannerNode | null = null;
  private sources: AudioScheduledSourceNode[] = [];
  private active = false;

  constructor(private readonly audio: AudioEngine) {}

  private get ok(): boolean {
    return !!this.audio.ctx && this.audio.ready;
  }

  /** Kort, stigende gyllen lading ved stavkrystallen (0.25 s). */
  startWindup(): void {
    if (!this.ok) return;
    this.stop(0.03);
    const ctx = this.audio.ctx!;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    ping(ctx, out, t, 'triangle', 330, 880, 0.14, 0.28);
    ping(ctx, out, t, 'sine', 495, 1320, 0.1, 0.27);
    noiseBurst(this.audio, out, t, 'bandpass', 500, 2400, 1.8, 0.14, 0.14, 0.18, 'pink');
  }

  /** Strålen tenner: gyllen akkord-punch + levende sol-dur som varer til `stop()`. */
  ignite(x: number, y: number, z: number): void {
    if (!this.ok) return;
    this.stop(0.02);
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime + 0.005;
    const bus = this.audio.bus('sfx');

    // Gyllent tenningsstøt (sub + sol-kvint A3/E4/A4 + krystallklang)
    ping(ctx, bus, t, 'sine', 120, 48, 0.55, 0.34);
    ping(ctx, bus, t, 'triangle', 220, 218, 0.22, 0.28);
    ping(ctx, bus, t, 'sine', 440, 440, 0.16, 0.32);
    ping(ctx, bus, t, 'sine', 659.25, 662, 0.11, 0.36);
    noiseBurst(this.audio, bus, t, 'bandpass', 1800, 700, 0.9, 0.005, 0.24, 0.36, 'white');

    // Kontinuerlig stråle-kanal
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t);
    master.gain.exponentialRampToValueAtTime(0.32, t + 0.06);
    master.connect(bus);
    this.master = master;
    this.sources = [];
    this.active = true;

    // Varm, resonant plasma-dur (to lett forstemte sagtenner + sub-sinus gjennom lowpass)
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 920;
    lp.Q.value = 2.4;
    lp.connect(master);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 110; // A2
    const g1 = ctx.createGain();
    g1.gain.value = 0.26;
    osc1.connect(g1).connect(lp);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.value = 165.6; // E3 (svakt forstemt for liv)
    const g2 = ctx.createGain();
    g2.gain.value = 0.2;
    osc2.connect(g2).connect(lp);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 55;
    const gSub = ctx.createGain();
    gSub.gain.value = 0.35;
    sub.connect(gSub).connect(master);

    // Sol-skimmer overtone
    const shimmer = ctx.createOscillator();
    shimmer.type = 'triangle';
    shimmer.frequency.value = 441.5;
    const gShim = ctx.createGain();
    gShim.gain.value = 0.09;
    shimmer.connect(gShim).connect(master);

    // Kontinuerlig plasma-brus i 3D der strålen treffer bakken/fiender
    const noise = ctx.createBufferSource();
    noise.buffer = this.audio.noiseBuffer('pink');
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1350;
    bp.Q.value = 1.2;
    const gNoise = ctx.createGain();
    gNoise.gain.value = 0.55;
    const panner = this.audio.panner(x, y, z, 6, 120);
    noise.connect(bp).connect(gNoise).connect(panner).connect(master);
    this.impactPanner = panner;

    for (const s of [osc1, osc2, sub, shimmer, noise]) {
      s.start(t);
      this.sources.push(s);
    }
  }

  /** Flytter 3D-sydingen til der strålen treffer nå, og lager små sol-gnistklikk. */
  updateImpact(dt: number, x: number, y: number, z: number): void {
    if (!this.active || !this.ok || !this.impactPanner) return;
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime;
    this.impactPanner.positionX.setTargetAtTime(x, t, 0.05);
    this.impactPanner.positionY.setTargetAtTime(y, t, 0.05);
    this.impactPanner.positionZ.setTargetAtTime(z, t, 0.05);
    if (Math.random() < dt * 16) {
      noiseBurst(
        this.audio,
        this.impactPanner,
        t + 0.005,
        'bandpass',
        1800 + Math.random() * 3200,
        0,
        2.5,
        0.001,
        0.015 + Math.random() * 0.025,
        0.18 + Math.random() * 0.16,
        'white',
      );
    }
  }

  /** Toner ut solstrålen mykt. */
  stop(fade = 0.16): void {
    if (!this.master) {
      this.active = false;
      return;
    }
    const ctx = this.audio.ctx;
    const master = this.master;
    const sources = this.sources;
    this.master = null;
    this.impactPanner = null;
    this.sources = [];
    this.active = false;
    if (!ctx) return;
    const t = ctx.currentTime;
    try {
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t);
      master.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    } catch {
      /* kan forekomme hvis AudioContext er suspendert */
    }
    const stopAt = t + fade + 0.04;
    for (const s of sources) {
      try {
        s.stop(stopAt);
      } catch {
        /* allerede stoppet */
      }
    }
  }
}
