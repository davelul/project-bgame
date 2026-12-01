/**
 * Skogbrann (deaktivert): gress og skog brenner ikke lenger, men denne klassen
 * beholder krater-gressryddingen (`groundChanged`) slik at meteor- og
 * solformørkelses-kratere fortsatt rydder og tilpasser gresset rundt kanten.
 */
import * as THREE from 'three';
import type { FireSounds } from '../../audio/FireSounds';
import { valueNoise2D } from '../../core/random';
import type { Particles } from '../../fx/Particles';
import type { Forest } from '../Forest';
import type { Prop, Props } from '../Props';
import type { Destruction } from '../destruction/Destruction';
import { isInPond } from '../terrainHeight';
import { NO_FIRE_WEATHER, type FireWeather } from '../weather/weather';
import { FIRE_GRID, FireGrid } from './FireGrid';

export const WILDFIRE = {
  /** Hvor ofte brannen regnes ut (s). */
  tick: 0.1,
  /** Gresset vokser ut til denne radiusen (m). */
  grassRadius: 42,
  /** Et tre brenner så lenge (s). */
  treeBurn: 22,
  /** Hvor lenge et tre står svart før det får farge igjen (s). */
  treeCharred: 45,
  treeRecover: 20,
  /** Sjanse per sekund for at et brennende tre tenner et tre i nærheten. */
  treeSpread: 0.07,
  treeSpreadRange: 9,
  /** Sjanse per sekund for at brennende gress ved stammen tenner treet. */
  treeCatch: 0.3,
  /** Skade på ting som brenner (liv/s). */
  propBurn: 12,
  /** Skade på deg når du står i flammene (liv/s). */
  playerBurn: 12,
} as const;

export class Wildfire {
  readonly grid: FireGrid;
  readonly group = new THREE.Group();
  /** Kalles når magikeren står i flammene (ubrukt når gressbrann er slått av). */
  onPlayerBurn?: (amount: number) => void;
  /** Været (beholdt for kompatibilitet). */
  weather: FireWeather = NO_FIRE_WEATHER;
  /** Er punktet i vann? */
  wetAt?: (x: number, y: number, z: number) => boolean;
  /** Noe som brant ble slukket i vannet. */
  onDoused?: (x: number, y: number, z: number) => void;
  private readonly meshes: THREE.InstancedMesh[];
  private readonly baseMatrices: Float32Array[] = [];

  constructor(
    forest: Forest,
    _props: Props,
    _destruction: Destruction,
    _flames: Particles,
    _smoke: Particles,
    _sounds: FireSounds,
  ) {
    const R = WILDFIRE.grassRadius;
    this.grid = new FireGrid(R + 2, (x, z) => {
      if (isInPond(x, z, 0.4)) return 0;
      const d = Math.hypot(x, z);
      if (d > R) return 0;
      const n = valueNoise2D(x * 0.18, z * 0.18, 91);
      const patch = n < 0.22 ? 0 : 0.55 + n * 0.5;
      return patch * Math.min(1, (R - d) / 3);
    });
    this.group.name = 'wildfire';

    this.meshes = forest.grass.burnables;
    for (const mesh of this.meshes) {
      this.baseMatrices.push(new Float32Array(mesh.instanceMatrix.array));
    }
  }

  get burningTrees(): number {
    return 0;
  }

  get burningPropCount(): number {
    return 0;
  }

  /** Brenner det i gresset her? (Gress- og skogbrann er slått av.) */
  isBurningAt(_x: number, _z: number): boolean {
    return false;
  }

  /** Setter fyr på alt rundt et punkt (slått av — gress og skog brenner ikke). */
  igniteAt(_point: THREE.Vector3, _radius: number): void {
    // Deaktivert: kun Fireballs malte scorch-merke vises på bakken.
  }

  igniteProp(_p: Prop): void {
    // Deaktivert sammen med gress- og skogbrann.
  }

  fixedUpdate(_dt: number, _player: THREE.Vector3): void {
    // Ingen brannsimulering.
  }

  /**
   * Et krater er gravd: gresset innenfor `reach` følger bakken, og i skåla
   * (`clear`) er alt gress blåst bort.
   */
  groundChanged(_verts: number[], x: number, z: number, clear: number, reach: number, heightAt: (x: number, z: number) => number): void {
    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    this.meshes.forEach((mesh, mi) => {
      const base = this.baseMatrices[mi]!;
      let dirty = false;
      for (let i = 0; i < mesh.instanceMatrix.count; i++) {
        const px = base[i * 16 + 12]!;
        const pz = base[i * 16 + 14]!;
        const d = Math.hypot(px - x, pz - z);
        if (d > reach) continue;
        m4.fromArray(base, i * 16).decompose(pos, q, sc);
        pos.y = heightAt(px, pz) - 0.03;
        if (d < clear) sc.setScalar(0.001);
        m4.compose(pos, q, sc);
        m4.toArray(base, i * 16);
        mesh.setMatrixAt(i, m4);
        dirty = true;
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    });
    const step = FIRE_GRID.cell * 0.5;
    for (let gz = z - clear; gz <= z + clear; gz += step) {
      for (let gx = x - clear; gx <= x + clear; gx += step) {
        if (Math.hypot(gx - x, gz - z) > clear) continue;
        const cell = this.grid.index(gx, gz);
        if (cell >= 0) this.grid.fuel[cell] = 0;
      }
    }
  }

  update(_dt: number, _active = true): void {
    // Ingen brannpartikler, lys eller lyd.
  }

  reset(): void {
    this.grid.reset();
  }
}
