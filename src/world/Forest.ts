import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { QualityPreset } from '../core/settings';
import { Grass } from './Grass';
import { MagicMotes } from './MagicMotes';
import { Pond } from './Pond';
import { Rocks } from './Rocks';
import { createSky } from './Sky';
import { Terrain } from './Terrain';
import { Trees } from './Trees';

/** Setter sammen hele skoglysningen: himmel, terreng, trær, steiner, gress, dam og magi. */
export class Forest {
  readonly terrain: Terrain;
  readonly trees: Trees;
  readonly rocks: Rocks;
  readonly grass: Grass;
  readonly pond: Pond;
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
    this.motes = new MagicMotes();
    scene.add(this.terrain.mesh, this.trees.group, this.rocks.group, this.grass.group, this.pond.mesh, this.motes.points);
  }

  createColliders(world: RAPIER.World, R: typeof RAPIER): void {
    this.terrain.createCollider(world, R);
    this.trees.createColliders(world, R, this.terrain);
    this.rocks.createColliders(world, R);
  }

  setQuality(q: QualityPreset): void {
    this.grass.setDensity(q.grassDensity);
    this.motes.setDensity(q.moteDensity);
  }

  update(time: number): void {
    this.grass.update(time);
    this.pond.update(time);
    this.motes.update(time);
  }
}
