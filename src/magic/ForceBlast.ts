import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { MagicSounds } from '../audio/MagicSounds';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { glowTexture, starTexture } from '../player/apprentice/textures';
import { BLAST, Cooldown, FORCE_EXPLOSION, type Explosion } from './blast';
import { blazeGeometry, blazeMaterial, domeMaterial, Glints, orbMaterial, tailGeometry, tailMaterial, waveGeometry, waveMaterial } from './paintFx';
import { SPELLS } from './spells';
import { pushBodies } from './push';
import type { Deflector } from './shieldMath';

/**
 * Kraftstøtet: lærlingens raske, rene grunnformel. En iskald hvit kule med
 * cyan kant og to skråstilte vindringer flyr fra staven dit siktet peker,
 * med et kort energibånd og små stjernegnister etter seg. Treffet er et
 * smell av hvit energi som sprekker opp, en tynn lysring og en kort
 * gjennomsiktig kuppel, og lysstriper som skyter ut til alle kanter.
 */
interface Projectile {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  dir: THREE.Vector3;
  traveled: number;
  mesh: THREE.Group;
  tail: THREE.Mesh;
  rings: THREE.Mesh[];
  spin: number;
  live: boolean;
}

interface Shockwave {
  ring: THREE.Mesh;
  dome: THREE.Mesh;
  /** Energien som sprekker ut av treffet og rives opp. */
  burst: THREE.Mesh;
  age: number;
  live: boolean;
}

const ICE = new THREE.Color('#f0feff');
const CYAN = new THREE.Color('#7ad8ff');
const LAVENDER = new THREE.Color('#b8a6ff');
const GLINT_COLORS = [ICE, CYAN, LAVENDER, ICE];
const UP = new THREE.Vector3(0, 1, 0);
/** Så lenge varer trykkbølgen og kuppelen (s). */
const WAVE_LIFE = 0.3;
const BURST_LIFE = 0.2;
const DOME_LIFE = 0.18;
const MAX_SHOTS = 16;
const MAX_WAVES = 8;
const _v = new THREE.Vector3();
const _t1 = new THREE.Vector3();
const _t2 = new THREE.Vector3();
const _point = new THREE.Vector3();
const _n = new THREE.Vector3();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class ForceBlast {
  readonly group = new THREE.Group();
  readonly cooldown = new Cooldown(SPELLS[0]!.cooldown);
  /** Smellet (kan gjøres større og sterkere med oppgraderinger). */
  explosion: Explosion = { ...FORCE_EXPLOSION };
  /** Kalles når kraftstøtet smeller (for f.eks. knusing senere). */
  onImpact?: (point: THREE.Vector3) => void;
  private readonly projectiles: Projectile[] = [];
  private readonly waves: Shockwave[] = [];
  // Lysene står rett i scenen, så LightPool henter dem inn og deler plassene (se render/LightPool)
  private readonly flashLight = new THREE.PointLight('#9be7ff', 0, 14, 1.6);
  private readonly orbLight = new THREE.PointLight('#8fdcff', 0, 6, 1.8);
  /** Skjold som prosjektilene preller av. */
  deflector?: Deflector;
  /** Monstre uten egen fysikk (svermen) som prosjektilene kan treffe. */
  targets?: { hitDistance(pos: THREE.Vector3, dir: THREE.Vector3, max: number): number | null };
  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  /** Stjernegnister. */
  private readonly glints = new Glints(500, starTexture());
  /** Lysstriper som spruter ut av treffet. */
  private readonly streaks = new Glints(260, glowTexture());
  private readonly tailMat = tailMaterial(ICE, CYAN, LAVENDER, 0.1);
  private readonly ringMats = [waveMaterial(CYAN, ICE, 3), waveMaterial(LAVENDER, ICE, 8)];
  private readonly muzzle: THREE.Sprite | null = null;
  private muzzleT = 1;
  private time = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sounds: MagicSounds,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.group.name = 'force-blast';
    this.group.add(this.flashLight, this.orbLight, this.glints.mesh, this.streaks.mesh);

    // Kulene lages én gang og brukes om igjen
    const coreGeo = new THREE.SphereGeometry(0.11, 12, 8);
    const coreMat = orbMaterial(ICE, CYAN, 0.5);
    const ringGeo = waveGeometry(0.6, 40);
    const tailGeo = tailGeometry(2, 14, 0.5);
    const glow = glowTexture();
    const haloMat = glow ? new THREE.SpriteMaterial({ map: glow, color: CYAN, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55, toneMapped: false }) : null;
    for (const m of this.ringMats) m.uniforms.uT!.value = 0.12;
    for (let i = 0; i < MAX_SHOTS; i++) {
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(coreGeo, coreMat));
      if (haloMat) {
        const halo = new THREE.Sprite(haloMat);
        halo.scale.setScalar(0.62);
        mesh.add(halo);
      }
      // To tynne vindringer på skrå rundt kula
      const rings = this.ringMats.map((mat, k) => {
        const holder = new THREE.Group();
        holder.rotation.set(k === 0 ? 1.15 : -0.9, 0, k === 0 ? 0.5 : -0.7);
        const ring = new THREE.Mesh(ringGeo, mat);
        ring.scale.setScalar(k === 0 ? 0.3 : 0.25);
        holder.add(ring);
        mesh.add(holder);
        return ring;
      });
      const tail = new THREE.Mesh(tailGeo, this.tailMat);
      tail.renderOrder = 3;
      mesh.add(tail);
      mesh.visible = false;
      this.group.add(mesh);
      this.projectiles.push({ pos: new THREE.Vector3(), prev: new THREE.Vector3(), dir: new THREE.Vector3(), traveled: 0, mesh, tail, rings, spin: 0, live: false });
    }
    // Trykkbølgene: en malt ring langs flaten og en kuppel som blinker til
    const waveGeo = waveGeometry(0.45, 72);
    const domeGeo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const burstGeo = blazeGeometry(3);
    for (let i = 0; i < MAX_WAVES; i++) {
      const ring = new THREE.Mesh(waveGeo, waveMaterial(ICE, CYAN, 1 + i * 2.7, true));
      (ring.material as THREE.ShaderMaterial).uniforms.uThin!.value = 0.05;
      const dome = new THREE.Mesh(domeGeo, domeMaterial('#bdf3ff'));
      const burstMat = blazeMaterial(['#ffffff', '#ffffff', ICE, ICE, CYAN, LAVENDER], 2 + i * 3.3);
      burstMat.uniforms.uDisp!.value = 0.8;
      burstMat.uniforms.uRise!.value = 4;
      const burst = new THREE.Mesh(burstGeo, burstMat);
      ring.visible = dome.visible = burst.visible = false;
      ring.renderOrder = dome.renderOrder = 3;
      this.group.add(ring, dome, burst);
      this.waves.push({ ring, dome, burst, age: 0, live: false });
    }
    const star = starTexture();
    if (star) {
      this.muzzle = new THREE.Sprite(new THREE.SpriteMaterial({ map: star, color: '#dffcff', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }));
      this.muzzle.renderOrder = 5;
      this.group.add(this.muzzle);
    }
  }

  /** Skyter fra `from` mot `to`. Returnerer false hvis den ikke er klar. `free` = ikke sjekk ventetiden (styres utenfra). */
  fire(from: THREE.Vector3, to: THREE.Vector3, free = false): boolean {
    if (!free && !this.cooldown.trigger()) return false;
    const p = this.projectiles.find((q) => !q.live);
    if (!p) return false;
    p.dir.copy(to).sub(from);
    if (p.dir.lengthSq() < 1e-6) p.dir.set(0, 0, -1);
    p.dir.normalize();
    p.pos.copy(from);
    p.prev.copy(from);
    p.traveled = 0;
    p.spin = Math.random() * 6;
    p.live = true;
    p.mesh.position.copy(from);
    p.mesh.lookAt(_v.copy(from).add(p.dir));
    p.mesh.visible = true;
    p.tail.scale.set(0.17, 0.17, 0.01);
    this.sounds.cast();
    // Skarp firetakket stjerneblits og sprakende gnister ved krystallen
    if (this.muzzle) {
      this.muzzle.position.copy(from).addScaledVector(p.dir, 0.12);
      this.muzzleT = 0;
    }
    for (let i = 0; i < 12; i++) {
      _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(rnd(0.8, 2.6)).addScaledVector(p.dir, 2.2);
      this.glint(from, _v, rnd(0.2, 0.4), rnd(0.07, 0.13));
    }
    return true;
  }

  /** Fysikk-steg: flytt kulene og se om de treffer noe. */
  fixedUpdate(dt: number): void {
    this.cooldown.update(dt);
    const world = this.physics.world;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]!;
      if (!p.live) continue;
      p.prev.copy(p.pos);
      const step = BLAST.speed * dt;
      this.ray.origin = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      this.ray.dir = { x: p.dir.x, y: p.dir.y, z: p.dir.z };
      const hit = world.castRayAndGetNormal(this.ray, step, true, undefined, undefined, this.exclude);
      // Preller av kraftskjoldet?
      const shieldT = this.deflector?.hitDistance(p.pos, p.dir, step) ?? null;
      if (shieldT !== null && (!hit || shieldT < hit.timeOfImpact)) {
        this.deflector!.deflect(p.pos, p.dir, shieldT, 0.5);
        p.traveled += shieldT;
        continue;
      }
      // Treffer et monster i svermen før noe annet?
      const swarmT = this.targets?.hitDistance(p.pos, p.dir, hit ? hit.timeOfImpact : step) ?? null;
      if (swarmT !== null) {
        this.explode(_point.copy(p.pos).addScaledVector(p.dir, swarmT), _n.copy(p.dir).negate());
        this.remove(i);
        continue;
      }
      if (hit) {
        const point = _point.copy(p.pos).addScaledVector(p.dir, hit.timeOfImpact);
        const n = _n.set(hit.normal.x, hit.normal.y, hit.normal.z);
        // Ekstra dytt i fartsretningen på det som ble truffet direkte
        const body = hit.collider.parent();
        if (body && body.isDynamic()) {
          const m = body.mass();
          body.applyImpulseAtPoint({ x: p.dir.x * m * 3, y: p.dir.y * m * 3, z: p.dir.z * m * 3 }, point, true);
        }
        this.explode(point, n);
        this.remove(i);
        continue;
      }
      p.pos.addScaledVector(p.dir, step);
      p.traveled += step;
      if (p.traveled > BLAST.range) {
        // Løser seg opp i stjerneglitter
        for (let k = 0; k < 12; k++) this.glint(p.pos, _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(1.6), rnd(0.25, 0.5), rnd(0.08, 0.14));
        this.remove(i);
      }
    }
  }

  private remove(i: number): void {
    const p = this.projectiles[i]!;
    p.live = false;
    p.mesh.visible = false;
  }

  private glint(at: THREE.Vector3, v: THREE.Vector3, life: number, size: number): void {
    this.glints.spawn({ x: at.x, y: at.y, z: at.z, vx: v.x, vy: v.y, vz: v.z, drag: 2.5, life, size, color: GLINT_COLORS[Math.floor(Math.random() * GLINT_COLORS.length)]!, spin: rnd(-3, 3) });
  }

  /** Et smell rett på stedet, uten at noe skytes (f.eks. talentet Close Call rundt magikeren). */
  burstAt(point: THREE.Vector3): void {
    this.explode(point, UP);
  }

  private explode(point: THREE.Vector3, normal: THREE.Vector3): void {
    pushBodies(this.physics, point, this.explosion);
    this.sounds.impact(point.x, point.y, point.z);
    this.onImpact?.(point);

    this.flashLight.position.copy(point).addScaledVector(normal, 0.4);
    this.flashLight.intensity = 60;
    // Malt trykkbølge langs flaten, og en kort kuppel over
    let w = this.waves.find((q) => !q.live);
    if (!w) w = this.waves.reduce((a, b) => (a.age > b.age ? a : b));
    w.live = true;
    w.age = 0;
    w.ring.position.copy(point).addScaledVector(normal, 0.06);
    w.ring.quaternion.setFromUnitVectors(UP, normal);
    w.ring.rotateY(Math.random() * 6.28);
    w.dome.position.copy(point);
    w.dome.quaternion.copy(w.ring.quaternion);
    w.burst.position.copy(point).addScaledVector(normal, 0.15);
    w.burst.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    w.ring.visible = w.dome.visible = w.burst.visible = true;

    // To retninger langs flaten
    _t1.set(normal.y, normal.z, normal.x).addScaledVector(normal, -(normal.y * normal.x + normal.z * normal.y + normal.x * normal.z)).normalize();
    _t2.crossVectors(normal, _t1);
    // Lysstriper som skyter ut fra treffet, flest langs flaten
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * 6.28;
      _v.copy(_t1).multiplyScalar(Math.cos(a)).addScaledVector(_t2, Math.sin(a)).addScaledVector(normal, rnd(0.05, 1.2)).normalize().multiplyScalar(rnd(8, 22));
      this.streaks.spawn({ x: point.x, y: point.y, z: point.z, vx: _v.x, vy: _v.y, vz: _v.z, drag: 5, life: rnd(0.14, 0.32), size: rnd(0.05, 0.09), color: i % 3 === 0 ? LAVENDER : i % 3 === 1 ? CYAN : ICE, streak: rnd(6, 11) });
    }
    for (let i = 0; i < 18; i++) {
      _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
      if (_v.dot(normal) < 0) _v.reflect(normal);
      _v.multiplyScalar(rnd(1.5, 6));
      this.glint(point, _v, rnd(0.3, 0.7), rnd(0.1, 0.2));
    }
  }

  /** Tegne-steg: myk bevegelse av kulene, haler og gnister, ringer som vokser. */
  update(dt: number, alpha: number): void {
    this.time += dt;
    this.tailMat.uniforms.uTime!.value = this.time;
    this.ringMats[0]!.uniforms.uSpin!.value = this.time * 1.7;
    this.ringMats[1]!.uniforms.uSpin!.value = -this.time * 2.3;
    let newest: THREE.Vector3 | null = null;
    for (const p of this.projectiles) {
      if (!p.live) continue;
      p.mesh.position.lerpVectors(p.prev, p.pos, alpha);
      p.spin += dt * 9;
      p.rings[0]!.parent!.rotation.y = p.spin;
      p.rings[1]!.parent!.rotation.y = -p.spin * 1.3;
      // Energibåndet vokser ut bak kula de første meterne
      p.tail.scale.z = Math.min(1.15, Math.max(0.01, p.traveled));
      newest = p.mesh.position;
      // Små stjernegnister som driver av i lufta
      if (Math.random() < dt * 40) {
        _v.set(rnd(-0.5, 0.5), rnd(-0.5, 0.5), rnd(-0.5, 0.5)).addScaledVector(p.dir, 3);
        _point.copy(p.mesh.position).addScaledVector(p.dir, -0.2);
        _point.x += rnd(-0.1, 0.1);
        _point.y += rnd(-0.1, 0.1);
        _point.z += rnd(-0.1, 0.1);
        this.glint(_point, _v, rnd(0.25, 0.45), rnd(0.07, 0.13));
      }
    }
    if (newest) {
      this.orbLight.position.copy(newest);
      this.orbLight.intensity = 8;
    } else this.orbLight.intensity = 0;

    this.flashLight.intensity *= Math.exp(-dt * 12);
    if (this.flashLight.intensity < 0.05) this.flashLight.intensity = 0;

    if (this.muzzle) {
      if (this.muzzleT < 1) {
        this.muzzleT += dt / 0.16;
        const k = Math.min(1, this.muzzleT);
        const pop = Math.sin(Math.PI * Math.pow(k, 0.4));
        this.muzzle.scale.setScalar(0.15 + pop * 0.85);
        this.muzzle.material.opacity = pop;
        this.muzzle.material.rotation = 0.3 + k * 0.5;
      } else this.muzzle.material.opacity = 0;
    }

    for (const w of this.waves) {
      if (!w.live) continue;
      w.age += dt;
      const t = Math.min(1, w.age / WAVE_LIFE);
      const r = this.explosion.radius * 0.7 * (1 - Math.pow(1 - t, 3));
      w.ring.scale.setScalar(Math.max(0.01, r));
      const ringMat = w.ring.material as THREE.ShaderMaterial;
      ringMat.uniforms.uT!.value = t;
      ringMat.uniforms.uAlpha!.value = 0.85 * (1 - t * t * t);
      const d = Math.min(1, w.age / DOME_LIFE);
      w.dome.visible = d < 1;
      w.dome.scale.setScalar(Math.max(0.01, this.explosion.radius * 0.5 * (0.35 + 0.65 * (1 - Math.pow(1 - d, 2)))));
      (w.dome.material as THREE.ShaderMaterial).uniforms.uAlpha!.value = 0.85 * (1 - d);
      // Energien sprekker ut og rives opp
      const b = Math.min(1, w.age / BURST_LIFE);
      w.burst.visible = b < 1;
      w.burst.scale.setScalar(this.explosion.radius * 0.24 * (0.25 + 0.75 * (1 - Math.pow(1 - b, 3))));
      const bm = (w.burst.material as THREE.ShaderMaterial).uniforms;
      bm.uTime!.value = this.time;
      bm.uBurn!.value = b * 0.5;
      bm.uErode!.value = 0.3 + 0.7 * b;
      if (t >= 1) {
        w.live = false;
        w.ring.visible = w.dome.visible = w.burst.visible = false;
      }
    }
    this.glints.update(dt);
    this.streaks.update(dt);
  }

  get activeProjectiles(): number {
    let n = 0;
    for (const p of this.projectiles) if (p.live) n++;
    return n;
  }
}
