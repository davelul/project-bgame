import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

import type { Apprentice } from '../apprentice/Apprentice';
import { BODY, type ApprenticeJoints } from '../apprentice/ApprenticeModel';
import { LINE, lineMaterial, ramp } from '../apprentice/build';
import { FINGERS } from '../apprentice/poses';
import { MeshyStaff } from './MeshyStaff';
import { addMittens, type Mittens } from './mittens';

/** Hvor mye av fingerkrummingen i kodefiguren vottebeina tar (de bøyer alle fingrene samlet). */
const FINGER_CURL = 1;
const THUMB_CURL = 0.9;
/** Hvor mye lysere enn teksturen figuren males i tegnet stil. */
const PAINT_LIFT = 1.25;
/** Hvor mye av ryggens bøy hvert av de tre ryggbeina har fått (nederst først). */
const SPINE_SHARE = [0.55, 0.85, 1];

/**
 * TEST: lærlingen som ferdig 3D-modell (laget i Meshy, Mixamo-skjelett) i
 * stedet for kroppen vi bygger i kode.
 *
 * Animasjonssystemet vårt (Apprentice + poses.ts) er «hjernen» som før: det
 * regner ut hvor hofte, hender og føtter skal være, og denne klassen lar
 * Mixamo-beina følge etter. Overkroppen kopierer leddenes retning, mens armer
 * og bein løses mot de samme målene (hender og ankler), så staven fortsatt
 * ligger i hendene og føttene står i bakken selv om kroppene har ulike mål.
 * Gange og løp kan i stedet spilles fra animasjonene som fulgte med fila.
 */
export const MESHY_URL = `${import.meta.env.BASE_URL}models/apprentice-meshy.glb`;

export const MESHY_STAFF_URL = `${import.meta.env.BASE_URL}models/staff-meshy.glb`;

export interface MeshyAsset {
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
  /** Staven som egen modell (mangler den, brukes staven vi bygger i kode). */
  staff: THREE.Object3D | null;
}

let pending: Promise<MeshyAsset> | null = null;

/**
 * Henter modellen (én gang, deles av alle som spør). En side som ikke kan
 * hente .glb-filer selv (forhåndsvisningen som deles på nett) kan legge
 * innholdet i `window.__meshyModels` før spillet lastes.
 */
export function loadMeshy(url = MESHY_URL, staffUrl = MESHY_STAFF_URL): Promise<MeshyAsset> {
  const loader = new GLTFLoader();
  const given = (globalThis as { __meshyModels?: { body?: ArrayBuffer; staff?: ArrayBuffer } }).__meshyModels;
  const get = (data: ArrayBuffer | undefined, from: string) => (data ? loader.parseAsync(data, '') : loader.loadAsync(from));
  pending ??= Promise.all([get(given?.body, url), get(given?.staff, staffUrl).catch(() => null)]).then(([g, staff]) => ({ scene: g.scene, clips: g.animations, staff: staff?.scene ?? null }));
  return pending;
}

export type MeshyLook = 'painted' | 'original';
type Side = 'L' | 'R';

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _t = new THREE.Vector3();
const _k = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

/** Et bein som følger et ledd i kodefiguren. `off` gjør om leddets rotasjon til beinets. */
interface Follow {
  bone: THREE.Bone;
  off: THREE.Quaternion;
  /** Verdensrotasjonen i denne oppdateringen. */
  world: THREE.Quaternion;
}

interface Limb {
  upper: Follow;
  lower: Follow;
  end: Follow;
  /** Retningen mot neste ledd, i beinets eget rom. */
  upperAxis: THREE.Vector3;
  lowerAxis: THREE.Vector3;
  l1: number;
  l2: number;
  /** Leddene i kodefiguren: roten av lemmet, midtleddet (kne/albue) og enden (ankel/håndledd). */
  from: THREE.Object3D;
  mid: THREE.Object3D;
  to: THREE.Object3D;
  /** Hvor langt ut i hånden staven skal ligge (se mittens.ts). */
  hold: number;
  /** Lemmets lengde i forhold til kodefigurens. */
  scale: number;
  /** Hvor mye høyere ankelen sitter over sålen enn på kodefiguren. */
  raise: number;
  /** Beinet mellom overkroppen og lemmet (kragebeinet), som står i ro. */
  clavicle: THREE.Bone | null;
  toe: THREE.Bone | null;
}

/** Animasjon fra fila, og hvilken gangart den spilles for. */
interface Mocap {
  action: THREE.AnimationAction;
  duration: number;
  /** Tiden i animasjonen der venstre hæl treffer bakken (da er steget vårt på 0). */
  strike: number;
  weight: number;
}

function find(root: THREE.Object3D, name: string): THREE.Bone {
  let hit: THREE.Bone | null = null;
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone && (o.name === `mixamorig${name}` || o.name === `mixamorig:${name}`)) hit = o as THREE.Bone;
  });
  if (!hit) throw new Error(`Meshy-modellen mangler beinet ${name}`);
  return hit;
}

export class MeshyBody {
  /** Modellen. Legges i samme gruppe som kodefiguren, så den står og snur seg likt. */
  readonly root: THREE.Object3D;
  readonly mesh: THREE.SkinnedMesh;
  /** Gange og løp fra fila i stedet for kodeanimasjonen. */
  mocap = true;
  readonly clipNames: string[];
  private readonly outline: THREE.SkinnedMesh;
  private readonly original: THREE.Material;
  private readonly painted: THREE.MeshToonMaterial;
  private currentLook: MeshyLook = 'painted';
  private readonly hips: Follow;
  private readonly hipsLift: number;
  private readonly spine: Follow[];
  private readonly neck: Follow;
  private readonly head: Follow;
  private readonly arms: Record<Side, Limb>;
  private readonly legs: Record<Side, Limb>;
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips: Partial<Record<'walk' | 'run', Mocap>> = {};
  private readonly bones: THREE.Bone[] = [];
  private readonly saved: THREE.Quaternion[] = [];
  private readonly savedHips = new THREE.Vector3();
  private readonly hipsRest = new THREE.Vector3();
  /** Hvilestillingen til hvert bein (kragebein og tær står der hele tiden). */
  private readonly restLocal: THREE.Quaternion[] = [];
  private readonly lower = new Set<THREE.Bone>();
  /** Beina i hver arm (kragebein til hånd). */
  private readonly armOf = new Map<THREE.Bone, Side>();
  private readonly mittens: Mittens | null;
  private castBlend = 0;
  private readonly newStaff: MeshyStaff | null;

  constructor(asset: MeshyAsset, private readonly driver: Apprentice) {
    const j = driver.model.joints;
    this.root = cloneSkinned(asset.scene);
    this.root.name = 'meshy-apprentice';
    // Mixamo-figurer ser mot +z, magikeren vår mot −z
    this.root.rotation.y = Math.PI;
    this.root.updateMatrixWorld(true);

    let mesh: THREE.SkinnedMesh | null = null;
    this.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
    });
    if (!mesh) throw new Error('Meshy-modellen har ingen figur');
    this.mesh = mesh as THREE.SkinnedMesh;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    // Spilleren er alltid i bildet, og grensene til en figur med skjelett følger ikke posituren
    this.mesh.frustumCulled = false;

    const bone = (name: string) => find(this.root, name);
    const rest = (b: THREE.Object3D) => b.getWorldQuaternion(new THREE.Quaternion());
    const pos = (b: THREE.Object3D) => b.getWorldPosition(new THREE.Vector3());
    /** Beinet følger leddet rett fram: begge står likt i hvilestillingen. */
    const same = (b: THREE.Bone): Follow => ({ bone: b, off: rest(b), world: new THREE.Quaternion() });
    /**
     * Beinet peker en annen vei i hvilestillingen (T-positur: armene rett ut)
     * enn leddet i kodefiguren (armene rett ned): `turn` er forskjellen.
     */
    const turned = (b: THREE.Bone, turn: THREE.Quaternion): Follow => ({ bone: b, off: turn.clone().multiply(rest(b)), world: new THREE.Quaternion() });
    const axis = (child: THREE.Bone) => child.position.clone().normalize();

    const hips = bone('Hips');
    this.hips = same(hips);
    this.hipsLift = pos(hips).y - BODY.pelvisY;
    this.hipsRest.copy(hips.position);
    this.spine = [same(bone('Spine')), same(bone('Spine1')), same(bone('Spine2'))];
    this.neck = same(bone('Neck'));
    this.head = same(bone('Head'));

    const limb = (names: [string, string, string], joints: [THREE.Object3D, THREE.Object3D, THREE.Object3D], leg: boolean): Limb => {
      const upper = bone(names[0]);
      const lower = bone(names[1]);
      const end = bone(names[2]);
      const A = pos(upper);
      const B = pos(lower);
      const C = pos(end);
      const turnU = new THREE.Quaternion().setFromUnitVectors(_v.subVectors(B, A).normalize(), DOWN);
      const turnL = new THREE.Quaternion().setFromUnitVectors(_v.subVectors(C, B).normalize(), DOWN);
      // Foten står flatt i begge figurene; hånden fortsetter rett ut fra underarmen
      const endFollow = leg ? same(end) : turned(end, turnL);
      return {
        upper: turned(upper, turnU),
        lower: turned(lower, turnL),
        end: endFollow,
        upperAxis: axis(lower),
        lowerAxis: axis(end),
        l1: A.distanceTo(B),
        l2: B.distanceTo(C),
        from: joints[0],
        mid: joints[1],
        to: joints[2],
        hold: 0,
        scale: (A.distanceTo(B) + B.distanceTo(C)) / (leg ? BODY.thigh + BODY.shin : BODY.upperArm + BODY.forearm),
        raise: leg ? C.y - BODY.ankle : 0,
        clavicle: leg ? null : (upper.parent as THREE.Bone),
        toe: leg ? (end.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined) ?? null : null,
      };
    };
    const jj: ApprenticeJoints = j;
    this.arms = {
      L: limb(['LeftArm', 'LeftForeArm', 'LeftHand'], [jj.shoulderL, jj.elbowL, jj.handL], false),
      R: limb(['RightArm', 'RightForeArm', 'RightHand'], [jj.shoulderR, jj.elbowR, jj.handR], false),
    };
    this.legs = {
      L: limb(['LeftUpLeg', 'LeftLeg', 'LeftFoot'], [jj.thighL, jj.kneeL, jj.footL], true),
      R: limb(['RightUpLeg', 'RightLeg', 'RightFoot'], [jj.thighR, jj.kneeR, jj.footR], true),
    };
    for (const s of ['L', 'R'] as const) {
      const leg = this.legs[s];
      for (const b of [leg.upper.bone, leg.lower.bone, leg.end.bone, leg.toe]) if (b) this.lower.add(b);
    }
    this.lower.add(hips);
    for (const s of ['L', 'R'] as const) {
      const arm = this.arms[s];
      for (const b of [arm.clavicle!, arm.upper.bone, arm.lower.bone, arm.end.bone]) this.armOf.set(b, s);
    }

    // Hendene har ingen fingerbein: gi dem to «vottebein» så de kan lukke seg om staven
    this.mittens = addMittens(this.mesh, { L: this.arms.L.end.bone, R: this.arms.R.end.bone });
    if (this.mittens) for (const s of ['L', 'R'] as const) this.arms[s].hold = this.mittens.hold[s];

    this.mesh.skeleton.bones.forEach((b) => {
      this.bones.push(b);
      this.saved.push(new THREE.Quaternion());
      this.restLocal.push(b.quaternion.clone());
    });

    // Utseende: slik den kom fra Meshy, eller i tegnet stil som resten av spillet
    this.original = this.mesh.material as THREE.Material;
    const std = this.original as THREE.MeshStandardMaterial;
    this.painted = new THREE.MeshToonMaterial({ map: std.map, gradientMap: ramp, side: THREE.DoubleSide });
    // Teksturen er malt mørk: løft den litt, så han ikke forsvinner i skyggen under trærne
    this.painted.color.setScalar(PAINT_LIFT);
    this.outline = new THREE.SkinnedMesh(this.mesh.geometry, lineMaterial(LINE.brown, 0.0035));
    this.outline.name = 'outline';
    this.outline.bind(this.mesh.skeleton, this.mesh.bindMatrix);
    this.outline.frustumCulled = false;
    this.mesh.parent!.add(this.outline);
    this.look = 'painted';

    // Animasjonene som fulgte med fila
    this.mixer = new THREE.AnimationMixer(this.root);
    this.clipNames = asset.clips.map((c) => c.name);
    const use = (gait: 'walk' | 'run', name: string) => {
      const clip = asset.clips.find((c) => c.name.toLowerCase() === name);
      if (!clip) return;
      const action = this.mixer.clipAction(clip);
      action.play();
      action.setEffectiveWeight(1);
      this.clips[gait] = { action, duration: clip.duration, strike: 0, weight: 0 };
    };
    use('walk', 'walking');
    use('run', 'running');
    for (const m of Object.values(this.clips)) m.strike = this.heelStrike(m);
    this.mixer.stopAllAction();
    for (const m of Object.values(this.clips)) m.action.play();

    driver.group.add(this.root);
    this.showDriver(false);
    this.newStaff = asset.staff ? new MeshyStaff(asset.staff, driver.model) : null;
  }

  /** Hvilken stav han bærer: den nye modellen, den vi bygger i kode, eller ingen. */
  get staff(): 'meshy' | 'code' | 'none' {
    if (!this.driver.model.joints.staff.visible) return 'none';
    return this.newStaff?.visible ? 'meshy' : 'code';
  }

  set staff(kind: 'meshy' | 'code' | 'none') {
    this.driver.model.joints.staff.visible = kind !== 'none';
    if (this.newStaff) this.newStaff.visible = kind === 'meshy';
  }

  /**
   * Kodefiguren som styrer skal ikke synes: bare staven og lysglimtene i
   * hendene (de følger hendene til den nye kroppen) blir igjen.
   */
  private showDriver(on: boolean): void {
    const m = this.driver.model;
    const hide = (o: THREE.Object3D) => {
      if (o === m.joints.staff) return;
      const drawn = o as THREE.Mesh;
      if (drawn.isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints) o.visible = on;
      for (const c of o.children) hide(c);
    };
    hide(m.root);
    if (m.glows.crystal) m.glows.crystal.visible = on;
  }

  /** Når i animasjonen venstre fot er lengst framme (hælen treffer bakken). */
  private heelStrike(m: Mocap): number {
    const foot = this.legs.L.end.bone;
    const hips = this.hips.bone;
    for (const other of Object.values(this.clips)) other.action.setEffectiveWeight(other === m ? 1 : 0);
    let best = 0;
    let far = -Infinity;
    const steps = 48;
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * m.duration;
      m.action.time = t;
      this.mixer.update(0);
      this.root.updateMatrixWorld(true);
      // Modellen er snudd mot −z: lengst framme = minst z
      const z = -(foot.getWorldPosition(_v).z - hips.getWorldPosition(_w).z);
      if (z > far) {
        far = z;
        best = t;
      }
    }
    return best;
  }

  get look(): MeshyLook {
    return this.currentLook;
  }

  set look(look: MeshyLook) {
    this.currentLook = look;
    this.mesh.material = look === 'painted' ? this.painted : this.original;
    this.outline.visible = look === 'painted' && this.outlined;
    if (this.newStaff) this.newStaff.look = look;
  }

  private outlined = true;

  /** Tynn mørk kontur rundt figuren (bare i tegnet stil). */
  get contour(): boolean {
    return this.outlined;
  }

  set contour(on: boolean) {
    this.outlined = on;
    this.outline.visible = on && this.currentLook === 'painted';
  }

  set visible(on: boolean) {
    this.root.visible = on;
  }

  get visible(): boolean {
    return this.root.visible;
  }

  /** Setter beinets rotasjon ut fra verdensrotasjonen det skal ha. */
  private place(f: Follow, parentWorld: THREE.Quaternion): void {
    f.bone.quaternion.copy(_q.copy(parentWorld).invert()).multiply(f.world);
  }

  /**
   * Lar kroppen følge kodefiguren. Kalles etter at den er oppdatert (og etter
   * fysikken når han er slapp). `limp`: da finnes det ingen gangart å spille.
   */
  update(dt: number, limp = false): void {
    const j = this.driver.model.joints;
    this.driver.group.updateMatrixWorld(true);

    // --- Animasjoner fra fila: spilles først, og blandes inn til slutt -----------
    const gait = this.driver.clip;
    const want = !this.mocap || limp ? null : gait === 'walk' ? 'walk' : gait === 'run' || gait === 'sprint' ? 'run' : null;
    let total = 0;
    for (const [name, m] of Object.entries(this.clips)) {
      m.weight += ((name === want ? 1 : 0) - m.weight) * Math.min(1, dt * 9);
      if (m.weight < 0.002) m.weight = 0;
      total += m.weight;
    }
    // Tryller han mens han går, tar kodeanimasjonen overkroppen
    this.castBlend += ((this.driver.casting ? 1 : 0) - this.castBlend) * Math.min(1, dt * 12);
    if (total > 0) {
      const stride = Math.max(0, this.driver.stride);
      for (const m of Object.values(this.clips)) {
        m.action.setEffectiveWeight(m.weight / total);
        const t = (stride * m.duration + m.strike) % m.duration;
        m.action.time = t;
      }
      this.mixer.update(0);
      for (let i = 0; i < this.bones.length; i++) this.saved[i]!.copy(this.bones[i]!.quaternion);
      this.savedHips.copy(this.hips.bone.position);
    }
    for (let i = 0; i < this.bones.length; i++) this.bones[i]!.quaternion.copy(this.restLocal[i]!);

    // --- Overkroppen: beina får samme retning som leddene ------------------------
    const parent = this.hips.bone.parent!;
    const parentQ = parent.getWorldQuaternion(_q2).clone();
    const pelvisQ = j.pelvis.getWorldQuaternion(new THREE.Quaternion());
    const spineQ = j.spine.getWorldQuaternion(new THREE.Quaternion());
    this.hips.world.copy(pelvisQ).multiply(this.hips.off);
    this.place(this.hips, parentQ);
    j.pelvis.getWorldPosition(_t);
    _t.y += this.hipsLift * this.driver.group.scale.y;
    this.hips.bone.position.copy(parent.worldToLocal(_t));
    // Ryggen har tre bein der kodefiguren har ett: bøyen fordeles utover
    let up = this.hips.world;
    this.spine.forEach((s, i) => {
      s.world.copy(pelvisQ).slerp(spineQ, SPINE_SHARE[i]!).multiply(s.off);
      this.place(s, up);
      up = s.world;
    });
    const chest = up;
    this.neck.world.copy(j.neck.getWorldQuaternion(_q2)).multiply(this.neck.off);
    this.place(this.neck, chest);
    this.head.world.copy(j.head.getWorldQuaternion(_q2)).multiply(this.head.off);
    this.place(this.head, this.neck.world);
    this.hips.bone.updateMatrixWorld(true);
    for (const s of ['L', 'R'] as const) this.solve(this.legs[s], this.hips.world);

    // --- Bland inn animasjonen fra fila (alt unntatt armene) ---------------------
    const w = Math.min(1, total);
    if (w > 0) {
      for (let i = 0; i < this.bones.length; i++) {
        const b = this.bones[i]!;
        if (this.armOf.has(b) || this.mittens?.owns(b)) continue;
        const k = this.lower.has(b) ? w : w * (1 - this.castBlend);
        if (k > 0) b.quaternion.slerp(this.saved[i]!, k);
      }
      // Fila har hofta litt foran origo (som i hvilestillingen): behold bare utslaget
      _v.copy(this.hips.bone.position);
      _v.x += this.savedHips.x - this.hipsRest.x;
      _v.z += this.savedHips.z - this.hipsRest.z;
      _v.y = this.savedHips.y;
      this.hips.bone.position.lerp(_v, w);
      this.hips.bone.updateMatrixWorld(true);
    }

    // --- Armene: løses til slutt, mot overkroppen slik den ble ---------------------
    // En hånd som holder staven (eller tryller) følger alltid kodeanimasjonen,
    // så staven ligger i hånden. En fri hånd kan pendle som i fila.
    const pose = this.driver.pose;
    for (const s of ['L', 'R'] as const) {
      const arm = this.arms[s];
      const grip = s === 'L' ? pose.gripL : pose.gripR;
      const cq = arm.clavicle!.getWorldQuaternion(new THREE.Quaternion());
      this.solve(arm, cq, 1 - grip);
      const k = w * (1 - Math.max(this.castBlend, Math.min(1, grip * 1.5)));
      if (k > 0) {
        for (let i = 0; i < this.bones.length; i++) if (this.armOf.get(this.bones[i]!) === s) this.bones[i]!.quaternion.slerp(this.saved[i]!, k);
      }
    }
    if (this.mittens) {
      this.fingers('L', pose.fingersL, pose.gripL);
      this.fingers('R', pose.fingersR, pose.gripR);
    }
  }

  /** Fingrene i kodefiguren (fem, hver med to ledd) blir til én samlet krumming for vottebeina. */
  private fingers(side: Side, pose: number[], grip: number): void {
    const fist = FINGERS.fist;
    const v = (i: number) => pose[i]! + (fist[i]! - pose[i]!) * grip;
    const base = (v(1) + v(2) + v(3) + v(4)) / 4;
    const mid = (v(6) + v(7) + v(8) + v(9)) / 4;
    // Hendene på modellen er formet lett krummet (som «relax»): bare forskjellen derfra legges på
    const r = FINGERS.relax;
    this.mittens!.curl(side, (base - (r[1]! + r[2]! + r[3]! + r[4]!) / 4) * FINGER_CURL, (mid - (r[6]! + r[7]! + r[8]! + r[9]!) / 4) * FINGER_CURL, (v(0) - r[0]!) * THUMB_CURL);
  }

  /** Løser et lem med to bein mot målet (håndledd/ankel), bøyd samme vei som kodefiguren. */
  private solve(limb: Limb, parentWorld: THREE.Quaternion, free = 0): void {
    const A = limb.upper.bone.getWorldPosition(_a);
    limb.to.getWorldPosition(_t);
    const endQ = limb.to.getWorldQuaternion(new THREE.Quaternion());
    if (limb.raise) _t.add(_v.set(0, limb.raise, 0).applyQuaternion(endQ));
    if (limb.hold && free < 1) {
      // Staven skal ligge rett innenfor knokene: håndleddet trekkes tilsvarende tilbake langs hånden
      _t.addScaledVector(_v.set(0, 1, 0).applyQuaternion(endQ), (limb.hold - 0.072) * (1 - free));
    }
    if (free > 0) {
      // En fri hånd: samme bøy i armen som kodefiguren, selv om armen er kortere.
      // (En hånd om staven må derimot være akkurat der staven er.)
      limb.from.getWorldPosition(_v);
      _w.subVectors(_t, _v).multiplyScalar(limb.scale).add(A);
      _t.lerp(_w, free);
    }
    // Retningen kneet/albuen stikker ut
    limb.mid.getWorldPosition(_k).sub(limb.from.getWorldPosition(_v));
    const reach = limb.l1 + limb.l2;
    _dir.subVectors(_t, A);
    const d = Math.min(Math.max(_dir.length(), 0.02), reach * 0.9995);
    _dir.normalize();
    _perp.copy(_k).addScaledVector(_dir, -_k.dot(_dir));
    if (_perp.lengthSq() < 1e-8) _perp.set(0, 0, -1).addScaledVector(_dir, _dir.z);
    _perp.normalize();
    const x = (limb.l1 * limb.l1 - limb.l2 * limb.l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, limb.l1 * limb.l1 - x * x));
    _k.copy(A).addScaledVector(_dir, x).addScaledVector(_perp, h);
    _t.copy(A).addScaledVector(_dir, d);

    // Start fra leddets egen rotasjon (det gir vridningen), og rett beinet inn mot kneet/albuen
    const aim = (f: Follow, joint: THREE.Object3D, boneAxis: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3) => {
      f.world.copy(joint.getWorldQuaternion(_q2)).multiply(f.off);
      _v.copy(boneAxis).applyQuaternion(f.world);
      _w.subVectors(to, from).normalize();
      f.world.premultiply(_q.setFromUnitVectors(_v, _w));
    };
    aim(limb.upper, limb.from, limb.upperAxis, A, _k);
    this.place(limb.upper, parentWorld);
    aim(limb.lower, limb.mid, limb.lowerAxis, _k, _t);
    this.place(limb.lower, limb.upper.world);
    limb.end.world.copy(endQ).multiply(limb.end.off);
    this.place(limb.end, limb.lower.world);
  }

  /** Midt i hånden (verden), der en flamme kan tennes over håndflaten. */
  palmWorld(side: Side, out: THREE.Vector3): THREE.Vector3 {
    const arm = this.arms[side];
    arm.end.bone.getWorldPosition(out);
    // Hånden fortsetter omtrent rett ut fra underarmen
    return out.addScaledVector(_v.copy(arm.lowerAxis).applyQuaternion(arm.lower.world), 0.08);
  }

  dispose(): void {
    this.newStaff?.dispose();
    this.driver.model.joints.staff.visible = true;
    this.showDriver(true);
    this.root.removeFromParent();
    this.painted.dispose();
  }
}
