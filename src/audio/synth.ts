/**
 * Rene hjelpefunksjoner for lyd: ingen Web Audio her, så alt kan testes.
 * Lydene lages i kode (ingen lydfiler), og her beskrives *hva* som skal
 * spilles: toner, kvitter og volumkurver.
 */
import { range, type Rng } from '../core/random';

/** Gjør lydstyrke-innstillingen (0–1) om til forsterkning. Ørene hører logaritmisk, så vi kvadrerer. */
export function volumeToGain(volume: number, enabled: boolean): number {
  if (!enabled) return 0;
  const v = Math.min(1, Math.max(0, volume));
  return v * v;
}

/** En tone som glir fra f0 til f1 (Hz). Tider i sekunder fra frasens start. */
export interface ToneNote {
  t: number;
  dur: number;
  f0: number;
  f1: number;
  gain: number;
}

export type BirdSpecies = 'tit' | 'warbler' | 'dove' | 'chirper';
export const BIRD_SPECIES: BirdSpecies[] = ['tit', 'warbler', 'dove', 'chirper'];

/**
 * Lager én sangfrase for en fugleart. Hver fugl har sin egen stil:
 * - kjøttmeis-aktig «ti-tu ti-tu»
 * - sanger: rask, fallende trille
 * - due: dype, myke «hu-hu»
 * - kvitrer: korte, stigende pip
 */
export function birdPhrase(species: BirdSpecies, rng: Rng, pitch = 1): ToneNote[] {
  const notes: ToneNote[] = [];
  let t = 0;
  switch (species) {
    case 'tit': {
      const reps = 2 + Math.floor(rng() * 3);
      const hi = range(rng, 4800, 5600) * pitch;
      const lo = hi * range(rng, 0.72, 0.8);
      for (let i = 0; i < reps; i++) {
        notes.push({ t, dur: 0.11, f0: hi, f1: hi * 0.97, gain: 0.9 });
        t += 0.14;
        notes.push({ t, dur: 0.13, f0: lo, f1: lo * 0.95, gain: 0.8 });
        t += 0.22;
      }
      break;
    }
    case 'warbler': {
      const count = 8 + Math.floor(rng() * 7);
      let f = range(rng, 4200, 5000) * pitch;
      for (let i = 0; i < count; i++) {
        notes.push({ t, dur: 0.035, f0: f * 1.08, f1: f * 0.9, gain: 0.55 + 0.45 * Math.sin((i / count) * Math.PI) });
        t += 0.055;
        f *= 0.985;
      }
      // Avslutter med en høy krusedull
      notes.push({ t: t + 0.03, dur: 0.12, f0: f * 1.2, f1: f * 1.6, gain: 0.7 });
      break;
    }
    case 'dove': {
      const base = range(rng, 440, 540) * pitch;
      const pattern = [0.36, 0.5, 0.36];
      for (let i = 0; i < pattern.length; i++) {
        const f = base * (i === 1 ? 1.06 : 1);
        notes.push({ t, dur: pattern[i], f0: f * 0.96, f1: f * 0.92, gain: 0.8 });
        t += pattern[i] + 0.12;
      }
      break;
    }
    case 'chirper': {
      const count = 3 + Math.floor(rng() * 3);
      for (let i = 0; i < count; i++) {
        const f = range(rng, 2600, 3400) * pitch;
        notes.push({ t, dur: 0.07, f0: f, f1: f * range(rng, 1.6, 2), gain: 0.75 });
        t += range(rng, 0.1, 0.18);
      }
      break;
    }
  }
  return notes;
}

/** Hvor lenge en frase varer (sekunder). */
export function phraseLength(notes: ToneNote[]): number {
  return notes.reduce((m, n) => Math.max(m, n.t + n.dur), 0);
}

/**
 * Vindkast: en verdi 0–1 som beveger seg mykt mot et tilfeldig mål.
 * Ren tilstandsmaskin så den kan testes og brukes både til lyd og gress.
 */
export class GustModel {
  value = 0.3;
  private target = 0.3;
  private timer = 0;

  constructor(private readonly rng: Rng) {}

  update(dt: number): number {
    this.timer -= dt;
    if (this.timer <= 0) {
      // Av og til et kraftig kast, ellers rolig bris
      this.target = this.rng() < 0.25 ? range(this.rng, 0.65, 1) : range(this.rng, 0.12, 0.45);
      this.timer = range(this.rng, 2.5, 7);
    }
    const speed = this.target > this.value ? 0.45 : 0.25;
    this.value += (this.target - this.value) * Math.min(1, dt * speed);
    return this.value;
  }
}
