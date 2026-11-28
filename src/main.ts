import { EventBus, type GameEvents } from './core/EventBus';
import { FixedStepLoop } from './core/FixedStepLoop';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { FreeFlyCamera } from './player/FreeFlyCamera';
import { Renderer } from './render/Renderer';
import { FpsCounter } from './ui/FpsCounter';
import { Forest } from './world/Forest';

/**
 * PR 1.2: Skoglysningen. En fargerik lysning med høye magiske trær, dam,
 * steiner, gress som svaier og svevende magisk lys. Du flyr rundt med et
 * fritt kamera. Ekte spillerbevegelse kommer i PR 1.3.
 */
async function main(): Promise<void> {
  const container = document.getElementById('app')!;
  const bus = new EventBus<GameEvents>();
  const gfx = new Renderer(container);
  const physics = await PhysicsWorld.create();

  const forest = new Forest(gfx.scene, gfx.sunDirection);
  forest.createColliders(physics.world, physics.rapier);

  // Startutsikt: fra kanten av lysningen mot dammen og trærne.
  gfx.camera.position.set(-11, 3.6, 10);
  gfx.camera.lookAt(6, 2.5, -6);

  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.innerHTML = '<b>Klikk</b> for å fly rundt · <b>WASD</b> flytt · <b>Q/E</b> ned/opp · <b>Shift</b> raskere · <b>Esc</b> slipp musa';
  document.body.appendChild(hint);
  const flyCam = new FreeFlyCamera(gfx.camera, gfx.renderer.domElement, hint);

  const fps = new FpsCounter(() => {
    const p = gfx.camera.position;
    return `${physics.world.colliders.len()} kollidere\nx ${p.x.toFixed(0)} y ${p.y.toFixed(0)} z ${p.z.toFixed(0)}`;
  });

  let time = 0;
  const loop = new FixedStepLoop({
    fixedUpdate: (dt) => physics.step(dt),
    render: (alpha, frameDt) => {
      time += frameDt;
      physics.sync(alpha);
      flyCam.update(frameDt);
      forest.update(time);
      gfx.render();
      fps.update(frameDt);
    },
  });
  loop.start();

  document.getElementById('loading')?.remove();
  bus.emit('ready', { physicsBodies: physics.bodyCount });

  // Gjør tilstanden synlig for automatiske tester.
  (window as unknown as { __game: unknown }).__game = { physics, fps, camera: gfx.camera, forest, ready: true };
}

main().catch((err) => {
  console.error(err);
  const el = document.getElementById('loading');
  if (el) el.textContent = `Noe gikk galt: ${String(err)}`;
});
