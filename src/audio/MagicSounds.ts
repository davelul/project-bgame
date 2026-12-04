/**
 * Lyder for magi og ting i verden: kraftstøtet når det skytes og når det
 * smeller, og dunk når tønner og kasser treffer noe. Lyder i verden kommer
 * fra riktig sted (3D-lyd).
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst } from './noise';

export class MagicSounds {
  constructor(private readonly audio: AudioEngine) {}

  /** «Zwiiip» når kraftstøtet skytes ut fra staven. */
  cast(): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const out = this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    // Stigende tone med litt vibrato
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.exponentialRampToValueAtTime(1100, t + 0.18);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1200, t);
    lp.frequency.exponentialRampToValueAtTime(4000, t + 0.15);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    osc.connect(lp).connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.3);
    // Glitrende topp
    const s = ctx.createOscillator();
    s.type = 'sine';
    s.frequency.setValueAtTime(1800, t);
    s.frequency.exponentialRampToValueAtTime(3200, t + 0.2);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0, t);
    sg.gain.linearRampToValueAtTime(0.06, t + 0.01);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    s.connect(sg).connect(out);
    s.start(t);
    s.stop(t + 0.3);
    // Luft-sus
    this.noise(out, t, 'bandpass', 900, 3000, 1.2, 0.02, 0.22, 0.16, 'pink');
  }

  /** Root Spikes varsler: en lav rumling i bakken som stiger mot utbruddet. */
  rootRumble(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 5, 60);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    this.noise(p, t, 'lowpass', 90, 320, 1.2, 0.22, 0.14, 0.34, 'brown');
  }

  /**
   * Root Spikes bryter opp: et dypt dunk i jorda, treverk som knekker og
   * sprekker i rask rekkefølge, og jord som drysser ned etterpå.
   */
  rootBurst(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 5, 70);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    // Dunket: jorda som sprekker
    this.noise(p, t, 'lowpass', 420, 60, 0.9, 0.003, 0.26, 0.6, 'brown');
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(p);
    o.start(t);
    o.stop(t + 0.32);
    // Treverket: korte, tørre knekk i litt ulik tone, tett etter hverandre
    for (let k = 0; k < 6; k++) {
      const at = t + 0.01 + k * 0.022 + Math.random() * 0.02;
      const f = 900 + Math.random() * 1900;
      this.noise(p, at, 'bandpass', f, f * 0.6, 3.5, 0.001, 0.035 + Math.random() * 0.03, 0.16, 'white');
    }
    // Jord og småstein som drysser ned
    this.noise(p, t + 0.16, 'highpass', 2600, 1400, 0.6, 0.05, 0.4, 0.05, 'pink');
  }

  /**
   * Lynet i Chain Spark slår i et monster: et kort, tørt smekk med et snerr av
   * strøm bak. `link` er hvilket ledd i kjeden det er (0 er det første og
   * sterkeste); tonen stiger litt for hvert hopp.
   */
  sparkZap(x: number, y: number, z: number, link: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 4, 55);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    const first = link === 0;
    const vol = first ? 1 : 0.6;
    // Smekket: en skarp, lys støt som faller fort
    this.noise(p, t, 'highpass', 5200, 1800, 0.7, 0.001, first ? 0.09 : 0.06, 0.2 * vol, 'white');
    // Strømmen: en sagtann som snerrer nedover, hakket opp så den knitrer
    const f = (first ? 420 : 520) * Math.pow(2, Math.min(8, link) / 12);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 2.2, t);
    o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.14);
    const chop = ctx.createOscillator();
    chop.type = 'square';
    chop.frequency.setValueAtTime(58 + Math.random() * 30, t);
    const chopGain = ctx.createGain();
    chopGain.gain.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.075 * vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    const tremolo = ctx.createGain();
    tremolo.gain.value = 0.5;
    chop.connect(chopGain).connect(tremolo.gain);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    o.connect(hp).connect(tremolo).connect(g).connect(p);
    o.start(t);
    chop.start(t);
    o.stop(t + 0.18);
    chop.stop(t + 0.18);
    // Det første slaget får et lite dunk under, så det kjennes at lynet går ut
    if (first) this.noise(p, t, 'lowpass', 700, 120, 0.8, 0.002, 0.12, 0.2, 'brown');
  }

  /** Et lyst, glassaktig «tink» når en kule i bane (Arcane Orbs) treffer et monster. */
  orbHit(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 3, 40);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    // Litt ulik tone hver gang, så mange treff på rad ikke høres ut som en maskin
    const f = 1250 * Math.pow(2, Math.floor(Math.random() * 5) / 12);
    for (const [mul, vol, len] of [[1, 0.11, 0.16], [2.01, 0.05, 0.1]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * mul, t);
      o.frequency.exponentialRampToValueAtTime(f * mul * 1.25, t + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(p);
      o.start(t);
      o.stop(t + len + 0.02);
    }
    // Et lite dunk under, så treffet kjennes
    this.noise(p, t, 'lowpass', 900, 200, 0.8, 0.002, 0.07, 0.12, 'brown');
  }

  /** Smellet når kraftstøtet treffer. */
  impact(x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const p = this.audio.panner(x, y, z, 5, 120);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    // Dypt dunk
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc.connect(g).connect(p);
    osc.start(t);
    osc.stop(t + 0.55);
    // Trykkbølge og knitring
    this.noise(p, t, 'lowpass', 1800, 300, 0.8, 0.003, 0.45, 0.7, 'brown');
    this.noise(p, t + 0.01, 'highpass', 3000, 0, 0.7, 0.002, 0.18, 0.18, 'white');
    // Magisk etterklang
    for (const [f, d] of [[880, 0.05], [1318, 0.09], [1760, 0.13]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.setValueAtTime(0, t + d);
      og.gain.linearRampToValueAtTime(0.05, t + d + 0.01);
      og.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.6);
      o.connect(og).connect(p);
      o.start(t + d);
      o.stop(t + d + 0.65);
    }
  }

  /** Tre som dunker i noe. `strength` 0–1. Tønner klinger dypere enn kasser. */
  woodKnock(x: number, y: number, z: number, strength: number, hollow: boolean): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const k = Math.min(1, Math.max(0, strength));
    const p = this.audio.panner(x, y, z, 3, 60);
    p.connect(this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.005;
    const v = 0.9 + Math.random() * 0.2;
    const base = (hollow ? 150 : 230) * v;
    // Kort resonans (treklang)
    for (const [mul, gain] of [[1, 0.5], [2.3, 0.18], [3.9, 0.08]] as const) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(base * mul * 1.05, t);
      o.frequency.exponentialRampToValueAtTime(base * mul, t + 0.05);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0, t);
      og.gain.linearRampToValueAtTime(gain * (0.15 + k * 0.85), t + 0.003);
      og.gain.exponentialRampToValueAtTime(0.0001, t + (hollow ? 0.3 : 0.16));
      o.connect(og).connect(p);
      o.start(t);
      o.stop(t + 0.35);
    }
    this.noise(p, t, 'bandpass', 900 * v, 0, 1.5, 0.002, 0.06, 0.25 * (0.2 + k * 0.8), 'white');
  }

  private noise(
    out: AudioNode,
    t: number,
    type: BiquadFilterType,
    f0: number,
    f1: number,
    q: number,
    attack: number,
    decay: number,
    gain: number,
    kind: 'white' | 'pink' | 'brown',
  ): void {
    noiseBurst(this.audio, out, t, type, f0, f1, q, attack, decay, gain, kind);
  }
}
