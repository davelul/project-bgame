/**
 * Det du ser av Slimkongen: geléen, fjeset som er tegnet på den, de slukte
 * slimene som svømmer rundt inni, bobler, og gullkrona som spretter på toppen.
 * Ingen regler her: `SlimeKing` bestemmer hva han gjør og setter tallene i
 * `pose`, og modellen tegner det.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { solidPaint } from '../../world/painted/paint';
import { buildCrown } from './crown';
import { BODY_H, deformPoint, jellyDepthMaterial, jellyGeometry, jellyMaterial, jellyUniforms, tintJelly, type JellyUniforms } from './jelly';
import { KingFace, restFace, type FaceState } from './KingFace';

export const INNER_COLORS = ['#ff9ebb', '#7ad7ff', '#ffe066', '#c59bff'];

/** Alt som bestemmer hvordan kongen ser ut akkurat nå. */
export interface KingPose {
  /** Høyde og bredde (1 = vanlig). */
  sy: number;
  sxz: number;
  /** Skjørtet flyter utover (landing) og henger ned (i lufta). */
  splay: number;
  tail: number;
  /** Lener seg framover (+) eller bakover, og toppen som henger etter når han flytter seg (sidelengs, framover). */
  lean: number;
  swayX: number;
  swayZ: number;
  /** Oppblåste kinn. */
  puff: number;
  /** Gelé-dirring: styrke og fase. */
  wobble: number;
  wobblePhase: number;
  /** Hvor langt han har revnet i to (0–1). */
  split: number;
  /** Skjelving. */
  shake: number;
  /** 0 = grønn, 1 = rød. */
  rage: number;
  /** 1 = vanlig, 0 = helt borte. */
  alpha: number;
  /** Lysglimt inni magen (når magikeren kjemper imot). */
  flash: number;
  face: FaceState;
  /** Krona: hvor høyt den har sprettet (kongemål), hvor skjevt den sitter, hvor mye den har snurret, og om den vises. */
  crownLift: number;
  crownTilt: number;
  crownSpin: number;
  crownShow: boolean;
  /** Krona flyr hit fra et annet sted (når kongen revner): forskyvning i kongemål, og størrelse. */
  crownOff: THREE.Vector3;
  crownScale: number;
  /** Slimene inni presses fram mot munnen (spytt), eller til side (magikeren er der). */
  innerPush: number;
  innerAside: number;
  time: number;
}

export function restPose(): KingPose {
  return {
    sy: 1, sxz: 1, splay: 0, tail: 0, lean: 0, swayX: 0, swayZ: 0, puff: 0, wobble: 0, wobblePhase: 0, split: 0, shake: 0, rage: 0, alpha: 1, flash: 0,
    face: restFace(), crownLift: 0, crownTilt: 0.18, crownSpin: 0, crownShow: true, crownOff: new THREE.Vector3(), crownScale: 0.42, innerPush: 0, innerAside: 0, time: 0,
  };
}

function colored(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const col = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}

let tinyGeo: THREE.BufferGeometry | null = null;
/** En liten, søt slim med prikkøyne og smil (står i y = 0, omtrent 1 høy). Fargen settes av materialet. */
function tinySlime(): THREE.BufferGeometry {
  if (tinyGeo) return tinyGeo;
  const body = new THREE.SphereGeometry(1, 22, 16);
  const pos = body.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const k = y < 0 ? 1 + -y * 0.16 : 1 - y * y * 0.12;
    pos.setXYZ(i, pos.getX(i) * k, y < 0 ? y * 0.4 : y, pos.getZ(i) * k);
  }
  body.translate(0, 0.4, 0);
  body.computeVertexNormals();
  const parts = [colored(body, '#ffffff')];
  for (const s of [-1, 1]) {
    parts.push(colored(new THREE.SphereGeometry(1, 10, 8).scale(0.1, 0.15, 0.06).translate(s * 0.3, 0.72, 0.84), '#2a2030'));
    parts.push(colored(new THREE.SphereGeometry(1, 6, 5).scale(0.035, 0.04, 0.03).translate(s * 0.3 - 0.03, 0.78, 0.9), '#ffffff'));
  }
  const smile = new THREE.TorusGeometry(0.13, 0.028, 5, 12, Math.PI);
  smile.rotateZ(Math.PI);
  smile.rotateX(-0.2);
  smile.translate(0, 0.56, 0.95);
  parts.push(colored(smile, '#2a2030'));
  tinyGeo = mergeGeometries(parts);
  return tinyGeo;
}

const bubbleGeo = new THREE.SphereGeometry(1, 10, 8);
let glowTex: THREE.Texture | null = null;
function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,250,190,0.6)');
  g.addColorStop(1, 'rgba(255,240,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(cv);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

interface Inner {
  m: THREE.Mesh;
  a: number;
  b: number;
  s: number;
  /** Sekunder til den er tilbake (spyttet ut). */
  away: number;
}

interface Bubble {
  m: THREE.Mesh;
  x: number;
  z: number;
  y: number;
  v: number;
  s: number;
}

export class KingModel {
  /** Står på bakken (y = 0 er foten), i kongemål: skaler den til riktig størrelse. */
  readonly group = new THREE.Group();
  readonly uniforms: JellyUniforms = jellyUniforms();
  readonly jelly: THREE.MeshLambertMaterial;
  readonly body: THREE.Mesh;
  readonly face: KingFace;
  readonly crown: THREE.Group | null;
  readonly inner: Inner[] = [];
  /** Materialer som skal blinke når han tar skade. */
  readonly materials: THREE.MeshLambertMaterial[] = [];
  /** Fargen han har nå (til sprut og pøler). */
  readonly tint = new THREE.Color();
  private readonly depth: THREE.MeshDepthMaterial;
  private readonly bubbles: Bubble[] = [];
  private readonly glow: THREE.Sprite;
  private readonly p = new THREE.Vector3();
  private seed = 7;
  private thin = 0;

  constructor(opts: { small?: boolean; crown?: boolean; rng: () => number }) {
    const small = !!opts.small;
    this.jelly = jellyMaterial(this.uniforms);
    this.depth = jellyDepthMaterial(this.uniforms);
    this.body = new THREE.Mesh(jellyGeometry(), this.jelly);
    this.body.customDepthMaterial = this.depth;
    this.body.castShadow = true;
    this.body.renderOrder = 2;
    this.body.name = 'king-jelly';
    this.materials.push(this.jelly);
    this.face = new KingFace(this.uniforms, small ? 1.18 : 1);
    this.group.add(this.body, this.face.mesh);

    // Slimene han har slukt
    const n = small ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const c = INNER_COLORS[(i + (small && opts.crown ? 0 : small ? 2 : 0)) % INNER_COLORS.length]!;
      const mat = solidPaint(c, { gloss: 0.6, shade: 0.7, wrap: 0.7 }, { vertexColors: true, emissive: c, emissiveIntensity: 0.3, transparent: true, opacity: 0.92, depthWrite: false });
      mat.userData.glow = 0.3;
      this.materials.push(mat);
      const m = new THREE.Mesh(tinySlime(), mat);
      // Tegnes etter geléen, så de synes godt inni den
      m.renderOrder = 2.4;
      this.group.add(m);
      this.inner.push({ m, a: (i / n) * Math.PI * 2 + 0.6, b: opts.rng() * 6, s: (small ? 0.19 : 0.165) + opts.rng() * 0.035, away: -1 });
    }
    // Bobler som stiger sakte gjennom geléen
    const bubbleMat = new THREE.MeshBasicMaterial({ color: '#eaffd8', transparent: true, opacity: 0.55, depthWrite: false });
    for (let i = 0; i < (small ? 4 : 7); i++) {
      const m = new THREE.Mesh(bubbleGeo, bubbleMat);
      m.renderOrder = 2.2;
      this.group.add(m);
      const b: Bubble = { m, x: 0, z: 0, y: 0, v: 0, s: 0 };
      this.resetBubble(b, true);
      this.bubbles.push(b);
    }
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    this.glow.renderOrder = 2.6;
    this.glow.visible = false;
    this.group.add(this.glow);

    this.crown = opts.crown ? buildCrown() : null;
    if (this.crown) this.group.add(this.crown);
    tintJelly(this.jelly, this.uniforms, 0);
    this.tint.set('#44b856');
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private resetBubble(b: Bubble, anywhere = false): void {
    const a = this.rand() * Math.PI * 2;
    const r = Math.sqrt(this.rand()) * 0.62;
    b.x = Math.sin(a) * r;
    b.z = Math.cos(a) * r;
    b.y = anywhere ? 0.15 + this.rand() * 1.0 : 0.12;
    b.v = 0.1 + this.rand() * 0.16;
    b.s = 0.018 + this.rand() * 0.03;
  }

  /** En sverm bobler stiger fort opp (magikeren kjemper imot inni ham). */
  fizz(): void {
    for (const b of this.bubbles) {
      this.resetBubble(b);
      b.y = 0.3 + this.rand() * 0.3;
      b.v = 0.9 + this.rand() * 0.8;
      b.s *= 1.5;
    }
  }

  /** Toppen av kroppen akkurat nå (i kongemål), der krona sitter. */
  top(out: THREE.Vector3): THREE.Vector3 {
    return deformPoint(this.uniforms, out.set(0.07, BODY_H * 0.955, 0));
  }

  update(dt: number, pose: KingPose): void {
    const u = this.uniforms;
    u.uKA.value.set(pose.sxz, pose.sy, pose.splay, pose.tail);
    u.uKB.value.set(0, pose.lean, pose.swayX, pose.swayZ);
    u.uKC.value.set(pose.puff, pose.wobble, pose.wobblePhase, pose.split);
    u.uKD.value.set(pose.shake, pose.time, 0, 0);
    // Tynnere gelé mens magikeren er inni, så du ser ham
    this.thin += (pose.innerAside - this.thin) * Math.min(1, dt * 6);
    u.uKAlpha.value.set(0.9 - this.thin * 0.42, 0.97, pose.alpha, pose.flash * 0.5);
    tintJelly(this.jelly, u, pose.rage);
    this.tint.copy((this.jelly.userData.paint as Record<string, { value: THREE.Color }>).uPaintMid!.value);
    const shown = pose.alpha > 0.02;
    this.body.visible = shown;
    this.body.castShadow = pose.alpha > 0.5;
    this.face.mesh.visible = pose.alpha > 0.6;
    pose.face.rage = pose.rage;
    if (this.face.mesh.visible) this.face.draw(pose.face);

    // Slimene inni: svømmer i ring, presses fram mot munnen eller til side
    const p = this.p;
    for (const it of this.inner) {
      it.a += dt * 0.45;
      it.away -= dt;
      const show = it.away <= 0 && pose.alpha > 0.6 && pose.split < 0.5;
      it.m.visible = show;
      if (!show) continue;
      const orbit = 0.5 + pose.innerAside * 0.14;
      p.set(Math.sin(it.a) * orbit, 0.24 + Math.sin(pose.time * 1.3 + it.b) * 0.07 + 0.08 * Math.sin(it.a * 2 + it.b), Math.cos(it.a) * orbit * 0.8 - 0.08);
      // Mot munnen når han blåser opp
      p.x += (Math.sin(it.b * 3) * 0.3 - p.x) * pose.innerPush * 0.8;
      p.y += (0.48 + Math.cos(it.b * 5) * 0.1 - p.y) * pose.innerPush * 0.8;
      p.z += (0.55 - p.z) * pose.innerPush * 0.8;
      deformPoint(u, p);
      it.m.position.copy(p);
      const grow = it.away > -0.6 ? Math.max(0.01, -it.away / 0.6) : 1;
      it.m.scale.set(it.s * pose.sxz * grow, it.s * pose.sy * grow, it.s * pose.sxz * grow);
      it.m.rotation.y = Math.sin(pose.time * 0.6 + it.b) * 0.7 + pose.innerPush * 0;
      it.m.rotation.z = Math.sin(pose.time * 0.9 + it.b * 2) * 0.15;
    }

    for (const b of this.bubbles) {
      b.y += b.v * dt;
      const roof = BODY_H * 0.86 * Math.sqrt(Math.max(0, 1 - (b.x * b.x + b.z * b.z) / 0.8));
      if (b.y > roof) this.resetBubble(b);
      p.set(b.x + Math.sin(pose.time * 2 + b.y * 9) * 0.02, b.y, b.z);
      deformPoint(u, p);
      b.m.position.copy(p);
      b.m.scale.setScalar(b.s * Math.min(1, (roof - b.y) * 8 + 0.3));
      b.m.visible = shown && pose.split < 0.5;
    }

    this.glow.visible = pose.flash > 0.02 && shown;
    if (this.glow.visible) {
      deformPoint(u, p.set(0, 0.6, 0.1));
      this.glow.position.copy(p);
      this.glow.scale.setScalar(0.8 + pose.flash * 1.1);
      this.glow.material.opacity = Math.min(1, pose.flash * 1.4);
    }

    if (this.crown) {
      this.crown.visible = pose.crownShow;
      this.top(p);
      // Krona følger hellingen på toppen av kroppen
      const tiltZ = pose.crownTilt - pose.swayX * 0.5;
      const tiltX = (pose.lean + pose.swayZ * 0.5) * 0.9;
      this.crown.position.set(p.x + pose.crownOff.x, p.y - 0.06 + pose.crownLift + pose.crownOff.y, p.z + pose.crownOff.z);
      this.crown.rotation.set(tiltX + pose.crownSpin * 0.6, 0.3 + pose.crownSpin, tiltZ);
      this.crown.scale.setScalar(pose.crownScale);
    }
  }

  dispose(): void {
    this.jelly.dispose();
    this.depth.dispose();
    this.face.dispose();
    for (const it of this.inner) (it.m.material as THREE.Material).dispose();
    if (this.bubbles[0]) (this.bubbles[0].m.material as THREE.Material).dispose();
    this.glow.material.dispose();
    this.crown?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }
}
