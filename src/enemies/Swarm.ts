import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SwarmSounds } from '../audio/SwarmSounds';
import type { Particles } from '../fx/Particles';
import type { Explosion } from '../magic/blast';
import type { DamageElement } from '../fx/damageMath';
import { pullAccel, VOID } from '../magic/voidMath';
import { blastDamage, inStroke, MONSTERS, type Vec3 } from './monsterMath';
import { rayHitsSphere, SpatialHash, SWARM, SWARM_KIND_LIST, SWARM_LIMITS, type SwarmKind } from './swarmMath';

/** Det svermen trenger å vite om verden rundt seg. */
export interface SwarmWorld {
  /** Føttene til magikeren. */
  player: THREE.Vector3;
  playerAlive: boolean;
  groundAt(x: number, z: number): number;
  /** Står det noe her (tre, stein, vegg, dypt vann)? */
  blockedAt(x: number, z: number): boolean;
  burningAt(x: number, z: number): boolean;
  hurtPlayer(amount: number, from: THREE.Vector3): void;
  /** Skjoldet rundt magikeren, hvis det står. */
  shield: { x: number; y: number; z: number; r: number } | null;
}

const PALETTES: Record<SwarmKind, string[]> = {
  slimeling: ['#6fd36a', '#58c7e8', '#f28fd0', '#b18cf0', '#f2c94c', '#ff9e6b'],
  spiderling: ['#5a4a7a', '#6b5038', '#3f5a6e', '#4a5a3a'],
  beetle: ['#2f9e8f', '#c0503a', '#3d6fd1', '#8a5bd1', '#d19a2a'],
};
/** Hvor mye beina beveger seg når de går (m). */
const LEG_LIFT: Record<SwarmKind, number> = { slimeling: 0, spiderling: 0.07, beetle: 0.05 };
/** Hvor mange partikler døde monstre kan lage per frame, til sammen. */
const FX_PER_FRAME = 160;
/** Størrelsen på rutene i kartet over hva som står i veien (m), og hvor ofte det glemmes. */
const BLOCK_CELL = 0.5;
const BLOCK_FORGET = 3;

/**
 * Svermen: hundrevis av små monstre (slimklatter, edderkoppunger og
 * biller) som jager magikeren. De har ingen egen fysikk. Alt ligger i
 * tette tabeller, og hver type tegnes med ett kall (instanser). De holder
 * avstand til hverandre med et rutenett, går rundt trær og vegger, kan
 * kastes opp i lufta av smell, og tåler magi akkurat som de store monstrene.
 */
export class Swarm {
  readonly group = new THREE.Group();
  /** Kalles når et monster dør (ikke når det bare forsvinner langt unna). */
  onDeath?: (kind: SwarmKind, x: number, y: number, z: number) => void;
  /** Et monster tok skade (for skadetallene). `dot` er monsterets nummer ved jevn skade (brann), ellers -1. */
  onDamaged?: (x: number, y: number, z: number, lost: number, element: DamageElement, dot: number) => void;
  /** Så mange som er beseiret siden sist `clear()`. */
  defeated = 0;
  /** Bittene gjør så mye mer vondt (øker utover i runden). */
  damageScale = 1;

  private readonly cap: number = SWARM_LIMITS.capacity;
  private readonly kind = new Uint8Array(this.cap);
  private readonly px = new Float32Array(this.cap);
  private readonly py = new Float32Array(this.cap);
  private readonly pz = new Float32Array(this.cap);
  private readonly vx = new Float32Array(this.cap);
  private readonly vy = new Float32Array(this.cap);
  private readonly vz = new Float32Array(this.cap);
  private readonly hp = new Float32Array(this.cap);
  private readonly phase = new Float32Array(this.cap);
  private readonly flash = new Float32Array(this.cap);
  private readonly atk = new Float32Array(this.cap);
  private readonly yaw = new Float32Array(this.cap);
  private readonly color = new Uint8Array(this.cap);
  private readonly air = new Uint8Array(this.cap);
  /** Indeksene som er i live, tett pakket, og hvor i listen hver indeks er. */
  private readonly active = new Int32Array(this.cap);
  private readonly slot = new Int32Array(this.cap).fill(-1);
  private count = 0;
  private readonly free: number[] = [];
  private readonly hash = new SpatialHash(1.2, this.cap);
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly anims: THREE.InstancedBufferAttribute[] = [];
  private readonly colors: THREE.Color[][] = [];
  /** Svar på «står det noe her?», med når svaret går ut (negativt = blokkert). */
  private readonly blocked = new Map<number, number>();
  private clock = 0;
  /** Tid til svermen kan bite igjen (se `SWARM_LIMITS.biteGap`). */
  private biteT = 0;
  private fxLeft = FX_PER_FRAME;
  private limit: number = SWARM_LIMITS.capacity;
  private readonly tmp = new THREE.Vector3();
  private readonly from = new THREE.Vector3();

  constructor(
    private readonly sounds: SwarmSounds,
    private readonly goo: Particles,
  ) {
    for (let i = this.cap - 1; i >= 0; i--) this.free.push(i);
    SWARM_KIND_LIST.forEach((k, ki) => {
      const geo = buildGeometry(k);
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 2), 2).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aAnim', anim);
      const mesh = new THREE.InstancedMesh(geo, swarmMaterial(k), this.cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color());
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = `swarm-${k}`;
      this.meshes[ki] = mesh;
      this.anims[ki] = anim;
      this.colors[ki] = PALETTES[k].map((c) => new THREE.Color(c));
      this.group.add(mesh);
    });
    this.group.name = 'swarm';
  }

  /** Hvor mange som er ute nå. */
  get alive(): number {
    return this.count;
  }

  /** Flest som kan være ute samtidig (fra grafikkinnstillingen). */
  setLimit(n: number): void {
    this.limit = Math.max(0, Math.min(this.cap, Math.floor(n)));
  }

  get maxAlive(): number {
    return this.limit;
  }

  /** Antall av en type som er ute. */
  countOf(kind: SwarmKind): number {
    const k = SWARM_KIND_LIST.indexOf(kind);
    let n = 0;
    for (let a = 0; a < this.count; a++) if (this.kind[this.active[a]!] === k) n++;
    return n;
  }

  /** Et nytt monster på bakken her. `hpScale` gir mer liv utover i runden. */
  spawn(kind: SwarmKind, x: number, y: number, z: number, hpScale = 1, rng: () => number = Math.random): boolean {
    if (this.count >= this.limit || !this.free.length) return false;
    const i = this.free.pop()!;
    const k = SWARM_KIND_LIST.indexOf(kind);
    this.kind[i] = k;
    this.px[i] = x;
    this.py[i] = y;
    this.pz[i] = z;
    this.vx[i] = 0;
    this.vy[i] = 0;
    this.vz[i] = 0;
    this.hp[i] = SWARM[kind].hp * hpScale;
    this.phase[i] = rng() * 100;
    this.flash[i] = 0;
    this.atk[i] = rng() * SWARM[kind].hitEvery;
    this.yaw[i] = rng() * Math.PI * 2;
    this.color[i] = Math.floor(rng() * PALETTES[kind].length);
    this.air[i] = 0;
    this.slot[i] = this.count;
    this.active[this.count++] = i;
    return true;
  }

  /** Fjerner alle (ny runde, eller sandkasse). */
  clear(): void {
    while (this.count) this.release(this.active[this.count - 1]!);
    this.defeated = 0;
    for (const m of this.meshes) m.count = 0;
  }

  private release(i: number): void {
    const s = this.slot[i]!;
    if (s < 0) return;
    const last = this.active[--this.count]!;
    this.active[s] = last;
    this.slot[last] = s;
    this.slot[i] = -1;
    this.free.push(i);
  }

  private spec(i: number) {
    return SWARM[SWARM_KIND_LIST[this.kind[i]!]!];
  }

  /** Midten av monster `i` (der treff sikter). */
  private centreY(i: number): number {
    return this.py[i]! + this.spec(i).centre;
  }

  private kill(i: number): void {
    if (this.slot[i]! < 0) return;
    const kind = SWARM_KIND_LIST[this.kind[i]!]!;
    const x = this.px[i]!;
    const y = this.centreY(i);
    const z = this.pz[i]!;
    this.defeated++;
    this.deathFx(kind, i, x, y, z);
    this.sounds.die(kind, x, y, z);
    this.release(i);
    this.onDeath?.(kind, x, y, z);
  }

  private deathFx(kind: SwarmKind, i: number, x: number, y: number, z: number): void {
    const n = Math.min(this.fxLeft, kind === 'beetle' ? 12 : kind === 'slimeling' ? 9 : 7);
    if (n <= 0) return;
    this.fxLeft -= n;
    const base = this.colors[this.kind[i]!]![this.color[i]!]!;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.5 + Math.random() * 3;
      const dark = kind !== 'slimeling' && k % 3 === 0;
      this.goo.spawn({
        x, y, z,
        vx: Math.cos(a) * s,
        vy: 2 + Math.random() * 4,
        vz: Math.sin(a) * s,
        color: dark ? new THREE.Color('#2a2433') : base.clone().multiplyScalar(0.75 + Math.random() * 0.45),
        life: 0.45 + Math.random() * 0.5,
        size: 0.08 + Math.random() * 0.1 + (kind === 'beetle' ? 0.05 : 0),
        gravity: 14,
      });
    }
  }

  private damage(i: number, amount: number, element: DamageElement = 'physical', dot = false): void {
    if (amount <= 0) return;
    this.onDamaged?.(this.px[i]!, this.centreY(i) + this.spec(i).radius, this.pz[i]!, Math.min(amount, Math.max(0, this.hp[i]!)), element, dot ? i : -1);
    this.hp[i]! -= amount;
    this.flash[i] = 1;
  }

  /** Står det noe her? Husker svaret en stund, så vi slipper å spørre fysikken hele tiden. */
  private isBlocked(w: SwarmWorld, x: number, z: number): boolean {
    const cx = Math.floor(x / BLOCK_CELL);
    const cz = Math.floor(z / BLOCK_CELL);
    const key = (cx + 32768) * 65536 + (cz + 32768);
    const v = this.blocked.get(key);
    if (v !== undefined && Math.abs(v) > this.clock) return v < 0;
    // Hver rute glemmes til litt ulik tid, så spørsmålene til fysikken spres utover
    const b = w.blockedAt((cx + 0.5) * BLOCK_CELL, (cz + 0.5) * BLOCK_CELL);
    const until = this.clock + BLOCK_FORGET * (0.75 + ((cx * 7 + cz * 13) & 7) / 14);
    this.blocked.set(key, b ? -until : until);
    if (this.blocked.size > 60000) this.blocked.clear();
    return b;
  }

  /** Kart over hva som står i veien er utdatert (noe er kuttet eller knust). */
  forgetObstacles(): void {
    this.blocked.clear();
  }

  // --- Magi ---------------------------------------------------------------

  /** Et smell: skade etter avstand, og de kastes ut og opp. */
  blast(point: THREE.Vector3, e: Explosion): void {
    const hit: number[] = [];
    this.hash.query(point.x, point.z, e.radius + 1, (i) => {
      if (this.slot[i]! >= 0) hit.push(i);
    });
    for (const i of hit) {
      const s = this.spec(i);
      const cy = this.centreY(i);
      const dx = this.px[i]! - point.x;
      const dy = cy - point.y;
      const dz = this.pz[i]! - point.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > e.radius + s.radius) continue;
      this.damage(i, blastDamage(d, e.radius, e.damage, s.radius), e.element);
      const k = Math.max(0, 1 - d / e.radius) * e.strength * s.knock;
      const h = Math.hypot(dx, dz) || 1;
      this.vx[i]! += (dx / h) * k;
      this.vz[i]! += (dz / h) * k;
      this.vy[i] = Math.max(this.vy[i]!, k * (0.35 + e.lift * 0.3));
      this.air[i] = 1;
    }
    for (const i of hit) if (this.hp[i]! <= 0) this.kill(i);
  }

  /** Kuttet: alle streken går gjennom, dør. Gir hvor de var. */
  cut(eye: Vec3, a: Vec3, b: Vec3, reach: number): Vec3[] {
    const out: Vec3[] = [];
    const p = { x: 0, y: 0, z: 0 };
    for (let n = this.count - 1; n >= 0; n--) {
      const i = this.active[n]!;
      p.x = this.px[i]!;
      p.y = this.centreY(i);
      p.z = this.pz[i]!;
      if (!inStroke(eye, a, b, reach, p, this.spec(i).radius)) continue;
      out.push({ ...p });
      this.damage(i, this.hp[i]!);
      this.kill(i);
    }
    return out;
  }

  /** Hvor langt et prosjektil fra `pos` i retning `dir` går før det treffer et monster, eller null. */
  hitDistance(pos: THREE.Vector3, dir: THREE.Vector3, max: number): number | null {
    let best: number | null = null;
    const mx = pos.x + dir.x * max * 0.5;
    const mz = pos.z + dir.z * max * 0.5;
    this.hash.query(mx, mz, max * 0.5 + 0.8, (i) => {
      if (this.slot[i]! < 0) return;
      const s = this.spec(i);
      const t = rayHitsSphere(pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, best ?? max, this.px[i]!, this.centreY(i), this.pz[i]!, s.radius * 1.15);
      if (t !== null && (best === null || t < best)) best = t;
    });
    return best;
  }

  /** Det svarte hullet drar dem inn og spiser dem. */
  pull(centre: THREE.Vector3, scale: number, dt: number, reach: number = VOID.reach): void {
    const near: number[] = [];
    this.hash.query(centre.x, centre.z, reach, (i) => {
      if (this.slot[i]! >= 0) near.push(i);
    });
    for (const i of near) {
      const dx = centre.x - this.px[i]!;
      const dy = centre.y - this.centreY(i);
      const dz = centre.z - this.pz[i]!;
      const d = Math.hypot(dx, dy, dz);
      if (d < VOID.eat * Math.max(0.4, scale) && scale > 0.3) {
        this.kill(i);
        continue;
      }
      const a = pullAccel((d * VOID.reach) / reach, scale);
      if (a <= 0) continue;
      const k = (a * dt) / Math.max(d, 1e-4);
      this.vx[i]! += dx * k;
      this.vy[i]! += dy * k + 9 * dt * Math.max(0, 1 - d / 7) * scale;
      this.vz[i]! += dz * k;
      if (d < 9) this.air[i] = 1;
    }
  }

  // --- Hver frame -----------------------------------------------------------

  update(dt: number, w: SwarmWorld): void {
    dt = Math.min(dt, 0.05);
    this.fxLeft = FX_PER_FRAME;
    this.clock += dt;
    this.biteT -= dt;
    // Hvem står hvor (brukes til avstand mellom dem og til treff)
    this.hash.clear();
    for (let a = 0; a < this.count; a++) {
      const i = this.active[a]!;
      this.hash.insert(i, this.px[i]!, this.pz[i]!);
    }

    const p = w.player;
    const g = SWARM_LIMITS.gravity;
    const dead: number[] = [];
    const gone: number[] = [];
    let near = 0;
    let nearSpiders = 0;
    for (let a = 0; a < this.count; a++) {
      const i = this.active[a]!;
      const s = this.spec(i);
      const r = s.radius;
      let x = this.px[i]!;
      let z = this.pz[i]!;
      const dx = p.x - x;
      const dz = p.z - z;
      const dist = Math.hypot(dx, dz) || 1e-4;
      if (dist > SWARM_LIMITS.despawn) {
        gone.push(i);
        continue;
      }
      if (dist < 14) {
        near += 1 - dist / 14;
        if (this.kind[i] === 1) nearSpiders += 1 - dist / 14;
      }
      const ground = w.groundAt(x, z);
      let vx = this.vx[i]!;
      let vz = this.vz[i]!;
      if (this.air[i]) {
        // Kastet opp i lufta: faller, og styrer ikke selv
        this.vy[i]! -= g * dt;
        this.py[i]! += this.vy[i]! * dt;
        const drag = 1 - Math.min(1, dt * 0.6);
        vx *= drag;
        vz *= drag;
        if (this.py[i]! <= ground && this.vy[i]! <= 0) {
          this.py[i] = ground;
          this.vy[i] = 0;
          this.air[i] = 0;
          vx *= 0.4;
          vz *= 0.4;
        }
      } else {
        this.py[i] = ground;
        // Mot magikeren, eller rusler rundt hvis han ligger besvimt
        let tx: number;
        let tz: number;
        if (w.playerAlive) {
          tx = (dx / dist) * s.speed;
          tz = (dz / dist) * s.speed;
        } else {
          const ph = this.phase[i]! * 0.05;
          tx = Math.cos(ph) * s.speed * 0.3;
          tz = Math.sin(ph) * s.speed * 0.3;
        }
        const k = Math.min(1, s.accel * dt);
        vx += (tx - vx) * k;
        vz += (tz - vz) * k;
      }

      // Holder avstand til de andre
      let sx = 0;
      let sz = 0;
      this.hash.query(x, z, r + 0.6, (j) => {
        if (j === i || this.slot[j]! < 0) return;
        const ox = x - this.px[j]!;
        const oz = z - this.pz[j]!;
        const min = r + this.spec(j).radius;
        const d2 = ox * ox + oz * oz;
        if (d2 >= min * min) return;
        const d = Math.sqrt(d2);
        if (d < 1e-4) {
          sx += (i & 1 ? 1 : -1) * 0.05;
          sz += (i & 2 ? 1 : -1) * 0.05;
          return;
        }
        const push = ((min - d) / d) * 0.5;
        sx += ox * push;
        sz += oz * push;
      });

      let nx = x + vx * dt + Math.max(-0.15, Math.min(0.15, sx));
      let nz = z + vz * dt + Math.max(-0.15, Math.min(0.15, sz));
      // Biter når de er inntil deg, men går ikke inn i deg
      const gap = r + SWARM_LIMITS.playerGap;
      const pdx = nx - p.x;
      const pdz = nz - p.z;
      const pd = Math.hypot(pdx, pdz);
      this.atk[i]! -= dt;
      if (pd < gap && w.playerAlive && !this.air[i] && Math.abs(this.py[i]! - p.y) < SWARM_LIMITS.biteHeight) {
        if (pd > 1e-4) {
          nx = p.x + (pdx / pd) * gap;
          nz = p.z + (pdz / pd) * gap;
        }
        if (this.atk[i]! <= 0 && this.biteT <= 0) {
          this.atk[i] = s.hitEvery;
          this.biteT = SWARM_LIMITS.biteGap;
          this.from.set(nx, this.py[i]! + s.centre, nz);
          w.hurtPlayer(s.damage * this.damageScale, this.from);
          this.sounds.bite(SWARM_KIND_LIST[this.kind[i]!]!, nx, this.py[i]!, nz);
        }
      }
      // Trær, steiner og vegger: gli langs dem
      if (!this.air[i] || this.py[i]! - ground < 1) {
        if (this.isBlocked(w, nx, nz)) {
          if (!this.isBlocked(w, nx, z)) nz = z;
          else if (!this.isBlocked(w, x, nz)) nx = x;
          else {
            // Helt fast: snu litt til siden og prøv igjen neste gang
            const turn = i & 1 ? 1 : -1;
            const ox = vx;
            vx = -vz * turn;
            vz = ox * turn;
            nx = x;
            nz = z;
          }
        }
      }
      // Skjoldet dytter dem ut
      const sh = w.shield;
      if (sh) {
        const ox = nx - sh.x;
        const oz = nz - sh.z;
        const od = Math.hypot(ox, oz);
        const min = sh.r + r;
        if (od < min && Math.abs(this.py[i]! + s.centre - sh.y) < sh.r + r) {
          const ux = od > 1e-4 ? ox / od : 1;
          const uz = od > 1e-4 ? oz / od : 0;
          nx = sh.x + ux * min;
          nz = sh.z + uz * min;
          vx = ux * 6 * s.knock;
          vz = uz * 6 * s.knock;
          this.vy[i] = 3 * s.knock;
          this.air[i] = 1;
        }
      }
      x = nx;
      z = nz;
      this.px[i] = x;
      this.pz[i] = z;
      this.vx[i] = vx;
      this.vz[i] = vz;
      if (!this.air[i]) this.py[i] = w.groundAt(x, z);
      else if (this.py[i]! < -30) this.hp[i] = 0;

      // Ser dit den går, og beina går i takt med farten
      const sp = Math.hypot(vx, vz);
      if (sp > 0.2) {
        const want = Math.atan2(vx, vz);
        let dy = want - this.yaw[i]!;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        this.yaw[i]! += dy * Math.min(1, dt * 10);
      }
      this.phase[i]! += dt * (2 + sp * 3.2);
      this.flash[i] = Math.max(0, this.flash[i]! - dt * 7);

      // Står i flammene
      if (!this.air[i] && w.burningAt(x, z)) this.damage(i, MONSTERS.burn * dt, 'fire', true);
      if (this.hp[i]! <= 0) dead.push(i);
    }
    for (const i of gone) this.release(i);
    for (const i of dead) this.kill(i);
    this.sounds.update(dt, near, near > 0 ? nearSpiders / near : 0);
    this.draw();
  }

  /** Skriver plassen og fargen til hver instans. */
  private draw(): void {
    const n = [0, 0, 0];
    const mats = this.meshes.map((m) => m.instanceMatrix.array as Float32Array);
    const cols = this.meshes.map((m) => m.instanceColor!.array as Float32Array);
    const anims = this.anims.map((a) => a.array as Float32Array);
    for (let a = 0; a < this.count; a++) {
      const i = this.active[a]!;
      const k = this.kind[i]!;
      const c = n[k]!++;
      const ph = this.phase[i]!;
      let sxz = 1;
      let sy = 1;
      let lift = 0;
      if (k === 0) {
        // Slimet hopper: strekker seg i lufta, flates ut når det lander
        const hop = Math.abs(Math.sin(ph * 0.9));
        lift = this.air[i] ? 0 : hop * 0.32;
        sy = 0.78 + hop * 0.4;
        sxz = 1.12 - hop * 0.18;
      } else if (k === 1) {
        lift = Math.abs(Math.sin(ph * 2)) * 0.025;
      } else {
        lift = Math.abs(Math.sin(ph * 1.5)) * 0.015;
      }
      const yw = this.yaw[i]!;
      const cs = Math.cos(yw);
      const sn = Math.sin(yw);
      const m = mats[k]!;
      const o = c * 16;
      m[o] = cs * sxz;
      m[o + 1] = 0;
      m[o + 2] = -sn * sxz;
      m[o + 3] = 0;
      m[o + 4] = 0;
      m[o + 5] = sy;
      m[o + 6] = 0;
      m[o + 7] = 0;
      m[o + 8] = sn * sxz;
      m[o + 9] = 0;
      m[o + 10] = cs * sxz;
      m[o + 11] = 0;
      m[o + 12] = this.px[i]!;
      m[o + 13] = this.py[i]! + lift - 0.02;
      m[o + 14] = this.pz[i]!;
      m[o + 15] = 1;
      const col = this.colors[k]![this.color[i]!]!;
      const co = c * 3;
      cols[k]![co] = col.r;
      cols[k]![co + 1] = col.g;
      cols[k]![co + 2] = col.b;
      anims[k]![c * 2] = ph;
      anims[k]![c * 2 + 1] = this.flash[i]!;
    }
    this.meshes.forEach((mesh, k) => {
      mesh.count = n[k]!;
      if (!n[k]) return;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, n[k]! * 16);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.clearUpdateRanges();
      mesh.instanceColor!.addUpdateRange(0, n[k]! * 3);
      mesh.instanceColor!.needsUpdate = true;
      const anim = this.anims[k]!;
      anim.clearUpdateRanges();
      anim.addUpdateRange(0, n[k]! * 2);
      anim.needsUpdate = true;
    });
  }

  /** Ett av hver type langt under bakken, så materialene kan bygges før spillet starter. */
  warmup(): void {
    SWARM_KIND_LIST.forEach((k, i) => this.spawn(k, i * 3, -60, 0));
    this.draw();
  }

  /** Brukes av testene: plassen til monster nummer `a` i listen. */
  positionOf(a: number, out = this.tmp): THREE.Vector3 {
    const i = this.active[a]!;
    return out.set(this.px[i]!, this.py[i]!, this.pz[i]!);
  }
}

// --- Modeller ---------------------------------------------------------------

/** Gir en del farge, om den skal ta monsterets farge (`tint`), og hvilket bein den er (0 = kropp). */
function part(geo: THREE.BufferGeometry, color: string, tint: number, leg = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  const c = new THREE.Color(color);
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(tint), 1));
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(leg), 1));
  return g;
}

function sphere(r: number, w: number, h: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, w, h);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

/** Et bein i to ledd fra kroppen og ut til bakken, på siden `side` (±1). */
function leg(
  parts: THREE.BufferGeometry[],
  side: number,
  forward: number,
  hip: THREE.Vector3,
  reach: number,
  knee: number,
  thick: number,
  color: string,
  index: number,
): void {
  const out = new THREE.Vector3(side, 0, forward).normalize();
  const kneeP = hip.clone().addScaledVector(out, reach * 0.5).setY(hip.y + knee);
  const foot = hip.clone().addScaledVector(out, reach).setY(0.02);
  for (const [a, b, t] of [[hip, kneeP, thick], [kneeP, foot, thick * 0.75]] as const) {
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(t * 0.7, t, len, 4, 1);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    g.translate(a.x, a.y, a.z);
    parts.push(part(g, color, 0, index));
  }
}

function buildGeometry(kind: SwarmKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'slimeling') {
    // En rund, blank klatt med store øyne
    parts.push(part(sphere(0.36, 9, 6, 0, 0.27, 0, 1, 0.78, 1), '#ffffff', 1));
    parts.push(part(sphere(0.2, 6, 4, -0.08, 0.42, -0.04, 1, 0.5, 1), '#ffffff', 0.55));
    for (const s of [-1, 1]) {
      parts.push(part(sphere(0.085, 6, 5, s * 0.13, 0.36, 0.26), '#ffffff', 0));
      parts.push(part(sphere(0.045, 5, 4, s * 0.13, 0.36, 0.33), '#1d1b2a', 0));
    }
    parts.push(part(sphere(0.05, 5, 3, 0, 0.24, 0.33, 1.6, 0.6, 0.6), '#3a1d2a', 0));
  } else if (kind === 'spiderling') {
    // Stor bakkropp, lite hode, åtte bein og glødende øyne
    parts.push(part(sphere(0.22, 7, 5, 0, 0.26, -0.2, 1, 0.82, 1.15), '#ffffff', 1));
    parts.push(part(sphere(0.12, 6, 4, 0, 0.32, -0.3, 0.9, 0.4, 0.9), '#ffd36e', 0.4));
    parts.push(part(sphere(0.14, 6, 4, 0, 0.22, 0.08), '#8a8a96', 1));
    for (const [s, y] of [[-1, 0.27], [1, 0.27], [-0.5, 0.31], [0.5, 0.31]] as const) {
      parts.push(part(sphere(0.03, 4, 3, s * 0.07, y, 0.2), '#ffb43a', 0));
    }
    let idx = 1;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const f = 0.7 - k * 0.47;
        leg(parts, side, f, new THREE.Vector3(side * 0.08, 0.24, 0.1 - k * 0.07), 0.42, 0.16, 0.025, '#2a2433', idx++);
      }
    }
  } else {
    // Bille: blankt, kuplet skall med en stripe, hode med horn, seks bein
    const shell = new THREE.SphereGeometry(0.5, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    shell.scale(0.82, 0.7, 1.05);
    shell.translate(0, 0.14, -0.05);
    parts.push(part(shell, '#ffffff', 1));
    const seam = new THREE.BoxGeometry(0.035, 0.05, 0.95);
    seam.translate(0, 0.49, -0.05);
    parts.push(part(seam, '#1f2230', 0));
    parts.push(part(sphere(0.2, 6, 4, 0, 0.2, 0.5, 1, 0.8, 0.9), '#2a2433', 0));
    const horn = new THREE.ConeGeometry(0.06, 0.28, 5);
    horn.rotateX(-1.1);
    horn.translate(0, 0.34, 0.68);
    parts.push(part(horn, '#e8e0cc', 0));
    for (const s of [-1, 1]) parts.push(part(sphere(0.04, 5, 3, s * 0.11, 0.27, 0.66), '#f6f2e0', 0));
    let idx = 1;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        leg(parts, side, 0.55 - k * 0.55, new THREE.Vector3(side * 0.28, 0.16, 0.25 - k * 0.25), 0.36, 0.12, 0.035, '#22202c', idx++);
      }
    }
  }
  const geo = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Vanlig lavpoly-materiale, med farge per monster, bein som går og hvitt blink når de blir truffet. */
function swarmMaterial(kind: SwarmKind): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: kind === 'slimeling' ? 0.35 : kind === 'beetle' ? 0.45 : 0.75,
    metalness: kind === 'beetle' ? 0.15 : 0,
  });
  const uLeg = { value: LEG_LIFT[kind] };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLeg = uLeg;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aTint;
        attribute float aPart;
        attribute vec2 aAnim;
        uniform float uLeg;
        varying float vFlash;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (aPart > 0.5) {
          // Hvert bein løfter seg i sin egen takt
          float t = aAnim.x * 1.7 + aPart * 2.4;
          transformed.y += max(0.0, sin(t)) * uLeg * smoothstep(0.0, 0.3, transformed.y + 0.1);
          transformed.z += cos(t) * uLeg * 0.7;
        }
        vFlash = aAnim.y;`,
      )
      .replace(
        '#include <color_vertex>',
        `vColor = vec4(1.0);
        #ifdef USE_COLOR
          vColor.rgb *= color.rgb;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aTint);
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFlash;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.93, 0.85) * vFlash * 0.9;');
  };
  mat.customProgramCacheKey = () => `swarm-${kind}`;
  return mat;
}
