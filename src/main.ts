import * as THREE from 'three';
import { EventBus, type GameEvents } from './core/EventBus';
import { FixedStepLoop } from './core/FixedStepLoop';
import { Input } from './core/Input';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { Avatar } from './player/Avatar';
import { CameraRig } from './player/CameraRig';
import { PlayerController } from './player/PlayerController';
import { Renderer } from './render/Renderer';
import { FpsCounter } from './ui/FpsCounter';
import { Forest } from './world/Forest';

/**
 * PR 1.3: Bevegelse og kamera. Du går, løper og hopper rundt i lysningen,
 * og bytter mellom første- og tredjeperson med V.
 */
async function main(): Promise<void> {
  const container = document.getElementById('app')!;
  const bus = new EventBus<GameEvents>();
  const gfx = new Renderer(container);
  const physics = await PhysicsWorld.create();
  const R = physics.rapier;

  const forest = new Forest(gfx.scene, gfx.sunDirection);
  forest.createColliders(physics.world, R);

  const spawn = new THREE.Vector3(-7, 0, 7);
  spawn.y = forest.terrain.heightAt(spawn.x, spawn.z) + 0.05;
  const player = new PlayerController(physics.world, R, spawn);
  const rig = new CameraRig(gfx.camera, physics.world, R);
  rig.yaw = Math.atan2(-(9 - spawn.x), -(-7 - spawn.z)) + 0.35; // se mot dammen
  const avatar = new Avatar();
  gfx.scene.add(avatar.group);

  const input = new Input(gfx.renderer.domElement);

  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.innerHTML =
    '<b>Klikk</b> for å styre med musa · <b>WASD</b> gå · <b>Shift</b> løp · <b>Space</b> hopp · <b>V</b> bytt kamera · <b>Hjul</b> zoom · <b>Esc</b> slipp musa';
  document.body.appendChild(hint);
  const crosshair = document.createElement('div');
  crosshair.className = 'crosshair';
  document.body.appendChild(crosshair);
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === gfx.renderer.domElement;
    hint.classList.toggle('hidden', locked);
    crosshair.classList.toggle('hidden', !locked);
  });
  crosshair.classList.add('hidden');

  const fps = new FpsCounter(() => {
    const p = player.feet;
    return `${rig.mode === 'first' ? 'Førsteperson' : 'Tredjeperson'} · ${player.speed.toFixed(1)} m/s${player.grounded ? '' : ' · i lufta'}\nx ${p.x.toFixed(0)} y ${p.y.toFixed(1)} z ${p.z.toFixed(0)}`;
  });

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const feet = new THREE.Vector3();
  let time = 0;

  const loop = new FixedStepLoop({
    fixedUpdate: (dt) => {
      if (input.pressed('toggleView')) rig.toggle();

      rig.forward(fwd);
      rig.right(right);
      const f = (input.held('forward') ? 1 : 0) - (input.held('back') ? 1 : 0);
      const s = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
      const wish = new THREE.Vector3().addScaledVector(fwd, f).addScaledVector(right, s);
      if (wish.lengthSq() > 1) wish.normalize();

      const wasGrounded = player.grounded;
      player.step(
        {
          wishX: wish.x,
          wishZ: wish.z,
          sprint: input.held('sprint'),
          jumpPressed: input.pressed('jump'),
          jumpHeld: input.held('jump'),
        },
        dt,
      );
      if (!wasGrounded && player.grounded) rig.land(player.lastLandingSpeed);
      input.endFrame();

      physics.step(dt);

      // Falt ut av verden? Tilbake til start.
      if (player.feet.y < -25) player.teleport(spawn);
    },
    render: (alpha, frameDt) => {
      time += frameDt;
      physics.sync(alpha);
      const m = input.consumeMouse();
      rig.look(m.dx, m.dy);
      if (m.wheel) rig.zoom(m.wheel);

      player.renderFeet(alpha, feet);
      rig.update(feet, player.speed, player.grounded, input.held('sprint'), frameDt, player.collider);
      avatar.update(feet, player.velocity.x, player.velocity.z, player.grounded, rig.bodyVisibility, frameDt);
      forest.update(time);
      gfx.render();
      fps.update(frameDt);
    },
  });
  loop.start();

  document.getElementById('loading')?.remove();
  bus.emit('ready', { physicsBodies: physics.bodyCount });

  // Gjør tilstanden synlig for automatiske tester.
  (window as unknown as { __game: unknown }).__game = { physics, fps, camera: gfx.camera, forest, player, rig, ready: true };
}

main().catch((err) => {
  console.error(err);
  const el = document.getElementById('loading');
  if (el) el.textContent = `Noe gikk galt: ${String(err)}`;
});
