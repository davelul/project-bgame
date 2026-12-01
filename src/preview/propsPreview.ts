/**
 * Forhåndsvisning av kassene, tønnene og de knusbare steinene (åpnes med
 * `npm run props`). Det er de samme propsene, den samme fysikken og den samme
 * knusingen som i spillet; her kan man slå dem ned til «skadet», knuse dem
 * med kraftstøt, eller sende en sjokkbølge (som Eclipse) gjennom alt.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AudioEngine } from '../audio/AudioEngine';
import { BreakSounds } from '../audio/BreakSounds';
import { MagicSounds } from '../audio/MagicSounds';
import { Particles } from '../fx/Particles';
import { FORCE_EXPLOSION, type Explosion } from '../magic/blast';
import { pushBodies } from '../magic/push';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { MAX_HP } from '../world/destruction/damage';
import { Destruction } from '../world/destruction/Destruction';
import { paintUniforms, solidPaint } from '../world/painted/paint';
import { Props, type PropLayout } from '../world/Props';
import { createPaintedSky } from './sky';

const LAYOUT: PropLayout = {
  items: [
    { kind: 'crate', x: -3.1, z: -0.2 },
    { kind: 'smallCrate', x: -3.05, z: -0.15, lift: 0.86 },
    { kind: 'crate', x: -2.0, z: 0.35 },
    { kind: 'smallCrate', x: -1.9, z: -0.75 },
    { kind: 'barrel', x: -0.6, z: -0.1 },
    { kind: 'barrel', x: 0.35, z: 0.4 },
    { kind: 'barrel', x: 0.1, z: -0.9 },
  ],
  fences: [],
  rocks: [
    { x: 1.7, z: 0.1, r: 0.48, variant: 'cracked' },
    { x: 2.9, z: 0.3, r: 0.48, variant: 'crystal' },
    { x: 4.2, z: 0.1, r: 0.48, variant: 'slate' },
    { x: 1.9, z: -1.2, r: 0.4, variant: 'crystal' },
    { x: 3.1, z: -1.0, r: 0.4, variant: 'slate' },
    { x: 4.3, z: -1.3, r: 0.4, variant: 'cracked' },
  ],
};

const view = document.getElementById('view')!;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(view.clientWidth, view.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
view.appendChild(renderer.domElement);

// Samme lys som i spillet (se render/Renderer.ts)
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#cde6f5', 40, 150);
const camera = new THREE.PerspectiveCamera(36, view.clientWidth / view.clientHeight, 0.05, 600);
camera.position.set(0.6, 2.9, 9.6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0.55, 0.3, -0.4);
controls.enableDamping = true;
controls.update();
const sunDirection = new THREE.Vector3(-0.72, 0.66, 0.35).normalize();
const hemi = new THREE.HemisphereLight('#c4ece6', '#4f8a68', 1.25);
const sun = new THREE.DirectionalLight('#ffe6bc', 2.6);
sun.position.copy(sunDirection).multiplyScalar(30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 80 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.012;
sun.shadow.radius = 2;
scene.add(hemi, sun, sun.target);
{
  const w = sunDirection.y * 0.5 + 0.5;
  const amb = new THREE.Color('#5d8a45').lerp(new THREE.Color('#d6ecff'), w).multiplyScalar(1.25);
  paintUniforms.uAmbRef.value = (amb.r + amb.g + amb.b) / 3;
  paintUniforms.uSunRef.value = 2.6;
}
scene.add(createPaintedSky(sunDirection));
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), solidPaint('#6aa548', { shade: 0.55, wrap: 0.6 }));
ground.receiveShadow = true;
scene.add(ground);

const physics = await PhysicsWorld.create();
const R = physics.rapier;
physics.world.createCollider(R.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0).setFriction(0.9));
const flat = { heightAt: () => 0 };
const props = new Props(physics, flat, LAYOUT);
scene.add(props.group);
const audio = new AudioEngine();
const dust = new Particles(1400, false);
const sparks = new Particles(600, true);
scene.add(dust.points, sparks.points);
const destruction = new Destruction(physics, props, dust, new BreakSounds(audio), new MagicSounds(audio));
scene.add(destruction.group);
physics.onContactForce = (a, b, f) => destruction.contact(a, b, f);

// --- Handlinger -----------------------------------------------------------------
const ECLIPSE_WAVE: Explosion = { radius: 60, strength: 30, lift: 1.3, damage: 0, damageReach: 0, selfDamage: 0, selfReach: 0 };
let wave: { at: THREE.Vector3; r: number; done: Set<number> } | null = null;
let slow = false;

function blastAt(p: THREE.Vector3): void {
  audio.unlock();
  pushBodies(physics, p, FORCE_EXPLOSION);
  destruction.blast(p);
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 2 + Math.random() * 4;
    sparks.spawn({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * s, vy: Math.random() * 2, vz: Math.sin(a) * s, color: new THREE.Color('#bfe8ff'), life: 0.35 + Math.random() * 0.3, size: 0.12, gravity: 0, drag: 3 });
  }
}

function damageAll(): void {
  audio.unlock();
  for (const p of props.list) {
    if (p.broken) continue;
    // Akkurat under halvt liv: den skadde utgaven
    const target = MAX_HP[p.kind] * 0.45;
    if (p.hp > target) destruction.damage(p, p.hp - target);
  }
}

function breakAll(): void {
  audio.unlock();
  for (const p of [...props.list]) {
    if (p.broken) continue;
    const t = p.body.translation();
    destruction.damage(p, 1e6, new THREE.Vector3(t.x, t.y - 0.6, t.z + 0.3));
  }
}

function shockwave(): void {
  audio.unlock();
  wave = { at: new THREE.Vector3(-7, 0.6, 1), r: 0, done: new Set() };
}

function reset(): void {
  wave = null;
  props.clear();
  destruction.clearDebris();
  props.populate(flat, LAYOUT);
}

const buttons: [string, string, () => void][] = [
  ['1', 'Damage (below 50%)', damageAll],
  ['2', 'Break all', breakAll],
  ['3', 'Shockwave (Eclipse)', shockwave],
  ['R', 'Reset', reset],
  ['S', 'Slow motion', () => (slow = !slow)],
];
const bar = document.getElementById('bar')!;
const els: HTMLButtonElement[] = [];
for (const [key, label, fn] of buttons) {
  const b = document.createElement('button');
  b.innerHTML = `<kbd>${key}</kbd>${label}`;
  b.onclick = () => {
    fn();
    sync();
  };
  bar.appendChild(b);
  els.push(b);
}
const sync = () => els[4]!.classList.toggle('on', slow);
window.addEventListener('keydown', (e) => {
  const i = buttons.findIndex(([k]) => k.toLowerCase() === e.key.toLowerCase());
  if (i >= 0) {
    buttons[i]![2]();
    sync();
  }
});

// Klikk (uten å dra) = kraftstøt der man klikker
const ray = new THREE.Raycaster();
let down: [number, number] | null = null;
renderer.domElement.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
  const o = ray.ray.origin;
  const d = ray.ray.direction;
  const hit = physics.world.castRay(new R.Ray(o, d), 100, true);
  const t = hit ? hit.timeOfImpact : d.y < 0 ? -o.y / d.y : 0;
  if (t > 0) blastAt(o.clone().addScaledVector(d, Math.max(0, t - 0.25)));
});

// --- Løkke ------------------------------------------------------------------------
const stats = document.getElementById('stats')!;
const STEP = 1 / 60;
let acc = 0;
let last = performance.now();
let frames = 0;
let fpsT = 0;
let fps = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const scale = slow ? 0.25 : 1;
  acc += dt * scale;
  while (acc >= STEP) {
    acc -= STEP;
    physics.step(STEP);
    destruction.fixedUpdate(STEP);
    if (wave) {
      wave.r += 14 * STEP;
      for (const p of [...props.list]) {
        if (p.broken || wave.done.has(p.body.handle)) continue;
        const t = p.body.translation();
        if (Math.hypot(t.x - wave.at.x, t.z - wave.at.z) <= wave.r) {
          wave.done.add(p.body.handle);
          destruction.damage(p, 1e6, wave.at, ECLIPSE_WAVE);
        }
      }
      if (wave.r > 20) wave = null;
    }
  }
  physics.sync(acc / STEP);
  props.syncBatches();
  dust.update(dt * scale);
  sparks.update(dt * scale);
  controls.update();
  audio.updateListener(camera);
  renderer.render(scene, camera);
  frames++;
  fpsT += dt;
  if (fpsT > 0.5) {
    fps = frames / fpsT;
    frames = 0;
    fpsT = 0;
  }
  const alive = props.list.filter((p) => !p.broken).length;
  stats.textContent = `fps        ${fps.toFixed(0)}\ndraw calls ${renderer.info.render.calls}\nprops      ${alive}\ndebris     ${destruction.debrisCount}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
  renderer.setSize(view.clientWidth, view.clientHeight);
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  dust.setViewportHeight(view.clientHeight, camera.fov);
  sparks.setViewportHeight(view.clientHeight, camera.fov);
});
dust.setViewportHeight(view.clientHeight, camera.fov);
sparks.setViewportHeight(view.clientHeight, camera.fov);
// Til skjermbilder (Playwright)
(window as unknown as { preview: object }).preview = { damageAll, breakAll, shockwave, reset, camera, controls };
