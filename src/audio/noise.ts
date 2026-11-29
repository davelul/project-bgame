import type { AudioEngine } from './AudioEngine';

/**
 * Et kort, filtrert støy-utbrudd: brukes til smell, sus, knas og splinter.
 * `f1` > 0 lar filteret gli fra `f0` til `f1` mens lyden dør ut.
 */
export function noiseBurst(
  audio: AudioEngine,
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
  const ctx = audio.ctx!;
  const src = ctx.createBufferSource();
  src.buffer = audio.noiseBuffer(kind);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 > 0) f.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 2);
  src.stop(t + attack + decay + 0.05);
}

/** En kort tone som klinger ut (treklang, metallklang, dunk). */
export function ping(
  ctx: AudioContext,
  out: AudioNode,
  t: number,
  type: OscillatorType,
  f0: number,
  f1: number,
  gain: number,
  decay: number,
): void {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 > 0 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + Math.min(0.08, decay * 0.5));
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + decay + 0.05);
}
