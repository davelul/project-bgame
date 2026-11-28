import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EventBus, type GameEvents } from './core/EventBus';
import { FixedStepLoop } from './core/FixedStepLoop';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { Renderer } from './render/Renderer';
import { FpsCounter } from './ui/FpsCounter';

/**
 * PR 1.1: Oppsett. En tom himmel, en bakke og noen fargerike klosser som
 * faller med ekte fysikk, for å vise at Three.js, Rapier og spill-løkka
 * virker sammen. Skogen kommer i PR 1.2.
 */
async function main(): Promise<void> {
  const container = document.getElementById('app')!;
  const bus = new EventBus<GameEvents>();
  const gfx = new Renderer(container);
  const physics = await PhysicsWorld.create();
  const R = physics.rapier;

  // Bakke: et flatt grønt område med en statisk fysikk-kollider.
  const groundSize = 400;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, groundSize),
    new THREE.MeshStandardMaterial({ color: '#7cc85a', roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  gfx.scene.add(ground);
  physics.world.createCollider(R.ColliderDesc.cuboid(groundSize / 2, 0.1, groundSize / 2).setTranslation(0, -0.1, 0));

  // Fargerike klosser som faller ned og velter, for å teste fysikken.
  const colors = ['#ff6b9a', '#ffd166', '#6ee7b7', '#7aa2ff', '#c084fc', '#ff9f5a'];
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 24; i++) {
    const mesh = new THREE.Mesh(
      boxGeo,
      new THREE.MeshStandardMaterial({ color: colors[i % colors.length], flatShading: true }),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    gfx.scene.add(mesh);

    const body = physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation((Math.random() - 0.5) * 4, 3 + i * 1.2, (Math.random() - 0.5) * 4)
        .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random(), Math.random(), Math.random()))),
    );
    physics.world.createCollider(R.ColliderDesc.cuboid(0.5, 0.5, 0.5).setRestitution(0.2), body);
    physics.link(body, mesh);
  }

  const controls = new OrbitControls(gfx.camera, gfx.renderer.domElement);
  controls.target.set(0, 1, 0);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.05;

  const fps = new FpsCounter(() => `${physics.bodyCount} fysikklegemer`);

  const loop = new FixedStepLoop({
    fixedUpdate: (dt) => physics.step(dt),
    render: (alpha, frameDt) => {
      physics.sync(alpha);
      controls.update();
      gfx.render();
      fps.update(frameDt);
    },
  });
  loop.start();

  document.getElementById('loading')?.remove();
  bus.emit('ready', { physicsBodies: physics.bodyCount });

  // Gjør tilstanden synlig for automatiske tester.
  (window as unknown as { __game: unknown }).__game = { physics, fps, ready: true };
}

main().catch((err) => {
  console.error(err);
  const el = document.getElementById('loading');
  if (el) el.textContent = `Noe gikk galt: ${String(err)}`;
});
