import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { Terrain } from '../world/Terrain';
import { MOVE } from './movement';
import { PlayerController, type PlayerInput } from './PlayerController';

const dt = 1 / 60;
const idle: PlayerInput = { wishX: 0, wishZ: 0, sprint: false, jumpPressed: false, jumpHeld: false };

describe('spiller i fysikkverdenen', () => {
  let terrain: Terrain;
  beforeAll(async () => {
    await RAPIER.init();
    terrain = new Terrain();
  });

  function setup(spawnX = -6, spawnZ = 6) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    terrain.createCollider(world, RAPIER);
    const spawn = new THREE.Vector3(spawnX, terrain.heightAt(spawnX, spawnZ) + 0.05, spawnZ);
    const player = new PlayerController(world, RAPIER, spawn);
    world.step();
    const run = (input: PlayerInput, steps: number, onStep?: () => void) => {
      for (let i = 0; i < steps; i++) {
        player.step(input, dt);
        world.step();
        onStep?.();
      }
    };
    return { world, player, run };
  }

  it('står stille på bakken uten å synke', () => {
    const { player, run } = setup();
    run(idle, 60);
    expect(player.grounded).toBe(true);
    expect(player.feet.y).toBeCloseTo(terrain.heightAt(player.feet.x, player.feet.z), 1);
  });

  it('går omtrent riktig avstand på ett sekund', () => {
    const { player, run } = setup();
    run(idle, 10);
    const start = player.feet.clone();
    run({ ...idle, wishX: -1 }, 60);
    const dist = start.distanceTo(player.feet);
    expect(dist).toBeGreaterThan(MOVE.walkSpeed * 0.8);
    expect(dist).toBeLessThan(MOVE.walkSpeed * 1.1);
    expect(player.grounded).toBe(true);
  });

  it('hopper og lander igjen', () => {
    const { player, run } = setup();
    run(idle, 10);
    const ground = player.feet.y;
    let maxY = ground;
    run({ ...idle, jumpPressed: true, jumpHeld: true }, 1);
    run({ ...idle, jumpHeld: true }, 90, () => (maxY = Math.max(maxY, player.feet.y)));
    expect(maxY - ground).toBeGreaterThan(MOVE.jumpHeight * 0.85);
    expect(maxY - ground).toBeLessThan(MOVE.jumpHeight * 1.15);
    expect(player.grounded).toBe(true);
  });

  it('kan ikke gå gjennom en trestamme (glir rundt den)', () => {
    const { world, player, run } = setup(-6, 6);
    // En tykk stamme 3 meter foran (mot -x)
    const h = terrain.heightAt(-9, 6);
    world.createCollider(RAPIER.ColliderDesc.cylinder(4, 0.7).setTranslation(-9, h + 4, 6));
    run(idle, 5);
    let closest = Infinity;
    run({ ...idle, wishX: -1 }, 120, () => {
      closest = Math.min(closest, Math.hypot(player.feet.x + 9, player.feet.z - 6));
    });
    // Stammens radius + kapselens radius, minus litt slingringsmonn
    expect(closest).toBeGreaterThan(0.7 + 0.35 - 0.05);
    // Vi kom faktisk bort til stammen
    expect(closest).toBeLessThan(1.2);
  });
});
