import * as THREE from 'three';

import type { Apprentice } from './Apprentice';
import { starTexture } from './textures';

/**
 * Lyseffektene som hører til lærlingens trylleanimasjoner: gnister rundt
 * klohånden, støv, stein og sjokkbølge når staven slås i bakken, stjernen
 * når han knipser, lyssporet etter staven i kuttet, og lysfnugg når han
 * svever eller løfter staven.
 */
const MAX = 500;
const TRAIL = 30;

const VERT = /* glsl */ `
  attribute vec4 aColor;
  attribute float aSize;
  uniform float uScale;
  varying vec4 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  varying vec4 vColor;
  uniform float uSoft;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, uSoft, d);
    gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  }
`;

class Particles {
  readonly points: THREE.Points;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly col = new Float32Array(MAX * 4);
  private readonly size = new Float32Array(MAX);
  private readonly vel = new Float32Array(MAX * 3);
  private readonly life = new Float32Array(MAX);
  private readonly span = new Float32Array(MAX);
  private readonly base = new Float32Array(MAX * 5);
  private readonly grav = new Float32Array(MAX);
  private next = 0;
  readonly material: THREE.ShaderMaterial;

  constructor(additive: boolean) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 600 }, uSoft: { value: additive ? 0.0 : 0.15 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  /** `grow` < 0: krymper, > 0: vokser (støv). */
  spawn(p: THREE.Vector3, v: THREE.Vector3, color: THREE.Color, alpha: number, size: number, life: number, gravity: number, grow = -1): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.base.set([color.r, color.g, color.b, alpha, size], i * 5);
    this.life[i] = life;
    this.span[i] = life;
    this.grav[i] = gravity;
    this.size[i] = 0;
    this.growth[i] = grow;
  }
  private readonly growth = new Float32Array(MAX);

  update(dt: number): void {
    for (let i = 0; i < MAX; i++) {
      if (this.span[i]! <= 0) continue;
      this.life[i]! -= dt;
      const k = Math.max(0, this.life[i]! / this.span[i]!);
      if (k <= 0) {
        this.span[i] = 0;
        this.col[i * 4 + 3] = 0;
        this.size[i] = 0;
        continue;
      }
      const g = this.grav[i]!;
      this.vel[i * 3 + 1]! -= g * dt;
      const drag = Math.exp(-dt * (g > 5 ? 0.6 : 2.2));
      for (let a = 0; a < 3; a++) {
        this.vel[i * 3 + a]! *= drag;
        this.pos[i * 3 + a]! += this.vel[i * 3 + a]! * dt;
      }
      if (g > 5 && this.pos[i * 3 + 1]! < 0.02) {
        this.pos[i * 3 + 1] = 0.02;
        this.vel[i * 3 + 1] = Math.abs(this.vel[i * 3 + 1]!) * 0.3;
      }
      const grow = this.growth[i]!;
      this.col[i * 4] = this.base[i * 5]!;
      this.col[i * 4 + 1] = this.base[i * 5 + 1]!;
      this.col[i * 4 + 2] = this.base[i * 5 + 2]!;
      this.col[i * 4 + 3] = this.base[i * 5 + 3]! * (grow > 0 ? k * Math.min(1, (1 - k) * 8) : Math.min(1, k * 2.5));
      this.size[i] = this.base[i * 5 + 4]! * (grow > 0 ? 1 + (1 - k) * grow : 0.35 + 0.65 * k);
    }
    const g = this.points.geometry;
    (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
  }
}

const CYAN = new THREE.Color('#7fe9ff');
const WHITE = new THREE.Color('#f4feff');
const GOLD = new THREE.Color('#ffd27a');
const DUST = new THREE.Color('#d2c19a');
const STONE = new THREE.Color('#6e5c46');
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const _p = new THREE.Vector3();
const _v = new THREE.Vector3();
const _t = new THREE.Vector3();

export class ApprenticeFx {
  /** Legges i scenen (ikke under figuren): effektene blir igjen der de oppsto. */
  readonly group = new THREE.Group();
  private readonly sparks = new Particles(true);
  private readonly dust = new Particles(false);
  private readonly arcs: THREE.LineSegments;
  private readonly rings: { mesh: THREE.Mesh; t: number; delay: number }[] = [];
  private readonly star: THREE.Sprite | null = null;
  private starT = 1;
  private readonly trail: THREE.Mesh;
  private readonly samples: { a: THREE.Vector3; b: THREE.Vector3; age: number }[] = [];
  private arcT = 0;
  private acc = 0;

  constructor(private readonly who: Apprentice) {
    this.group.add(this.sparks.points, this.dust.points);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(7 * 6 * 2 * 3), 3));
    this.arcs = new THREE.LineSegments(arcGeo, new THREE.LineBasicMaterial({ color: '#c8fbff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.arcs.frustumCulled = false;
    this.group.add(this.arcs);
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.RingGeometry(0.86, 1, 56, 1);
      ring.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: i === 0 ? '#fff0c0' : '#9ff2ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      mesh.visible = false;
      this.rings.push({ mesh, t: 1, delay: i * 0.08 });
      this.group.add(mesh);
    }
    const star = starTexture();
    if (star) {
      this.star = new THREE.Sprite(new THREE.SpriteMaterial({ map: star, color: '#c9fbff', blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0, toneMapped: false }));
      this.star.renderOrder = 5;
      this.group.add(this.star);
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3));
    tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    tg.setIndex(idx);
    this.trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 4;
    this.group.add(this.trail);
    who.onEvent = (name) => this.burst(name);
  }

  /** Høyden på bildet i piksler og kameraets synsvinkel, så gnistene får riktig størrelse. */
  setView(height: number, fov: number): void {
    const s = height / (2 * Math.tan((fov * Math.PI) / 360));
    this.sparks.material.uniforms.uScale!.value = s;
    this.dust.material.uniforms.uScale!.value = s;
  }

  private hand(side: 'L' | 'R', out: THREE.Vector3): THREE.Vector3 {
    const h = side === 'L' ? this.who.model.joints.handL : this.who.model.joints.handR;
    return h.localToWorld(out.set(0, -0.09, 0));
  }

  burst(name: string): void {
    const j = this.who.model.joints;
    if (name === 'slam') {
      const at = j.staff.getWorldPosition(new THREE.Vector3());
      at.y = Math.max(0.02, at.y - this.who.pose.lift);
      for (const r of this.rings) {
        r.t = -r.delay;
        r.mesh.position.copy(at).setY(at.y + 0.03);
      }
      for (let i = 0; i < 20; i++) {
        const a = rnd(0, Math.PI * 2);
        const sp = rnd(1.2, 3.4);
        _v.set(Math.cos(a) * sp, rnd(0.2, 1.1), Math.sin(a) * sp);
        this.dust.spawn(_p.copy(at).setY(0.08), _v, DUST, 0.2, rnd(0.2, 0.38), rnd(0.7, 1.2), -0.4, 1.8);
      }
      for (let i = 0; i < 22; i++) {
        const a = rnd(0, Math.PI * 2);
        const sp = rnd(1.0, 3.2);
        _v.set(Math.cos(a) * sp, rnd(2.2, 5.2), Math.sin(a) * sp);
        this.dust.spawn(_p.copy(at).setY(0.06), _v, STONE, 1, rnd(0.025, 0.055), rnd(0.8, 1.3), 12);
      }
      for (let i = 0; i < 46; i++) {
        const a = rnd(0, Math.PI * 2);
        const sp = rnd(2.5, 6.5);
        _v.set(Math.cos(a) * sp, rnd(0.3, 2.6), Math.sin(a) * sp);
        this.sparks.spawn(_p.copy(at).setY(0.07), _v, i % 3 === 0 ? CYAN : GOLD, 1, rnd(0.05, 0.11), rnd(0.35, 0.7), 2.5);
      }
    } else if (name === 'snap') {
      this.starT = 0;
      this.who.model.fingers.L[2]!.mid.localToWorld(_t.set(0, -0.02, 0));
      _t.y += 0.045;
      this.star?.position.copy(_t);
      for (let i = 0; i < 14; i++) {
        _v.set(rnd(-1, 1), rnd(-0.6, 1.2), rnd(-1, 1)).multiplyScalar(1.3);
        this.sparks.spawn(_t, _v, i % 2 ? CYAN : WHITE, 1, rnd(0.025, 0.05), rnd(0.25, 0.5), 1.5);
      }
    } else if (name === 'claw') {
      this.hand('L', _t);
      for (let i = 0; i < 26; i++) {
        _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(0.8, 2.6));
        this.sparks.spawn(_t, _v, i % 2 ? CYAN : WHITE, 1, rnd(0.03, 0.07), rnd(0.2, 0.45), 0);
      }
    } else if (name === 'land') {
      const at = j.pelvis.getWorldPosition(new THREE.Vector3());
      for (let i = 0; i < 10; i++) {
        const a = rnd(0, Math.PI * 2);
        _v.set(Math.cos(a) * rnd(0.6, 1.4), rnd(0.1, 0.4), Math.sin(a) * rnd(0.6, 1.4));
        this.dust.spawn(_p.set(at.x, 0.06, at.z), _v, DUST, 0.16, rnd(0.2, 0.35), rnd(0.5, 0.8), -0.2, 1.4);
      }
    }
  }

  update(dt: number): void {
    const p = this.who.pose;
    const m = this.who.model;
    this.acc += dt;
    // Klo: knitrende gnister og små lyn rundt hånden
    const arcMat = this.arcs.material as THREE.LineBasicMaterial;
    arcMat.opacity = p.spark * (0.6 + 0.4 * Math.random());
    if (p.spark > 0.05) {
      this.hand('L', _t);
      const n = Math.floor(p.spark * 90 * dt + Math.random());
      for (let i = 0; i < n; i++) {
        _p.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(0.03, 0.16)).add(_t);
        _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(0.9);
        this.sparks.spawn(_p, _v, Math.random() < 0.5 ? CYAN : WHITE, 1, rnd(0.02, 0.05), rnd(0.12, 0.3), 0);
      }
      this.arcT -= dt;
      if (this.arcT <= 0) {
        this.arcT = 0.045;
        const pos = this.arcs.geometry.getAttribute('position') as THREE.BufferAttribute;
        let k = 0;
        for (let a = 0; a < 7; a++) {
          const from = _p.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(0.04).add(_t).clone();
          const dir = _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1.6, 0.4)).normalize().clone();
          for (let s = 0; s < 6; s++) {
            const to = from.clone().addScaledVector(dir, rnd(0.02, 0.045)).add(_v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(0.022));
            pos.setXYZ(k++, from.x, from.y, from.z);
            pos.setXYZ(k++, to.x, to.y, to.z);
            from.copy(to);
          }
        }
        pos.needsUpdate = true;
      }
    }
    // Sveving: cyan fnugg stiger fra hendene. Løfte stav: gylne fnugg fra staven.
    if (p.updraft > 0.3) {
      const n = Math.floor(p.updraft * 34 * dt + Math.random());
      for (let i = 0; i < n; i++) {
        this.hand(Math.random() < 0.5 ? 'L' : 'R', _t);
        _p.set(rnd(-0.07, 0.07), rnd(-0.05, 0.05), rnd(-0.07, 0.07)).add(_t);
        _v.set(rnd(-0.15, 0.15), rnd(-0.5, 0.25), rnd(-0.15, 0.15));
        this.sparks.spawn(_p, _v, Math.random() < 0.3 ? WHITE : CYAN, 0.9, rnd(0.02, 0.045), rnd(0.5, 1.0), -0.5);
      }
    }
    if (p.gold > 0.5 && p.glow > 0.55 && p.gripL > 0.5) {
      const n = Math.floor(46 * dt + Math.random());
      for (let i = 0; i < n; i++) {
        m.staffMid.localToWorld(_p.set(0, rnd(-0.55, 0.55), 0));
        _p.x += rnd(-0.04, 0.04);
        _p.z += rnd(-0.04, 0.04);
        _v.set(rnd(-0.3, 0.3), rnd(0.1, 0.9), rnd(-0.3, 0.3));
        this.sparks.spawn(_p, _v, Math.random() < 0.3 ? WHITE : GOLD, 0.95, rnd(0.025, 0.055), rnd(0.5, 1.0), -0.4);
      }
    }
    this.sparks.update(dt);
    this.dust.update(dt);

    // Sjokkbølgen langs bakken
    for (const r of this.rings) {
      if (r.t >= 1) {
        r.mesh.visible = false;
        continue;
      }
      r.t += dt / 0.55;
      const k = Math.max(0, r.t);
      r.mesh.visible = r.t > 0;
      const e = 1 - Math.pow(1 - k, 3);
      r.mesh.scale.setScalar(0.25 + e * 3.6);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.85;
    }
    // Stjernen over fingrene
    if (this.star) {
      if (this.starT < 1) {
        this.starT += dt / 0.36;
        const k = Math.min(1, this.starT);
        const s = Math.sin(Math.PI * Math.pow(k, 0.45));
        this.star.scale.setScalar(0.05 + s * 0.3);
        this.star.material.opacity = Math.min(1, s * 1.4);
        this.star.material.rotation = k * 0.9;
      } else this.star.material.opacity = 0;
    }
    // Lyssporet etter staven
    for (const s of this.samples) s.age += dt;
    while (this.samples.length && this.samples[0]!.age > 0.3) this.samples.shift();
    if (p.trail > 0.02) {
      const a = m.weaponTip.getWorldPosition(new THREE.Vector3());
      const b = m.joints.staff.localToWorld(new THREE.Vector3(0, 1.6, 0));
      this.samples.push({ a, b, age: 0 });
      if (this.samples.length > TRAIL) this.samples.shift();
    }
    const tp = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    const tc = this.trail.geometry.getAttribute('color') as THREE.BufferAttribute;
    const n = this.samples.length;
    for (let i = 0; i < TRAIL; i++) {
      const s = this.samples[Math.min(i, n - 1)];
      if (!s || n < 2) {
        tp.setXYZ(i * 2, 0, -10, 0);
        tp.setXYZ(i * 2 + 1, 0, -10, 0);
        continue;
      }
      const f = Math.max(0, 1 - s.age / 0.3);
      const k = f * f;
      tp.setXYZ(i * 2, s.a.x, s.a.y, s.a.z);
      tp.setXYZ(i * 2 + 1, s.b.x, s.b.y, s.b.z);
      tc.setXYZ(i * 2, 0.7 * k, 0.85 * k, 0.88 * k);
      tc.setXYZ(i * 2 + 1, 0, 0.12 * k, 0.16 * k);
    }
    tp.needsUpdate = true;
    tc.needsUpdate = true;
  }
}
