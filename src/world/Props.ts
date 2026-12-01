import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { boulder } from './painted/boulder';
import { createRng, range } from '../core/random';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DENSITY, MATERIALS, OUTLINE, outlineGeometry, pieceCollider, pieceGeometry } from './destruction/build';
import { outlineMaterial } from './painted/outline';
import { MAX_HP, type DestructibleKind } from './destruction/damage';
import { BARREL, barrelPieces, cratePieces, FENCE, fencePieces, rockPieces, type PieceMaterial, type PieceSpec } from './destruction/pieces';
import { WORLD } from './layout';
import { SectorBatch } from './SectorBatch';
import type { Terrain } from './Terrain';

/**
 * Ting i lysningen som kan dyttes og knuses: tønner, kasser, gjerder og
 * småstein. Hver ting er bygget av bitene den knuses i (se pieces.ts).
 */
export type PropKind = DestructibleKind;

export interface Prop {
  kind: PropKind;
  object: THREE.Group;
  body: RAPIER.RigidBody;
  /** Første (eller eneste) kollider. */
  collider: RAPIER.Collider;
  /** Alle colliderne (hus-deler har én per bit). */
  colliders: RAPIER.Collider[];
  /**
   * Det tingen hviler på (et tak hviler på veggene). Står den fast, og alt
   * den hviler på er borte, faller den ned.
   */
  supports?: Prop[];
  pieces: PieceSpec[];
  hp: number;
  /** Omtrent hvor stor tingen er (radius, m). */
  size: number;
  broken: boolean;
  /** Når den sist laget lyd (s), så den ikke lager lyd hvert steg. */
  lastSound: number;
}

/** Hvor tingene står. Små grupper rundt i lysningen, borte fra dammen. */
const PLACEMENT: { kind: 'barrel' | 'crate' | 'smallCrate'; x: number; z: number; stack?: number }[] = [
  // Kassestabel litt foran startpunktet
  { kind: 'crate', x: -2.5, z: 2.5 },
  { kind: 'crate', x: -1.6, z: 2.6 },
  { kind: 'crate', x: -2.0, z: 2.55, stack: 1 },
  { kind: 'smallCrate', x: -1.1, z: 3.4 },
  // Tønner ved dammen
  { kind: 'barrel', x: 2.5, z: -2.5 },
  { kind: 'barrel', x: 3.3, z: -2.0 },
  { kind: 'barrel', x: 2.9, z: -1.2 },
  // Lager borte ved trærne
  { kind: 'crate', x: -11, z: -5 },
  { kind: 'crate', x: -11, z: -4.1 },
  { kind: 'smallCrate', x: -10.2, z: -4.6 },
  { kind: 'barrel', x: -9.8, z: -6.1 },
  { kind: 'barrel', x: -12.1, z: -6.0 },
  // Noen enslige
  { kind: 'barrel', x: 5, z: 9 },
  { kind: 'crate', x: 11, z: 6 },
  { kind: 'smallCrate', x: -6, z: 12 },
];

/** Gjerder: hver linje går gjennom punktene, delt i felt på ca. 1.6 m. */
const FENCES: [number, number][][] = [
  // Et lite inngjerdet hjørne bak den enslige tønna
  [[2, 13], [7, 13.5], [11.5, 12]],
  // Gjerde langs skogkanten bak lageret
  [[-14.5, -1.5], [-12, -8.5]],
];

const ROCKS: [number, number, number][] = [
  [-4, 5, 0.42], [1, 7, 0.5], [6, 3, 0.38], [-9, 1, 0.46], [0, -5, 0.4], [-12, 9, 0.5], [13, 0, 0.44], [7.5, 11, 0.36],
];

export class Props {
  readonly group = new THREE.Group();
  readonly list: Prop[] = [];
  private readonly byCollider = new Map<number, Prop>();
  private readonly R: typeof RAPIER;
  private readonly world: RAPIER.World;

  constructor(
    private readonly physics: PhysicsWorld,
    terrain: Pick<Terrain, 'heightAt'>,
    /** Sett ut tønner, kasser, gjerder og steiner rundt i lysningen (av i forhåndsvisninger). */
    scatter = true,
  ) {
    this.R = physics.rapier;
    this.world = physics.world;
    const rng = createRng(WORLD.seed + 31);
    this.group.name = 'props';
    if (!scatter) return;

    for (const p of PLACEMENT) {
      const isBarrel = p.kind === 'barrel';
      const size = p.kind === 'smallCrate' ? 0.55 : 0.85;
      const halfH = isBarrel ? BARREL.halfHeight : size / 2;
      const y = terrain.heightAt(p.x, p.z) + halfH + 0.02 + (p.stack ?? 0) * (size + 0.01);
      const pieces = isBarrel ? barrelPieces() : cratePieces(size);
      const object = this.meshFrom(pieces);
      const desc = isBarrel ? this.R.ColliderDesc.cylinder(halfH, BARREL.radius) : this.R.ColliderDesc.cuboid(size / 2, size / 2, size / 2);
      desc.setDensity(isBarrel ? 70 : 55);
      this.add(p.kind, object, pieces, desc, new THREE.Vector3(p.x, y, p.z), range(rng, 0, Math.PI * 2), isBarrel ? 0.45 : size / 2, false);
    }

    for (const line of FENCES) {
      for (let s = 0; s < line.length - 1; s++) {
        const [ax, az] = line[s];
        const [bx, bz] = line[s + 1];
        const total = Math.hypot(bx - ax, bz - az);
        const count = Math.max(1, Math.round(total / 1.6));
        const len = total / count;
        const yaw = Math.atan2(-(bz - az), bx - ax);
        for (let i = 0; i < count; i++) {
          const t = (i + 0.5) / count;
          const x = ax + (bx - ax) * t;
          const z = az + (bz - az) * t;
          const last = s === line.length - 2 && i === count - 1;
          const pieces = fencePieces(len, last);
          const object = this.meshFrom(pieces);
          const desc = this.R.ColliderDesc.cuboid(len / 2, FENCE.height / 2, 0.1).setTranslation(0, FENCE.height / 2, 0);
          // Gjerdet står fast i bakken til det knuses
          const ground = Math.min(terrain.heightAt(x - Math.cos(yaw) * len * 0.5, z + Math.sin(yaw) * len * 0.5), terrain.heightAt(x + Math.cos(yaw) * len * 0.5, z - Math.sin(yaw) * len * 0.5));
          this.add('fence', object, pieces, desc, new THREE.Vector3(x, ground - 0.05, z), yaw, len / 2, true);
        }
      }
    }

    for (const [x, z, r] of ROCKS) {
      const pieces = rockPieces(r, 6, rng);
      const object = new THREE.Group();
      // Hel stein: én ujevn klump (bitene vises først når den knuses)
      const geo = boulder(rng, r * 1.05, 0.75, 2);
      const pos = geo.attributes.position;
      const mesh = new THREE.Mesh(geo, MATERIALS.stone);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      object.add(mesh);
      const desc = this.R.ColliderDesc.convexHull(new Float32Array(pos.array as ArrayLike<number>))!;
      desc.setDensity(260);
      const y = terrain.heightAt(x, z) + r * 0.6;
      this.add('rock', object, pieces, desc, new THREE.Vector3(x, y, z), range(rng, 0, Math.PI * 2), r, false);
    }
  }

  /**
   * Én mesh per materiale, med alle bitene slått sammen, så en ting tegnes
   * med få kall (et hus har hundrevis av planker).
   */
  meshFrom(pieces: PieceSpec[], outline = false): THREE.Group {
    const g = new THREE.Group();
    const byMat = new Map<PieceMaterial, THREE.BufferGeometry[]>();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const one = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3();
    for (const p of pieces) {
      const src = pieceGeometry(p);
      const flat = src.index ? src.toNonIndexed() : src.clone();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', flat.getAttribute('position'));
      geo.setAttribute('normal', flat.getAttribute('normal'));
      geo.setAttribute('color', flat.getAttribute('color'));
      geo.applyMatrix4(m.compose(pos.set(...p.pos), q.setFromEuler(e.set(...p.rot)), one));
      if (p.shape === 'hull') src.dispose();
      let list = byMat.get(p.material);
      if (!list) byMat.set(p.material, (list = []));
      list.push(geo);
    }
    for (const [mat, list] of byMat) {
      const merged = mergeGeometries(list)!;
      for (const l of list) l.dispose();
      const mesh = new THREE.Mesh(merged, MATERIALS[mat]);
      mesh.castShadow = mat !== 'glass' && mat !== 'glassWarm';
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    if (outline) {
      // Tynn, varm kontur rundt hele delen (som tusj), én mesh for alle bitene
      const og = outlineGeometry(pieces);
      if (og) {
        const o = new THREE.Mesh(og, outlineMaterial(OUTLINE.thickness, OUTLINE.color));
        o.name = 'outline';
        o.castShadow = false;
        o.receiveShadow = false;
        o.raycast = () => {};
        g.add(o);
      }
    }
    return g;
  }

  private add(
    kind: PropKind,
    object: THREE.Group,
    pieces: PieceSpec[],
    desc: RAPIER.ColliderDesc,
    pos: THREE.Vector3,
    yaw: number,
    size: number,
    fixed: boolean,
  ): void {
    this.addPart({
      kind, object, pieces, colliders: [desc], pos,
      rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), size, body: fixed ? 'fixed' : 'dynamic',
    });
  }

  /**
   * Legger til en ting. `colliders` = null gir én kollider per bit (nøyaktig
   * form, til hus og møbler).
   */
  addPart(o: {
    kind: PropKind;
    pieces: PieceSpec[];
    pos: THREE.Vector3;
    rotation: THREE.Quaternion;
    size: number;
    body: 'fixed' | 'dynamic' | 'kinematic';
    object?: THREE.Group;
    colliders?: RAPIER.ColliderDesc[] | null;
    supports?: Prop[];
    /** Tegn en tynn kontur rundt delen (hyttene). */
    outline?: boolean;
  }): Prop {
    const R = this.R;
    const object = o.object ?? this.meshFrom(o.pieces, o.outline);
    this.group.add(object);
    const r = o.rotation;
    const bodyDesc = (o.body === 'fixed' ? R.RigidBodyDesc.fixed() : o.body === 'kinematic' ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.dynamic())
      .setTranslation(o.pos.x, o.pos.y, o.pos.z)
      .setRotation({ x: r.x, y: r.y, z: r.z, w: r.w });
    if (o.body === 'dynamic') this.looseBody(bodyDesc);
    const body = this.world.createRigidBody(bodyDesc);
    const descs = o.colliders ?? this.pieceColliders(o.pieces);
    const fixed = o.body !== 'dynamic';
    const colliders = descs.map((desc) =>
      this.world.createCollider(
        desc
          .setFriction(0.7)
          .setRestitution(0.15)
          .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
          .setContactForceEventThreshold(fixed ? 2500 : 900),
        body,
      ),
    );
    this.physics.link(body, object);
    const prop: Prop = {
      kind: o.kind, object, body, collider: colliders[0], colliders, pieces: o.pieces, hp: MAX_HP[o.kind], size: o.size,
      broken: false, lastSound: -1, supports: o.supports,
    };
    this.list.push(prop);
    for (const c of colliders) this.byCollider.set(c.handle, prop);
    return prop;
  }

  /** Én kollider per bit, med riktig tetthet for materialet. */
  private pieceColliders(pieces: PieceSpec[]): RAPIER.ColliderDesc[] {
    const out: RAPIER.ColliderDesc[] = [];
    for (const p of pieces) {
      const d = pieceCollider(this.R, p);
      if (!d) continue;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...p.rot));
      d.setTranslation(...p.pos).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setDensity(DENSITY[p.material] * 0.6);
      out.push(d);
    }
    return out;
  }

  private looseBody(desc: RAPIER.RigidBodyDesc): RAPIER.RigidBodyDesc {
    return desc.setLinearDamping(0.15).setAngularDamping(0.4).setCcdEnabled(true).setGravityScale(1.6);
  }

  /** Står fast (eller styres av oss, som en dør)? */
  private pinned(p: Prop): boolean {
    return !p.broken && !p.body.isDynamic();
  }

  /**
   * Noe er borte: ting som sto fast og hvilte bare på det som nå er borte,
   * blir løse og faller (taket raser når veggene er knust). Kan gå i kjede.
   */
  private settle(): void {
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of this.list) {
        if (!p.supports?.length || !this.pinned(p)) continue;
        if (p.supports.some((s) => this.pinned(s))) continue;
        this.loosen(p);
        changed = true;
      }
    }
  }

  /** Gjør en fast ting løs, så den faller med fysikk. */
  loosen(p: Prop): void {
    if (p.broken || p.body.isDynamic()) return;
    p.body.setBodyType(this.R.RigidBodyType.Dynamic, true);
    p.body.setLinearDamping(0.15);
    p.body.setAngularDamping(0.4);
    p.body.setGravityScale(1.6, true);
    p.body.recomputeMassPropertiesFromColliders();
    for (const c of p.colliders) c.setContactForceEventThreshold(900);
    // En liten dytt, så det ikke balanserer perfekt
    p.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * p.body.mass() * 0.3, y: 0, z: (Math.random() - 0.5) * p.body.mass() * 0.3 }, true);
    this.onLoosen?.(p);
  }

  /** Kalles når noe som sto fast blir løst (f.eks. et tak som raser). */
  onLoosen?: (p: Prop) => void;

  byHandle(handle: number): Prop | undefined {
    return this.byCollider.get(handle);
  }

  /** Det som står fast (veggene, tak og gjerder) tegnes samlet, ett kall per materiale og rute. */
  readonly batched = new THREE.Group();
  private readonly batches: SectorBatch[] = [];

  /**
   * Samler alt som står fast nå. Kalles én gang når husene er bygget. En
   * ting som blir løs, knust eller kuttet tas ut av samlingen og tegnes
   * for seg selv igjen.
   */
  batchFixed(): void {
    const byMat = new Map<THREE.Material, { meshes: THREE.Mesh[]; owners: Prop[]; shadow: boolean }>();
    for (const p of this.list) {
      if (p.broken || !p.body.isFixed()) continue;
      p.object.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material)) return;
        let e = byMat.get(mesh.material);
        if (!e) byMat.set(mesh.material, (e = { meshes: [], owners: [], shadow: mesh.castShadow }));
        e.meshes.push(mesh);
        e.owners.push(p);
      });
    }
    for (const [mat, e] of byMat) {
      // Bare verdt det når flere deler har samme materiale
      if (e.meshes.length < 3) continue;
      const batch = new SectorBatch(e.meshes, mat, 32, (i) => {
        const p = e.owners[i]!;
        return !p.broken && !!p.object.parent && p.body.isFixed();
      }, e.shadow);
      this.batches.push(batch);
      this.batched.add(batch.group);
    }
  }

  /** Har noe som sto fast løsnet eller blitt knust? Kalles hver frame. */
  syncBatches(): void {
    for (const b of this.batches) b.sync();
  }

  /** Fjerner en ting fra verden (når den er knust). */
  remove(prop: Prop): void {
    prop.broken = true;
    for (const c of prop.colliders) this.byCollider.delete(c.handle);
    this.physics.unlink(prop.body);
    this.world.removeRigidBody(prop.body);
    this.group.remove(prop.object);
    this.settle();
  }
}
