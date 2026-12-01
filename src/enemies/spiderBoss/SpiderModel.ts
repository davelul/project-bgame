/**
 * Utseendet til The Spider (Edderkoppdronningen): en stor, lodden edderkopp i
 * mørk plomme og indigo, med åtte blanke, rubinrøde øyne, to buede hoggtenner
 * og en hage av mose og lysende sopper på ryggen.
 *
 * Her er bare formen og hvordan den beveger seg: kroppen (forkropp, bakkropp,
 * kjever, følere), de åtte beina (tegnes fra hofte, kne og fot som regnes ut
 * i SpiderBoss) og soppene som puster, blir røde når hun er sint og slukner
 * én etter én når hun dør. Reglene for kampen ligger i SpiderBoss.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRng } from '../../core/random';
import { curve, faceOutward, tube } from '../../player/apprentice/build';
import { boulder } from '../../world/painted/boulder';
import { addOutline, outlineMaterial } from '../../world/painted/outline';
import { solidPaint } from '../../world/painted/paint';
import { plain, sphereDirs, surface, surfaceGeometry, tint, tufts, type Surface, type TuftSpec } from './shapes';

/** Lengden på lår og legg (m). */
export const THIGH = 2.7;
export const SHIN = 3.1;

const INK = '#171022';
const FUR = new THREE.Color('#3f3160');
const FUR_DARK = new THREE.Color('#2a2042');
const FUR_TIP = new THREE.Color('#8a76b4');
const LEG = new THREE.Color('#352a52');
const CLAW = new THREE.Color('#0e0a16');
const MOSS = ['#3d5c30', '#4f7a38', '#659142'].map((c) => new THREE.Color(c));
const CAPS = ['#45e8cf', '#78f0ff', '#ffb347', '#a8ff6a'].map((c) => new THREE.Color(c));
const RAGE_CAP = new THREE.Color('#ff3838');
const DEAD_CAP = new THREE.Color('#6f7a80');
const STEM = new THREE.Color('#efe6d6');
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Forkroppen: pæreformet, smalere mot hodet. Fram er +z. */
const THORAX: Surface = surface(v3(0, 0, 0.5), v3(0.95, 0.68, 1.08), (d) => 1 - 0.14 * Math.max(0, d.z) * Math.abs(d.x) - 0.06 * Math.max(0, -d.y), 0.045, 11);
/** Bakkroppen: stor og dråpeformet, tyngst bak og litt flat under. */
const ABDOMEN: Surface = surface(v3(0, 0.3, -1.38), v3(1.6, 1.38, 1.85), (d) => 1 - 0.2 * Math.max(0, d.z) ** 1.5 + 0.05 * Math.max(0, -d.z) - 0.08 * Math.max(0, -d.y) ** 2, 0.05, 23);

/** Soppene: hvor de står (u rundt, v fram/bak), størrelse, klokke- eller paraplyhatt, og farge. */
const SHROOMS: [u: number, v: number, size: number, bell: boolean, color: number][] = [
  [0.02, -0.12, 1.25, false, 0],
  [-0.5, 0.22, 0.85, false, 0],
  [0.52, 0.16, 0.95, false, 2],
  [-0.24, -0.52, 0.7, true, 1],
  [0.3, -0.44, 0.62, false, 2],
  [0.82, -0.14, 0.72, true, 3],
  [-0.8, -0.2, 0.66, false, 0],
  [0.06, 0.46, 0.6, true, 1],
  [-0.4, -0.06, 0.42, false, 1],
  [0.2, 0.2, 0.36, true, 0],
  [0.62, -0.5, 0.4, false, 2],
  [-0.62, 0.5, 0.38, true, 3],
  [-0.1, -0.78, 0.44, false, 0],
];

/** Et punkt på bakkroppen fra (u, v): u = vinkel rundt fra rett opp, v = fram/bak (−1 … 1). */
function abdomenDir(u: number, v: number, out: THREE.Vector3): THREE.Vector3 {
  const r = Math.sqrt(1 - v * v);
  return out.set(Math.sin(u) * r, Math.cos(u) * r, v).normalize();
}

/** Lysende ring rundt soppene. */
function glowTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** En sopphatt (paraply eller klokke) med bølget kant og lyse prikker. Gir også hvor lys hver del er. */
function capGeometry(size: number, bell: boolean, rng: () => number): { geo: THREE.BufferGeometry; shade: Float32Array } {
  const r = 0.4 * size + 0.08;
  const profile: [number, number][] = bell
    ? [[0.1, 0.1], [0.42, 0.06], [0.72, -0.04], [0.8, 0], [0.7, 0.36], [0.5, 0.72], [0.26, 0.96], [0, 1.04]]
    : [[0.12, 0.06], [0.5, 0.03], [0.9, -0.05], [1, 0], [0.88, 0.17], [0.62, 0.34], [0.3, 0.45], [0, 0.48]];
  const seg = 14;
  const lathe = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(Math.max(0.0005, x * r), y * r)), seg);
  // LatheGeometry gjentar første kolonne: sveis sømmen ved bare å bølge med hele perioder
  const pos = lathe.getAttribute('position');
  const ph = rng() * 6;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const rad = Math.hypot(x, z) / r;
    const a = Math.atan2(z, x);
    const wave = 1 + 0.07 * rad * Math.sin(a * 3 + ph);
    pos.setXYZ(i, x * wave, pos.getY(i) + 0.05 * r * rad * rad * Math.sin(a * 2 + ph * 1.7), z * wave);
  }
  faceOutward(lathe);
  lathe.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [plain(lathe)];
  const shades: number[] = [];
  {
    const p = parts[0]!.getAttribute('position');
    const n = parts[0]!.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      // Lysest på toppen, mørkere mot kanten og under hatten
      const top = p.getY(i) / (r * (bell ? 1.04 : 0.48));
      shades.push(n.getY(i) < -0.2 ? 0.52 : 0.66 + 0.36 * Math.max(0, top));
    }
  }
  // Lyse prikker på hatten
  const dots = bell ? 3 : 4;
  for (let i = 0; i < dots; i++) {
    const a = (i / dots) * Math.PI * 2 + rng() * 1.2;
    const k = 0.3 + rng() * 0.42;
    const y = bell ? (1.04 - 0.75 * k * k) * r : (0.48 - 0.3 * k * k) * r;
    const d = plain(new THREE.SphereGeometry(1, 7, 5).scale(r * 0.13, r * 0.06, r * 0.13).translate(Math.cos(a) * k * r * (bell ? 0.7 : 0.92), y - 0.005, Math.sin(a) * k * r * (bell ? 0.7 : 0.92)));
    parts.push(d);
    for (let j = 0; j < d.getAttribute('position').count; j++) shades.push(-1);
  }
  return { geo: mergeGeometries(parts)!, shade: Float32Array.from(shades) };
}

interface Cap {
  start: number;
  count: number;
  base: THREE.Color;
  phase: number;
  /** Når den slukner etter at hun dør (s). */
  dies: number;
  now: THREE.Color;
}

/** Det modellen trenger å vite hvert bilde. */
export interface SpiderLook {
  /** Forkroppen reiser seg (0–1). */
  rear: number;
  /** Hodet dukker ned i bittet (0–1). */
  dip: number;
  /** Bakkroppen løftes (+) eller senkes (−). */
  abdTilt: number;
  /** Kjevene spiles opp (0–1). */
  fangOpen: number;
  /** Fase to: 0 = rolig, 1 = rasende. */
  rage: number;
  /** Sekunder siden hun døde (−1 = lever). */
  dead: number;
  /** Hvor sterkt øynene og spinnvortene gløder. */
  eyeGlow: number;
  spinGlow: number;
  /** Hodet feier til siden (rad), f.eks. under giftspruten. */
  sweep: number;
  /** Et lite rykk i bakkroppen (rekyl når hun skyter), 0–1. */
  kick: number;
  /** Soppene blusser opp (0–1). */
  flare: number;
  /** Hvor fort hun går (m/s), for vuggingen. */
  speed: number;
}

const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

export class SpiderModel {
  /** Kroppen: legges i monsterets rot (som følger fysikken). */
  readonly body = new THREE.Group();
  /** Beina: i verdens rom, så føttene kan stå stille på bakken. */
  readonly legs = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly abdomen = new THREE.Group();
  /** Der gift og bitt kommer fra, og der silken kommer ut. */
  readonly mouth = new THREE.Object3D();
  readonly spinneret = new THREE.Object3D();
  /** Materialene som blinker når hun tar skade. */
  readonly materials: THREE.MeshLambertMaterial[] = [];
  /** Sopphattene i verden akkurat nå (for sporer): posisjon og farge. */
  readonly capCount = SHROOMS.length;

  private readonly furMat: THREE.MeshLambertMaterial;
  private readonly eyeMat: THREE.MeshLambertMaterial;
  private readonly spinMat: THREE.MeshLambertMaterial;
  private readonly jaws: THREE.Group[] = [];
  private readonly palps: THREE.Group[] = [];
  private readonly thighs: THREE.InstancedMesh;
  private readonly shins: THREE.InstancedMesh;
  private readonly caps: Cap[] = [];
  private readonly capMesh: THREE.Mesh;
  private readonly capShade: Float32Array;
  private readonly capColors: THREE.BufferAttribute;
  private readonly halo: THREE.Points;
  private readonly haloColors: THREE.BufferAttribute;
  private readonly capTops: THREE.Vector3[] = [];
  private readonly owned: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  private time = 0;
  private sway = 0;
  private abdLag = 0;

  constructor(seed = 7) {
    const rng = createRng(seed);
    const own = <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(x: T): T => {
      this.owned.push(x);
      return x;
    };
    const lit = (m: THREE.MeshLambertMaterial, glow = 0) => {
      m.userData.glow = glow;
      this.materials.push(m);
      return own(m);
    };
    // Pelsen: fløyelsmørk plomme med en lys kant mot lyset, så formene skiller seg fra hverandre
    this.furMat = lit(solidPaint('#ffffff', { rim: 0.5, wrap: 0.5, soft: 0.1, shade: 0.5 }, { vertexColors: true, side: THREE.DoubleSide, emissive: '#b01a26', emissiveIntensity: 0 }));
    const part = <T extends THREE.Object3D>(o: T, parent: THREE.Object3D): T => {
      parent.add(o);
      return o;
    };
    const solid = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, outline = 0.03) => {
      const mesh = new THREE.Mesh(own(geo), mat);
      mesh.castShadow = true;
      if (outline > 0) addOutline(mesh, outline, INK);
      return part(mesh, parent);
    };

    this.body.add(this.torso);
    this.torso.add(this.abdomen);
    this.abdomen.position.set(0, 0.35, -0.45);

    const p = v3();
    const n = v3();
    const dir = v3();
    const furColor = (pt: THREE.Vector3, nn: THREE.Vector3, out: THREE.Color) => {
      // Litt mørkere under, og flekkvis lysere på oversiden
      out.copy(FUR).lerp(FUR_DARK, Math.max(0, -nn.y) * 0.7 + 0.15 * Math.sin(pt.x * 5 + pt.z * 3));
    };

    // --- Forkroppen ------------------------------------------------------------
    solid(tint(surfaceGeometry(THORAX, 3), furColor), this.furMat, this.torso);
    const thoraxFur: TuftSpec[] = [];
    for (const d of sphereDirs(300, rng)) {
      // Ikke pels i ansiktet (der sitter øynene)
      if (d.z > 0.72 && d.y > -0.25) continue;
      THORAX.at(d, p);
      THORAX.normal(d, n);
      const len = 0.2 + rng() * 0.16;
      thoraxFur.push({ p: p.clone(), n: n.clone(), flow: v3((rng() - 0.5) * 0.4, -0.45, -1), len, width: 0.04 + rng() * 0.02, lift: 0.38 + rng() * 0.25, base: FUR.clone(), tip: FUR_TIP.clone().lerp(FUR, rng() * 0.5) });
    }
    // En lodden krage rundt ansiktet
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      dir.set(Math.cos(a) * 0.72, Math.sin(a) * 0.62 + 0.12, 0.74).normalize();
      THORAX.at(dir, p);
      THORAX.normal(dir, n);
      thoraxFur.push({ p: p.clone(), n: n.clone(), flow: v3(Math.cos(a), Math.sin(a), -0.3), len: 0.26 + rng() * 0.12, width: 0.045, lift: 0.6, base: FUR.clone(), tip: FUR_TIP.clone() });
    }
    const thoraxTufts = new THREE.Mesh(own(tufts(thoraxFur)), this.furMat);
    thoraxTufts.castShadow = true;
    this.torso.add(thoraxTufts);

    // Øynene: to store, to middels og fire små, blanke og rubinrøde, med to hvite glimt i hvert
    this.eyeMat = lit(solidPaint('#c4142c', { gloss: 1, wrap: 0.75, shade: 0.62 }, { emissive: '#7a0a18', emissiveIntensity: 1.2 }), 1.2);
    const eyes: [number, number, number, number][] = [
      [0.21, 0.02, 1, 0.175],
      [0.5, 0.14, 0.8, 0.115],
      [0.1, 0.36, 0.92, 0.08],
      [0.33, 0.42, 0.78, 0.075],
    ];
    const eyeGeos: THREE.BufferGeometry[] = [];
    const rimGeos: THREE.BufferGeometry[] = [];
    const shineGeos: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      for (const [ex, ey, ez, er] of eyes) {
        dir.set(side * ex, ey, ez).normalize();
        THORAX.at(dir, p);
        THORAX.normal(dir, n);
        p.addScaledVector(n, -er * 0.3);
        eyeGeos.push(plain(new THREE.SphereGeometry(er, 14, 10).translate(p.x, p.y, p.z)));
        // Mørk kant rundt øyet
        rimGeos.push(plain(new THREE.TorusGeometry(er * 0.97, er * 0.12, 6, 18)).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), n)).translate(p.x + n.x * er * 0.28, p.y + n.y * er * 0.28, p.z + n.z * er * 0.28));
        const up = v3(0, 1, 0).addScaledVector(n, -n.y).normalize();
        const right = v3().crossVectors(up, n);
        const shine = (dx: number, dy: number, s: number) => {
          const q = p.clone().addScaledVector(n, er * 0.86).addScaledVector(right, dx * er).addScaledVector(up, dy * er);
          shineGeos.push(plain(new THREE.SphereGeometry(er * s, 7, 5).translate(q.x, q.y, q.z)));
        };
        shine(-0.28, 0.34, 0.15);
        shine(0.2, -0.2, 0.07);
      }
    }
    solid(mergeGeometries(eyeGeos)!, this.eyeMat, this.torso, 0);
    solid(tint(mergeGeometries(rimGeos)!, FUR_DARK), this.furMat, this.torso, 0);
    const shine = new THREE.Mesh(own(mergeGeometries(shineGeos)!), own(new THREE.MeshBasicMaterial({ color: '#fff4f4' })));
    this.torso.add(shine);

    // Kjevene: lodne klumper med lange, innoverbuede hoggtenner (mørke ved rota, lyse i spissen)
    const fangMat = lit(solidPaint('#ffffff', { gloss: 0.7, wrap: 0.6, shade: 0.6, rim: 0.3 }, { vertexColors: true, emissive: '#ffd9c2', emissiveIntensity: 0 }));
    const ivory = new THREE.Color('#f1e4c6');
    const fangBase = new THREE.Color('#4a3328');
    const fangTip = new THREE.Color('#fffbee');
    for (const side of [-1, 1]) {
      const jaw = new THREE.Group();
      dir.set(side * 0.23, -0.34, 0.92).normalize();
      THORAX.at(dir, p);
      jaw.position.copy(p).add(v3(0, 0.06, -0.1));
      const lump = tint(new THREE.SphereGeometry(1, 12, 9).scale(0.21, 0.3, 0.22).translate(0, -0.1, 0.06), furColor);
      solid(lump, this.furMat, jaw, 0.025);
      const jawFur: TuftSpec[] = [];
      for (const d of sphereDirs(22, rng)) {
        if (d.y < -0.5) continue;
        jawFur.push({ p: v3(d.x * 0.21, d.y * 0.3 - 0.1, d.z * 0.22 + 0.06), n: d.clone(), flow: v3(0, -1, 0.2), len: 0.16, width: 0.032, lift: 0.5, base: FUR.clone(), tip: FUR_TIP.clone() });
      }
      const jf = new THREE.Mesh(own(tufts(jawFur)), this.furMat);
      jaw.add(jf);
      const pts = curve([v3(0, -0.24, 0.1), v3(side * -0.01, -0.5, 0.2), v3(side * -0.08, -0.74, 0.19), v3(side * -0.19, -0.92, 0.08)], 12);
      const fang = tube(pts, (t) => 0.085 * (1 - t) ** 0.8 + 0.008, 9);
      const top = pts[0]!.y;
      const bottom = pts[pts.length - 1]!.y;
      tint(fang, (q, _n, out) => {
        const t = (top - q.y) / (top - bottom);
        out.copy(fangBase).lerp(ivory, Math.min(1, t * 3.2));
        if (t > 0.6) out.lerp(fangTip, (t - 0.6) / 0.4);
      });
      fang.deleteAttribute('uv');
      solid(fang, fangMat, jaw, 0.018);
      this.torso.add(jaw);
      this.jaws.push(jaw);

      // Følere (pedipalper): korte, lodne armer ved siden av kjevene som dirrer litt
      const palp = new THREE.Group();
      dir.set(side * 0.5, -0.26, 0.82).normalize();
      THORAX.at(dir, p);
      palp.position.copy(p).add(v3(0, 0, -0.08));
      const arm = tube(curve([v3(0, 0, 0), v3(side * 0.08, -0.12, 0.3), v3(side * 0.05, -0.42, 0.5), v3(side * -0.02, -0.66, 0.46)], 10), (t) => 0.105 - 0.05 * t, 8);
      arm.deleteAttribute('uv');
      solid(tint(arm, LEG), this.furMat, palp, 0.022);
      const palpFur: TuftSpec[] = [];
      for (let i = 0; i < 12; i++) {
        const t = 0.15 + (i / 12) * 0.8;
        const a = rng() * Math.PI * 2;
        const at = v3(side * 0.07 * Math.sin(t * 3), -0.66 * t * t - 0.05 * t, 0.5 * Math.sin(t * 1.9));
        const nn = v3(Math.cos(a), 0.3, Math.sin(a)).normalize();
        palpFur.push({ p: at.addScaledVector(nn, 0.07), n: nn, flow: v3(0, -1, 0.3), len: 0.15, width: 0.03, lift: 0.5, base: LEG.clone(), tip: FUR_TIP.clone() });
      }
      palp.add(new THREE.Mesh(own(tufts(palpFur)), this.furMat));
      this.torso.add(palp);
      this.palps.push(palp);
    }
    this.mouth.position.set(0, -0.5, 1.75);
    this.torso.add(this.mouth);

    // --- Bakkroppen ------------------------------------------------------------
    solid(tint(surfaceGeometry(ABDOMEN, 4), furColor), this.furMat, this.abdomen, 0.034);
    const inMoss = (d: THREE.Vector3) => d.y > 0.34 + 0.16 * Math.sin(d.x * 7 + 1) * Math.cos(d.z * 6);
    const abdFur: TuftSpec[] = [];
    for (const d of sphereDirs(760, rng)) {
      // Pelsen ligger i lag rundt nedre halvdel og langs sidene; på toppen gror mosen
      if (inMoss(d) && rng() < 0.85) continue;
      ABDOMEN.at(d, p);
      ABDOMEN.normal(d, n);
      const low = Math.max(0, 0.5 - d.y);
      const len = 0.3 + rng() * 0.22 + low * 0.16;
      abdFur.push({ p: p.clone(), n: n.clone(), flow: v3((rng() - 0.5) * 0.5, -0.75, -0.8), len, width: 0.05 + rng() * 0.025, lift: 0.36 + rng() * 0.3, base: FUR.clone().lerp(FUR_DARK, rng() * 0.5), tip: FUR_TIP.clone().lerp(FUR, rng() * 0.6) });
    }
    const abdTufts = new THREE.Mesh(own(tufts(abdFur)), this.furMat);
    abdTufts.castShadow = true;
    this.abdomen.add(abdTufts);

    // Mosen: myke, overlappende puter i tre grønntoner, med dusker som henger ned over pelsen
    const gardenMat = lit(solidPaint('#ffffff', { wrap: 0.65, soft: 0.12, shade: 0.55, rim: 0.25 }, { vertexColors: true, side: THREE.DoubleSide, emissive: '#3a5a2c', emissiveIntensity: 0 }));
    const garden: THREE.BufferGeometry[] = [];
    const q = new THREE.Quaternion();
    const UP = v3(0, 1, 0);
    for (let i = 0; i < 34; i++) {
      const u = (rng() - 0.5) * 2.1;
      const v = (rng() - 0.5) * 1.5 - 0.08;
      abdomenDir(u, v, dir);
      ABDOMEN.at(dir, p);
      ABDOMEN.normal(dir, n);
      const r = 0.3 + rng() * 0.3;
      const g = boulder(rng, r, 0.34 + rng() * 0.12, 3);
      const col = MOSS[i % 3]!.clone().offsetHSL((rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.05);
      tint(g, (pt, _n, out) => out.copy(col).multiplyScalar(0.82 + 0.3 * Math.max(0, pt.y / (r * 0.4))));
      g.applyQuaternion(q.setFromUnitVectors(UP, n).multiply(new THREE.Quaternion().setFromAxisAngle(UP, rng() * 6)));
      g.translate(p.x - n.x * 0.03, p.y - n.y * 0.03, p.z - n.z * 0.03);
      garden.push(plain(g));
    }
    const mossFur: TuftSpec[] = [];
    for (const d of sphereDirs(900, rng)) {
      const edge = d.y - (0.34 + 0.16 * Math.sin(d.x * 7 + 1) * Math.cos(d.z * 6));
      if (edge < -0.1 || edge > 0.14 || rng() < 0.35) continue;
      ABDOMEN.at(d, p);
      ABDOMEN.normal(d, n);
      const col = MOSS[Math.floor(rng() * 3)]!;
      mossFur.push({ p: p.clone(), n: n.clone(), flow: v3(d.x, -1, d.z * 0.5), len: 0.2 + rng() * 0.22, width: 0.045 + rng() * 0.03, lift: 0.4, base: col.clone().multiplyScalar(0.8), tip: col.clone().lerp(new THREE.Color('#8fb85a'), 0.4) });
    }
    // Lodne mosedusker oppå putene
    for (const d of sphereDirs(520, rng)) {
      if (d.y < 0.42) continue;
      ABDOMEN.at(d, p);
      ABDOMEN.normal(d, n);
      const col = MOSS[Math.floor(rng() * 3)]!;
      mossFur.push({ p: p.clone().addScaledVector(n, 0.05 + rng() * 0.08), n: n.clone(), flow: v3(rng() - 0.5, 0.2, rng() - 0.5), len: 0.1 + rng() * 0.1, width: 0.035, lift: 0.9, base: col.clone().multiplyScalar(0.9), tip: col.clone().lerp(new THREE.Color('#a4cc66'), 0.5) });
    }
    garden.push(tufts(mossFur));

    // Soppene: buede, kremhvite stilker og lysende hatter
    const capGeos: THREE.BufferGeometry[] = [];
    const shades: number[] = [];
    const haloPos: number[] = [];
    let start = 0;
    SHROOMS.forEach(([u, v, size, bell, color], i) => {
      abdomenDir(u, v, dir);
      ABDOMEN.at(dir, p);
      ABDOMEN.normal(dir, n);
      const grow = n.clone().lerp(UP, 0.55).normalize();
      const lean = v3(rng() - 0.5, 0, rng() - 0.5).multiplyScalar(0.5);
      const h = 0.46 * size + 0.16;
      const base = p.clone().addScaledVector(n, -0.06);
      const mid = base.clone().addScaledVector(grow, h * 0.55).addScaledVector(lean, h * 0.22);
      const top = base.clone().addScaledVector(grow, h).addScaledVector(lean, h * 0.12);
      const sr = 0.06 * size + 0.024;
      const stem = tube(curve([base, mid, top], 7), (t) => sr * (1.25 - 0.45 * t), 7);
      stem.deleteAttribute('uv');
      garden.push(plain(tint(stem, (pt, _n, out) => out.copy(STEM).multiplyScalar(0.72 + 0.28 * Math.min(1, pt.distanceTo(base) / h)))));
      const { geo, shade } = capGeometry(size, bell, rng);
      const tilt = top.clone().sub(mid).normalize().lerp(UP, 0.35).normalize();
      geo.applyQuaternion(q.setFromUnitVectors(UP, tilt));
      geo.translate(top.x, top.y - 0.02 * size, top.z);
      capGeos.push(geo);
      const count = geo.getAttribute('position').count;
      for (const s of shade) shades.push(s);
      this.caps.push({ start, count, base: CAPS[color]!, phase: rng() * 6.28, dies: 0.1 + (((i * 7) % SHROOMS.length) / SHROOMS.length) * 0.75, now: new THREE.Color() });
      start += count;
      const capTop = top.clone().addScaledVector(tilt, (bell ? 0.2 : 0.08) * size);
      this.capTops.push(capTop);
      haloPos.push(capTop.x, capTop.y, capTop.z);
    });
    solid(mergeGeometries(garden)!, gardenMat, this.abdomen, 0.02);
    const capGeo = own(mergeGeometries(capGeos)!);
    this.capShade = Float32Array.from(shades);
    this.capColors = new THREE.BufferAttribute(new Float32Array(this.capShade.length * 3), 3);
    this.capColors.setUsage(THREE.DynamicDrawUsage);
    capGeo.setAttribute('color', this.capColors);
    this.capMesh = new THREE.Mesh(capGeo, own(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false })));
    this.capMesh.castShadow = true;
    const capLine = new THREE.Mesh(capGeo, outlineMaterial(0.014, '#12222a'));
    capLine.name = 'outline';
    this.capMesh.add(capLine);
    this.abdomen.add(this.capMesh);
    // Et mykt skjær rundt hver sopp
    const haloGeo = own(new THREE.BufferGeometry());
    haloGeo.setAttribute('position', new THREE.Float32BufferAttribute(haloPos, 3));
    this.haloColors = new THREE.BufferAttribute(new Float32Array(SHROOMS.length * 3), 3);
    this.haloColors.setUsage(THREE.DynamicDrawUsage);
    haloGeo.setAttribute('color', this.haloColors);
    const glow = glowTexture();
    if (glow) own(glow);
    this.halo = new THREE.Points(haloGeo, own(new THREE.PointsMaterial({ size: 2.1, map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true })));
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 5;
    this.abdomen.add(this.halo);

    // Spinnvortene bakerst: gløder perlehvitt når hun spinner
    this.spinMat = lit(solidPaint('#e6def6', { wrap: 0.6, shade: 0.6, gloss: 0.4 }, { emissive: '#f3efff', emissiveIntensity: 0.1 }), 0.1);
    const spin: THREE.BufferGeometry[] = [];
    for (const [sx, sy, len] of [[-0.14, 0, 0.34], [0.14, 0, 0.34], [0, 0.13, 0.26]] as const) {
      dir.set(sx * 0.4, -0.3 + sy, -1).normalize();
      ABDOMEN.at(dir, p);
      const cone = new THREE.ConeGeometry(0.11, len, 9).translate(0, len / 2, 0);
      cone.applyQuaternion(q.setFromUnitVectors(UP, v3(sx * 0.6, -0.45, -1).normalize()));
      cone.translate(p.x, p.y, p.z + 0.05);
      spin.push(plain(cone));
    }
    solid(mergeGeometries(spin)!, this.spinMat, this.abdomen, 0.02);
    dir.set(0, -0.3, -1).normalize();
    ABDOMEN.at(dir, p);
    this.spinneret.position.copy(p).add(v3(0, -0.12, -0.3));
    this.abdomen.add(this.spinneret);

    // --- Beina ---------------------------------------------------------------
    // Lår: tykkest ved hofta og kneet, med en svak bue, pels langs oversiden og en lodden dusk på kneet.
    // Formene er laget i full lengde (y fra 0 til lengden), så konturen ikke strekkes.
    const thigh: THREE.BufferGeometry[] = [];
    const tg = tube(curve([v3(0, 0, 0), v3(0, THIGH * 0.3, 0.07), v3(0, THIGH * 0.7, 0.08), v3(0, THIGH, 0)], 14), (t) => 0.16 - 0.055 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.03 * Math.max(0, t - 0.75) * 4, 10);
    thigh.push(plain(tint(tg, LEG)));
    thigh.push(plain(tint(new THREE.SphereGeometry(0.175, 12, 9).translate(0, THIGH, 0), LEG)));
    thigh.push(plain(tint(new THREE.SphereGeometry(0.19, 12, 9).translate(0, 0, 0), LEG)));
    const thighFur: TuftSpec[] = [];
    for (let i = 0; i < 14; i++) {
      const t = 0.08 + (i / 14) * 0.8;
      const a = (rng() - 0.5) * 1.6;
      const nn = v3(Math.sin(a), 0, Math.cos(a));
      thighFur.push({ p: v3(nn.x * 0.11, THIGH * t, 0.08 * Math.sin(Math.PI * t) + nn.z * 0.11), n: nn, flow: v3(0, 1, 0.1), len: 0.36 + rng() * 0.14, width: 0.04, lift: 0.5, base: LEG.clone(), tip: FUR_TIP.clone().lerp(LEG, 0.35) });
    }
    for (const d of sphereDirs(22, rng)) {
      // Dusken på kneet stritter utover
      if (d.y < -0.3 || d.z < -0.5) continue;
      thighFur.push({ p: v3(d.x * 0.16, THIGH + d.y * 0.16, d.z * 0.16), n: d.clone(), flow: v3(0, 0.6, 1), len: 0.3 + rng() * 0.16, width: 0.04, lift: 0.8, base: LEG.clone(), tip: FUR_TIP.clone() });
    }
    thigh.push(tufts(thighFur));
    const thighGeo = own(mergeGeometries(thigh)!);
    // Legg: smalner mot en mørk, spiss klo
    const shin: THREE.BufferGeometry[] = [];
    const sg = tube(curve([v3(0, 0, 0), v3(0, SHIN * 0.35, 0.06), v3(0, SHIN * 0.75, 0.04), v3(0, SHIN, -0.02)], 16), (t) => (t < 0.84 ? 0.135 - 0.085 * t : 0.064 * Math.max(0, 1 - (t - 0.84) / 0.16) ** 0.7 + 0.004), 10);
    shin.push(plain(tint(sg, (pt, _n, out) => out.copy(LEG).lerp(CLAW, Math.min(1, Math.max(0, (pt.y / SHIN - 0.78) * 9))))));
    const shinFur: TuftSpec[] = [];
    for (let i = 0; i < 12; i++) {
      const t = 0.05 + (i / 12) * 0.64;
      const a = (rng() - 0.5) * 2.2;
      const nn = v3(Math.sin(a), 0, Math.cos(a));
      const r = 0.135 - 0.085 * t;
      shinFur.push({ p: v3(nn.x * r * 0.8, SHIN * t, nn.z * r * 0.8 + 0.05), n: nn, flow: v3(0, 1, 0.05), len: 0.3 + rng() * 0.12 - t * 0.1, width: 0.035, lift: 0.45, base: LEG.clone(), tip: FUR_TIP.clone().lerp(LEG, 0.4) });
    }
    // En liten krans av hår rett over kloa
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const nn = v3(Math.sin(a), 0, Math.cos(a));
      shinFur.push({ p: v3(nn.x * 0.04, SHIN * 0.76, nn.z * 0.04), n: nn, flow: v3(0, 1, 0), len: 0.22, width: 0.03, lift: 0.4, base: LEG.clone(), tip: FUR_TIP.clone().lerp(LEG, 0.5) });
    }
    shin.push(tufts(shinFur));
    const shinGeo = own(mergeGeometries(shin)!);
    const limb = (geo: THREE.BufferGeometry) => {
      const im = new THREE.InstancedMesh(geo, this.furMat, 8);
      im.castShadow = true;
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const line = new THREE.InstancedMesh(geo, outlineMaterial(0.026, INK), 8);
      line.instanceMatrix = im.instanceMatrix;
      line.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      line.frustumCulled = false;
      line.name = 'outline';
      line.raycast = () => {};
      this.legs.add(im, line);
      return im;
    };
    this.thighs = limb(thighGeo);
    this.shins = limb(shinGeo);
    this.update(0, { rear: 0, dip: 0, abdTilt: 0, fangOpen: 0, rage: 0, dead: -1, eyeGlow: 1.2, spinGlow: 0.1, sweep: 0, kick: 0, flare: 0, speed: 0 });
  }

  /**
   * Legger bein nummer `i` fra hofta via kneet til foten (verden). Lår og
   * legg vris så oversiden (med pelsen) vender ut av knekken i kneet.
   */
  setLeg(i: number, hx: number, hy: number, hz: number, kx: number, ky: number, kz: number, fx: number, fy: number, fz: number): void {
    // Planet beinet ligger i
    _x.set(fx - hx, fy - hy, fz - hz).cross(_p.set(kx - hx, ky - hy, kz - hz));
    if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0);
    _x.normalize();
    // Formene har y langs beinet (hofta eller kneet i y = 0) og oversiden mot +z
    let len = _y.set(kx - hx, ky - hy, kz - hz).length() || 1e-3;
    _y.divideScalar(len);
    _z.crossVectors(_x, _y);
    _m.makeBasis(_x, _y.multiplyScalar(len / THIGH), _z).setPosition(hx, hy, hz);
    this.thighs.setMatrixAt(i, _m);
    len = _y.set(fx - kx, fy - ky, fz - kz).length() || 1e-3;
    _y.divideScalar(len);
    _z.crossVectors(_x, _y);
    _m.makeBasis(_x, _y.multiplyScalar(len / SHIN), _z).setPosition(kx, ky, kz);
    this.shins.setMatrixAt(i, _m);
    this.thighs.instanceMatrix.needsUpdate = true;
    this.shins.instanceMatrix.needsUpdate = true;
  }

  /** Toppen av sopp nummer `i` i verden, og fargen den lyser i nå. */
  capWorld(i: number, out: THREE.Vector3): THREE.Color {
    this.abdomen.localToWorld(out.copy(this.capTops[i]!));
    return this.caps[i]!.now;
  }

  update(dt: number, s: SpiderLook): void {
    this.time += dt;
    const t = this.time;
    const dead = s.dead >= 0;
    const sink = dead ? Math.min(1, Math.max(0, (s.dead - 0.8) / 1.4)) : 0;
    // Det siste rykket: hun kaster seg bakover før hun synker sammen
    const jerk = dead ? Math.exp(-s.dead * 3.2) * Math.sin(Math.min(1, s.dead / 0.25) * Math.PI * 0.5) : 0;
    const breathe = dead ? 0 : Math.sin(t * 2.2);
    this.sway += dt * (1.5 + s.speed * 2.2);
    const walk = Math.min(1, s.speed / 2.6);

    this.torso.rotation.x = -s.rear * 0.55 + s.dip * 0.28 - jerk * 0.5 + sink * 0.16 + walk * 0.02 * Math.sin(this.sway * 2);
    this.torso.rotation.z = walk * 0.035 * Math.sin(this.sway) + (dead ? sink * 0.1 : 0);
    this.torso.rotation.y = s.sweep;
    this.torso.position.y = -sink * 1.25 + breathe * 0.03 + jerk * 0.25;
    this.torso.scale.setScalar(1 + breathe * 0.006);

    // Bakkroppen henger litt etter, puster og rykker til når hun skyter
    const want = dead ? 0.14 : -s.abdTilt * 0.6;
    this.abdLag += (want - this.abdLag) * Math.min(1, dt * 8);
    this.abdomen.rotation.x = this.abdLag + breathe * 0.012 - s.kick * 0.1 + walk * 0.03 * Math.sin(this.sway * 2 + 1);
    this.abdomen.rotation.z = walk * 0.04 * Math.sin(this.sway + 0.8);
    this.abdomen.position.z = -0.45 + s.kick * 0.16;
    const puff = 1 + breathe * 0.012 + s.kick * 0.04;
    this.abdomen.scale.set(puff, puff * (1 - sink * 0.12), 1 / puff);

    // Kjevene spiles ut til sidene og vippes fram
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const jaw = this.jaws[i]!;
      jaw.rotation.z = -side * s.fangOpen * 0.5 + side * 0.02 * breathe;
      jaw.rotation.x = -s.fangOpen * 0.35 + (dead ? sink * 0.3 : 0);
      // Følerne dirrer lett, og løftes når hun reiser seg
      const palp = this.palps[i]!;
      const quiver = dead ? 0 : Math.sin(t * 9 + i * 2.1) * 0.04 * (0.4 + 0.6 * Math.max(0, Math.sin(t * 0.9 + i))) + Math.sin(t * 1.7 + i * 1.3) * 0.07;
      palp.rotation.x = quiver - s.fangOpen * 0.3 - s.rear * 0.4 + sink * 0.5;
      palp.rotation.z = side * (s.fangOpen * 0.25 + quiver * 0.5);
    }

    // Øynene og spinnvortene
    this.eyeMat.userData.glow = dead ? Math.max(0, 1.2 - s.dead * 1.4) : s.eyeGlow;
    this.spinMat.userData.glow = s.spinGlow;
    // Et svakt rødt skjær i pelsen når hun er sint
    this.furMat.userData.glow = s.rage * 0.1 * (dead ? Math.max(0, 1 - s.dead) : 1);

    // Soppene puster i hver sin takt, blir blodrøde i fase to, og flimrer og slukner én etter én når hun dør
    const col = this.capColors.array as Float32Array;
    const halo = this.haloColors.array as Float32Array;
    for (let i = 0; i < this.caps.length; i++) {
      const c = this.caps[i]!;
      let power = 0.86 + 0.14 * Math.sin(t * (1.6 + s.rage * 3.4) + c.phase) + s.flare * 0.5;
      let life = 1;
      if (dead) {
        const k = (s.dead - c.dies) / 0.35;
        // Flimrer rett før den slukner
        life = k < -1 ? 1 : k < 0 ? 0.55 + 0.45 * Math.sign(Math.sin(s.dead * 43 + c.phase)) : Math.max(0, 1 - k) * 0.4;
        power *= life;
      }
      _c.copy(c.base).lerp(RAGE_CAP, s.rage);
      c.now.copy(_c).multiplyScalar(life);
      const dull = dead ? 1 - Math.min(1, life * 1.4) : 0;
      const r = _c.r + (DEAD_CAP.r - _c.r) * dull;
      const g = _c.g + (DEAD_CAP.g - _c.g) * dull;
      const b = _c.b + (DEAD_CAP.b - _c.b) * dull;
      const lit = dull > 0 ? 0.8 + 0.2 * (1 - dull) : power;
      for (let j = c.start; j < c.start + c.count; j++) {
        const sh = this.capShade[j]!;
        if (sh < 0) {
          // Prikkene: nesten hvite
          col[j * 3] = (r * 0.35 + 0.65) * lit;
          col[j * 3 + 1] = (g * 0.35 + 0.65) * lit;
          col[j * 3 + 2] = (b * 0.35 + 0.65) * lit;
        } else {
          col[j * 3] = r * sh * lit;
          col[j * 3 + 1] = g * sh * lit;
          col[j * 3 + 2] = b * sh * lit;
        }
      }
      const h = (dead ? life : 1) * (0.34 + 0.12 * Math.sin(t * (1.6 + s.rage * 3.4) + c.phase) + s.flare * 0.4 + s.rage * 0.1);
      halo[i * 3] = _c.r * h;
      halo[i * 3 + 1] = _c.g * h;
      halo[i * 3 + 2] = _c.b * h;
    }
    this.capColors.needsUpdate = true;
    this.haloColors.needsUpdate = true;
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
  }
}
