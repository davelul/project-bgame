/**
 * Varslene og effektene til The Spider, malt for hånd på små lerret:
 * - bitt-buen (to kryssende, hvit-røde halvmåner foran kjevene),
 * - den røde ringen der beinet skal stikke, fartsstripen og støvringen når det treffer,
 * - giftkjeglen på bakken med bobler og ujevn penselkant, og tåka som ruller ut,
 * - glimtet på hoggtennene og kloa,
 * - silkelinjene hun skyter ut når hun spinner nettvegger.
 *
 * Alt ligger i verdens rom. SpiderBoss sier når ting skal vises.
 */
import * as THREE from 'three';
import { SPIDER_BOSS as B } from '../spiderBossMath';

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

/** En halvmåne som et raskt penselstrøk: hvit kjerne, karmosinrød kant, spisse ender. */
const slashDraw: Draw = (g) => {
  const stroke = (color: string, width: number, alpha: number) => {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    // Ytre bue og en flatere indre bue: tykkest på midten
    g.moveTo(22, 196);
    g.quadraticCurveTo(128, -10 - width, 234, 196);
    g.quadraticCurveTo(128, 60 + width * 1.6, 22, 196);
    g.fill();
  };
  g.filter = 'blur(6px)';
  stroke('#ff2b4a', 20, 0.45);
  g.filter = 'blur(1.5px)';
  stroke('#ff4a62', 9, 0.85);
  g.filter = 'none';
  stroke('#ffffff', 0, 1);
  // Et par løse streker ved siden av, som fra tørr pensel
  g.globalAlpha = 0.7;
  g.strokeStyle = '#ffe3e6';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(40, 206);
  g.quadraticCurveTo(128, 78, 216, 206);
  g.stroke();
};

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

/** Støvringen når beinet treffer bakken. */
const puffDraw: Draw = (g) => {
  const rnd = seeded(5);
  g.filter = 'blur(5px)';
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rnd() * 0.2;
    const r = S * (0.33 + rnd() * 0.08);
    g.fillStyle = i % 3 ? 'rgba(214,196,160,0.75)' : 'rgba(150,126,96,0.75)';
    g.beginPath();
    g.ellipse(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 14 + rnd() * 14, 10 + rnd() * 9, a, 0, Math.PI * 2);
    g.fill();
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

/** En myk, flekkete tåkedott. */
const mistDraw: Draw = (g) => {
  const rnd = seeded(41);
  g.filter = 'blur(10px)';
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(${150 + Math.floor(rnd() * 50)},255,${70 + Math.floor(rnd() * 60)},0.5)`;
    g.beginPath();
    g.ellipse(S / 2 + (rnd() - 0.5) * S * 0.5, S / 2 + (rnd() - 0.5) * S * 0.36, 24 + rnd() * 34, 18 + rnd() * 24, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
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

/** Fartsstripen langs beinet: en loddrett, lys strek som tynnes ut oppover. */
const streakDraw: Draw = (g) => {
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.75, 'rgba(255,240,235,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = grad;
  g.filter = 'blur(2px)';
  for (const [x, w] of [[64, 9], [50, 3], [80, 2.5]] as const) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + w, 128);
    g.lineTo(x - w, 128);
    g.closePath();
    g.fill();
  }
};

const decal = (map: THREE.Texture | null, color: THREE.ColorRepresentation = '#ffffff', extra: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, ...extra });

const MISTS = 9;
const SILKS = 14;
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);

export class SpiderFx {
  readonly group = new THREE.Group();
  private readonly owned: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  private readonly slashes: THREE.Mesh[] = [];
  private slashT = -1;
  private readonly ring: THREE.Mesh;
  private readonly puff: THREE.Mesh;
  private puffT = -1;
  private readonly streak: THREE.Mesh;
  private streakT = -1;
  private readonly cone: THREE.Mesh;
  private readonly mists: { s: THREE.Sprite; t: number; side: number }[] = [];
  private mistT = 0;
  private spraying = false;
  private readonly glints: THREE.Sprite[] = [];
  private readonly silks: { m: THREE.Mesh; t: number; len: number }[] = [];
  private time = 0;

  constructor() {
    this.group.name = 'spider-boss-fx';
    const own = <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture | null>(x: T): T => {
      if (x) this.owned.push(x);
      return x;
    };
    const flat = own(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));

    // Bitt-buen: to halvmåner som krysser hverandre foran kjevene
    const slashMap = own(paint(slashDraw));
    const up = own(new THREE.PlaneGeometry(1, 1));
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(up, own(decal(slashMap, '#ffffff', { polygonOffset: false })));
      m.visible = false;
      m.renderOrder = 6;
      this.slashes.push(m);
      this.group.add(m);
    }

    // Ringen der beinet skal stikke
    this.ring = new THREE.Mesh(flat, own(decal(own(paint(ringDraw)))));
    this.ring.visible = false;
    this.ring.renderOrder = 4;
    this.puff = new THREE.Mesh(flat, own(decal(own(paint(puffDraw)))));
    this.puff.visible = false;
    this.puff.renderOrder = 4;
    this.streak = new THREE.Mesh(own(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)), own(decal(own(paint(streakDraw, 128)), '#fff1ea', { polygonOffset: false, blending: THREE.AdditiveBlending })));
    this.streak.visible = false;
    this.streak.renderOrder = 6;
    this.group.add(this.ring, this.puff, this.streak);

    // Giftkjeglen: spissen i origo, lengden langs +z
    const coneGeo = own(new THREE.BufferGeometry());
    coneGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.62, 0, 0, 0.62, 0, 0, -0.62, 0, 1.08, 0.62, 0, 1.08], 3));
    coneGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    coneGeo.setIndex([0, 2, 1, 1, 2, 3]);
    this.cone = new THREE.Mesh(coneGeo, own(decal(own(paint(coneDraw)))));
    this.cone.visible = false;
    this.cone.renderOrder = 3;
    this.group.add(this.cone);
    const mistMap = own(paint(mistDraw));
    for (let i = 0; i < MISTS; i++) {
      const s = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: mistMap, color: '#c9ff7a', transparent: true, opacity: 0, depthWrite: false })));
      s.visible = false;
      s.renderOrder = 5;
      this.mists.push({ s, t: -1, side: (i % 3) - 1 });
      this.group.add(s);
    }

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
      const w = 0.035;
      silkGeo.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, -w, 0, 1, w, 0, 1, 0, -w, 0, 0, w, 0, 0, -w, 1, 0, w, 1], 3));
      silkGeo.setIndex([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7]);
    }
    for (let i = 0; i < SILKS; i++) {
      const m = new THREE.Mesh(silkGeo, own(new THREE.MeshBasicMaterial({ color: '#f3efff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })));
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 5;
      this.silks.push({ m, t: -1, len: 1 });
      this.group.add(m);
    }
  }

  /** Bitt-buen foran kjevene. `yaw` er veien hun ser. */
  slash(x: number, y: number, z: number, yaw: number): void {
    this.slashT = 0;
    _q.setFromAxisAngle(UP, yaw);
    this.slashes.forEach((m, i) => {
      m.visible = true;
      m.position.set(x, y, z);
      m.quaternion.copy(_q).multiply(_q2.setFromAxisAngle(FWD, i === 0 ? 0.62 : -0.5 + Math.PI));
    });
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

  /** Beinet traff bakken: fartsstripe og støvring. */
  impact(x: number, y: number, z: number): void {
    this.puffT = 0;
    this.puff.visible = true;
    this.puff.position.set(x, y + 0.25, z);
    this.puff.rotation.y = this.time * 7;
    this.streakT = 0;
    this.streak.visible = true;
    this.streak.position.set(x, y, z);
  }

  /** Giftkjeglen: `grow` 0–1 mens den vokser fram, `spraying` når hun spruter. */
  showCone(x: number, y: number, z: number, yaw: number, grow: number, spraying: boolean, t: number): void {
    this.cone.visible = true;
    this.cone.position.set(x, y, z);
    this.cone.rotation.y = yaw;
    this.cone.scale.setScalar(B.venomRange * (spraying ? 1 : 0.3 + 0.7 * grow));
    (this.cone.material as THREE.MeshBasicMaterial).opacity = spraying ? 0.82 + Math.sin(t * 18) * 0.08 : 0.3 + 0.4 * grow + Math.sin(t * 30) * 0.08;
    this.spraying = spraying;
  }

  hideCone(): void {
    this.cone.visible = false;
    this.spraying = false;
  }

  /** Et glimt (0 = hoggtennene, 1 = kloa). `power` 0 skjuler det. */
  glint(i: 0 | 1, x: number, y: number, z: number, power: number): void {
    const s = this.glints[i]!;
    s.visible = power > 0.01;
    if (!s.visible) return;
    s.position.set(x, y, z);
    s.scale.setScalar(0.5 + power * 1.1);
    s.material.opacity = Math.min(1, power);
    s.material.rotation = this.time * 2.4;
  }

  /** En silkelinje som skytes ut fra `from` til `to`. */
  silk(from: THREE.Vector3, to: THREE.Vector3): void {
    const s = this.silks.find((q) => q.t < 0) ?? this.silks[0]!;
    s.t = 0;
    s.len = from.distanceTo(to);
    s.m.position.copy(from);
    s.m.lookAt(to);
    s.m.visible = true;
  }

  /** Skjuler alt (hun døde, eller ny runde). */
  clear(): void {
    this.hideRing();
    this.hideCone();
    this.glint(0, 0, 0, 0, 0);
    this.glint(1, 0, 0, 0, 0);
  }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    if (this.slashT >= 0) {
      this.slashT += dt;
      // Den andre halvmånen kommer et øyeblikk etter den første
      this.slashes.forEach((m, i) => {
        const k = (this.slashT - i * 0.035) / 0.18;
        m.visible = k >= 0 && k < 1.35;
        if (!m.visible) return;
        m.scale.setScalar(1.9 + 1.3 * Math.min(1, k) ** 0.5);
        (m.material as THREE.MeshBasicMaterial).opacity = k < 0.25 ? k / 0.25 : Math.max(0, 1 - (k - 0.25) / 1.1);
      });
      if (this.slashT > 0.32) this.slashT = -1;
    }
    if (this.puffT >= 0) {
      this.puffT += dt;
      const k = this.puffT / 0.42;
      this.puff.scale.setScalar(0.6 + 2.4 * k ** 0.6);
      (this.puff.material as THREE.MeshBasicMaterial).opacity = 0.9 * Math.max(0, 1 - k);
      if (k >= 1) {
        this.puffT = -1;
        this.puff.visible = false;
      }
    }
    if (this.streakT >= 0) {
      this.streakT += dt;
      const k = this.streakT / 0.22;
      // Står loddrett, men snur seg mot kameraet
      this.streak.rotation.y = Math.atan2(camera.position.x - this.streak.position.x, camera.position.z - this.streak.position.z);
      this.streak.scale.set(0.9 * (1 - k * 0.5), 5.2 * (1 - k * 0.3), 1);
      (this.streak.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k);
      if (k >= 1) {
        this.streakT = -1;
        this.streak.visible = false;
      }
    }
    // Tåka: tre bølger som ruller utover kjeglen mens hun spruter
    if (this.spraying) {
      this.mistT -= dt;
      if (this.mistT <= 0) {
        this.mistT = 0.3;
        let n = 0;
        for (const m of this.mists) {
          if (m.t >= 0 || n >= 3) continue;
          m.t = 0;
          m.side = n - 1;
          n++;
        }
      }
    }
    const yaw = this.cone.rotation.y;
    for (const m of this.mists) {
      if (m.t < 0) continue;
      m.t += dt;
      const k = m.t / 0.95;
      if (k >= 1) {
        m.t = -1;
        m.s.visible = false;
        continue;
      }
      const d = B.venomRange * (0.12 + 0.86 * (1 - (1 - k) ** 1.6));
      const a = yaw + m.side * B.venomAngle * 0.6;
      m.s.visible = true;
      m.s.position.set(this.cone.position.x + Math.sin(a) * d, this.cone.position.y + 0.5 + 0.5 * k, this.cone.position.z + Math.cos(a) * d);
      m.s.scale.set(1.6 + 3.4 * k, 1.1 + 1.6 * k, 1);
      m.s.material.opacity = 0.42 * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.7;
      m.s.material.rotation = m.side * 0.4 + k * 0.5;
    }
    for (const s of this.silks) {
      if (s.t < 0) continue;
      s.t += dt;
      // Strekkes ut på et kvart sekund, står stram et øyeblikk og blekner
      s.m.scale.set(1, 1, s.len * Math.min(1, s.t / 0.25));
      (s.m.material as THREE.MeshBasicMaterial).opacity = s.t < 0.6 ? 0.95 : Math.max(0, 0.95 * (1 - (s.t - 0.6) / 0.4));
      if (s.t >= 1) {
        s.t = -1;
        s.m.visible = false;
      }
    }
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
  }
}
