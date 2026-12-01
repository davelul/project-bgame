/**
 * Lydene til ultimaten Eclipse, laget med Web Audio (ingen lydfiler).
 *
 * Målet er at det skal låte som et rom fullt av folk og luft, ikke som et
 * keyboard:
 *
 * - Koret er fire stemmegrupper med fire sangere hver. Hver sanger har sin
 *   egen litt sure tone, sitt eget vibrato som kommer etter hvert, og driver
 *   sakte i tonehøyde. Lyden er en myk strupelyd (ikke sagtann) gjennom
 *   vokalfiltre, blandet med pust. Gruppene kommer inn etter hverandre.
 * - Alt står i en stor hall: ekte romklang (convolver) med flere sekunders
 *   hale, i stedet for korte ekko.
 * - Under ligger en dyp, skurrende drone, store trommer på hvert akkordskifte
 *   og et sug som vokser fram mot slippet.
 * - Treffet er ett tungt dunk, og så suges all lyd ut mens tiden står.
 *   Smellet etterpå er et skarpt knall, et langt sub-dropp og torden som
 *   ruller utover, mens trærne knaker og deiser i bakken.
 *
 * Koret spilles etter tidslinja i magic/eclipseMath (ECLIPSE_T). Alt går
 * gjennom én hovedkanal, så det kan tones ut hvis formelen brytes.
 */
import type { AudioEngine } from './AudioEngine';
import { noiseBurst, ping } from './noise';
import { ECLIPSE_T } from '../magic/eclipseMath';

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

/** Akkordene (MIDI-toner: bass, tenor, alt, sopran) og når de begynner (s). */
const CHORDS: [number, number[]][] = [
  [0.15, [38, 53, 57, 62]], // D-moll
  [1.45, [34, 53, 58, 62]], // B♭
  [2.65, [31, 55, 58, 62]], // G-moll
  [3.75, [33, 52, 57, 64]], // A sus → dur
  [4.45, [33, 52, 61, 69]], // A, åpen og høy: klimaks
];

/** Stemmegruppene: når de kommer inn (s), vokalfarge (formanter ved start og slutt), styrke og plass i rommet. */
const SECTIONS = [
  { enter: 0.1, from: [420, 800, 2400], to: [600, 1000, 2600], gain: 1.15, pan: -0.25 },
  { enter: 0.7, from: [480, 900, 2500], to: [680, 1150, 2700], gain: 0.9, pan: 0.3 },
  { enter: 1.3, from: [620, 1050, 2750], to: [820, 1250, 2900], gain: 0.75, pan: -0.45 },
  { enter: 2.5, from: [700, 1150, 2850], to: [900, 1450, 3100], gain: 0.7, pan: 0.5 },
] as const;

export class EclipseSounds {
  private master: GainNode | null = null;
  private nodes: AudioScheduledSourceNode[] = [];
  private start0 = 0;
  private voice: PeriodicWave | null = null;
  private room: AudioBuffer | null = null;
  private drive: Float32Array<ArrayBuffer> | null = null;
  /** Når et tre sist smalt i bakken (så hundre trær ikke blir hundre lyder på en gang). */
  private lastTree = 0;

  constructor(private readonly audio: AudioEngine) {}

  private get ok(): boolean {
    return !!this.audio.ctx && this.audio.ready;
  }

  /** Strupelyden: en myk, rund tone der overtonene faller fort (mye mildere enn sagtann). */
  private glottal(ctx: AudioContext): PeriodicWave {
    if (this.voice) return this.voice;
    const n = 40;
    const real = new Float32Array(n + 1);
    const imag = new Float32Array(n + 1);
    for (let k = 1; k <= n; k++) imag[k] = (1 / Math.pow(k, 1.55)) * (k % 2 ? 1 : 0.85);
    this.voice = ctx.createPeriodicWave(real, imag);
    return this.voice;
  }

  /** Romklangen: en stor steinhall. Støy som dør ut over flere sekunder og blir mørkere mot slutten. */
  private impulse(ctx: AudioContext): AudioBuffer {
    if (this.room) return this.room;
    const len = Math.floor(ctx.sampleRate * 4.6);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const t = i / ctx.sampleRate;
        // Diskanten dør først: filteret strammes til etter hvert
        const k = 0.5 * Math.exp(-t * 1.1) + 0.035;
        low += (Math.random() * 2 - 1 - low) * k;
        // Tidlige gjenklanger fra veggene, så den lange halen
        const early = t < 0.09 ? (Math.random() < 0.004 ? 2.5 : 0) : 0;
        d[i] = (low * Math.exp(-t * 1.55) * (1 - Math.exp(-t * 60)) + early * (Math.random() - 0.5)) * 0.9;
      }
    }
    this.room = buf;
    return buf;
  }

  /** Myk forvrengning, så bassen skurrer litt i stedet for å være ren. */
  private curve(): Float32Array<ArrayBuffer> {
    if (this.drive) return this.drive;
    const c = new Float32Array(1024);
    for (let i = 0; i < c.length; i++) {
      const x = (i / (c.length - 1)) * 2 - 1;
      c[i] = Math.tanh(x * 2.6) / Math.tanh(2.6);
    }
    this.drive = c;
    return c;
  }

  /** Hallen: gir en inngang for det som skal stå i rommet. `dry` = hvor mye som også går rett ut. */
  private hall(ctx: AudioContext, out: AudioNode, dry = 0.35, wet = 0.9): AudioNode {
    const input = ctx.createGain();
    const conv = ctx.createConvolver();
    conv.buffer = this.impulse(ctx);
    const w = ctx.createGain();
    w.gain.value = wet;
    const d = ctx.createGain();
    d.gain.value = dry;
    input.connect(conv).connect(w).connect(out);
    input.connect(d).connect(out);
    return input;
  }

  /** Hovedkanalen for et kast: en kompressor holder smellene samlet, så det ikke sprekker. */
  private open(ctx: AudioContext): GainNode {
    const master = ctx.createGain();
    master.gain.value = 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.3;
    master.connect(comp).connect(this.audio.bus('sfx'));
    return master;
  }

  /** En stor tromme: dypt skinn, et dunk av luft og en lang hale i rommet. */
  private drum(ctx: AudioContext, out: AudioNode, t: number, gain: number): void {
    ping(ctx, out, t, 'sine', 96, 41, gain, 0.9);
    ping(ctx, out, t, 'sine', 58, 33, gain * 0.8, 1.3);
    ping(ctx, out, t, 'triangle', 190, 70, gain * 0.25, 0.12);
    noiseBurst(this.audio, out, t, 'lowpass', 900, 90, 0.8, 0.002, 0.3, gain * 0.5, 'brown');
    noiseBurst(this.audio, out, t, 'bandpass', 2600, 900, 1.2, 0.001, 0.05, gain * 0.12, 'white');
  }

  /** Kanaliseringen begynner: koret, dronen, trommene og suget planlegges etter tidslinja. */
  begin(): void {
    if (!this.ok) return;
    this.stopAll(0);
    const ctx = this.audio.ctx!;
    const master = this.open(ctx);
    this.master = master;
    const t0 = ctx.currentTime + 0.03;
    this.start0 = t0;
    const T = ECLIPSE_T;
    const hush = t0 + T.hush;
    const room = this.hall(ctx, master);
    const wave = this.glottal(ctx);
    const keep = <N extends AudioScheduledSourceNode>(n: N, from: number, to: number): N => {
      n.start(from);
      n.stop(to);
      this.nodes.push(n);
      return n;
    };

    // Koret: fire grupper med fire sangere
    const choir = ctx.createGain();
    choir.gain.setValueAtTime(0.5, t0);
    choir.gain.linearRampToValueAtTime(0.75, t0 + 3);
    choir.gain.linearRampToValueAtTime(1.15, hush - 0.08);
    // Koret kutter brått i stillheten; bare halen i rommet henger igjen
    choir.gain.setValueAtTime(1.15, hush - 0.04);
    choir.gain.linearRampToValueAtTime(0, hush + 0.03);
    choir.connect(room);
    SECTIONS.forEach((sec, v) => {
      const enter = t0 + sec.enter;
      // Vokalfilteret: tre formanter som åpner seg fra «oo» mot «ah»
      const mouth = ctx.createGain();
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, enter);
      env.gain.linearRampToValueAtTime(0.03 * sec.gain, enter + 0.9);
      env.gain.linearRampToValueAtTime(0.05 * sec.gain, hush - 0.1);
      const pan = ctx.createStereoPanner();
      pan.pan.value = sec.pan;
      sec.from.forEach((f, k) => {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = k === 0 ? 4.5 : k === 1 ? 7 : 8;
        bp.frequency.setValueAtTime(f, enter);
        bp.frequency.linearRampToValueAtTime(sec.to[k]!, hush);
        const g = ctx.createGain();
        g.gain.value = k === 0 ? 1 : k === 1 ? 0.55 : 0.22;
        mouth.connect(bp).connect(g).connect(env);
      });
      // Litt av brystklangen slipper rett gjennom, så det ikke blir nasalt
      const chest = ctx.createBiquadFilter();
      chest.type = 'lowpass';
      chest.frequency.value = 420;
      const cg = ctx.createGain();
      cg.gain.value = 0.35;
      mouth.connect(chest).connect(cg).connect(env);
      env.connect(pan).connect(choir);
      for (let s = 0; s < 4; s++) {
        const o = ctx.createOscillator();
        o.setPeriodicWave(wave);
        // Ingen synger helt rent, og ingen begynner helt samtidig
        o.detune.value = (Math.random() - 0.5) * 30;
        const late = enter + Math.random() * 0.12;
        o.frequency.setValueAtTime(midi(CHORDS[0]![1][v]!), t0);
        for (const [at, notes] of CHORDS) o.frequency.setTargetAtTime(midi(notes[v]!), t0 + at + Math.random() * 0.06, 0.07 + Math.random() * 0.05);
        // Vibrato som kommer etter hvert, i sin egen takt
        const vib = ctx.createOscillator();
        vib.frequency.value = 4.6 + Math.random() * 1.5;
        const vg = ctx.createGain();
        vg.gain.setValueAtTime(0, late);
        vg.gain.linearRampToValueAtTime(9 + Math.random() * 12, late + 1.2 + Math.random());
        vib.connect(vg).connect(o.detune);
        // Sakte drift i tonehøyde
        const drift = ctx.createOscillator();
        drift.frequency.value = 0.15 + Math.random() * 0.3;
        const dg = ctx.createGain();
        dg.gain.value = 5 + Math.random() * 6;
        drift.connect(dg).connect(o.detune);
        const og = ctx.createGain();
        og.gain.value = 0.7 + Math.random() * 0.6;
        o.connect(og).connect(mouth);
        keep(o, late, hush + 0.1);
        keep(vib, late, hush + 0.1);
        keep(drift, late, hush + 0.1);
      }
      // Pusten: luft gjennom de samme vokalene
      const air = ctx.createBufferSource();
      air.buffer = this.audio.noiseBuffer('pink');
      air.loop = true;
      const ag = ctx.createGain();
      ag.gain.value = 0.5;
      air.connect(ag).connect(mouth);
      keep(air, enter, hush + 0.1);
    });

    // Dronen: dyp og skurrende, åpner seg med formørkelsen
    const drone = ctx.createGain();
    drone.gain.setValueAtTime(0, t0 + 0.2);
    drone.gain.linearRampToValueAtTime(0.1, t0 + T.darkFrom + 1);
    drone.gain.linearRampToValueAtTime(0.2, hush - 0.08);
    drone.gain.linearRampToValueAtTime(0, hush + 0.03);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(110, t0);
    lp.frequency.linearRampToValueAtTime(380, t0 + T.darkTo);
    lp.frequency.linearRampToValueAtTime(900, hush);
    const grit = ctx.createWaveShaper();
    grit.curve = this.curve();
    lp.connect(grit).connect(drone).connect(room);
    for (const [semi, det, type, g] of [[0, -9, 'sawtooth', 0.5], [0, 8, 'sawtooth', 0.5], [7, 3, 'sawtooth', 0.22], [-12, 0, 'sine', 1.3]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = det;
      o.frequency.setValueAtTime(midi(26 + semi), t0);
      // Bassen følger grunntonen i akkordene
      for (const [at, notes] of CHORDS) o.frequency.setTargetAtTime(midi(notes[0]! - 12 + semi), t0 + at, 0.12);
      const gg = ctx.createGain();
      gg.gain.value = g;
      o.connect(gg).connect(lp);
      keep(o, t0 + 0.2, hush + 0.1);
    }

    // Store trommer på hvert akkordskifte, tyngre og tyngre
    CHORDS.forEach(([at], i) => {
      if (i > 0) this.drum(ctx, room, t0 + at, 0.22 + i * 0.07);
    });
    // To raske slag rett før stillheten
    this.drum(ctx, room, hush - 0.42, 0.3);
    this.drum(ctx, room, hush - 0.21, 0.4);

    // Jorda rives opp: en lav, voksende rumling
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.audio.noiseBuffer('brown');
    rumble.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = 'lowpass';
    rf.frequency.value = 170;
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0, t0 + T.gatherFrom - 0.3);
    rg.gain.linearRampToValueAtTime(0.4, t0 + T.gatherTo - 0.2);
    rg.gain.linearRampToValueAtTime(0, hush + 0.02);
    rumble.connect(rf).connect(rg).connect(master);
    keep(rumble, t0 + T.gatherFrom - 0.3, hush + 0.1);

    // Suget: luft som trekkes oppover, sterkere og lysere helt til det kuttes
    const riser = ctx.createBufferSource();
    riser.buffer = this.audio.noiseBuffer('pink');
    riser.loop = true;
    const sweep = ctx.createBiquadFilter();
    sweep.type = 'bandpass';
    sweep.Q.value = 1.6;
    sweep.frequency.setValueAtTime(260, t0 + 1);
    sweep.frequency.exponentialRampToValueAtTime(5200, hush);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0, t0 + 1);
    sg.gain.linearRampToValueAtTime(0.05, t0 + 3);
    sg.gain.exponentialRampToValueAtTime(0.3, hush - 0.03);
    sg.gain.linearRampToValueAtTime(0, hush + 0.02);
    riser.connect(sweep).connect(sg).connect(room);
    keep(riser, t0 + 1, hush + 0.1);

    // Oppstigningen: et lyst, gyllent sus
    noiseBurst(this.audio, room, t0, 'bandpass', 900, 3800, 2, 0.6, 0.9, 0.05, 'pink');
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

  /** Et tre som sjokkbølgen veltet slår i bakken: knak og et tungt dunk (posisjon i verden). */
  treeDown(x: number, y: number, z: number): void {
    if (!this.ok) return;
    const ctx = this.audio.ctx!;
    if (ctx.currentTime - this.lastTree < 0.07) return;
    this.lastTree = ctx.currentTime;
    const p = this.audio.panner(x, y, z, 22, 260);
    p.connect(this.master ?? this.audio.bus('sfx'));
    const t = ctx.currentTime + 0.01;
    ping(ctx, p, t, 'sine', 80 + Math.random() * 30, 34, 0.5, 0.7);
    noiseBurst(this.audio, p, t, 'lowpass', 520, 80, 0.9, 0.004, 0.5, 0.45, 'brown');
    noiseBurst(this.audio, p, t, 'bandpass', 900 + Math.random() * 900, 300, 5, 0.002, 0.18, 0.14, 'white');
  }

  /** Slippet: han slår hånden ned, og kloden styrter med en dyp, fallende vind. */
  release(): void {
    if (!this.ok || !this.master) return;
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime + 0.005;
    const fall = ECLIPSE_T.impact - ECLIPSE_T.release;
    noiseBurst(this.audio, this.master, t, 'bandpass', 2400, 200, 1.4, fall * 0.85, 0.2, 0.35, 'pink');
    noiseBurst(this.audio, this.master, t, 'lowpass', 300, 1200, 0.7, fall * 0.9, 0.12, 0.32, 'brown');
    this.drum(ctx, this.master, t, 0.35);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(48, t + fall);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + fall * 0.9);
    g.gain.linearRampToValueAtTime(0, t + fall);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + fall + 0.05);
    this.nodes.push(o);
  }

  /** Treffet: ett tungt, dødt dunk. Så suges all lyd ut mens tiden står, inn mot smellet. */
  impact(): void {
    if (!this.ok) return;
    const ctx = this.audio.ctx!;
    const out = this.master ?? this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    const hang = ECLIPSE_T.burst - ECLIPSE_T.impact;
    ping(ctx, out, t, 'sine', 74, 27, 1, 0.5);
    noiseBurst(this.audio, out, t, 'lowpass', 500, 60, 0.7, 0.002, 0.3, 0.7, 'brown');
    // Stillstanden: en tynn pipetone, og luft som suges baklengs inn mot smellet
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(3100, t + 0.05);
    o.frequency.linearRampToValueAtTime(3600, t + hang);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t + 0.05);
    g.gain.linearRampToValueAtTime(0.02, t + 0.15);
    g.gain.linearRampToValueAtTime(0.035, t + hang - 0.02);
    g.gain.linearRampToValueAtTime(0, t + hang);
    o.connect(g).connect(out);
    o.start(t + 0.05);
    o.stop(t + hang + 0.05);
    this.nodes.push(o);
    const suck = ctx.createBufferSource();
    suck.buffer = this.audio.noiseBuffer('pink');
    suck.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.1;
    f.frequency.setValueAtTime(200, t + 0.1);
    f.frequency.exponentialRampToValueAtTime(6000, t + hang);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t + 0.1);
    sg.gain.exponentialRampToValueAtTime(0.5, t + hang - 0.01);
    sg.gain.linearRampToValueAtTime(0, t + hang + 0.01);
    suck.connect(f).connect(sg).connect(out);
    suck.start(t + 0.1);
    suck.stop(t + hang + 0.05);
    this.nodes.push(suck);
  }

  /** Smellet: et skarpt knall, et langt sub-dropp og torden som ruller utover hele dalen. */
  burst(): void {
    if (!this.ok) return;
    const ctx = this.audio.ctx!;
    const out = this.master ?? this.audio.bus('sfx');
    const t = ctx.currentTime + 0.005;
    const room = this.hall(ctx, out, 0.8, 0.7);
    // Knallet
    noiseBurst(this.audio, out, t, 'highpass', 3000, 500, 0.7, 0.001, 0.22, 0.9, 'white');
    noiseBurst(this.audio, room, t, 'bandpass', 1400, 200, 0.8, 0.002, 0.7, 0.8, 'white');
    // Kroppen: forvrengt, dypt og langt
    const body = ctx.createWaveShaper();
    body.curve = this.curve();
    const bg = ctx.createGain();
    bg.gain.value = 0.9;
    body.connect(bg).connect(out);
    ping(ctx, body, t, 'sine', 120, 26, 1, 3.2);
    ping(ctx, body, t, 'sine', 62, 20, 0.9, 4.2);
    ping(ctx, body, t, 'sawtooth', 90, 30, 0.35, 1.2);
    noiseBurst(this.audio, body, t, 'lowpass', 1500, 40, 0.8, 0.004, 3, 1, 'brown');
    noiseBurst(this.audio, room, t + 0.08, 'lowpass', 320, 45, 0.6, 0.3, 4.5, 0.6, 'brown');
    // Torden som ruller bortover etter hvert som bølgen når åsene
    for (let i = 0; i < 9; i++) {
      const at = t + 0.3 + i * 0.3 + Math.random() * 0.15;
      noiseBurst(this.audio, room, at, 'lowpass', 500 - i * 35, 50, 0.7, 0.02, 1.1, 0.42 * (1 - i * 0.08), 'brown');
      if (i % 2 === 0) ping(ctx, room, at, 'sine', 70 - i * 3, 26, 0.3 * (1 - i * 0.08), 1.2);
    }
    // Jord og stein som regner ned
    for (let i = 0; i < 26; i++) noiseBurst(this.audio, room, t + 0.7 + i * 0.1 + Math.random() * 0.1, 'bandpass', 400 + Math.random() * 1100, 0, 2, 0.002, 0.14, 0.05 + Math.random() * 0.08, 'brown');
    // Sola bryter fram: koret puster ut én lys, åpen akkord
    const dawn = t + (ECLIPSE_T.clearFrom - ECLIPSE_T.burst) + 0.2;
    const wave = this.glottal(ctx);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, dawn);
    env.gain.linearRampToValueAtTime(0.05, dawn + 1.2);
    env.gain.linearRampToValueAtTime(0, dawn + 4.2);
    for (const [f, g] of [[760, 1], [1150, 0.5], [2800, 0.2]] as const) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 5;
      bp.frequency.value = f;
      const gg = ctx.createGain();
      gg.gain.value = g;
      env.connect(bp).connect(gg).connect(room);
    }
    for (const n of [50, 57, 62, 66, 69, 74]) {
      for (let s = 0; s < 2; s++) {
        const o = ctx.createOscillator();
        o.setPeriodicWave(wave);
        o.frequency.value = midi(n);
        o.detune.value = (Math.random() - 0.5) * 26;
        const vib = ctx.createOscillator();
        vib.frequency.value = 4.8 + Math.random();
        const vg = ctx.createGain();
        vg.gain.value = 8 + Math.random() * 8;
        vib.connect(vg).connect(o.detune);
        o.connect(env);
        for (const node of [o, vib]) {
          node.start(dawn);
          node.stop(dawn + 4.3);
          this.nodes.push(node);
        }
      }
    }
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
