import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { lineMaterial, ramp } from '../player/apprentice/build';
import { boulder } from '../world/painted/boulder';
import { createRng } from '../core/random';
import { BLOB, CHUNK, DROP, Strokes } from './spiderBoss/strokes';

/**
 * Monstre som er kløyvd i to av Dimensjonskuttet.
 *
 * Et kløyvd monster tegnes to ganger, hver gang med et kuttplan som
 * skjærer bort den andre halvdelen. Halvdelene faller fra hverandre, snurrer,
 * lander og krymper bort. Innsiden (det du ser inn i snittet) får en egen
 * farge: slim er lyst og blankt, edderkopper mørkerøde, troll grå stein.
 * Planet går en tilfeldig vei gjennom hvert monster.
 *
 * Med hver type følger det som spruter: slim og gørr, blod, eller stein
 * og støv. Renderer må ha `localClippingEnabled` på.
 */
export type Gore = 'slime' | 'blood' | 'stone';

const GRAVITY = 16;
/** Så lenge blir halvdelene liggende, og så lenge de bruker på å krympe bort (s). */
const LIFE = 4.5;
const SHRINK = 0.6;
const ROCKS = 220;
const STAINS = 140;
/** Så lenge ligger flekkene på bakken (s). */
const STAIN_LIFE = 9;
const BLOOD = [new THREE.Color('#8a1420'), new THREE.Color('#b8222e'), new THREE.Color('#5c0d18')];
const BLOOD_EDGE = new THREE.Color('#3a0810');
const ICHOR = new THREE.Color('#9dbb3c');
const ICHOR_EDGE = new THREE.Color('#4a5e1c');
const STONE = [new THREE.Color('#8f8f88'), new THREE.Color('#77786f'), new THREE.Color('#a5a39a')];
const STONE_EDGE = new THREE.Color('#3a3833');
const DUST = new THREE.Color('#b9b4a6');
const INSIDE: Record<Gore, THREE.Color> = { slime: new THREE.Color('#ffffff'), blood: new THREE.Color('#7a1622'), stone: new THREE.Color('#9a9992') };

interface Half {
  root: THREE.Group;
  plane: THREE.Plane;
  /** Normalen inn i halvdelen, i halvdelens egne koordinater. */
  n: THREE.Vector3;
  vel: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  age: number;
  /** Hvor høyt over bakken midten ligger når den har landet. */
  rest: number;
  landed: boolean;
  gore: Gore;
  color: THREE.Color;
  mats: THREE.Material[];
  /** Geometri monsteret selv kastet da det ble fjernet: den må kastes igjen når vi er ferdige. */
  geos: Set<THREE.BufferGeometry>;
  /** Lyttere som må fjernes når halvdelen ryddes bort, så delte geometrier ikke lekker minne. */
  disposers: { geo: THREE.BufferGeometry; fn: () => void }[];
}

interface Stain {
  x: number;
  y: number;
  z: number;
  size: number;
  turn: number;
  age: number;
  color: THREE.Color;
}

/** En flekk på bakken: en ujevn klatt med fliker, ikke en rund dam. */
function stainGeometry(): THREE.BufferGeometry {
  const rng = createRng(7);
  const pts: number[] = [0, 0, 0];
  const idx: number[] = [];
  const N = 40;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const lobe = Math.pow(Math.abs(Math.sin(a * 2.5 + 1)), 2) * 0.28 + Math.abs(Math.sin(a * 5.5 + 2)) * 0.1;
    const r = 0.6 + lobe + rng() * 0.05;
    pts.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    idx.push(0, 1 + ((i + 1) % N), 1 + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

interface Rock {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  axis: THREE.Vector3;
  angle: number;
  spin: number;
  size: number;
  age: number;
  life: number;
  tone: number;
}

const _n = new THREE.Vector3();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Cleaved {
  readonly group = new THREE.Group();
  private readonly halves: Half[] = [];
  private readonly gore = new Strokes(900);
  private readonly rocks: Rock[] = [];
  private readonly rockMesh: THREE.InstancedMesh;
  private readonly rockLine: THREE.InstancedMesh;
  private readonly stains: Stain[] = [];
  private readonly stainMesh: THREE.InstancedMesh;

  /** Høyden på bakken (settes av den som eier verden). */
  groundAt: (x: number, z: number) => number = () => 0;

  constructor() {
    this.group.name = 'cleaved';
    const geo = boulder(createRng(11), 1, 0.8, 1);
    this.rockMesh = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: ramp }), ROCKS);
    this.rockMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rockMesh.setColorAt(0, _c.set('#ffffff'));
    this.rockMesh.count = 0;
    this.rockMesh.frustumCulled = false;
    this.rockMesh.castShadow = true;
    this.rockLine = new THREE.InstancedMesh(geo, lineMaterial('#2b2620', 0.05), ROCKS);
    this.rockLine.instanceMatrix = this.rockMesh.instanceMatrix;
    this.rockLine.count = 0;
    this.rockLine.frustumCulled = false;
    this.stainMesh = new THREE.InstancedMesh(stainGeometry(), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), STAINS);
    this.stainMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stainMesh.setColorAt(0, _c.set('#ffffff'));
    this.stainMesh.count = 0;
    this.stainMesh.frustumCulled = false;
    this.stainMesh.renderOrder = 1;
    this.group.add(this.stainMesh, this.rockMesh, this.rockLine, this.gore.mesh);
  }

  /**
   * Kløyver et monster. `visual` er det som tegnes av det (flyttes hit og
   * fryses slik det står), `centre` midten av kroppen, `radius` omtrent
   * hvor stort det er, `color` fargen på det som spruter (slim), og `push`
   * farten trykket fra kuttet gir begge halvdelene.
   */
  split(visual: THREE.Object3D, centre: THREE.Vector3, radius: number, gore: Gore, color: THREE.Color, push: THREE.Vector3): void {
    visual.updateWorldMatrix(true, true);
    // Planet går en tilfeldig vei gjennom monsteret hver gang
    const n = _n.set(rnd(-1, 1), rnd(-0.8, 0.8), rnd(-1, 1));
    if (n.lengthSq() < 0.05) n.set(1, 0, 0);
    n.normalize();
    const other = SkeletonUtils.clone(visual);
    visual.matrixWorld.decompose(other.position, other.quaternion, other.scale);
    const inside = gore === 'slime' ? color.clone().lerp(INSIDE.slime, 0.45) : INSIDE[gore];
    const sep = 1.6 + Math.min(3, radius) * 0.9;
    [visual, other].forEach((obj, i) => {
      const sign = i === 0 ? 1 : -1;
      const root = new THREE.Group();
      root.position.copy(centre);
      this.group.add(root);
      root.attach(obj);
      const plane = new THREE.Plane();
      const half: Half = {
        root,
        plane,
        n: n.clone().multiplyScalar(sign),
        vel: n.clone().multiplyScalar(sign * sep * rnd(0.8, 1.25)).add(push),
        axis: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).cross(n).normalize(),
        spin: rnd(1.5, 4.5) * (Math.random() < 0.5 ? -1 : 1),
        age: 0,
        rest: radius * 0.4,
        landed: false,
        gore,
        color: color.clone(),
        mats: [],
        geos: new Set(),
        disposers: [],
      };
      half.vel.y += rnd(2, 4.5);
      if (!Number.isFinite(half.axis.x) || half.axis.lengthSq() < 0.01) half.axis.set(0, 0, 1);
      this.dress(obj, half, inside);
      this.place(half);
      this.halves.push(half);
    });
    this.spray(centre, radius, n, gore, color, push);
    if (gore !== 'stone') {
      const tone = gore === 'slime' ? color.clone().multiplyScalar(0.8) : BLOOD[0]!;
      this.stain(centre.x, centre.z, 0.7 + radius * 0.9, tone);
      for (let i = 0; i < 3; i++) this.stain(centre.x + rnd(-1.6, 1.6) * (1 + radius), centre.z + rnd(-1.6, 1.6) * (1 + radius), rnd(0.25, 0.6) * (0.6 + radius * 0.5), tone);
    }
  }

  /** Bytter materialene i en halvdel med kopier som kuttes av planet og viser innsiden. */
  private dress(obj: THREE.Object3D, half: Half, inside: THREE.Color): void {
    const done = new Map<THREE.Material, THREE.Material>();
    // Fargen skrives rett ut på skjermen, så den gjøres om til skjermfarger her
    const uInside = { value: inside.clone().convertLinearToSRGB() };
    const swap = (m: THREE.Material): THREE.Material => {
      let c = done.get(m);
      if (c) return c;
      // userData kan peke på ting som ikke lar seg kopiere
      const data = m.userData;
      m.userData = {};
      c = m.clone();
      m.userData = data;
      c.userData = data;
      const compile = m.onBeforeCompile;
      const key = m.customProgramCacheKey;
      const show = m.side !== THREE.BackSide;
      c.clippingPlanes = [half.plane];
      if (show) {
        c.side = THREE.DoubleSide;
        // Skyggen skal falle som før, ellers skygger forsiden for seg selv
        c.shadowSide = m.shadowSide ?? (m.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.BackSide);
      }
      c.clipShadows = true;
      c.onBeforeCompile = (shader, renderer) => {
        compile.call(c, shader, renderer);
        if (!show || !shader.fragmentShader.includes('#include <dithering_fragment>')) return;
        shader.uniforms.uInside = uInside;
        shader.fragmentShader = shader.fragmentShader
          .replace('void main() {', 'uniform vec3 uInside;\nvoid main() {')
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (!gl_FrontFacing) gl_FragColor = vec4(uInside, gl_FragColor.a);');
      };
      c.customProgramCacheKey = () => `${key.call(m)}|cleft${show ? 1 : 0}`;
      done.set(m, c);
      half.mats.push(c);
      return c;
    };
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
      mesh.frustumCulled = false;
      const geo = mesh.geometry;
      const mark = () => half.geos.add(geo);
      geo.addEventListener('dispose', mark);
      half.disposers.push({ geo, fn: mark });
    });
  }

  /** Kuttplanet følger halvdelen der den er nå. */
  private place(h: Half): void {
    h.plane.normal.copy(h.n).applyQuaternion(h.root.quaternion);
    h.plane.constant = -h.plane.normal.dot(h.root.position);
  }

  /** Det som spruter ut av snittet. */
  private spray(at: THREE.Vector3, r: number, n: THREE.Vector3, gore: Gore, color: THREE.Color, push: THREE.Vector3): void {
    const k = Math.min(2.2, 0.6 + r * 0.6);
    // Spruten går mest ut langs snittflaten
    const dir = (speed: number) => {
      _v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1));
      _v.addScaledVector(n, -_v.dot(n) * 0.8).normalize().multiplyScalar(speed);
      return _v.addScaledVector(push, 0.5);
    };
    if (gore === 'stone') {
      const count = Math.round(12 * k);
      for (let i = 0; i < count && this.rocks.length < ROCKS; i++) {
        const v = dir(rnd(3, 9) * k);
        this.rocks.push({
          pos: new THREE.Vector3(at.x + rnd(-0.5, 0.5) * r, at.y + rnd(-0.6, 0.6) * r, at.z + rnd(-0.5, 0.5) * r),
          vel: new THREE.Vector3(v.x, v.y + rnd(2, 6), v.z),
          axis: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(),
          angle: rnd(0, 6),
          spin: rnd(-9, 9),
          size: rnd(0.1, 0.34) * k * 0.7,
          age: 0,
          life: rnd(2.2, 3.4),
          tone: Math.floor(Math.random() * STONE.length),
        });
      }
      for (let i = 0; i < 14 * k; i++) {
        const v = dir(rnd(2, 7));
        this.gore.spawn({ x: at.x, y: at.y + rnd(-0.5, 0.5) * r, z: at.z, vx: v.x, vy: v.y + rnd(1, 4), vz: v.z, gravity: 12, drag: 0.8, life: rnd(0.5, 1.1), size: rnd(0.06, 0.14), color: STONE[i % 3]!, edge: STONE_EDGE, shape: CHUNK, rot: rnd(0, 6), spin: rnd(-10, 10) });
      }
      // Steinstøv som henger igjen
      for (let i = 0; i < 6 * k; i++) {
        const v = dir(rnd(0.5, 2.5));
        this.gore.spawn({ x: at.x, y: at.y + rnd(-0.4, 0.4) * r, z: at.z, vx: v.x, vy: v.y + 0.6, vz: v.z, gravity: -0.4, drag: 2.2, life: rnd(0.7, 1.3), size: rnd(0.25, 0.5) * k, grow: 0.6, color: DUST, edge: STONE[1]!, shape: BLOB, rot: rnd(0, 6), spin: rnd(-1, 1) });
      }
      return;
    }
    const slime = gore === 'slime';
    const edge = slime ? color.clone().multiplyScalar(0.45) : BLOOD_EDGE;
    const light = color.clone().lerp(INSIDE.slime, 0.4);
    const count = Math.round((slime ? 34 : 30) * k);
    for (let i = 0; i < count; i++) {
      const v = dir(rnd(2.5, 9) * (0.7 + k * 0.3));
      const ichor = !slime && i % 6 === 0;
      const col = slime ? (i % 3 === 0 ? light : color) : ichor ? ICHOR : BLOOD[i % 3]!;
      // Dråper som strekker seg i farten, og noen tyngre klumper
      const blob = i % 7 === 0;
      this.gore.spawn({ x: at.x + n.x * rnd(-0.1, 0.1), y: at.y + rnd(-0.3, 0.3) * r, z: at.z + n.z * rnd(-0.1, 0.1), vx: v.x, vy: v.y + rnd(1.5, 5), vz: v.z, gravity: 15, drag: 0.5, life: rnd(0.55, 1.2), size: (blob ? rnd(0.08, 0.15) : rnd(0.04, 0.1)) * k, color: col, edge: ichor ? ICHOR_EDGE : edge, shape: blob ? BLOB : DROP, stretch: blob ? 0 : 3.2, rot: rnd(0, 6), spin: blob ? rnd(-6, 6) : 0 });
    }
  }

  /** Fjerner alt (ny runde). */
  clear(): void {
    for (const h of this.halves) this.drop(h);
    this.halves.length = 0;
    this.rocks.length = 0;
    this.stains.length = 0;
    this.stainMesh.count = 0;
    this.rockMesh.count = this.rockLine.count = 0;
  }

  private drop(h: Half): void {
    this.group.remove(h.root);
    for (const { geo, fn } of h.disposers) geo.removeEventListener('dispose', fn);
    h.disposers.length = 0;
    for (const m of h.mats) m.dispose();
    for (const g of h.geos) g.dispose();
  }

  update(dt: number): void {
    for (let i = this.halves.length - 1; i >= 0; i--) {
      const h = this.halves[i]!;
      h.age += dt;
      if (h.age >= LIFE + SHRINK) {
        this.drop(h);
        this.halves.splice(i, 1);
        continue;
      }
      const p = h.root.position;
      if (!h.landed || h.vel.lengthSq() > 0.01) {
        h.vel.y -= GRAVITY * dt;
        p.addScaledVector(h.vel, dt);
        if (h.spin !== 0) h.root.quaternion.premultiply(_q.setFromAxisAngle(h.axis, h.spin * dt));
        const floor = this.groundAt(p.x, p.z) + h.rest;
        if (p.y < floor && h.vel.y < 0) {
          p.y = floor;
          const hard = -h.vel.y;
          // Et lite sprett, så blir den liggende
          h.vel.y = hard > 3 ? hard * 0.22 : 0;
          h.vel.x *= 0.45;
          h.vel.z *= 0.45;
          h.spin = hard > 3 ? h.spin * 0.35 : 0;
          if (!h.landed) this.thud(h, hard);
          h.landed = true;
          if (hard <= 3) h.vel.set(0, 0, 0);
        }
      }
      if (h.age > LIFE) h.root.scale.setScalar(Math.max(0.001, 1 - (h.age - LIFE) / SHRINK));
      this.place(h);
    }

    let n = 0;
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i]!;
      r.age += dt;
      if (r.age >= r.life) {
        this.rocks.splice(i, 1);
        continue;
      }
      r.vel.y -= GRAVITY * dt;
      r.pos.addScaledVector(r.vel, dt);
      r.angle += r.spin * dt;
      const floor = this.groundAt(r.pos.x, r.pos.z) + r.size * 0.5;
      if (r.pos.y < floor && r.vel.y < 0) {
        r.pos.y = floor;
        r.vel.y *= -0.3;
        r.vel.x *= 0.6;
        r.vel.z *= 0.6;
        r.spin *= 0.5;
        if (Math.abs(r.vel.y) < 1) r.vel.y = 0;
      }
      const left = r.life - r.age;
      _s.setScalar(r.size * Math.min(1, left / 0.4));
      this.rockMesh.setMatrixAt(n, _m.compose(r.pos, _q.setFromAxisAngle(r.axis, r.angle), _s));
      this.rockMesh.setColorAt(n, STONE[r.tone]!);
      n++;
    }
    this.rockMesh.count = this.rockLine.count = n;
    if (n > 0) {
      this.rockMesh.instanceMatrix.clearUpdateRanges();
      this.rockMesh.instanceMatrix.addUpdateRange(0, n * 16);
      this.rockMesh.instanceMatrix.needsUpdate = true;
      if (this.rockMesh.instanceColor) {
        this.rockMesh.instanceColor.clearUpdateRanges();
        this.rockMesh.instanceColor.addUpdateRange(0, n * 3);
        this.rockMesh.instanceColor.needsUpdate = true;
      }
    }
    // Flekkene flyter litt ut, ligger, og trekker seg sammen til slutt
    let sn = 0;
    for (let i = this.stains.length - 1; i >= 0; i--) {
      const st = this.stains[i]!;
      st.age += dt;
      if (st.age >= STAIN_LIFE) {
        this.stains.splice(i, 1);
        continue;
      }
      const grow = 1 - Math.pow(1 - Math.min(1, st.age / 0.35), 3);
      const k = st.size * (0.35 + 0.65 * grow) * Math.min(1, (STAIN_LIFE - st.age) / 1.5);
      this.stainMesh.setMatrixAt(sn, _m.compose(_v.set(st.x, st.y, st.z), _q.setFromAxisAngle(_up, st.turn), _s.set(k, 1, k)));
      this.stainMesh.setColorAt(sn, st.color);
      sn++;
    }
    this.stainMesh.count = sn;
    if (sn > 0) {
      this.stainMesh.instanceMatrix.clearUpdateRanges();
      this.stainMesh.instanceMatrix.addUpdateRange(0, sn * 16);
      this.stainMesh.instanceMatrix.needsUpdate = true;
      if (this.stainMesh.instanceColor) {
        this.stainMesh.instanceColor.clearUpdateRanges();
        this.stainMesh.instanceColor.addUpdateRange(0, sn * 3);
        this.stainMesh.instanceColor.needsUpdate = true;
      }
    }
    this.gore.update(dt);
  }

  /** En flekk av slim eller blod på bakken. */
  private stain(x: number, z: number, size: number, color: THREE.Color): void {
    if (this.stains.length >= STAINS) this.stains.shift();
    this.stains.push({ x, y: this.groundAt(x, z) + 0.03, z, size, turn: rnd(0, 6.3), age: 0, color: color.clone() });
  }

  /** Halvdelen klasker i bakken. */
  private thud(h: Half, hard: number): void {
    const p = h.root.position;
    const y = p.y - h.rest + 0.08;
    const k = Math.min(1.6, 0.5 + h.rest);
    if (h.gore !== 'stone') this.stain(p.x, p.z, 0.5 + h.rest * 1.6, h.gore === 'slime' ? _c.copy(h.color).multiplyScalar(0.8) : BLOOD[0]!);
    const count = Math.round(Math.min(10, 3 + hard) * k);
    for (let i = 0; i < count; i++) {
      const a = rnd(0, Math.PI * 2);
      const s = rnd(1, 3.5);
      if (h.gore === 'stone') this.gore.spawn({ x: p.x, y, z: p.z, vx: Math.cos(a) * s, vy: rnd(0.4, 1.4), vz: Math.sin(a) * s, gravity: -0.3, drag: 2.4, life: rnd(0.5, 1), size: rnd(0.2, 0.4) * k, grow: 0.5, color: DUST, edge: STONE[1]!, shape: BLOB, rot: rnd(0, 6), spin: rnd(-1, 1) });
      else {
        const slime = h.gore === 'slime';
        this.gore.spawn({ x: p.x, y, z: p.z, vx: Math.cos(a) * s, vy: rnd(1.5, 4), vz: Math.sin(a) * s, gravity: 15, drag: 0.5, life: rnd(0.35, 0.7), size: rnd(0.05, 0.11) * k, color: slime ? h.color : BLOOD[i % 3]!, edge: slime ? _c.copy(h.color).multiplyScalar(0.45).clone() : BLOOD_EDGE, shape: DROP, stretch: 2, rot: 0, spin: 0 });
      }
    }
  }

  /** Antall halvdeler som ligger ute (for testene). */
  get count(): number {
    return this.halves.length;
  }
}
