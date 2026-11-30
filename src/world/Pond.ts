import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng, range } from '../core/random';
import { BROOK, nearestOnLine, WORLD } from './layout';
import { paintedMaterial, type PaintPalette } from './painted/paint';
import { stillMaterial } from './water/paintedWater';

/** Brukes ikke til fargene (de ligger i hjørnene), men materialet trenger en palett. */
const PLANT: PaintPalette = { shadow: '#2a5a3a', mid: '#4f9a45', light: '#78c850', highlight: '#b6e06a' };

/** Hvor froskene oppfører seg (tider i sekunder, avstander i meter). */
const FROG = {
  count: 4,
  /** Kommer du nærmere enn dette, hopper frosken i vannet. */
  scare: 2.6,
  /** Den kommer ikke opp igjen på et blad som er nærmere deg enn dette. */
  safe: 3.6,
  /** Hvor lenge den sitter før den hopper til et annet blad. */
  sit: [5, 14] as const,
  /** Hvor lenge den er under vann. */
  under: [4, 8] as const,
  hop: 0.5,
  dive: 0.38,
} as const;

interface Pad {
  x: number;
  z: number;
  r: number;
  /** Har bladet en blomst? Da sitter frosken litt til siden. */
  flower: boolean;
  taken: boolean;
}

type FrogState = 'sit' | 'hop' | 'dive' | 'under' | 'rise';

interface Frog {
  mesh: THREE.Mesh;
  pad: number;
  state: FrogState;
  /** Tid igjen i tilstanden (sit, under) eller tid brukt (hop, dive, rise). */
  t: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  phase: number;
}

function colored(g: THREE.BufferGeometry, color: (x: number, y: number, z: number, out: THREE.Color) => void): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  const pos = flat.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    color(pos.getX(i), pos.getY(i), pos.getZ(i), c);
    col.set([c.r, c.g, c.b], i * 3);
  }
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return flat;
}

/** Et vannliljeblad: rundt, med et hakk, litt oppbrettet kant og lysere årer ut fra midten. */
function padGeometry(r: number, turn: number): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(r, 22, 0.22, Math.PI * 2 - 0.44);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const d = Math.hypot(pos.getX(i), pos.getZ(i)) / r;
    pos.setY(i, d * d * r * 0.07);
  }
  g.rotateY(turn);
  g.computeVertexNormals();
  const dark = new THREE.Color('#3f8f43');
  const light = new THREE.Color('#7cc452');
  return colored(g, (x, _y, z, out) => {
    const d = Math.hypot(x, z) / r;
    const vein = Math.abs(Math.sin(Math.atan2(z, x) * 5 + turn * 5));
    out.copy(dark).lerp(light, 0.25 + d * 0.5 + (vein > 0.94 ? 0.25 : 0));
  });
}

/** En vannlilje: to kranser med spisse kronblad som åpner seg, og en gul midte. */
function lilyGeometry(size: number, pink: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.Color(pink ? '#f6a8cf' : '#fbf6ee');
  const tip = new THREE.Color(pink ? '#fde3f0' : '#ffffff');
  const heart = new THREE.Color(pink ? '#e2609f' : '#f3e2b8');
  const ring = (count: number, len: number, tilt: number, offset: number) => {
    for (let i = 0; i < count; i++) {
      const p = new THREE.SphereGeometry(1, 7, 5);
      p.scale(len * 0.3, len * 0.07, len * 0.5);
      p.translate(0, 0, len * 0.5);
      p.rotateX(-tilt);
      p.rotateY((i / count) * Math.PI * 2 + offset);
      parts.push(colored(p, (x, y, z, out) => out.copy(heart).lerp(base, Math.min(1, Math.hypot(x, z) / (len * 0.35))).lerp(tip, Math.min(1, (Math.hypot(x, z) / len) ** 2 + y * 2))));
    }
  };
  ring(8, size, 0.35, 0);
  ring(6, size * 0.8, 0.85, 0.4);
  ring(4, size * 0.55, 1.25, 0.1);
  const mid = new THREE.SphereGeometry(size * 0.16, 8, 6);
  mid.translate(0, size * 0.16, 0);
  parts.push(colored(mid, (_x, _y, _z, out) => out.set('#f6c93c')));
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

/** En liten frosk som sitter på huk: grønn rygg, lys buk, gule øyne. Nesa peker mot +z. */
function frogGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const back = new THREE.Color('#5aa83a');
  const belly = new THREE.Color('#cfe39a');
  const dark = new THREE.Color('#3d7d2c');
  const skin = (g: THREE.BufferGeometry, low: number, high: number) =>
    colored(g, (x, y, z, out) => {
      out.copy(belly).lerp(back, Math.min(1, Math.max(0, (y - low) / (high - low))));
      // Mørkere flekker på ryggen
      if (y > high * 0.8 && Math.sin(x * 140) * Math.sin(z * 110) > 0.55) out.lerp(dark, 0.6);
    });
  const body = new THREE.SphereGeometry(1, 12, 9);
  body.scale(0.062, 0.046, 0.085);
  body.rotateX(-0.32);
  body.translate(0, 0.052, 0);
  parts.push(skin(body, 0.02, 0.07));
  const head = new THREE.SphereGeometry(1, 10, 8);
  head.scale(0.052, 0.034, 0.05);
  head.translate(0, 0.078, 0.062);
  parts.push(skin(head, 0.055, 0.09));
  for (const s of [-1, 1]) {
    // Bakbein, brettet sammen langs siden
    const thigh = new THREE.SphereGeometry(1, 8, 6);
    thigh.scale(0.026, 0.028, 0.058);
    thigh.rotateY(s * 0.5);
    thigh.translate(s * 0.058, 0.03, -0.035);
    parts.push(skin(thigh, 0.01, 0.05));
    const foot = new THREE.SphereGeometry(1, 6, 4);
    foot.scale(0.02, 0.008, 0.045);
    foot.rotateY(s * -0.5);
    foot.translate(s * 0.075, 0.008, 0.0);
    parts.push(skin(foot, 0, 0.012));
    // Forbein
    const arm = new THREE.CylinderGeometry(0.011, 0.014, 0.06, 6);
    arm.rotateX(0.35);
    arm.translate(s * 0.045, 0.03, 0.06);
    parts.push(skin(arm, 0, 0.06));
    // Øyne som stikker opp
    const eye = new THREE.SphereGeometry(0.019, 8, 6);
    eye.translate(s * 0.03, 0.108, 0.07);
    parts.push(colored(eye, (x, _y, z, out) => out.set(Math.abs(x) > 0.036 || z > 0.082 ? '#1b1b16' : '#f0d24e')));
  }
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  g.computeVertexNormals();
  return g;
}

/** Siv i vannkanten: lange strå og noen brune dunkjevler. */
function reedGeometry(rng: () => number, spots: [number, number, number][]): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const blade: number[] = [];
  const green = new THREE.Color();
  const brown = new THREE.Color('#6b4a2c');
  const quad = (x: number, y: number, z: number, h: number, w: number, a: number, lean: number, c: THREE.Color, y0: number, y1: number, rand: number) => {
    const sx = Math.cos(a) * w;
    const sz = Math.sin(a) * w;
    const lx = Math.cos(a + 1.3) * lean;
    const lz = Math.sin(a + 1.3) * lean;
    const p = (side: number, t: number, taper: number): void => {
      pos.push(x + sx * side * taper + lx * t * t, y + h * t, z + sz * side * taper + lz * t * t);
      const k = 0.7 + t * 0.5;
      col.push(c.r * k, c.g * k, c.b * k);
      blade.push(y0 + (y1 - y0) * t, rand, 0.5);
    };
    const tris: [number, number, number][] = [[-1, 0, 1], [1, 0, 1], [1, 1, 0.25], [-1, 0, 1], [1, 1, 0.25], [-1, 1, 0.25]];
    for (const [s, t, tp] of tris) p(s, t, tp);
  };
  for (const [x, y, z] of spots) {
    const n = 5 + Math.floor(rng() * 5);
    for (let i = 0; i < n; i++) {
      const px = x + range(rng, -0.35, 0.35);
      const pz = z + range(rng, -0.35, 0.35);
      const h = range(rng, 0.8, 1.5);
      const a = rng() * Math.PI;
      const rand = rng();
      green.set('#6fae45').lerp(new THREE.Color('#9ac85a'), rng());
      quad(px, y, pz, h, 0.035, a, range(rng, 0.05, 0.3), green, 0, 1, rand);
      // Hver tredje har en brun dunkjevle øverst
      if (i % 3 === 0) quad(px, y + h * 0.78, pz, h * 0.2, 0.05, a, 0, brown, 0.78, 0.98, rand);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Liljedammen: stille, grønnblått vann som speiler himmelen, vannliljer i
 * hvitt og rosa, siv i kanten og noen små frosker. Froskene sitter på
 * bladene, hopper mellom dem, og stuper i vannet hvis du kommer for nær.
 */
export class Pond {
  readonly group = new THREE.Group();
  /** Kalles når en frosk plasker i vannet (verdens x og z). */
  onPlop?: (x: number, z: number) => void;
  private readonly pads: Pad[] = [];
  private readonly frogs: Frog[] = [];
  private readonly rng = createRng(WORLD.seed + 77);
  private readonly level: number;

  constructor(groundAt: (x: number, z: number) => number) {
    const { pond } = WORLD;
    const rng = this.rng;
    this.level = pond.waterLevel;

    // Vannflaten: hvert hjørne vet hvor dypt det er, til farge og kant
    const size = pond.radius * 2.8;
    const n = 44;
    const water = new THREE.PlaneGeometry(size, size, n, n);
    water.rotateX(-Math.PI / 2);
    water.translate(pond.x, pond.waterLevel, pond.z);
    const wp = water.getAttribute('position');
    const depth = new Float32Array(wp.count);
    for (let i = 0; i < wp.count; i++) depth[i] = pond.waterLevel - groundAt(wp.getX(i), wp.getZ(i));
    water.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
    water.setAttribute('aSlope', new THREE.BufferAttribute(new Float32Array(wp.count), 1));
    const surface = new THREE.Mesh(water, stillMaterial());
    surface.renderOrder = 1;
    surface.name = 'pond';
    this.group.add(surface);

    // Vannliljeblader der det er dypt nok, ikke der bekken renner inn
    let tries = 0;
    while (this.pads.length < 13 && tries++ < 600) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * pond.radius * 0.85;
      const x = pond.x + Math.cos(a) * d;
      const z = pond.z + Math.sin(a) * d;
      const r = range(rng, 0.3, 0.52);
      if (pond.waterLevel - groundAt(x, z) < 0.3) continue;
      if (nearestOnLine(x, z, BROOK.points).d < 1.6) continue;
      if (this.pads.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r + 0.12)) continue;
      this.pads.push({ x, z, r, flower: false, taken: false });
    }
    const padParts: THREE.BufferGeometry[] = [];
    const lilyParts: THREE.BufferGeometry[] = [];
    this.pads.forEach((p, i) => {
      const g = padGeometry(p.r, rng() * Math.PI * 2);
      g.translate(p.x, pond.waterLevel + 0.012, p.z);
      padParts.push(g);
      if (i % 3 === 1) {
        p.flower = true;
        const l = lilyGeometry(range(rng, 0.2, 0.27), i % 2 === 1);
        l.rotateY(rng() * Math.PI);
        l.translate(p.x + p.r * 0.25, pond.waterLevel + 0.03, p.z - p.r * 0.2);
        lilyParts.push(l);
      }
    });
    const leafMat = paintedMaterial({ palette: PLANT, fromColor: true, wrap: 0.6, soft: 0.08, shade: 0.6 }, { side: THREE.DoubleSide, vertexColors: true });
    if (padParts.length) {
      const pads = new THREE.Mesh(mergeGeometries(padParts)!, leafMat);
      pads.receiveShadow = true;
      pads.renderOrder = 2;
      this.group.add(pads);
    }
    if (lilyParts.length) {
      const lilies = new THREE.Mesh(mergeGeometries(lilyParts)!, paintedMaterial({ palette: PLANT, fromColor: true, wrap: 0.9, soft: 0.1, shade: 0.75, translucency: 0.3 }, { side: THREE.DoubleSide, vertexColors: true }));
      lilies.castShadow = true;
      lilies.renderOrder = 2;
      this.group.add(lilies);
    }

    // Siv i vannkanten, i noen klynger
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + range(rng, -0.25, 0.25);
      for (let d = pond.radius * 1.2; d > pond.radius * 0.5; d -= 0.2) {
        const x = pond.x + Math.cos(a) * d;
        const z = pond.z + Math.sin(a) * d;
        const g = groundAt(x, z);
        if (g < pond.waterLevel - 0.08) {
          if (nearestOnLine(x, z, BROOK.points).d > 2) spots.push([x, g, z]);
          break;
        }
      }
    }
    const reeds = new THREE.Mesh(reedGeometry(rng, spots), paintedMaterial({ palette: PLANT, fromColor: true, wind: 'grass', upNormal: true, wrap: 0.3, soft: 0.1, translucency: 0.25, shade: 0.5, flatBlade: true }, { side: THREE.DoubleSide, vertexColors: true }));
    reeds.receiveShadow = true;
    reeds.name = 'reeds';
    this.group.add(reeds);

    // Froskene
    const frogGeo = frogGeometry();
    const frogMat = paintedMaterial({ palette: PLANT, fromColor: true, wrap: 0.6, soft: 0.08, shade: 0.55 }, { vertexColors: true });
    const free = this.pads.map((_, i) => i).filter((i) => this.pads[i]!.r > 0.36);
    for (let i = 0; i < FROG.count && free.length; i++) {
      const pad = free.splice(Math.floor(rng() * free.length), 1)[0]!;
      const mesh = new THREE.Mesh(frogGeo, frogMat);
      mesh.castShadow = true;
      mesh.scale.setScalar(range(rng, 1.25, 1.6));
      this.group.add(mesh);
      const frog: Frog = { mesh, pad, state: 'sit', t: range(rng, 1, FROG.sit[1]), from: new THREE.Vector3(), to: new THREE.Vector3(), phase: rng() * 10 };
      this.pads[pad]!.taken = true;
      this.seat(pad, frog.to);
      mesh.position.copy(frog.to);
      mesh.rotation.y = rng() * Math.PI * 2;
      this.frogs.push(frog);
    }
    this.group.name = 'pond';
  }

  /** Der en frosk sitter på et blad (litt til siden hvis det står en blomst der). */
  private seat(pad: number, out: THREE.Vector3): THREE.Vector3 {
    const p = this.pads[pad]!;
    const k = p.flower ? -0.3 : 0;
    return out.set(p.x + p.r * k, this.level + 0.02, p.z + p.r * -k * 0.8);
  }

  /** Et ledig blad innen rekkevidde av (x, z) og langt nok fra spilleren. -1 hvis ingen. */
  private freePad(x: number, z: number, reach: number, px: number, pz: number): number {
    const ok: number[] = [];
    this.pads.forEach((p, i) => {
      if (p.taken || p.r < 0.36) return;
      if (Math.hypot(p.x - x, p.z - z) > reach) return;
      if (Math.hypot(p.x - px, p.z - pz) < FROG.safe) return;
      ok.push(i);
    });
    return ok.length ? ok[Math.floor(this.rng() * ok.length)]! : -1;
  }

  /** Froskene lever sitt eget liv. `px`, `pz` = der spilleren står. */
  update(time: number, dt: number, px: number, pz: number): void {
    const { pond } = WORLD;
    for (const f of this.frogs) {
      const m = f.mesh;
      if (f.state === 'sit') {
        // Puster: strupen pumper litt
        const s = m.scale.x;
        m.scale.y = s * (1 + Math.sin(time * 5 + f.phase) * 0.05);
        f.t -= dt;
        const scared = Math.hypot(m.position.x - px, m.position.z - pz) < FROG.scare;
        if (scared) {
          // Stuper ut i vannet, bort fra deg
          const away = Math.atan2(m.position.z - pz, m.position.x - px) + range(this.rng, -0.5, 0.5);
          f.from.copy(m.position);
          let tx = m.position.x + Math.cos(away) * 0.8;
          let tz = m.position.z + Math.sin(away) * 0.8;
          // Holder seg i dammen
          const d = Math.hypot(tx - pond.x, tz - pond.z);
          const max = pond.radius * 0.7;
          if (d > max) {
            tx = pond.x + ((tx - pond.x) / d) * max;
            tz = pond.z + ((tz - pond.z) / d) * max;
          }
          f.to.set(tx, this.level - 0.08, tz);
          this.pads[f.pad]!.taken = false;
          f.state = 'dive';
          f.t = 0;
          m.rotation.y = Math.atan2(tx - f.from.x, tz - f.from.z);
        } else if (f.t <= 0) {
          const next = this.freePad(m.position.x, m.position.z, 3.4, px, pz);
          if (next < 0) f.t = 2;
          else {
            this.pads[f.pad]!.taken = false;
            this.pads[next]!.taken = true;
            f.pad = next;
            f.from.copy(m.position);
            this.seat(next, f.to);
            f.state = 'hop';
            f.t = 0;
            m.rotation.y = Math.atan2(f.to.x - f.from.x, f.to.z - f.from.z);
          }
        }
      } else if (f.state === 'hop' || f.state === 'dive') {
        const dur = f.state === 'hop' ? FROG.hop : FROG.dive;
        f.t += dt;
        const k = Math.min(1, f.t / dur);
        const dist = f.from.distanceTo(f.to);
        m.position.lerpVectors(f.from, f.to, k);
        m.position.y += Math.sin(k * Math.PI) * (0.18 + dist * 0.16);
        // Strekker seg ut i lufta
        const s = m.scale.x;
        const stretch = Math.sin(k * Math.PI);
        m.scale.z = s * (1 + stretch * 0.35);
        m.scale.y = s * (1 - stretch * 0.15);
        m.rotation.x = (0.5 - k) * 0.9 * (f.state === 'dive' ? 1.6 : 1);
        if (k >= 1) {
          m.scale.setScalar(s);
          m.rotation.x = 0;
          if (f.state === 'hop') {
            f.state = 'sit';
            f.t = range(this.rng, FROG.sit[0], FROG.sit[1]);
          } else {
            this.onPlop?.(f.to.x, f.to.z);
            m.visible = false;
            f.state = 'under';
            f.t = range(this.rng, FROG.under[0], FROG.under[1]);
          }
        }
      } else if (f.state === 'under') {
        f.t -= dt;
        if (f.t > 0) continue;
        const next = this.freePad(pond.x, pond.z, pond.radius, px, pz);
        if (next < 0) {
          f.t = 2;
          continue;
        }
        this.pads[next]!.taken = true;
        f.pad = next;
        this.seat(next, f.to);
        m.position.copy(f.to);
        m.rotation.y = this.rng() * Math.PI * 2;
        m.visible = true;
        f.state = 'rise';
        f.t = 0;
        this.onPlop?.(f.to.x + 0.25, f.to.z);
      } else {
        // Klatrer opp på bladet
        f.t += dt;
        const k = Math.min(1, f.t / 0.35);
        m.position.y = f.to.y - (1 - k) * 0.1;
        if (k >= 1) {
          f.state = 'sit';
          f.t = range(this.rng, FROG.sit[0], FROG.sit[1]);
        }
      }
    }
  }
}
