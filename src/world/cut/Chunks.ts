/**
 * Bitene som blir igjen etter at område-teleporten har kuttet noe: halve
 * kasser, toppen av et tre, en stein med et hull i. Løse biter har fysikk
 * og faller; biter som står i bakken (et gjerde som er kuttet over) står
 * fast. Bitene kan kuttes igjen.
 */
import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BreakSounds } from '../../audio/BreakSounds';
import type { PhysicsWorld } from '../../physics/PhysicsWorld';

export type ChunkMaterial = 'wood' | 'stone';

export interface Chunk {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  mesh: THREE.Mesh;
  /** Delene den er laget av, i bitens eget koordinatsystem (til neste kutt). */
  parts: THREE.BufferGeometry[];
  fixed: boolean;
  density: number;
  material: ChunkMaterial;
  age: number;
  /** Tegnes som malt bark (biter av trær). */
  look?: ChunkLook;
  /** Fra bitens koordinater til der barkmønsteret ble «malt» (se `rest` i paint.ts). */
  rest?: THREE.Matrix4;
  /** >0: krymper bort (for mange biter). */
  fading: number;
  lastSound: number;
}

/** Hvordan en bit tegnes: `bark` er den malte barken til trærne. */
export type ChunkLook = 'bark';

export interface ChunkOptions {
  fixed: boolean;
  density: number;
  material: ChunkMaterial;
  look?: ChunkLook;
  /** Fra verden (slik delene ligger nå) til der barkmønsteret ble «malt». Utelatt: der de ligger nå. */
  rest?: THREE.Matrix4;
  linvel?: THREE.Vector3;
  angvel?: THREE.Vector3;
}

export const CHUNKS = {
  /** Aldri flere løse biter enn dette; de eldste krymper bort. */
  maxLoose: 70,
  /** Hvor lenge de krymper (s). */
  fade: 1,
} as const;

/** Når et støt er hardt nok til å lage lyd (som for rusk). */
const HIT = { minSpeed: 0.9, minAccel: 70 } as const;

export const CHUNK_MATERIAL = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });

export class Chunks {
  readonly group = new THREE.Group();
  readonly list: Chunk[] = [];
  private readonly byCollider = new Map<number, Chunk>();
  private readonly R: typeof RAPIER;
  private time = 0;
  private soundsThisStep = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sounds?: BreakSounds,
  ) {
    this.R = physics.rapier;
    this.group.name = 'chunks';
  }

  /** Materialet til biter av trær (settes av WorldCutter). Uten det tegnes de som vanlige biter. */
  bark: THREE.Material | null = null;

  private warm: THREE.Mesh | null = null;

  /** En usynlig liten bit, så materialet kan bygges før første kutt. */
  warmup(on: boolean): void {
    if (on && !this.warm) {
      this.warm = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), CHUNK_MATERIAL);
      this.warm.castShadow = true;
      this.group.add(this.warm);
      if (this.bark) {
        const g = new THREE.BoxGeometry(0.01, 0.01, 0.01);
        g.setAttribute('color', g.getAttribute('position').clone());
        g.setAttribute('aRest', g.getAttribute('position').clone());
        g.setAttribute('aRestN', g.getAttribute('normal').clone());
        this.warm.add(new THREE.Mesh(g, this.bark));
      }
    } else if (!on && this.warm) {
      this.group.remove(this.warm);
      this.warm.geometry.dispose();
      this.warm = null;
    }
  }

  byHandle(handle: number): Chunk | undefined {
    return this.byCollider.get(handle);
  }

  /** Lager en bit av deler i verdens-koordinater. Null hvis den ikke kan få fysikk. */
  spawn(partsWorld: THREE.BufferGeometry[], o: ChunkOptions): Chunk | null {
    if (!partsWorld.length) return null;
    const merged = mergeGeometries(partsWorld);
    if (!merged) return null;
    merged.computeBoundingBox();
    const centre = merged.boundingBox!.getCenter(new THREE.Vector3());
    merged.translate(-centre.x, -centre.y, -centre.z);
    const parts = partsWorld.map((p) => p.clone().translate(-centre.x, -centre.y, -centre.z));
    const points = merged.getAttribute('position').array as Float32Array;

    const R = this.R;
    let desc: RAPIER.ColliderDesc | null;
    if (o.fixed) {
      const idx = new Uint32Array(points.length / 3);
      for (let i = 0; i < idx.length; i++) idx[i] = i;
      desc = R.ColliderDesc.trimesh(new Float32Array(points), idx);
    } else desc = R.ColliderDesc.convexHull(new Float32Array(points));
    if (!desc) {
      merged.dispose();
      return null;
    }
    const bodyDesc = o.fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic();
    bodyDesc.setTranslation(centre.x, centre.y, centre.z);
    if (!o.fixed) {
      bodyDesc.setLinearDamping(0.15).setAngularDamping(0.4).setCcdEnabled(true).setGravityScale(1.5);
      if (o.linvel) bodyDesc.setLinvel(o.linvel.x, o.linvel.y, o.linvel.z);
      if (o.angvel) bodyDesc.setAngvel({ x: o.angvel.x, y: o.angvel.y, z: o.angvel.z });
    }
    const body = this.physics.world.createRigidBody(bodyDesc);
    desc.setDensity(o.density).setFriction(0.75).setRestitution(0.15);
    if (!o.fixed) desc.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(60);
    const collider = this.physics.world.createCollider(desc, body);
    if (!o.fixed) collider.setContactForceEventThreshold(Math.max(60, body.mass() * HIT.minAccel));

    let mesh: THREE.Mesh;
    let rest: THREE.Matrix4 | undefined;
    if (o.look === 'bark' && this.bark) {
      // Samme malte bark som treet: myke, runde flater, og mønsteret sitter fast i biten
      rest = (o.rest ? o.rest.clone() : new THREE.Matrix4()).multiply(new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z));
      const smooth = mergeVertices(merged, 1e-3);
      smooth.computeVertexNormals();
      smooth.setAttribute('aRest', smooth.getAttribute('position').clone().applyMatrix4(rest));
      smooth.setAttribute('aRestN', smooth.getAttribute('normal').clone().transformDirection(rest));
      merged.dispose();
      mesh = new THREE.Mesh(smooth, this.bark);
    } else {
      merged.computeVertexNormals();
      mesh = new THREE.Mesh(merged, CHUNK_MATERIAL);
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.copy(centre);
    this.group.add(mesh);
    this.physics.link(body, mesh);
    const chunk: Chunk = { body, collider, mesh, parts, fixed: o.fixed, density: o.density, material: o.material, look: rest ? o.look : undefined, rest, age: 0, fading: 0, lastSound: this.time };
    this.list.push(chunk);
    this.byCollider.set(collider.handle, chunk);
    return chunk;
  }

  /** Delene i verden slik biten ligger nå. */
  worldParts(c: Chunk): THREE.BufferGeometry[] {
    const t = c.body.translation();
    const r = c.body.rotation();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(t.x, t.y, t.z), new THREE.Quaternion(r.x, r.y, r.z, r.w), new THREE.Vector3(1, 1, 1));
    return c.parts.map((p) => p.clone().applyMatrix4(m));
  }

  remove(c: Chunk): void {
    const i = this.list.indexOf(c);
    if (i < 0) return;
    this.list.splice(i, 1);
    this.byCollider.delete(c.collider.handle);
    this.physics.unlink(c.body);
    if (this.physics.alive(c.body)) this.physics.world.removeRigidBody(c.body);
    this.group.remove(c.mesh);
    c.mesh.geometry.dispose();
    for (const p of c.parts) p.dispose();
  }

  /** Lyd når løse biter dunker i noe. Kalles etter fysikk-steget. */
  contact(h1: number, h2: number, force: number): void {
    for (const h of [h1, h2]) {
      const c = this.byCollider.get(h);
      if (!c || c.fixed || !this.sounds) continue;
      if (this.time - c.lastSound < 0.15 || this.soundsThisStep >= 3) continue;
      const v = c.body.linvel();
      const w = c.body.angvel();
      const speed = Math.hypot(v.x, v.y, v.z) + 0.15 * Math.hypot(w.x, w.y, w.z);
      if (speed < HIT.minSpeed || force < c.body.mass() * HIT.minAccel) continue;
      c.lastSound = this.time;
      this.soundsThisStep++;
      const t = c.body.translation();
      this.sounds.clatter(t.x, t.y, t.z, Math.min(1.5, force / (c.body.mass() * 400)), c.material);
    }
  }

  fixedUpdate(dt: number): void {
    this.time += dt;
    this.soundsThisStep = 0;
    // For mange løse biter: de eldste (som ikke er på vei gjennom en portal) krymper bort
    let loose = 0;
    for (const c of this.list) if (!c.fixed && c.fading === 0) loose++;
    for (const c of this.list) {
      if (loose <= CHUNKS.maxLoose) break;
      if (c.fixed || c.fading > 0 || !c.body.isEnabled()) continue;
      c.fading = 1e-6;
      loose--;
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      c.age += dt;
      if (c.fading > 0) {
        c.fading += dt;
        const k = 1 - c.fading / CHUNKS.fade;
        if (k <= 0) {
          this.remove(c);
          continue;
        }
        c.mesh.scale.setScalar(Math.max(0.01, k));
      }
      if (c.body.isEnabled() && c.body.translation().y < -30) this.remove(c);
    }
  }
}
