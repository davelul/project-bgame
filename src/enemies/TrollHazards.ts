/**
 * Det The Troll sender etter deg: kampesteiner og trestammer som flyr i en
 * bue og så ruller mot deg, linjer med steinpigger som skyter opp av bakken,
 * og bølger langs bakken fra klubbeslaget og (i fase to) fra skrittene hans.
 *
 * - Kampesteinene er for store til å hoppe over: gå unna.
 * - Stammene og bølgene kan du hoppe over.
 * - Piggene varsles med sprekker i bakken først.
 *
 * Alt er malt i samme stil som trollet: myke former med blekkstrek rundt,
 * og tegnede støvskyer og jordklumper (se spiderBoss/strokes). Piggene og
 * sprekkene tegnes med hver sin InstancedMesh.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrollBossSounds } from '../audio/TrollBossSounds';
import { createRng, range } from '../core/random';
import { curve, ramp, tube } from '../player/apprentice/build';
import { boulder } from '../world/painted/boulder';
import { addOutline } from '../world/painted/outline';
import { solidPaint } from '../world/painted/paint';
import { arc } from './kingMath';
import type { MonsterWorld } from './Monster';
import { plain, tint } from './spiderBoss/shapes';
import { CHUNK, PUFF, Strokes } from './spiderBoss/strokes';
import { logHits, TROLL_BOSS, waveHits } from './trollBossMath';

const B = TROLL_BOSS;
const MAX_BOULDERS = 4;
const MAX_LOGS = 3;
const MAX_SPIKES = 128;
const MAX_WAVES = 8;
const WAVE_SEGMENTS = 96;
const WAVE_ROWS = 5;
const STONE = new THREE.Color('#8d8b86');
const STONE_EDGE = new THREE.Color('#33312e');
const DIRT = new THREE.Color('#6d5438');
const DIRT_EDGE = new THREE.Color('#2e2118');
const DUST = new THREE.Color('#c9b894');
const DUST_EDGE = new THREE.Color('#6b5a40');
const EMBER = new THREE.Color('#ffb040');
const EMBER_EDGE = new THREE.Color('#c2410c');
const INK = '#2b2620';
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** En klynge steinpigger: én høy i midten og tre kortere som spriker ut. Høyden er 1. */
function shardGeometry(): { body: THREE.BufferGeometry; hull: THREE.BufferGeometry } {
  const rng = createRng(31);
  const parts: THREE.BufferGeometry[] = [];
  const light = new THREE.Color('#b5b2aa');
  const dark = new THREE.Color('#5d5a55');
  const shard = (h: number, r: number, x: number, z: number, lean: number, dir: number) => {
    const g = new THREE.ConeGeometry(r, h, 5, 2).translate(0, h / 2, 0);
    const pos = g.getAttribute('position');
    // Ujevn, kantete stein: hjørnene flyttes litt, og spissen står skjevt
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / h;
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const k = 1 + 0.22 * Math.sin(a * 3 + r * 40) * (1 - y);
      pos.setXYZ(i, pos.getX(i) * k + y * y * r * 0.5, pos.getY(i), pos.getZ(i) * k);
    }
    g.rotateZ(-lean).rotateY(dir).translate(x, -0.04, z);
    parts.push(g);
  };
  shard(1, 0.3, 0, 0, 0.06, 0.4);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.7;
    shard(range(rng, 0.42, 0.66), range(rng, 0.17, 0.23), Math.cos(a) * 0.26, Math.sin(a) * 0.26, range(rng, 0.3, 0.5), -a);
  }
  const merged = mergeGeometries(parts.map((g) => (g.deleteAttribute('uv'), g)))!;
  // Blekkstreken: samme form blåst litt opp (med myke normaler), tegnet fra innsiden
  const hull = merged.clone();
  hull.computeVertexNormals();
  const hp = hull.getAttribute('position');
  const hn = hull.getAttribute('normal');
  for (let i = 0; i < hp.count; i++) hp.setXYZ(i, hp.getX(i) + hn.getX(i) * 0.035, hp.getY(i) + hn.getY(i) * 0.02, hp.getZ(i) + hn.getZ(i) * 0.035);
  // Selve steinen: skarpe flater, lysest mot spissene
  const body = merged.toNonIndexed();
  body.computeVertexNormals();
  tint(body, (p, n, out) => out.copy(dark).lerp(light, Math.min(1, 0.25 + p.y * 0.7 + Math.max(0, n.x * 0.5 - n.z * 0.3) * 0.5)));
  return { body, hull };
}

const WAVE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const WAVE_FRAG = /* glsl */ `
uniform float uAlpha;
uniform vec3 uCore;
uniform vec3 uShade;
uniform vec3 uEdge;
varying vec2 vUv;
void main() {
  float u = vUv.x;
  float v = vUv.y;
  // Kanten ytterst er ujevn, som en støvsky tegnet med pensel
  float lump = 0.5 + 0.5 * sin(u * 150.0) * sin(u * 61.0 + 2.0);
  if (v > 0.93 - 0.1 * lump) discard;
  vec3 col = mix(uShade, uCore, step(0.4, v));
  float line = step(v, 0.07) + step(0.83 - 0.1 * lump, v) + step(abs(v - 0.4), 0.02);
  col = mix(col, uEdge, min(1.0, line));
  gl_FragColor = vec4(col, uAlpha);
  #include <colorspace_fragment>
}`;


/** Sprekker i bakken, tegnet på et lerret. */
function crackTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#ffffff';
  g.lineCap = 'round';
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number): void => {
    let px = x;
    let py = y;
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const nx = px + Math.cos(a) * (len / steps);
      const ny = py + Math.sin(a) * (len / steps);
      g.lineWidth = w * (1 - i / steps) + 0.6;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(nx, ny);
      g.stroke();
      px = nx;
      py = ny;
      a += (Math.random() - 0.5) * 0.8;
      if (depth > 0 && Math.random() < 0.35) branch(px, py, a + (Math.random() < 0.5 ? -1 : 1) * 0.9, len * 0.45, w * 0.6, depth - 1);
    }
  };
  for (let i = 0; i < 6; i++) branch(S / 2, S / 2, (i / 6) * Math.PI * 2 + Math.random() * 0.5, S * 0.42, 5, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface Boulder {
  mesh: THREE.Group;
  active: boolean;
  /** 0 = i lufta, 1 = ruller. */
  rolling: boolean;
  x0: number;
  y0: number;
  z0: number;
  x: number;
  z: number;
  t: number;
  flight: number;
  dirX: number;
  dirZ: number;
  rolled: number;
  hit: boolean;
  rollSound: number;
}

interface Log {
  mesh: THREE.Group;
  active: boolean;
  rolling: boolean;
  x0: number;
  y0: number;
  z0: number;
  x: number;
  z: number;
  t: number;
  flight: number;
  /** Retningen den ruller (vannrett), og stammen ligger på tvers av den. */
  dirX: number;
  dirZ: number;
  rolled: number;
  spin: number;
  hit: boolean;
  /** Etter at den har stoppet: synker ned i bakken. */
  fade: number;
  rollSound: number;
}

interface Spike {
  x: number;
  z: number;
  /** Tid til den skyter opp (negativ = har skutt opp). */
  t: number;
  age: number;
  hit: boolean;
  spin: number;
  tilt: number;
  scale: number;
  y: number;
}

interface Wave {
  mesh: THREE.Mesh;
  pos: THREE.BufferAttribute;
  r: number;
  x: number;
  z: number;
  max: number;
  damage: number;
  height: number;
  hit: boolean;
  /** Glødende (skrittene til steinkjempen), og når neste støvsky kommer. */
  hot: boolean;
  puff: number;
}

export class TrollHazards {
  readonly group = new THREE.Group();
  private readonly boulders: Boulder[] = [];
  private readonly logs: Log[] = [];
  private readonly spikes: Spike[] = [];
  private readonly waves: Wave[] = [];
  private readonly spikeMesh: THREE.InstancedMesh;
  private readonly spikeHull: THREE.InstancedMesh;
  /** Tegnet støv, jord og steinsprut (ett tegnekall). */
  private readonly strokes = new Strokes(700);
  private readonly hitFrom = new THREE.Vector3();
  private readonly crackMesh: THREE.InstancedMesh;
  private readonly crackMat: THREE.MeshBasicMaterial;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly col = new THREE.Color();
  private readonly disposables: { dispose(): void }[] = [];

  constructor(private readonly sounds: TrollBossSounds) {
    this.group.name = 'troll-hazards';
    const rng = createRng(77);
    const own = <T extends { dispose(): void }>(x: T): T => (this.disposables.push(x), x);
    const paint = (o: Parameters<typeof solidPaint>[1] = {}) => own(solidPaint('#ffffff', { wrap: 0.55, shade: 0.55, rim: 0.15, ...o }, { vertexColors: true }));
    // Steinen males som steinene på trollets rygg, så den ikke blir blå i skyggen
    const stoneMat = own(new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: ramp }));
    const mossMat = own(solidPaint('#4f7a34', { wrap: 0.7, shade: 0.6 }));
    const barkMat = paint();
    const woodMat = paint({ shade: 0.7 });
    const needleMat = own(new THREE.MeshToonMaterial({ color: '#3a7a44', gradientMap: ramp, side: THREE.DoubleSide }));

    // Kampesteinene: en rund, ujevn stein med flekker i flere gråtoner og moseputer på toppen
    const grey = [new THREE.Color('#8d8f8c'), new THREE.Color('#74777a'), new THREE.Color('#a3a199')];
    for (let i = 0; i < MAX_BOULDERS; i++) {
      const g = new THREE.Group();
      const r = B.boulderRadius;
      const geo = own(boulder(rng, r, 0.94, 3));
      geo.computeVertexNormals();
      const seed = rng() * 10;
      tint(geo, (p, _n, out) => {
        const k = Math.sin(p.x * 2.3 + seed) * Math.sin(p.y * 2.9 + seed * 1.7) * Math.sin(p.z * 2.1 - seed);
        out.copy(k > 0.25 ? grey[2]! : k < -0.3 ? grey[1]! : grey[0]!);
      });
      const rock = new THREE.Mesh(geo, stoneMat);
      rock.castShadow = true;
      g.add(addOutline(rock, 0.045, INK));
      for (const [a, up, size] of [[0.4, 0.82, 0.5], [2.6, 0.6, 0.38], [4.4, 0.3, 0.3]] as const) {
        const mg = own(boulder(rng, r * size, 0.4, 2));
        mg.computeVertexNormals();
        const moss = new THREE.Mesh(mg, mossMat);
        const side = Math.sqrt(1 - up * up);
        moss.position.set(Math.cos(a) * side * r * 0.86, up * r * 0.84, Math.sin(a) * side * r * 0.86);
        moss.quaternion.setFromUnitVectors(v3(0, 1, 0), moss.position.clone().normalize());
        g.add(addOutline(moss, 0.03, '#1f3317'));
      }
      g.visible = false;
      this.group.add(g);
      this.boulders.push({ mesh: g, active: false, rolling: false, x0: 0, y0: 0, z0: 0, x: 0, z: 0, t: 0, flight: 1, dirX: 0, dirZ: 1, rolled: 0, hit: false, rollSound: 0 });
    }

    // Stammene: en hel furu rykket opp med rota, liggende langs x: røtter i den ene enden, litt bar igjen i den andre
    {
      const L = B.treeLength;
      const r = B.treeRadius;
      const barkLight = new THREE.Color('#7a5a3e');
      const barkDark = new THREE.Color('#4a3626');
      const bark: THREE.BufferGeometry[] = [];
      const trunk = tube(curve([v3(-L / 2, 0, 0), v3(-L / 6, 0.03, 0.02), v3(L / 6, -0.02, -0.03), v3(L / 2, 0, 0)], 22), (t) => r * (1.16 - 0.34 * t + 0.05 * Math.sin(t * 31)), 10);
      bark.push(plain(trunk));
      // Avbrukne greinstumper
      for (const [t, a] of [[0.3, 0.5], [0.45, 2.8], [0.58, 4.4], [0.72, 1.6], [0.84, 3.6]] as const) {
        const x = -L / 2 + L * t;
        const d = v3(0.25, Math.cos(a), Math.sin(a)).normalize();
        const from = v3(x, d.y * r * 0.7, d.z * r * 0.7);
        bark.push(plain(tube([from, from.clone().addScaledVector(d, 0.35), from.clone().addScaledVector(d, 0.6).add(v3(0.1, 0, 0))], (u) => 0.11 * (1 - u * 0.5), 6)));
      }
      // Røttene spriker ut fra rotenden
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + range(rng, -0.2, 0.2);
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const out = range(rng, 0.7, 1.15);
        bark.push(plain(tube(curve([v3(-L / 2 + 0.25, c * r * 0.6, sn * r * 0.6), v3(-L / 2 - 0.2, c * r * 1.5, sn * r * 1.5), v3(-L / 2 - 0.55, c * out * 1.3, sn * out * 1.3), v3(-L / 2 - 0.5 - out * 0.5, c * out * 1.75 + 0.1, sn * out * 1.75)], 10), (u) => 0.16 * (1 - u * 0.85), 6)));
      }
      const barkGeo = own(mergeGeometries(bark.map((b) => (b.deleteAttribute('uv'), b)))!);
      barkGeo.computeVertexNormals();
      tint(barkGeo, (p, _n, out) => out.copy(barkLight).lerp(barkDark, 0.5 + 0.5 * Math.sin(Math.atan2(p.z, p.y) * 7 + p.x * 1.3)));
      // Bruddflaten i toppen: lyst ved med årringer
      const cap = own(new THREE.CircleGeometry(r * 0.84, 14).rotateY(Math.PI / 2).translate(L / 2, 0, 0));
      const woodLight = new THREE.Color('#e3c58f');
      const woodDark = new THREE.Color('#b08a55');
      tint(cap, (p, _n, out) => out.copy(woodLight).lerp(woodDark, 0.5 + 0.5 * Math.sin(Math.hypot(p.y, p.z) * 38)));
      // Litt bar igjen nær toppen
      const tufts: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 3; k++) {
        const c = new THREE.ConeGeometry(r * (1.7 - k * 0.25), 1.3, 18, 2, true);
        const cp = c.getAttribute('position');
        for (let i = 0; i < cp.count; i++) {
          const a = Math.atan2(cp.getZ(i), cp.getX(i));
          if (cp.getY(i) < 0) cp.setXYZ(i, cp.getX(i) * (1 + 0.2 * Math.sin(a * 5 + k)), cp.getY(i) - 0.14 * Math.sin(a * 5 + k), cp.getZ(i) * (1 + 0.2 * Math.sin(a * 5 + k)));
        }
        c.rotateZ(-Math.PI / 2).translate(L / 2 - 1.1 - k * 0.8, 0, 0);
        c.deleteAttribute('uv');
        tufts.push(c);
      }
      const needleGeo = own(mergeGeometries(tufts)!);
      needleGeo.computeVertexNormals();
      for (let i = 0; i < MAX_LOGS; i++) {
        const g = new THREE.Group();
        const spinner = new THREE.Group();
        g.add(spinner);
        const trunkMesh = new THREE.Mesh(barkGeo, barkMat);
        trunkMesh.castShadow = true;
        spinner.add(addOutline(trunkMesh, 0.04, '#33241a'), new THREE.Mesh(cap, woodMat), addOutline(new THREE.Mesh(needleGeo, needleMat), 0.035, '#16301f'));
        g.visible = false;
        this.group.add(g);
        this.logs.push({ mesh: g, active: false, rolling: false, x0: 0, y0: 0, z0: 0, x: 0, z: 0, t: 0, flight: 1, dirX: 0, dirZ: 1, rolled: 0, spin: 0, hit: false, fade: 0, rollSound: 0 });
      }
    }

    // Steinpiggene og sprekkene
    const shards = shardGeometry();
    const spikeMat = new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: ramp });
    this.spikeMesh = new THREE.InstancedMesh(shards.body, spikeMat, MAX_SPIKES);
    this.spikeMesh.count = 0;
    this.spikeMesh.castShadow = true;
    this.spikeMesh.frustumCulled = false;
    const hullMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
    this.spikeHull = new THREE.InstancedMesh(shards.hull, hullMat, MAX_SPIKES);
    this.spikeHull.count = 0;
    this.spikeHull.frustumCulled = false;
    this.group.add(this.spikeMesh, this.spikeHull, this.strokes.mesh);
    this.disposables.push(shards.body, shards.hull, spikeMat, hullMat);
    this.crackMat = new THREE.MeshBasicMaterial({ map: crackTexture(), color: '#1e1610', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.crackMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.crackMat, MAX_SPIKES);
    this.crackMesh.count = 0;
    this.crackMesh.frustumCulled = false;
    this.crackMesh.renderOrder = 3;
    this.group.add(this.crackMesh);
    this.disposables.push(this.crackMat, this.crackMesh.geometry, this.crackMat.map!);

    // Bølgene: en lav voll av støv som ruller utover. Samme rutenett for alle, bare punktene flyttes.
    const index: number[] = [];
    const uv = new Float32Array((WAVE_SEGMENTS + 1) * WAVE_ROWS * 2);
    for (let s = 0; s <= WAVE_SEGMENTS; s++) {
      for (let row = 0; row < WAVE_ROWS; row++) {
        uv[(s * WAVE_ROWS + row) * 2] = s / WAVE_SEGMENTS;
        uv[(s * WAVE_ROWS + row) * 2 + 1] = row / (WAVE_ROWS - 1);
      }
      if (s === WAVE_SEGMENTS) break;
      for (let row = 0; row < WAVE_ROWS - 1; row++) {
        const a = s * WAVE_ROWS + row;
        const b = (s + 1) * WAVE_ROWS + row;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    for (let i = 0; i < MAX_WAVES; i++) {
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array((WAVE_SEGMENTS + 1) * WAVE_ROWS * 3), 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', pos);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(index);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uAlpha: { value: 1 }, uCore: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() } },
        vertexShader: WAVE_VERT,
        fragmentShader: WAVE_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.waves.push({ mesh, pos, r: -1, x: 0, z: 0, max: 0, damage: 0, height: 0, hit: false, hot: false, puff: 0 });
    }
  }

  // --- Kampesteiner ------------------------------------------------------------

  /** Kaster en kampestein fra `from` som lander på (tx, tz) og ruller videre mot deg. */
  throwBoulder(from: THREE.Vector3, tx: number, tz: number): void {
    let b = this.boulders.find((x) => !x.active);
    if (!b) b = this.boulders.reduce((a, x) => (x.rolled > a.rolled ? x : a));
    b.active = true;
    b.rolling = false;
    b.x0 = from.x;
    b.y0 = from.y;
    b.z0 = from.z;
    b.x = tx;
    b.z = tz;
    b.t = 0;
    b.flight = B.boulderFlight;
    b.rolled = 0;
    b.hit = false;
    b.mesh.visible = true;
    b.mesh.position.copy(from);
  }

  // --- Trestammer -------------------------------------------------------------

  /** Kaster en trestamme som lander på (tx, tz) og ruller videre mot deg. */
  throwLog(from: THREE.Vector3, tx: number, tz: number): void {
    let l = this.logs.find((x) => !x.active);
    if (!l) l = this.logs.reduce((a, x) => (x.rolled > a.rolled ? x : a));
    l.active = true;
    l.rolling = false;
    l.x0 = from.x;
    l.y0 = from.y;
    l.z0 = from.z;
    l.x = tx;
    l.z = tz;
    l.t = 0;
    l.flight = B.treeFlight;
    l.rolled = 0;
    l.spin = 0;
    l.hit = false;
    l.fade = 0;
    const dx = tx - from.x;
    const dz = tz - from.z;
    const d = Math.hypot(dx, dz) || 1;
    l.dirX = dx / d;
    l.dirZ = dz / d;
    l.mesh.visible = true;
    l.mesh.position.copy(from);
    l.mesh.scale.setScalar(1);
  }

  // --- Steinpigger ------------------------------------------------------------

  /** Piggene i en linje (fra `spikeLine`): sprekker først, så skyter de opp. */
  spikeLine(points: { x: number; z: number; t: number }[], w: MonsterWorld): void {
    for (const pt of points) {
      if (this.spikes.length >= MAX_SPIKES) this.spikes.shift();
      this.spikes.push({ x: pt.x, z: pt.z, t: pt.t + B.spikeWarn, age: 0, hit: false, spin: w.rng() * Math.PI * 2, tilt: (w.rng() - 0.5) * 0.35, scale: 0.8 + w.rng() * 0.45, y: w.groundAt(pt.x, pt.z) });
    }
    const first = points[0];
    if (first) this.sounds.crack(first.x, w.groundAt(first.x, first.z), first.z);
  }

  // --- Bølger -----------------------------------------------------------------

  /** En bølge langs bakken fra (x, z), som starter `r0` fra midten og går til `max`. `hot`: glødende (steinkjempens skritt). */
  wave(x: number, z: number, r0: number, max: number, damage: number, height: number, hot = false): void {
    let q = this.waves.find((v) => v.r < 0);
    if (!q) q = this.waves.reduce((a, v) => (v.r / v.max > a.r / a.max ? v : a));
    q.r = r0;
    q.x = x;
    q.z = z;
    q.max = max;
    q.damage = damage;
    q.height = height;
    q.hit = false;
    q.hot = hot;
    q.puff = 0;
    const u = (q.mesh.material as THREE.ShaderMaterial).uniforms;
    (u.uCore!.value as THREE.Color).set(hot ? '#ffc65a' : '#e6d8b4');
    (u.uShade!.value as THREE.Color).set(hot ? '#f0791c' : '#b9a67e');
    (u.uEdge!.value as THREE.Color).set(hot ? '#8a2a08' : '#5e4f38');
  }

  // --- Hvert steg -------------------------------------------------------------

  step(dt: number, w: MonsterWorld): void {
    const px = w.player.x;
    const pz = w.player.z;
    const above = w.player.y - w.groundAt(px, pz);
    const maxHp = w.playerMaxHp;
    this.strokes.update(dt);

    for (const b of this.boulders) {
      if (!b.active) continue;
      const r = B.boulderRadius;
      if (!b.rolling) {
        b.t += dt;
        const k = Math.min(1, b.t / b.flight);
        const gy = w.groundAt(b.x, b.z) + r * 0.9;
        b.mesh.position.set(b.x0 + (b.x - b.x0) * k, b.y0 + (gy - b.y0) * k + arc(b.t, b.flight, 4), b.z0 + (b.z - b.z0) * k);
        b.mesh.rotation.x += dt * 4;
        if (k >= 1) {
          b.rolling = true;
          // Ruller mot der du er nå
          const dx = px - b.x;
          const dz = pz - b.z;
          const d = Math.hypot(dx, dz) || 1;
          b.dirX = dx / d;
          b.dirZ = dz / d;
          this.sounds.thud(b.x, gy, b.z, false);
          w.shake(0.35, b.x, b.z);
          this.dustBurst(w, b.x, b.z, 1);
          if (w.playerAlive && Math.hypot(px - b.x, pz - b.z) < r + 0.6 && above < r * 1.6) this.hitPlayer(w, B.boulderDamage * maxHp, b.x, b.z, 10);
        }
        continue;
      }
      // Ruller langs bakken
      const step = B.boulderRoll * dt;
      b.x += b.dirX * step;
      b.z += b.dirZ * step;
      b.rolled += step;
      const gy = w.groundAt(b.x, b.z);
      b.mesh.position.set(b.x, gy + r * 0.9, b.z);
      // Ruller rundt aksen på tvers av retningen
      this.q.setFromAxisAngle(this.p.set(b.dirZ, 0, -b.dirX), step / r);
      b.mesh.quaternion.premultiply(this.q);
      b.rollSound -= dt;
      if (b.rollSound <= 0) {
        b.rollSound = 0.22;
        this.sounds.roll(b.x, gy, b.z, false);
        this.dustBurst(w, b.x - b.dirX * r, b.z - b.dirZ * r, 0.15);
      }
      if (!b.hit && w.playerAlive && Math.hypot(px - b.x, pz - b.z) < r + 0.4 && above < r * 1.6) {
        b.hit = true;
        this.hitPlayer(w, B.boulderDamage * maxHp, b.x, b.z, 12);
      }
      if (b.rolled >= B.boulderRollDist) {
        // Smuldrer opp
        this.sounds.thud(b.x, gy, b.z, false);
        this.dustBurst(w, b.x, b.z, 1.1, true);
        b.active = false;
        b.mesh.visible = false;
      }
    }

    for (const l of this.logs) {
      if (!l.active) continue;
      const r = B.treeRadius;
      const half = B.treeLength / 2;
      if (!l.rolling) {
        l.t += dt;
        const k = Math.min(1, l.t / l.flight);
        const gy = w.groundAt(l.x, l.z) + r;
        l.mesh.position.set(l.x0 + (l.x - l.x0) * k, l.y0 + (gy - l.y0) * k + arc(l.t, l.flight, 5), l.z0 + (l.z - l.z0) * k);
        // Snurrer i lufta, og legger seg på tvers når den lander
        const yaw = Math.atan2(l.dirX, l.dirZ);
        l.mesh.rotation.set(0, yaw + (1 - k) * 2.5, (1 - k) * 0.6);
        if (k >= 1) {
          l.rolling = true;
          // Ruller mot der du er nå
          const dx = px - l.x;
          const dz = pz - l.z;
          const d = Math.hypot(dx, dz) || 1;
          l.dirX = dx / d;
          l.dirZ = dz / d;
          this.sounds.thud(l.x, gy, l.z, true);
          w.shake(0.3, l.x, l.z);
          for (let i = -2; i <= 2; i++) this.dustBurst(w, l.x - l.dirZ * i * 2, l.z + l.dirX * i * 2, 0.4);
        }
        continue;
      }
      const yaw = Math.atan2(l.dirX, l.dirZ);
      // Stammen ligger på tvers av retningen: x-aksen i modellen peker til siden
      l.mesh.rotation.set(0, yaw, 0);
      if (l.fade > 0) {
        l.fade += dt;
        l.mesh.position.y -= dt * 0.8;
        if (l.fade > 1.8) {
          l.active = false;
          l.mesh.visible = false;
        }
        continue;
      }
      const step = B.treeRoll * dt * Math.max(0.35, 1 - l.rolled / B.treeRollDist);
      l.x += l.dirX * step;
      l.z += l.dirZ * step;
      l.rolled += step;
      const gy = w.groundAt(l.x, l.z);
      l.mesh.position.set(l.x, gy + r, l.z);
      l.spin += step / r;
      (l.mesh.children[0] as THREE.Group).rotation.x = l.spin;
      l.rollSound -= dt;
      if (l.rollSound <= 0) {
        l.rollSound = 0.25;
        this.sounds.roll(l.x, gy, l.z, true);
        const side = (w.rng() - 0.5) * B.treeLength * 0.8;
        this.dustBurst(w, l.x - l.dirZ * side - l.dirX * r, l.z + l.dirX * side - l.dirZ * r, 0.12);
      }
      const ax = l.x - l.dirZ * half;
      const az = l.z + l.dirX * half;
      const bx = l.x + l.dirZ * half;
      const bz = l.z - l.dirX * half;
      if (!l.hit && w.playerAlive && logHits(px, pz, above, ax, az, bx, bz, r)) {
        l.hit = true;
        this.hitPlayer(w, B.treeDamage * maxHp, l.x - l.dirX, l.z - l.dirZ, 9);
      }
      if (l.rolled >= B.treeRollDist) l.fade = 0.001;
    }

    // Piggene
    let n = 0;
    let c = 0;
    for (let i = this.spikes.length - 1; i >= 0; i--) {
      const s = this.spikes[i]!;
      s.t -= dt;
      if (s.t > 0) {
        // Sprekkene vokser fram
        const k = 1 - s.t / (B.spikeWarn + 0.6);
        this.drawCrack(c++, s, Math.max(0.2, Math.min(1, k)));
        continue;
      }
      if (s.age === 0) {
        this.sounds.spike(s.x, s.y, s.z);
        this.dustBurst(w, s.x, s.z, 0.3, true);
      }
      s.age += dt;
      const rise = Math.min(1, s.age / 0.09);
      const sink = s.age > B.spikeLife ? Math.max(0, 1 - (s.age - B.spikeLife) / 0.4) : 1;
      if (sink <= 0) {
        this.spikes.splice(i, 1);
        continue;
      }
      if (!s.hit && rise < 1 && w.playerAlive && Math.hypot(px - s.x, pz - s.z) < B.spikeRadius && above < B.spikeHeight * 0.7) {
        s.hit = true;
        // Bare én pigg treffer deg per linje-bølge (de andre i nærheten teller ikke)
        for (const o of this.spikes) if (Math.hypot(o.x - s.x, o.z - s.z) < 3) o.hit = true;
        this.hitPlayer(w, B.spikeDamage * maxHp, s.x, s.z, 7);
      }
      this.drawCrack(c++, s, 1);
      this.e.set(s.tilt, s.spin, s.tilt * 0.5);
      this.q.setFromEuler(this.e);
      this.p.set(s.x, s.y - 0.3, s.z);
      const h = B.spikeHeight * s.scale * rise * sink;
      this.s.set(s.scale * 1.5, Math.max(0.01, h), s.scale * 1.5);
      this.spikeMesh.setMatrixAt(n, this.m.compose(this.p, this.q, this.s));
      this.spikeHull.setMatrixAt(n, this.m);
      this.spikeMesh.setColorAt(n, this.col.setScalar(0.8 + (s.spin % 1) * 0.25));
      n++;
    }
    this.spikeMesh.count = n;
    this.spikeHull.count = n;
    this.crackMesh.count = c;
    if (n) {
      this.spikeMesh.instanceMatrix.needsUpdate = true;
      this.spikeHull.instanceMatrix.needsUpdate = true;
      if (this.spikeMesh.instanceColor) this.spikeMesh.instanceColor.needsUpdate = true;
    }
    if (c) this.crackMesh.instanceMatrix.needsUpdate = true;

    // Bølgene
    for (const q of this.waves) {
      if (q.r < 0) continue;
      const before = q.r;
      q.r += B.waveSpeed * dt;
      const d = Math.hypot(px - q.x, pz - q.z);
      if (!q.hit && w.playerAlive && waveHits(d, before, q.r, above, B.waveWidth, Math.max(B.waveClear, q.height * 0.8))) {
        q.hit = true;
        this.hitPlayer(w, q.damage * maxHp, q.x, q.z, 8);
      }
      if (q.r > q.max) {
        q.r = -1;
        q.mesh.visible = false;
        continue;
      }
      this.shapeWave(q, w);
      // Støvskyer (eller glør) ruller med vollen
      q.puff += dt * (14 + q.r * 1.1);
      while (q.puff >= 1) {
        q.puff -= 1;
        const a = w.rng() * Math.PI * 2;
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const x = q.x + c * q.r;
        const z = q.z + sn * q.r;
        const sp = B.waveSpeed * 0.3;
        const ember = q.hot && w.rng() < 0.5;
        if (ember) this.strokes.spawn({ x, y: w.groundAt(x, z) + q.height, z, vx: c * sp, vy: 2.5 + w.rng() * 3, vz: sn * sp, gravity: 9, life: 0.35 + w.rng() * 0.25, size: 0.12 + w.rng() * 0.12, color: EMBER, edge: EMBER_EDGE, shape: CHUNK, rot: w.rng() * 6, spin: (w.rng() - 0.5) * 12 });
        else this.strokes.spawn({ x, y: w.groundAt(x, z) + q.height * 0.8, z, vx: c * sp, vy: 0.6 + w.rng() * 1.2, vz: sn * sp, drag: 2.5, life: 0.4 + w.rng() * 0.25, size: (0.45 + w.rng() * 0.4) * (0.6 + q.height), grow: 1 + w.rng() * 0.6, color: DUST, edge: DUST_EDGE, shape: PUFF, rot: (w.rng() - 0.5) * 1.2, erode: true });
      }
    }
  }

  private hitPlayer(w: MonsterWorld, amount: number, fromX: number, fromZ: number, knock: number): void {
    const px = w.player.x;
    const pz = w.player.z;
    w.hurtPlayer(amount, this.hitFrom.set(fromX, w.player.y + 1, fromZ));
    const dx = px - fromX;
    const dz = pz - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    w.knockPlayer((dx / d) * knock, (dz / d) * knock);
  }

  private drawCrack(i: number, s: Spike, k: number): void {
    this.q.setFromAxisAngle(this.p.set(0, 1, 0), s.spin);
    this.p.set(s.x, s.y + 0.06, s.z);
    const r = 1.5 * s.scale * k;
    this.s.set(r, 1, r);
    this.crackMesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
  }

  private shapeWave(q: Wave, w: MonsterWorld): void {
    const a = q.pos.array as Float32Array;
    const wide = B.waveWidth * 1.5;
    const h = q.height * 1.5;
    // Vollens tverrsnitt, innenfra og ut: [hvor langt bak fronten, hvor høyt]
    const rows: [number, number][] = [[1, 0], [0.6, 0.8], [0.32, 1], [0.1, 0.55], [-0.08, 0]];
    for (let s = 0; s <= WAVE_SEGMENTS; s++) {
      const ang = (s / WAVE_SEGMENTS) * Math.PI * 2;
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      // Kammen er klumpete, og klumpene vandrer mens den ruller
      const lump = 1 + 0.3 * Math.sin(ang * 23 + q.r * 0.9) * Math.sin(ang * 9 - q.r * 0.5);
      for (let row = 0; row < WAVE_ROWS; row++) {
        const [back, up] = rows[row]!;
        const rr = Math.max(0.15, q.r - wide * back);
        const x = q.x + c * rr;
        const z = q.z + sn * rr;
        const o = (s * WAVE_ROWS + row) * 3;
        a[o] = x;
        a[o + 1] = w.groundAt(x, z) + 0.05 + h * up * lump;
        a[o + 2] = z;
      }
    }
    q.pos.needsUpdate = true;
    q.mesh.visible = true;
    const k = q.r / q.max;
    (q.mesh.material as THREE.ShaderMaterial).uniforms.uAlpha!.value = 0.95 * (1 - k * k * k);
  }

  /** Tegnede støvskyer som ruller utover, og jord (eller steinflak) som sprutes opp. `power` 1 = en kampestein som lander. */
  private dustBurst(w: MonsterWorld, x: number, z: number, power: number, stone = false): void {
    const y = w.groundAt(x, z);
    const r = w.rng;
    const puffs = Math.round(2 + 9 * power);
    const start = r() * Math.PI * 2;
    for (let i = 0; i < puffs; i++) {
      const a = start + (i / puffs) * Math.PI * 2 + (r() - 0.5) * 0.5;
      const sp = (2.5 + r() * 4) * (0.5 + power);
      this.strokes.spawn({ x: x + Math.cos(a) * 0.4, y: y + 0.35, z: z + Math.sin(a) * 0.4, vx: Math.cos(a) * sp, vy: 0.8 + r() * 2 * power, vz: Math.sin(a) * sp, drag: 3, life: 0.6 + r() * 0.45, size: (0.6 + r() * 0.45) * (0.55 + 0.6 * power), grow: 1.1 + r() * 0.7, color: DUST, edge: DUST_EDGE, shape: PUFF, rot: (r() - 0.5) * 1.2, erode: true });
    }
    const chunks = Math.round(1 + 12 * power);
    for (let i = 0; i < chunks; i++) {
      const a = r() * Math.PI * 2;
      const sp = (1.5 + r() * 5) * (0.4 + power * 0.7);
      const rock = stone || r() < 0.3;
      this.strokes.spawn({ x, y: y + 0.2, z, vx: Math.cos(a) * sp, vy: (4 + r() * 7) * (0.5 + power * 0.5), vz: Math.sin(a) * sp, gravity: 22, life: 0.6 + r() * 0.45, size: (0.2 + r() * 0.26) * (0.7 + 0.4 * power), color: rock ? STONE : DIRT, edge: rock ? STONE_EDGE : DIRT_EDGE, shape: CHUNK, rot: r() * 6, spin: (r() - 0.5) * 16 });
    }
  }

  /** Sjefen er slått (eller ny runde): alt forsvinner. */
  clear(): void {
    for (const b of this.boulders) {
      b.active = false;
      b.mesh.visible = false;
    }
    for (const l of this.logs) {
      l.active = false;
      l.mesh.visible = false;
    }
    this.spikes.length = 0;
    this.spikeMesh.count = 0;
    this.spikeHull.count = 0;
    this.crackMesh.count = 0;
    this.strokes.clear();
    for (const q of this.waves) {
      q.r = -1;
      q.mesh.visible = false;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.strokes.dispose();
    for (const q of this.waves) {
      q.mesh.geometry.dispose();
      (q.mesh.material as THREE.Material).dispose();
    }
  }
}
