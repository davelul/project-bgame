import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { createRng, range } from '../core/random';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DENSITY, MATERIALS, OUTLINE, outlineGeometry, pieceCollider, pieceGeometry } from './destruction/build';
import { outlineMaterial } from './painted/outline';
import { MAX_HP, type DestructibleKind } from './destruction/damage';
import { FENCE, fencePieces, type PieceMaterial, type PieceSpec } from './destruction/pieces';
import { PropBatch } from './props/PropBatch';
import { barrelModel, crateModel, rockModel, type PropModel, type RockVariant } from './props/propModels';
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
  /** Malt prop (kasse, tønne, knusbar stein): tegnes samlet i PropBatch. */
  look?: { model: PropModel; id: [number, number]; damaged: boolean };
}

/** Hvor kassene, tønnene, gjerdene og de knusbare steinene står. */
export interface PropLayout {
  items: { kind: 'barrel' | 'crate' | 'smallCrate'; x: number; z: number; stack?: number; /** Ekstra høyde (m), f.eks. en liten kasse oppå en stor. */ lift?: number }[];
  fences: [number, number][][];
  /** x, z, omtrentlig radius, variant. */
  rocks: { x: number; z: number; r: number; variant: RockVariant }[];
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

const ROCK_SPOTS: [number, number, number][] = [
  [-4, 5, 0.42], [1, 7, 0.5], [6, 3, 0.38], [-9, 1, 0.46], [0, -5, 0.4], [-12, 9, 0.5], [13, 0, 0.44], [7.5, 11, 0.36],
];
const VARIANTS: RockVariant[] = ['cracked', 'crystal', 'slate'];

export const DEFAULT_LAYOUT: PropLayout = {
  items: PLACEMENT,
  fences: FENCES,
  rocks: ROCK_SPOTS.map(([x, z, r], i) => ({ x, z, r, variant: VARIANTS[i % 3]! })),
};

/**
 * Formene vi lager props av: et par utgaver av hver, så ikke alle er like.
 * Alle tegnes samlet (se PropBatch).
 */
const MODELS = (() => {
  const crates = [crateModel(0.85, 11), crateModel(0.85, 12)];
  const small = [crateModel(0.55, 21), crateModel(0.55, 22)];
  const barrels = [barrelModel(31), barrelModel(32)];
  const rocks: Record<RockVariant, PropModel[]> = { cracked: [], crystal: [], slate: [] };
  let seed = 41;
  for (const v of VARIANTS) for (const r of [0.4, 0.48]) rocks[v].push(rockModel(v, r, seed++));
  return { crates, small, barrels, rocks, all: [...crates, ...small, ...barrels, ...VARIANTS.flatMap((v) => rocks[v])] };
})();

export class Props {
  readonly group = new THREE.Group();
  readonly list: Prop[] = [];
  private readonly byCollider = new Map<number, Prop>();
  private readonly R: typeof RAPIER;
  private readonly world: RAPIER.World;

  /** Kasser, tønner og knusbare steiner, tegnet samlet. */
  readonly painted = new PropBatch(MODELS.all);

  constructor(
    private readonly physics: PhysicsWorld,
    terrain: Pick<Terrain, 'heightAt'>,
    /** Hvor ting står; false = ingenting (forhåndsvisninger som setter ut selv). */
    layout: PropLayout | false = DEFAULT_LAYOUT,
  ) {
    this.R = physics.rapier;
    this.world = physics.world;
    const rng = createRng(WORLD.seed + 31);
    this.group.name = 'props';
    this.group.add(this.painted.mesh, this.painted.outline, this.painted.debrisMesh, this.painted.debrisOutline);
    if (layout) this.populate(terrain, layout, rng);
  }

  /** Setter ut alt i `layout`. */
  populate(terrain: Pick<Terrain, 'heightAt'>, layout: PropLayout, rng = createRng(WORLD.seed + 31)): void {
    layout.items.forEach((p, i) => {
      const list = p.kind === 'barrel' ? MODELS.barrels : p.kind === 'smallCrate' ? MODELS.small : MODELS.crates;
      const model = list[i % list.length]!;
      const step = p.kind === 'smallCrate' ? 0.55 : 0.85;
      const y = terrain.heightAt(p.x, p.z) + model.bottom + 0.02 + (p.stack ?? 0) * (step + 0.01) + (p.lift ?? 0);
      this.addModel(p.kind, model, new THREE.Vector3(p.x, y, p.z), range(rng, 0, Math.PI * 2));
    });

    for (const line of layout.fences) {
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

    for (const { x, z, r, variant } of layout.rocks) {
      const list = MODELS.rocks[variant];
      const model = list.reduce((a, b) => (Math.abs(b.size - r) < Math.abs(a.size - r) ? b : a));
      // Litt ned i bakken, så den ligger og ikke balanserer
      const y = terrain.heightAt(x, z) + model.bottom - 0.03;
      this.addModel('rock', model, new THREE.Vector3(x, y, z), range(rng, 0, Math.PI * 2));
    }
  }

  /** Legger ut en malt prop (kasse, tønne eller knusbar stein). */
  addModel(kind: PropKind, model: PropModel, pos: THREE.Vector3, yaw: number): Prop {
    const R = this.R;
    const desc = model.shape.kind === 'box' ? R.ColliderDesc.cuboid(model.shape.half, model.shape.half, model.shape.half) : R.ColliderDesc.convexHull(model.shape.points)!;
    desc.setDensity(model.density);
    const prop = this.add(kind, new THREE.Group(), model.pieces, desc, pos, yaw, model.size, false);
    prop.look = { model, id: this.painted.add(model.pieces), damaged: false };
    this.painted.move(prop.look.id, prop.object);
    return prop;
  }

  /** Under halvt liv: vis den skadde utgaven (planker som har sprukket ut, dypere sprekker). */
  crack(prop: Prop): void {
    const look = prop.look;
    if (!look || look.damaged || prop.broken) return;
    look.damaged = true;
    prop.pieces = look.model.damaged;
    this.painted.reshape(look.id, look.model.damaged);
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
  ): Prop {
    return this.addPart({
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

  /** Har noe som sto fast løsnet eller blitt knust? Kalles hver frame. Flytter også de malte propsene. */
  syncBatches(): void {
    for (const b of this.batches) b.sync();
    for (const p of this.list) if (p.look && !p.broken) this.painted.move(p.look.id, p.object);
    this.painted.syncDebris();
  }

  /** Fjerner alt (til forhåndsvisningen). */
  clear(): void {
    for (const p of this.list) if (!p.broken) this.remove(p);
    this.list.length = 0;
    this.byCollider.clear();
  }

  /** Fjerner en ting fra verden (når den er knust). */
  remove(prop: Prop): void {
    prop.broken = true;
    if (prop.look) {
      this.painted.remove(prop.look.id);
      prop.look = undefined;
    }
    for (const c of prop.colliders) this.byCollider.delete(c.handle);
    this.physics.unlink(prop.body);
    this.world.removeRigidBody(prop.body);
    this.group.remove(prop.object);
    this.settle();
  }
}
