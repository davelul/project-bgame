/**
 * Nettet til The Spider: klumpene hun skyter ut i en volley, nettene de
 * blir til på bakken (blir liggende til hun er slått), og nettveggene hun
 * spinner rundt deg i fase to.
 *
 * - Går du inn i et nett, eller en klump lander rett på deg, sitter du
 *   fast. Du river deg løs ved å trykke på bevegelsestastene noen ganger,
 *   og nettet du satt i rives i stykker.
 * - Ild (ildkule, meteor, lyn eller brennende gress) brenner nettene bort.
 * - Veggene stenger veien, men har åpninger. Smell river dem ned (ild best).
 *
 * Alle nettene på bakken tegnes med én InstancedMesh.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Explosion } from '../magic/blast';
import { GROUP, groups } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { MonsterWorld } from './Monster';
import { arc } from './kingMath';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { curve, tube } from '../player/apprentice/build';
import { addOutline } from '../world/painted/outline';
import { solidPaint } from '../world/painted/paint';
import { DROP, PUFF, Strokes } from './spiderBoss/strokes';
import { segmentDistance, SPIDER_BOSS } from './spiderBossMath';

const MAX_BLOBS = 16;
const SILK = new THREE.Color('#f3efff');
const SILK_EDGE = new THREE.Color('#8f8ac0');

/** Et rundt edderkoppnett tegnet på et lerret: eiker og en spiral. */
function roundWeb(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(S / 2, S / 2);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineCap = 'round';
  const spokes = 13;
  const ang: number[] = [];
  for (let i = 0; i < spokes; i++) ang.push((i / spokes) * Math.PI * 2 + Math.sin(i * 7.1) * 0.12);
  g.lineWidth = 3;
  for (const a of ang) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos(a) * S * 0.49, Math.sin(a) * S * 0.49);
    g.stroke();
  }
  // Spiralen: rette tråder fra eike til eike, litt slakke
  g.lineWidth = 2;
  for (let ring = 0; ring < 11; ring++) {
    const r0 = 12 + ring * 10.5;
    g.beginPath();
    for (let i = 0; i <= spokes; i++) {
      const a = ang[i % spokes]!;
      const r = r0 + (i / spokes) * 10.5;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else {
        const am = (a + ang[(i - 1) % spokes]!) / 2 + (i === spokes ? Math.PI : 0);
        g.quadraticCurveTo(Math.cos(am) * r * 0.9, Math.sin(am) * r * 0.9, x, y);
      }
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Varselet der en nettklump skal lande: en sølvhvit spiral med noen løse tråder, malt med pensel. */
function spiralRing(): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(S / 2, S / 2);
  g.lineCap = 'round';
  // Et svakt fyll, så ringen synes mot gresset
  const fill = g.createRadialGradient(0, 0, S * 0.2, 0, 0, S * 0.47);
  fill.addColorStop(0, 'rgba(255,255,255,0)');
  fill.addColorStop(1, 'rgba(255,255,255,0.22)');
  g.fillStyle = fill;
  g.beginPath();
  g.arc(0, 0, S * 0.47, 0, Math.PI * 2);
  g.fill();
  // Spiralen: to og en halv runde som blir tykkere utover
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  for (let i = 0; i < 150; i++) {
    const a0 = (i / 150) * Math.PI * 5;
    const a1 = ((i + 1.4) / 150) * Math.PI * 5;
    const r0 = S * (0.14 + 0.3 * (i / 150));
    const r1 = S * (0.14 + 0.3 * ((i + 1.4) / 150));
    g.lineWidth = 1.5 + 5 * (i / 150) + Math.sin(i * 0.7) * 1.2;
    g.beginPath();
    g.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
    g.lineTo(Math.cos(a1) * r1, Math.sin(a1) * r1);
    g.stroke();
  }
  // Ytterkanten i korte, ujevne strøk
  let a = 0;
  let k = 0;
  while (a < Math.PI * 2) {
    const len = 0.35 + ((k * 37) % 10) / 14;
    g.lineWidth = 5 + ((k * 13) % 7);
    g.beginPath();
    g.arc(0, 0, S * 0.455, a, a + len);
    g.stroke();
    a += len + 0.1;
    k++;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** En nettklump i flukt: en myk silkedråpe (rund foran, spiss bak) med korte trådstumper etter seg. Flyr langs +z. */
function blobGeometry(): THREE.BufferGeometry {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const parts: THREE.BufferGeometry[] = [];
  const drop = new THREE.LatheGeometry([[0.001, 0.46], [0.2, 0.42], [0.36, 0.28], [0.42, 0.06], [0.38, -0.18], [0.26, -0.42], [0.13, -0.7], [0.04, -0.98], [0.001, -1.1]].map(([r, y]) => new THREE.Vector2(r!, y!)), 14);
  drop.rotateX(Math.PI / 2);
  drop.computeVertexNormals();
  parts.push(drop.toNonIndexed());
  // Trådstumper som henger etter
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const r = 0.26;
    const t = tube(curve([v(Math.cos(a) * r, Math.sin(a) * r, -0.3), v(Math.cos(a + 0.4) * r * 1.25, Math.sin(a + 0.4) * r * 1.25, -0.8), v(Math.cos(a + 0.9) * r * 0.9, Math.sin(a + 0.9) * r * 0.9, -1.3 - (i % 2) * 0.3)], 8), (k) => 0.04 * (1 - k) + 0.008, 5);
    parts.push(t.toNonIndexed());
  }
  for (const g of parts) g.deleteAttribute('uv');
  return mergeGeometries(parts)!;
}

/** Vegg-nett: loddrette tråder, kryssende skråtråder og noen tykke dotter. Gjentas bortover. */
function wallWeb(): THREE.CanvasTexture {
  const W = 256;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineCap = 'round';
  // Et tynt lag silke bak trådene, så veggen synes på avstand
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.fillRect(0, 0, W, H);
  g.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    const x = (i / 4) * W;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + 10, H * 0.35, x - 10, H * 0.65, x, H);
    g.stroke();
  }
  g.lineWidth = 2.6;
  for (let i = -4; i <= 8; i++) {
    g.beginPath();
    g.moveTo((i / 4) * W, 0);
    g.lineTo((i / 4) * W + W * 0.6, H);
    g.stroke();
    g.beginPath();
    g.moveTo((i / 4) * W + W * 0.6, 0);
    g.lineTo((i / 4) * W, H);
    g.stroke();
  }
  // Tykke silkedotter der trådene krysser
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.ellipse(((i * 97) % W) + 8, ((i * 61) % H) + 10, 7, 5, i, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

interface Blob {
  mesh: THREE.Mesh;
  warn: THREE.Mesh;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  z1: number;
  t: number;
  flight: number;
  active: boolean;
}

interface Patch {
  x: number;
  z: number;
  r: number;
  t: number;
  spin: number;
}

interface Wall {
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  hp: number;
  t: number;
}

export class SpiderWebs {
  readonly group = new THREE.Group();
  /** Et nett landet (lyd). */
  onLand?: (x: number, y: number, z: number) => void;
  /** En vegg ble revet ned eller brent (lyd). */
  onBreak?: (x: number, y: number, z: number) => void;
  /** Du ble sittende fast (lyd/effekt). */
  onStuck?: (x: number, y: number, z: number) => void;
  /** Du rykket i nettet (lyd). */
  onStruggle?: (x: number, y: number, z: number) => void;

  private readonly patches: Patch[] = [];
  private readonly patchMesh: THREE.InstancedMesh;
  private readonly blobs: Blob[] = [];
  private readonly walls: Wall[] = [];
  private readonly wallMat: THREE.MeshBasicMaterial;
  private next = 0;
  /** Trykk som gjenstår før du er løs (0 = fri). */
  private pressesLeft = 0;
  /** Tid igjen før du kan sette deg fast igjen (s). */
  private graceT = 0;
  /** Nettet du sitter i (rives når du kommer løs). */
  private holdX = 0;
  private holdZ = 0;
  private world: MonsterWorld | null = null;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();
  private readonly n = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  /** Tegnede silkedotter og tråder (når en klump lander eller et nett rives). */
  private readonly puffs = new Strokes(120);

  /** Et puff av silke: noen dotter langs bakken og tråder som spruter opp. */
  private puff(x: number, y: number, z: number, size: number, rng: () => number): void {
    const n = Math.round(5 * size);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng();
      const sp = (2.5 + rng() * 2.5) * size;
      this.puffs.spawn({ x, y: y + 0.3, z, vx: Math.cos(a) * sp, vy: 0.6 + rng() * 1.4, vz: Math.sin(a) * sp, drag: 3, life: 0.45 + rng() * 0.3, size: 0.4 * size, grow: (0.9 + rng() * 0.5) * size, color: SILK, edge: SILK_EDGE, shape: PUFF, rot: rng() * 3, erode: true });
    }
    for (let i = 0; i < n + 2; i++) {
      const a = rng() * Math.PI * 2;
      const sp = (2 + rng() * 4) * size;
      this.puffs.spawn({ x, y: y + 0.3, z, vx: Math.cos(a) * sp, vy: 3 + rng() * 5, vz: Math.sin(a) * sp, gravity: 16, life: 0.35 + rng() * 0.25, size: 0.14 + rng() * 0.12, color: SILK, edge: SILK_EDGE, shape: DROP, stretch: 2.8 });
    }
  }

  constructor(private readonly physics: PhysicsWorld) {
    this.group.add(this.puffs.mesh);
    this.group.name = 'spider-webs';
    const patchMat = new THREE.MeshBasicMaterial({
      map: roundWeb(),
      color: SILK,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.patchMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), patchMat, SPIDER_BOSS.webMax);
    this.patchMesh.count = 0;
    this.patchMesh.frustumCulled = false;
    this.patchMesh.renderOrder = 3;
    this.group.add(this.patchMesh);

    const blobGeo = blobGeometry();
    const blobMat = solidPaint('#f4f0ff', { wrap: 0.75, shade: 0.72, gloss: 0.4, rim: 0.4 }, { emissive: '#e6e0fa', emissiveIntensity: 1 });
    const warnGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const warnMap = spiralRing();
    for (let i = 0; i < MAX_BLOBS; i++) {
      const mesh = addOutline(new THREE.Mesh(blobGeo, blobMat), 0.03, '#8f88b8');
      mesh.castShadow = true;
      const warn = new THREE.Mesh(
        warnGeo,
        new THREE.MeshBasicMaterial({ map: warnMap, color: '#f3f6ff', transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      );
      warn.renderOrder = 4;
      mesh.visible = warn.visible = false;
      this.group.add(mesh, warn);
      this.blobs.push({ mesh, warn, x0: 0, y0: 0, z0: 0, x1: 0, z1: 0, t: 0, flight: 1, active: false });
    }
    this.wallMat = new THREE.MeshBasicMaterial({ map: wallWeb(), color: SILK, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.95 });
  }

  /** Sitter du fast i et nett akkurat nå? */
  get stuck(): boolean {
    return this.pressesLeft > 0;
  }

  /** Hvor langt du har kommet med å rive deg løs (0–1). */
  get struggleProgress(): number {
    return this.pressesLeft > 0 ? 1 - this.pressesLeft / SPIDER_BOSS.webBreak : 0;
  }

  private root(x: number, y: number, z: number, nx: number, nz: number): void {
    this.pressesLeft = Math.max(1, Math.round(SPIDER_BOSS.webBreak));
    this.holdX = nx;
    this.holdZ = nz;
    this.onStuck?.(x, y, z);
  }

  /** Et trykk på en bevegelsestast mens du sitter fast. Gir true når du kom løs. */
  struggle(): boolean {
    const w = this.world;
    if (this.pressesLeft <= 0 || !w) return false;
    this.pressesLeft--;
    const px = w.player.x;
    const pz = w.player.z;
    const gy = w.groundAt(px, pz);
    this.onStruggle?.(px, gy, pz);
    this.puff(px, gy, pz, 0.5, w.rng);
    if (this.pressesLeft > 0) return false;
    // Løs! Nettet du satt i rives i stykker
    this.graceT = SPIDER_BOSS.webGrace;
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const p = this.patches[i]!;
      if (Math.hypot(p.x - this.holdX, p.z - this.holdZ) < 0.01) {
        this.removePatch(i, w);
        break;
      }
    }
    this.onBreak?.(px, gy, pz);
    this.puff(px, gy, pz, 1.3, w.rng);
    return true;
  }

  get wallCount(): number {
    return this.walls.length;
  }

  // --- Klumpene ------------------------------------------------------------

  /** Skyter en nettklump fra (x, y, z) som lander på (tx, tz) etter `flight` s. */
  shoot(x: number, y: number, z: number, tx: number, tz: number, flight: number, w: MonsterWorld): void {
    const b = this.blobs.find((q) => !q.active) ?? this.blobs[0]!;
    Object.assign(b, { x0: x, y0: y, z0: z, x1: tx, z1: tz, t: 0, flight, active: true });
    b.mesh.visible = b.warn.visible = true;
    b.mesh.position.set(x, y, z);
    const gy = w.groundAt(tx, tz);
    b.warn.position.set(tx, gy + 0.06, tz);
    b.warn.scale.setScalar(SPIDER_BOSS.webRadius);
  }

  // --- Nettene på bakken -------------------------------------------------------

  private addPatch(x: number, z: number, r: number, w: MonsterWorld): void {
    let i: number;
    if (this.patches.length < SPIDER_BOSS.webMax) {
      i = this.patches.length;
      this.patches.push({ x, z, r, t: 0, spin: w.rng() * Math.PI * 2 });
    } else {
      i = this.next;
      this.next = (this.next + 1) % SPIDER_BOSS.webMax;
      this.patches[i] = { x, z, r, t: 0, spin: w.rng() * Math.PI * 2 };
    }
    this.place(i, 0.2, w);
    this.patchMesh.count = this.patches.length;
  }

  /** Legger nettet på skrå langs bakken. */
  private place(i: number, k: number, w: MonsterWorld): void {
    const p = this.patches[i]!;
    const e = 0.6;
    this.n.set(w.groundAt(p.x - e, p.z) - w.groundAt(p.x + e, p.z), 2 * e, w.groundAt(p.x, p.z - e) - w.groundAt(p.x, p.z + e)).normalize();
    this.q.setFromUnitVectors(this.up, this.n).multiply(this.q2.setFromAxisAngle(this.up, p.spin));
    this.p.set(p.x, w.groundAt(p.x, p.z) + 0.07, p.z);
    this.s.set(p.r * k, 1, p.r * k);
    this.patchMesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
    this.patchMesh.instanceMatrix.needsUpdate = true;
  }

  private removePatch(i: number, w: MonsterWorld): void {
    // Flytt den siste hit
    const last = this.patches.length - 1;
    if (i !== last) {
      this.patches[i] = this.patches[last]!;
      this.place(i, Math.min(1, 0.2 + this.patches[i]!.t * 4), w);
    }
    this.patches.pop();
    this.next = this.next % Math.max(1, this.patches.length);
    this.patchMesh.count = this.patches.length;
  }

  // --- Veggene -------------------------------------------------------------

  /** En nettvegg fra (ax, az) til (bx, bz). */
  addWall(ax: number, az: number, bx: number, bz: number, w: MonsterWorld): void {
    const H = SPIDER_BOSS.wallHeight;
    const ya = w.groundAt(ax, az) - 0.3;
    const yb = w.groundAt(bx, bz) - 0.3;
    const len = Math.hypot(bx - ax, bz - az);
    const geo = new THREE.BufferGeometry();
    // Litt slakk i toppen (henger ned på midten)
    const seg = 6;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const k = i / seg;
      const x = ax + (bx - ax) * k;
      const z = az + (bz - az) * k;
      const y = w.groundAt(x, z) - 0.3;
      const sag = Math.sin(k * Math.PI) * 0.45;
      pos.push(x, y, z, x, y + H + 0.3 - sag, z);
      uv.push((k * len) / 3, 0, (k * len) / 3, 1);
      if (i < seg) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, this.wallMat.clone());
    mesh.renderOrder = 4;
    this.group.add(mesh);
    // En tynn, fast boks magikeren ikke kommer gjennom (kameraet går gjennom)
    const R = this.physics.rapier;
    const mx = (ax + bx) / 2;
    const mz = (az + bz) / 2;
    const my = (ya + yb) / 2 + H / 2;
    const yaw = Math.atan2(bx - ax, bz - az);
    const body = this.physics.world.createRigidBody(
      R.RigidBodyDesc.fixed()
        .setTranslation(mx, my, mz)
        .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }),
    );
    this.physics.world.createCollider(R.ColliderDesc.cuboid(0.12, H / 2 + 0.3, len / 2).setCollisionGroups(groups(GROUP.MONSTER, 0xffff)), body);
    this.walls.push({ mesh, body, ax, az, bx, bz, hp: SPIDER_BOSS.wallHp, t: 0 });
  }

  private removeWall(i: number, burst: boolean): void {
    const wl = this.walls[i]!;
    this.walls.splice(i, 1);
    this.group.remove(wl.mesh);
    wl.mesh.geometry.dispose();
    (wl.mesh.material as THREE.Material).dispose();
    if (this.physics.alive(wl.body)) this.physics.world.removeRigidBody(wl.body);
    const w = this.world;
    if (!burst || !w) return;
    // Silkefiller som drysser ned
    const mx = (wl.ax + wl.bx) / 2;
    const mz = (wl.az + wl.bz) / 2;
    const gy = w.groundAt(mx, mz);
    for (let k = 0; k < 26; k++) {
      const f = w.rng();
      const x = wl.ax + (wl.bx - wl.ax) * f;
      const z = wl.az + (wl.bz - wl.az) * f;
      w.dust.spawn({ x, y: gy + w.rng() * SPIDER_BOSS.wallHeight, z, vx: (w.rng() - 0.5) * 2, vy: 0.5 + w.rng(), vz: (w.rng() - 0.5) * 2, color: SILK, life: 0.8 + w.rng() * 0.6, size: 0.18 + w.rng() * 0.15, gravity: 1.5, drag: 1 });
    }
    this.onBreak?.(mx, gy + 1.5, mz);
  }

  /** Et smell: river ned vegger, og ild brenner nett på bakken. */
  blast(point: THREE.Vector3, e: Explosion): void {
    const fire = e.element === 'fire' || e.element === 'lightning';
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const wl = this.walls[i]!;
      const d = segmentDistance(point.x, point.z, wl.ax, wl.az, wl.bx, wl.bz);
      if (d > e.radius) continue;
      const k = d <= e.radius / 3 ? 1 : 1 - (d - e.radius / 3) / ((e.radius * 2) / 3);
      wl.hp -= e.damage * k * (fire ? 3 : 1);
      if (wl.hp <= 0) this.removeWall(i, true);
    }
    if (!fire || !this.world) return;
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const p = this.patches[i]!;
      if (Math.hypot(p.x - point.x, p.z - point.z) < e.radius + p.r) {
        this.burnPuff(p.x, p.z);
        this.removePatch(i, this.world);
      }
    }
  }

  private burnPuff(x: number, z: number): void {
    const w = this.world;
    if (!w) return;
    const y = w.groundAt(x, z);
    for (let k = 0; k < 8; k++) {
      w.dust.spawn({ x: x + (w.rng() - 0.5) * 2, y: y + 0.2, z: z + (w.rng() - 0.5) * 2, vx: 0, vy: 1 + w.rng() * 1.5, vz: 0, color: new THREE.Color('#ffb066'), life: 0.6, size: 0.2, gravity: -1, drag: 1 });
    }
  }

  // --- Hvert steg ---------------------------------------------------------------

  step(dt: number, w: MonsterWorld): void {
    this.puffs.update(dt);
    this.world = w;
    this.graceT = Math.max(0, this.graceT - dt);
    const px = w.player.x;
    const pz = w.player.z;
    const onGround = w.player.y - w.groundAt(px, pz) < 0.35;
    // Klumpene i lufta
    for (const b of this.blobs) {
      if (!b.active) continue;
      b.t += dt;
      const k = Math.min(1, b.t / b.flight);
      const gy = w.groundAt(b.x1, b.z1);
      const x = b.x0 + (b.x1 - b.x0) * k;
      const z = b.z0 + (b.z1 - b.z0) * k;
      const y = b.y0 + (gy - b.y0) * k + arc(b.t, b.flight, 5 + Math.hypot(b.x1 - b.x0, b.z1 - b.z0) * 0.25);
      // Dråpen peker dit den flyr og strekker seg med farten
      const speed = b.t > dt ? Math.hypot(x - b.mesh.position.x, y - b.mesh.position.y, z - b.mesh.position.z) / dt : 12;
      if (b.t > dt) b.mesh.lookAt(this.p.set(x * 2 - b.mesh.position.x, y * 2 - b.mesh.position.y, z * 2 - b.mesh.position.z));
      b.mesh.position.set(x, y, z);
      const stretch = 1 + Math.min(0.6, speed * 0.025);
      b.mesh.scale.set(1 / Math.sqrt(stretch), 1 / Math.sqrt(stretch), stretch);
      (b.warn.material as THREE.MeshBasicMaterial).opacity = 0.4 + 0.55 * k;
      b.warn.scale.setScalar(SPIDER_BOSS.webRadius * (1.4 - 0.4 * k));
      b.warn.rotation.y = b.t * 2.6 + b.x1;
      if (k >= 1) {
        b.active = false;
        b.mesh.visible = b.warn.visible = false;
        this.addPatch(b.x1, b.z1, SPIDER_BOSS.webRadius * (0.9 + w.rng() * 0.25), w);
        this.onLand?.(b.x1, gy, b.z1);
        this.puff(b.x1, gy, b.z1, 1, w.rng);
        if (w.playerAlive && onGround && this.pressesLeft <= 0 && Math.hypot(px - b.x1, pz - b.z1) < SPIDER_BOSS.webRadius) {
          this.root(px, w.player.y, pz, b.x1, b.z1);
        }
      }
    }
    // Nettene vokser fram, og brenner bort i brennende gress
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const p = this.patches[i]!;
      if (p.t < 0.25) {
        p.t += dt;
        this.place(i, Math.min(1, 0.2 + p.t * 4), w);
      }
      if (w.burningAt(p.x, p.z)) {
        this.burnPuff(p.x, p.z);
        this.removePatch(i, w);
      }
    }
    // Veggene tones inn når de spinnes, står en stund og forsvinner
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const wl = this.walls[i]!;
      wl.t += dt;
      const grow = Math.min(1, wl.t / 0.6);
      const mat = wl.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.95 * grow * Math.min(1, (SPIDER_BOSS.wallLife - wl.t) / 1.2);
      if (wl.t >= SPIDER_BOSS.wallLife) this.removeWall(i, false);
    }
    if (!w.playerAlive) {
      this.pressesLeft = 0;
      return;
    }
    if (this.pressesLeft > 0) {
      // Brant nettet bort mens du satt fast? Da er du løs.
      if (!this.patches.some((p) => Math.hypot(p.x - this.holdX, p.z - this.holdZ) < 0.01)) this.pressesLeft = 0;
      else w.slowPlayer(0);
    } else if (onGround && this.graceT <= 0) {
      for (const p of this.patches) {
        if (Math.hypot(px - p.x, pz - p.z) < p.r * 0.85) {
          this.root(px, w.player.y, pz, p.x, p.z);
          w.slowPlayer(0);
          break;
        }
      }
    }
  }

  /** Sjefen er slått (eller ny runde): alt nettet forsvinner. */
  clear(): void {
    for (const b of this.blobs) {
      b.active = false;
      b.mesh.visible = b.warn.visible = false;
    }
    this.patches.length = 0;
    this.patchMesh.count = 0;
    this.next = 0;
    this.pressesLeft = 0;
    this.graceT = 0;
    for (let i = this.walls.length - 1; i >= 0; i--) this.removeWall(i, false);
  }
}
