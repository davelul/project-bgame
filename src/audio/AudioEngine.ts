/**
 * Lydmotoren. Alt lages med Web Audio i kode: ingen lydfiler.
 *
 * Nettlesere lar ikke en side spille lyd før brukeren har klikket eller
 * trykket en tast, så motoren «låses opp» ved første trykk.
 *
 * Mikser:  ui ─┐
 *        sfx ─┼─> master (lydstyrke) ─> komprimator ─> høyttalere
 *    ambience ─┘
 */
import * as THREE from 'three';
import { volumeToGain } from './synth';

export type Bus = 'ui' | 'sfx' | 'ambience';

const BUS_LEVEL: Record<Bus, number> = { ui: 0.55, sfx: 1, ambience: 0.6 };

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<Bus, GainNode>;
  private noise: Partial<Record<'white' | 'pink' | 'brown', AudioBuffer>> = {};
  private volume = 0.8;
  private enabled = true;
  private readonly readyListeners: ((ctx: AudioContext) => void)[] = [];

  constructor() {
    const unlock = (): void => {
      this.unlock();
    };
    // Første klikk eller tastetrykk låser opp lyden
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    // Ingen lyd når fanen er skjult
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** Kalles når lyden er klar (med en gang hvis den allerede er det). */
  onReady(fn: (ctx: AudioContext) => void): void {
    if (this.ctx) fn(this.ctx);
    else this.readyListeners.push(fn);
  }

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(comp);
    this.buses = {} as Record<Bus, GainNode>;
    for (const bus of Object.keys(BUS_LEVEL) as Bus[]) {
      const g = ctx.createGain();
      g.gain.value = BUS_LEVEL[bus];
      g.connect(this.master);
      this.buses[bus] = g;
    }
    // Mykt inn i stedet for et brått smell
    this.applyVolume(0.8);
    void ctx.resume();
    for (const fn of this.readyListeners.splice(0)) fn(ctx);
  }

  setVolume(volume: number, enabled: boolean): void {
    this.volume = volume;
    this.enabled = enabled;
    this.applyVolume(0.15);
  }

  private applyVolume(fade: number): void {
    if (!this.ctx) return;
    const g = this.master.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(volumeToGain(this.volume, this.enabled), now + fade);
  }

  bus(name: Bus): AudioNode {
    return this.buses[name];
  }

  /** Støy i en buffer som kan loopes: hvit (sus), rosa (regn/blader) eller brun (vind/brus). */
  noiseBuffer(kind: 'white' | 'pink' | 'brown'): AudioBuffer {
    const cached = this.noise[kind];
    if (cached) return cached;
    const ctx = this.ctx!;
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'pink') {
        // Paul Kellets filter
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
    // Jevn overgang i loopen
    const fade = 2048;
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k;
    }
    this.noise[kind] = buf;
    return buf;
  }

  /** Flytter «ørene» til kameraet, så lyder i verden kommer fra riktig retning. */
  updateListener(camera: THREE.Camera): void {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const p = camera.getWorldPosition(_pos);
    const f = _fwd.set(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(_quat));
    const u = _up.set(0, 1, 0).applyQuaternion(_quat);
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(p.x, t, 0.02);
      l.positionY.setTargetAtTime(p.y, t, 0.02);
      l.positionZ.setTargetAtTime(p.z, t, 0.02);
      l.forwardX.setTargetAtTime(f.x, t, 0.02);
      l.forwardY.setTargetAtTime(f.y, t, 0.02);
      l.forwardZ.setTargetAtTime(f.z, t, 0.02);
      l.upX.setTargetAtTime(u.x, t, 0.02);
      l.upY.setTargetAtTime(u.y, t, 0.02);
      l.upZ.setTargetAtTime(u.z, t, 0.02);
    } else {
      // Eldre nettlesere (Firefox)
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
    }
  }

  /** Lager en lydkilde på et fast sted i verden. */
  panner(x: number, y: number, z: number, refDistance = 4, maxDistance = 80): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = refDistance;
    p.maxDistance = maxDistance;
    p.rolloffFactor = 1.1;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else p.setPosition(x, y, z);
    return p;
  }
}

const _pos = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _quat = new THREE.Quaternion();
