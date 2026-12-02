import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { FireSounds } from '../audio/FireSounds';
import { PUFF, Strokes } from '../enemies/spiderBoss/strokes';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { glowTexture } from '../player/apprentice/textures';
import { FIRE, FIRE_EXPLOSION, type Explosion } from './blast';
import { blazeGeometry, blazeMaterial, FIRE_COLORS, flameGeometry, flameLayers, Glints, orbMaterial, tailGeometry, tailMaterial, waveGeometry, waveMaterial } from './paintFx';
import { pushBodies } from './push';
import type { Deflector } from './shieldMath';

/**
 * Ildkula: en hvitgul, brennende kjerne i en tegnet flamme som slikker
 * bakover, med tre piskende flammehaler, røyk, hete-ringer som løsner og
 * glør som faller. Den smeller i veltende ildskyer som lever (glohet kjerne
 * som brenner ut til rødt og sot og rives opp), et regn av gnister i
 * striper, en lysring langs flaten, og etterlater et sprukket, svidd merke.
 */
interface Projectile {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  dir: THREE.Vector3;
  traveled: number;
  mesh: THREE.Group;
  tails: THREE.Group;
  ringT: number;
  live: boolean;
}

/** En ring som vokser og slukner: hete-ringer bak kula, munningsringen, og ringen langs bakken. */
interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
  life: number;
  from: number;
  to: number;
  live: boolean;
}

/** En ildsky i smellet: velter ut, stiger, brenner ut og rives opp. */
interface Blob {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  vel: THREE.Vector3;
  from: number;
  to: number;
  life: number;
  delay: number;
  burn0: number;
  burn1: number;
}

interface Burst {
  blobs: Blob[];
  flash: THREE.Mesh;
  point: THREE.Vector3;
  up: THREE.Vector3;
  age: number;
  live: boolean;
}

interface Scorch {
  mesh: THREE.Mesh;
  glow: THREE.Mesh;
  age: number;
}

const C = FIRE_COLORS;
const EMBERS = [C.core, C.yellow, C.yellow, C.orange, C.orange, C.red];
/** Svimerket: `perRadius` er smell-radiusen (m) merket er tegnet for; større smell gir større merke. */
const SCORCH = { life: 28, max: 12, glow: 3.5, perRadius: 5.8 } as const;
const UP = new THREE.Vector3(0, 1, 0);
const MAX_SHOTS = 12;
const MAX_RINGS = 40;
/** Ildskyer per smell: de første er ild, de siste er røyken som blir hengende. */
const FIRE_BLOBS = 6;
const SMOKE_BLOBS = 3;
const RAMP = [C.core, C.yellow, C.orange, C.red, C.crimson, C.soot];
const SMOKE_RAMP = [C.orange, C.red, C.crimson, C.soot, C.smoke, C.soot];
const MAX_BURSTS = 6;
const _v = new THREE.Vector3();
const _t1 = new THREE.Vector3();
const _t2 = new THREE.Vector3();
const _point = new THREE.Vector3();
const _n = new THREE.Vector3();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Det svidde merket (ujevn, sprukket flekk) og gløden i sprekkene, malt én gang. */
function scorchTextures(): { mark: THREE.Texture; glow: THREE.Texture } | null {
  if (typeof document === 'undefined') return null;
  const S = 256;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return c;
  };
  let seed = 7;
  const r = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const mark = make();
  const g = mark.getContext('2d')!;
  const blob = (radius: number, wobble: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    const n = 26;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = radius * (1 + wobble * (Math.sin(a * 3 + 1) * 0.5 + Math.sin(a * 7 + 2.3) * 0.3 + Math.sin(a * 13 + 0.7) * 0.2));
      const x = S / 2 + Math.cos(a) * k;
      const y = S / 2 + Math.sin(a) * k;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.fill();
  };
  // Sotet ytterst, forkullet innenfor, nesten svart i midten: tre tydelige trinn
  blob(112, 0.2, 'rgba(58,48,42,0.55)');
  blob(92, 0.24, 'rgba(38,31,28,0.85)');
  blob(58, 0.3, 'rgba(18,14,13,0.95)');
  // Sotflekker som har spratt utenfor
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.28;
    const d = 96 + r() * 26;
    g.fillStyle = 'rgba(40,33,30,0.7)';
    g.beginPath();
    g.ellipse(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 3 + r() * 5, 2 + r() * 3, a, 0, 6.28);
    g.fill();
  }
  const glow = make();
  const h = glow.getContext('2d')!;
  // Sprekker som stråler ut fra midten og deler seg
  const crack = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    let px = x;
    let py = y;
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      a += (r() - 0.5) * 0.9;
      const nx = px + Math.cos(a) * (len / steps);
      const ny = py + Math.sin(a) * (len / steps);
      const ww = w * (1 - i / steps) + 0.6;
      for (const [ctx, style, mul] of [[g, 'rgba(8,6,6,0.95)', 1], [h, '#ffb347', 0.9]] as const) {
        ctx.strokeStyle = style;
        ctx.lineWidth = ww * mul;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(nx, ny);
        ctx.stroke();
      }
      if (depth > 0 && i === 2 && r() < 0.8) crack(nx, ny, a + (r() < 0.5 ? 0.8 : -0.8), len * 0.5, w * 0.6, depth - 1);
      px = nx;
      py = ny;
    }
  };
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28 + r() * 0.4;
    crack(S / 2 + Math.cos(a) * 8, S / 2 + Math.sin(a) * 8, a, 62 + r() * 34, 3.4, 1);
  }
  const tex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { mark: tex(mark), glow: tex(glow) };
}

export class Fireball {
  /** Smellet (kan gjøres større og sterkere med oppgraderinger). */
  explosion: Explosion = { ...FIRE_EXPLOSION };
  readonly group = new THREE.Group();
  /** Kalles når kula smeller (skade på ting og på magikeren). */
  onImpact?: (point: THREE.Vector3) => void;
  private readonly projectiles: Projectile[] = [];
  private readonly rings: Ring[] = [];
  private readonly bursts: Burst[] = [];
  private scorches: Scorch[] = [];
  // Lysene står rett i scenen, så LightPool henter dem inn og deler plassene (se render/LightPool)
  private readonly flashLight = new THREE.PointLight('#ff9a3c', 0, 22, 1.5);
  private readonly orbLight = new THREE.PointLight('#ff8a2a', 0, 9, 1.6);
  /** Skjold som prosjektilene preller av. */
  deflector?: Deflector;
  /** Monstre uten egen fysikk (svermen) som prosjektilene kan treffe. */
  targets?: { hitDistance(pos: THREE.Vector3, dir: THREE.Vector3, max: number): number | null };
  /** Vann ildkula kan slukkes i: gir punktet der linjen a→b går gjennom vannflaten. */
  water?: { crossing(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 | null };
  /** Ildkula ble slukket i vannet. */
  onFizzle?: (point: THREE.Vector3) => void;
  /** Vinden (m/s²) som bøyer av ildkulene. Settes fra været. */
  readonly wind = new THREE.Vector3();
  private readonly next = new THREE.Vector3();
  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  /** Glør, og tegnede ildskyer og røykdotter. */
  private readonly glints = new Glints(700, glowTexture());
  private readonly strokes = new Strokes(80);
  private readonly flameGeo = flameGeometry();
  private readonly blazeGeo = blazeGeometry(4);
  private readonly flameMats: THREE.ShaderMaterial[];
  private readonly tailMats = [tailMaterial(C.yellow, C.orange, C.red, 0.3), tailMaterial(C.orange, C.red, C.crimson, 0.42), tailMaterial(C.core, C.yellow, C.orange, 0.22)];
  private readonly scorchGeo = new THREE.PlaneGeometry(2, 2);
  private readonly scorchTex = scorchTextures();
  private time = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sounds: FireSounds,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.group.name = 'fireball';
    this.group.add(this.flashLight, this.orbLight, this.strokes.mesh, this.glints.mesh);

    // Kulene lages én gang og brukes om igjen. Flammen peker bakover (kula ser mot +z).
    const first = flameLayers(this.flameGeo, 4.2);
    this.flameMats = first.mats;
    for (const m of this.flameMats) m.uniforms.uWild!.value = 0.62;
    const tailGeo = tailGeometry(2, 16, 0.5);
    for (let i = 0; i < MAX_SHOTS; i++) {
      const mesh = new THREE.Group();
      const flame = i === 0 ? first.group : flameLayers(this.flameGeo, 4.2, this.flameMats).group;
      flame.rotation.x = -Math.PI / 2;
      flame.scale.setScalar(0.3);
      mesh.add(flame);
      // Tre flammehaler som snor seg rundt hverandre bak kula
      const tails = new THREE.Group();
      this.tailMats.forEach((mat, k) => {
        const tail = new THREE.Mesh(tailGeo, mat);
        const a = (k / 3) * Math.PI * 2;
        tail.position.set(Math.cos(a) * 0.09, Math.sin(a) * 0.09, -0.12);
        tail.rotation.z = a;
        tail.scale.set(k === 2 ? 0.26 : 0.38, k === 2 ? 0.26 : 0.38, [1.9, 1.5, 1.1][k]!);
        tail.renderOrder = 4 + k;
        tails.add(tail);
      });
      mesh.add(tails);
      mesh.visible = false;
      this.group.add(mesh);
      this.projectiles.push({ pos: new THREE.Vector3(), prev: new THREE.Vector3(), dir: new THREE.Vector3(), traveled: 0, mesh, tails, ringT: 0, live: false });
    }
    const ringGeo = waveGeometry(0.62, 56);
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = waveMaterial(C.yellow, C.orange, 1 + i * 1.7, true);
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.rings.push({ mesh, mat, age: 0, life: 1, from: 0, to: 1, live: false });
    }
    const flashGeo = new THREE.SphereGeometry(1, 20, 12);
    for (let i = 0; i < MAX_BURSTS; i++) {
      const flash = new THREE.Mesh(flashGeo, orbMaterial(C.core, C.yellow, 0.42));
      flash.visible = false;
      this.group.add(flash);
      const blobs: Blob[] = [];
      for (let k = 0; k < FIRE_BLOBS + SMOKE_BLOBS; k++) {
        const mat = blazeMaterial(k < FIRE_BLOBS ? RAMP : SMOKE_RAMP, i * 7.3 + k * 2.9);
        mat.uniforms.uDisp!.value = k < FIRE_BLOBS ? 0.26 : 0.45;
        const mesh = new THREE.Mesh(this.blazeGeo, mat);
        mesh.visible = false;
        this.group.add(mesh);
        blobs.push({ mesh, mat, vel: new THREE.Vector3(), from: 0, to: 1, life: 1, delay: 0, burn0: 0, burn1: 1 });
      }
      this.bursts.push({ blobs, flash, point: new THREE.Vector3(), up: new THREE.Vector3(), age: 0, live: false });
    }
  }

  /** Skyter fra `from` mot `to`. */
  fire(from: THREE.Vector3, to: THREE.Vector3): void {
    const p = this.projectiles.find((q) => !q.live);
    if (!p) return;
    p.dir.copy(to).sub(from);
    if (p.dir.lengthSq() < 1e-6) p.dir.set(0, 0, -1);
    p.dir.normalize();
    p.pos.copy(from);
    p.prev.copy(from);
    p.traveled = 0;
    p.ringT = 0.05;
    p.live = true;
    p.mesh.position.copy(from);
    p.mesh.lookAt(_v.copy(from).add(p.dir));
    p.mesh.visible = true;
    p.tails.scale.set(1, 1, 0.01);
    this.sounds.cast();
    // Munningen: en flammende trykkring foran krystallen, og røyk og glør som slår ut bakover
    this.ring(_point.copy(from).addScaledVector(p.dir, 0.2), p.dir, 0.14, 0.6, 0.2);
    this.sides(p.dir);
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * 6.28;
      _v.copy(_t1).multiplyScalar(Math.cos(a)).addScaledVector(_t2, Math.sin(a)).multiplyScalar(rnd(0.6, 1.5)).addScaledVector(p.dir, -rnd(0.6, 1.6));
      this.strokes.spawn({ x: from.x, y: from.y, z: from.z, vx: _v.x, vy: _v.y + 0.5, vz: _v.z, drag: 3, life: rnd(0.4, 0.65), size: rnd(0.1, 0.14), grow: rnd(0.22, 0.32), color: i % 2 ? C.smoke : C.soot, edge: C.dark, shape: PUFF, rot: rnd(-0.6, 0.6), spin: rnd(-1, 1), erode: true });
    }
    for (let i = 0; i < 14; i++) {
      _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(1, 3.5)).addScaledVector(p.dir, -rnd(0, 2));
      this.ember(from, _v, rnd(0.35, 0.7), 5);
    }
  }

  /** To retninger på tvers av `n` (legges i _t1 og _t2). */
  private sides(n: THREE.Vector3): void {
    _t1.set(n.y, n.z, n.x).addScaledVector(n, -(n.y * n.x + n.z * n.y + n.x * n.z)).normalize();
    _t2.crossVectors(n, _t1);
  }

  private ring(at: THREE.Vector3, normal: THREE.Vector3, from: number, to: number, life: number, thin = 0): void {
    let r = this.rings.find((q) => !q.live);
    if (!r) r = this.rings.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    r.live = true;
    r.age = 0;
    r.life = life;
    r.from = from;
    r.to = to;
    r.mesh.position.copy(at);
    r.mesh.quaternion.setFromUnitVectors(UP, normal);
    r.mesh.rotateY(Math.random() * 6.28);
    r.mesh.scale.setScalar(from);
    r.mat.uniforms.uT!.value = 0;
    r.mat.uniforms.uThin!.value = thin;
    r.mat.uniforms.uAlpha!.value = 1;
    r.mesh.visible = true;
  }

  private ember(at: THREE.Vector3, v: THREE.Vector3, life: number, gravity: number): void {
    this.glints.spawn({ x: at.x, y: at.y, z: at.z, vx: v.x, vy: v.y, vz: v.z, gravity, drag: 0.8, life, size: rnd(0.05, 0.11), color: EMBERS[Math.floor(Math.random() * EMBERS.length)]! });
  }

  /** En rund, tegnet røykdott. */
  private puff(at: THREE.Vector3, spread: number, speed: number, rise: number, life: number, size: number): void {
    const a = Math.random() * 6.28;
    const s = speed * rnd(0.3, 1);
    this.strokes.spawn({ x: at.x + rnd(-spread, spread), y: at.y + rnd(-spread, spread) * 0.6, z: at.z + rnd(-spread, spread), vx: Math.cos(a) * s, vy: rise * rnd(0.6, 1.2), vz: Math.sin(a) * s, gravity: -0.5, drag: 1.5, life: life * rnd(0.7, 1.2), size: size * rnd(0.45, 0.65), grow: size * rnd(1, 1.5), color: C.smoke, edge: C.soot, shape: PUFF, rot: rnd(-0.7, 0.7), spin: rnd(-0.8, 0.8), erode: true });
  }

  fixedUpdate(dt: number): void {
    const world = this.physics.world;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]!;
      if (!p.live) continue;
      p.prev.copy(p.pos);
      const step = FIRE.speed * dt;
      this.ray.origin = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      this.ray.dir = { x: p.dir.x, y: p.dir.y, z: p.dir.z };
      const hit = world.castRayAndGetNormal(this.ray, step, true, undefined, undefined, this.exclude);
      // Preller av kraftskjoldet?
      const shieldT = this.deflector?.hitDistance(p.pos, p.dir, step) ?? null;
      if (shieldT !== null && (!hit || shieldT < hit.timeOfImpact)) {
        this.deflector!.deflect(p.pos, p.dir, shieldT, 1);
        p.traveled += shieldT;
        continue;
      }
      // Går den i vannet før den treffer noe? Da slukkes den.
      const wet = this.water?.crossing(p.pos, this.next.copy(p.pos).addScaledVector(p.dir, step));
      if (wet && (!hit || wet.distanceTo(p.pos) <= hit.timeOfImpact + 0.05)) {
        for (let k = 0; k < 8; k++) this.puff(wet, 0.3, 0.8, 1.6, 1.2, 0.9);
        this.onFizzle?.(wet);
        this.remove(i);
        continue;
      }
      // Treffer et monster i svermen før noe annet?
      const swarmT = this.targets?.hitDistance(p.pos, p.dir, hit ? hit.timeOfImpact : step) ?? null;
      if (swarmT !== null) {
        this.explode(_point.copy(p.pos).addScaledVector(p.dir, swarmT), _n.copy(p.dir).negate(), true);
        this.remove(i);
        continue;
      }
      if (hit) {
        this.explode(_point.copy(p.pos).addScaledVector(p.dir, hit.timeOfImpact), _n.set(hit.normal.x, hit.normal.y, hit.normal.z), hit.collider.parent()?.isFixed() ?? true);
        this.remove(i);
        continue;
      }
      p.pos.addScaledVector(p.dir, step);
      p.traveled += step;
      // Vinden tar tak i ildkula, så den bøyer av
      if (this.wind.lengthSq() > 0) p.dir.multiplyScalar(FIRE.speed).addScaledVector(this.wind, dt).normalize();
      if (p.traveled > FIRE.range) {
        // Brenner ut i lufta
        for (let k = 0; k < 14; k++) this.ember(p.pos, _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(2.5), rnd(0.4, 0.8), 4);
        for (let k = 0; k < 6; k++) this.puff(p.pos, 0.2, 0.8, 1, 1.2, 0.8);
        this.remove(i);
      }
    }
  }

  private remove(i: number): void {
    const p = this.projectiles[i]!;
    p.live = false;
    p.mesh.visible = false;
  }

  private explode(point: THREE.Vector3, normal: THREE.Vector3, onGround: boolean): void {
    pushBodies(this.physics, point, this.explosion);
    this.sounds.explode(point.x, point.y, point.z);
    this.onImpact?.(point);

    this.flashLight.position.copy(point).addScaledVector(normal, 0.8);
    this.flashLight.intensity = 140;
    const r = this.explosion.radius;

    let b = this.bursts.find((q) => !q.live);
    if (!b) b = this.bursts.reduce((x, y) => (x.age > y.age ? x : y));
    b.live = true;
    b.age = 0;
    b.point.copy(point);
    // Skyen velter opp og ut fra flaten, aldri ned i bakken
    b.up.copy(normal);
    if (b.up.y < 0.3) b.up.y = 0.3;
    b.up.normalize();
    b.flash.position.copy(point).addScaledVector(normal, 0.3);
    b.flash.scale.setScalar(0.2);
    b.flash.visible = true;

    // En lysring som slår ut langs flaten
    this.ring(_v.copy(point).addScaledVector(normal, 0.07), normal, 0.4, r * 0.95, 0.32, 0.05);
    this.sides(b.up);
    const up = b.up;
    // Ildskyene: én stor i midten og flere som velter ut til sidene, og røyk som blir hengende
    b.blobs.forEach((q, k) => {
      const smoke = k >= FIRE_BLOBS;
      const a = (k / (smoke ? SMOKE_BLOBS : FIRE_BLOBS - 1)) * 6.28 + rnd(-0.4, 0.4);
      const centre = k === 0;
      _v.copy(_t1).multiplyScalar(Math.cos(a)).addScaledVector(_t2, Math.sin(a)).multiplyScalar(centre ? 0 : 1).addScaledVector(up, centre ? 1 : rnd(0.25, 0.9)).normalize();
      const out = centre ? 0.12 : smoke ? rnd(0.12, 0.22) : rnd(0.16, 0.3);
      q.mesh.position.copy(point).addScaledVector(_v, r * out);
      q.vel.copy(_v).multiplyScalar(r * (centre ? 0.5 : smoke ? 0.5 : rnd(1.1, 1.7)));
      q.vel.y += smoke ? 1.6 : 0.8;
      q.from = r * 0.06;
      q.to = r * (centre ? 0.36 : smoke ? rnd(0.17, 0.23) : rnd(0.2, 0.28));
      q.life = smoke ? rnd(1.3, 1.7) : centre ? 0.8 : rnd(0.6, 0.85);
      q.delay = smoke ? rnd(0.16, 0.26) : centre ? 0 : rnd(0, 0.05);
      q.burn0 = smoke ? 0.5 : 0;
      q.burn1 = smoke ? 0.8 : 0.78;
      q.mesh.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6));
      q.mesh.visible = false;
    });
    // Gnister i lange striper, og glør som faller i buer
    for (let i = 0; i < 44; i++) {
      _v.set(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1)).normalize();
      if (_v.dot(up) < 0) _v.reflect(up);
      _v.multiplyScalar(rnd(9, 24));
      this.glints.spawn({ x: point.x, y: point.y, z: point.z, vx: _v.x, vy: _v.y, vz: _v.z, gravity: 7, drag: 3.2, life: rnd(0.25, 0.6), size: rnd(0.05, 0.09), color: EMBERS[Math.floor(Math.random() * 4)]!, streak: rnd(5, 9) });
    }
    for (let i = 0; i < 34; i++) {
      _v.set(rnd(-1, 1), rnd(-0.1, 1), rnd(-1, 1)).normalize();
      if (_v.dot(up) < 0) _v.reflect(up);
      _v.multiplyScalar(rnd(3, 10));
      _v.y += 2;
      this.ember(point, _v, rnd(0.8, 1.9), 9);
    }

    if (onGround && normal.y > 0.5) this.addScorch(point, normal);
    else {
      // Traff noe løst (en kasse): svi bakken rett under i stedet
      this.ray.origin = { x: point.x, y: point.y + 0.2, z: point.z };
      this.ray.dir = { x: 0, y: -1, z: 0 };
      const down = this.physics.world.castRayAndGetNormal(this.ray, 2.5, true, this.R.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, this.exclude);
      if (down && down.normal.y > 0.5) this.addScorch(_v.set(point.x, point.y + 0.2 - down.timeOfImpact, point.z), _t1.set(down.normal.x, down.normal.y, down.normal.z));
    }
  }

  private addScorch(point: THREE.Vector3, normal: THREE.Vector3): void {
    if (this.scorches.length >= SCORCH.max) this.dropScorch(0);
    const tex = this.scorchTex;
    const mesh = new THREE.Mesh(this.scorchGeo, new THREE.MeshBasicMaterial({ map: tex?.mark ?? null, color: tex ? '#ffffff' : '#1c1614', transparent: true, opacity: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    mesh.position.copy(point).addScaledVector(normal, 0.03);
    mesh.quaternion.setFromUnitVectors(UP, normal);
    mesh.rotateY(Math.random() * Math.PI * 2);
    mesh.rotateX(-Math.PI / 2);
    mesh.scale.setScalar(rnd(1.7, 2.1) * (this.explosion.radius / SCORCH.perRadius));
    mesh.renderOrder = 1;
    // Sprekkene gløder en liten stund
    const glow = new THREE.Mesh(this.scorchGeo, new THREE.MeshBasicMaterial({ map: tex?.glow ?? null, transparent: true, opacity: tex ? 1 : 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    glow.renderOrder = 2;
    mesh.add(glow);
    this.group.add(mesh);
    this.scorches.push({ mesh, glow, age: 0 });
  }

  private dropScorch(i: number): void {
    const s = this.scorches[i]!;
    this.group.remove(s.mesh);
    (s.mesh.material as THREE.Material).dispose();
    (s.glow.material as THREE.Material).dispose();
    this.scorches.splice(i, 1);
  }

  update(dt: number, alpha: number): void {
    this.time += dt;
    for (const m of this.flameMats) m.uniforms.uTime!.value = this.time;
    this.tailMats.forEach((m, k) => (m.uniforms.uTime!.value = this.time + k * 0.37));
    let newest: THREE.Vector3 | null = null;
    for (const p of this.projectiles) {
      if (!p.live) continue;
      const at = p.mesh.position.lerpVectors(p.prev, p.pos, alpha);
      p.mesh.lookAt(_v.copy(at).add(p.dir));
      // Halene vokser ut de første meterne og snor seg rundt fartsretningen
      p.tails.scale.z = Math.min(1, Math.max(0.01, p.traveled / 1.6));
      p.tails.rotation.z = this.time * 5.5;
      newest = at;
      // En tynn hete-ring løsner og blir hengende igjen bak kula
      p.ringT -= dt;
      if (p.ringT <= 0 && p.traveled > 0.6) {
        p.ringT = 0.08;
        this.ring(_point.copy(at).addScaledVector(p.dir, -0.25), p.dir, 0.22, 0.62, 0.3);
      }
      // Glør som faller sakte
      if (Math.random() < dt * 70) {
        _point.copy(at).addScaledVector(p.dir, -rnd(0.1, 0.6));
        _v.set(rnd(-0.8, 0.8), rnd(-0.2, 1), rnd(-0.8, 0.8)).addScaledVector(p.dir, 4);
        this.ember(_point, _v, rnd(0.5, 1), 3.5);
      }
    }
    if (newest) {
      this.orbLight.position.copy(newest);
      this.orbLight.intensity = 14 + Math.sin(this.time * 40) * 3 + Math.random() * 3;
    } else this.orbLight.intensity = 0;

    this.flashLight.intensity *= Math.exp(-dt * 5);
    if (this.flashLight.intensity < 0.05) this.flashLight.intensity = 0;

    for (const r of this.rings) {
      if (!r.live) continue;
      r.age += dt;
      const t = r.age / r.life;
      if (t >= 1) {
        r.live = false;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.scale.setScalar(r.from + (r.to - r.from) * (1 - Math.pow(1 - t, 3)));
      r.mat.uniforms.uT!.value = t;
      r.mat.uniforms.uAlpha!.value = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    }

    for (const b of this.bursts) {
      if (!b.live) continue;
      b.age += dt;
      // Den hvitgule kjernen blinker til
      const t = b.age / 0.14;
      const r = this.explosion.radius;
      if (t < 1) b.flash.scale.setScalar(r * 0.3 * (t < 0.4 ? 0.3 + 0.7 * (t / 0.4) : 1 - Math.pow((t - 0.4) / 0.6, 2)) + 0.01);
      else b.flash.visible = false;
      let any = t < 1;
      for (const q of b.blobs) {
        const k = (b.age - q.delay) / q.life;
        if (k < 0 || k >= 1) {
          q.mesh.visible = false;
          if (k < 0) any = true;
          continue;
        }
        any = true;
        q.mesh.visible = true;
        // Velter fort ut, bremser, og stiger sakte videre
        const damp = Math.exp(-dt * 4.5);
        q.vel.x *= damp;
        q.vel.z *= damp;
        q.vel.y = q.vel.y * damp + 1.1 * dt;
        q.mesh.position.addScaledVector(q.vel, dt);
        q.mesh.scale.setScalar(q.from + (q.to - q.from) * (1 - Math.pow(1 - Math.min(1, k * 2.4), 3)) * (1 + k * 0.25));
        q.mat.uniforms.uTime!.value = this.time;
        q.mat.uniforms.uBurn!.value = q.burn0 + (q.burn1 - q.burn0) * Math.pow(k, 0.7);
        const e0 = q.burn0 > 0 ? 0.05 : 0.3;
        q.mat.uniforms.uErode!.value = k < e0 ? 0 : Math.pow((k - e0) / (1 - e0), q.burn0 > 0 ? 0.8 : 1.3);
      }
      if (!any) b.live = false;
    }

    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const s = this.scorches[i]!;
      s.age += dt;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, Math.max(0, (SCORCH.life - s.age) / 6));
      if (this.scorchTex) (s.glow.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - s.age / SCORCH.glow) ** 2;
      if (s.age >= SCORCH.life) this.dropScorch(i);
    }

    this.strokes.update(dt);
    this.glints.update(dt);
  }

  get activeProjectiles(): number {
    return this.projectiles.filter((p) => p.live).length;
  }
}
