/**
 * Skogbrann: kobler brann-rutenettet til verden. Gress og blomster svis og
 * gror opp igjen, bakken blir svart, trær tar fyr og sprer brannen videre,
 * kasser og tønner brenner opp, og den som står i flammene tar skade.
 */
import * as THREE from 'three';
import type { FireSounds } from '../../audio/FireSounds';
import { createRng, valueNoise2D } from '../../core/random';
import type { Particles } from '../../fx/Particles';
import type { Forest } from '../Forest';
import type { Prop, Props } from '../Props';
import type { TreeInfo } from '../Trees';
import { isFlammable } from '../destruction/damage';
import { isInPond } from '../terrainHeight';
import type { Destruction } from '../destruction/Destruction';
import { CellState, FIRE_GRID, FireGrid } from './FireGrid';
import { fireBurnRate, fireSpreadFactor, NO_FIRE_WEATHER, type FireWeather } from '../weather/weather';

export const WILDFIRE = {
  /** Hvor ofte brannen regnes ut (s). */
  tick: 0.1,
  /** Gresset vokser ut til denne radiusen (m). */
  grassRadius: 42,
  /** Et tre brenner så lenge (s). */
  treeBurn: 22,
  /** Hvor lenge et tre står svart før det får farge igjen (s). */
  treeCharred: 45,
  treeRecover: 20,
  /** Sjanse per sekund for at et brennende tre tenner et tre i nærheten. */
  treeSpread: 0.07,
  treeSpreadRange: 9,
  /** Sjanse per sekund for at brennende gress ved stammen tenner treet. */
  treeCatch: 0.3,
  /** Skade på ting som brenner (liv/s). */
  propBurn: 12,
  /** Skade på deg når du står i flammene (liv/s). */
  playerBurn: 12,
} as const;

const CHAR = new THREE.Color('#4a3f36');
/** Fargefaktor for svidde trær: mørkt og askegrått, men ikke helt svart. */
/** Hvor svart en utbrent stamme blir (0–1). */
const TREE_CHAR = 0.85;
const EMBER_GRASS = new THREE.Color('#d0561c');
const CHAR_GROUND = new THREE.Color('#54473b');
const FLAMES = ['#fff3b0', '#ffd25a', '#ff9a2e', '#ff6a1a', '#e8401c'].map((c) => new THREE.Color(c));
const SMOKE = ['#3a3636', '#4d4949', '#625d5a'].map((c) => new THREE.Color(c));
const EMBERS = ['#ffcf5a', '#ff8a2a'].map((c) => new THREE.Color(c));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

type TreeState = 'fresh' | 'burning' | 'charred';
interface BurningTree {
  info: TreeInfo;
  mesh: THREE.Mesh;
  state: TreeState;
  timer: number;
  material: THREE.MeshLambertMaterial | null;
  /** Nummeret til treet i skogen. */
  index: number;
}

/** Hvor sotete stammen er (0 = frisk, 1 = svart). */
function setChar(m: THREE.Material, k: number): void {
  (m.userData.paint as { uPaintChar: { value: number } }).uPaintChar.value = k;
}

interface InstanceRef {
  mesh: number;
  index: number;
}

export class Wildfire {
  readonly grid: FireGrid;
  readonly group = new THREE.Group();
  /** Kalles når magikeren står i flammene. */
  onPlayerBurn?: (amount: number) => void;
  /** Været: regn slokker, vind sprer brannen (settes fra main hvert steg). */
  weather: FireWeather = NO_FIRE_WEATHER;
  /** Er punktet i vann? Ting som brenner slukkes der, og tar ikke fyr. */
  wetAt?: (x: number, y: number, z: number) => boolean;
  /** Noe som brant ble slukket i vannet. */
  onDoused?: (x: number, y: number, z: number) => void;
  private readonly rng = createRng(4242);
  private acc = 0;
  private time = 0;
  private readonly trees: BurningTree[] = [];
  private readonly sharedTreeMat: THREE.Material;
  private readonly burningProps = new Map<Prop, number>();
  // Gress-instanser per rute
  private readonly meshes: THREE.InstancedMesh[];
  private readonly baseMatrices: Float32Array[] = [];
  private readonly baseColors: Float32Array[] = [];
  private readonly cellInstances = new Map<number, InstanceRef[]>();
  // Bakkehjørner per rute (indeks = iz * (segments + 1) + ix)
  private readonly baseGround = new Map<number, [number, number, number]>();
  private readonly cellVerts = new Map<number, number[]>();
  private readonly lights: THREE.PointLight[] = [];
  private playerBurnT = 0;
  private propBurnT = 0;
  private blazeAt = new THREE.Vector3();
  private blaze = 0;

  constructor(
    private readonly forest: Forest,
    private readonly props: Props,
    private readonly destruction: Destruction,
    private readonly flames: Particles,
    private readonly smoke: Particles,
    private readonly sounds: FireSounds,
  ) {
    const R = WILDFIRE.grassRadius;
    this.grid = new FireGrid(R + 2, (x, z) => {
      if (isInPond(x, z, 0.4)) return 0;
      const d = Math.hypot(x, z);
      if (d > R) return 0;
      // Ujevnt gress: noen flekker er nesten bare jord, så brannen blir ujevn
      const n = valueNoise2D(x * 0.18, z * 0.18, 91);
      const patch = n < 0.22 ? 0 : 0.55 + n * 0.5;
      return patch * Math.min(1, (R - d) / 3);
    });
    this.group.name = 'wildfire';

    // Gress og blomster
    this.meshes = forest.grass.burnables;
    this.meshes.forEach((mesh, m) => {
      this.baseMatrices.push(new Float32Array(mesh.instanceMatrix.array));
      this.baseColors.push(new Float32Array(mesh.instanceColor!.array));
      const arr = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.instanceMatrix.count; i++) {
        const cell = this.grid.index(arr[i * 16 + 12], arr[i * 16 + 14]);
        if (cell < 0) continue;
        let list = this.cellInstances.get(cell);
        if (!list) this.cellInstances.set(cell, (list = []));
        list.push({ mesh: m, index: i });
      }
    });

    // Bakken: bare hjørnene innenfor brann-rutenettet lagres
    const terrain = forest.terrain;
    const n = terrain.segments + 1;
    const col = new THREE.Color();
    const lo = (v: number) => Math.max(0, Math.floor((v + terrain.size / 2) / terrain.step));
    const hi = (v: number) => Math.min(terrain.segments, Math.ceil((v + terrain.size / 2) / terrain.step));
    const minI = lo(-(R + 2));
    const maxI = hi(R + 2);
    for (let iz = minI; iz <= maxI; iz++) {
      for (let ix = minI; ix <= maxI; ix++) {
        const { x, z } = terrain.gridToWorld(ix, iz);
        const cell = this.grid.index(x, z);
        if (cell < 0 || this.grid.fuel[cell]! <= 0.05) continue;
        const v = iz * n + ix;
        terrain.readGridColor(ix, iz, col);
        this.baseGround.set(v, [col.r, col.g, col.b]);
        let list = this.cellVerts.get(cell);
        if (!list) this.cellVerts.set(cell, (list = []));
        list.push(v);
      }
    }

    // Trær (meshene ligger i samme rekkefølge som listen)
    this.sharedTreeMat = (forest.trees.group.children[0] as THREE.Mesh).material as THREE.Material;
    forest.trees.trees.forEach((info, i) => {
      const mesh = forest.trees.group.children[i] as THREE.Mesh;
      this.trees.push({ info, mesh, state: 'fresh', timer: 0, material: null, index: i });
    });

    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight('#ff8a3a', 0, 26, 1.6);
      this.lights.push(l);
      this.group.add(l);
    }
  }

  get burningTrees(): number {
    return this.trees.filter((t) => t.state === 'burning').length;
  }

  get burningPropCount(): number {
    return this.burningProps.size;
  }

  /** Brenner det i gresset her? */
  isBurningAt(x: number, z: number): boolean {
    return this.grid.isBurning(x, z);
  }

  /** Setter fyr på alt rundt et punkt (ildkula). */
  igniteAt(point: THREE.Vector3, radius: number): void {
    this.grid.ignite(point.x, point.z, radius, this.rng);
    for (const t of this.trees) {
      if (t.state !== 'fresh') continue;
      const d = Math.hypot(t.info.x - point.x, t.info.z - point.z);
      const ground = this.forest.terrain.heightAt(t.info.x, t.info.z);
      const inside = point.y > ground - 1 && point.y < ground + t.info.height + 1;
      // Treff i stammen eller kronen tenner treet
      if (inside && d < t.info.trunkRadius + radius * 0.6 + (point.y - ground > t.info.height * 0.5 ? t.info.height * 0.25 : 0)) this.igniteTree(t);
    }
    for (const p of this.props.list) {
      if (p.broken || !isFlammable(p.kind)) continue;
      const c = p.body.translation();
      if (Math.hypot(c.x - point.x, c.y - point.y, c.z - point.z) < radius + p.size) this.igniteProp(p);
    }
  }

  igniteProp(p: Prop): void {
    if (p.broken || !isFlammable(p.kind) || this.burningProps.has(p)) return;
    const c = p.body.translation();
    if (this.wetAt?.(c.x, c.y, c.z)) return;
    this.burningProps.set(p, 0);
  }

  private igniteTree(t: BurningTree): void {
    // Et tre som er kuttet bort helt (eller nesten) kan ikke brenne
    if (t.state !== 'fresh' || t.info.height < 0.5) return;
    t.state = 'burning';
    t.timer = 0;
    const m = this.forest.trees.woodMaterial();
    m.emissive = new THREE.Color('#ff5a14');
    m.emissiveIntensity = 0;
    t.material = m;
    t.mesh.material = m;
    // Bakken rundt stammen tar fyr
    this.grid.ignite(t.info.x, t.info.z, t.info.trunkRadius + 1.5, this.rng);
  }

  /** Spillets fysikk-steg. `player` = føttene til magikeren. */
  fixedUpdate(dt: number, player: THREE.Vector3): void {
    this.acc += dt;
    while (this.acc >= WILDFIRE.tick) {
      this.acc -= WILDFIRE.tick;
      this.tick(WILDFIRE.tick, player);
    }
  }

  private tick(dt: number, player: THREE.Vector3): void {
    const g = this.grid;
    const w = this.weather;
    g.step(dt, this.rng, w);
    const burn = fireBurnRate(w);
    const catchK = fireSpreadFactor(w, 0, 0);

    // Trær
    for (const t of this.trees) {
      // I regnet brenner trærne fortere ut (men et tre brenner lenger enn gress)
      t.timer += t.state === 'burning' ? dt * (1 + (burn - 1) * 0.5) : dt;
      if (t.state === 'fresh') {
        // Brennende gress ved stammen kan tenne treet
        if (g.isBurning(t.info.x, t.info.z) && this.rng() < WILDFIRE.treeCatch * catchK * dt) this.igniteTree(t);
      } else if (t.state === 'burning') {
        const k = Math.min(1, t.timer / WILDFIRE.treeBurn);
        // Svartner etter hvert, gløder mest midt i brannen
        setChar(t.material!, Math.min(1, k * 1.8) * TREE_CHAR);
        t.material!.emissiveIntensity = Math.sin(Math.PI * k) * 0.25;
        // Løvet brenner opp i løpet av første halvdel av brannen
        this.forest.trees.leaves.setBurn(t.index, Math.min(1, k * 2));
        // Sprer seg til trær i nærheten og bakken rundt
        if (k < 0.85) {
          for (const o of this.trees) {
            if (o.state !== 'fresh' || o === t) continue;
            const d = Math.hypot(o.info.x - t.info.x, o.info.z - t.info.z);
            if (d >= WILDFIRE.treeSpreadRange) continue;
            const k = fireSpreadFactor(w, o.info.x - t.info.x, o.info.z - t.info.z);
            if (this.rng() < WILDFIRE.treeSpread * k * dt * (1 - d / WILDFIRE.treeSpreadRange) * 2) this.igniteTree(o);
          }
          if (this.rng() < dt * 0.5 * catchK) g.ignite(t.info.x, t.info.z, t.info.trunkRadius + 2.5, this.rng);
        }
        if (t.timer >= WILDFIRE.treeBurn) {
          t.state = 'charred';
          t.timer = 0;
          t.material!.emissiveIntensity = 0;
        }
      } else if (t.timer > WILDFIRE.treeCharred) {
        // Skogen kommer seg igjen
        const k = Math.min(1, (t.timer - WILDFIRE.treeCharred) / WILDFIRE.treeRecover);
        setChar(t.material!, (1 - k) * TREE_CHAR);
        // Løvet gror ut igjen mens stammen kommer seg
        this.forest.trees.leaves.setBurn(t.index, 1 - k);
        if (k >= 1) {
          t.mesh.material = this.sharedTreeMat;
          t.material!.dispose();
          t.material = null;
          t.state = 'fresh';
          t.timer = 0;
        }
      }
    }

    // Ting som står i flammene tar fyr, og ting som brenner tar skade
    this.propBurnT += dt;
    const propTick = this.propBurnT >= 0.33;
    if (propTick) this.propBurnT = 0;
    for (const p of this.props.list) {
      if (p.broken || !isFlammable(p.kind) || this.burningProps.has(p)) continue;
      const c = p.body.translation();
      if (g.isBurning(c.x, c.z) && this.rng() < dt * 0.8 * catchK) this.igniteProp(p);
    }
    for (const [p, tBurn] of this.burningProps) {
      // Regnet slokker ting som brenner etter noen sekunder
      if (p.broken || this.rng() < dt * w.damp * 0.35) {
        this.burningProps.delete(p);
        continue;
      }
      this.burningProps.set(p, tBurn + dt);
      const c = p.body.translation();
      // Havnet i vannet: slukket
      if (this.wetAt?.(c.x, c.y, c.z)) {
        this.burningProps.delete(p);
        this.onDoused?.(c.x, c.y, c.z);
        continue;
      }
      if (this.rng() < dt * 0.6 * catchK) g.ignite(c.x, c.z, 1, this.rng);
      // Liten skade av gangen, så det ikke dunker for hver gang
      if (propTick) {
        this.destruction.damage(p, Math.min(4, WILDFIRE.propBurn * 0.33));
        if (p.broken) this.burningProps.delete(p);
      }
    }

    // Magikeren i flammene
    this.playerBurnT += dt;
    if (this.playerBurnT >= 0.35) {
      this.playerBurnT = 0;
      let hot = g.isBurning(player.x, player.z);
      if (!hot) {
        for (const t of this.trees) {
          if (t.state === 'burning' && Math.hypot(t.info.x - player.x, t.info.z - player.z) < t.info.trunkRadius + 1) hot = true;
        }
      }
      if (hot) this.onPlayerBurn?.(WILDFIRE.playerBurn * 0.35);
    }

    this.applyChanges();
  }

  /**
   * Et krater er gravd: bakken har fått ny form og farge (`verts`), gresset
   * innenfor `reach` følger bakken, og i skåla (`clear`) er alt gress blåst
   * bort og ingenting kan brenne.
   */
  groundChanged(verts: number[], x: number, z: number, clear: number, reach: number, heightAt: (x: number, z: number) => number): void {
    const terrain = this.forest.terrain;
    const n = terrain.segments + 1;
    const col = new THREE.Color();
    for (const v of verts) {
      if (!this.baseGround.has(v)) continue;
      terrain.readGridColor(v % n, Math.floor(v / n), col);
      this.baseGround.set(v, [col.r, col.g, col.b]);
    }
    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    this.meshes.forEach((mesh, mi) => {
      const base = this.baseMatrices[mi];
      let dirty = false;
      for (let i = 0; i < mesh.instanceMatrix.count; i++) {
        const px = base[i * 16 + 12];
        const pz = base[i * 16 + 14];
        const d = Math.hypot(px - x, pz - z);
        if (d > reach) continue;
        m4.fromArray(base, i * 16).decompose(pos, q, sc);
        pos.y = heightAt(px, pz) - 0.03;
        if (d < clear) sc.setScalar(0.001);
        m4.compose(pos, q, sc);
        m4.toArray(base, i * 16);
        mesh.setMatrixAt(i, m4);
        dirty = true;
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    });
    // Bar jord i skåla: ingenting å brenne
    const step = FIRE_GRID.cell * 0.5;
    for (let gz = z - clear; gz <= z + clear; gz += step) {
      for (let gx = x - clear; gx <= x + clear; gx += step) {
        if (Math.hypot(gx - x, gz - z) > clear) continue;
        const cell = this.grid.index(gx, gz);
        if (cell >= 0) this.grid.fuel[cell] = 0;
      }
    }
  }

  /** Oppdaterer gress og bakke der brannen har endret noe. */
  private applyChanges(): void {
    const changes = this.grid.takeChanges();
    if (changes.length === 0) return;
    const dirty = new Set<number>();
    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const col = new THREE.Color();
    const terrain = this.forest.terrain;
    const n = terrain.segments + 1;
    let groundDirty = false;
    for (const cell of changes) {
      const c = this.grid.char(cell);
      const burning = this.grid.state[cell] === CellState.Burning;
      const list = this.cellInstances.get(cell);
      if (list) {
        for (const { mesh: mi, index } of list) {
          const mesh = this.meshes[mi];
          m4.fromArray(this.baseMatrices[mi], index * 16).decompose(pos, q, s);
          // Blomster forsvinner, gresset blir korte, svarte stubber
          const flowerPart = !!mesh.userData.flower;
          const keep = flowerPart ? (c > 0.4 ? 0.001 : 1) : 1 - c * 0.75;
          s.y *= keep;
          if (flowerPart && c > 0.4) s.set(0.001, 0.001, 0.001);
          mesh.setMatrixAt(index, m4.compose(pos, q, s));
          col.fromArray(this.baseColors[mi], index * 3);
          if (burning) col.lerp(EMBER_GRASS, 0.8);
          else col.lerp(CHAR, c);
          mesh.setColorAt(index, col);
          dirty.add(mi);
        }
      }
      const verts = this.cellVerts.get(cell);
      if (verts) {
        for (const v of verts) {
          const base = this.baseGround.get(v);
          if (!base) continue;
          col.setRGB(base[0], base[1], base[2]).lerp(CHAR_GROUND, c * 0.85);
          terrain.setGridColor(v % n, Math.floor(v / n), col.r, col.g, col.b);
        }
        groundDirty = true;
      }
    }
    for (const mi of dirty) {
      this.meshes[mi].instanceMatrix.needsUpdate = true;
      this.meshes[mi].instanceColor!.needsUpdate = true;
    }
    if (groundDirty) terrain.flushColors();
  }

  /** Tegne-steg: flammer, røyk, lys og lyd. */
  update(dt: number, active = true): void {
    if (!active) {
      // Pause: stille og ingen nye flammer
      this.blaze = 0;
      this.sounds.setBlaze(0, this.blazeAt.x, this.blazeAt.y, this.blazeAt.z, 0);
      return;
    }
    this.time += dt;
    const g = this.grid;
    const count = g.burningCount;
    // Hold antall partikler i sjakk når store områder brenner
    const scale = Math.min(1, 260 / Math.max(1, count));
    let sx = 0;
    let sz = 0;
    // Grove klynger for lysene (12 m-ruter)
    const clusters = new Map<string, { x: number; z: number; n: number }>();
    for (const cell of g.burningCells()) {
      const { x, z } = g.centre(cell);
      sx += x;
      sz += z;
      const key = `${Math.floor(x / 12)},${Math.floor(z / 12)}`;
      const cl = clusters.get(key);
      if (cl) {
        cl.x += x;
        cl.z += z;
        cl.n++;
      } else clusters.set(key, { x, z, n: 1 });
      const y = this.forest.terrain.heightAt(x, z);
      const fuel = g.fuel[cell];
      this.emit(9 * fuel * scale * dt, () =>
        this.flames.spawn({
          x: x + (Math.random() - 0.5) * FIRE_GRID.cell, y: y + 0.1, z: z + (Math.random() - 0.5) * FIRE_GRID.cell,
          vx: (Math.random() - 0.5) * 0.4, vy: 1.2 + Math.random() * 1.4, vz: (Math.random() - 0.5) * 0.4,
          color: pick(FLAMES), life: 0.35 + Math.random() * 0.45, size: 0.3 + Math.random() * 0.4 * fuel, gravity: -1.5, drag: 1.5,
        }),
      );
      this.emit(1.2 * scale * dt, () => this.puff(x, y + 0.8, z, 0.8));
    }

    // Trær som brenner: flammer i kronen og en høy røyksøyle
    let burningTrees = 0;
    for (const t of this.trees) {
      if (t.state !== 'burning') continue;
      burningTrees++;
      const k = Math.min(1, t.timer / WILDFIRE.treeBurn);
      const strength = Math.sin(Math.PI * Math.min(1, k * 1.15));
      const base = this.forest.terrain.heightAt(t.info.x, t.info.z);
      const crownY = base + t.info.height * 0.62;
      const crownR = t.info.height * 0.22;
      sx += t.info.x * 6;
      sz += t.info.z * 6;
      const key = `${Math.floor(t.info.x / 12)},${Math.floor(t.info.z / 12)}`;
      const cl = clusters.get(key);
      if (cl) {
        cl.x += t.info.x * 8;
        cl.z += t.info.z * 8;
        cl.n += 8;
      } else clusters.set(key, { x: t.info.x * 8, z: t.info.z * 8, n: 8 });
      this.emit(40 * strength * dt, () => {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * crownR;
        const onTrunk = Math.random() < 0.25;
        this.flames.spawn({
          x: t.info.x + (onTrunk ? (Math.random() - 0.5) * t.info.trunkRadius * 2 : Math.cos(a) * r),
          y: onTrunk ? base + Math.random() * t.info.height * 0.55 : crownY + (Math.random() - 0.3) * crownR,
          z: t.info.z + (onTrunk ? (Math.random() - 0.5) * t.info.trunkRadius * 2 : Math.sin(a) * r),
          vx: (Math.random() - 0.5) * 0.6, vy: 1.5 + Math.random() * 2, vz: (Math.random() - 0.5) * 0.6,
          color: pick(FLAMES), life: 0.5 + Math.random() * 0.6, size: 0.6 + Math.random() * 0.9, gravity: -2, drag: 1.2,
        });
      });
      this.emit(4 * strength * dt, () => this.puff(t.info.x + (Math.random() - 0.5) * crownR, crownY + crownR, t.info.z + (Math.random() - 0.5) * crownR, 2.2));
      this.emit(6 * strength * dt, () =>
        this.flames.spawn({
          x: t.info.x + (Math.random() - 0.5) * crownR, y: crownY, z: t.info.z + (Math.random() - 0.5) * crownR,
          vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 2,
          color: pick(EMBERS), life: 1.5 + Math.random() * 1.5, size: 0.06 + Math.random() * 0.05, gravity: -0.8, drag: 0.6,
        }),
      );
    }

    // Kasser og tønner som brenner
    for (const p of this.burningProps.keys()) {
      // Kan ha blitt knust siden forrige fysikk-steg (legemet finnes ikke lenger)
      if (p.broken) continue;
      const c = p.body.translation();
      this.emit(18 * dt, () =>
        this.flames.spawn({
          x: c.x + (Math.random() - 0.5) * p.size * 1.6, y: c.y + (Math.random() - 0.3) * p.size, z: c.z + (Math.random() - 0.5) * p.size * 1.6,
          vx: (Math.random() - 0.5) * 0.4, vy: 1.2 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 0.4,
          color: pick(FLAMES), life: 0.4 + Math.random() * 0.4, size: 0.3 + Math.random() * 0.35, gravity: -1.5, drag: 1.4,
        }),
      );
      this.emit(1.5 * dt, () => this.puff(c.x, c.y + p.size + 0.3, c.z, 1));
      sx += c.x * 3;
      sz += c.z * 3;
    }

    // Lys fra de største brannområdene
    const top = [...clusters.values()].sort((a, b) => b.n - a.n);
    this.lights.forEach((l, i) => {
      const cl = top[i];
      if (!cl) {
        l.intensity *= Math.exp(-dt * 3);
        return;
      }
      const x = cl.x / cl.n;
      const z = cl.z / cl.n;
      l.position.set(x, this.forest.terrain.heightAt(x, z) + 2.2, z);
      const target = Math.min(70, 12 + cl.n * 1.2);
      l.intensity = target * (0.8 + Math.sin(this.time * 17 + i * 3) * 0.1 + Math.random() * 0.15);
    });

    // Lyd: hvor mye som brenner, og hvor
    const weight = count + burningTrees * 6 + this.burningProps.size * 3;
    if (weight > 0) {
      const x = sx / weight;
      const z = sz / weight;
      this.blazeAt.set(x, this.forest.terrain.heightAt(x, z) + 1, z);
    }
    this.blaze += ((Math.min(1, weight / 60) || 0) - this.blaze) * Math.min(1, dt * 2);
    this.sounds.setBlaze(this.blaze, this.blazeAt.x, this.blazeAt.y, this.blazeAt.z, dt);
  }

  private emit(expected: number, spawn: () => void): void {
    let n = Math.floor(expected);
    if (Math.random() < expected - n) n++;
    while (n-- > 0) spawn();
  }

  private puff(x: number, y: number, z: number, size: number): void {
    this.smoke.spawn({
      x: x + (Math.random() - 0.5) * 0.6, y, z: z + (Math.random() - 0.5) * 0.6,
      vx: (Math.random() - 0.5) * 0.6 + 0.3, vy: 0.9 + Math.random() * 1.2, vz: (Math.random() - 0.5) * 0.6,
      color: pick(SMOKE), life: 2.5 + Math.random() * 2, size: size * (0.8 + Math.random() * 0.8), gravity: -0.3, drag: 0.5,
    });
  }

  /** Slukker all brann og lar alt gro med en gang. */
  reset(): void {
    this.grid.reset();
    this.applyChanges();
    for (const t of this.trees) {
      if (t.material) {
        t.mesh.material = this.sharedTreeMat;
        t.material.dispose();
        t.material = null;
      }
      t.state = 'fresh';
      t.timer = 0;
      this.forest.trees.leaves.setBurn(t.index, 0);
    }
    this.burningProps.clear();
  }
}
