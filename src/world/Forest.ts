import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { QualityPreset } from '../core/settings';
import { Brook } from './Brook';
import { Grass } from './Grass';
import { MagicMotes } from './MagicMotes';
import { Pond } from './Pond';
import { Rocks } from './Rocks';
import { Ruin } from './Ruin';
import { createSky } from './Sky';
import { Terrain } from './Terrain';
import { Trees } from './Trees';
import { Undergrowth } from './Undergrowth';

/** Setter sammen hele skoglysningen: himmel, terreng, trær, steiner, gress, dam og magi. */
export class Forest {
  readonly terrain: Terrain;
  readonly trees: Trees;
  readonly rocks: Rocks;
  readonly grass: Grass;
  readonly pond: Pond;
  readonly brook: Brook;
  readonly ruin: Ruin;
  readonly undergrowth: Undergrowth;
  readonly motes: MagicMotes;
  readonly sky: THREE.Mesh;

  constructor(scene: THREE.Scene, sunDirection: THREE.Vector3) {
    this.sky = createSky(sunDirection);
    scene.add(this.sky);
    this.terrain = new Terrain();
    this.trees = new Trees(this.terrain);
    this.rocks = new Rocks(this.terrain);
    this.grass = new Grass(this.terrain);
    this.pond = new Pond();
    this.brook = new Brook();
    this.ruin = new Ruin(this.terrain);
    this.undergrowth = new Undergrowth(this.terrain, this.grass.uniforms);
    this.motes = new MagicMotes();
    scene.add(this.terrain.mesh, this.trees.group, this.trees.batch.group, this.trees.leaves.group, this.rocks.group, this.rocks.batch.group, this.grass.group, this.pond.mesh, this.brook.mesh, this.ruin.group, this.undergrowth.group, this.motes.points);
  }

  createColliders(world: RAPIER.World, R: typeof RAPIER): void {
    this.terrain.createCollider(world, R);
    this.trees.createColliders(world, R, this.terrain);
    this.rocks.createColliders(world, R);
    this.ruin.createColliders(world, R);
    // Ruinen er stein: samme fottrinn som på steinene
    for (const h of this.ruin.colliderHandles) this.rocks.colliderHandles.add(h);
  }

  setQuality(q: QualityPreset): void {
    this.grass.setDensity(q.grassDensity);
    this.undergrowth.setDensity(Math.min(1, q.grassDensity * 1.4));
    this.motes.setDensity(q.moteDensity);
  }

  update(time: number): void {
    // Har et tre tatt fyr, eller er noe kuttet? Da tegnes det for seg selv.
    this.trees.batch.sync();
    this.trees.leaves.sync();
    this.rocks.batch.sync();
    this.grass.update(time);
    this.pond.update(time);
    this.brook.update(time);
    this.ruin.update(time);
    this.motes.update(time);
  }
}
