import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { QualityPreset } from '../core/settings';
import { Brook } from './Brook';
import { Critters } from './Critters';
import { Grass } from './Grass';
import { MagicMotes } from './MagicMotes';
import { Places } from './Places';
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
  readonly places: Places;
  readonly critters: Critters;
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
    this.pond = new Pond((x, z) => this.terrain.heightAt(x, z));
    this.brook = new Brook((x, z) => this.terrain.heightAt(x, z));
    this.places = new Places((x, z) => this.terrain.heightAt(x, z));
    this.ruin = new Ruin(this.terrain);
    this.undergrowth = new Undergrowth(this.terrain);
    this.motes = new MagicMotes();
    this.critters = new Critters((x, z) => this.terrain.heightAt(x, z));
    scene.add(this.terrain.group, this.trees.group, this.trees.batch.group, this.trees.leaves.group, this.rocks.group, this.rocks.batch.group, this.grass.group, this.pond.group, this.brook.group, this.places.group, this.ruin.group, this.undergrowth.group, this.motes.points, this.critters.group);
  }

  createColliders(world: RAPIER.World, R: typeof RAPIER): void {
    this.terrain.createCollider(world, R);
    this.trees.createColliders(world, R, this.terrain);
    this.rocks.createColliders(world, R);
    this.ruin.createColliders(world, R);
    this.brook.createColliders(world, R);
    for (const h of this.brook.colliderHandles) this.rocks.colliderHandles.add(h);
    this.places.createColliders(world, R);
    for (const h of this.places.stoneHandles) this.rocks.colliderHandles.add(h);
    // Ruinen er stein: samme fottrinn som på steinene
    for (const h of this.ruin.colliderHandles) this.rocks.colliderHandles.add(h);
  }

  setQuality(q: QualityPreset): void {
    this.grass.setDensity(q.grassDensity);
    this.undergrowth.setDensity(Math.min(1, q.grassDensity * 1.4));
    this.motes.setDensity(q.moteDensity);
    this.critters.setDensity(q.moteDensity);
  }

  private lastTime = 0;

  update(time: number): void {
    // Har et tre tatt fyr, eller er noe kuttet? Da tegnes det for seg selv.
    this.trees.batch.sync();
    this.trees.leaves.sync();
    // Løv som daler fra kuttede trær
    this.trees.leaves.tick(Math.min(0.1, Math.max(0, time - this.lastTime)));
    this.lastTime = time;
    this.rocks.batch.sync();
    this.ruin.update(time);
    this.motes.update(time);
  }
}
