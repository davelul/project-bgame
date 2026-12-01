/**
 * Forhåndsvisning av The Troll (åpnes med `npm run trollboss`): utseendet,
 * alle angrepene, fase to som steinkjempe, og døden. Det er det samme trollet
 * som i spillet, med de samme reglene og tidene; bare verden rundt er
 * forenklet til en flat eng, og trollmannslærlingen står der som mål og for
 * størrelsen.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import type { TrollBossSounds } from '../audio/TrollBossSounds';
import { createRng, range } from '../core/random';
import type { MonsterWorld } from '../enemies/Monster';
import { buildTooth, TrollBoss, type TrollForce } from '../enemies/TrollBoss';
import { TrollHazards } from '../enemies/TrollHazards';
import { Particles } from '../fx/Particles';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { Apprentice } from '../player/apprentice/Apprentice';
import { paintUniforms, solidPaint } from '../world/painted/paint';
import { createPaintedSky } from './sky';

const view = document.getElementById('view')!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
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
scene.fog = new THREE.Fog('#cde6f5', 60, 190);
const camera = new THREE.PerspectiveCamera(38, view.clientWidth / view.clientHeight, 0.05, 600);
const sunDirection = new THREE.Vector3(-0.72, 0.66, -0.2).normalize();
const hemi = new THREE.HemisphereLight('#c4ece6', '#4f8a68', 1.25);
const sun = new THREE.DirectionalLight('#ffe6bc', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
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
const sky = createPaintedSky(sunDirection);
scene.add(sky);

// --- Bakken: en flat eng som følger med edderkoppen ----------------------------------
const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), solidPaint('#6aa548', { shade: 0.55, wrap: 0.6 }));
ground.receiveShadow = true;
scene.add(ground);
const AREA = 70;
const TUFTS = 9000;
const tuftGeo = new THREE.BufferGeometry();
{
  const v: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + i;
    const lean = 0.05 + (i % 3) * 0.03;
    const h = 0.1 + (i % 2) * 0.05;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    v.push(cx * 0.02 - cz * 0.012, 0, cz * 0.02 + cx * 0.012, cx * 0.02 + cz * 0.012, 0, cz * 0.02 - cx * 0.012, cx * (0.02 + lean), h, cz * (0.02 + lean));
  }
  tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  tuftGeo.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
}
const tufts = new THREE.InstancedMesh(tuftGeo, solidPaint('#ffffff', { shade: 0.6, wrap: 0.8 }, { side: THREE.DoubleSide }), TUFTS);
const tuftAt: { x: number; z: number; s: number; r: number; flower: boolean }[] = [];
{
  const rng = createRng(12);
  const greens = ['#4f9440', '#5fa546', '#7dba50', '#3f8440'];
  const flowers = ['#ffffff', '#ffe58a', '#ffb7d9', '#cfe4ff'];
  const col = new THREE.Color();
  for (let i = 0; i < TUFTS; i++) {
    const flower = rng() < 0.05;
    tuftAt.push({ x: range(rng, 0, AREA), z: range(rng, 0, AREA), s: flower ? range(rng, 1, 1.6) : range(rng, 1.2, 3), r: rng() * 6.28, flower });
    tufts.setColorAt(i, col.set(flower ? flowers[Math.floor(rng() * 4)]! : greens[Math.floor(rng() * 4)]!));
  }
  tufts.receiveShadow = true;
  tufts.frustumCulled = false;
  scene.add(tufts);
}
const tm = new THREE.Matrix4();
const tq = new THREE.Quaternion();
const te = new THREE.Euler();
const tv = new THREE.Vector3();
const ts = new THREE.Vector3();
const wrapNear = (v: number, c: number) => c + ((((v - c + AREA / 2) % AREA) + AREA) % AREA) - AREA / 2;
function placeTufts(cx: number, cz: number): void {
  for (let i = 0; i < TUFTS; i++) {
    const t = tuftAt[i]!;
    const x = wrapNear(t.x, cx);
    const z = wrapNear(t.z, cz);
    // Krymper mot kanten, så de ikke popper inn og ut
    const edge = Math.min(1, (AREA / 2 - Math.max(Math.abs(x - cx), Math.abs(z - cz))) / 3);
    tq.setFromEuler(te.set(0, t.r, 0));
    tm.compose(tv.set(x, 0, z), tq, ts.set(t.s, t.s * edge * (t.flower ? 0.45 : 1), t.s));
    tufts.setMatrixAt(i, tm);
  }
  tufts.instanceMatrix.needsUpdate = true;
}

// --- Verden rundt edderkoppen ----------------------------------------------------
const physics = await PhysicsWorld.create();
const goo = new Particles(1500, false);
const dust = new Particles(1400, false);
scene.add(goo.points, dust.points);
const sizeParticles = () => {
  goo.setViewportHeight(view.clientHeight * renderer.getPixelRatio(), camera.fov);
  dust.setViewportHeight(view.clientHeight * renderer.getPixelRatio(), camera.fov);
};
sizeParticles();
const quiet = new Proxy({}, { get: () => () => {} }) as unknown as TrollBossSounds;
const hazards = new TrollHazards(quiet);
scene.add(hazards.group);
const rng = createRng(5);

// Trollmannen: står foran henne og løper unna når han blir truffet
const who = new Apprentice();
scene.add(who.group);
const player = new THREE.Vector3(0, 0, 14);
const goal = new THREE.Vector3(0, 0, 14);
/** Holder trollet ham i neven? Og farten oppover etter et kast. */
let held = false;
let fall = 0;
let showWizard = true;
let shake = 0;
const world: MonsterWorld = {
  physics,
  rng,
  player,
  playerAlive: true,
  groundAt: () => 0,
  burningAt: () => false,
  hurtPlayer: () => {},
  slowPlayer: () => {},
  knockPlayer: (x, z) => {
    const n = Math.hypot(x, z) || 1;
    goal.set(player.x + (x / n) * 5, 0, player.z + (z / n) * 5);
  },
  playerMaxHp: 100,
  grabPlayer: (_by, at) => {
    held = true;
    player.set(at.x, at.y, at.z);
    return true;
  },
  hurtHeld: () => {},
  holdAt: (at) => {
    player.set(at.x, at.y, at.z);
  },
  releasePlayer: (at, kx, kz, up = 0) => {
    held = false;
    player.set(at.x, at.y, at.z);
    fall = up;
    goal.set(at.x + kx * 0.9, 0, at.z + kz * 0.9);
  },
  goo,
  dust,
  shake: (amount) => (shake = Math.max(shake, amount)),
};

let boss: TrollBoss | null = null;
const trophy = buildTooth();
trophy.visible = false;
scene.add(trophy);
function reset(): void {
  if (boss) {
    scene.remove(boss.root, boss.fx);
    physics.unlink(boss.body);
    physics.world.removeRigidBody(boss.body);
    boss.dispose();
  }
  hazards.clear();
  trophy.visible = false;
  held = false;
  const b = new TrollBoss(physics, new THREE.Vector3(0, 0, 0), 1000, hazards, quiet, rng);
  b.auto = false;
  b.boss = true;
  b.groundFn = () => 0;
  b.summonedAlive = () => 0;
  scene.add(b.root, b.fx);
  boss = b;
  player.set(0, 0, 14);
  goal.copy(player);
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 2;
controls.maxDistance = 120;
controls.maxPolarAngle = Math.PI * 0.52;

type Cam = 'front' | 'face' | 'side' | 'back' | 'top' | 'wide';
const CAMS: Record<Cam, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  front: { label: 'Front', pos: [8, 6, 22], target: [0, 4, 0] },
  face: { label: 'Face', pos: [2.2, 5.6, 9], target: [0, 5.2, 1.4] },
  side: { label: 'Side', pos: [24, 5, 1], target: [0, 4, 1] },
  back: { label: 'Back', pos: [-8, 9, -18], target: [0, 4.5, -1] },
  top: { label: 'Game view', pos: [0, 15, 32], target: [0, 2.5, 3] },
  wide: { label: 'Wide', pos: [22, 17, 46], target: [0, 2, 6] },
};
let cam: Cam = 'front';
const focus = new THREE.Vector3();
function setCam(c: Cam): void {
  cam = c;
  // Kameraene står i forhold til dit han ser
  const yaw = boss?.facing ?? 0;
  camera.position.set(...CAMS[c].pos).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(focus);
  controls.target.set(...CAMS[c].target).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(focus);
  controls.update();
}

// --- Knapper ---------------------------------------------------------------------
const panel = document.getElementById('panel')!;
const bar = document.getElementById('bar')!;
const stats = document.createElement('div');
stats.id = 'stats';
let slow = false;
let paused = false;
const buttons: { b: HTMLButtonElement; on: () => boolean }[] = [];
function button(label: string, on: () => boolean, click: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', () => {
    click();
    refresh();
  });
  buttons.push({ b, on });
  return b;
}
function refresh(): void {
  for (const { b, on } of buttons) b.classList.toggle('on', on());
}
function section(title: string, ...bs: HTMLButtonElement[]): void {
  const h = document.createElement('h4');
  h.textContent = title;
  const r = document.createElement('div');
  r.className = 'row';
  r.append(...bs);
  panel.append(h, r);
}

type Action = 'idle' | 'walk' | 'slam' | 'swipe' | 'stomp' | 'grab' | 'boulder' | 'tree' | 'roar' | 'rage' | 'die' | 'reset';
let chosen: Action = 'idle';
/** Gjentar det valgte angrepet etter en liten pause. */
let again = 0;
/** Stiller trollmannen der angrepet trenger ham: rett foran for slagene, lenger unna for kastene. */
function stand(angle: number, dist: number): void {
  if (!boss || held) return;
  const c = boss.centre();
  const a = boss.facing + angle;
  player.set(c.x + Math.sin(a) * dist, 0, c.z + Math.cos(a) * dist);
  goal.copy(player);
}
function act(name: Action): void {
  if (name === 'reset') {
    reset();
    return;
  }
  if (!boss || name === 'idle' || name === 'walk') return;
  if (name === 'die') {
    boss.damage(1e9);
    return;
  }
  if (name === 'slam') stand(0, 5.4);
  else if (name === 'swipe') stand(0.3, 6);
  else if (name === 'stomp') stand(0, 12);
  else if (name === 'grab') stand(0, 4.2);
  else if (name === 'boulder' || name === 'tree') stand(0, 22);
  else if (name === 'roar') stand(0, 14);
  boss.force(name as TrollForce, world);
}
const choose = (name: Action) => {
  if (name === 'reset' || name === 'rage' || name === 'die') act(name);
  else {
    chosen = name;
    again = 0;
    act(name);
  }
  if (name === 'reset') chosen = 'idle';
  refresh();
};
const KEYS: [string, Action, string][] = [
  ['1', 'idle', 'Idle'],
  ['2', 'walk', 'Walk'],
  ['3', 'slam', 'Club slam'],
  ['4', 'swipe', 'Club sweep'],
  ['5', 'stomp', 'Stomp'],
  ['6', 'grab', 'Grab & throw'],
  ['7', 'boulder', 'Boulder'],
  ['8', 'tree', 'Thrown pine'],
  ['9', 'roar', 'Roar'],
  ['+', 'rage', 'Phase 2: stone giant'],
  ['-', 'die', 'Death'],
  ['0', 'reset', 'Reset'],
];
for (const [key, name, label] of KEYS) {
  const b = button('', () => (name === 'rage' ? !!boss?.raging : chosen === name), () => choose(name));
  const k = document.createElement('kbd');
  k.textContent = key;
  b.append(k, label);
  bar.append(b);
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const hit = KEYS.find(([key]) => key === e.key);
  if (hit) choose(hit[1]);
});
section('Camera', ...(Object.keys(CAMS) as Cam[]).map((c) => button(CAMS[c].label, () => cam === c, () => setCam(c))));
section(
  'Playback',
  button('Slow motion', () => slow, () => (slow = !slow)),
  button('Pause', () => paused, () => (paused = !paused)),
  button('Wizard', () => showWizard, () => (showWizard = !showWizard)),
);
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'Drag to look around, scroll to zoom. The chosen attack repeats by itself. Walk makes the wizard run in a circle so he follows. After death the tooth trophy rises; Reset brings him back.';
panel.append(hint);
const params = new URLSearchParams(location.search);
if (params.get('ui') === '0') panel.style.display = bar.style.display = 'none';

window.addEventListener('resize', () => {
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight);
  sizeParticles();
});

reset();
setCam('front');
refresh();

const STEP = 1 / 60;
let carry = 0;
let orbit = 0;
const move = new THREE.Vector3();
const vel = new THREE.Vector3();
const last = new THREE.Vector3();
function step(dt: number): void {
  paintUniforms.uTime.value += dt;
  (sky.material as THREE.ShaderMaterial).uniforms.uTime!.value += dt;
  const b = boss!;

  // Reglene går i faste steg, som i spillet
  carry += dt;
  while (carry >= STEP - 1e-9) {
    carry -= STEP;
    b.fixedUpdate(STEP, world);
    hazards.step(STEP, world);
    physics.step(STEP);
  }
  physics.sync(carry / STEP);

  // Gjentar angrepet når han er ledig igjen
  const free = b.idle;
  if (free && chosen !== 'idle' && chosen !== 'walk') {
    again += dt;
    if (again > (chosen === 'boulder' || chosen === 'tree' ? 3 : chosen === 'roar' ? 2.5 : 1.6)) {
      again = 0;
      act(chosen);
    }
  } else again = 0;

  // Trollmannen: løper i ring når han skal gå, ellers står han der angrepet trenger ham
  const c = b.centre();
  if (chosen === 'walk' && !b.dead) {
    orbit += dt * 0.3;
    goal.set(c.x + Math.sin(orbit) * 22, 0, c.z + Math.cos(orbit) * 22);
  } else if (free && chosen === 'idle') {
    const gd = Math.hypot(goal.x - c.x, goal.z - c.z);
    if (gd < 11 || gd > 18) {
      const a = Math.atan2(player.x - c.x, player.z - c.z);
      goal.set(c.x + Math.sin(a) * 14, 0, c.z + Math.cos(a) * 14);
    }
  }
  last.copy(player);
  move.copy(goal).sub(player).setY(0);
  const d = move.length();
  if (held) goal.copy(player).setY(0);
  else {
    if (d > 0.05) player.addScaledVector(move, Math.min(1, ((player.y > 0.05 ? 13 : 6.5) * dt) / d));
    // Faller ned igjen etter et kast
    fall -= 22 * dt;
    player.y = Math.max(0, player.y + fall * dt);
    if (player.y <= 0) fall = 0;
  }
  vel.copy(player).sub(last).divideScalar(Math.max(dt, 1e-4));
  who.group.visible = showWizard;
  who.group.position.copy(player);
  const speed = Math.hypot(vel.x, vel.z);
  if (speed > 0.5) who.group.rotation.y = Math.atan2(-vel.x, -vel.z);
  else who.group.rotation.y = Math.atan2(-(c.x - player.x), -(c.z - player.z));
  who.setLoop(speed > 0.5 ? 'run' : 'idle');
  who.update(dt);

  b.update(dt, camera);
  goo.update(dt);
  dust.update(dt);
  shake *= Math.exp(-5 * dt);

  // Troféet stiger opp av steinhaugen
  if (b.dead && b.deadT > 4.2) {
    trophy.visible = true;
    const k = Math.min(1, (b.deadT - 4.2) / 1.2);
    trophy.position.set(c.x, 1.2 + 2.2 * (1 - (1 - k) ** 3) + Math.sin(b.deadT * 1.6) * 0.08, c.z);
    trophy.scale.setScalar(1.5 * Math.min(1, k * 2));
    trophy.rotation.y = b.deadT * 0.8;
  }

  // Kameraet, sola og gresset følger ham bortover enga
  move.set(c.x, 0, c.z).sub(focus).multiplyScalar(Math.min(1, dt * 3));
  focus.add(move);
  camera.position.add(move);
  controls.target.add(move);
  sun.position.copy(sunDirection).multiplyScalar(40).add(focus);
  sun.target.position.copy(focus);
  sky.position.set(focus.x, 0, focus.z);
  ground.position.set(focus.x, 0, focus.z);
  placeTufts(focus.x, focus.z);
}

const clock = new THREE.Clock();
const shakeOff = new THREE.Vector3();
let frames = 0;
let acc = 0;
let auto = true;
function frame(): void {
  const real = Math.min(clock.getDelta(), 0.1);
  if (auto && !paused) step(real * (slow ? 0.25 : 1));
  camera.position.sub(shakeOff);
  controls.update();
  shakeOff.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(shake * 0.5);
  camera.position.add(shakeOff);
  renderer.render(scene, camera);
  frames++;
  acc += real;
  if (acc >= 0.5) {
    const info = renderer.info.render;
    stats.textContent = `${Math.round(frames / acc)} fps\n${(info.triangles / 1000).toFixed(0)}k triangles · ${info.calls} draw calls`;
    frames = 0;
    acc = 0;
  }
  requestAnimationFrame(frame);
}
step(1 / 60);
frame();

/** For skjermbilder: styr tiden selv. */
(window as unknown as { __preview: unknown }).__preview = {
  camera, controls, scene, renderer, setCam, ready: true,
  boss: () => boss,
  manual: () => (auto = false),
  play: (name: Action) => choose(name),
  /** Venter til han er ledig igjen. */
  settle: () => {
    chosen = 'idle';
    for (let i = 0; i < 600 && !boss!.idle; i++) step(1 / 60);
  },
  advance: (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60);
  },
};
