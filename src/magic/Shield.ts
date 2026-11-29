import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { ShieldSounds } from '../audio/ShieldSounds';
import type { Particles } from '../fx/Particles';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { pushBodies } from './push';
import { reflect, SHIELD, SHIELD_PULSE, shieldVelocity, sphereEntry } from './shieldMath';
import { FORCE_EXPLOSION } from './blast';

/**
 * Kraftskjoldet: en glitrende, fasettert boble rundt magikeren. Prosjektiler
 * preller av, løse ting og biter dyttes ut, og smell og flammer utenfra gjør
 * ikke vondt. Hvert treff tærer på skjoldet, og til slutt brister det.
 */
const RIPPLES = 4;
const RIPPLE_LIFE = 0.75;
const SPARK_COLORS = ['#e6fbff', '#9fe3ff', '#6fc8ff', '#c9b8ff'].map((c) => new THREE.Color(c));
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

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
    float rim = pow(1.0 - facing, 2.4);
    // Hver fasett glitrer i sin egen takt
    float h = hash(floor(n * 40.0));
    float facet = 0.5 + 0.5 * sin(uTime * (1.4 + h * 1.6) + h * 6.283);
    // Bølger der noe traff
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
    float a = 0.05 + rim * 0.6 + facet * 0.07 + wave * 0.65;
    // Inni boblen (førsteperson): svakere kant, men et lett blått skjær over alt
    a = (a * mix(1.0, 0.6, uInside) + uInside * (0.05 + facet * 0.05)) * uFade;
    gl_FragColor = vec4(col * a, a);
  }
`;

export class Shield {
  readonly group = new THREE.Group();
  /** Kalles når skjoldet forsvinner (selv eller fordi det brast). */
  onLower?: (broke: boolean) => void;
  /** Om skjoldet er oppe. */
  active = false;
  /** Sekunder igjen før skjoldet forsvinner av seg selv. */
  energy = 0;
  /** Oppgraderinger: hvor lenge det varer, og hvor vondt pulsen gjør (ganges med). */
  durationMul = 1;
  pulseMul = 1;
  readonly center = new THREE.Vector3();
  private readonly prevCenter = new THREE.Vector3();
  private readonly renderCenter = new THREE.Vector3();
  private readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly light = new THREE.PointLight('#8fdcff', 0, 7, 1.6);
  private readonly ripples: THREE.Vector4[] = [];
  private nextRipple = 0;
  private readonly R: typeof RAPIER;
  private readonly ball: RAPIER.Ball;
  private readonly colliders: RAPIER.Collider[] = [];
  private readonly pens = new Map<number, { body: RAPIER.RigidBody; pen: number; x: number; y: number; z: number }>();
  private grow = 0; // 0–1, hvor langt boblen har vokst frem
  private time = 0;
  private lastHitSound = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly hitPos = new THREE.Vector3();
  private readonly hitDir = new THREE.Vector3();

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sounds: ShieldSounds,
    private readonly sparks: Particles,
  ) {
    this.R = physics.rapier;
    this.ball = new this.R.Ball(SHIELD.radius);
    for (let i = 0; i < RIPPLES; i++) this.ripples.push(new THREE.Vector4(0, 1, 0, -1));
    // Lavpoly boble: flate fasetter
    const geo = new THREE.IcosahedronGeometry(SHIELD.radius, 2); // allerede uten indeks
    geo.computeVertexNormals();
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uColor: { value: new THREE.Color('#62c4ff') },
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
    this.group.name = 'shield';
    this.group.add(this.mesh, this.light);
  }

  /** Andel igjen (0–1) mens skjoldet står. */
  get level(): number {
    return this.active ? this.energy / (SHIELD.duration * this.durationMul) : 0;
  }

  /** Setter opp skjoldet rundt føttene `feet`. */
  raise(feet: THREE.Vector3): void {
    if (this.active) return;
    this.active = true;
    this.energy = SHIELD.duration * this.durationMul;
    this.grow = 0;
    this.center.set(feet.x, feet.y + SHIELD.centerY, feet.z);
    this.prevCenter.copy(this.center);
    for (const r of this.ripples) r.w = -1;
    this.mesh.visible = true;
    this.sounds.raise();
    // Liten trykkbølge som skyver løse ting unna
    pushBodies(this.physics, this.center, { ...FORCE_EXPLOSION, ...SHIELD_PULSE, damage: SHIELD_PULSE.damage * this.pulseMul });
    for (let i = 0; i < 40; i++) {
      const v = this.tmp.set(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize();
      this.sparks.spawn({
        x: this.center.x + v.x * 0.4, y: this.center.y + v.y * 0.4, z: this.center.z + v.z * 0.4,
        vx: v.x * 5, vy: v.y * 5, vz: v.z * 5,
        color: pick(SPARK_COLORS), life: 0.3 + Math.random() * 0.3, size: 0.08 + Math.random() * 0.08, drag: 4,
      });
    }
  }

  /** Tar ned skjoldet. `broke` = det brast av treff. */
  lower(broke = false): void {
    if (!this.active) return;
    this.active = false;
    this.energy = 0;
    this.sounds.lower(broke);
    // Gnister fra hele boblen
    const n = broke ? 90 : 36;
    for (let i = 0; i < n; i++) {
      const v = this.tmp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const s = broke ? 2 + Math.random() * 4 : 0.6 + Math.random();
      this.sparks.spawn({
        x: this.center.x + v.x * SHIELD.radius, y: this.center.y + v.y * SHIELD.radius, z: this.center.z + v.z * SHIELD.radius,
        vx: v.x * s, vy: v.y * s, vz: v.z * s,
        color: pick(SPARK_COLORS), life: 0.4 + Math.random() * 0.5, size: 0.07 + Math.random() * 0.08, gravity: broke ? 6 : -0.5, drag: 1.5,
      });
    }
    this.onLower?.(broke);
  }

  /**
   * Hvor langt et prosjektil i `pos` med retning `dir` flyr før det treffer
   * boblen utenfra, eller null.
   */
  hitDistance(pos: THREE.Vector3, dir: THREE.Vector3, max: number): number | null {
    if (!this.active || this.grow < 0.5) return null;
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
    this.drain(6 * SHIELD.hitDrain);
  }

  /**
   * Et smell i `point` som ville gjort `amount` skade. Er det utenfor
   * boblen, tar skjoldet imot (true). Inni boblen hjelper det ikke.
   */
  absorb(point: THREE.Vector3, amount: number): boolean {
    if (!this.active) return false;
    if (point.distanceTo(this.center) < SHIELD.radius * 0.85) return false;
    this.hit(this.tmp.copy(point).sub(this.center).setLength(SHIELD.radius).add(this.center), Math.min(1, amount / 30));
    this.drain(amount * SHIELD.hitDrain);
    return true;
  }

  /** Flammer rundt magikeren: skjoldet holder dem ute, men tæres litt. */
  absorbBurn(amount: number): boolean {
    if (!this.active) return false;
    this.drain(amount * SHIELD.burnDrain);
    return true;
  }

  /** Fysikk-steg: følg magikeren, dytt ting ut av boblen og tell ned. */
  fixedUpdate(dt: number, feet: THREE.Vector3): void {
    if (!this.active) return;
    this.prevCenter.copy(this.center);
    this.center.set(feet.x, feet.y + SHIELD.centerY, feet.z);
    // Teleporterte du? Da hopper boblen med, uten å tegnes langs veien.
    if (this.center.distanceToSquared(this.prevCenter) > 4) this.prevCenter.copy(this.center);
    this.energy -= dt;
    if (this.energy <= 0) {
      this.lower(false);
      return;
    }
    // Samle først (Rapier tillater ikke endringer eller nye spørringer midt
    // i en spørring), regn ut og dytt etterpå
    this.colliders.length = 0;
    const c = this.center;
    this.physics.world.intersectionsWithShape(c, IDENTITY, this.ball, (col) => {
      const b = col.parent();
      if (b && b.isDynamic()) this.colliders.push(col);
      return true;
    });
    // Hvor dypt hver ting stikker inn (den dypeste delen teller)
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
      // Retning ut fra midten, mot den delen som stikker inn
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
      // Ikke dytt ting ned i bakken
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
      // Et skikkelig smell mot boblen: bølge og lyd
      if (vn < -3 && this.time - this.lastHitSound > 0.08) {
        this.lastHitSound = this.time;
        this.hit(this.tmp.set(c.x + nx * SHIELD.radius, c.y + ny * SHIELD.radius, c.z + nz * SHIELD.radius), Math.min(1, -vn / 14));
      }
    }
  }

  /** Tegning: vokse frem, følge magikeren jevnt, bølger og glitter. */
  update(dt: number, alpha: number, camera: THREE.Camera): void {
    this.time += dt;
    for (const r of this.ripples) if (r.w >= 0) r.w = r.w + dt > RIPPLE_LIFE ? -1 : r.w + dt;
    if (this.active) this.grow = Math.min(1, this.grow + dt / SHIELD.growTime);
    else this.grow = Math.max(0, this.grow - dt / 0.18);
    this.mesh.visible = this.grow > 0;
    if (!this.mesh.visible) {
      this.light.intensity = 0;
      return;
    }
    this.renderCenter.lerpVectors(this.prevCenter, this.center, alpha);
    this.mesh.position.copy(this.renderCenter);
    // Spretter frem (litt over full størrelse først), krymper når den går
    const g = this.grow;
    const s = this.active ? 1 + 2.70158 * Math.pow(g - 1, 3) + 1.70158 * Math.pow(g - 1, 2) : g;
    this.mesh.scale.setScalar(Math.max(0.01, s));
    this.mesh.rotation.y += dt * 0.15;
    const u = this.mat.uniforms;
    u.uTime.value = this.time;
    u.uCenter.value.copy(this.renderCenter);
    // Flimrer når det er lite igjen
    const low = this.active ? this.energy / (SHIELD.duration * this.durationMul) : 0;
    const flicker = this.active && low < 0.25 ? 0.55 + 0.45 * Math.abs(Math.sin(this.time * (14 - low * 30))) : 1;
    u.uFade.value = Math.min(1, g * 1.4) * flicker;
    camera.getWorldPosition(this.tmp);
    u.uInside.value = this.tmp.distanceTo(this.renderCenter) < SHIELD.radius * s ? 1 : 0;
    this.light.position.copy(this.renderCenter);
    this.light.intensity = 3.5 * u.uFade.value;
    this.sounds.setLevel(low);
  }

  reset(): void {
    this.active = false;
    this.energy = 0;
    this.grow = 0;
    this.mesh.visible = false;
    this.light.intensity = 0;
    this.sounds.lower(false);
  }

  private hit(at: THREE.Vector3, strength: number): void {
    const point = this.hitPos.copy(at);
    const r = this.ripples[this.nextRipple];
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

  private drain(seconds: number): void {
    if (!this.active) return;
    this.energy -= seconds;
    if (this.energy <= 0) this.lower(true);
  }
}
