/**
 * Slim-trykkbølge (`slimePulse`): passivt kort som låses opp av Slimkongen /
 * The Slime King's Crown. Sender ut en grønn, elastisk slim-sjokkbølge rundt
 * magikeren når du tar skade eller blir omringet, som dytter, skader og bremser
 * monstrene rundt deg.
 */
import * as THREE from 'three';
import type { Particles } from '../fx/Particles';
import { tune } from '../balance/tune';
import { waveGeometry, waveMaterial } from './paintFx';

export const SLIME_PULSE = tune('spells', 'SLIME_PULSE', {
  /** Grunnradius på slim-trykkbølgen (m). */
  radius: 4.8,
  /** Grunnskade. */
  damage: 35,
  /** Dytt utover (m/s). */
  strength: 11,
  /** Løft oppover. */
  lift: 0.75,
  /** Hvor lenge monstrene bremses etter treff (s). */
  slowDuration: 2.5,
  /** Avstand for automatisk utløsning når svermen omringer deg (m). */
  surroundRadius: 2.5,
  /** Minst så mange sverm-monstre helt inntil for å utløse automatisk. */
  surroundCount: 3,
} as const);

const GREEN_BRIGHT = new THREE.Color('#a6ff96');
const GREEN_DEEP = new THREE.Color('#47c94a');
const RING_LIFE = 0.42;

export class SlimePulseFx {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private age = RING_LIFE;
  private maxR: number = SLIME_PULSE.radius;

  constructor(private readonly goo: Particles) {
    this.group.name = 'slime-pulse';
    this.mat = waveMaterial(GREEN_BRIGHT, GREEN_DEEP, 4.2, true);
    this.mat.uniforms.uThin!.value = 0.08;
    this.ring = new THREE.Mesh(waveGeometry(0.5, 64), this.mat);
    this.ring.visible = false;
    this.ring.renderOrder = 3;
    this.group.add(this.ring);
  }

  /** Visuell sjokkbølge + grønne slimdråper rundt føttene. */
  burst(feet: THREE.Vector3, radius: number): void {
    this.age = 0;
    this.maxR = radius;
    this.ring.position.set(feet.x, feet.y + 0.14, feet.z);
    this.ring.rotation.y = Math.random() * Math.PI * 2;
    this.ring.scale.setScalar(0.3);
    this.ring.visible = true;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + (Math.random() - 0.5) * 0.15;
      const spd = 4 + Math.random() * (radius * 1.4);
      this.goo.spawn({
        x: feet.x + Math.cos(a) * 0.4,
        y: feet.y + 0.4 + Math.random() * 0.4,
        z: feet.z + Math.sin(a) * 0.4,
        vx: Math.cos(a) * spd,
        vy: 1.6 + Math.random() * 2.8,
        vz: Math.sin(a) * spd,
        color: i % 2 ? GREEN_BRIGHT : GREEN_DEEP,
        life: 0.45 + Math.random() * 0.35,
        size: 0.12 + Math.random() * 0.12,
        gravity: 12,
        drag: 1.8,
      });
    }
  }

  update(dt: number): void {
    if (this.age >= RING_LIFE) return;
    this.age += dt;
    const t = Math.min(1, this.age / RING_LIFE);
    const r = this.maxR * (0.15 + 0.85 * (1 - Math.pow(1 - t, 3)));
    this.ring.scale.setScalar(Math.max(0.01, r));
    this.mat.uniforms.uT!.value = t;
    this.mat.uniforms.uAlpha!.value = 0.9 * (1 - t * t);
    if (t >= 1) this.ring.visible = false;
  }

  clear(): void {
    this.age = RING_LIFE;
    this.ring.visible = false;
  }
}
