/**
 * Knusing: holder styr på hvor mye skade tingene har tatt, knuser dem i
 * bitene de er bygget av, og rydder bort bitene etter en stund.
 *
 * Skade kommer fra kraftstøtet (jo nærmere smellet, jo mer) og fra harde
 * støt (en kasse som blir kastet i bakken eller i en annen kasse).
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { BreakSounds } from '../../audio/BreakSounds';
import type { MagicSounds } from '../../audio/MagicSounds';
import type { Particles } from '../../fx/Particles';
import { FORCE_EXPLOSION, type Explosion } from '../../magic/blast';
import { DEBRIS_GROUPS } from '../../physics/groups';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import type { Prop, Props } from '../Props';
import { DENSITY, pieceCollider, pieceMesh, soundMaterial } from './build';
import { blastDamage, impactDamage, isStone, MAX_HP } from './damage';
import type { PieceSpec } from './pieces';
import { paintedDebrisMesh, paintedOutline } from '../props/paintedPieces';

export const DEBRIS = {
  /** Hvor lenge bitene ligger før de begynner å forsvinne (s). */
  life: 9,
  /** Hvor lenge de krymper bort på slutten (s). */
  fade: 1.2,
  /** Aldri flere biter enn dette samtidig; de eldste forsvinner først. */
  max: 180,
  /** Hvor fort bitene spres utover når noe knuses (m/s). */
  scatter: 1.8,
  /** Ekstra fart bort fra smellet for biter nær kraftstøtet (m/s). */
  blastPush: 5,
  /** Så ingen biter skytes helt ut av lysningen (m/s). */
  maxSpeed: 14,
} as const;

/** Når et støt er hardt nok til å lage lyd. */
const HIT = {
  /** m/s */
  minSpeed: 0.9,
  /** Kraft delt på masse (m/s²). Å hvile på bakken er ca. 15. */
  minAccel: 70,
} as const;

interface Debris {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  mesh: THREE.Mesh;
  spec: PieceSpec;
  age: number;
  life: number;
  lastSound: number;
}

const DUST = {
  wood: [new THREE.Color('#c9ad86'), new THREE.Color('#b39672'), new THREE.Color('#d8c3a2')],
  stone: [new THREE.Color('#a9abae'), new THREE.Color('#8f9296'), new THREE.Color('#c2c3c4')],
};
const GLITTER = [new THREE.Color('#9ff8ff'), new THREE.Color('#e6ffff'), new THREE.Color('#5fe3f5')];
const CHIPS = {
  wood: [new THREE.Color('#8a5a31'), new THREE.Color('#b77d47'), new THREE.Color('#d9a66b')],
  stone: [new THREE.Color('#7f848b'), new THREE.Color('#a4a9b0')],
};

export class Destruction {
  readonly group = new THREE.Group();
  /** Hvor mange ting som er knust (for testing og senere statistikk). */
  brokenCount = 0;
  /** Kalles når noe knuses (for testing). */
  onBreak?: (prop: Prop, cause: 'blast' | 'impact') => void;
  private readonly debris: Debris[] = [];
  private readonly debrisByCollider = new Map<number, Debris>();
  /** Skade fra støt samles opp og gis etter fysikk-steget. */
  private readonly pending = new Map<Prop, number>();
  private time = 0;
  /** Legemer som ikke tar støtskade før et visst tidspunkt (håndtak → tid). */
  private readonly protectedUntil = new Map<number, number>();
  private soundsThisStep = 0;
  private readonly R: typeof RAPIER;
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly props: Props,
    private readonly dust: Particles,
    private readonly sounds: BreakSounds,
    private readonly knocks: MagicSounds,
  ) {
    this.R = physics.rapier;
    this.group.name = 'debris';
  }

  get debrisCount(): number {
    return this.debris.length;
  }

  /** Kraftstøtet smalt ved `point`. Alt i nærheten tar skade. */
  blast(point: THREE.Vector3, e: Explosion = FORCE_EXPLOSION): void {
    for (const prop of [...this.props.list]) {
      if (prop.broken) continue;
      const c = this.centre(prop);
      const dmg = blastDamage(c.distanceTo(point), prop.size, e === FORCE_EXPLOSION ? undefined : e);
      if (dmg > 0) this.damage(prop, dmg, point, e);
    }
    // Løse biter i nærheten blåses også unna
    for (const d of this.debris) {
      const t = d.body.translation();
      const dist = Math.hypot(t.x - point.x, t.y - point.y, t.z - point.z);
      if (dist > e.radius) continue;
      const k = 1 - dist / e.radius;
      const dir = this.v.set(t.x - point.x, t.y - point.y + 0.3, t.z - point.z).normalize();
      const m = d.body.mass() * DEBRIS.blastPush * k * (e.strength / FORCE_EXPLOSION.strength);
      d.body.applyImpulse({ x: dir.x * m, y: dir.y * m, z: dir.z * m }, true);
    }
  }

  /** Gir skade. Knuser tingen hvis den er tom for liv. */
  damage(prop: Prop, amount: number, from?: THREE.Vector3, e: Explosion = FORCE_EXPLOSION): void {
    if (prop.broken || amount <= 0) return;
    prop.hp -= amount;
    const c = this.centre(prop);
    // Under halvt liv: planker spretter ut, steinen sprekker opp
    if (prop.hp > 0 && prop.hp < MAX_HP[prop.kind] * 0.5 && prop.look && !prop.look.damaged) {
      this.props.crack(prop);
      this.chips(prop, c, 12);
    }
    if (prop.hp <= 0) {
      this.onBreak?.(prop, from ? 'blast' : 'impact');
      this.shatter(prop, from, e);
    } else if (amount > 4) {
      // Ikke knust ennå, men det fliser seg litt
      this.chips(prop, c, Math.min(10, 2 + Math.round(amount / 5)));
      if (this.time - prop.lastSound > 0.08) {
        prop.lastSound = this.time;
        this.knocks.woodKnock(c.x, c.y, c.z, 0.4 + amount / 60, prop.kind === 'barrel');
      }
    }
  }

  /**
   * Fra fysikkmotoren: to ting traff hverandre med en viss kraft. Gir
   * støtskade og lyd. Kalles etter fysikk-steget.
   */
  contact(h1: number, h2: number, force: number): void {
    const world = this.physics.world;
    for (const [a, b] of [[h1, h2], [h2, h1]] as const) {
      const prop = this.props.byHandle(a);
      if (prop) {
        // Småbiter som treffer gir bare lyd, ikke skade (ellers blir det kjedereaksjoner)
        if (this.debrisByCollider.has(b)) continue;
        // Faste ting (gjerder) måles mot massen til det som traff dem
        let mass = prop.body.mass();
        if (prop.body.isFixed()) {
          const other = world.getCollider(b)?.parent();
          mass = other && other.isDynamic() ? Math.max(20, other.mass()) : 0;
        }
        const dmg = (this.protectedUntil.get(prop.body.handle) ?? -1) > this.time ? 0 : impactDamage(force, mass);
        if (dmg > 0) this.pending.set(prop, (this.pending.get(prop) ?? 0) + dmg);
        if (this.time - prop.lastSound >= 0.12 && !prop.body.isFixed() && this.isHit(prop.body, force)) {
          prop.lastSound = this.time;
          const t = prop.body.translation();
          this.knocks.woodKnock(t.x, t.y, t.z, (force - 900) / 8000, prop.kind === 'barrel');
        }
        continue;
      }
      const d = this.debrisByCollider.get(a);
      if (d && this.time - d.lastSound > 0.15 && this.soundsThisStep < 3 && this.isHit(d.body, force)) {
        d.lastSound = this.time;
        this.soundsThisStep++;
        const t = d.body.translation();
        const strength = force / (d.body.mass() * 400);
        this.sounds.clatter(t.x, t.y, t.z, strength, soundMaterial(d.spec.material));
      }
    }
  }

  /**
   * Et ekte treff, ikke bare noe som ligger og hviler (eller dirrer litt)
   * på bakken: tingen må være i fart, og støtet mye sterkere enn sin egen vekt.
   */
  private isHit(body: RAPIER.RigidBody, force: number): boolean {
    const v = body.linvel();
    const w = body.angvel();
    const speed = Math.hypot(v.x, v.y, v.z) + 0.15 * Math.hypot(w.x, w.y, w.z);
    return speed > HIT.minSpeed && force > body.mass() * HIT.minAccel;
  }

  /** Ingen støtskade på dette legemet de neste `seconds` sekundene (f.eks. etter teleportering). */
  protect(body: RAPIER.RigidBody, seconds: number): void {
    this.protectedUntil.set(body.handle, this.time + seconds);
  }

  /** Fysikk-steg: gi oppsamlet støtskade og la gamle biter forsvinne. */
  fixedUpdate(dt: number): void {
    this.time += dt;
    this.soundsThisStep = 0;
    for (const [prop, dmg] of this.pending) this.damage(prop, dmg);
    this.pending.clear();

    const over = this.debris.length - DEBRIS.max;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.age += dt;
      if (over > 0 && i < over && d.age < d.life) {
        // For mange biter: de eldste begynner å forsvinne med en gang
        d.age = d.life;
      }
      if (d.age >= d.life) {
        const k = 1 - (d.age - d.life) / DEBRIS.fade;
        if (k <= 0) {
          this.removeDebris(i);
          continue;
        }
        d.mesh.scale.setScalar(Math.max(0.01, k));
      }
      // Biter som faller ut av verden fjernes
      if (d.body.translation().y < -30) this.removeDebris(i);
    }
  }

  /** Knuser en ting i bitene den er laget av. */
  shatter(prop: Prop, from?: THREE.Vector3, e: Explosion = FORCE_EXPLOSION): void {
    if (prop.broken) return;
    const body = prop.body;
    const t = body.translation();
    const r = body.rotation();
    const lin = body.linvel();
    const ang = body.angvel();
    const bodyPos = new THREE.Vector3(t.x, t.y, t.z);
    const bodyRot = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const centre = this.centre(prop);
    const glitter = !!prop.look?.model.glitter;
    this.props.remove(prop);
    this.pending.delete(prop);
    this.brokenCount++;

    const R = this.R;
    const world = this.physics.world;
    const angV = new THREE.Vector3(ang.x, ang.y, ang.z);
    for (const spec of prop.pieces) {
      // Pynt (nagler, runer, sopp) blir ikke til egne biter
      if (spec.decor) continue;
      // Hvor biten er i verden
      const pos = new THREE.Vector3(...spec.pos).applyQuaternion(bodyRot).add(bodyPos);
      this.q.setFromEuler(this.e.set(...spec.rot)).premultiply(bodyRot);
      // Fart: tingens egen fart (med spinn), spredning utover og dytt fra smellet
      const arm = pos.clone().sub(bodyPos);
      const vel = new THREE.Vector3(lin.x, lin.y, lin.z).add(angV.clone().cross(arm));
      const out = pos.clone().sub(centre);
      out.y = Math.max(out.y, 0) + 0.25;
      out.normalize().multiplyScalar(DEBRIS.scatter * (0.5 + Math.random()));
      vel.add(out);
      if (from) {
        const away = pos.clone().sub(from);
        const dist = away.length();
        const k = Math.max(0, 1 - dist / (e.radius + prop.size));
        away.y += 0.4;
        vel.addScaledVector(away.normalize(), DEBRIS.blastPush * k * (e.strength / FORCE_EXPLOSION.strength) * (0.6 + Math.random() * 0.6));
      }
      if (vel.length() > DEBRIS.maxSpeed) vel.setLength(DEBRIS.maxSpeed);
      this.spawnDebris(spec, pos, this.q, vel, R, world);
    }

    // Støvsky, flis og lyd
    const mat = isStone(prop.kind) ? 'stone' : 'wood';
    const puffs = prop.kind === 'smallCrate' ? 16 : prop.kind === 'fence' ? 14 : 26;
    for (let i = 0; i < puffs; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.6 + Math.random() * 1.8;
      const col = DUST[mat][i % DUST[mat].length];
      this.dust.spawn({
        x: centre.x + (Math.random() - 0.5) * prop.size,
        y: centre.y + (Math.random() - 0.5) * prop.size,
        z: centre.z + (Math.random() - 0.5) * prop.size,
        vx: Math.cos(a) * s, vy: 0.3 + Math.random() * 1.1, vz: Math.sin(a) * s,
        color: col, life: 1.1 + Math.random() * 1.2, size: 0.45 + Math.random() * 0.55, gravity: -0.15, drag: 1.8,
      });
    }
    this.chips(prop, centre, isStone(prop.kind) ? 22 : 18);
    if (glitter) {
      // Krystallsteinen: cyan gnister
      for (let i = 0; i < 26; i++) {
        const v = this.v.set(Math.random() - 0.5, Math.random() * 0.9 + 0.3, Math.random() - 0.5).normalize().multiplyScalar(1.5 + Math.random() * 4);
        this.dust.spawn({
          x: centre.x, y: centre.y + 0.2, z: centre.z, vx: v.x, vy: v.y, vz: v.z,
          color: GLITTER[i % GLITTER.length]!, life: 0.5 + Math.random() * 0.9, size: 0.06 + Math.random() * 0.07, gravity: 2.5, drag: 1.2,
        });
      }
    }

    if (isStone(prop.kind)) this.sounds.stone(centre.x, centre.y, centre.z);
    else this.sounds.wood(centre.x, centre.y, centre.z, MAX_HP[prop.kind] / 60);
    if (prop.kind === 'barrel') this.sounds.metal(centre.x, centre.y, centre.z);
  }

  /** Små flis som spruter ut (uten fysikk, bare partikler). */
  private chips(prop: Prop, at: THREE.Vector3, count: number): void {
    const cols = isStone(prop.kind) ? CHIPS.stone : CHIPS.wood;
    for (let i = 0; i < count; i++) {
      const v = this.v.set(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 3.5);
      this.dust.spawn({
        x: at.x, y: at.y, z: at.z, vx: v.x, vy: v.y, vz: v.z,
        color: cols[i % cols.length], life: 0.6 + Math.random() * 0.6, size: 0.05 + Math.random() * 0.06, gravity: 9.8, drag: 0.4,
      });
    }
  }

  private spawnDebris(spec: PieceSpec, pos: THREE.Vector3, rot: THREE.Quaternion, vel: THREE.Vector3, R: typeof RAPIER, world: RAPIER.World): void {
    const desc = pieceCollider(R, spec);
    if (!desc) return;
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setRotation({ x: rot.x, y: rot.y, z: rot.z, w: rot.w })
        .setLinvel(vel.x, vel.y, vel.z)
        .setAngvel({ x: (Math.random() - 0.5) * 8, y: (Math.random() - 0.5) * 8, z: (Math.random() - 0.5) * 8 })
        .setLinearDamping(0.1)
        .setAngularDamping(0.6)
        .setGravityScale(1.5)
        .setCcdEnabled(true),
    );
    desc
      .setDensity(DENSITY[spec.material])
      .setFriction(0.8)
      .setRestitution(0.2)
      .setCollisionGroups(DEBRIS_GROUPS)
      .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(40);
    const collider = world.createCollider(desc, body);
    // Ingen hendelser for at biten bare ligger der: terskel etter vekten
    collider.setContactForceEventThreshold(body.mass() * HIT.minAccel);
    // Malte prop-biter tegnes samlet (PropBatch); meshen her er bare formen fysikken flytter
    const painted = paintedDebrisMesh(spec, false);
    const mesh = painted ?? pieceMesh(spec);
    this.group.add(mesh);
    if (painted && this.props.painted.addDebris(spec, mesh)) mesh.visible = false;
    else if (painted) paintedOutline(mesh, spec);
    this.physics.link(body, mesh);
    const d: Debris = { body, collider, mesh, spec, age: 0, life: DEBRIS.life + Math.random() * 2, lastSound: this.time };
    this.debris.push(d);
    this.debrisByCollider.set(collider.handle, d);
  }

  /** Rusk-biten med denne collideren (til kutting), hvis det er en. */
  debrisAt(handle: number): { body: RAPIER.RigidBody; mesh: THREE.Mesh; density: number; stone: boolean } | null {
    const d = this.debrisByCollider.get(handle);
    if (!d) return null;
    return { body: d.body, mesh: d.mesh, density: DENSITY[d.spec.material], stone: soundMaterial(d.spec.material) === 'stone' };
  }

  /** Fjerner alle løse biter (til forhåndsvisningen). */
  clearDebris(): void {
    for (let i = this.debris.length - 1; i >= 0; i--) this.removeDebris(i);
  }

  /** Fjerner en rusk-bit (den er kuttet i to). */
  dropDebris(body: RAPIER.RigidBody): void {
    const i = this.debris.findIndex((d) => d.body === body);
    if (i >= 0) this.removeDebris(i);
  }

  private removeDebris(i: number): void {
    const d = this.debris[i];
    this.debris.splice(i, 1);
    this.debrisByCollider.delete(d.collider.handle);
    this.physics.unlink(d.body);
    this.physics.world.removeRigidBody(d.body);
    this.group.remove(d.mesh);
    this.props.painted.removeDebris(d.mesh);
    if (d.spec.shape === 'hull' && !d.mesh.geometry.userData.shared) d.mesh.geometry.dispose();
  }

  /** Midten av tingen i verden (gjerder har origo nede ved bakken). */
  private centre(prop: Prop): THREE.Vector3 {
    const t = prop.body.translation();
    const c = new THREE.Vector3(t.x, t.y, t.z);
    if (prop.kind === 'fence') c.y += 0.5;
    return c;
  }
}
