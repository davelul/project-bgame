/**
 * Forhåndsvisning av trylleformlene (åpnes med `npm run spells`): lærlingen
 * kaster mot en stein, med de samme kastebevegelsene, prosjektilene og
 * treffene som i spillet. Bare verden rundt er forenklet til en flat eng.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import type { MagicSounds } from '../audio/MagicSounds';
import type { FireSounds } from '../audio/FireSounds';
import { CutEffects } from '../magic/CutEffects';
import { CutMagic } from '../magic/CutMagic';
import { CUT } from '../magic/cutMath';
import { Fireball } from '../magic/Fireball';
import { FireCast } from '../magic/FireCast';
import { ForceBlast } from '../magic/ForceBlast';
import { PostFx } from '../render/PostFx';
import { Monsters } from '../enemies/Monsters';
import type { MonsterWorld } from '../enemies/Monster';
import { SPIDER_COLORS } from '../enemies/Spider';
import { TROLL_SKINS } from '../enemies/Troll';
import { Swarm, type SwarmWorld } from '../enemies/Swarm';
import type { SwarmSounds } from '../audio/SwarmSounds';
import { Particles } from '../fx/Particles';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { Apprentice } from '../player/apprentice/Apprentice';
import { THRUST_RELEASE } from '../player/apprentice/poses';
import { boulder } from '../world/painted/boulder';
import { createRng } from '../core/random';
import { paintUniforms, solidPaint } from '../world/painted/paint';
import { createPaintedSky } from './sky';

const view = document.getElementById('view')!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(view.clientWidth, view.clientHeight);
renderer.shadowMap.enabled = true;
renderer.localClippingEnabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
view.appendChild(renderer.domElement);

// Samme lys som i spillet (se render/Renderer.ts)
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#cde6f5', 50, 170);
const camera = new THREE.PerspectiveCamera(38, view.clientWidth / view.clientHeight, 0.05, 600);
const sunDirection = new THREE.Vector3(-0.72, 0.66, -0.2).normalize();
const hemi = new THREE.HemisphereLight('#c4ece6', '#4f8a68', 1.25);
const sun = new THREE.DirectionalLight('#ffe6bc', 2.6);
sun.position.copy(sunDirection).multiplyScalar(30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.012;
sun.shadow.radius = 2;
sun.target.position.set(0, 0, -5);
scene.add(hemi, sun, sun.target);
{
  const w = sunDirection.y * 0.5 + 0.5;
  const amb = new THREE.Color('#5d8a45').lerp(new THREE.Color('#d6ecff'), w).multiplyScalar(1.25);
  paintUniforms.uAmbRef.value = (amb.r + amb.g + amb.b) / 3;
  paintUniforms.uSunRef.value = 2.6;
}
const sky = createPaintedSky(sunDirection);
scene.add(sky);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), solidPaint('#6aa548', { shade: 0.55, wrap: 0.6 }));
ground.receiveShadow = true;
scene.add(ground);

// --- Verden: bakke og en stein å skyte på -------------------------------------------
const physics = await PhysicsWorld.create();
const R = physics.rapier;
physics.world.createCollider(R.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0));
const TARGET = new THREE.Vector3(0, 1.0, -10);
physics.world.createCollider(R.ColliderDesc.ball(1.15).setTranslation(TARGET.x, TARGET.y - 0.1, TARGET.z));
{
  const rock = new THREE.Mesh(boulder(createRng(4), 1.25, 0.86, 3), solidPaint('#8d8f86', { shade: 0.5, wrap: 0.5 }));
  rock.position.set(TARGET.x, 0.85, TARGET.z);
  rock.castShadow = rock.receiveShadow = true;
  scene.add(rock);
}
const self = physics.world.createCollider(R.ColliderDesc.ball(0.01).setTranslation(0, -50, 0));
physics.world.step();
const quiet = new Proxy({}, { get: () => () => {} }) as unknown as MagicSounds;

const who = new Apprentice();
scene.add(who.group);
const blast = new ForceBlast(physics, quiet, self);
scene.add(blast.group);
const fireball = new Fireball(physics, quiet as unknown as FireSounds, self);
const fireCast = new FireCast();
scene.add(fireball.group, fireCast.group);
// Dimensjonskuttet: øyet er der kameraet står i spillet (bak magikeren)
const cutFx = new CutEffects(() => 0);
const cutMagic = new CutMagic();
scene.add(cutFx.group);
const CUT_EYE = new THREE.Vector3(0.9, 2.5, 4.6);
// Monstre å kløyve: de står stille og venter (ingen å jage)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const q = quiet as any;
const monsters = new Monsters(physics, q, q, q, q, q, q, () => true);
monsters.autoSpawn = false;
const goo = new Particles(1500, false);
const swarm = new Swarm(quiet as unknown as SwarmSounds, goo);
scene.add(monsters.group, swarm.group, goo.points);
const HOME = new THREE.Vector3();
const nothing = () => {};
const monsterWorld: MonsterWorld = { physics, rng: Math.random, player: HOME, playerAlive: false, groundAt: () => 0, burningAt: () => false, hurtPlayer: nothing, slowPlayer: nothing, knockPlayer: nothing, playerMaxHp: 100, grabPlayer: () => false, hurtHeld: nothing, holdAt: nothing, releasePlayer: nothing, goo, dust: goo, shake: nothing };
const swarmWorld: SwarmWorld = { player: HOME, playerAlive: false, groundAt: () => 0, blockedAt: () => false, burningAt: () => false, hurtPlayer: nothing, shield: null };
function populate(): void {
  monsters.clear();
  swarm.clear();
  const rng = Math.random;
  monsters.spawnTroll(TROLL_SKINS[0]!, new THREE.Vector3(-4.5, 0.1, -13), rng);
  monsters.spawnSpider(SPIDER_COLORS[0]!, new THREE.Vector3(3.2, 0.1, -8.5), rng);
  monsters.spawnSpider(SPIDER_COLORS[2 % SPIDER_COLORS.length]!, new THREE.Vector3(5.5, 0.1, -12), rng);
  monsters.spawnSlime(2, '#6fd36a', new THREE.Vector3(-2.2, 0.1, -7), rng);
  monsters.spawnSlime(1, '#58c7e8', new THREE.Vector3(1.4, 0.1, -6), rng);
  monsters.spawnSlime(2, '#f28fd0', new THREE.Vector3(7.5, 0.1, -16), rng);
  const kinds = ['slimeling', 'spiderling', 'beetle'] as const;
  for (let i = 0; i < 36; i++) swarm.spawn(kinds[i % 3]!, -9 + Math.random() * 18, 0, -5 - Math.random() * 14);
}
const CUTS: Record<string, [from: [number, number, number], to: [number, number, number]]> = {
  cutSide: [[-9, 2.0, -12], [9, 1.3, -12]],
  cutDiagonal: [[-7, 7, -12], [6, -1.5, -12]],
  cutDown: [[0.4, 9, -12], [-0.3, -3, -12]],
};
const cutA = new THREE.Vector3();
const cutB = new THREE.Vector3();
const cutTo = new THREE.Vector3();
/** Hvor lenge knappen har vært holdt i kuttet (s), eller −1. */
let cutHeld = -1;

// --- Regissøren ---------------------------------------------------------------------
type Spell = 'force' | 'fire' | 'fizzle' | 'cutSide' | 'cutDiagonal' | 'cutDown';
let spell: Spell = 'force';
let running = false;
let again = 0.6;
let release = -1;
/** Ildkula: hvor lenge knappen har vært holdt (s), eller −1 når den ikke holdes. */
let held = -1;
/** Sikter han i bakken foran steinen (for å vise svimerket)? */
let atGround = false;
const aimPoint = () => (atGround ? aim.set(0, 0, -6.5) : aim.copy(TARGET).setY(1.25));
const tip = new THREE.Vector3();
const palm = new THREE.Vector3();
const aim = new THREE.Vector3();
function castForce(): void {
  who.cast('thrust');
  release = THRUST_RELEASE;
}
function direct(dt: number, real: number): void {
  again -= dt;
  if (spell === 'force' && again <= 0) {
    castForce();
    again = 1.4;
  }
  if (release >= 0) {
    release -= dt;
    if (release < 0) {
      who.group.updateMatrixWorld(true);
      who.tipWorld(tip);
      blast.fire(tip, aimPoint(), true);
    }
  }
  // Ildkula: knappen holdes til flammen er under kontroll (og litt til), eller slippes for tidlig
  if ((spell === 'fire' || spell === 'fizzle') && again <= 0 && !fireCast.busy) {
    fireCast.begin();
    who.cast('charge');
    held = 0;
    again = spell === 'fire' ? 3.4 : 2.2;
  }
  if (held >= 0) {
    held += dt;
    who.castLevel = fireCast.level;
    if (held >= (spell === 'fire' ? 1.35 : 0.42) || (spell !== 'fire' && spell !== 'fizzle')) {
      held = -1;
      if (fireCast.ready) {
        fireCast.release();
        who.cast('fire');
      } else {
        fireCast.fizzle();
        who.stopCast();
      }
    }
  }
  // Dimensjonskuttet: siktet sveipes fra A til B mens knappen holdes, og slippes
  const stroke = CUTS[spell];
  if (stroke && again <= 0 && cutMagic.phase === 'idle' && !cutFx.busy) {
    cutMagic.begin();
    populate();
    who.castLevel = 0;
    who.cast('cutAim');
    cutHeld = 0;
    again = 0.9;
  }
  if (cutHeld >= 0 && stroke) {
    cutHeld += real;
    const k = Math.min(1, cutHeld / 0.5);
    cutA.set(...stroke[0]).sub(CUT_EYE).normalize();
    cutTo.set(...stroke[1]).sub(CUT_EYE).normalize();
    cutB.copy(cutA).lerp(cutTo, k * k * (3 - 2 * k)).normalize();
    if (k > 0.05) who.castLevel = Math.atan2(cutB.y - cutA.y, cutB.x - cutA.x) - Math.PI;
    if (cutHeld >= 0.68) {
      cutHeld = -1;
      cutMagic.release();
      who.cast('cleave');
    }
  } else if (cutHeld >= 0) {
    cutHeld = -1;
    cutMagic.cancel();
    who.stopCast();
  }
  if (cutMagic.tick(real) === 'impact') {
    monsters.cleave(CUT_EYE, cutA, cutB, CUT.reach, CUT.core, CUT.aoe, CUT.bossShare);
    swarm.cleave(CUT_EYE, cutA, cutB, CUT.reach, CUT.aoe);
    cutFx.detonate(CUT_EYE, cutA, cutB, CUT.reach, 7.5);
  }
  cutFx.update(dt);
  cutMagic.update(real, true, false, false);
  who.setLoop(running ? 'run' : 'idle');
}
/** Etter at figuren er flyttet: flammen følger hånden, og ildkula skytes når den er på staven. */
function fireStep(dt: number): void {
  who.group.updateMatrixWorld(true);
  who.model.joints.handL.getWorldPosition(palm);
  palm.y += 0.07;
  who.tipWorld(tip);
  if (fireCast.update(dt, palm, tip)) fireball.fire(tip, aimPoint());
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.6;
controls.maxDistance = 40;
controls.maxPolarAngle = Math.PI * 0.52;
type Cam = 'behind' | 'side' | 'close' | 'impact' | 'front';
const CAMS: Record<Cam, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  behind: { label: 'Behind (in game)', pos: [0.9, 2.5, 4.6], target: [0, 1.5, -4] },
  side: { label: 'Side', pos: [-12, 2.6, -4.8], target: [0, 1.2, -4.9] },
  close: { label: 'Wizard close', pos: [-2.3, 1.6, -1.5], target: [0, 1.2, -0.3] },
  front: { label: 'Front', pos: [-1.6, 1.5, -3.6], target: [0, 1.15, 0] },
  impact: { label: 'Impact', pos: [-4.2, 2.2, -6.6], target: [0, 1.0, -9.6] },
};
let cam: Cam = 'side';
function setCam(c: Cam): void {
  cam = c;
  camera.position.set(...CAMS[c].pos);
  controls.target.set(...CAMS[c].target);
  controls.update();
}
setCam('side');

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
const choose = (name: Spell) => {
  spell = name;
  again = 0.3;
  // Kuttet ses derfra du står i spillet
  if (name in CUTS && cam !== 'behind') setCam('behind');
  if (!(name in CUTS)) {
    monsters.clear();
    swarm.clear();
  }
  refresh();
};
const KEYS: [string, Spell, string][] = [
  ['1', 'force', 'Force Blast'],
  ['2', 'fire', 'Fireball'],
  ['3', 'fizzle', 'Fireball: let go too early'],
  ['4', 'cutSide', 'Cut: sideways'],
  ['5', 'cutDiagonal', 'Cut: diagonal'],
  ['6', 'cutDown', 'Cut: overhead'],
];
for (const [key, name, label] of KEYS) {
  const b = button('', () => spell === name, () => choose(name));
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
  button('Cast while running', () => running, () => (running = !running)),
  button('Aim at the ground', () => atGround, () => (atGround = !atGround)),
);
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'Drag to look around, scroll to zoom, right-drag to move. The spell is cast again by itself.';
panel.append(hint);
const params = new URLSearchParams(location.search);
if (params.get('ui') === '0') panel.style.display = bar.style.display = 'none';
refresh();

window.addEventListener('resize', () => {
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight);
});

let fixed = 0;
function step(real: number): void {
  // Verden går sakte mens kuttet henger
  const dt = real * cutMagic.timeScale;
  paintUniforms.uTime.value += dt;
  (sky.material as THREE.ShaderMaterial).uniforms.uTime!.value += dt;
  direct(dt, real);
  who.update(dt);
  fireStep(dt);
  fixed += dt;
  while (fixed >= 1 / 60) {
    fixed -= 1 / 60;
    blast.fixedUpdate(1 / 60);
    fireball.fixedUpdate(1 / 60);
    monsters.fixedUpdate(1 / 60, monsterWorld);
    physics.step(1 / 60);
  }
  physics.sync(fixed * 60);
  monsters.update(dt, camera);
  swarm.update(dt, swarmWorld);
  goo.update(dt);
  goo.setViewportHeight(view.clientHeight, camera.fov);
  blast.update(dt, fixed * 60);
  fireball.update(dt, fixed * 60);
}

const post = new PostFx(renderer);
const SUN = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
const clock = new THREE.Clock();
let frames = 0;
let acc = 0;
let auto = true;
function frame(): void {
  const real = Math.min(clock.getDelta(), 0.1);
  if (auto && !paused) step(real * (slow ? 0.2 : 1));
  controls.update();
  camera.updateMatrixWorld();
  if (cutMagic.visible && post.rift.aim(camera, CUT_EYE, cutA, cutB)) cutMagic.apply(post.rift);
  else post.rift.on = false;
  post.render(scene, camera, SUN);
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
  camera, controls, scene, renderer, who, ready: true,
  setCam: (c: Cam | [number, number, number, number, number, number]) => {
    if (typeof c === 'string') return setCam(c);
    camera.position.set(c[0], c[1], c[2]);
    controls.target.set(c[3], c[4], c[5]);
    controls.update();
  },
  manual: () => (auto = false),
  play: (name: Spell) => {
    choose(name);
    again = 0;
  },
  run: (on: boolean) => (running = on),
  ground: (on: boolean) => (atGround = on),
  advance: (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 120) step(1 / 120);
  },
};
