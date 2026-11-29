/**
 * Stemningslyder i skogen: vind i trærne, fugler som synger fra trærne
 * rundt lysningen og vann som sildrer i dammen. Fuglene og dammen har en
 * fast plass i verden, så du hører hvor de er når du snur deg. Ruinen
 * summer svakt av magi, en hakkespett tromme inne i den dype skogen, og
 * oppe i åsene blåser det mer enn nede mellom trærne.
 */
import { createRng, pick, range } from '../core/random';
import { noiseBurst, ping } from './noise';
import { BROOK, WORLD } from '../world/layout';

const POND = WORLD.pond;
import type { AudioEngine } from './AudioEngine';
import { BIRD_SPECIES, birdPhrase, GustModel, phraseLength, type BirdSpecies } from './synth';

interface Bird {
  species: BirdSpecies;
  pitch: number;
  panner: PannerNode;
  x: number;
  z: number;
  /** Sekunder til neste sang. */
  wait: number;
}

export class Ambience {
  /** Vindstyrke 0–1, brukes også til å bøye gresset. */
  gust = 0.3;
  private readonly rng = createRng(WORLD.seed + 21);
  private readonly gustModel = new GustModel(createRng(WORLD.seed + 22));
  private started = false;
  private windLow?: { filter: BiquadFilterNode; gain: GainNode };
  private windHigh?: GainNode;
  private birds: Bird[] = [];
  private bubbleWait = 0;
  private pondPanner?: PannerNode;
  private brookPanner?: PannerNode;
  private brookBubbleWait = 0;
  private readonly listener = { x: 0, z: 0 };
  private rainGain?: GainNode;
  private rainHigh?: GainNode;
  private ruinPanner?: PannerNode;
  private ruinChimeWait = 4;
  private woodpeckerWait = 12;
  private woodpecker?: PannerNode;
  /** Hvor åpent det er rundt deg (0 inne i skogen, 1 oppe i åsene). */
  private open = 0;
  /** Værets vind: hvor mye det blåser (værets vind, 0–1), regner og er tåke. */
  private weather = { wind: 0.2, rain: 0, fog: 0 };

  constructor(private readonly audio: AudioEngine) {
    audio.onReady(() => this.start());
  }

  private start(): void {
    if (this.started) return;
    this.started = true;
    const a = this.audio;
    const ctx = a.ctx!;
    const out = a.bus('ambience');

    // Fade inn hele stemningen
    const fadeIn = ctx.createGain();
    fadeIn.gain.setValueAtTime(0, ctx.currentTime);
    fadeIn.gain.linearRampToValueAtTime(1, ctx.currentTime + 3);
    fadeIn.connect(out);

    // --- Vind: dyp brus + lys blad-rasling
    const low = ctx.createBufferSource();
    low.buffer = a.noiseBuffer('brown');
    low.loop = true;
    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.value = 500;
    lowFilter.Q.value = 0.6;
    const lowGain = ctx.createGain();
    lowGain.gain.value = 0.12;
    low.connect(lowFilter).connect(lowGain).connect(fadeIn);
    low.start();
    this.windLow = { filter: lowFilter, gain: lowGain };

    const high = ctx.createBufferSource();
    high.buffer = a.noiseBuffer('pink');
    high.loop = true;
    high.playbackRate.value = 0.9;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 3200;
    hp.Q.value = 0.5;
    const highGain = ctx.createGain();
    highGain.gain.value = 0.02;
    high.connect(hp).connect(highGain).connect(fadeIn);
    high.start();
    this.windHigh = highGain;

    // --- Regn: dyp sus av regn i skogen + lyse dråper i bladene
    const rain = ctx.createBufferSource();
    rain.buffer = a.noiseBuffer('pink');
    rain.loop = true;
    const rf = ctx.createBiquadFilter();
    rf.type = 'lowpass';
    rf.frequency.value = 2600;
    const rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rain.connect(rf).connect(rainGain).connect(fadeIn);
    rain.start();
    this.rainGain = rainGain;
    const drops = ctx.createBufferSource();
    drops.buffer = a.noiseBuffer('white');
    drops.loop = true;
    drops.playbackRate.value = 0.7;
    const df = ctx.createBiquadFilter();
    df.type = 'highpass';
    df.frequency.value = 5000;
    const rainHigh = ctx.createGain();
    rainHigh.gain.value = 0;
    drops.connect(df).connect(rainHigh).connect(fadeIn);
    drops.start();
    this.rainHigh = rainHigh;

    // --- Dammen: svak sildring + små bobler
    this.pondPanner = a.panner(POND.x, POND.waterLevel + 0.2, POND.z, 2.5, 60);
    this.pondPanner.connect(fadeIn);
    const trickle = ctx.createBufferSource();
    trickle.buffer = a.noiseBuffer('white');
    trickle.loop = true;
    const tf = ctx.createBiquadFilter();
    tf.type = 'bandpass';
    tf.frequency.value = 1400;
    tf.Q.value = 1.2;
    const tg = ctx.createGain();
    tg.gain.value = 0.025;
    trickle.connect(tf).connect(tg).connect(this.pondPanner);
    trickle.start();

    // --- Bekken: rennende vann i to lag, fra nærmeste sted i bekken
    this.brookPanner = a.panner(BROOK.points[0]![0], 0, BROOK.points[0]![1], 3, 45);
    this.brookPanner.connect(fadeIn);
    for (const [f, q, gain] of [[900, 0.9, 0.05], [2600, 1.6, 0.022]] as const) {
      const src = ctx.createBufferSource();
      src.buffer = a.noiseBuffer(f < 1000 ? 'pink' : 'white');
      src.loop = true;
      const bf = ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.frequency.value = f;
      bf.Q.value = q;
      // Sildringen svinger litt i styrke, som vann som renner over stein
      const bg = ctx.createGain();
      bg.gain.value = gain;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.4 + f / 4000;
      const lg = ctx.createGain();
      lg.gain.value = gain * 0.35;
      lfo.connect(lg).connect(bg.gain);
      src.connect(bf).connect(bg).connect(this.brookPanner);
      src.start(ctx.currentTime, Math.random() * 2);
      lfo.start();
    }

    // --- Ruinen: en lav, myk summing fra runene, som pulserer i takt med glødet
    const g = WORLD.ruinGlade;
    this.ruinPanner = a.panner(g.x, 3, g.z, 5, 55);
    this.ruinPanner.connect(fadeIn);
    const hum = ctx.createGain();
    hum.gain.value = 0.035;
    const pulse = ctx.createOscillator();
    pulse.frequency.value = 1.3 / (Math.PI * 2); // samme som runene i Ruin.update
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 0.014;
    pulse.connect(pulseDepth).connect(hum.gain);
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 700;
    for (const [f, type, level] of [[110, 'sine', 1], [110.6, 'sine', 0.8], [165, 'triangle', 0.35], [330.4, 'sine', 0.18]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const lg = ctx.createGain();
      lg.gain.value = level;
      o.connect(lg).connect(humFilter);
      o.start();
    }
    humFilter.connect(hum).connect(this.ruinPanner);
    pulse.start();

    this.woodpecker = a.panner(0, 8, 0, 6, 90);
    this.woodpecker.connect(fadeIn);

    // --- Fugler: seks faste fugler i trærne rundt lysningen
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + range(this.rng, -0.3, 0.3);
      const dist = range(this.rng, 16, 32);
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      const panner = a.panner(x, range(this.rng, 6, 11), z, 6, 120);
      panner.connect(fadeIn);
      this.birds.push({
        x,
        z,
        species: BIRD_SPECIES[i % BIRD_SPECIES.length],
        pitch: range(this.rng, 0.92, 1.08),
        panner,
        wait: range(this.rng, 1, 8),
      });
    }
  }

  /** Hvor du er, så fuglene kan følge med deg rundt i skogen. */
  setListener(x: number, z: number): void {
    this.listener.x = x;
    this.listener.z = z;
    const d = Math.hypot(x - WORLD.clearing.x, z - WORLD.clearing.z);
    // Åpent i lysningen, lunt mellom trærne, og mest vind oppe i åsene
    const hills = Math.min(1, Math.max(0, (d - WORLD.rimStart + 8) / 30));
    const clearing = Math.min(1, Math.max(0, (WORLD.clearing.radius + 8 - d) / 12));
    this.open = Math.max(hills, clearing * 0.45);
  }

  /** Nærmeste sted i bekken, så sildringen høres derfra. */
  setBrook(x: number, y: number, z: number): void {
    if (!this.brookPanner) return;
    const t = this.audio.ctx!.currentTime;
    this.brookPanner.positionX.setTargetAtTime(x, t, 0.1);
    this.brookPanner.positionY.setTargetAtTime(y, t, 0.1);
    this.brookPanner.positionZ.setTargetAtTime(z, t, 0.1);
  }

  /** Været nå (fra `WeatherState.params`). */
  setWeather(wind: number, rain: number, fog: number): void {
    this.weather.wind = wind;
    this.weather.rain = rain;
    this.weather.fog = fog;
  }

  update(dt: number): void {
    this.gust = this.gustModel.update(dt);
    if (!this.started || !this.audio.ready) return;
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime;
    const g = this.gust;
    const w = this.weather;
    // Vindlyden følger værets vind: svak i sol, kraftig brus i vindvær
    const windy = (0.55 + w.wind * 2.2) * (0.8 + this.open * 0.55);
    const gw = Math.min(1, g * (0.7 + w.wind * 0.6));

    if (this.windLow && this.windHigh) {
      this.windLow.gain.gain.setTargetAtTime((0.07 + gw * 0.22) * windy, t, 0.3);
      this.windLow.filter.frequency.setTargetAtTime(280 + gw * 700 + w.wind * 250 + this.open * 220, t, 0.3);
      this.windHigh.gain.setTargetAtTime((0.008 + gw * gw * 0.06) * windy, t, 0.3);
    }
    if (this.rainGain && this.rainHigh) {
      this.rainGain.gain.setTargetAtTime(w.rain * 0.16, t, 0.5);
      this.rainHigh.gain.setTargetAtTime(w.rain * 0.035, t, 0.5);
    }

    // Fugler synger sjeldnere når det blåser mye, og nesten ikke i regn og tåke
    const quiet = Math.max(w.rain * 0.92, w.fog * 0.6);
    for (const b of this.birds) {
      b.wait -= dt * (1.15 - g * 0.6) * (1 - quiet);
      if (b.wait > 0) continue;
      // Har du gått langt bort, flytter fuglen seg til et tre nær deg
      if (Math.hypot(b.x - this.listener.x, b.z - this.listener.z) > 45) {
        const ang = this.rng() * Math.PI * 2;
        const dist = range(this.rng, 16, 32);
        b.x = this.listener.x + Math.cos(ang) * dist;
        b.z = this.listener.z + Math.sin(ang) * dist;
        b.panner.positionX.value = b.x;
        b.panner.positionZ.value = b.z;
      }
      const notes = birdPhrase(b.species, this.rng, b.pitch);
      this.playPhrase(notes, b.panner, b.species === 'dove' ? 0.5 : 0.32);
      // Noen ganger svarer den på seg selv litt senere
      b.wait = phraseLength(notes) + (this.rng() < 0.35 ? range(this.rng, 0.4, 1.2) : range(this.rng, 5, 16));
    }

    // Klokkeklang fra runene når du er nær ruinen
    this.ruinChimeWait -= dt;
    if (this.ruinChimeWait <= 0 && this.ruinPanner) {
      const g = WORLD.ruinGlade;
      if (Math.hypot(g.x - this.listener.x, g.z - this.listener.z) < 45) this.chime(this.ruinPanner);
      this.ruinChimeWait = range(this.rng, 3, 9);
    }

    // En hakkespett inne i den dype skogen (ikke i regn)
    this.woodpeckerWait -= dt * (1 - w.rain);
    if (this.woodpeckerWait <= 0 && this.woodpecker) {
      const d = Math.hypot(this.listener.x - WORLD.clearing.x, this.listener.z - WORLD.clearing.z);
      if (d > WORLD.deepForest.min - 20 && d < WORLD.rimStart + 10) this.peck(this.woodpecker);
      this.woodpeckerWait = range(this.rng, 14, 40);
    }

    // Små klukk i bekken
    this.brookBubbleWait -= dt;
    if (this.brookBubbleWait <= 0 && this.brookPanner) {
      this.bubble(this.brookPanner);
      this.brookBubbleWait = range(this.rng, 0.08, 0.5);
    }

    // Små bobler i dammen
    this.bubbleWait -= dt;
    if (this.bubbleWait <= 0 && this.pondPanner) {
      this.bubble(this.pondPanner);
      this.bubbleWait = this.rng() < 0.3 ? range(this.rng, 0.06, 0.18) : range(this.rng, 0.5, 2.2);
    }
  }

  private playPhrase(notes: ReturnType<typeof birdPhrase>, dest: AudioNode, volume: number): void {
    const ctx = this.audio.ctx!;
    const start = ctx.currentTime + 0.05;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const t0 = start + n.t;
      const t1 = t0 + n.dur;
      osc.frequency.setValueAtTime(n.f0, t0);
      osc.frequency.exponentialRampToValueAtTime(n.f1, t1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(n.gain * volume, t0 + Math.min(0.012, n.dur * 0.25));
      g.gain.setTargetAtTime(0, t1 - n.dur * 0.3, n.dur * 0.15);
      osc.connect(g).connect(dest);
      osc.start(t0);
      osc.stop(t1 + 0.1);
    }
  }

  /** Tre-fire klare toner fra runene, som klinger lenge. */
  private chime(dest: AudioNode): void {
    const ctx = this.audio.ctx!;
    const scale = [880, 987.8, 1174.7, 1318.5, 1568, 1760];
    const n = 2 + Math.floor(this.rng() * 3);
    let t = ctx.currentTime + 0.05;
    for (let i = 0; i < n; i++) {
      const f = pick(this.rng, scale);
      ping(ctx, dest, t, 'sine', f, f, 0.035, range(this.rng, 1.6, 2.6));
      ping(ctx, dest, t, 'sine', f * 2.01, f * 2.01, 0.01, 0.9);
      t += range(this.rng, 0.18, 0.45);
    }
  }

  /** En hakkespett tromme på et tre et stykke unna: raske, tørre slag som blir litt raskere. */
  private peck(panner: PannerNode): void {
    const ctx = this.audio.ctx!;
    const a = this.rng() * Math.PI * 2;
    const dist = range(this.rng, 18, 38);
    panner.positionX.value = this.listener.x + Math.cos(a) * dist;
    panner.positionZ.value = this.listener.z + Math.sin(a) * dist;
    const knocks = 10 + Math.floor(this.rng() * 8);
    const f = range(this.rng, 900, 1300);
    let t = ctx.currentTime + 0.05;
    let gap = 0.065;
    for (let i = 0; i < knocks; i++) {
      const fade = 1 - (i / knocks) * 0.5;
      noiseBurst(this.audio, panner, t, 'bandpass', f * 1.6, 0, 3, 0.001, 0.025, 0.22 * fade, 'white');
      ping(ctx, panner, t, 'triangle', f, f * 0.8, 0.1 * fade, 0.035);
      t += gap;
      gap *= 0.985;
    }
  }

  private bubble(dest: AudioNode): void {
    const ctx = this.audio.ctx!;
    const t0 = ctx.currentTime + 0.02;
    const f = range(this.rng, 500, 1300);
    const dur = range(this.rng, 0.04, 0.09);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    // Bobler stiger i tone når de sprekker
    osc.frequency.setValueAtTime(f, t0);
    osc.frequency.exponentialRampToValueAtTime(f * range(this.rng, 1.6, 2.4), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(pick(this.rng, [0.05, 0.08, 0.12]), t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }
}
