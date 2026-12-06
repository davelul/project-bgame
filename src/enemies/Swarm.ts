import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SwarmSounds } from '../audio/SwarmSounds';
import type { Particles } from '../fx/Particles';
import type { Explosion } from '../magic/blast';
import type { DamageElement } from '../fx/damageMath';
import { strokeDistance } from '../magic/cutMath';
import { segmentPointDistanceSq } from '../magic/solarBeamMath';
import { pullAccel, VOID } from '../magic/voidMath';
import { FIRE_GROUND } from '../magic/fireGroundMath';
import { floatHeight, inZone } from '../magic/gravityMath';
import { nearRay } from '../magic/demonSkullMath';
import { blastDamage, inStroke, MONSTERS, type Vec3 } from './monsterMath';
import { curve, tube } from '../player/apprentice/build';
import { solidPaint } from '../world/painted/paint';
import { surface, surfaceGeometry, tint } from './spiderBoss/shapes';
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
  /** Brennende bakke etter en Fireball: skade per sekund ved (x, z), 0 der det ikke brenner. */
  fireAt?(x: number, z: number): number;
  hurtPlayer(amount: number, from: THREE.Vector3): void;
  /** Skjoldet rundt magikeren, hvis det står. */
  shield: { x: number; y: number; z: number; r: number } | null;
  /** Ekstra fartsfaktor ved (x, z), f.eks. silkesone fra The Spider's Silk (1 = vanlig). */
  slowAt?(x: number, z: number): number;
}

export interface BlastModifiers {
  /** Sjanse (0–1) for kritisk treff. */
  critChance?: number;
  /** Skadefaktor ved kritisk treff. */
  critMul?: number;
  /** Ekstra skadefaktor mot elites og bosser. */
  bossDamageMul?: number;
}

const PALETTES: Record<SwarmKind, string[]> = {
  slimeling: ['#6fd36a', '#58c7e8', '#f28fd0', '#b18cf0', '#f2c94c', '#ff9e6b'],
  // Samme fire slag som skogsedderkoppene (plomme, bark, mose, skifer), litt lysere
  spiderling: ['#6e5884', '#7c6249', '#6d8a4b', '#58688c'],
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
  /** Kalles når et monster dør. `maxHp` er livet det hadde da det kom. */
  onDeath?: (kind: SwarmKind, x: number, y: number, z: number, maxHp: number) => void;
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
  private readonly hpMax = new Float32Array(this.cap);
  private readonly phase = new Float32Array(this.cap);
  private readonly flash = new Float32Array(this.cap);
  private readonly slowT = new Float32Array(this.cap);
  /** Brenner videre så lenge (s), med så mye skade per sekund. */
  private readonly burnT = new Float32Array(this.cap);
  private readonly burnDps = new Float32Array(this.cap);
  /** Stagger: tar mer skade fra alt så lenge (s). */
  private readonly staggerT = new Float32Array(this.cap);
  /** Truffet av en kule i bane (Arcane Orbs): kan ikke treffes igjen av dem før denne er 0 (s). */
  private readonly touchT = new Float32Array(this.cap);
  /** Holdt fast av røtter (Root Spikes): står stille så lenge (s). */
  private readonly rootT = new Float32Array(this.cap);
  private readonly touched: number[] = [];
  /** Skadefaktoren mens et monster er i Stagger (settes av smellet som ga den). */
  private staggerMul = 1;
  /** Et monster som brenner slipper en glo (kalles av og til, for effekten). */
  onBurning?: (x: number, y: number, z: number) => void;
  private readonly atk = new Float32Array(this.cap);
  private readonly yaw = new Float32Array(this.cap);
  private readonly color = new Uint8Array(this.cap);
  private readonly air = new Uint8Array(this.cap);
  /** Gravity Crush: 0 = på bakken, 1 = svever vektløst, 2 = smelles i bakken. */
  private readonly floatS = new Uint8Array(this.cap);
  private readonly floatAge = new Float32Array(this.cap);
  private readonly floatSeed = new Float32Array(this.cap);
  private readonly floatGround = new Float32Array(this.cap);
  private readonly slamV = new Float32Array(this.cap);
  /** Søyla de svever i: midten, radiusen og høyden (m). */
  private floatZone = { x: 0, z: 0, r: 1, h: 4 };
  private crushDamage = 0;
  private crushMods: BlastModifiers | undefined;
  /** Gravity Crush: et monster ble smelt i bakken på (x, y, z). `died` = det ble knust. */
  onCrushed?: (kind: SwarmKind, x: number, y: number, z: number, color: THREE.Color, size: number, died: boolean) => void;
  /** Hvor stor hver er (bare utseendet: noen er små, noen store). */
  private readonly size = new Float32Array(this.cap).fill(1);
  /** De som nettopp døde: de blir liggende et øyeblikk (slimet klaskes flatt, edderkopper velter på ryggen). */
  private readonly corpses: { kind: number; x: number; y: number; z: number; yaw: number; color: number; size: number; phase: number; t: number }[] = [];
  private readonly outlines: THREE.InstancedMesh[] = [];
  /** De som er kløyvd av Dimensjonskuttet: to halvdeler hver, som faller fra hverandre. */
  private readonly halves: Half[] = [];
  private readonly halfMeshes: THREE.InstancedMesh[] = [];
  private readonly halfAnims: THREE.InstancedBufferAttribute[] = [];
  private readonly halfCuts: THREE.InstancedBufferAttribute[] = [];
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
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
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
      // Mørk kontur: samme form og samme plasser, tegnet vrengt og litt større
      const outline = new THREE.InstancedMesh(geo, swarmOutline(k), this.cap);
      outline.instanceMatrix = mesh.instanceMatrix;
      outline.count = 0;
      outline.frustumCulled = false;
      outline.name = `swarm-${k}-outline`;
      this.outlines[ki] = outline;
      this.group.add(outline);
      // Halvdelene av de som kløyves: samme form, men hver instans har sitt eget kuttplan
      const hg = new THREE.BufferGeometry();
      for (const name of Object.keys(geo.attributes)) if (name !== 'aAnim') hg.setAttribute(name, geo.getAttribute(name));
      hg.setIndex(geo.getIndex());
      const hAnim = new THREE.InstancedBufferAttribute(new Float32Array(HALF_CAP * 3), 3).setUsage(THREE.DynamicDrawUsage);
      const hCut = new THREE.InstancedBufferAttribute(new Float32Array(HALF_CAP * 4), 4).setUsage(THREE.DynamicDrawUsage);
      hg.setAttribute('aAnim', hAnim);
      hg.setAttribute('aCut', hCut);
      const hm = new THREE.InstancedMesh(hg, swarmHalfMaterial(k), HALF_CAP);
      hm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      hm.setColorAt(0, new THREE.Color());
      hm.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      hm.count = 0;
      hm.frustumCulled = false;
      hm.name = `swarm-${k}-halves`;
      this.halfMeshes[ki] = hm;
      this.halfAnims[ki] = hAnim;
      this.halfCuts[ki] = hCut;
      this.group.add(hm);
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
    this.hpMax[i] = this.hp[i]!;
    this.phase[i] = rng() * 100;
    this.flash[i] = 0;
    this.slowT[i] = 0;
    this.burnT[i] = 0;
    this.burnDps[i] = 0;
    this.staggerT[i] = 0;
    this.touchT[i] = 0;
    this.rootT[i] = 0;
    this.atk[i] = rng() * SWARM[kind].hitEvery;
    this.yaw[i] = rng() * Math.PI * 2;
    this.color[i] = Math.floor(rng() * PALETTES[kind].length);
    this.air[i] = 0;
    this.floatS[i] = 0;
    this.size[i] = SIZES[kind][0] + rng() * (SIZES[kind][1] - SIZES[kind][0]);
    this.slot[i] = this.count;
    this.active[this.count++] = i;
    return true;
  }

  /** Fjerner alle (ny runde, eller sandkasse). */
  clear(): void {
    while (this.count) this.release(this.active[this.count - 1]!);
    this.defeated = 0;
    this.corpses.length = 0;
    this.halves.length = 0;
    for (const m of this.halfMeshes) m.count = 0;
    for (const m of this.meshes) m.count = 0;
    for (const m of this.outlines) m.count = 0;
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

  /** `push`: kløyvd av Dimensjonskuttet, og trykket kaster halvdelene den veien (m/s). */
  private kill(i: number, push?: Vec3): void {
    if (this.slot[i]! < 0) return;
    const kind = SWARM_KIND_LIST[this.kind[i]!]!;
    const x = this.px[i]!;
    const y = this.centreY(i);
    const z = this.pz[i]!;
    this.defeated++;
    const sliced = !!push && this.halves.length + 2 <= HALF_CAP;
    this.deathFx(kind, i, x, y, z, sliced);
    if (sliced) this.slice(i, x, y, z, push!);
    else if (this.corpses.length >= MAX_CORPSES) this.corpses.shift();
    if (!sliced) this.corpses.push({ kind: this.kind[i]!, x, y: this.py[i]!, z, yaw: this.yaw[i]!, color: this.color[i]!, size: this.size[i]!, phase: this.phase[i]!, t: 0 });
    this.sounds.die(kind, x, y, z);
    this.release(i);
    this.onDeath?.(kind, x, y, z, this.hpMax[i]!);
  }

  /** Kløyver monster `i` i to halvdeler som faller fra hverandre. Planet går en tilfeldig vei. */
  private slice(i: number, x: number, y: number, z: number, push: Vec3): void {
    let nx = Math.random() * 2 - 1;
    let ny = Math.random() * 1.6 - 0.8;
    let nz = Math.random() * 2 - 1;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    // Planet i verden: kroppen er snudd `yaw` rundt y
    const cs = Math.cos(this.yaw[i]!);
    const sn = Math.sin(this.yaw[i]!);
    const wx = cs * nx + sn * nz;
    const wz = -sn * nx + cs * nz;
    const k = 0.6 + Math.random() * 0.8;
    for (const sign of [1, -1]) {
      const sep = (1.6 + Math.random() * 1.6) * sign;
      const q = new THREE.Quaternion().setFromAxisAngle(_up, this.yaw[i]!);
      const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      this.halves.push({ kind: this.kind[i]!, x, y, z, vx: wx * sep + push.x * k, vy: ny * sep + push.y * k + 2 + Math.random() * 3, vz: wz * sep + push.z * k, q, axis, spin: (2 + Math.random() * 6) * sign, nx: nx * sign, ny: ny * sign, nz: nz * sign, color: this.color[i]!, size: this.size[i]!, phase: this.phase[i]!, t: 0, landed: false });
    }
  }

  private deathFx(kind: SwarmKind, i: number, x: number, y: number, z: number, sliced = false): void {
    const n = Math.min(this.fxLeft, (kind === 'beetle' ? 12 : kind === 'slimeling' ? 9 : 7) + (sliced ? 5 : 0));
    if (n <= 0) return;
    this.fxLeft -= n;
    const base = this.colors[this.kind[i]!]![this.color[i]!]!;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.5 + Math.random() * 3;
      const dark = kind !== 'slimeling' && k % 3 === 0;
      // Kløyvd: edderkopper og biller spruter blod
      const blood = sliced && kind !== 'slimeling' && k % 3 !== 0;
      this.goo.spawn({
        x, y, z,
        vx: Math.cos(a) * s,
        vy: 2 + Math.random() * 4,
        vz: Math.sin(a) * s,
        color: blood ? new THREE.Color(k % 2 ? '#a81c28' : '#6e101a') : dark ? new THREE.Color('#2a2433') : base.clone().multiplyScalar(0.75 + Math.random() * 0.45),
        life: 0.45 + Math.random() * 0.5,
        size: 0.08 + Math.random() * 0.1 + (kind === 'beetle' ? 0.05 : kind === 'slimeling' ? 0.07 : 0),
        gravity: 14,
      });
    }
  }

  private damage(i: number, amount: number, element: DamageElement = 'physical', dot = false): void {
    if (amount <= 0) return;
    // Stagger: alt gjør mer skade en liten stund etter et Force Blast
    if (this.staggerT[i]! > 0) amount *= this.staggerMul;
    this.onDamaged?.(this.px[i]!, this.centreY(i) + this.spec(i).radius, this.pz[i]!, Math.min(amount, Math.max(0, this.hp[i]!)), element, dot ? i : -1);
    this.hp[i]! -= amount;
    // Brann og annen skade over tid blinker ikke hvitt (monsteret gløder i stedet)
    if (!dot) this.flash[i] = 1;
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
  blast(point: THREE.Vector3, e: Explosion, mods?: BlastModifiers): void {
    const hit: number[] = [];
    this.hash.query(point.x, point.z, e.radius + 1, (i) => {
      if (this.slot[i]! >= 0) hit.push(i);
    });
    const critChance = mods?.critChance ?? 0;
    const critMul = mods?.critMul ?? 1.75;
    for (const i of hit) {
      const s = this.spec(i);
      const cy = this.centreY(i);
      const dx = this.px[i]! - point.x;
      const dy = cy - point.y;
      const dz = this.pz[i]! - point.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > e.radius + s.radius) continue;
      let dmg = blastDamage(d, e.radius, e.damage, s.radius);
      const isCrit = dmg > 0 && critChance > 0 && Math.random() < critChance;
      if (isCrit) dmg *= critMul;
      this.damage(i, dmg, isCrit ? 'crit' : e.element);
      const k = Math.max(0, 1 - d / e.radius) * e.strength * s.knock;
      const h = Math.hypot(dx, dz) || 1;
      this.vx[i]! += (dx / h) * k;
      this.vz[i]! += (dz / h) * k;
      this.vy[i] = Math.max(this.vy[i]!, k * (0.35 + e.lift * 0.3));
      this.air[i] = 1;
      // Satt etter skaden, så smellet selv ikke får bonusen
      if (e.stagger) this.staggerT[i] = Math.max(this.staggerT[i]!, e.stagger.seconds);
    }
    if (e.stagger) this.staggerMul = 1 + e.stagger.bonus;
    for (const i of hit) if (this.hp[i]! <= 0) this.kill(i);
  }

  /** Solstråle: skader og dytter alle sverm-monstre som strålen (`from → to`) skjærer gjennom. */
  beam(from: THREE.Vector3, to: THREE.Vector3, radius: number, damage: number, push: number, mods?: BlastModifiers): number {
    const mx = (from.x + to.x) * 0.5;
    const mz = (from.z + to.z) * 0.5;
    const dxB = to.x - from.x;
    const dzB = to.z - from.z;
    const hLen = Math.hypot(dxB, dzB) || 1;
    const dirX = dxB / hLen;
    const dirZ = dzB / hLen;
    const queryR = hLen * 0.5 + radius + 1.2;
    const hit: number[] = [];
    this.hash.query(mx, mz, queryR, (i) => {
      if (this.slot[i]! >= 0) hit.push(i);
    });
    const critChance = mods?.critChance ?? 0;
    const critMul = mods?.critMul ?? 1.75;
    let struck = 0;
    for (const i of hit) {
      const s = this.spec(i);
      const cy = this.centreY(i);
      const reach = radius + s.radius;
      const seg = segmentPointDistanceSq(this.px[i]!, cy, this.pz[i]!, from.x, from.y, from.z, to.x, to.y, to.z);
      if (seg.distSq > reach * reach) continue;
      let dmg = damage;
      const isCrit = dmg > 0 && critChance > 0 && Math.random() < critChance;
      if (isCrit) dmg *= critMul;
      this.damage(i, dmg, isCrit ? 'crit' : 'solar');
      const k = push * s.knock;
      this.vx[i]! += dirX * k;
      this.vz[i]! += dirZ * k;
      struck++;
    }
    for (const i of hit) if (this.hp[i]! <= 0) this.kill(i);
    return struck;
  }

  /** Bremser alle sverm-monstre innenfor `radius` meter fra (`x`, `z`) i `seconds` sekunder. */
  slowInRadius(x: number, z: number, radius: number, seconds: number): void {
    const r2 = radius * radius;
    this.hash.query(x, z, radius + 1, (i) => {
      if (this.slot[i]! < 0) return;
      const dx = this.px[i]! - x;
      const dz = this.pz[i]! - z;
      if (dx * dx + dz * dz <= r2) this.slowT[i] = Math.max(this.slowT[i]!, seconds);
    });
  }

  /**
   * Noe lite som streifer monstrene (en kule i bane): alle innenfor `radius`
   * tar `damage` (lik skade, ikke svakere utover), dyttes litt i retningen
   * (`pushX`, `pushZ`), og kan ikke streifes igjen før det har gått `gap`
   * sekunder. Returnerer hvor mange som ble truffet.
   */
  touch(x: number, y: number, z: number, radius: number, damage: number, gap: number, pushX: number, pushZ: number, element: DamageElement, mods?: BlastModifiers): number {
    const critChance = mods?.critChance ?? 0;
    const critMul = mods?.critMul ?? 1.75;
    const hit = this.touched;
    hit.length = 0;
    this.hash.query(x, z, radius + 1.5, (i) => {
      if (this.slot[i]! < 0 || this.touchT[i]! > 0) return;
      const s = this.spec(i);
      const reach = radius + s.radius;
      const dx = this.px[i]! - x;
      const dz = this.pz[i]! - z;
      if (dx * dx + dz * dz > reach * reach || Math.abs(this.centreY(i) - y) > reach + 0.6) return;
      hit.push(i);
    });
    for (const i of hit) {
      const isCrit = critChance > 0 && Math.random() < critChance;
      this.damage(i, isCrit ? damage * critMul : damage, isCrit ? 'crit' : element);
      this.touchT[i] = gap;
      const k = this.spec(i).knock;
      this.vx[i]! += pushX * k;
      this.vz[i]! += pushZ * k;
    }
    for (const i of hit) if (this.hp[i]! <= 0) this.kill(i);
    return hit.length;
  }

  /**
   * Lyn som velger mål: legger alle sverm-monstre innenfor `radius` meter fra
   * (`x`, `z`) bakerst i `pts` (x, z og størrelse for hvert) og numrene deres i
   * `ids`.
   */
  gather(x: number, z: number, radius: number, pts: number[], ids: number[]): void {
    const r2 = radius * radius;
    this.hash.query(x, z, radius + 1, (i) => {
      if (this.slot[i]! < 0) return;
      const dx = this.px[i]! - x;
      const dz = this.pz[i]! - z;
      if (dx * dx + dz * dz > r2) return;
      pts.push(this.px[i]!, this.pz[i]!, this.spec(i).radius);
      ids.push(i);
    });
  }

  /**
   * Ett enkelt treff (et lyn) på monster nummer `i`. Lynet kommer fra
   * (`fromX`, `fromZ`) og dytter monsteret `knock` m/s bort derfra. Skriver
   * midten og størrelsen i `at` og svarer true. Er monsteret borte i
   * mellomtiden (eller lenger unna enn `maxDist` meter), skjer ingenting og
   * svaret er false.
   */
  strike(i: number, fromX: number, fromZ: number, maxDist: number, damage: number, knock: number, element: DamageElement, at: { x: number; y: number; z: number; w: number }, mods?: BlastModifiers): boolean {
    if (this.slot[i]! < 0) return false;
    const dx = this.px[i]! - fromX;
    const dz = this.pz[i]! - fromZ;
    const d = Math.hypot(dx, dz);
    if (d > maxDist) return false;
    const s = this.spec(i);
    at.x = this.px[i]!;
    at.y = this.centreY(i);
    at.z = this.pz[i]!;
    at.w = s.radius;
    const isCrit = (mods?.critChance ?? 0) > 0 && Math.random() < mods!.critChance!;
    this.damage(i, isCrit ? damage * (mods?.critMul ?? 1.75) : damage, isCrit ? 'crit' : element);
    if (d > 0.001) {
      this.vx[i]! += (dx / d) * knock * s.knock;
      this.vz[i]! += (dz / d) * knock * s.knock;
    }
    if (this.hp[i]! <= 0) this.kill(i);
    return true;
  }

  /**
   * Røtter som bryter opp (Root Spikes): alle innenfor `radius` meter fra
   * (`x`, `z`) (målt til kanten av monsteret) tar `damage` (lik skade, ikke
   * svakere utover) og holdes fast i `root` sekunder. Svarer med hvor mange
   * som ble truffet.
   */
  spikes(x: number, z: number, radius: number, damage: number, root: number, element: DamageElement, mods?: BlastModifiers): number {
    const critChance = mods?.critChance ?? 0;
    const critMul = mods?.critMul ?? 1.75;
    const hit = this.touched;
    hit.length = 0;
    this.hash.query(x, z, radius + 1.5, (i) => {
      if (this.slot[i]! < 0) return;
      const reach = radius + this.spec(i).radius;
      const dx = this.px[i]! - x;
      const dz = this.pz[i]! - z;
      if (dx * dx + dz * dz <= reach * reach) hit.push(i);
    });
    for (const i of hit) {
      const isCrit = critChance > 0 && Math.random() < critChance;
      this.damage(i, isCrit ? damage * critMul : damage, isCrit ? 'crit' : element);
      this.rootT[i] = Math.max(this.rootT[i]!, root);
    }
    for (const i of hit) if (this.hp[i]! <= 0) this.kill(i);
    return hit.length;
  }

  /**
   * Demon Skull peker ut et offer: sverm-monsteret som ligger nærmest
   * siktelinja fra `pos` langs `dir` (høyst `max` meter ut, og høyst `slack`
   * meter fra linja, målt til kanten av monsteret). Svarer med nummeret, eller
   * −1. `out.along` og `out.off` er hvor langt ut og hvor langt til siden det
   * ligger.
   */
  pick(pos: Vec3, dir: Vec3, max: number, slack: number, out: { along: number; off: number }): number {
    let best = -1;
    let bestScore = Infinity;
    const mx = pos.x + dir.x * max * 0.5;
    const mz = pos.z + dir.z * max * 0.5;
    const near = { along: 0, off: 0 };
    this.hash.query(mx, mz, max * 0.5 + slack + 1, (i) => {
      if (this.slot[i]! < 0) return;
      const r = this.spec(i).radius * this.size[i]!;
      if (!nearRay(pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, max, this.px[i]!, this.centreY(i), this.pz[i]!, near)) return;
      const off = Math.max(0, near.off - r);
      if (off > slack) return;
      // Det som ligger nærmest linja vinner; ellers det som er nærmest deg
      const score = near.along + off * 8;
      if (score >= bestScore) return;
      best = i;
      bestScore = score;
      out.along = near.along;
      out.off = off;
    });
    return best;
  }

  /** Der sverm-monster nummer `i` er nå (midten i `at`, størrelsen i `at.w`). False om det er borte. */
  where(i: number, at: { x: number; y: number; z: number; w: number }): boolean {
    if (i < 0 || this.slot[i]! < 0) return false;
    at.x = this.px[i]!;
    at.y = this.centreY(i);
    at.z = this.pz[i]!;
    at.w = this.spec(i).radius * this.size[i]!;
    return true;
  }

  /** Hva slags sverm-monster nummer `i` er. */
  kindOf(i: number): SwarmKind {
    return SWARM_KIND_LIST[this.kind[i]!]!;
  }

  /** Holder sverm-monster nummer `i` fast i `seconds` sekunder (offeret til Demon Skull). */
  hold(i: number, seconds: number): void {
    if (i >= 0 && this.slot[i]! >= 0) this.rootT[i] = Math.max(this.rootT[i]!, seconds);
  }

  /**
   * Demon Skull ofrer sverm-monster nummer `i`: det brenner opp uten å legge
   * igjen noe (asken tegnes av formelen). Teller som slått, og gir erfaring
   * som ellers. False om det allerede er borte.
   */
  sacrifice(i: number): boolean {
    if (i < 0 || this.slot[i]! < 0) return false;
    const kind = SWARM_KIND_LIST[this.kind[i]!]!;
    const x = this.px[i]!;
    const y = this.centreY(i);
    const z = this.pz[i]!;
    const maxHp = this.hpMax[i]!;
    this.defeated++;
    this.release(i);
    this.onDeath?.(kind, x, y, z, maxHp);
    return true;
  }

  /** Hvor mange sverm-monstre som er innenfor `radius` meter fra (`x`, `z`). */
  countNear(x: number, z: number, radius: number): number {
    let n = 0;
    const r2 = radius * radius;
    this.hash.query(x, z, radius + 1, (i) => {
      if (this.slot[i]! < 0) return;
      const dx = this.px[i]! - x;
      const dz = this.pz[i]! - z;
      if (dx * dx + dz * dz <= r2) n++;
    });
    return n;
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

  /**
   * Dimensjonskuttet: alle innenfor `aoe` meter fra kuttflaten kløyves i to,
   * og trykket (`push`, m/s) kaster halvdelene ut til sin side. Gir hvor de var.
   */
  cleave(eye: Vec3, a: Vec3, b: Vec3, reach: number, aoe: number, push = 5): Vec3[] {
    const out: Vec3[] = [];
    const p = { x: 0, y: 0, z: 0 };
    const d = { dist: 0, side: 1 };
    const n = this.tmp.set(a.x, a.y, a.z).cross(this.from.set(b.x, b.y, b.z)).normalize();
    const v = { x: 0, y: 0, z: 0 };
    for (let k = this.count - 1; k >= 0; k--) {
      const i = this.active[k]!;
      p.x = this.px[i]!;
      p.y = this.centreY(i);
      p.z = this.pz[i]!;
      if (strokeDistance(eye, a, b, reach, p, d).dist - this.spec(i).radius > aoe) continue;
      out.push({ ...p });
      this.damage(i, this.hp[i]!);
      v.x = n.x * d.side * push;
      v.y = n.y * d.side * push;
      v.z = n.z * d.side * push;
      this.kill(i, v);
    }
    return out;
  }

  /** Eclipse: alle innenfor `r` meter fra (`x`, `z`) dør. Gir hvor de var. */
  eclipse(x: number, z: number, r: number): Vec3[] {
    const out: Vec3[] = [];
    for (let k = this.count - 1; k >= 0; k--) {
      const i = this.active[k]!;
      if (Math.hypot(this.px[i]! - x, this.pz[i]! - z) > r) continue;
      out.push({ x: this.px[i]!, y: this.centreY(i), z: this.pz[i]! });
      this.damage(i, this.hp[i]!);
      this.kill(i);
    }
    return out;
  }

  /**
   * Gravity Crush: alle innenfor `radius` fra (`x`, `z`) mister vekten og
   * stiger `height` m til værs. Kan kalles hver frame mens søyla står, så de
   * som går inn i den også løftes. Gir hvor mange som ble løftet nå.
   */
  levitate(x: number, z: number, radius: number, height: number): number {
    this.floatZone = { x, z, r: radius, h: height };
    let n = 0;
    this.hash.query(x, z, radius + 0.6, (i) => {
      if (this.slot[i]! < 0 || this.floatS[i]) return;
      if (!inZone(this.px[i]! - x, this.pz[i]! - z, radius)) return;
      this.floatS[i] = 1;
      this.floatAge[i] = 0;
      this.floatSeed[i] = Math.random();
      this.floatGround[i] = this.py[i]!;
      this.air[i] = 1;
      this.vx[i] = this.vy[i] = this.vz[i] = 0;
      n++;
    });
    return n;
  }

  /**
   * Tyngdekraften smeller tilbake: alle som svever, styrter rett ned og er
   * nede etter `fall` sekunder. Skaden tas idet de treffer bakken.
   */
  slam(fall: number, damage: number, mods?: BlastModifiers): void {
    this.crushDamage = damage;
    this.crushMods = mods;
    for (let a = 0; a < this.count; a++) {
      const i = this.active[a]!;
      if (this.floatS[i] !== 1) continue;
      this.floatS[i] = 2;
      this.slamV[i] = Math.max(18, (this.py[i]! - this.floatGround[i]!) / Math.max(fall, 0.02));
    }
  }

  /** Ett steg for et monster som svever eller smelles ned. Gir true når det traff bakken. */
  private drift(i: number, dt: number, ground: number): boolean {
    this.floatAge[i]! += dt;
    this.phase[i]! += dt * 7;
    this.flash[i] = Math.max(0, this.flash[i]! - dt * 7);
    if (this.floatS[i] === 1) {
      const zn = this.floatZone;
      const seed = this.floatSeed[i]!;
      const want = this.floatGround[i]! + floatHeight(this.floatAge[i]!, zn.h, seed);
      this.py[i]! += (want - this.py[i]!) * (1 - Math.exp(-dt * 6));
      // Driver sakte rundt i søyla, uten å forlate den
      const dx = this.px[i]! - zn.x;
      const dz = this.pz[i]! - zn.z;
      const d = Math.hypot(dx, dz) || 1e-4;
      const turn = (seed < 0.5 ? -1 : 1) * 0.4 * dt;
      const inward = Math.max(0, d - (zn.r - 0.5)) * 2.5 * dt;
      this.px[i]! += (-dz / d) * turn - (dx / d) * inward;
      this.pz[i]! += (dx / d) * turn - (dz / d) * inward;
      return false;
    }
    this.py[i]! -= this.slamV[i]! * dt;
    if (this.py[i]! > ground) return false;
    this.py[i] = ground;
    this.floatS[i] = 0;
    this.air[i] = 0;
    return true;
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
    const fire = !!w.fireAt;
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
      if (this.floatS[i]) {
        // Vektløs: verken går, biter eller brenner, bare svever til smellet
        if (this.drift(i, dt, ground)) {
          const mods = this.crushMods;
          const crit = !!mods?.critChance && Math.random() < mods.critChance;
          this.damage(i, this.crushDamage * (crit ? mods?.critMul ?? 1.75 : 1), crit ? 'crit' : 'void');
          const died = this.hp[i]! <= 0;
          this.onCrushed?.(SWARM_KIND_LIST[this.kind[i]!]!, x, ground, z, this.colors[this.kind[i]!]![this.color[i]!]!, this.size[i]!, died);
        }
        if (this.hp[i]! <= 0) dead.push(i);
        continue;
      }
      let vx = this.vx[i]!;
      let vz = this.vz[i]!;
      if (this.slowT[i]! > 0) this.slowT[i] = Math.max(0, this.slowT[i]! - dt);
      if (this.staggerT[i]! > 0) this.staggerT[i] = Math.max(0, this.staggerT[i]! - dt);
      if (this.touchT[i]! > 0) this.touchT[i] = Math.max(0, this.touchT[i]! - dt);
      const rooted = this.rootT[i]! > 0;
      if (rooted) this.rootT[i] = Math.max(0, this.rootT[i]! - dt);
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
        const slow = (this.slowT[i]! > 0 ? 0.55 : 1) * (w.slowAt?.(x, z) ?? 1);
        const spd = s.speed * slow;
        let tx: number;
        let tz: number;
        if (w.playerAlive) {
          tx = (dx / dist) * spd;
          tz = (dz / dist) * spd;
        } else {
          const ph = this.phase[i]! * 0.05;
          tx = Math.cos(ph) * spd * 0.3;
          tz = Math.sin(ph) * spd * 0.3;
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

      // Holdt fast av røtter: står helt stille på bakken (men kan fortsatt bite den som står inntil)
      if (rooted && !this.air[i]) {
        vx = 0;
        vz = 0;
        sx = 0;
        sz = 0;
      }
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
      // Brennende bakke: tar fyr, og brenner litt videre etter at den har kommet seg ut
      if (fire && !this.air[i]) {
        const dps = w.fireAt!(x, z);
        if (dps > 0) {
          this.burnT[i] = FIRE_GROUND.linger;
          this.burnDps[i] = dps;
        }
      }
      if (this.burnT[i]! > 0) {
        this.burnT[i] = Math.max(0, this.burnT[i]! - dt);
        this.damage(i, this.burnDps[i]! * dt, 'fire', true);
        if (this.onBurning && Math.random() < dt * 5) this.onBurning(x, this.centreY(i), z);
      }
      if (this.hp[i]! <= 0) dead.push(i);
    }
    for (const i of gone) this.release(i);
    for (const i of dead) this.kill(i);
    this.sounds.update(dt, near, near > 0 ? nearSpiders / near : 0);
    for (let c = this.corpses.length - 1; c >= 0; c--) {
      const body = this.corpses[c]!;
      body.t += dt;
      if (body.t > CORPSE_LIFE[body.kind]!) this.corpses.splice(c, 1);
    }
    for (let c = this.halves.length - 1; c >= 0; c--) {
      const h = this.halves[c]!;
      h.t += dt;
      if (h.t > HALF_LIFE) {
        this.halves.splice(c, 1);
        continue;
      }
      if (h.landed && h.spin === 0) continue;
      h.vy -= 16 * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.z += h.vz * dt;
      if (h.spin !== 0) h.q.premultiply(_q.setFromAxisAngle(h.axis, h.spin * dt));
      const floor = w.groundAt(h.x, h.z) + BODY_HEIGHT[h.kind]! * 0.3 * h.size;
      if (h.y < floor && h.vy < 0) {
        h.y = floor;
        const hard = -h.vy;
        h.vy = hard > 3 ? hard * 0.25 : 0;
        h.vx *= 0.4;
        h.vz *= 0.4;
        h.spin = hard > 3 ? h.spin * 0.3 : 0;
        h.landed = true;
        if (hard <= 3) h.vx = h.vz = 0;
      }
    }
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
        // Slimet hopper tungt: synker sammen, skyter opp, og klaskes flatt når det lander
        const hop = slimeHop((ph * 0.9) / Math.PI);
        lift = this.air[i] ? 0 : hop.lift;
        sy = this.air[i] ? 1.15 : hop.sy;
        sxz = 1 / Math.sqrt(sy);
      } else if (k === 1) {
        lift = Math.abs(Math.sin(ph * 1.7)) * 0.03;
      } else {
        lift = Math.abs(Math.sin(ph * 1.7)) * 0.02;
      }
      const sz = this.size[i]!;
      sxz *= sz;
      sy *= sz;
      if (this.floatS[i]) {
        // Vektløs: tumler rundt midten av kroppen, og slimet strekkes til en dråpe
        const seed = this.floatSeed[i]!;
        const age = this.floatAge[i]!;
        const slam = this.floatS[i] === 2;
        if (k === 0) {
          const st = slam ? 1.7 : 1.22 + 0.14 * Math.sin(age * 5 + seed * 30);
          sy = sz * st;
          sxz = sz / Math.sqrt(st);
        }
        const mid = BODY_HEIGHT[k]! * 0.5 * sz;
        const tumble = Math.min(age, 4) * (0.9 + seed * 1.8) * (slam ? 0.4 : 1);
        _q.setFromAxisAngle(_p.set(Math.cos(seed * 39.7), 0.25, Math.sin(seed * 39.7)).normalize(), tumble);
        _q.multiply(_q2.setFromAxisAngle(_up, this.yaw[i]!));
        _m.compose(_p.set(this.px[i]!, this.py[i]! + mid, this.pz[i]!), _q, _s.set(sxz, sy, sxz));
        _m.multiply(_t.makeTranslation(0, -mid / sy, 0));
        _m.toArray(mats[k]!, c * 16);
        const col = this.colors[k]![this.color[i]!]!;
        cols[k]![c * 3] = col.r;
        cols[k]![c * 3 + 1] = col.g;
        cols[k]![c * 3 + 2] = col.b;
        anims[k]![c * 3] = ph;
        anims[k]![c * 3 + 1] = Math.min(0.999, this.flash[i]!) + (this.staggerT[i]! > 0 ? 4 : 0);
        anims[k]![c * 3 + 2] = 0;
        continue;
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
      anims[k]![c * 3] = ph;
      // Blinket (0–1), pluss 2 hvis den brenner og 4 hvis den er i Stagger (pakkes ut i tegningen)
      anims[k]![c * 3 + 1] = Math.min(0.999, this.flash[i]!) + (this.burnT[i]! > 0 ? 2 : 0) + (this.staggerT[i]! > 0 ? 4 : 0);
      anims[k]![c * 3 + 2] = 0;
    }
    // De døde: slimet klaskes ut til en dam, de andre velter over på ryggen og krøller beina
    for (const body of this.corpses) {
      const k = body.kind;
      if (n[k]! >= this.cap) continue;
      const c = n[k]!++;
      const life = CORPSE_LIFE[k]!;
      const t = body.t;
      const fade = 1 - smooth(life - 0.35, life, t);
      let sx = body.size;
      let sy = body.size;
      let roll = 0;
      let lift = 0;
      let curl = 0;
      if (k === 0) {
        const splat = smooth(0, 0.14, t);
        // Et lite sprett i dammen før den synker bort
        const ring = Math.sin(Math.min(1, t / 0.5) * Math.PI * 3) * (1 - Math.min(1, t / 0.5)) * 0.08;
        sy *= (1 - splat * 0.86 + ring) * fade;
        sx *= (1 + splat * 0.9 - ring) * (0.4 + 0.6 * fade);
      } else {
        const flip = smooth(0, 0.32, t);
        roll = flip * Math.PI;
        lift = Math.sin(Math.min(1, t / 0.4) * Math.PI) * 0.4 * body.size + (1 - Math.cos(roll)) * 0.5 * BODY_HEIGHT[k]! * body.size;
        curl = smooth(0.15, 0.6, t);
        sx *= fade;
        sy *= fade;
      }
      const cs = Math.cos(body.yaw);
      const sn = Math.sin(body.yaw);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const m = mats[k]!;
      const o = c * 16;
      m[o] = cr * cs * sx;
      m[o + 1] = sr * sx;
      m[o + 2] = -cr * sn * sx;
      m[o + 3] = 0;
      m[o + 4] = -sr * cs * sy;
      m[o + 5] = cr * sy;
      m[o + 6] = sr * sn * sy;
      m[o + 7] = 0;
      m[o + 8] = sn * sx;
      m[o + 9] = 0;
      m[o + 10] = cs * sx;
      m[o + 11] = 0;
      m[o + 12] = body.x;
      m[o + 13] = body.y + lift - 0.02;
      m[o + 14] = body.z;
      m[o + 15] = 1;
      const col = this.colors[k]![body.color]!;
      const co = c * 3;
      cols[k]![co] = col.r;
      cols[k]![co + 1] = col.g;
      cols[k]![co + 2] = col.b;
      // Beina spreller litt mens den velter
      anims[k]![c * 3] = body.phase + Math.min(t, 0.5) * 9;
      anims[k]![c * 3 + 1] = Math.max(0, 1 - t * 5);
      anims[k]![c * 3 + 2] = curl;
    }
    // De kløyvde: hver halvdel snurrer om midten av kroppen, med sitt eget kuttplan
    const hn = [0, 0, 0];
    for (const h of this.halves) {
      const k = h.kind;
      const c = hn[k]!++;
      const mid = BODY_HEIGHT[k]! * 0.5;
      const sz = h.size * (1 - smooth(HALF_LIFE - 0.4, HALF_LIFE, h.t));
      _m.compose(_p.set(h.x, h.y, h.z), h.q, _s.setScalar(sz));
      // Kroppen står med føttene i origo: flytt midten dit først
      _m.multiply(_t.makeTranslation(0, -mid, 0));
      _m.toArray(this.halfMeshes[k]!.instanceMatrix.array, c * 16);
      this.halfMeshes[k]!.setColorAt(c, this.colors[k]![h.color]!);
      const cut = this.halfCuts[k]!.array as Float32Array;
      cut[c * 4] = h.nx;
      cut[c * 4 + 1] = h.ny;
      cut[c * 4 + 2] = h.nz;
      cut[c * 4 + 3] = -h.ny * mid;
      const an = this.halfAnims[k]!.array as Float32Array;
      an[c * 3] = h.phase;
      an[c * 3 + 1] = Math.max(0, 1 - h.t * 6);
      an[c * 3 + 2] = Math.min(1, h.t * 2);
    }
    this.halfMeshes.forEach((mesh, k) => {
      const hc = hn[k]!;
      mesh.count = hc;
      if (!hc) return;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, hc * 16);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.clearUpdateRanges();
      mesh.instanceColor!.addUpdateRange(0, hc * 3);
      mesh.instanceColor!.needsUpdate = true;
      const ha = this.halfAnims[k]!;
      ha.clearUpdateRanges();
      ha.addUpdateRange(0, hc * 3);
      ha.needsUpdate = true;
      const hcut = this.halfCuts[k]!;
      hcut.clearUpdateRanges();
      hcut.addUpdateRange(0, hc * 4);
      hcut.needsUpdate = true;
    });
    this.meshes.forEach((mesh, k) => {
      mesh.count = n[k]!;
      this.outlines[k]!.count = n[k]!;
      if (!n[k]) return;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, n[k]! * 16);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.clearUpdateRanges();
      mesh.instanceColor!.addUpdateRange(0, n[k]! * 3);
      mesh.instanceColor!.needsUpdate = true;
      const anim = this.anims[k]!;
      anim.clearUpdateRanges();
      anim.addUpdateRange(0, n[k]! * 3);
      anim.needsUpdate = true;
    });
  }

  /** Ett av hver type (og én kløyvd halvdel) langt under bakken, så materialene kan bygges før spillet starter. */
  warmup(): void {
    SWARM_KIND_LIST.forEach((k, i) => {
      this.spawn(k, i * 3, -60, 0);
      this.halves.push({ kind: i, x: i * 3, y: -60, z: 3, vx: 0, vy: 0, vz: 0, q: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0), spin: 0, nx: 1, ny: 0, nz: 0, color: 0, size: 1, phase: 0, t: 0, landed: true });
    });
    this.draw();
  }

  /** Brukes av testene: plassen til monster nummer `a` i listen. */
  positionOf(a: number, out = this.tmp): THREE.Vector3 {
    const i = this.active[a]!;
    return out.set(this.px[i]!, this.py[i]!, this.pz[i]!);
  }
}

// --- Bevegelse og død --------------------------------------------------------

/** Hvor mye størrelsen varierer for hver type (minst, størst). */
const SIZES: Record<SwarmKind, [number, number]> = { slimeling: [0.82, 1.25], spiderling: [0.7, 1.45], beetle: [0.9, 1.2] };
/** Så lenge de døde blir liggende (s), per type. */
const CORPSE_LIFE = [0.95, 1.7, 1.9];
/** Høyden på kroppen (m), så den som velter havner oppå bakken. */
const BODY_HEIGHT = [0.5, 0.42, 0.62];
const MAX_CORPSES = 220;
/** Flest halvdeler av kløyvde monstre på en gang, og hvor lenge de ligger (s). */
const HALF_CAP = 700;
const HALF_LIFE = 2.6;

interface Half {
  kind: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  q: THREE.Quaternion;
  axis: THREE.Vector3;
  spin: number;
  /** Normalen inn i halvdelen, i kroppens egne koordinater. */
  nx: number;
  ny: number;
  nz: number;
  color: number;
  size: number;
  phase: number;
  t: number;
  landed: boolean;
}

const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _t = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Ett slimhopp (`u` teller hopp, desimalen er hvor langt i hoppet): det
 * synker sammen, skyter opp og strekker seg, og klaskes flatt i landingen
 * før det dirrer seg på plass. Gir høyden over bakken og hvor høyt det er.
 */
export function slimeHop(u: number): { lift: number; sy: number } {
  const f = u - Math.floor(u);
  if (f < 0.16) {
    // Tar sats
    const k = smooth(0, 0.16, f);
    return { lift: 0, sy: 1 - k * 0.3 };
  }
  if (f < 0.72) {
    // I lufta: strukket på vei opp, rundere på toppen
    const a = (f - 0.16) / 0.56;
    const lift = Math.sin(a * Math.PI) * 0.46;
    return { lift, sy: 0.7 + smooth(0, 0.25, a) * 0.62 - smooth(0.3, 1, a) * 0.22 };
  }
  // Landing: flat, så dirrer det seg tilbake
  const a = (f - 0.72) / 0.28;
  return { lift: 0, sy: 1 - 0.38 * Math.exp(-a * 5) * Math.cos(a * 11) };
}

// --- Modeller ---------------------------------------------------------------

/** Gir en del farge, om den skal ta monsterets farge (`tint`), hvilken beingruppe den er (0 = kropp) og hvor hofta er. */
function part(geo: THREE.BufferGeometry, color: string | null, tint: number, leg = 0, hip?: THREE.Vector3): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  const hips = new Float32Array(n * 3);
  if (hip) for (let i = 0; i < n; i++) hip.toArray(hips, i * 3);
  // `null`: formen er allerede malt i hjørnene
  if (color !== null) {
    const c = new THREE.Color(color);
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(tint), 1));
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(n).fill(leg), 1));
  g.setAttribute('aHip', new THREE.BufferAttribute(hips, 3));
  return g;
}

function sphere(r: number, w: number, h: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, w, h);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

/**
 * Et bein fra kroppen, opp i et kne og ned til en spiss fot, på siden `side`
 * (±1): én myk, buet form som smalner mot foten. `group` (1 eller 2) er
 * hvilke bein som går i takt.
 */
function leg(parts: THREE.BufferGeometry[], side: number, forward: number, hip: THREE.Vector3, reach: number, knee: number, thick: number, color: string, group: number): void {
  const out = new THREE.Vector3(side, 0, forward).normalize();
  const kneeP = hip.clone().addScaledVector(out, reach * 0.42).setY(hip.y + knee);
  const shin = hip.clone().addScaledVector(out, reach * 0.82).setY(hip.y * 0.45 + knee * 0.4);
  const foot = hip.clone().addScaledVector(out, reach).setY(0.01);
  const g = tube(curve([hip.clone(), kneeP, shin, foot], 9), (t) => thick * (1.05 - 0.85 * t ** 0.8), 6);
  parts.push(part(g, color, 0, group, hip));
}

/** Slimkroppen: en rund dråpe som står bredt på bakken. */
export function gumdrop(r: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 16, 12);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const k = y < 0 ? 1 + (-y / r) * 0.14 : 1 - Math.pow(y / r, 2) * 0.1;
    pos.setXYZ(i, pos.getX(i) * k, y < 0 ? y * 0.35 : y, pos.getZ(i) * k);
  }
  g.translate(0, r * 0.35, 0);
  g.computeVertexNormals();
  return g;
}

function buildGeometry(kind: SwarmKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'slimeling') {
    // En blank, rund dråpe med et enkelt, blidt fjes og små drypp langs kanten
    parts.push(part(gumdrop(0.36), '#ffffff', 1));
    for (const [a, s] of [[2.2, 1], [3.5, 0.8], [4.6, 1.1], [5.6, 0.7], [0.9, 0.75]] as const) {
      parts.push(part(sphere(0.075 * s, 8, 6, Math.sin(a) * 0.37, 0.05, Math.cos(a) * 0.37, 1, 0.8, 1), '#ffffff', 1));
    }
    // Lyst gjenskinn øverst, som på en såpeboble
    parts.push(part(sphere(0.085, 8, 6, -0.13, 0.4, 0.17, 1, 0.55, 0.45), '#ffffff', 0.22));
    parts.push(part(sphere(0.035, 6, 5, -0.04, 0.44, 0.15, 1, 0.6, 0.5), '#ffffff', 0.22));
    for (const s of [-1, 1]) {
      parts.push(part(sphere(0.052, 8, 6, s * 0.12, 0.3, 0.262, 0.85, 1.25, 0.5), '#221a2c', 0));
      parts.push(part(sphere(0.016, 6, 4, s * 0.12 - 0.014, 0.325, 0.29), '#ffffff', 0));
      parts.push(part(sphere(0.04, 6, 4, s * 0.2, 0.215, 0.26, 1, 0.6, 0.35), '#ff9aa8', 0.35));
    }
    // Smil
    const smile = new THREE.TorusGeometry(0.055, 0.012, 5, 10, Math.PI);
    smile.rotateZ(Math.PI);
    smile.rotateX(-0.25);
    smile.translate(0, 0.225, 0.325);
    parts.push(part(smile, '#3a1d2a', 0));
  } else if (kind === 'spiderling') {
    // En liten, lodden kastanje: rund bakkropp og hode i ett, to digre blanke øyne, en lysende prikk bak
    const shade = (g: THREE.BufferGeometry) => tint(g, (_p, n, c) => c.setScalar(0.92 + 0.3 * n.y));
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    parts.push(part(shade(surfaceGeometry(surface(v(0, 0.28, -0.17), v(0.25, 0.22, 0.28), (d) => 1 - 0.1 * Math.max(0, -d.y) ** 2, 0.09, 31), 3)), null, 1));
    parts.push(part(shade(surfaceGeometry(surface(v(0, 0.22, 0.1), v(0.175, 0.155, 0.165), () => 1, 0.07, 37), 3)), null, 1));
    // Den lysende limegrønne prikken (som prikkene i eggsekkene)
    parts.push(part(sphere(0.085, 10, 7, 0, 0.42, -0.34, 1, 0.45, 1), '#c8ff5a', 0));
    parts.push(part(sphere(0.045, 8, 6, 0, 0.445, -0.34, 1, 0.45, 1), '#f4ffd0', 0));
    // To overdimensjonerte hovedøyne med pupill og glimt, og to bittesmå på siden
    for (const sd of [-1, 1]) {
      parts.push(part(sphere(0.074, 12, 9, sd * 0.078, 0.255, 0.215), '#8a4f1c', 0));
      parts.push(part(sphere(0.052, 10, 7, sd * 0.08, 0.255, 0.245), '#150c10', 0));
      parts.push(part(sphere(0.02, 6, 5, sd * 0.08 - 0.022, 0.285, 0.288), '#ffffff', 0));
      parts.push(part(sphere(0.024, 7, 5, sd * 0.155, 0.3, 0.15), '#150c10', 0));
      parts.push(part(sphere(0.008, 5, 4, sd * 0.158 - 0.008, 0.31, 0.168), '#ffffff', 0));
      // Små buede hoggtenner
      const fang = tube(curve([v(sd * 0.04, 0.15, 0.24), v(sd * 0.042, 0.11, 0.27), v(sd * 0.028, 0.075, 0.26)], 5), (t) => 0.017 * (1 - t) + 0.002, 5);
      parts.push(part(fang, '#f3e8d2', 0));
    }
    // Åtte korte, vinklede bein som smalner mot foten
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const f = 0.8 - k * 0.52;
        const group = 1 + ((k + (side > 0 ? 1 : 0)) % 2);
        leg(parts, side, f, new THREE.Vector3(side * 0.11, 0.2, 0.12 - k * 0.07), 0.35, 0.13, 0.03, '#3a3040', group);
      }
    }
  } else {
    // Bille: blankt, kuplet skall med søm og prikker, hode med horn og følehorn, seks bein
    const shell = new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    shell.scale(0.82, 0.72, 1.05);
    shell.translate(0, 0.14, -0.05);
    parts.push(part(shell, '#ffffff', 1));
    // Underside, så den er hel når den velter
    parts.push(part(sphere(0.48, 12, 6, 0, 0.16, -0.05, 0.8, 0.22, 1.02), '#2a2433', 0));
    const seam = new THREE.BoxGeometry(0.03, 0.04, 0.9);
    seam.translate(0, 0.49, -0.05);
    parts.push(part(seam, '#1f2230', 0));
    for (const s of [-1, 1]) {
      for (const [z, y, x] of [[0.2, 0.44, 0.18], [-0.12, 0.44, 0.22], [-0.38, 0.33, 0.16]] as const) {
        parts.push(part(sphere(0.06, 8, 5, s * x, y, z, 1, 0.3, 1), '#1f2230', 0.5));
      }
    }
    parts.push(part(sphere(0.2, 10, 7, 0, 0.2, 0.5, 1, 0.8, 0.9), '#2a2433', 0));
    // Horn i to ledd, bøyd oppover
    const horn = new THREE.CylinderGeometry(0.035, 0.06, 0.22, 7);
    horn.rotateX(1.15);
    horn.translate(0, 0.3, 0.72);
    parts.push(part(horn, '#e8e0cc', 0));
    const tip = new THREE.ConeGeometry(0.036, 0.16, 7);
    tip.rotateX(0.45);
    tip.translate(0, 0.41, 0.84);
    parts.push(part(tip, '#e8e0cc', 0));
    for (const s of [-1, 1]) {
      parts.push(part(sphere(0.045, 8, 6, s * 0.11, 0.27, 0.65), '#f6f2e0', 0));
      parts.push(part(sphere(0.02, 5, 4, s * 0.115, 0.275, 0.69), '#1d1b2a', 0));
      const feeler = new THREE.CylinderGeometry(0.008, 0.012, 0.2, 4);
      feeler.rotateX(0.9);
      feeler.rotateY(s * 0.6);
      feeler.translate(s * 0.14, 0.36, 0.66);
      parts.push(part(feeler, '#22202c', 0));
    }
    let k2 = 0;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const group = 1 + ((k2++ + (side > 0 ? 1 : 0)) % 2);
        leg(parts, side, 0.55 - k * 0.55, new THREE.Vector3(side * 0.28, 0.17, 0.25 - k * 0.25), 0.36, 0.1, 0.04, '#22202c', group);
      }
    }
  }
  const geo = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  geo.computeBoundingSphere();
  return geo;
}

/** Hvor høyt og hvor langt beina svinger (m, radianer). */
const GAIT: Record<SwarmKind, [number, number]> = { slimeling: [0, 0], spiderling: [LEG_LIFT.spiderling * 1.3, 0.42], beetle: [LEG_LIFT.beetle, 0.32] };

const SWARM_VERT_PARS = /* glsl */ `
  attribute float aTint;
  attribute float aPart;
  attribute vec3 aHip;
  attribute vec3 aAnim; // takt, blink ved treff (+2 brenner, +4 Stagger), død (0–1)
  uniform vec2 uGait;
  varying float vFlash;
  varying vec2 vStatus; // brenner (med flakking), Stagger
`;

/** Beina går (annethvert i takt, svinger frem i lufta og skyver bak langs bakken), og krøller seg når den dør. */
const SWARM_VERT_ANIM = /* glsl */ `
  if (aPart > 0.5) {
    float alive = 1.0 - aAnim.z;
    float t = aAnim.x * 1.7 + aPart * 3.14159 + aHip.z * 2.0;
    vec3 rel = transformed - aHip;
    float reach = length(rel.xz);
    float swing = sin(t) * uGait.y * sign(aHip.x) * (0.35 + alive * 0.65);
    float cs = cos(swing);
    float sn = sin(swing);
    rel.xz = vec2(rel.x * cs + rel.z * sn, -rel.x * sn + rel.z * cs);
    rel.y += max(0.0, cos(t)) * uGait.x * smoothstep(0.0, 0.2, reach) * alive;
    // Død: beina trekkes inn mot kroppen
    rel.xz *= 1.0 - aAnim.z * 0.55;
    rel.y *= 1.0 + aAnim.z * 0.35;
    transformed = aHip + rel;
  } else if (uGait.y < 0.001) {
    // Slim: hele klatten skvulper litt
    transformed.xz *= 1.0 + sin(aAnim.x * 2.3 + position.y * 9.0) * 0.035;
  }
  float state = floor(aAnim.y * 0.5);
  vFlash = aAnim.y - state * 2.0;
  vStatus = vec2(mod(state, 2.0) * (0.72 + 0.28 * sin(aAnim.x * 7.0 + position.y * 11.0)), step(2.0, state));
`;

/** Malt materiale med farge per monster, bein som går og hvitt blink når de blir truffet. */
function swarmMaterial(kind: SwarmKind): THREE.MeshLambertMaterial {
  const look = kind === 'slimeling' ? { gloss: 1, rim: 0.55, wrap: 0.75, translucency: 0.5, shade: 0.6 } : kind === 'beetle' ? { gloss: 0.7, rim: 0.3, wrap: 0.45 } : { gloss: 0.25, rim: 0.4, wrap: 0.5 };
  const mat = solidPaint('#ffffff', look, { vertexColors: true });
  const uGait = { value: new THREE.Vector2(...GAIT[kind]) };
  const paint = mat.onBeforeCompile;
  const paintKey = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    paint.call(mat, shader, renderer);
    shader.uniforms.uGait = uGait;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SWARM_VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWARM_VERT_ANIM}`)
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
      .replace('#include <common>', '#include <common>\nvarying float vFlash;\nvarying vec2 vStatus;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.93, 0.85) * vFlash * 0.9;
        // Brenner: gløder oransje og flakker. Stagger: et kaldt, lilla skjær
        totalEmissiveRadiance += vec3(1.0, 0.42, 0.08) * vStatus.x * 0.6 + vec3(0.5, 0.42, 1.0) * vStatus.y * 0.42;`,
      );
  };
  mat.customProgramCacheKey = () => `swarm-${kind}-${paintKey}`;
  return mat;
}

/**
 * Halvdelene av et kløyvd monster: som vanlig, men alt på feil side av
 * instansens kuttplan (`aCut`) tegnes ikke, og innsiden får sin egen farge
 * (slim: lysere enn kroppen, de andre: mørkerødt).
 */
function swarmHalfMaterial(kind: SwarmKind): THREE.MeshLambertMaterial {
  const mat = swarmMaterial(kind);
  const base = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.side = THREE.DoubleSide;
  const red = new THREE.Color('#7a1622').convertLinearToSRGB();
  // w = hvor mye av kroppsfargen som blandes inn
  const uInside = { value: kind === 'slimeling' ? new THREE.Vector4(1, 1, 1, 0.6) : new THREE.Vector4(red.r, red.g, red.b, 0) };
  mat.onBeforeCompile = (shader, renderer) => {
    base.call(mat, shader, renderer);
    shader.uniforms.uInside = uInside;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCut;\nuniform vec4 uInside;\nvarying float vCut;\nvarying vec3 vInside;')
      .replace(
        '#include <begin_vertex>',
        `vCut = dot(position, aCut.xyz) + aCut.w;
        vInside = uInside.rgb;
        #ifdef USE_INSTANCING_COLOR
          vInside = mix(uInside.rgb, sqrt(instanceColor.rgb), uInside.w);
        #endif
        #include <begin_vertex>`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCut;\nvarying vec3 vInside;')
      .replace('#include <clipping_planes_fragment>', 'if (vCut < 0.0) discard;\n#include <clipping_planes_fragment>')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (!gl_FrontFacing) gl_FragColor = vec4(vInside, gl_FragColor.a);');
  };
  mat.customProgramCacheKey = () => `swarm-half-${kind}-${key}`;
  return mat;
}

/** Den mørke konturen rundt hvert monster: samme bevegelser, tegnet vrengt og litt større. */
function swarmOutline(kind: SwarmKind): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color: '#2b1d26', side: THREE.BackSide });
  const uGait = { value: new THREE.Vector2(...GAIT[kind]) };
  const thick = kind === 'beetle' ? 0.022 : 0.016;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGait = uGait;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SWARM_VERT_PARS}`)
      .replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${thick.toFixed(4)};\n${SWARM_VERT_ANIM}`);
  };
  mat.customProgramCacheKey = () => `swarm-outline-${kind}`;
  return mat;
}

/**
 * En liten flokk til forhåndsvisning: samme form, materiale, kontur og
 * beinbevegelse som i spillet, bare uten reglene.
 */
export function swarmPreview(kind: SwarmKind, spots: { x: number; z: number; yaw: number; size: number; color: number }[]): { group: THREE.Group; update(time: number, walking: number): void } {
  const geo = buildGeometry(kind);
  const anim = new THREE.InstancedBufferAttribute(new Float32Array(spots.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAnim', anim);
  const mesh = new THREE.InstancedMesh(geo, swarmMaterial(kind), spots.length);
  const outline = new THREE.InstancedMesh(geo, swarmOutline(kind), spots.length);
  outline.instanceMatrix = mesh.instanceMatrix;
  mesh.castShadow = true;
  mesh.frustumCulled = outline.frustumCulled = false;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const palette = PALETTES[kind];
  spots.forEach((spot, i) => {
    m.compose(p.set(spot.x, -0.02, spot.z), q.setFromEuler(e.set(0, spot.yaw, 0)), s.setScalar(spot.size));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, new THREE.Color(palette[spot.color % palette.length]));
  });
  const group = new THREE.Group();
  group.add(mesh, outline);
  return {
    group,
    update(time, walking) {
      for (let i = 0; i < spots.length; i++) anim.setXYZ(i, (time * 9 * walking + i * 1.7) % 1000, 0, 0);
      anim.needsUpdate = true;
    },
  };
}
