/**
 * Lydene til Gravity Crush. I motsetning til de andre formlene er dette fire
 * korte opptak (laget med Higgsfield), ikke lyd bygget i kode:
 *
 *   aim    den rolige summingen fra ringen mens du sikter (går i løkke)
 *   cast   suset som bygger seg opp mens monstrene henger i lufta
 *   float  løftet idet de mister vekten
 *   slam   suget nedover, og smellet i bakken
 *
 * Smellet er en bølge som vokser i litt over et halvt sekund før den er på
 * topp, så det opptaket starter FØR monstrene treffer bakken: toppen skal
 * ligge akkurat på treffet (`SLAM_PEAK`).
 *
 * Filene ligger i `public/audio/gravity/`. Mangler en fil (eller kan den ikke
 * leses), er den lyden bare stille. En side som ikke kan hente filer selv
 * (forhåndsvisningen som deles på nett) kan legge innholdet i
 * `window.__gravitySounds` før siden lastes.
 */
import { GRAVITY_T } from '../magic/gravityMath';
import type { AudioEngine } from './AudioEngine';

export type GravityClip = 'aim' | 'cast' | 'float' | 'slam';
const CLIPS: GravityClip[] = ['aim', 'cast', 'float', 'slam'];

/** Hvor høyt hvert opptak spilles (0–1). */
const LEVEL: Record<GravityClip, number> = { aim: 1, cast: 0.7, float: 0.5, slam: 1 };
/** Løkkene tones inn og ut over så lang tid (s), så de ikke klikker. */
const FADE = 0.18;
/** Opptakene som spilles én gang tones ut de siste sekundene, for noen av dem slutter brått. */
const TAIL = 0.3;
/** Så langt ut i `slam`-opptaket er smellet på sitt høyeste (s, målt i lydfila). */
export const SLAM_PEAK = 0.62;

interface Loop {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

export class GravitySounds {
  private readonly buffers: Partial<Record<GravityClip, AudioBuffer>> = {};
  private readonly loops: Partial<Record<GravityClip, Loop>> = {};
  /** Formelens klokke forrige gang `follow` ble kalt (−1 = ikke i gang). */
  private last = -1;

  constructor(
    private readonly audio: AudioEngine,
    base: string = import.meta.env.BASE_URL,
  ) {
    audio.onReady((ctx) => {
      const given = (globalThis as { __gravitySounds?: Partial<Record<GravityClip, ArrayBuffer>> }).__gravitySounds;
      for (const clip of CLIPS) {
        const data = given?.[clip] ? Promise.resolve(given[clip]!.slice(0)) : fetch(`${base}audio/gravity/${clip}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))));
        data
          .then((bytes) => ctx.decodeAudioData(bytes))
          .then((buffer) => (this.buffers[clip] = buffer))
          // Uten fila er lyden bare stille
          .catch(() => {});
      }
    });
  }

  /** Har vi i det hele tatt noen opptak å spille? */
  get loaded(): number {
    return CLIPS.filter((c) => this.buffers[c]).length;
  }

  private out(x: number, y: number, z: number): AudioNode | null {
    if (!this.audio.ctx || !this.audio.ready) return null;
    const p = this.audio.panner(x, y, z, 14, 140);
    p.connect(this.audio.bus('sfx'));
    return p;
  }

  private once(clip: GravityClip, x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    const buffer = this.buffers[clip];
    const out = this.out(x, y, z);
    if (!ctx || !buffer || !out) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(LEVEL[clip], t);
    gain.gain.setValueAtTime(LEVEL[clip], t + Math.max(0, buffer.duration - TAIL));
    gain.gain.linearRampToValueAtTime(0, t + buffer.duration);
    src.connect(gain).connect(out);
    src.start();
  }

  private loop(clip: GravityClip, on: boolean, x: number, y: number, z: number): void {
    const ctx = this.audio.ctx;
    const playing = this.loops[clip];
    if (!on) {
      if (!playing || !ctx) return;
      delete this.loops[clip];
      const t = ctx.currentTime;
      playing.gain.gain.cancelScheduledValues(t);
      playing.gain.gain.setValueAtTime(playing.gain.gain.value, t);
      playing.gain.gain.linearRampToValueAtTime(0, t + FADE);
      playing.src.stop(t + FADE + 0.02);
      return;
    }
    if (playing) return;
    const buffer = this.buffers[clip];
    const out = this.out(x, y, z);
    if (!ctx || !buffer || !out) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(LEVEL[clip], ctx.currentTime + FADE);
    src.connect(gain).connect(out);
    src.start();
    this.loops[clip] = { src, gain };
  }

  /** Du sikter (true) eller slutter å sikte (false): ringen summer der den ligger. */
  aim(on: boolean, x = 0, y = 0, z = 0): void {
    this.loop('aim', on, x, y, z);
  }

  /** Formelen kastes: løftet, og suset som bygger seg opp mens de svever. */
  cast(x: number, y: number, z: number): void {
    this.loop('aim', false, x, y, z);
    this.once('cast', x, y, z);
    this.loop('float', true, x, y, z);
    this.last = 0;
  }

  /**
   * Følger formelens klokke (`t` = sekunder siden klikket, −1 når den ikke er
   * i gang) og starter smellet så toppen av lyden ligger på treffet.
   */
  follow(t: number, x: number, y: number, z: number): void {
    const before = this.last;
    this.last = t;
    if (before < 0 || t < before) return;
    const crossed = (at: number): boolean => before < at && t >= at;
    if (crossed(GRAVITY_T.impact - SLAM_PEAK)) this.once('slam', x, y, z);
    if (crossed(GRAVITY_T.slam)) this.loop('float', false, x, y, z);
  }

  /** Alt stilner (formelen byttes, eller runden er over). */
  stop(): void {
    this.last = -1;
    this.loop('aim', false, 0, 0, 0);
    this.loop('float', false, 0, 0, 0);
  }
}
