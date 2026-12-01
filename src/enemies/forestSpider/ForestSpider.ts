/**
 * Skogsedderkoppen slik den ser ut og beveger seg: kroppen, de åtte beina og
 * animasjonen. Reglene (jakt, klatring, hopp) ligger i Spider; her får vi
 * bare vite hva den gjør (`state`, `speed`, `dead`) og lager bevegelsen:
 * beina går annenhver gang, bakkroppen dupper etter, følerne dirrer, den
 * krummer seg lavt før hoppet, strekker frambeina som gripeklør i lufta, og
 * krøller beina mykt sammen når den dør.
 *
 * Beina tegnes som kopier av to former (lår og legg), så en hel edderkopp
 * er rundt femten tegnekall.
 */
import * as THREE from 'three';
import { outlineMaterial } from '../../world/painted/outline';
import { solidPaint } from '../../world/painted/paint';
import { PALP, SHIN, SPIDER_INK, spiderFace, spiderShapes, THIGH, WAIST } from './SpiderLook';

export type SpiderState = 'ground' | 'crouch' | 'air' | 'wall' | 'perch';

/** Fargene på en edderkopp: pels, lysende flekker og øyne. */
export interface SpiderVariant {
  fur: string;
  spot: string;
  eye: string;
}

/** De fire slagene: plomme og rav, barkbrun og mynte, mosegrønn og gull, skiferblå og krimson. */
export const SPIDER_VARIANTS: SpiderVariant[] = [
  { fur: '#4e3d5c', spot: '#ffb647', eye: '#b86b1e' },
  { fur: '#594637', spot: '#6ef2d8', eye: '#6b4424' },
  { fur: '#536939', spot: '#e8d84a', eye: '#c9981a' },
  { fur: '#3f4b61', spot: '#ff5a6a', eye: '#a81c2e' },
];

/** Hvor mye flekkene lyser av seg selv. */
const SPOT_GLOW = 0.45;
/** Beina fra fram til bak: vinkel ut fra kroppen, hvor langt de svinger, og lengde. */
const LEGS: { base: number; swing: number; scale: number }[] = [
  { base: 0.95, swing: 1.15, scale: 1.08 },
  { base: 0.34, swing: 1, scale: 0.96 },
  { base: -0.28, swing: 1, scale: 0.94 },
  { base: -0.88, swing: 1.1, scale: 1.06 },
];
const LIFT = 0.7;
/** Hofta sitter så høyt over bakken når den står (m, før `size`). */
const HIP_HEIGHT = 0.4;
/** Midten av kroppen (fysikk-kula) over bakken (m). */
export const SPIDER_STANCE = 0.42;
/** Kneet i grunnstillingen, slik at foten akkurat når bakken for et bein med denne lengden. */
const kneeFor = (scale: number) => Math.asin(Math.max(-1, (-HIP_HEIGHT - scale * THIGH * Math.sin(LIFT)) / (scale * SHIN))) - LIFT;

/** Hvor beina vil stå i hver tilstand: [vinkel fram, lår opp, kne], lagt til grunnstillingen. */
type LegPose = [yaw: number, lift: number, knee: number];
const POSES: Record<SpiderState | 'dead', LegPose[]> = {
  ground: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
  // Knærne høyt, frambeina trukket litt tilbake: tar sats
  crouch: [[-0.22, 0.42, -0.42], [-0.1, 0.44, -0.4], [0.05, 0.46, -0.38], [0.12, 0.5, -0.3]],
  // De to fremste parene strekkes fram som gripeklør, de bakerste slenger etter
  air: [[0.42, -0.5, 1.35], [0.5, -0.38, 1.1], [-0.32, -0.42, 0.85], [-0.3, -0.5, 1.0]],
  // Ligger flatere inntil veggen
  wall: [[0.05, -0.22, 0.3], [0, -0.2, 0.28], [0, -0.2, 0.28], [-0.05, -0.22, 0.3]],
  perch: [[0.12, -0.26, 0.34], [0.04, -0.22, 0.3], [-0.04, -0.22, 0.3], [-0.12, -0.26, 0.34]],
  // Ligger på ryggen: beina slår over til magesiden og krøller seg inn over den
  dead: [[-0.55, -1.4, -0.5], [-0.2, -1.52, -0.38], [0.2, -1.52, -0.38], [0.55, -1.4, -0.52]],
};

/** En fjær som drar en verdi mot et mål, med litt overslag. */
class Spring {
  v = 0;
  constructor(public x = 0) {}
  step(to: number, dt: number, freq: number, damp: number): number {
    // Delt i små steg så den er stabil også når bildene kommer ujevnt
    const n = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += ((to - this.x) * freq * freq - 2 * damp * freq * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

interface Leg {
  side: 1 | -1;
  index: number;
  phase: number;
  yaw: Spring;
  lift: Spring;
  knee: Spring;
  /** Hvert bein er litt kjappere eller tregere enn de andre, så de ikke beveger seg helt likt. */
  quick: number;
}

const _hip = new THREE.Matrix4();
const _rot = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1.7);

let glintMat: THREE.MeshBasicMaterial | null = null;
let mossMat: THREE.MeshLambertMaterial | null = null;

export class ForestSpider {
  readonly group = new THREE.Group();
  /** Materialene som blinker når den blir truffet (eies av denne edderkoppen). */
  readonly materials: THREE.MeshLambertMaterial[] = [];
  /** Hva den gjør nå (settes av Spider). */
  state: SpiderState = 'ground';
  /** Farten langs bakken eller veggen (m/s). */
  speed = 0;
  /** Farten oppover (m/s): nesa og bakkroppen følger hoppet. */
  rise = 0;
  dead = false;
  /** Har fått øye på deg fra lurestedet (0–1): øynene glimter og den spenner seg. */
  alert = 0;
  /** Farten gangen regnes mot (m/s): ved denne farten går beina for fullt. */
  walkSpeed = 2.6;
  /** Hvor langt i dødskrøllen den er (0–1), for den som vil vite når beina er inne. */
  curl = 0;

  private readonly body = new THREE.Group();
  private readonly abdomen = new THREE.Group();
  private readonly palps: THREE.Mesh[] = [];
  private readonly glints: THREE.Mesh;
  private readonly thighs: THREE.InstancedMesh;
  private readonly shins: THREE.InstancedMesh;
  private readonly thighLines: THREE.InstancedMesh;
  private readonly shinLines: THREE.InstancedMesh;
  private readonly legs: Leg[] = [];
  private readonly faceMat: THREE.MeshLambertMaterial;
  private readonly height = new Spring();
  private readonly pitch = new Spring();
  private readonly tail = new Spring();
  private readonly squash = new Spring();
  private time: number;
  private gait: number;
  private moving = 0;
  private was: SpiderState = 'ground';

  constructor(variant: SpiderVariant, readonly size = 1, seed = 0) {
    const s = spiderShapes();
    this.time = seed * 7.3;
    this.gait = seed * 3.1;
    // Pels med varm og kjølig lystone og tydelig kantlys, så den skiller seg fra skogbunnen
    const fur = solidPaint(variant.fur, { rim: 0.45, wrap: 0.55, shade: 0.58, soft: 0.1 }, { vertexColors: true, side: THREE.DoubleSide, emissive: variant.fur, emissiveIntensity: 0 });
    const spot = solidPaint(variant.spot, { wrap: 0.8, shade: 0.8 }, { emissive: variant.spot, emissiveIntensity: SPOT_GLOW });
    spot.userData.glow = SPOT_GLOW;
    this.faceMat = solidPaint('#ffffff', { gloss: 1, wrap: 0.8, shade: 0.78 }, { vertexColors: true, emissive: variant.eye, emissiveIntensity: 0 });
    this.materials.push(fur, spot, this.faceMat);
    glintMat ??= new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const line = outlineMaterial(0.016, SPIDER_INK);
    const thin = outlineMaterial(0.013, SPIDER_INK);

    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, shadow = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadow;
      parent.add(m);
      return m;
    };
    this.group.add(this.body);
    mesh(s.thorax, fur, this.body, true);
    mesh(s.thoraxLine, line, this.body);
    const face = mesh(spiderFace(variant.eye), this.faceMat, this.body);
    mesh(face.geometry, outlineMaterial(0.007, SPIDER_INK), this.body);
    this.glints = mesh(s.glints, glintMat, this.body);
    for (const side of [1, -1]) {
      const p = mesh(s.palp, fur, this.body);
      p.position.set(PALP.x * side, PALP.y, PALP.z);
      this.palps.push(p);
    }
    this.abdomen.position.copy(WAIST);
    this.body.add(this.abdomen);
    mesh(s.abdomen, fur, this.abdomen, true);
    mesh(s.abdomenLine, line, this.abdomen);
    mesh(s.spots, spot, this.abdomen);
    // De største har fått en mosedott og en kvist på ryggen, som dronningen
    if (size > 1.05) {
      mossMat ??= solidPaint('#ffffff', { wrap: 0.65, soft: 0.12, shade: 0.55, rim: 0.25 }, { vertexColors: true, side: THREE.DoubleSide });
      mesh(s.moss, mossMat, this.abdomen);
    }

    const legMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean) => {
      const m = new THREE.InstancedMesh(geo, mat, 8);
      m.castShadow = shadow;
      // Beina rekker langt ut: ett fast omriss for hele edderkoppen
      m.boundingSphere = BOUNDS;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.body.add(m);
      return m;
    };
    this.thighs = legMesh(s.thigh, fur, true);
    this.shins = legMesh(s.shin, fur, true);
    this.thighLines = legMesh(s.thigh, thin, false);
    this.shinLines = legMesh(s.shin, thin, false);
    // Linjene bruker de samme plassene som beina
    this.thighLines.instanceMatrix = this.thighs.instanceMatrix;
    this.shinLines.instanceMatrix = this.shins.instanceMatrix;
    for (const side of [1, -1] as const) {
      for (let i = 0; i < 4; i++) {
        // To grupper som går annenhver gang
        const phase = ((i + (side > 0 ? 0 : 1)) % 2) * Math.PI;
        this.legs.push({ side, index: i, phase, yaw: new Spring(), lift: new Spring(), knee: new Spring(), quick: 0.86 + (((i * 5 + (side > 0 ? 0 : 3) + Math.floor(seed * 8)) % 8) / 8) * 0.3 });
      }
    }
    // Store og små står like godt på bakken: kroppen løftes eller senkes med størrelsen
    this.group.scale.setScalar(size);
    this.group.position.y = (size - 1) * SPIDER_STANCE;
    this.update(0);
  }

  /** Et rykk i kroppen når den blir truffet eller lander. */
  jolt(strength = 1): void {
    this.squash.v -= 5 * strength;
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    const pose = this.dead ? 'dead' : this.state;
    const key = POSES[pose];
    if (this.state !== this.was) {
      // Lander: kroppen gir etter
      if (this.was === 'air' && this.state === 'ground' && !this.dead) this.jolt(1.2);
      this.was = this.state;
    }
    const ground = !this.dead && (this.state === 'ground' || this.state === 'wall');
    const moving = ground ? Math.min(1, this.speed / this.walkSpeed) : 0;
    this.moving += (moving - this.moving) * Math.min(1, dt * 12);
    this.gait += dt * (6 + this.speed * 3.2) * (ground ? 1 : 0);
    const lurk = !this.dead && this.state === 'perch' ? 1 : 0;
    const alert = this.dead ? 0 : this.alert;
    const crouch = !this.dead && this.state === 'crouch' ? 1 : alert * 0.6;
    const air = !this.dead && this.state === 'air' ? 1 : 0;

    // --- Kroppen: høyde, nikk, og bakkroppen som henger etter ----------------------
    const breath = Math.sin(t * 2.3) * 0.5 + Math.sin(t * 1.1 + 1) * 0.5;
    const bob = Math.abs(Math.sin(this.gait)) * 0.035 * this.moving;
    const freq = this.dead ? 13 : 20;
    const y = this.height.step(-crouch * 0.14 + (this.dead ? -0.02 : 0), dt, freq, 0.5);
    const sq = this.squash.step(0, dt, 22, 0.32);
    const nose = air * THREE.MathUtils.clamp(this.rise * 0.05, -0.45, 0.45);
    const px = this.pitch.step(-crouch * 0.2 + nose, dt, freq, 0.55);
    this.body.position.y = 0.02 + y + bob + sq * 0.05 + breath * 0.006 * (1 - this.moving);
    this.body.rotation.set(px + Math.sin(this.gait * 2) * 0.03 * this.moving, Math.sin(this.gait) * 0.05 * this.moving, Math.sin(this.gait) * 0.07 * this.moving);
    this.body.scale.set(1 - sq * 0.12, 1 + sq * 0.2, 1 - sq * 0.12);
    // Bakkroppen: ekstra lavt før hoppet, slenger opp i lufta, dupper etter i gangen
    const tailTo = crouch * 0.34 - air * 0.22 - nose * 0.5 + (this.dead ? 0.12 : 0);
    const tail = this.tail.step(tailTo, dt, this.dead ? 11 : 14, 0.38);
    this.abdomen.rotation.set(tail + Math.sin(this.gait * 2 - 1.1) * 0.06 * this.moving + breath * 0.02, Math.sin(this.gait - 0.9) * 0.08 * this.moving, 0);
    const puff = 1 + breath * 0.012;
    this.abdomen.scale.set(puff, puff, 1 + air * 0.05);

    // --- Følerne dirrer, mest når den sitter på lur ---------------------------------
    const quiver = 0.35 + lurk * 0.9 + alert * 1.2 + crouch * 0.6;
    for (let i = 0; i < 2; i++) {
      const p = this.palps[i]!;
      const side = i === 0 ? 1 : -1;
      p.rotation.set(this.dead ? 0.9 : Math.sin(t * 21 + i * 2.1) * 0.09 * quiver + Math.sin(t * 3.1 + i) * 0.12 - air * 0.5, side * (0.12 + Math.sin(t * 17 + i * 1.3) * 0.05 * quiver), 0);
    }
    // Øynene glimter idet den har sett deg
    this.glints.scale.setScalar(1 + alert * 1.3);
    this.faceMat.userData.glow = alert * 0.9;

    // --- Beina -----------------------------------------------------------------------
    let curl = 0;
    for (let k = 0; k < 8; k++) {
      const l = this.legs[k]!;
      const spec = LEGS[l.index]!;
      const to = key[l.index]!;
      const f = (this.dead ? 12 : 21) * l.quick;
      const d = this.dead ? 0.3 : 0.52;
      const p = this.gait + l.phase;
      const swing = Math.sin(p) * 0.3 * this.moving * spec.swing;
      const step = Math.max(0, Math.cos(p)) * this.moving;
      // Små rykninger når den står stille, og dirrende frambein på lur
      const twitch = Math.sin(t * 1.7 + k * 2.4) * Math.sin(t * 0.61 + k) * 0.03 * (1 - this.moving);
      const tremble = l.index === 0 ? Math.sin(t * 27 + k) * 0.035 * (lurk + alert * 1.5) : 0;
      const yaw = spec.base + l.yaw.step(to[0], dt, f, d) + swing;
      const lift = LIFT + l.lift.step(to[1], dt, f, d) + step * 0.42 + twitch + tremble;
      const knee = kneeFor(spec.scale) + l.knee.step(to[2], dt, f, d) - step * 0.22 + tremble;
      curl -= l.lift.x;
      _pos.set(l.side * 0.15, -0.03, -0.14 + (l.index - 1.5) * 0.075);
      _scale.setScalar(spec.scale);
      _hip.compose(_pos, _q.setFromEuler(_e.set(0, l.side > 0 ? yaw : Math.PI - yaw, 0)), _scale);
      _m.multiplyMatrices(_hip, _rot.makeRotationZ(lift));
      this.thighs.setMatrixAt(k, _m);
      _m.multiply(_rot.makeTranslation(THIGH, 0, 0)).multiply(_rot.makeRotationZ(knee));
      this.shins.setMatrixAt(k, _m);
    }
    this.curl = this.dead ? THREE.MathUtils.clamp(curl / 8 / 1.46, 0, 1) : 0;
    this.thighs.instanceMatrix.needsUpdate = true;
    this.shins.instanceMatrix.needsUpdate = true;
  }

  /** Hvor føttene er (i edderkoppens eget rom), til tester og støv. */
  foot(k: number, out: THREE.Vector3): THREE.Vector3 {
    this.shins.getMatrixAt(k, _m);
    return out.set(SHIN, 0, 0).applyMatrix4(_m);
  }

  dispose(): void {
    for (const m of this.materials) m.dispose();
    this.thighs.dispose();
    this.shins.dispose();
    this.thighLines.dispose();
    this.shinLines.dispose();
  }
}
