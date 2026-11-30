/**
 * Det The Troll sender etter deg: kampesteiner og trestammer som flyr i en
 * bue og så ruller mot deg, linjer med steinpigger som skyter opp av bakken,
 * og bølger langs bakken fra klubbeslaget og (i fase to) fra skrittene hans.
 *
 * - Kampesteinene er for store til å hoppe over: gå unna.
 * - Stammene og bølgene kan du hoppe over.
 * - Piggene varsles med sprekker i bakken først.
 *
 * Piggene og sprekkene tegnes med hver sin InstancedMesh.
 */
import * as THREE from 'three';
import type { TrollBossSounds } from '../audio/TrollBossSounds';
import { arc } from './kingMath';
import type { MonsterWorld } from './Monster';
import { logHits, TROLL_BOSS, waveHits } from './trollBossMath';

const B = TROLL_BOSS;
const MAX_BOULDERS = 4;
const MAX_LOGS = 3;
const MAX_SPIKES = 128;
const MAX_WAVES = 8;
const WAVE_SEGMENTS = 96;
const WAVE_ROWS = 3;
const STONE = new THREE.Color('#8a857c');
const DIRT = new THREE.Color('#8a7556');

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
}

export class TrollHazards {
  readonly group = new THREE.Group();
  private readonly boulders: Boulder[] = [];
  private readonly logs: Log[] = [];
  private readonly spikes: Spike[] = [];
  private readonly waves: Wave[] = [];
  private readonly spikeMesh: THREE.InstancedMesh;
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
    const stone = new THREE.MeshStandardMaterial({ color: '#8a857c', roughness: 0.95, flatShading: true });
    const moss = new THREE.MeshStandardMaterial({ color: '#4f7a34', roughness: 1, flatShading: true });
    const bark = new THREE.MeshStandardMaterial({ color: '#6b4a2e', roughness: 0.95, flatShading: true });
    const wood = new THREE.MeshStandardMaterial({ color: '#d9b77e', roughness: 0.8, flatShading: true });
    const needles = new THREE.MeshStandardMaterial({ color: '#2f6b3d', roughness: 0.9, flatShading: true });
    const rockGeo = new THREE.IcosahedronGeometry(1, 1);
    const lumpGeo = new THREE.IcosahedronGeometry(1, 0);
    const trunkGeo = new THREE.CylinderGeometry(1, 1.15, 1, 8).rotateZ(Math.PI / 2);
    const capGeo = new THREE.CircleGeometry(1, 8);
    const coneGeo = new THREE.ConeGeometry(1, 1, 7);
    const rootGeo = new THREE.ConeGeometry(0.25, 1, 5);
    this.disposables.push(stone, moss, bark, wood, needles, rockGeo, lumpGeo, trunkGeo, capGeo, coneGeo, rootGeo);

    // Kampesteinene: en ujevn stein med en flekk mose og noe jord
    for (let i = 0; i < MAX_BOULDERS; i++) {
      const g = new THREE.Group();
      const r = B.boulderRadius;
      const rock = new THREE.Mesh(rockGeo, stone);
      rock.scale.set(r, r * 0.92, r * 1.05);
      rock.castShadow = true;
      g.add(rock);
      const m1 = new THREE.Mesh(lumpGeo, moss);
      m1.position.set(0.2 * r, 0.75 * r, 0.1 * r);
      m1.scale.set(0.55 * r, 0.3 * r, 0.5 * r);
      const m2 = new THREE.Mesh(lumpGeo, stone);
      m2.position.set(-0.6 * r, -0.3 * r, 0.5 * r);
      m2.scale.setScalar(0.45 * r);
      g.add(m1, m2);
      g.visible = false;
      this.group.add(g);
      this.boulders.push({ mesh: g, active: false, rolling: false, x0: 0, y0: 0, z0: 0, x: 0, z: 0, t: 0, flight: 1, dirX: 0, dirZ: 1, rolled: 0, hit: false, rollSound: 0 });
    }

    // Stammene: en furu med røttene på, liggende langs x
    for (let i = 0; i < MAX_LOGS; i++) {
      const g = new THREE.Group();
      const spinner = new THREE.Group();
      g.add(spinner);
      const L = B.treeLength;
      const r = B.treeRadius;
      const trunk = new THREE.Mesh(trunkGeo, bark);
      trunk.scale.set(L, r, r);
      trunk.castShadow = true;
      spinner.add(trunk);
      for (const side of [-1, 1]) {
        const cap = new THREE.Mesh(capGeo, wood);
        cap.position.x = (side * L) / 2;
        cap.rotation.y = (side * Math.PI) / 2;
        cap.scale.setScalar(r * (side > 0 ? 1 : 1.12));
        spinner.add(cap);
      }
      // Røtter i den ene enden
      for (let k = 0; k < 6; k++) {
        const root = new THREE.Mesh(rootGeo, bark);
        const a = (k / 6) * Math.PI * 2;
        root.position.set(-L / 2 - 0.1, Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
        root.rotation.set(a, 0, Math.PI / 2 + 0.5);
        root.scale.set(1.2, 1.4, 1.2);
        spinner.add(root);
      }
      // Litt bar igjen i toppen
      for (let k = 0; k < 3; k++) {
        const c = new THREE.Mesh(coneGeo, needles);
        c.position.set(L / 2 - 0.8 - k * 1.1, 0, 0);
        c.rotation.z = -Math.PI / 2;
        c.scale.set(r * 2.6 - k * 0.15, 1.5, r * 2.6 - k * 0.15);
        spinner.add(c);
      }
      g.visible = false;
      this.group.add(g);
      this.logs.push({ mesh: g, active: false, rolling: false, x0: 0, y0: 0, z0: 0, x: 0, z: 0, t: 0, flight: 1, dirX: 0, dirZ: 1, rolled: 0, spin: 0, hit: false, fade: 0, rollSound: 0 });
    }

    // Steinpiggene og sprekkene
    const spikeGeo = new THREE.ConeGeometry(0.55, 1, 5).translate(0, 0.5, 0);
    const spikeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, flatShading: true });
    this.spikeMesh = new THREE.InstancedMesh(spikeGeo, spikeMat, MAX_SPIKES);
    this.spikeMesh.count = 0;
    this.spikeMesh.castShadow = true;
    this.spikeMesh.frustumCulled = false;
    this.group.add(this.spikeMesh);
    this.crackMat = new THREE.MeshBasicMaterial({ map: crackTexture(), color: '#3a2a1a', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.crackMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), this.crackMat, MAX_SPIKES);
    this.crackMesh.count = 0;
    this.crackMesh.frustumCulled = false;
    this.crackMesh.renderOrder = 3;
    this.group.add(this.crackMesh);
    this.disposables.push(spikeGeo, spikeMat, this.crackMat, this.crackMesh.geometry, this.crackMat.map!);

    // Bølgene: samme rutenett for alle, bare punktene flyttes
    const index: number[] = [];
    for (let s = 0; s < WAVE_SEGMENTS; s++) {
      const n = (s + 1) % WAVE_SEGMENTS;
      for (let row = 0; row < WAVE_ROWS - 1; row++) {
        const a = s * WAVE_ROWS + row;
        const b = n * WAVE_ROWS + row;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    for (let i = 0; i < MAX_WAVES; i++) {
      const g = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(WAVE_SEGMENTS * WAVE_ROWS * 3), 3);
      pos.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('position', pos);
      g.setIndex(index);
      const mat = new THREE.MeshBasicMaterial({ color: '#d9c49a', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.waves.push({ mesh, pos, r: -1, x: 0, z: 0, max: 0, damage: 0, height: 0, hit: false });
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

  /** En bølge langs bakken fra (x, z), som starter `r0` fra midten og går til `max`. */
  wave(x: number, z: number, r0: number, max: number, damage: number, height: number): void {
    let q = this.waves.find((v) => v.r < 0);
    if (!q) q = this.waves.reduce((a, v) => (v.r / v.max > a.r / a.max ? v : a));
    q.r = r0;
    q.x = x;
    q.z = z;
    q.max = max;
    q.damage = damage;
    q.height = height;
    q.hit = false;
  }

  // --- Hvert steg -------------------------------------------------------------

  step(dt: number, w: MonsterWorld): void {
    const px = w.player.x;
    const pz = w.player.z;
    const above = w.player.y - w.groundAt(px, pz);
    const maxHp = w.playerMaxHp;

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
          this.dustBurst(w, b.x, b.z, 18, 4, DIRT);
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
        this.dustBurst(w, b.x - b.dirX * r, b.z - b.dirZ * r, 3, 1.5, DIRT);
      }
      if (!b.hit && w.playerAlive && Math.hypot(px - b.x, pz - b.z) < r + 0.4 && above < r * 1.6) {
        b.hit = true;
        this.hitPlayer(w, B.boulderDamage * maxHp, b.x, b.z, 12);
      }
      if (b.rolled >= B.boulderRollDist) {
        // Smuldrer opp
        this.sounds.thud(b.x, gy, b.z, false);
        this.dustBurst(w, b.x, b.z, 24, 3, STONE);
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
          for (let i = -2; i <= 2; i++) this.dustBurst(w, l.x - l.dirZ * i * 2, l.z + l.dirX * i * 2, 5, 3, DIRT);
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
        this.dustBurst(w, s.x, s.z, 4, 2.5, DIRT);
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
      this.s.set(s.scale, Math.max(0.01, h), s.scale);
      this.spikeMesh.setMatrixAt(n, this.m.compose(this.p, this.q, this.s));
      this.spikeMesh.setColorAt(n, this.col.copy(STONE).multiplyScalar(0.75 + (s.spin % 1) * 0.3));
      n++;
    }
    this.spikeMesh.count = n;
    this.crackMesh.count = c;
    if (n) {
      this.spikeMesh.instanceMatrix.needsUpdate = true;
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
    }
  }

  private hitPlayer(w: MonsterWorld, amount: number, fromX: number, fromZ: number, knock: number): void {
    const px = w.player.x;
    const pz = w.player.z;
    w.hurtPlayer(amount, new THREE.Vector3(fromX, w.player.y + 1, fromZ));
    const dx = px - fromX;
    const dz = pz - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    w.knockPlayer((dx / d) * knock, (dz / d) * knock);
  }

  private drawCrack(i: number, s: Spike, k: number): void {
    this.q.setFromAxisAngle(this.p.set(0, 1, 0), s.spin);
    this.p.set(s.x, s.y + 0.06, s.z);
    const r = 1.1 * s.scale * k;
    this.s.set(r, 1, r);
    this.crackMesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
  }

  private shapeWave(q: Wave, w: MonsterWorld): void {
    const a = q.pos.array as Float32Array;
    const inner = Math.max(0.2, q.r - B.waveWidth);
    const h = q.height;
    for (let s = 0; s < WAVE_SEGMENTS; s++) {
      const ang = (s / WAVE_SEGMENTS) * Math.PI * 2;
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      const x = q.x + c * q.r;
      const z = q.z + sn * q.r;
      const y = w.groundAt(x, z) + 0.06;
      const ix = q.x + c * inner;
      const iz = q.z + sn * inner;
      const o = s * WAVE_ROWS * 3;
      a[o] = ix;
      a[o + 1] = w.groundAt(ix, iz) + 0.06;
      a[o + 2] = iz;
      a[o + 3] = x;
      a[o + 4] = y;
      a[o + 5] = z;
      a[o + 6] = x;
      a[o + 7] = y + h;
      a[o + 8] = z;
    }
    q.pos.needsUpdate = true;
    q.mesh.visible = true;
    const k = q.r / q.max;
    (q.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k * k * k);
  }

  private dustBurst(w: MonsterWorld, x: number, z: number, n: number, speed: number, color: THREE.Color): void {
    const y = w.groundAt(x, z);
    for (let i = 0; i < n; i++) {
      const a = w.rng() * Math.PI * 2;
      const s = speed * (0.4 + w.rng() * 0.8);
      w.dust.spawn({ x, y: y + 0.2, z, vx: Math.cos(a) * s, vy: 1 + w.rng() * 2.5, vz: Math.sin(a) * s, color: color.clone().multiplyScalar(0.8 + w.rng() * 0.4), life: 0.6 + w.rng() * 0.5, size: 0.25 + w.rng() * 0.3, gravity: 4, drag: 0.8 });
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
    this.crackMesh.count = 0;
    for (const q of this.waves) {
      q.r = -1;
      q.mesh.visible = false;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    for (const q of this.waves) {
      q.mesh.geometry.dispose();
      (q.mesh.material as THREE.Material).dispose();
    }
  }
}
