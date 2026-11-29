import * as THREE from 'three';
import { EventBus, type GameEvents } from './core/EventBus';
import { FixedStepLoop } from './core/FixedStepLoop';
import { Input } from './core/Input';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { CameraRig } from './player/CameraRig';
import { PlayerController } from './player/PlayerController';
import { Viewmodel } from './player/wizard/Viewmodel';
import { Wizard } from './player/wizard/Wizard';
import { Renderer } from './render/Renderer';
import { FpsCounter } from './ui/FpsCounter';
import { Forest } from './world/Forest';

/**
 * Milepæl 1: Skoglysning og magiker. Du går, løper og hopper rundt i
 * lysningen som magiker, i første- eller tredjeperson.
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
  const wizard = new Wizard({ gender: 'boy', weapon: 'staff' });
  gfx.scene.add(wizard.group);
  const viewmodel = new Viewmodel('boy', 'staff');
  gfx.camera.add(viewmodel.group);
  gfx.scene.add(gfx.camera);

  const input = new Input(gfx.renderer.domElement);

  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.innerHTML =
    '<b>Klikk</b> for å styre med musa · <b>WASD</b> gå · <b>Shift</b> løp · <b>Space</b> hopp · <b>V</b> bytt kamera · <b>Hjul</b> zoom · <b>Esc</b> slipp musa<br>' +
    '<b>C</b> bytt gutt/jente · <b>X</b> bytt stav/tryllestav';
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
      if (input.pressed('switchCharacter') || input.pressed('switchWeapon')) {
        const o = wizard.options;
        const next = {
          gender: input.pressed('switchCharacter') ? (o.gender === 'boy' ? 'girl' : 'boy') : o.gender,
          weapon: input.pressed('switchWeapon') ? (o.weapon === 'staff' ? 'wand' : 'staff') : o.weapon,
        } as const;
        wizard.setOptions(next);
        viewmodel.setOptions(next.gender, next.weapon);
      }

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
      if (!wasGrounded && player.grounded) {
        rig.land(player.lastLandingSpeed);
        wizard.land(player.lastLandingSpeed);
      }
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
      wizard.update(feet, player.velocity, player.grounded, rig.bodyVisibility, frameDt);
      viewmodel.update(frameDt, player.speed, player.grounded, m.dx, m.dy, rig.bodyVisibility < 0.35);
      forest.update(time);
      gfx.render();
      fps.update(frameDt);
    },
  });
  loop.start();

  document.getElementById('loading')?.remove();
  bus.emit('ready', { physicsBodies: physics.bodyCount });

  // Gjør tilstanden synlig for automatiske tester.
  (window as unknown as { __game: unknown }).__game = { physics, fps, camera: gfx.camera, forest, player, rig, wizard, ready: true };
}

main().catch((err) => {
  console.error(err);
  const el = document.getElementById('loading');
  if (el) el.textContent = `Noe gikk galt: ${String(err)}`;
});
