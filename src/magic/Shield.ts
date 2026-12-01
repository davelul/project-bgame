import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { ShieldSounds } from '../audio/ShieldSounds';
import type { Particles } from '../fx/Particles';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { FORCE_EXPLOSION } from './blast';
import { waveGeometry, waveMaterial } from './paintFx';
import { pushBodies } from './push';
import { reflect, shatterDamage, SHIELD, SHIELD_PULSE, shieldVelocity, sphereEntry } from './shieldMath';

/**
 * Arcane Aegis (reworket skjold, hurtigkast på Q):
 * - Aktivt HP-skjold (60 base HP, maks 5s varighet, 10s CD).
 * - Perfect Parry i første 0.5s: blokkerer gratis, gyllen gnist og 35% kortere CD!
 * - Shatter Nova: når skjoldet brister eller løper ut, eksploderer det i en
 *   krystall-trykkbølge som gjør grunnskade + 100% av absorbert skade.
 */
const RIPPLES = 4;
const RIPPLE_LIFE = 0.75;
const SHATTER_RING_LIFE = 0.42;
const SPARK_COLORS = ['#e6fbff', '#9fe3ff', '#6fc8ff', '#c9b8ff'].map((c) => new THREE.Color(c));
const PARRY_COLORS = ['#fffbe6', '#ffe066', '#ffd166', '#ffffff'].map((c) => new THREE.Color(c));
const COLOR_PARRY = new THREE.Color('#ffe580');
const COLOR_CYAN = new THREE.Color('#62c4ff');
const COLOR_LOW = new THREE.Color('#d48cff');
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;

const VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPos = wp.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCenter;
  uniform float uTime;
  uniform float uFade;
  uniform float uInside;
  uniform vec4 uRipple[${RIPPLES}];
  varying vec3 vNormal;
  varying vec3 vPos;

  float hash(vec3 p) {
    return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  }

  void main() {
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition - vPos);
    float facing = abs(dot(n, view));
    float rim = pow(1.0 - facing, 2.3);
    float h = hash(floor(n * 40.0));
    float facet = 0.5 + 0.5 * sin(uTime * (1.4 + h * 1.6) + h * 6.283);
    vec3 dir = normalize(vPos - uCenter);
    float wave = 0.0;
    for (int i = 0; i < ${RIPPLES}; i++) {
      vec4 r = uRipple[i];
      if (r.w < 0.0) continue;
      float k = r.w / ${RIPPLE_LIFE.toFixed(2)};
      float ang = acos(clamp(dot(dir, r.xyz), -1.0, 1.0));
      float ring = exp(-pow((ang - k * 2.2) * 7.0, 2.0)) * (1.0 - k);
      float spot = exp(-ang * 5.0) * max(0.0, 1.0 - k * 2.5);
      wave += ring + spot * 1.4;
    }
    vec3 col = mix(uColor, vec3(1.0), clamp(rim * 0.6 + wave * 0.7, 0.0, 1.0));
    float a = 0.06 + rim * 0.62 + facet * 0.08 + wave * 0.68;
    a = (a * mix(1.0, 0.55, uInside) + uInside * (0.05 + facet * 0.05)) * uFade;
    gl_FragColor = vec4(col * a, a);
  }
`;

export class Shield {
  readonly group = new THREE.Group();
  /** Kalles når skjoldet forsvinner (broke = brast av skade, parried = traff Perfect Parry). */
  onLower?: (broke: boolean, parried: boolean) => void;
  /** Kalles når Perfect Parry blokkerer et angrep innen første 0.5s. */
  onParry?: (point: THREE.Vector3) => void;
  /** Kalles når Shatter Nova utløses idet skjoldet brister eller går ut. */
  onShatter?: (center: THREE.Vector3, damage: number, radius: number, broke: boolean) => void;
  /** Om skjoldet er oppe. */
  active = false;
  /** Gjenværende skjold-HP og maks HP. */
  hp = 0;
  maxHp: number = SHIELD.maxHp;
  /** Gjenværende varighet (s). */
  timeLeft = 0;
  /** Hvor lenge skjoldet har stått oppe (for Perfect Parry-vindu). */
  age = 0;
  /** Total skade skjoldet har absorbert i denne aktiveringen (lader Shatter Nova). */
  absorbed = 0;
  /** Traff en Perfect Parry? */
  parried = false;
  /** Oppgraderinger: skjold-HP, Shatter-skade, Shatter-radius, varighet. */
  strengthMul = 1;
  durationMul = 1;
  pulseMul = 1;
  areaMul = 1;
  readonly center = new THREE.Vector3();
  private readonly prevCenter = new THREE.Vector3();
  private readonly renderCenter = new THREE.Vector3();
  private readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly shatterRing: THREE.Mesh;
  private readonly shatterMat: THREE.ShaderMaterial;
  private shatterAge = SHATTER_RING_LIFE;
  private shatterMaxR: number = SHIELD.shatterRadius;
  private readonly light = new THREE.PointLight('#8fdcff', 0, 8, 1.6);
  private readonly ripples: THREE.Vector4[] = [];
  private nextRipple = 0;
  private readonly R: typeof RAPIER;
  private readonly ball: RAPIER.Ball;
  private readonly colliders: RAPIER.Collider[] = [];
  private readonly pens = new Map<number, { body: RAPIER.RigidBody; pen: number; x: number; y: number; z: number }>();
  private grow = 0;
  private time = 0;
  private lastHitSound = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly hitPos = new THREE.Vector3();
  private readonly hitDir = new THREE.Vector3();
  private readonly curColor = new THREE.Color('#62c4ff');

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sounds: ShieldSounds,
    private readonly sparks: Particles,
  ) {
    this.R = physics.rapier;
    this.ball = new this.R.Ball(SHIELD.radius);
    for (let i = 0; i < RIPPLES; i++) this.ripples.push(new THREE.Vector4(0, 1, 0, -1));
    const geo = new THREE.IcosahedronGeometry(SHIELD.radius, 2);
    geo.computeVertexNormals();
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uColor: { value: this.curColor },
        uCenter: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uFade: { value: 0 },
        uInside: { value: 0 },
        uRipple: { value: this.ripples },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;

    // Malt krystall-sjokkbølge for Shatter Nova
    this.shatterMat = waveMaterial(new THREE.Color('#e6fbff'), new THREE.Color('#62c4ff'), 3.7, true);
    this.shatterMat.uniforms.uThin!.value = 0.06;
    this.shatterRing = new THREE.Mesh(waveGeometry(0.5, 64), this.shatterMat);
    this.shatterRing.visible = false;
    this.shatterRing.renderOrder = 4;

    this.group.name = 'shield';
    this.group.add(this.mesh, this.shatterRing, this.light);
  }

  /** Andel igjen (0–1) mens skjoldet står (minste av HP og tid). */
  get level(): number {
    if (!this.active) return 0;
    const hpF = this.maxHp > 0 ? this.hp / this.maxHp : 0;
    const timeF = this.timeLeft / (SHIELD.duration * this.durationMul);
    return Math.max(0, Math.min(hpF, timeF));
  }

  /** Er skjoldet inne i Perfect Parry-vinduet (første 0.5s)? */
  get inParryWindow(): boolean {
    return this.active && this.age <= SHIELD.parryWindow;
  }

  /** Setter opp skjoldet rundt føttene `feet`. */
  raise(feet: THREE.Vector3): void {
    if (this.active) return;
    this.active = true;
    this.maxHp = SHIELD.maxHp * this.strengthMul;
    this.hp = this.maxHp;
    this.timeLeft = SHIELD.duration * this.durationMul;
    this.age = 0;
    this.absorbed = 0;
    this.parried = false;
    this.grow = 0;
    this.center.set(feet.x, feet.y + SHIELD.centerY, feet.z);
    this.prevCenter.copy(this.center);
    for (const r of this.ripples) r.w = -1;
    this.mesh.visible = true;
    this.sounds.raise();
    pushBodies(this.physics, this.center, { ...FORCE_EXPLOSION, ...SHIELD_PULSE, damage: SHIELD_PULSE.damage * this.pulseMul });
    for (let i = 0; i < 40; i++) {
      const v = this.tmp.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize();
      this.sparks.spawn({
        x: this.center.x + v.x * 0.4, y: this.center.y + v.y * 0.4, z: this.center.z + v.z * 0.4,
        vx: v.x * 5.5, vy: v.y * 5.5, vz: v.z * 5.5,
        color: pick(PARRY_COLORS), life: 0.28 + Math.random() * 0.25, size: 0.08 + Math.random() * 0.08, drag: 4,
      });
    }
  }

  /** Tar ned skjoldet og utløser Shatter Nova. */
  lower(broke = false, silent = false): void {
    if (!this.active) return;
    const wasParried = this.parried;
    const absorbed = this.absorbed;
    this.active = false;
    this.hp = 0;
    this.timeLeft = 0;
    this.sounds.lower(broke);

    if (!silent) {
      const radius = SHIELD.shatterRadius * this.areaMul;
      const dmg = shatterDamage(absorbed, this.pulseMul);
      this.shatterAge = 0;
      this.shatterMaxR = radius;
      this.shatterRing.position.set(this.center.x, this.center.y - SHIELD.centerY + 0.16, this.center.z);
      this.shatterRing.rotation.y = Math.random() * Math.PI * 2;
      this.shatterRing.scale.setScalar(0.35);
      this.shatterRing.visible = true;

      const n = broke ? 95 : 55;
      for (let i = 0; i < n; i++) {
        const v = this.tmp.set(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5).normalize();
        const s = broke ? 4 + Math.random() * 6 : 2.5 + Math.random() * 3.5;
        this.sparks.spawn({
          x: this.center.x + v.x * SHIELD.radius * 0.85,
          y: this.center.y + v.y * SHIELD.radius * 0.6,
          z: this.center.z + v.z * SHIELD.radius * 0.85,
          vx: v.x * s,
          vy: Math.max(0.5, v.y * s + 1.5),
          vz: v.z * s,
          color: pick(SPARK_COLORS),
          life: 0.4 + Math.random() * 0.45,
          size: 0.08 + Math.random() * 0.09,
          gravity: broke ? 7 : 3,
          drag: 1.8,
        });
      }
      this.onShatter?.(this.center, dmg, radius, broke);
    }
    this.onLower?.(broke, wasParried);
  }

  /**
   * Hvor langt et prosjektil i `pos` med retning `dir` flyr før det treffer
   * boblen utenfra, eller null.
   */
  hitDistance(pos: THREE.Vector3, dir: THREE.Vector3, max: number): number | null {
    if (!this.active || this.grow < 0.4) return null;
    return sphereEntry(pos, dir, max, this.center, SHIELD.radius);
  }

  /** Prosjektilet treffer boblen etter `t` meter: flytt det dit og send det tilbake. */
  deflect(pos: THREE.Vector3, dir: THREE.Vector3, t: number, strength = 1): void {
    pos.addScaledVector(dir, t);
    const n = this.tmp.copy(pos).sub(this.center).normalize();
    const r = reflect(dir, n);
    dir.set(r.x, r.y, r.z).normalize();
    pos.addScaledVector(n, 0.03);
    this.hit(pos, strength);
    this.takeShieldDamage(SHIELD.projectileDrain, pos);
  }

  /**
   * Et angrep eller smell i `point` som ville gjort `amount` skade.
   * `allowInside = true` for nærkampsangrep fra monstre slik at de alltid blokkeres/pareres.
   */
  absorb(point: THREE.Vector3, amount: number, allowInside = false): boolean {
    if (!this.active) return false;
    if (!allowInside && point.distanceTo(this.center) < SHIELD.radius * 0.85) return false;
    const hitPt = this.tmp.copy(point).sub(this.center);
    if (hitPt.lengthSq() < 1e-4) hitPt.set(0, 0, 1);
    hitPt.setLength(SHIELD.radius).add(this.center);
    this.hit(hitPt, Math.min(1, amount / 25));
    this.takeShieldDamage(amount, hitPt);
    return true;
  }

  /** Flammer (beholdt for kompatibilitet). */
  absorbBurn(amount: number): boolean {
    if (!this.active) return false;
    this.takeShieldDamage(amount * 0.5, this.center);
    return true;
  }

  private takeShieldDamage(amount: number, at: THREE.Vector3): void {
    if (!this.active || amount <= 0) return;
    this.absorbed += amount;
    // Perfect Parry-vindu (første 0.5s): 0 skjold-HP tapt + gyllen parering!
    if (this.inParryWindow) {
      this.parried = true;
      for (let i = 0; i < 28; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 3.5 + Math.random() * 5.5;
        this.sparks.spawn({
          x: at.x, y: at.y, z: at.z,
          vx: Math.cos(a) * s, vy: 1 + Math.random() * 4, vz: Math.sin(a) * s,
          color: pick(PARRY_COLORS), life: 0.35 + Math.random() * 0.3, size: 0.1 + Math.random() * 0.08, drag: 3,
        });
      }
      this.onParry?.(at);
      return;
    }
    this.hp -= amount;
    if (this.hp <= 0) this.lower(true);
  }

  /** Fysikk-steg: følg magikeren, dytt ting ut av boblen og tell ned varighet. */
  fixedUpdate(dt: number, feet: THREE.Vector3): void {
    if (!this.active) return;
    this.prevCenter.copy(this.center);
    this.center.set(feet.x, feet.y + SHIELD.centerY, feet.z);
    if (this.center.distanceToSquared(this.prevCenter) > 4) this.prevCenter.copy(this.center);
    this.age += dt;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.lower(false);
      return;
    }
    this.colliders.length = 0;
    const c = this.center;
    this.physics.world.intersectionsWithShape(c, IDENTITY, this.ball, (col) => {
      const b = col.parent();
      if (b && b.isDynamic()) this.colliders.push(col);
      return true;
    });
    this.pens.clear();
    for (const col of this.colliders) {
      const contact = col.contactShape(this.ball, c, IDENTITY, 0);
      if (!contact || contact.distance >= 0) continue;
      const b = col.parent()!;
      const prev = this.pens.get(b.handle);
      if (prev && prev.pen >= -contact.distance) continue;
      const q = contact.point1;
      this.pens.set(b.handle, { body: b, pen: -contact.distance, x: q.x, y: q.y, z: q.z });
    }
    const grown = Math.min(1, this.grow + 0.25);
    for (const { body: b, pen, x, y, z } of this.pens.values()) {
      let nx = x - c.x;
      let ny = y - c.y;
      let nz = z - c.z;
      let len = Math.hypot(nx, ny, nz);
      if (len < 1e-3) {
        const p = b.translation();
        nx = p.x - c.x;
        ny = p.y - c.y + 0.01;
        nz = p.z - c.z;
        len = Math.hypot(nx, ny, nz);
      }
      nx /= len;
      ny /= len;
      nz /= len;
      if (ny < -0.1) {
        ny = -0.1;
        const l = Math.hypot(nx, ny, nz);
        nx /= l;
        ny /= l;
        nz /= l;
      }
      const v = b.linvel();
      const vn = v.x * nx + v.y * ny + v.z * nz;
      const nv = shieldVelocity(v, { x: nx, y: ny, z: nz }, pen * grown, b.mass());
      b.setLinvel(nv, true);
      if (vn < -3 && this.time - this.lastHitSound > 0.08) {
        this.lastHitSound = this.time;
        this.hit(this.tmp.set(c.x + nx * SHIELD.radius, c.y + ny * SHIELD.radius, c.z + nz * SHIELD.radius), Math.min(1, -vn / 14));
      }
    }
  }

  /** Tegning: boblen, parry-glød, lav-HP farge, og Shatter Nova-ring. */
  update(dt: number, alpha: number, camera: THREE.Camera): void {
    this.time += dt;
    for (const r of this.ripples) if (r.w >= 0) r.w = r.w + dt > RIPPLE_LIFE ? -1 : r.w + dt;

    if (this.shatterAge < SHATTER_RING_LIFE) {
      this.shatterAge += dt;
      const t = Math.min(1, this.shatterAge / SHATTER_RING_LIFE);
      const r = this.shatterMaxR * (0.2 + 0.8 * (1 - Math.pow(1 - t, 3)));
      this.shatterRing.scale.setScalar(Math.max(0.01, r));
      this.shatterMat.uniforms.uT!.value = t;
      this.shatterMat.uniforms.uAlpha!.value = 0.95 * (1 - t * t);
      if (t >= 1) this.shatterRing.visible = false;
    }

    if (this.active) this.grow = Math.min(1, this.grow + dt / SHIELD.growTime);
    else this.grow = Math.max(0, this.grow - dt / 0.16);
    this.mesh.visible = this.grow > 0;
    if (!this.mesh.visible) {
      this.light.intensity = 0;
      return;
    }
    this.renderCenter.lerpVectors(this.prevCenter, this.center, alpha);
    this.mesh.position.copy(this.renderCenter);
    const g = this.grow;
    const s = this.active ? 1 + 2.70158 * Math.pow(g - 1, 3) + 1.70158 * Math.pow(g - 1, 2) : g;
    this.mesh.scale.setScalar(Math.max(0.01, s));
    this.mesh.rotation.y += dt * 0.25;

    const hpFrac = this.maxHp > 0 ? this.hp / this.maxHp : 0;
    if (this.inParryWindow) {
      const k = 1 - this.age / SHIELD.parryWindow;
      this.curColor.copy(COLOR_CYAN).lerp(COLOR_PARRY, k);
    } else {
      const stress = Math.max(0, Math.min(1, (0.5 - hpFrac) * 2));
      this.curColor.copy(COLOR_CYAN).lerp(COLOR_LOW, stress);
    }

    const u = this.mat.uniforms;
    u.uTime!.value = this.time;
    u.uCenter!.value.copy(this.renderCenter);
    const low = this.level;
    const flicker = this.active && low < 0.3 ? 0.55 + 0.45 * Math.abs(Math.sin(this.time * (18 - low * 30))) : 1;
    u.uFade!.value = Math.min(1, g * 1.4) * flicker;
    camera.getWorldPosition(this.tmp);
    u.uInside!.value = this.tmp.distanceTo(this.renderCenter) < SHIELD.radius * s ? 1 : 0;
    this.light.position.copy(this.renderCenter);
    this.light.color.copy(this.curColor);
    this.light.intensity = (this.inParryWindow ? 6 : 3.8) * (u.uFade!.value as number);
    this.sounds.setLevel(low);
  }

  reset(): void {
    this.active = false;
    this.hp = 0;
    this.timeLeft = 0;
    this.age = 0;
    this.absorbed = 0;
    this.parried = false;
    this.grow = 0;
    this.mesh.visible = false;
    this.shatterAge = SHATTER_RING_LIFE;
    this.shatterRing.visible = false;
    this.light.intensity = 0;
    this.sounds.lower(false);
  }

  private hit(at: THREE.Vector3, strength: number): void {
    const point = this.hitPos.copy(at);
    const r = this.ripples[this.nextRipple]!;
    this.nextRipple = (this.nextRipple + 1) % RIPPLES;
    const d = this.hitDir.copy(point).sub(this.center).normalize();
    r.set(d.x, d.y, d.z, 0);
    this.sounds.deflect(point.x, point.y, point.z, strength);
    for (let i = 0; i < 8 + strength * 14; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.8).add(d).normalize();
      const s = 2 + Math.random() * 4 * strength;
      this.sparks.spawn({
        x: point.x, y: point.y, z: point.z, vx: v.x * s, vy: v.y * s, vz: v.z * s,
        color: pick(SPARK_COLORS), life: 0.25 + Math.random() * 0.35, size: 0.06 + Math.random() * 0.07, drag: 3,
      });
    }
  }
}
