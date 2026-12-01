/**
 * Varslene og effektene til The Spider, malt for hånd på små lerret:
 * - bitt-buene (store hvit-røde penselstrøk som sveiper foran kjevene),
 * - den røde ringen der beinet skal stikke, og fartsstripen, støvskyene, jordklumpene og sprekkene når det treffer,
 * - giftkjeglen på bakken, og strålen av dråper og tegnede giftskyer hun spruter,
 * - glimtet på hoggtennene og kloa,
 * - silkedottene fra spinnvortene og silkelinjene hun skyter ut når hun spinner nettvegger.
 *
 * Alt ligger i verdens rom. SpiderBoss sier når ting skal vises.
 */
import * as THREE from 'three';
import { SPIDER_BOSS as B } from '../spiderBossMath';
import { arcGeometry, bladeGeometry, BLOB, CHUNK, DROP, PUFF, Strokes, sweepMaterial } from './strokes';

const S = 256;
type Draw = (g: CanvasRenderingContext2D) => void;

function paint(draw: Draw, size = S): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Tilfeldige tall som er like hver gang (så lerretene ser like ut). */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Ringen for beinstikket: brede, ujevne penselstrøk rundt, og et svakt fyll som tetter seg mot midten. */
const ringDraw: Draw = (g) => {
  const rnd = seeded(11);
  const fill = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.44);
  fill.addColorStop(0, 'rgba(255,60,50,0.55)');
  fill.addColorStop(0.55, 'rgba(255,60,50,0.2)');
  fill.addColorStop(1, 'rgba(255,60,50,0.05)');
  g.fillStyle = fill;
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.44, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#ff4a3a';
  let a = 0;
  while (a < Math.PI * 2) {
    const len = 0.5 + rnd() * 0.9;
    g.lineWidth = 7 + rnd() * 9;
    g.globalAlpha = 0.75 + rnd() * 0.25;
    g.beginPath();
    g.arc(S / 2, S / 2, S * (0.44 + (rnd() - 0.5) * 0.02), a, a + len);
    g.stroke();
    a += len + 0.06 + rnd() * 0.14;
  }
  // Lys strek innerst i kanten
  g.globalAlpha = 0.7;
  g.strokeStyle = '#ffd0c4';
  g.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const s = rnd() * 6.28;
    g.beginPath();
    g.arc(S / 2, S / 2, S * 0.415, s, s + 0.5 + rnd() * 0.7);
    g.stroke();
  }
};

/** Giftkjeglen: syregrønn vifte med bobler og en ujevn penselkant ytterst. Spissen er nederst på midten. */
const coneDraw: Draw = (g) => {
  const rnd = seeded(23);
  // Lerretet dekker x fra −0,62 til 0,62 og z fra 0 til 1,08 (i kjeglens lengde)
  const px = (x: number) => ((x + 0.62) / 1.24) * S;
  const pz = (z: number) => S - (z / 1.08) * S;
  const edge = (a: number) => 0.95 + 0.035 * Math.sin(a * 14 + 1) + 0.018 * Math.sin(a * 37);
  const shape = (k: number) => {
    g.beginPath();
    g.moveTo(px(0), pz(0));
    for (let i = 0; i <= 40; i++) {
      const a = -B.venomAngle + (i / 40) * B.venomAngle * 2;
      const r = edge(a) * k;
      g.lineTo(px(Math.sin(a) * r), pz(Math.cos(a) * r));
    }
    g.closePath();
  };
  const grad = g.createLinearGradient(0, pz(0), 0, pz(1));
  grad.addColorStop(0, 'rgba(190,255,90,0.85)');
  grad.addColorStop(0.6, 'rgba(140,240,60,0.6)');
  grad.addColorStop(1, 'rgba(120,225,50,0.75)');
  g.fillStyle = grad;
  shape(1);
  g.fill();
  g.save();
  shape(1);
  g.clip();
  // Penselstrøk langs kjeglen
  for (let i = 0; i < 30; i++) {
    const a = (rnd() * 2 - 1) * B.venomAngle * 0.95;
    const r0 = 0.1 + rnd() * 0.6;
    const r1 = r0 + 0.12 + rnd() * 0.3;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(225,255,150,0.35)' : 'rgba(70,170,30,0.3)';
    g.lineWidth = 3 + rnd() * 7;
    g.beginPath();
    g.moveTo(px(Math.sin(a) * r0), pz(Math.cos(a) * r0));
    g.lineTo(px(Math.sin(a) * r1), pz(Math.cos(a) * r1));
    g.stroke();
  }
  // Bobler: mørk ring, lys kjerne og et lite glimt
  for (let i = 0; i < 34; i++) {
    const a = (rnd() * 2 - 1) * B.venomAngle * 0.85;
    const r = 0.18 + rnd() * 0.74;
    const x = px(Math.sin(a) * r);
    const y = pz(Math.cos(a) * r);
    const rad = 3 + rnd() * 8 * r;
    g.fillStyle = 'rgba(215,255,140,0.55)';
    g.strokeStyle = 'rgba(60,150,30,0.8)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(255,255,235,0.9)';
    g.beginPath();
    g.arc(x - rad * 0.3, y - rad * 0.3, rad * 0.28, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  // Mørkere, ujevn kant
  g.strokeStyle = 'rgba(60,160,30,0.9)';
  g.lineWidth = 5;
  shape(1);
  g.stroke();
  g.strokeStyle = 'rgba(235,255,170,0.8)';
  g.lineWidth = 2;
  shape(0.965);
  g.stroke();
};

/** Et firetakket glimt. */
const glintDraw: Draw = (g) => {
  const c = 64;
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.2, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#ffffff';
  for (const [w, h] of [[60, 5], [5, 60]] as const) {
    g.beginPath();
    g.moveTo(c - w, c);
    g.quadraticCurveTo(c, c - h * 0.2, c + w, c);
    g.quadraticCurveTo(c, c + h * 0.2, c - w, c);
    g.moveTo(c, c - h);
    g.quadraticCurveTo(c + w * 0.02, c, c, c + h);
    g.quadraticCurveTo(c - w * 0.02, c, c, c - h);
    g.fill();
  }
};

/** Sprekkene som står igjen i bakken etter beinstikket. */
const crackDraw: Draw = (g) => {
  const rnd = seeded(17);
  g.strokeStyle = '#2a1c14';
  g.fillStyle = 'rgba(42,28,20,0.55)';
  g.beginPath();
  g.arc(S / 2, S / 2, 20, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 9; i++) {
    let a = (i / 9) * Math.PI * 2 + rnd() * 0.4;
    let x = S / 2;
    let y = S / 2;
    let w = 7 + rnd() * 3;
    const steps = 3 + Math.floor(rnd() * 3);
    for (let k = 0; k < steps; k++) {
      const len = 16 + rnd() * 22;
      a += (rnd() - 0.5) * 0.9;
      const nx = x + Math.cos(a) * len;
      const ny = y + Math.sin(a) * len;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(nx, ny);
      g.stroke();
      x = nx;
      y = ny;
      w *= 0.62;
    }
  }
};

const decal = (map: THREE.Texture | null, color: THREE.ColorRepresentation = '#ffffff', extra: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...extra });

const SILKS = 14;
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);

const WHITE = new THREE.Color('#ffffff');
const CRIMSON = new THREE.Color('#e8203f');
const CRIMSON_DARK = new THREE.Color('#7a0c22');
const DUST = new THREE.Color('#eadbb8');
const DUST_EDGE = new THREE.Color('#7d6446');
const SOIL = new THREE.Color('#7a5536');
const SOIL_EDGE = new THREE.Color('#2e1e14');
const VENOM = new THREE.Color('#c4f55a');
const VENOM_LIGHT = new THREE.Color('#efffa8');
const VENOM_CLOUD = new THREE.Color('#a8e84e');
const VENOM_EDGE = new THREE.Color('#2f7d1c');
const SILK = new THREE.Color('#f6f2ff');
const SILK_EDGE = new THREE.Color('#8f8ac0');

interface Sweep {
  m: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  /** Sekunder siden det ble sluppet løs (negativ = hviler). */
  t: number;
  dur: number;
  delay: number;
  from: number;
  to: number;
  /** Høyden (bare fartsstripen), ellers 0. */
  tall: number;
}

/** Bitt-buene: helning rundt blikkretningen, radius (m) og hvor sent de kommer. */
const ARCS = [
  { tilt: 0.5, r: 3.3, delay: 0 },
  { tilt: Math.PI - 0.42, r: 2.9, delay: 0.05 },
  { tilt: 0.1, r: 2.2, delay: 0.09 },
];

export class SpiderFx {
  readonly group = new THREE.Group();
  /** Skyer, dråper og jordklumper. */
  readonly strokes = new Strokes(360);
  private readonly owned: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  private readonly arcs: Sweep[] = [];
  private readonly blade: Sweep;
  private readonly wave: Sweep;
  private readonly ring: THREE.Mesh;
  private readonly crack: THREE.Mesh;
  private crackT = -1;
  private readonly cone: THREE.Mesh;
  private dropT = 0;
  private cloudT = 0;
  private readonly glints: THREE.Sprite[] = [];
  private readonly silks: { m: THREE.Mesh; t: number; len: number; to: THREE.Vector3; burst: boolean }[] = [];
  private time = 0;
  private readonly rnd = seeded(77);

  constructor() {
    this.group.name = 'spider-boss-fx';
    const own = <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture | null>(x: T): T => {
      if (x) this.owned.push(x);
      return x;
    };
    const flat = own(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
    const sweep = (geo: THREE.BufferGeometry, core: string, edge: string, seed: number, dur: number, delay: number, from: number, to: number, tall = 0): Sweep => {
      const mat = own(sweepMaterial(core, edge, seed));
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 6;
      this.group.add(m);
      return { m, mat, t: -1, dur, delay, from, to, tall };
    };

    // Bitt-buene: tre store penselstrøk som krysser hverandre foran kjevene
    const arcGeo = own(arcGeometry(2.5, 0.36));
    ARCS.forEach((a, i) => this.arcs.push(sweep(arcGeo, '#ffffff', i === 2 ? '#ff5a72' : '#e8203f', 3 + i * 5, 0.17, a.delay, a.r * 0.82, a.r)));

    // Beinstikket: ringen der det skal treffe, fartsstripen ned, og bølgen og sprekkene i bakken etterpå
    this.ring = new THREE.Mesh(flat, own(decal(own(paint(ringDraw)))));
    this.ring.visible = false;
    this.ring.renderOrder = 4;
    this.crack = new THREE.Mesh(flat, own(decal(own(paint(crackDraw)))));
    this.crack.visible = false;
    this.crack.renderOrder = 3;
    this.group.add(this.ring, this.crack);
    this.blade = sweep(own(bladeGeometry()), '#ffffff', '#e4d8c8', 9, 0.1, 0, 1.7, 1.2, 8.5);
    this.wave = sweep(own(arcGeometry(5.6, 0.2, 44)), '#fff8e6', '#cdb88e', 21, 0.24, 0.02, 1.1, 3.1);

    // Giftkjeglen: spissen i origo, lengden langs +z
    const coneGeo = own(new THREE.BufferGeometry());
    coneGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.62, 0, 0, 0.62, 0, 0, -0.62, 0, 1.08, 0.62, 0, 1.08], 3));
    coneGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    coneGeo.setIndex([0, 2, 1, 1, 2, 3]);
    this.cone = new THREE.Mesh(coneGeo, own(decal(own(paint(coneDraw)))));
    this.cone.visible = false;
    this.cone.renderOrder = 3;
    this.group.add(this.cone);

    // Glimt på hoggtennene (0) og kloa (1)
    const glintMap = own(paint(glintDraw, 128));
    for (let i = 0; i < 2; i++) {
      const s = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glintMap, color: i === 0 ? '#fff0e8' : '#ffd0c8', transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending })));
      s.visible = false;
      s.renderOrder = 7;
      this.glints.push(s);
      this.group.add(s);
    }

    // Silkelinjer: to kryssede bånd langs +z, strekkes ut til målet
    const silkGeo = own(new THREE.BufferGeometry());
    {
      const w = 0.07;
      silkGeo.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, -w, 0, 1, w, 0, 1, 0, -w, 0, 0, w, 0, 0, -w, 1, 0, w, 1], 3));
      silkGeo.setIndex([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7]);
    }
    for (let i = 0; i < SILKS; i++) {
      const m = new THREE.Mesh(silkGeo, own(new THREE.MeshBasicMaterial({ color: '#f3efff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })));
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 5;
      this.silks.push({ m, t: -1, len: 1, to: new THREE.Vector3(), burst: false });
      this.group.add(m);
    }
    this.group.add(this.strokes.mesh);
  }

  /** Bitt-buene foran kjevene, og gnister som spruter framover. `yaw` er veien hun ser. */
  slash(x: number, y: number, z: number, yaw: number): void {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    _q.setFromAxisAngle(UP, yaw);
    this.arcs.forEach((s, i) => {
      const a = ARCS[i]!;
      s.t = 0;
      // Midten av buen havner et par meter foran kjevene
      const back = 1.9 - a.r;
      s.m.position.set(x + fx * back, y + (i === 2 ? 0.3 : 0), z + fz * back);
      s.m.quaternion.copy(_q).multiply(_q2.setFromAxisAngle(FWD, a.tilt));
      s.mat.uniforms.uSeed!.value = this.rnd() * 20;
    });
    const r = this.rnd;
    for (let i = 0; i < 12; i++) {
      const a = yaw + (r() - 0.5) * 1.7;
      const sp = 7 + r() * 8;
      this.strokes.spawn({ x: x + fx * 0.8, y: y + (r() - 0.3) * 0.8, z: z + fz * 0.8, vx: Math.sin(a) * sp, vy: (r() - 0.25) * 6, vz: Math.cos(a) * sp, gravity: 9, life: 0.22 + r() * 0.16, size: 0.16 + r() * 0.16, color: i % 3 ? WHITE : CRIMSON, edge: i % 3 ? CRIMSON : CRIMSON_DARK, shape: DROP, stretch: 2.8 });
    }
  }

  /** Ringen for beinstikket: `k` er hvor langt beinet er løftet (0–1). */
  showRing(x: number, y: number, z: number, k: number, t: number): void {
    this.ring.visible = true;
    this.ring.position.set(x, y + 0.3, z);
    this.ring.scale.setScalar(((B.stabRadius + 0.2) * (1.3 - 0.3 * k)) / 0.88);
    this.ring.rotation.y = t * 0.9;
    (this.ring.material as THREE.MeshBasicMaterial).opacity = Math.min(1, 0.45 + 0.5 * k + Math.sin(t * 34) * 0.1);
  }

  hideRing(): void {
    this.ring.visible = false;
  }

  /** Beinet traff bakken: fartsstripe ned, en bølge langs bakken, støvskyer, jordklumper og sprekker. */
  impact(x: number, y: number, z: number): void {
    const r = this.rnd;
    this.blade.t = 0;
    this.blade.m.position.set(x, y, z);
    this.wave.t = 0;
    this.wave.m.position.set(x, y + 0.22, z);
    this.wave.m.rotation.y = r() * 6.28;
    this.crackT = 0;
    this.crack.visible = true;
    this.crack.position.set(x, y + 0.2, z);
    this.crack.rotation.y = r() * 6.28;
    const start = r() * 6.28;
    for (let i = 0; i < 11; i++) {
      const a = start + (i / 11) * Math.PI * 2 + (r() - 0.5) * 0.3;
      const sp = 4 + r() * 4;
      this.strokes.spawn({ x: x + Math.cos(a) * 0.4, y: y + 0.35, z: z + Math.sin(a) * 0.4, vx: Math.cos(a) * sp, vy: 1 + r() * 2.2, vz: Math.sin(a) * sp, drag: 3.2, life: 0.6 + r() * 0.35, size: 0.5 + r() * 0.3, grow: 1.1 + r() * 0.6, color: DUST, edge: DUST_EDGE, shape: PUFF, rot: (r() - 0.5) * 1.2, erode: true });
    }
    for (let i = 0; i < 16; i++) {
      const a = r() * Math.PI * 2;
      const sp = 1.5 + r() * 5;
      this.strokes.spawn({ x, y: y + 0.2, z, vx: Math.cos(a) * sp, vy: 5 + r() * 7, vz: Math.sin(a) * sp, gravity: 22, life: 0.6 + r() * 0.4, size: 0.2 + r() * 0.26, color: SOIL, edge: SOIL_EDGE, shape: CHUNK, rot: r() * 6, spin: (r() - 0.5) * 16 });
    }
  }

  /** Giftkjeglen: `grow` 0–1 mens den vokser fram, `spraying` når hun spruter. */
  showCone(x: number, y: number, z: number, yaw: number, grow: number, spraying: boolean, t: number): void {
    this.cone.visible = true;
    this.cone.position.set(x, y, z);
    this.cone.rotation.y = yaw;
    this.cone.scale.setScalar(B.venomRange * (spraying ? 1 : 0.3 + 0.7 * grow));
    (this.cone.material as THREE.MeshBasicMaterial).opacity = spraying ? 0.6 + Math.sin(t * 18) * 0.06 : 0.3 + 0.4 * grow + Math.sin(t * 30) * 0.08;
  }

  hideCone(): void {
    this.cone.visible = false;
  }

  /** En giftdråpe som drypper fra kjevene mens hun lader opp. */
  drip(x: number, y: number, z: number): void {
    const r = this.rnd;
    this.strokes.spawn({ x: x + (r() - 0.5) * 0.5, y, z: z + (r() - 0.5) * 0.5, vx: 0, vy: -1, vz: 0, gravity: 12, life: 0.45, size: 0.2 + r() * 0.1, color: VENOM, edge: VENOM_EDGE, shape: DROP, stretch: 1.6 });
  }

  /** Giftstrålen: en tett strøm av dråper, og tegnede giftskyer som ruller utover kjeglen. Kalles hvert bilde mens hun spruter. */
  spray(x: number, y: number, z: number, yaw: number, dt: number): void {
    const r = this.rnd;
    this.dropT += dt * 110;
    while (this.dropT >= 1) {
      this.dropT -= 1;
      const a = yaw + (r() * 2 - 1) * 0.36;
      const sp = 16 + r() * 5;
      const lead = r() * dt * sp;
      const light = r() < 0.22;
      this.strokes.spawn({ x: x + Math.sin(a) * lead, y: y - 0.1 + (r() - 0.5) * 0.3, z: z + Math.cos(a) * lead, vx: Math.sin(a) * sp, vy: 0.6 + r() * 2.2, vz: Math.cos(a) * sp, gravity: 7, life: 0.62 + r() * 0.2, size: 0.3 + r() * 0.34, color: light ? VENOM_LIGHT : VENOM, edge: VENOM_EDGE, shape: DROP, stretch: 2 });
    }
    this.cloudT += dt * 13;
    while (this.cloudT >= 1) {
      this.cloudT -= 1;
      const a = yaw + (r() * 2 - 1) * 0.3;
      const sp = 13.5 + r() * 3.5;
      this.strokes.spawn({ x: x + Math.sin(a) * 0.6, y: y - 0.5, z: z + Math.cos(a) * 0.6, vx: Math.sin(a) * sp, vy: -0.6 + r() * 0.5, vz: Math.cos(a) * sp, drag: 0.95, gravity: -0.5, life: 0.95 + r() * 0.35, size: 0.5, grow: 1.5 + r() * 1.5, color: r() < 0.3 ? VENOM : VENOM_CLOUD, edge: VENOM_EDGE, shape: PUFF, rot: (r() - 0.5) * 1.4, erode: true });
    }
  }

  /** En dott silke fra spinnvortene hver gang hun skyter (`dx`, `dz`: veien skuddet går). */
  muzzle(x: number, y: number, z: number, dx: number, dz: number): void {
    const r = this.rnd;
    const l = Math.hypot(dx, dz) || 1;
    this.strokes.spawn({ x, y, z, vx: (dx / l) * 2, vy: 2.5, vz: (dz / l) * 2, drag: 4, life: 0.32, size: 0.45, grow: 1.05, color: SILK, edge: SILK_EDGE, shape: PUFF, rot: r() * 3, erode: true });
    for (let i = 0; i < 3; i++) {
      const a = Math.atan2(dx, dz) + (r() - 0.5) * 1.2;
      const sp = 4 + r() * 5;
      this.strokes.spawn({ x, y, z, vx: Math.sin(a) * sp, vy: 4 + r() * 4, vz: Math.cos(a) * sp, gravity: 14, life: 0.3 + r() * 0.15, size: 0.14 + r() * 0.1, color: SILK, edge: SILK_EDGE, shape: DROP, stretch: 3 });
    }
  }

  /** Et lite puff (silke eller støv) der noe treffer. */
  burst(x: number, y: number, z: number, n = 4, size = 1, silk = true): void {
    const r = this.rnd;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const sp = (1.5 + r() * 2.5) * size;
      this.strokes.spawn({ x, y, z, vx: Math.cos(a) * sp, vy: 0.5 + r() * 1.5, vz: Math.sin(a) * sp, drag: 3, life: 0.45 + r() * 0.3, size: 0.4 * size, grow: (0.9 + r() * 0.5) * size, color: silk ? SILK : DUST, edge: silk ? SILK_EDGE : DUST_EDGE, shape: PUFF, rot: r() * 3, erode: true });
    }
  }

  /** En lysende spore som driver opp fra soppene. */
  spore(x: number, y: number, z: number, color: THREE.Color, drift: number): void {
    const r = this.rnd;
    this.strokes.spawn({ x, y, z, vx: (r() - 0.5) * drift, vy: 0.35 + r() * 0.5 * drift, vz: (r() - 0.5) * drift, drag: 0.6, life: 1.6 + r() * 1.2, size: 0.07 + r() * 0.05, color, edge: color, shape: BLOB });
  }

  /** Et glimt (0 = hoggtennene, 1 = kloa). `power` 0 skjuler det. */
  glint(i: 0 | 1, x: number, y: number, z: number, power: number): void {
    const s = this.glints[i]!;
    s.visible = power > 0.01;
    if (!s.visible) return;
    s.position.set(x, y, z);
    s.scale.setScalar(0.7 + power * 1.6);
    s.material.opacity = Math.min(1, power);
    s.material.rotation = this.time * 2.4;
  }

  /** En silkelinje som skytes ut fra `from` til `to`. */
  silk(from: THREE.Vector3, to: THREE.Vector3): void {
    const s = this.silks.find((q) => q.t < 0) ?? this.silks[0]!;
    s.t = 0;
    s.len = from.distanceTo(to);
    s.to.copy(to);
    s.burst = false;
    s.m.position.copy(from);
    s.m.lookAt(to);
    s.m.visible = true;
  }

  /** Skjuler varslene (hun døde, eller ny runde). Det som alt er i lufta får dø ut. */
  clear(): void {
    this.hideRing();
    this.hideCone();
    this.glint(0, 0, 0, 0, 0);
    this.glint(1, 0, 0, 0, 0);
  }

  private sweep(s: Sweep, dt: number, camera: THREE.Camera): void {
    if (s.t < 0) return;
    s.t += dt;
    const k = (s.t - s.delay) / s.dur;
    s.m.visible = k >= 0 && k < 1.6;
    if (k >= 1.6) s.t = -1;
    if (!s.m.visible) return;
    s.mat.uniforms.uT!.value = k;
    const size = s.from + (s.to - s.from) * Math.min(1, k) ** 0.5;
    if (s.tall > 0) {
      // Fartsstripen står loddrett og snur seg mot kameraet
      s.m.rotation.y = Math.atan2(camera.position.x - s.m.position.x, camera.position.z - s.m.position.z);
      s.m.scale.set(size, s.tall, 1);
    } else s.m.scale.setScalar(size);
  }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    for (const s of this.arcs) this.sweep(s, dt, camera);
    this.sweep(this.blade, dt, camera);
    this.sweep(this.wave, dt, camera);
    if (this.crackT >= 0) {
      this.crackT += dt;
      const k = this.crackT / 1.6;
      this.crack.scale.setScalar(1.5 + 0.5 * Math.min(1, this.crackT / 0.08));
      (this.crack.material as THREE.MeshBasicMaterial).opacity = 0.85 * Math.min(1, (1 - k) * 2.5);
      if (k >= 1) {
        this.crackT = -1;
        this.crack.visible = false;
      }
    }
    for (const s of this.silks) {
      if (s.t < 0) continue;
      s.t += dt;
      // Strekkes ut på et kvart sekund, står stram et øyeblikk og blekner
      s.m.scale.set(1, 1, s.len * Math.min(1, s.t / 0.25));
      (s.m.material as THREE.MeshBasicMaterial).opacity = s.t < 0.6 ? 0.95 : Math.max(0, 0.95 * (1 - (s.t - 0.6) / 0.4));
      if (!s.burst && s.t >= 0.25) {
        s.burst = true;
        this.burst(s.to.x, s.to.y, s.to.z, 4, 1.2);
      }
      if (s.t >= 1) {
        s.t = -1;
        s.m.visible = false;
      }
    }
    this.strokes.update(dt);
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
    this.strokes.dispose();
  }
}
