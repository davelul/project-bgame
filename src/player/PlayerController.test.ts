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
  /** Flat bakke ved y = 0, og en rampe med gitt helning som starter ved x = 2 og går oppover mot +x. */
  function ramp(slopeDeg: number) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(60, 0.5, 60).setTranslation(0, -0.5, 0));
    const a = (slopeDeg * Math.PI) / 180;
    const half = 30;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
    // Oversiden av rampa går gjennom (2, 0, 0)
    const c = new THREE.Vector3(half, -0.5, 0).applyQuaternion(q).add(new THREE.Vector3(2, 0, 0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(half, 0.5, 8).setTranslation(c.x, c.y, c.z).setRotation(q));
    const player = new PlayerController(world, RAPIER, new THREE.Vector3(0, 0.05, 0));
    world.step();
    const run = (input: PlayerInput, steps: number) => {
      for (let i = 0; i < steps; i++) {
        player.step(input, dt);
        world.step();
      }
    };
    return { world, player, run };
  }

  it.each([20, 30, 40, 45])('løper opp en %i° bakke uten å bli bremset til krabbefart', (deg) => {
    const { player, run } = ramp(deg);
    run(idle, 10);
    run({ ...idle, wishX: 1, sprint: true }, 60);
    // Godt oppi bakken nå; mål farten bortover det neste sekundet
    const x0 = player.feet.x;
    run({ ...idle, wishX: 1, sprint: true }, 60);
    const along = (player.feet.x - x0) / Math.cos((deg * Math.PI) / 180);
    expect(player.feet.y).toBeGreaterThan(1);
    expect(along).toBeGreaterThan(MOVE.sprintSpeed * 0.7);
  });

  it('kommer ikke opp en bakke som er brattere enn grensen', () => {
    const { player, run } = ramp(60);
    run(idle, 10);
    run({ ...idle, wishX: 1, sprint: true }, 180);
    expect(player.feet.y).toBeLessThan(0.6);
  });

  it('glir langs en vegg den løper skrått inn i, med farten langs veggen i behold', () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(60, 0.5, 60).setTranslation(0, -0.5, 0));
    // Vegg langs z-aksen ved x = 1.5
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 3, 60).setTranslation(2, 3, 0));
    const player = new PlayerController(world, RAPIER, new THREE.Vector3(0, 0.05, 0));
    world.step();
    const step = (input: PlayerInput, n: number) => {
      for (let i = 0; i < n; i++) {
        player.step(input, dt);
        world.step();
      }
    };
    step(idle, 10);
    // 45° inn i veggen
    const wish = { ...idle, wishX: Math.SQRT1_2, wishZ: Math.SQRT1_2, sprint: true };
    step(wish, 60);
    const z0 = player.feet.z;
    step(wish, 60);
    expect(player.feet.x).toBeLessThan(1.5 - 0.35 + 0.05);
    // Langs veggen: komponenten av løpefarten som går langs den
    expect(player.feet.z - z0).toBeGreaterThan(MOVE.sprintSpeed * Math.SQRT1_2 * 0.85);
  });
});
