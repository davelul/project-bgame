/**
 * Kutter alt i verden: kasser, tønner, gjerder, steiner, trær, hus, rusk og
 * biter fra før.
 *
 * - Område-teleporten (`cut`): det som er inni kula blir nye løse biter som
 *   sendes gjennom portalen.
 * - Kuttemagien (`slice`): det streken går over deles i to langs streken.
 *
 * Det som blir igjen og står i bakken står fast, og det som ikke lenger
 * henger fast i noe faller ned.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';
import type { Destruction } from '../destruction/Destruction';
import { MATERIALS, pieceGeometry } from '../destruction/build';
import { isPainted, paintedGeometry, propMaterial } from '../props/paintedPieces';
import { isStone } from '../destruction/damage';
import type { Prop, Props } from '../Props';
import type { Rocks } from '../Rocks';
import type { Trees } from '../Trees';
import { type ChunkLook, type ChunkMaterial, type Chunks } from './Chunks';
import { bakeMesh, ConvexCutter, mergeTouching, splitConnected, SphereCutter } from './sphereCut';

/** Hvor nær bunnen en bit må gå for å stå fast i bakken (m). */
const ANCHOR = 0.25;
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
/** Hvor fort to halvdeler skilles etter en kuttestrek (m/s). */
const CUT_SEPARATE = 1.5;
/** Tettheter (kg/m³) for ting som ikke har noen fra før. */
const DENSITY = { tree: 260, rock: 900, fence: 380 } as const;

interface Source {
  parts: THREE.BufferGeometry[];
  /** Står fast i bakken (tre, stein, gjerde). */
  fixed: boolean;
  density: number;
  material: ChunkMaterial;
  /** Biter av trær beholder den malte barken (se Chunks). */
  look?: ChunkLook;
  rest?: THREE.Matrix4;
  linvel?: THREE.Vector3;
  angvel?: THREE.Vector3;
  /** Et løst legeme som kan reise helt, uten å kuttes, hvis alt er inni kula. */
  whole?: RAPIER.RigidBody;
  /** Fjerner originalen. */
  remove(): void;
  /** For trær: det som står igjen blir treet. */
  remains?: (parts: THREE.BufferGeometry[]) => void;
}

export interface CutReport {
  /** Legemene som skal gjennom portalen. */
  travel: RAPIER.RigidBody[];
  /** Hvor mange ting som ble kuttet. */
  cut: number;
  /** Punkter langs kuttene (til glitter). */
  points: THREE.Vector3[];
  /** Noe av det som ble kuttet var stein (for lyden). */
  stone: boolean;
}

export class WorldCutter {
  private readonly sphere = new SphereCutter(1);
  private readonly wedge = new ConvexCutter();
  private readonly R: typeof RAPIER;
  private readonly box = new THREE.Box3();
  private readonly m = new THREE.Matrix4();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly props: Props,
    private readonly destruction: Destruction,
    private readonly chunks: Chunks,
    private readonly trees: Trees,
    private readonly rocks: Rocks,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    chunks.bark = trees.woodMaterial(true);
  }

  /** Kutter langs kula (samme form og rotasjon som kuppelen). */
  cut(centre: THREE.Vector3, radius: number, rotation: THREE.Quaternion): CutReport {
    const report: CutReport = { travel: [], cut: 0, points: [], stone: false };
    this.sphere.set(centre, radius, rotation);
    const sources = this.gather(this.sphere, new this.R.Ball(radius), centre, report.travel);

    for (const s of sources) {
      const res = this.sphere.cut(s.parts);
      if (!res) continue;
      if (!res.outside.length && s.whole) {
        // Helt inni: reiser som den er
        report.travel.push(s.whole);
        continue;
      }
      report.cut++;
      report.points.push(...res.cutPoints);
      s.remove();
      for (const group of mergeTouching(res.inside)) {
        const c = this.chunks.spawn(group.map((i) => res.inside[i]), { fixed: false, density: s.density, material: s.material, look: s.look, rest: s.rest });
        if (c) report.travel.push(c.body);
      }
      const anchored: THREE.BufferGeometry[] = [];
      this.leave(s, res.outside, bottomOf(s.parts), anchored);
      s.remains?.(anchored);
    }
    return report;
  }

  /**
   * Kutter langs en strek: `wedge` er kilen bak streken (se cutMath), og
   * `normal` peker inn i den. Alt som kilen deler i to, blir to (eller flere)
   * biter. Det som står i bakken blir stående, resten faller.
   */
  slice(wedge: THREE.BufferGeometry, normal: THREE.Vector3): CutReport {
    const report: CutReport = { travel: [], cut: 0, points: [], stone: false };
    this.wedge.setBrush(wedge);
    const pts = this.wedge.points();
    const shape = new this.R.ConvexPolyhedron(new Float32Array(pts), null);
    const sources = this.gather(this.wedge, shape, new THREE.Vector3(), null);

    for (const s of sources) {
      const res = this.wedge.cut(s.parts);
      // Bare det som faktisk blir delt
      if (!res || !res.inside.length || !res.outside.length) continue;
      report.cut++;
      report.points.push(...res.cutPoints);
      if (s.material === 'stone') report.stone = true;
      s.remove();
      const bottom = bottomOf(s.parts);
      const anchored: THREE.BufferGeometry[] = [];
      this.leave(s, res.inside, bottom, anchored, normal.clone().multiplyScalar(CUT_SEPARATE));
      this.leave(s, res.outside, bottom, anchored, normal.clone().multiplyScalar(-CUT_SEPARATE));
      s.remains?.(anchored);
    }
    return report;
  }

  /**
   * Bitene som blir igjen i verden. Det som står i bakken står fast (eller
   * blir en del av treet), resten blir løse biter. `push` = ekstra fart
   * bort fra kuttet.
   */
  private leave(s: Source, pieces: THREE.BufferGeometry[], bottom: number, anchored: THREE.BufferGeometry[], push?: THREE.Vector3): void {
    for (const group of mergeTouching(pieces)) {
      const parts = group.map((i) => pieces[i]);
      let low = Infinity;
      for (const p of parts) low = Math.min(low, p.boundingBox!.min.y);
      const stays = s.fixed && low <= bottom + ANCHOR;
      if (stays && s.remains) {
        anchored.push(...parts);
        continue;
      }
      let angvel = s.angvel;
      let linvel = s.linvel;
      if (!stays && push) linvel = (linvel ?? new THREE.Vector3()).clone().add(push);
      if (!stays && s.fixed) {
        // Noe som sto fast og nå er løst (toppen av et tre): vipper litt, så det velter.
        // Bort fra kuttet hvis vi vet hvor det er, ellers en tilfeldig vei.
        const away = push ? new THREE.Vector3(push.x, 0, push.z) : new THREE.Vector3();
        if (away.lengthSq() < 1e-4) {
          const a = Math.random() * Math.PI * 2;
          away.set(Math.cos(a), 0, Math.sin(a));
        }
        away.normalize();
        // Velter mot `away`: dreier om aksen opp × away
        angvel = new THREE.Vector3(away.z, 0, -away.x).multiplyScalar(0.35);
      }
      const c = this.chunks.spawn(parts, { fixed: stays, density: s.density, material: s.material, look: s.look, rest: s.rest, linvel, angvel });
      if (c && stays && s.material === 'stone') this.rocks.colliderHandles.add(c.collider.handle);
    }
  }

  /**
   * Finner alt formen kan treffe. Ting som ikke kan kuttes, men er løse og
   * har midten inni, legges i `travel` (hvis den er gitt).
   */
  private gather(cutter: ConvexCutter, shape: RAPIER.Shape, at: THREE.Vector3, travel: RAPIER.RigidBody[] | null): Source[] {
    const world = this.physics.world;
    // Ikke rør fysikken inne i spørringen
    const hits: { handle: number; body: RAPIER.RigidBody | null }[] = [];
    world.intersectionsWithShape(at, IDENTITY, shape, (c) => {
      hits.push({ handle: c.handle, body: c.parent() });
      return true;
    }, undefined, undefined, this.exclude);

    const sources: Source[] = [];
    const seen = new Set<unknown>();
    const treeIdx = new Set<number>();
    for (const { handle, body } of hits) {
      const prop = this.props.byHandle(handle);
      if (prop) {
        if (!seen.has(prop) && !prop.broken) sources.push(this.propSource(prop));
        seen.add(prop);
        continue;
      }
      const chunk = this.chunks.byHandle(handle);
      if (chunk) {
        if (!seen.has(chunk) && chunk.body.isEnabled()) {
          const parts = this.chunks.worldParts(chunk);
          sources.push({
            parts, fixed: chunk.fixed, density: chunk.density, material: chunk.material,
            look: chunk.look, rest: chunk.rest?.clone().multiply(this.poseOf(chunk.body).invert()),
            whole: chunk.fixed ? undefined : chunk.body, ...this.motion(chunk.body),
            remove: () => this.chunks.remove(chunk),
          });
        }
        seen.add(chunk);
        continue;
      }
      const debris = this.destruction.debrisAt(handle);
      if (debris) {
        if (!seen.has(debris.body)) {
          sources.push({
            parts: [bakeMesh(debris.mesh, this.poseOf(debris.body))], fixed: false, density: debris.density,
            material: debris.stone ? 'stone' : 'wood', whole: debris.body, ...this.motion(debris.body),
            remove: () => this.destruction.dropDebris(debris.body),
          });
        }
        seen.add(debris.body);
        continue;
      }
      const rock = this.rocks.indexOf(handle);
      if (rock >= 0) {
        if (seen.has(`rock${rock}`)) continue;
        seen.add(`rock${rock}`);
        const mesh = this.rocks.group.children[rock] as THREE.Mesh;
        mesh.updateMatrixWorld();
        sources.push({ parts: [bakeMesh(mesh)], fixed: true, density: DENSITY.rock, material: 'stone', remove: () => this.rocks.remove(rock, world) });
        continue;
      }
      const tree = this.trees.indexOf(handle);
      if (tree >= 0) {
        treeIdx.add(tree);
        continue;
      }
      // Noe annet løst (som ikke kan kuttes): blir med hvis midten er inni
      if (travel && body && body.isDynamic() && !seen.has(body) && this.physics.objectOf(body)) {
        const t = body.translation();
        if (cutter.contains(new THREE.Vector3(t.x, t.y, t.z))) travel.push(body);
        seen.add(body);
      }
    }
    // Trekronene har ingen kollider: sjekk formen til hvert tre
    this.trees.group.children.forEach((obj, i) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.visible) return;
      mesh.updateMatrixWorld();
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      this.box.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld);
      if (cutter.touchesBox(this.box)) treeIdx.add(i);
    });
    for (const i of treeIdx) sources.push(this.treeSource(i));
    return sources;
  }

  private propSource(prop: Prop): Source {
    const pose = this.poseOf(prop.body);
    const parts: THREE.BufferGeometry[] = [];
    if (prop.kind === 'rock' && !prop.look) {
      // Steinen har små sprekker i formen; kutt det lukkede skallet rundt den i stedet
      for (const child of prop.object.children) {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) continue;
        mesh.updateMatrix();
        const pts: THREE.Vector3[] = [];
        const pos = mesh.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i));
        const hull = new THREE.Mesh(new ConvexGeometry(pts), mesh.material);
        parts.push(bakeMesh(hull, pose.clone().multiply(mesh.matrix)));
        hull.geometry.dispose();
      }
    } else {
      // Hver bit (planke, stav, bein) er en lukket form for seg
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      for (const spec of prop.pieces) {
        if (spec.decor) continue;
        // Malte props beholder fargene sine i snittet
        const paint = isPainted(spec.material);
        const geo = paint ? paintedGeometry(spec) : pieceGeometry(spec);
        const mesh = new THREE.Mesh(geo, paint ? propMaterial : MATERIALS[spec.material]);
        const local = new THREE.Matrix4().compose(new THREE.Vector3(...spec.pos), q.setFromEuler(e.set(...spec.rot)), this.one);
        parts.push(bakeMesh(mesh, pose.clone().multiply(local)));
        if (spec.shape === 'hull' && !geo.userData.shared) geo.dispose();
      }
    }
    const fixed = !prop.body.isDynamic();
    return {
      parts,
      fixed,
      density: fixed ? DENSITY.fence : prop.collider.density() || DENSITY.fence,
      material: isStone(prop.kind) ? 'stone' : 'wood',
      whole: fixed ? undefined : prop.body,
      ...this.motion(prop.body),
      remove: () => this.props.remove(prop),
    };
  }

  private treeSource(i: number): Source {
    let parts = this.trees.parts[i];
    if (!parts) {
      const mesh = this.trees.group.children[i] as THREE.Mesh;
      mesh.updateMatrixWorld();
      // Treet er satt sammen av lukkede former (stamme, røtter, klumper): kutt hver for seg
      parts = splitConnected(bakeMesh(mesh), false);
    }
    return {
      parts: parts.map((p) => p.clone()),
      fixed: true,
      density: DENSITY.tree,
      material: 'wood',
      look: 'bark',
      remove: () => undefined,
      remains: (rest) => this.trees.setRemains(i, rest, this.physics.world, this.R),
    };
  }

  private poseOf(body: RAPIER.RigidBody): THREE.Matrix4 {
    const t = body.translation();
    const r = body.rotation();
    return this.m.clone().compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion(r.x, r.y, r.z, r.w), this.one);
  }

  private motion(body: RAPIER.RigidBody): { linvel: THREE.Vector3; angvel: THREE.Vector3 } {
    const v = body.linvel();
    const w = body.angvel();
    return { linvel: new THREE.Vector3(v.x, v.y, v.z), angvel: new THREE.Vector3(w.x, w.y, w.z) };
  }
}

/** Det laveste punktet av delene. */
function bottomOf(parts: THREE.BufferGeometry[]): number {
  let bottom = Infinity;
  for (const p of parts) {
    p.computeBoundingBox();
    bottom = Math.min(bottom, p.boundingBox!.min.y);
  }
  return bottom;
}
