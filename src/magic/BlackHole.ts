/**
 * Det svarte hullet: åpner seg i lufta der du sikter, og drar alt løst
 * rundt seg inn i en virvel. Det som kommer helt inntil blir spist. Faste
 * ting i nærheten (gjerder, vegger) rives løs, og noen ganger biter det av
 * trær, hus og steiner rundt seg (se `onBite` i main.ts). Til slutt
 * kollapser det med et smell som kaster ut det som ikke ble spist.
 *
 * Du blir også dratt mot hullet, og det gjør vondt å komme for nær.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { VoidSounds } from '../audio/VoidSounds';
import type { Particles } from '../fx/Particles';
import { PLAYER_GROUPS } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Chunks } from '../world/cut/Chunks';
import type { Destruction } from '../world/destruction/Destruction';
import type { Prop, Props } from '../world/Props';
import { playerPullSpeed, pullAccel, VOID, voidScale } from './voidMath';

const SPARK = ['#d9c2ff', '#a37bff', '#7a4dff', '#ffffff', '#ffb36b'].map((c) => new THREE.Color(c));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
/** Ting som ikke rives løs (de bærer huset). */
const ANCHORED = new Set(['foundation', 'floor', 'chimney']);

interface Hole {
  centre: THREE.Vector3;
  age: number;
  eaten: number;
  bitesDone: number;
  /** Planet virvelen ligger i. */
  tilt: THREE.Quaternion;
}

const DISK_VERT = /* glsl */ `
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const DISK_FRAG = /* glsl */ `
uniform float uTime;
uniform float uAlpha;
varying vec2 vPos;
void main() {
  float r = length(vPos);
  float a = atan(vPos.y, vPos.x);
  // Spiralarmer som roterer, raskest innerst
  float bands = sin(a * 3.0 - uTime * (5.0 / max(r, 0.6)) + r * 5.0) * 0.5 + 0.5;
  float k = clamp((r - 1.15) / 2.3, 0.0, 1.0);
  vec3 inner = vec3(1.0, 0.82, 0.55);
  vec3 mid = vec3(1.0, 0.45, 0.25);
  vec3 outer = vec3(0.45, 0.25, 1.0);
  vec3 col = k < 0.35 ? mix(inner, mid, k / 0.35) : mix(mid, outer, (k - 0.35) / 0.65);
  float alpha = smoothstep(1.1, 1.35, r) * smoothstep(3.45, 2.2, r) * (0.35 + 0.65 * bands) * uAlpha;
  gl_FragColor = vec4(col * alpha, alpha);
}`;

const HALO_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const HALO_FRAG = /* glsl */ `
uniform float uAlpha;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  float f = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
  float rim = pow(f, 2.2);
  vec3 col = mix(vec3(0.42, 0.2, 0.95), vec3(0.95, 0.7, 1.0), pow(f, 8.0));
  float alpha = rim * uAlpha * 0.75;
  gl_FragColor = vec4(col * alpha, alpha);
}`;

export class BlackHole {
  readonly group = new THREE.Group();
  /** Biter av trær, hus og steiner rundt hullet (gir løse biter som dras inn). */
  onBite?: (centre: THREE.Vector3, radius: number) => void;
  /** Hullet kollapser: smell rundt `centre`. */
  onCollapse?: (centre: THREE.Vector3, eaten: number) => void;
  /** Andre ting hullet kan spise (monstre). Gir true hvis den ble spist. */
  eatOther?: (body: RAPIER.RigidBody) => boolean;
  /** Du er helt inntil hullet: skade dette steget. */
  onHurt?: (amount: number, from: THREE.Vector3) => void;
  private hole: Hole | null = null;
  private aimPoint: THREE.Vector3 | null = null;
  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  private readonly visual = new THREE.Group();
  private readonly core: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  private readonly disk: THREE.Mesh;
  private readonly ghost: THREE.Mesh;
  private readonly light = new THREE.PointLight('#a070ff', 0, 26, 1.4);
  private readonly flashLight = new THREE.PointLight('#d8c0ff', 0, 40, 1.3);
  private readonly flash: THREE.Mesh;
  private flashAge = -1;
  private readonly diskU = { uTime: { value: 0 }, uAlpha: { value: 0 } };
  private readonly haloU = { uAlpha: { value: 0 } };
  private time = 0;
  private readonly v = new THREE.Vector3();
  private readonly t = new THREE.Vector3();

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly props: Props,
    private readonly chunks: Chunks,
    private readonly destruction: Destruction,
    private readonly sparks: Particles,
    private readonly dust: Particles,
    private readonly sounds: VoidSounds,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.group.name = 'blackHole';
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshBasicMaterial({ color: '#000000' }));
    this.halo = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.55, 3),
      new THREE.ShaderMaterial({ uniforms: this.haloU, vertexShader: HALO_VERT, fragmentShader: HALO_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.disk = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 3.5, 96, 4),
      new THREE.ShaderMaterial({ uniforms: this.diskU, vertexShader: DISK_VERT, fragmentShader: DISK_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
    );
    this.disk.renderOrder = 3;
    this.halo.renderOrder = 4;
    this.visual.add(this.core, this.disk, this.halo);
    this.visual.visible = false;
    // Et svakt omriss der hullet vil åpne seg
    this.ghost = new THREE.Mesh(
      new THREE.IcosahedronGeometry(VOID.core, 2),
      new THREE.MeshBasicMaterial({ color: '#8a5cff', transparent: true, opacity: 0.35, wireframe: true, depthWrite: false }),
    );
    this.ghost.visible = false;
    this.flash = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: '#e6d6ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.flash.visible = false;
    this.group.add(this.visual, this.ghost, this.flash, this.light, this.flashLight);
  }

  get active(): boolean {
    return this.hole !== null;
  }

  /** Hvor hullet er og hvor åpent det er (0–1), så svermen kan dras inn. */
  pullInfo(): { centre: THREE.Vector3; scale: number } | null {
    const h = this.hole;
    return h ? { centre: h.centre, scale: voidScale(h.age) } : null;
  }

  /** Sikter: finner stedet hullet vil åpne seg. `show` = vis omrisset. */
  aim(from: THREE.Vector3, dir: THREE.Vector3, show: boolean): void {
    this.aimPoint = null;
    if (show) {
      this.ray.origin = { x: from.x, y: from.y, z: from.z };
      this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
      const hit = this.physics.world.castRay(this.ray, VOID.range, true, undefined, PLAYER_GROUPS, this.exclude);
      // Litt over det du sikter på, eller langt ute i lufta
      const dist = hit ? hit.timeOfImpact : VOID.range * 0.6;
      this.aimPoint = from.clone().addScaledVector(dir, dist);
      if (hit) this.aimPoint.y += VOID.hover;
    }
    this.ghost.visible = !!this.aimPoint && !this.hole;
    if (this.ghost.visible) {
      this.ghost.position.copy(this.aimPoint!);
      this.ghost.rotation.y = this.time * 0.8;
      this.ghost.scale.setScalar(1 + Math.sin(this.time * 4) * 0.06);
    }
  }

  /** Åpner et hull der du sikter, sett fra `eye`. False hvis det ikke går nå. */
  open(eye: THREE.Vector3): boolean {
    if (this.hole || !this.aimPoint) return false;
    // Virvelen ligger nesten flatt, men vippet litt mot deg så du ser den
    const toward = eye.clone().sub(this.aimPoint).setY(0).normalize();
    const normal = new THREE.Vector3(0, 1, 0).addScaledVector(toward, 0.45).add(new THREE.Vector3((Math.random() - 0.5) * 0.2, 0, (Math.random() - 0.5) * 0.2)).normalize();
    const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    this.hole = { centre: this.aimPoint.clone(), age: 0, eaten: 0, bitesDone: 0, tilt };
    this.visual.position.copy(this.hole.centre);
    this.disk.quaternion.copy(tilt);
    this.visual.visible = true;
    this.light.position.copy(this.hole.centre);
    const c = this.hole.centre;
    this.sounds.open(c.x, c.y, c.z, VOID.life);
    return true;
  }

  /** Avbryter (f.eks. når verden startes på nytt). */
  cancel(): void {
    this.hole = null;
    this.visual.visible = false;
    this.light.intensity = 0;
    this.sounds.stop();
  }

  /** Fysikk-steg: drar i ting, spiser det som kommer nær, og drar i deg. */
  fixedUpdate(dt: number, player: { feet: THREE.Vector3; drift: THREE.Vector3 }): void {
    const h = this.hole;
    if (!h) return;
    h.age += dt;
    const scale = voidScale(h.age);
    const c = h.centre;
    if (h.age >= VOID.life) {
      this.collapse(h);
      return;
    }
    // Biter av det som står rundt
    while (h.bitesDone < VOID.bites.length && h.age >= VOID.bites[h.bitesDone]) {
      this.onBite?.(c.clone(), VOID.bite + VOID.biteGrow * h.bitesDone);
      h.bitesDone++;
    }

    // Alt løst innenfor rekkevidden (samles først, endres etterpå)
    const found = new Map<number, { body: RAPIER.RigidBody; collider: number }>();
    this.physics.world.intersectionsWithShape(c, { x: 0, y: 0, z: 0, w: 1 }, new this.R.Ball(VOID.reach), (col) => {
      const body = col.parent();
      if (body && body.isDynamic() && !found.has(body.handle)) found.set(body.handle, { body, collider: col.handle });
      return true;
    }, undefined, undefined, this.exclude);
    const axis = this.v.set(0, 0, 1).applyQuaternion(h.tilt).clone();
    for (const { body, collider } of found.values()) {
      const p = body.translation();
      const to = this.t.set(c.x - p.x, c.y - p.y, c.z - p.z);
      const d = to.length();
      if (d < VOID.eat * Math.max(0.4, scale) && scale > 0.3) {
        this.eat(body, collider, d);
        continue;
      }
      const a = pullAccel(d, scale);
      if (a <= 0) continue;
      to.divideScalar(Math.max(d, 1e-4));
      // Inn mot midten, og litt rundt (virvel)
      const swirl = new THREE.Vector3().crossVectors(axis, to).multiplyScalar(VOID.swirl);
      const m = body.mass();
      const k = a * m * dt;
      // Motvirker tyngden nær hullet, så ting svever inn i stedet for å skrape langs bakken
      const lift = 9.81 * body.gravityScale() * m * dt * Math.max(0, 1 - d / 7) * scale;
      body.applyImpulse({ x: (to.x + swirl.x) * k, y: (to.y + swirl.y) * k + lift, z: (to.z + swirl.z) * k }, true);
      body.applyTorqueImpulse({ x: (Math.random() - 0.5) * m * dt * 2, y: (Math.random() - 0.5) * m * dt * 2, z: (Math.random() - 0.5) * m * dt * 2 }, true);
      // Litt brems nær midten, så ting ikke skytes rett gjennom
      if (d < 4) {
        const v = body.linvel();
        const damp = 1 - Math.min(0.5, dt * 2.5);
        body.setLinvel({ x: v.x * damp, y: v.y * damp, z: v.z * damp }, true);
      }
    }

    // Faste ting i nærheten rives løs
    if (scale > 0.6) {
      for (const p of this.props.list) {
        if (p.broken || p.body.isDynamic() || ANCHORED.has(p.kind)) continue;
        const b = p.body.translation();
        const d = Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z);
        if (d < VOID.rip && Math.random() < dt * 2.2 * (1 - d / VOID.rip)) this.rip(p);
      }
    }

    // Du blir dratt mot hullet, og det gjør vondt helt inntil
    const f = player.feet;
    const to = this.t.set(c.x - f.x, c.y - (f.y + 0.9), c.z - f.z);
    const d = to.length();
    const speed = playerPullSpeed(d, scale);
    if (speed > 0) player.drift.addScaledVector(to.normalize(), speed);
    if (d < 2.2 * scale) this.onHurt?.(VOID.burn * dt, c);
  }

  private rip(p: Prop): void {
    this.props.loosen(p);
    if (p.broken) return;
    const b = p.body.translation();
    for (let i = 0; i < 6; i++) this.dustAt(new THREE.Vector3(b.x, b.y, b.z), 1.5);
  }

  private eat(body: RAPIER.RigidBody, collider: number, d: number): void {
    const h = this.hole!;
    const t = body.translation();
    const at = new THREE.Vector3(t.x, t.y, t.z);
    const prop = this.props.byHandle(collider);
    let big = false;
    if (prop) {
      if (prop.broken) return;
      big = prop.size > 0.8;
      this.props.remove(prop);
    } else {
      const chunk = this.chunks.byHandle(collider);
      if (chunk) {
        big = body.mass() > 60;
        this.chunks.remove(chunk);
      } else if (this.destruction.debrisAt(collider)) this.destruction.dropDebris(body);
      else {
        // Massen må leses før legemet fjernes
        const mass = body.mass();
        if (!this.eatOther?.(body)) return;
        big = mass > 40;
      }
    }
    h.eaten += big ? 2 : 1;
    this.sounds.eat(at.x, at.y, at.z, big);
    // Glitter som forsvinner inn
    for (let i = 0; i < (big ? 24 : 10); i++) {
      const p = at.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.8));
      const v = h.centre.clone().sub(p).multiplyScalar(1 / 0.3);
      this.sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, color: pick(SPARK), life: 0.3, size: 0.08 + Math.random() * 0.08, drag: 0 });
    }
    void d;
  }

  private collapse(h: Hole): void {
    const c = h.centre;
    this.hole = null;
    this.visual.visible = false;
    this.light.intensity = 0;
    this.sounds.collapse(c.x, c.y, c.z, h.eaten / 25);
    this.onCollapse?.(c.clone(), h.eaten);
    this.flash.position.copy(c);
    this.flash.visible = true;
    this.flashAge = 0;
    this.flashLight.position.copy(c);
    this.flashLight.intensity = 260;
    for (let i = 0; i < 140; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(6 + Math.random() * 12);
      this.sparks.spawn({ x: c.x, y: c.y, z: c.z, vx: v.x, vy: v.y, vz: v.z, color: pick(SPARK), life: 0.5 + Math.random() * 0.6, size: 0.1 + Math.random() * 0.12, drag: 2.5 });
    }
  }

  private dustAt(p: THREE.Vector3, speed: number): void {
    this.dust.spawn({
      x: p.x + (Math.random() - 0.5), y: p.y + (Math.random() - 0.5) * 0.5, z: p.z + (Math.random() - 0.5),
      vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed, vz: (Math.random() - 0.5) * speed,
      color: new THREE.Color('#8a7a68'), life: 0.8 + Math.random() * 0.6, size: 0.4 + Math.random() * 0.4, gravity: 1, drag: 2,
    });
  }

  update(dt: number): void {
    this.time += dt;
    this.diskU.uTime.value = this.time;
    const h = this.hole;
    if (h) {
      const s = voidScale(h.age);
      const c = h.centre;
      this.core.scale.setScalar(Math.max(0.001, VOID.core * s));
      this.halo.scale.setScalar(Math.max(0.001, VOID.core * s));
      this.disk.scale.setScalar(Math.max(0.001, s));
      this.diskU.uAlpha.value = Math.min(1, s);
      this.haloU.uAlpha.value = Math.min(1.2, s * 1.1);
      this.light.intensity = 30 * s + Math.sin(this.time * 9) * 4 * s;
      // Glitter og støv som virvler inn
      const n = Math.floor(14 * s);
      for (let i = 0; i < n; i++) {
        const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.6, Math.random() - 0.5).normalize();
        const r = 2.5 + Math.random() * 5;
        const p = c.clone().addScaledVector(dir, r);
        const life = 0.45 + Math.random() * 0.4;
        const tangent = new THREE.Vector3(0, 1, 0).cross(dir).multiplyScalar(r * 0.9 / life);
        const v = c.clone().sub(p).divideScalar(life).add(tangent.multiplyScalar(0.5));
        this.sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, color: pick(SPARK), life, size: 0.05 + Math.random() * 0.07, drag: 0 });
      }
      // Støv som løftes fra bakken under
      if (Math.random() < dt * 18 * s) {
        const a = Math.random() * Math.PI * 2;
        const r = 2 + Math.random() * 5;
        const p = new THREE.Vector3(c.x + Math.cos(a) * r, c.y - VOID.hover + 0.2, c.z + Math.sin(a) * r);
        const life = 1.2;
        const v = c.clone().sub(p).divideScalar(life);
        this.dust.spawn({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, color: new THREE.Color('#8f7f6a'), life, size: 0.5 + Math.random() * 0.5, gravity: 0, drag: 0 });
      }
    }
    if (this.flashAge >= 0) {
      this.flashAge += dt;
      const k = this.flashAge / 0.5;
      this.flash.scale.setScalar(0.5 + k * 9);
      (this.flash.material as THREE.MeshBasicMaterial).opacity = 0.8 * Math.max(0, 1 - k);
      if (k >= 1) {
        this.flash.visible = false;
        this.flashAge = -1;
      }
    }
    this.flashLight.intensity *= Math.exp(-dt * 5);
    if (this.flashLight.intensity < 0.05) this.flashLight.intensity = 0;
  }
}
