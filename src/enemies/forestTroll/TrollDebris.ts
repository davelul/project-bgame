import * as THREE from 'three';

import { createRng, range } from '../../core/random';
import { lineMaterial, ramp } from '../../player/apprentice/build';
import { glowSprite } from './TrollModel';

/**
 * Det som blir igjen når trollet knuses: steinblokker i flere størrelser,
 * moseklumper og sopphatter som kastes utover, spretter og faller til ro i
 * en haug, pluss støvskyer og grus. Alle bitene av samme slag tegnes i ett
 * tegnekall (InstancedMesh).
 */
interface Piece {
  mesh: THREE.InstancedMesh;
  index: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  spin: THREE.Vector3;
  size: THREE.Vector3;
  /** Omtrentlig radius, og hvor høyt i haugen den legger seg (0–1). */
  r: number;
  layer: number;
  life: number;
  /** Grus forsvinner fort, steinblokkene blir liggende en stund. */
  keep: number;
  still: boolean;
}

interface Puff {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  max: number;
  size: number;
  grow: number;
  alpha: number;
}

let shapes: { rock: THREE.BufferGeometry; moss: THREE.BufferGeometry; cap: THREE.BufferGeometry } | null = null;
const GRAVITY = 16;
const BOUNCE = 0.3;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

function chunk(seed: number, detail: number, rough: number, flat: boolean): THREE.BufferGeometry {
  const rng = createRng(seed);
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position');
  // Samme punkt finnes flere ganger i geometrien: flytt dem likt
  const moved = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)}|${p.getY(i).toFixed(3)}|${p.getZ(i).toFixed(3)}`;
    let k = moved.get(key);
    if (k === undefined) moved.set(key, (k = 1 + range(rng, -rough, rough)));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.82, p.getZ(i) * k);
  }
  if (!flat) {
    const out = g.clone();
    out.computeVertexNormals();
    return out;
  }
  g.computeVertexNormals();
  return g;
}

export class TrollDebris {
  readonly group = new THREE.Group();
  private readonly rocks: THREE.InstancedMesh;
  private readonly moss: THREE.InstancedMesh;
  private readonly caps: THREE.InstancedMesh;
  private readonly pieces: Piece[] = [];
  private readonly puffs: Puff[] = [];
  private readonly center = new THREE.Vector3();
  private readonly rng = createRng(5);
  private ground = 0;

  constructor() {
    const make = (geo: THREE.BufferGeometry, max: number, outline: number, line: string, color = '#ffffff') => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ color, gradientMap: ramp }), max);
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, _c.set('#ffffff'));
      this.group.add(m);
      const o = new THREE.InstancedMesh(geo, lineMaterial(line, outline), max);
      o.instanceMatrix = m.instanceMatrix;
      o.frustumCulled = false;
      o.count = 0;
      m.userData.outline = o;
      this.group.add(o);
      return m;
    };
    // Formene deles av alle troll
    shapes ??= {
      rock: chunk(3, 1, 0.22, true),
      moss: chunk(9, 2, 0.16, false),
      cap: new THREE.LatheGeometry([[0.02, 0.0], [0.6, -0.04], [1, -0.02], [0.94, 0.14], [0.7, 0.4], [0.35, 0.58], [0.001, 0.62]].map(([x, y]) => new THREE.Vector2(x!, y!)), 12),
    };
    this.rocks = make(shapes.rock, 140, 0.035, '#2b2620');
    this.moss = make(shapes.moss, 24, 0.03, '#22321c');
    this.caps = make(shapes.cap, 16, 0.04, '#33241a');
  }

  private add(mesh: THREE.InstancedMesh, pos: THREE.Vector3, size: number, color: THREE.Color, keep: number): Piece | null {
    if (mesh.count >= mesh.instanceMatrix.count) return null;
    const rng = this.rng;
    const index = mesh.count++;
    (mesh.userData.outline as THREE.InstancedMesh).count = mesh.count;
    mesh.setColorAt(index, color);
    mesh.instanceColor!.needsUpdate = true;
    const piece: Piece = {
      mesh, index, pos: pos.clone(), vel: new THREE.Vector3(),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 6.28, rng() * 6.28, rng() * 6.28)),
      spin: new THREE.Vector3(range(rng, -1, 1), range(rng, -1, 1), range(rng, -1, 1)).multiplyScalar(range(rng, 2, 9)),
      size: new THREE.Vector3(size * range(rng, 0.8, 1.25), size * range(rng, 0.7, 1.1), size * range(rng, 0.8, 1.25)),
      r: size, layer: rng(), life: 0, keep, still: false,
    };
    mesh.setMatrixAt(index, _m.compose(piece.pos, piece.quat, piece.size));
    mesh.instanceMatrix.needsUpdate = true;
    this.pieces.push(piece);
    return piece;
  }

  /** Trollet knuses: en bit for hvert punkt, kastet ut fra `center`. */
  burst(points: { p: THREE.Vector3; size: number; kind: 'rock' | 'moss' | 'cap' }[], center: THREE.Vector3, ground: number): void {
    const rng = this.rng;
    this.center.copy(center);
    this.ground = ground;
    for (const pt of points) {
      const mesh = pt.kind === 'rock' ? this.rocks : pt.kind === 'moss' ? this.moss : this.caps;
      const color = pt.kind === 'rock' ? _c.setHSL(0.1, 0.04, range(rng, 0.2, 0.36)) : pt.kind === 'moss' ? _c.setHSL(range(rng, 0.2, 0.26), 0.25, range(rng, 0.14, 0.22)) : _c.setHSL(0.08, 0.3, range(rng, 0.4, 0.52));
      const piece = this.add(mesh, pt.p, pt.size, color, range(rng, 6.2, 7.6));
      if (!piece) continue;
      const out = _v.subVectors(pt.p, center);
      out.y *= 0.35;
      const far = out.length() || 1;
      piece.vel.copy(out).multiplyScalar((range(rng, 0.5, 2.6) / far) * (pt.kind === 'rock' ? 1 : 1.6));
      piece.vel.y += range(rng, 0.5, 4.5);
      // Små biter: flere, og de flyr lenger
      if (pt.kind === 'rock' && rng() < 0.75) {
        const small = this.add(this.rocks, pt.p.clone().add(_v.set(range(rng, -1, 1), range(rng, -1, 1), range(rng, -1, 1)).multiplyScalar(pt.size)), pt.size * range(rng, 0.25, 0.5), _c.setHSL(0.1, 0.04, range(rng, 0.2, 0.34)), range(rng, 5, 7));
        if (small) small.vel.set(range(rng, -1, 1), 0, range(rng, -1, 1)).multiplyScalar(range(rng, 2, 6.5)).setY(range(rng, 2, 7.5));
      }
    }
    // Støvskyen: en stor, myk sky som velter utover langs bakken og stiger
    for (let i = 0; i < 26; i++) {
      const a = rng() * 6.28;
      const d = range(rng, 0.2, 1.6);
      const up = range(rng, 0.2, center.y * 1.5);
      this.puff(_v.set(center.x + Math.cos(a) * d, ground + up, center.z + Math.sin(a) * d), range(rng, 1.3, 2.6), _s.set(Math.cos(a) * range(rng, 1.5, 4), range(rng, 0.2, 1.4), Math.sin(a) * range(rng, 1.5, 4)), range(rng, 1.3, 2.4), 0.75);
    }
  }

  /** Litt grus som drysser ned før trollet sprekker. */
  crumb(pos: THREE.Vector3, size: number, ground: number): void {
    const rng = this.rng;
    this.ground = ground;
    const piece = this.add(this.rocks, pos, size * range(rng, 0.5, 1.3), _c.setHSL(0.1, 0.04, range(rng, 0.2, 0.34)), 1.6);
    if (piece) piece.vel.set(range(rng, -0.7, 0.7), range(rng, 0, 0.8), range(rng, -0.7, 0.7));
  }

  /** En myk støvdott. */
  puff(pos: THREE.Vector3, size: number, vel: THREE.Vector3, life: number, alpha = 0.6): void {
    const map = glowSprite();
    if (!map) return;
    let p = this.puffs.find((q) => q.life >= q.max);
    if (!p) {
      if (this.puffs.length >= 60) return;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: '#d9d2c4', transparent: true, depthWrite: false }));
      this.group.add(sprite);
      p = { sprite, vel: new THREE.Vector3(), life: 0, max: 1, size: 1, grow: 1, alpha: 1 };
      this.puffs.push(p);
    }
    p.sprite.position.copy(pos);
    p.sprite.visible = true;
    p.vel.copy(vel);
    p.life = 0;
    p.max = life;
    p.size = size;
    p.grow = range(this.rng, 1.2, 2.2);
    p.alpha = alpha;
  }

  update(dt: number): void {
    for (const p of this.pieces) {
      p.life += dt;
      if (!p.still) {
        p.vel.y -= GRAVITY * dt;
        p.pos.addScaledVector(p.vel, dt);
        const rate = p.spin.length();
        if (rate > 1e-3) p.quat.premultiply(_q.setFromAxisAngle(_v.copy(p.spin).divideScalar(rate), rate * dt));
        // Bakken, og haugen som bygger seg opp i midten
        const far = Math.hypot(p.pos.x - this.center.x, p.pos.z - this.center.z);
        const heap = p.keep > 3 ? Math.pow(Math.max(0, 1 - far / 2.4), 1.5) * p.layer * 1.5 : 0;
        const floor = this.ground + p.r * 0.5 + heap;
        if (p.pos.y < floor) {
          p.pos.y = floor;
          if (p.vel.y < -1.2) {
            p.vel.y *= -BOUNCE;
            p.vel.x *= 0.62;
            p.vel.z *= 0.62;
            p.spin.multiplyScalar(0.55);
          } else {
            p.vel.y = 0;
            const drag = Math.exp(-7 * dt);
            p.vel.x *= drag;
            p.vel.z *= drag;
            p.spin.multiplyScalar(Math.exp(-9 * dt));
            if (p.vel.lengthSq() < 0.01 && p.spin.lengthSq() < 0.04) p.still = true;
          }
        }
      }
      // Etter en stund synker bitene ned i jorda og blir borte
      const gone = Math.max(0, (p.life - p.keep) / 1.4);
      if (gone > 0) p.pos.y -= dt * 0.25 * p.r;
      const k = Math.max(0, 1 - gone);
      p.mesh.setMatrixAt(p.index, _m.compose(p.pos, p.quat, _s.copy(p.size).multiplyScalar(k)));
      p.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.pieces.length > 0 && this.pieces.every((p) => p.life > p.keep + 1.4)) this.clear(false);
    for (const p of this.puffs) {
      if (p.life >= p.max) continue;
      p.life += dt;
      const t = Math.min(1, p.life / p.max);
      p.vel.multiplyScalar(Math.exp(-2.2 * dt));
      p.vel.y += 0.25 * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.sprite.scale.setScalar(p.size * (1 + p.grow * (1 - Math.pow(1 - t, 2))));
      p.sprite.material.opacity = p.alpha * Math.min(1, t * 8) * Math.pow(1 - t, 1.4);
      if (t >= 1) p.sprite.visible = false;
    }
  }

  /** Frigjør det dette trollet eier (formene deles og blir stående). */
  dispose(): void {
    for (const m of [this.rocks, this.moss, this.caps]) {
      (m.material as THREE.Material).dispose();
      m.dispose();
      (m.userData.outline as THREE.InstancedMesh).dispose();
    }
    for (const p of this.puffs) p.sprite.material.dispose();
  }

  clear(dust = true): void {
    this.pieces.length = 0;
    for (const m of [this.rocks, this.moss, this.caps]) {
      m.count = 0;
      (m.userData.outline as THREE.InstancedMesh).count = 0;
    }
    if (dust) {
      for (const p of this.puffs) {
        p.life = p.max;
        p.sprite.visible = false;
      }
    }
  }
}
