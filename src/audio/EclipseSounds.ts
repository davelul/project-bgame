/**
 * Lydene til ultimaten Eclipse, laget med Web Audio (ingen lydfiler):
 *
 * - Et episk dommedagskor: fire stemmer, hver av to litt forstemte
 *   sagtann-oscillatorer gjennom tre formantfiltre («Aah» som lysner mot
 *   «Ah/Ee» på toppen), med lang katedralklang. D-moll, B♭, G-moll, A7.
 * - Dype messinghorn og sub-bass som sveller inn når sola formørkes.
 * - Rumling og knirk mens trær og steiner rives opp og smeller i kloden.
 * - Et øyeblikks vakuum rett før slippet, en fallende vind, og så et
 *   massivt sub-dropp, metallisk klang og jordskjelv når planeten treffer.
 *
 * Koret spilles etter tidslinja i magic/eclipseMath (ECLIPSE_T). Alt går
 * gjennom én hovedkanal, så det kan tones ut hvis formelen brytes.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';
import { ECLIPSE_T } from '../magic/eclipseMath';

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Akkordene (MIDI-toner, fire stemmer) og når de begynner (s). */
const CHORDS: [number, number[]][] = [
  [0.15, [50, 57, 62, 65]], // D-moll
  [1.45, [46, 58, 62, 65]], // B♭
  [2.65, [43, 58, 62, 67]], // G-moll
  [3.75, [45, 57, 61, 67]], // A7
  [4.45, [45, 57, 64, 69]], // A, åpen og høy: klimaks
];

export class EclipseSounds {
  private master: GainNode | null = null;
  private nodes: AudioScheduledSourceNode[] = [];
  private start0 = 0;

  constructor(private readonly audio: AudioEngine) {}

  private get ok(): boolean {
    return !!this.audio.ctx && this.audio.ready;
  }

  /** En lang klang (enkel katedral): noen forsinkelser med tilbakekobling og myk diskant. */
  private hall(ctx: AudioContext, out: AudioNode): AudioNode {
    const input = ctx.createGain();
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2600;
    for (const [time, fb] of [[0.083, 0.62], [0.131, 0.58], [0.197, 0.55], [0.271, 0.5]] as const) {
      const d = ctx.createDelay(1);
      d.delayTime.value = time;
      const g = ctx.createGain();
      g.gain.value = fb;
      input.connect(d);
      d.connect(damp);
      d.connect(g).connect(d);
    }
    damp.connect(wet).connect(out);
    input.connect(out);
    return input;
  }

  /** Kanaliseringen begynner: hele koret, messingen og rumlingen planlegges etter tidslinja. */
  begin(): void {
    if (!this.ok) return;
    this.stopAll(0);
    const ctx = this.audio.ctx!;
    const master = ctx.createGain();
    master.gain.value = 1;
    master.connect(this.audio.bus('sfx'));
    this.master = master;
    const t0 = ctx.currentTime + 0.02;
    this.start0 = t0;
    const T = ECLIPSE_T;
    const hush = t0 + T.hush;
    const room = this.hall(ctx, master);

    // Koret
    const choir = ctx.createGain();
    choir.gain.setValueAtTime(0, t0);
    choir.gain.linearRampToValueAtTime(0.05, t0 + 1.2);
    choir.gain.linearRampToValueAtTime(0.085, t0 + 3.2);
    choir.gain.linearRampToValueAtTime(0.13, hush - 0.05);
    choir.gain.setValueAtTime(0.13, hush - 0.05);
    choir.gain.linearRampToValueAtTime(0, hush + 0.02);
    const formants = [
      [650, 1100, 2600],
      [700, 1220, 2800],
    ];
    const fIn = ctx.createGain();
    for (let k = 0; k < 3; k++) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = k === 0 ? 6 : 9;
      f.frequency.setValueAtTime(formants[0]![k]!, t0);
      // Lysner mot «Ah/Ee» på klimaks
      f.frequency.linearRampToValueAtTime(formants[1]![k]! * (k === 1 ? 1.35 : 1), hush);
      const g = ctx.createGain();
      g.gain.value = k === 0 ? 1 : k === 1 ? 0.6 : 0.3;
      fIn.connect(f).connect(g).connect(choir);
    }
    choir.connect(room);
    for (let v = 0; v < 4; v++) {
      for (const det of [-8, 8]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.detune.value = det + (v - 1.5) * 1.5;
        for (const [at, notes] of CHORDS) {
          const f = midi(notes[v]!);
          o.frequency.setTargetAtTime(f, t0 + at, 0.08);
        }
        o.frequency.setValueAtTime(midi(CHORDS[0]![1][v]!), t0);
        // Vibrato
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 4.6 + v * 0.3;
        const lg = ctx.createGain();
        lg.gain.value = 6;
        lfo.connect(lg).connect(o.detune);
        o.connect(fIn);
        o.start(t0);
        o.stop(hush + 0.1);
        lfo.start(t0);
        lfo.stop(hush + 0.1);
        this.nodes.push(o, lfo);
      }
    }

    // Messing og sub-bass som sveller inn med formørkelsen
    const brass = ctx.createGain();
    brass.gain.setValueAtTime(0, t0 + T.darkFrom);
    brass.gain.linearRampToValueAtTime(0.14, t0 + T.darkFrom + 1.2);
    brass.gain.linearRampToValueAtTime(0.1, t0 + 3.6);
    brass.gain.linearRampToValueAtTime(0.16, hush - 0.05);
    brass.gain.linearRampToValueAtTime(0, hush + 0.02);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(160, t0 + T.darkFrom);
    lp.frequency.linearRampToValueAtTime(900, t0 + T.darkFrom + 1.4);
    lp.frequency.linearRampToValueAtTime(520, t0 + 3.4);
    lp.frequency.linearRampToValueAtTime(1300, hush);
    lp.connect(brass).connect(room);
    for (const [f, type, g] of [[midi(38), 'sawtooth', 0.6], [midi(38) * 1.003, 'sawtooth', 0.6], [midi(26), 'sine', 1.6], [midi(45), 'sawtooth', 0.3]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t0);
      // Bassen følger grunntonen i akkordene
      for (const [at, notes] of CHORDS) o.frequency.setTargetAtTime(f * Math.pow(2, (notes[0]! - 50) / 12), t0 + at, 0.1);
      const gg = ctx.createGain();
      gg.gain.value = g;
      o.connect(gg).connect(type === 'sine' ? brass : lp);
      o.start(t0 + T.darkFrom - 0.05);
      o.stop(hush + 0.1);
      this.nodes.push(o);
    }

    // Jorda rives opp: en lav, voksende rumling
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.audio.noiseBuffer('brown');
    rumble.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = 'lowpass';
    rf.frequency.value = 180;
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0, t0 + T.gatherFrom - 0.3);
    rg.gain.linearRampToValueAtTime(0.35, t0 + T.gatherTo - 0.2);
    rg.gain.linearRampToValueAtTime(0, hush + 0.02);
    rumble.connect(rf).connect(rg).connect(master);
    rumble.start(t0 + T.gatherFrom - 0.3);
    rumble.stop(hush + 0.1);
    this.nodes.push(rumble);

    // Oppstigningen: et lyst, gyllent sus og en klokke
    noiseBurst(this.audio, room, t0, 'bandpass', 900, 3800, 2, 0.6, 0.9, 0.06, 'pink');
    ping(ctx, room, t0 + 0.05, 'sine', midi(86), 0, 0.06, 2.4);
    ping(ctx, room, t0 + 0.08, 'triangle', midi(93), 0, 0.03, 2);
  }

  /** En bit smeller inn i kloden: et tungt dunk og knirk av tre (posisjon i verden). */
  thud(x: number, y: number, z: number, tree: boolean): void {
    if (!this.ok || !this.master) return;
    const ctx = this.audio.ctx!;
    const p = this.audio.panner(x, y, z, 15, 200);
    p.connect(this.master);
    const t = ctx.currentTime + 0.01;
    ping(ctx, p, t, 'sine', 120, 45, 0.25, 0.4);
    noiseBurst(this.audio, p, t, 'lowpass', 700, 120, 1, 0.003, 0.25, 0.2, 'brown');
    if (tree) noiseBurst(this.audio, p, t + 0.02, 'bandpass', 420, 260, 8, 0.03, 0.35, 0.08, 'white');
  }

  /** Slippet: han slår hånden ned, og kloden styrter med en dyp, fallende vind. */
  release(): void {
    if (!this.ok || !this.master) return;
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime + 0.005;
    const fall = ECLIPSE_T.impact - ECLIPSE_T.release;
    noiseBurst(this.audio, this.master, t, 'bandpass', 2400, 200, 1.4, fall * 0.85, 0.2, 0.32, 'pink');
    noiseBurst(this.audio, this.master, t, 'lowpass', 300, 1200, 0.7, fall * 0.9, 0.12, 0.3, 'brown');
    ping(ctx, this.master, t, 'sawtooth', 220, 0, 0.05, 0.25);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(60, t + fall);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + fall * 0.9);
    g.gain.linearRampToValueAtTime(0, t + fall);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + fall + 0.05);
    this.nodes.push(o);
  }

  /** Nedslaget: et massivt sub-dropp, metallisk klang og jordskjelv. */
  impact(): void {
    if (!this.ok) return;
    const ctx = this.audio.ctx!;
    const out = this.master ?? this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    noiseBurst(this.audio, out, t, 'highpass', 4000, 600, 0.7, 0.002, 0.3, 0.6, 'white');
    noiseBurst(this.audio, out, t, 'lowpass', 1200, 40, 0.8, 0.005, 2.4, 0.9, 'brown');
    noiseBurst(this.audio, out, t + 0.1, 'lowpass', 260, 50, 0.6, 0.4, 3.2, 0.5, 'brown');
    ping(ctx, out, t, 'sine', 110, 28, 0.9, 2.6);
    ping(ctx, out, t, 'sine', 55, 22, 0.8, 3.2);
    ping(ctx, out, t, 'sawtooth', 160, 40, 0.2, 0.8);
    // Metallisk klang, som en enorm gong
    for (const [f, g, d] of [[311, 0.06, 3.4], [523, 0.05, 2.8], [740, 0.035, 2.4], [1046, 0.025, 2], [1661, 0.015, 1.6]] as const) ping(ctx, out, t + 0.02, 'sine', f, f * 0.985, g, d);
    // Steinregn som faller ned etterpå
    for (let i = 0; i < 16; i++) noiseBurst(this.audio, out, t + 0.6 + i * 0.12 + Math.random() * 0.1, 'bandpass', 500 + Math.random() * 900, 0, 2, 0.002, 0.12, 0.08 + Math.random() * 0.08, 'brown');
    // Sola bryter fram: en mild, varm akkord
    const end = t + (ECLIPSE_T.clearFrom - ECLIPSE_T.impact);
    for (const n of [62, 66, 69, 74]) ping(ctx, out, end + 0.4, 'sine', midi(n), 0, 0.025, 3.5);
  }

  /** Formelen brytes: alt tones ut, og et dypt, synkende sukk. */
  breakOff(): void {
    if (!this.ok) return;
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime + 0.005;
    if (this.master) {
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(this.master.gain.value, t);
      this.master.gain.linearRampToValueAtTime(0, t + 0.5);
    }
    this.stopAll(0.6);
    const out = this.audio.bus('sfx');
    ping(ctx, out, t, 'sine', 196, 49, 0.18, 1.2);
    noiseBurst(this.audio, out, t, 'bandpass', 1800, 200, 1.2, 0.02, 0.9, 0.12, 'pink');
  }

  private stopAll(after: number): void {
    const ctx = this.audio.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + after;
    for (const n of this.nodes) {
      try {
        n.stop(t);
      } catch {
        /* allerede stoppet */
      }
    }
    this.nodes = [];
    if (after === 0 && this.master) {
      this.master.disconnect();
      this.master = null;
    }
  }

  /** Hvor lenge siden koret begynte (s), til testing. */
  get elapsed(): number {
    return this.audio.ctx ? this.audio.ctx.currentTime - this.start0 : 0;
  }
}
