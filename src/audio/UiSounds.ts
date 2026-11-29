/**
 * Små lyder i menyene: et lett tikk når musa går over en knapp, et klikk når
 * du trykker, og en magisk klang når eventyret starter.
 */
import type { AudioEngine } from './AudioEngine';

export type UiSound = 'hover' | 'click' | 'select' | 'start' | 'pause' | 'resume' | 'bind';

export class UiSounds {
  private lastHover: Element | null = null;

  constructor(private readonly audio: AudioEngine) {
    // Lytter på hele siden, så alle knapper i menyene får lyd automatisk
    document.addEventListener('pointerover', (e) => {
      const b = (e.target as Element | null)?.closest?.('button');
      if (b === this.lastHover) return;
      this.lastHover = b ?? null;
      if (b && !(b as HTMLButtonElement).disabled) this.play('hover');
    });
    document.addEventListener('click', (e) => {
      const b = (e.target as Element | null)?.closest?.('button');
      if (!b || (b as HTMLButtonElement).disabled) return;
      // Start og Fortsett har egne lyder (spilles når spillet starter)
      if (b.classList.contains('primary') && !b.closest('.settings-buttons')) return;
      this.play(b.classList.contains('choice') || b.classList.contains('seg-option') ? 'select' : 'click');
    });
  }

  play(kind: UiSound): void {
    const ctx = this.audio.ctx;
    if (!ctx || !this.audio.ready) return;
    const t = ctx.currentTime + 0.005;
    const out = this.audio.bus('ui');
    switch (kind) {
      case 'hover':
        this.tone(out, t, 2400, 2600, 0.035, 0.05, 'sine');
        break;
      case 'click':
        this.tone(out, t, 900, 600, 0.06, 0.18, 'triangle');
        this.tone(out, t + 0.03, 1350, 1300, 0.06, 0.08, 'sine');
        break;
      case 'bind':
        this.tone(out, t, 1200, 1800, 0.07, 0.15, 'triangle');
        break;
      case 'select':
        // Liten glitrende arpeggio
        [1318.5, 1661.2, 1975.5].forEach((f, i) => this.tone(out, t + i * 0.045, f, f, 0.18, 0.12, 'sine'));
        break;
      case 'pause':
        this.tone(out, t, 700, 420, 0.18, 0.2, 'triangle');
        break;
      case 'resume':
        this.tone(out, t, 420, 700, 0.16, 0.2, 'triangle');
        break;
      case 'start': {
        // Magisk «swoosh» + akkord som klinger ut
        const ctxNoise = ctx.createBufferSource();
        ctxNoise.buffer = this.audio.noiseBuffer('pink');
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2;
        bp.frequency.setValueAtTime(400, t);
        bp.frequency.exponentialRampToValueAtTime(5000, t + 0.6);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0, t);
        ng.gain.linearRampToValueAtTime(0.35, t + 0.25);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
        ctxNoise.connect(bp).connect(ng).connect(out);
        ctxNoise.start(t);
        ctxNoise.stop(t + 0.9);
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
          this.tone(out, t + 0.15 + i * 0.07, f, f, 1.4, 0.13, 'sine'),
        );
        break;
      }
    }
  }

  private tone(out: AudioNode, t: number, f0: number, f1: number, dur: number, gain: number, type: OscillatorType): void {
    const ctx = this.audio.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
}
