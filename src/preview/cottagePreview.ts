/**
 * Forhåndsvisning av hyttene (åpnes med `npm run cottage`): trollmannshytta
 * og den lille skogshytta slik de bygges i spillet, med de samme delene,
 * den samme fysikken og den samme knusingen. Bare bakken rundt er
 * forenklet til en flat eng.
 *
 * Knappene: kameravinkler, tid på døgnet, snitt (se inn uten tak og
 * forvegg), åpne dørene, og en ildkule som sprenger hytta i biter.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import type { BreakSounds } from '../audio/BreakSounds';
import type { MagicSounds } from '../audio/MagicSounds';
import { createRng, range } from '../core/random';
import { Particles } from '../fx/Particles';
import { FIRE_EXPLOSION, METEOR_EXPLOSION } from '../magic/blast';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { Apprentice } from '../player/apprentice/Apprentice';
import { Buildings } from '../world/buildings/Buildings';
import { Destruction } from '../world/destruction/Destruction';
import type { BuildingSite } from '../world/layout';
import { paintUniforms, solidPaint } from '../world/painted/paint';
import { Props } from '../world/Props';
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
const sunDirection = new THREE.Vector3(-0.62, 0.6, 0.5).normalize();
const hemi = new THREE.HemisphereLight('#c4ece6', '#4f8a68', 1.25);
const sun = new THREE.DirectionalLight('#ffe6bc', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 2;
scene.add(hemi, sun, sun.target);
let sky = createPaintedSky(sunDirection);
scene.add(sky);

// --- Bakken: en eng med gresstuster og blomster ------------------------------------------
const groundMat = solidPaint('#6aa548', { shade: 0.55, wrap: 0.6 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), groundMat);
ground.receiveShadow = true;
scene.add(ground);
{
  const TUFTS = 14000;
  const v: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + i;
    const lean = 0.05 + (i % 3) * 0.03;
    const h = 0.1 + (i % 2) * 0.05;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    v.push(cx * 0.02 - cz * 0.012, 0, cz * 0.02 + cx * 0.012, cx * 0.02 + cz * 0.012, 0, cz * 0.02 - cx * 0.012, cx * (0.02 + lean), h, cz * (0.02 + lean));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const tufts = new THREE.InstancedMesh(geo, solidPaint('#ffffff', { shade: 0.6, wrap: 0.8 }, { side: THREE.DoubleSide }), TUFTS);
  const rng = createRng(12);
  const greens = ['#4f9440', '#5fa546', '#7dba50', '#3f8440'];
  const flowers = ['#ffffff', '#ffe58a', '#ffb7d9', '#cfe4ff'];
  const col = new THREE.Color();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  let n = 0;
  while (n < TUFTS) {
    const x = range(rng, -24, 24);
    const z = range(rng, -22, 18);
    // Ikke inne i hyttene
    if (Math.abs(x) < 3.4 && z > -8.6 && z < -3.4) continue;
    if (Math.hypot(x - 8.5, z + 3.5) < 2.6) continue;
    const flower = rng() < 0.05;
    const s = flower ? range(rng, 1, 1.6) : range(rng, 1.2, 3);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng() * 6.28);
    m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s * (flower ? 0.45 : 1), s));
    tufts.setMatrixAt(n, m);
    tufts.setColorAt(n, col.set(flower ? flowers[Math.floor(rng() * 4)]! : greens[Math.floor(rng() * 4)]!));
    n++;
  }
  tufts.receiveShadow = true;
  scene.add(tufts);
}

// --- Verden: fysikk, tingene og hyttene ---------------------------------------------------
const physics = await PhysicsWorld.create();
{
  const R = physics.rapier;
  const body = physics.world.createRigidBody(R.RigidBodyDesc.fixed());
  physics.world.createCollider(R.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0), body);
}
const flat = { heightAt: () => 0 };
const props = new Props(physics, flat, false);
scene.add(props.group);
const flames = new Particles(3000, true);
const smoke = new Particles(1500, false);
const dust = new Particles(2000, false);
scene.add(flames.points, smoke.points, dust.points);
const sizeParticles = () => {
  for (const p of [flames, smoke, dust]) p.setViewportHeight(view.clientHeight * renderer.getPixelRatio(), camera.fov);
};
sizeParticles();
const SITES: BuildingSite[] = [
  { type: 'cottage', x: 0, z: -6, width: 6, depth: 4.6 },
  { type: 'hut', x: 8.5, z: -3.5, width: 4.2, depth: 3.6 },
];
const buildings = new Buildings(props, flat, flames, smoke, SITES);
scene.add(buildings.group);
const quiet = new Proxy({}, { get: () => () => {} });
const destruction = new Destruction(physics, props, dust, quiet as BreakSounds, quiet as MagicSounds);
scene.add(destruction.group);
for (const b of buildings.list) for (const p of b.parts.values()) if (p.body.isDynamic()) destruction.protect(p.body, 3);

// Trollmannslærlingen står ved trappa, for størrelsen
const who = new Apprentice();
who.group.position.set(-1.6, 0, -1.6);
who.group.rotation.y = 0.5;
scene.add(who.group);

// --- Kamera ---------------------------------------------------------------------------
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;
type View = 'front' | 'corner' | 'back' | 'hut' | 'inside' | 'roof' | 'both';
const VIEWS: Record<View, { pos: [number, number, number]; target: [number, number, number] }> = {
  front: { pos: [2.2, 2.6, 6.8], target: [0.2, 2.2, -6] },
  corner: { pos: [-8.5, 3.4, 3.2], target: [0, 2, -6] },
  back: { pos: [6.5, 3.6, -16.5], target: [0, 2.2, -6] },
  hut: { pos: [7.2, 2.1, 3.4], target: [8.4, 1.4, -3.4] },
  inside: { pos: [3.6, 6.4, 0.2], target: [-0.3, 0.6, -6.2] },
  roof: { pos: [-5.5, 7.5, -1.2], target: [-1, 4.4, -6] },
  both: { pos: [-3.5, 4.5, 12], target: [3.5, 1.5, -4.5] },
};
function setCam(v: View): void {
  camera.position.set(...VIEWS[v].pos);
  controls.target.set(...VIEWS[v].target);
  controls.update();
  cutaway(v === 'inside');
}

// --- Tid på døgnet --------------------------------------------------------------------
type Time = 'day' | 'evening' | 'dusk';
const TIMES: Record<Time, { dir: [number, number, number]; sun: string; sunI: number; sky: string; ground: string; hemiI: number; fog: string; exposure: number; glow: number }> = {
  day: { dir: [-0.62, 0.6, 0.5], sun: '#ffe6bc', sunI: 2.6, sky: '#c4ece6', ground: '#4f8a68', hemiI: 1.25, fog: '#cde6f5', exposure: 1.05, glow: 0.5 },
  evening: { dir: [-0.75, 0.25, 0.6], sun: '#ffb46a', sunI: 2.4, sky: '#f2c9a4', ground: '#5a6a48', hemiI: 0.95, fog: '#f0c9a0', exposure: 1.0, glow: 1.2 },
  dusk: { dir: [-0.8, 0.1, 0.55], sun: '#ff8a5a', sunI: 0.9, sky: '#7d86b8', ground: '#2e3a3a', hemiI: 0.6, fog: '#6c6f96', exposure: 1.15, glow: 1.9 },
};
function setTime(t: Time): void {
  const o = TIMES[t];
  sunDirection.set(...o.dir).normalize();
  sun.color.set(o.sun);
  sun.intensity = o.sunI;
  hemi.color.set(o.sky);
  hemi.groundColor.set(o.ground);
  hemi.intensity = o.hemiI;
  (scene.fog as THREE.Fog).color.set(o.fog);
  renderer.toneMappingExposure = o.exposure;
  scene.remove(sky);
  sky = createPaintedSky(sunDirection);
  sky.visible = t === 'day';
  scene.add(sky);
  sun.position.copy(sunDirection).multiplyScalar(40).add(new THREE.Vector3(2, 0, -5));
  sun.target.position.set(2, 0, -5);
  const w = sunDirection.y * 0.5 + 0.5;
  const amb = new THREE.Color(o.ground).lerp(new THREE.Color(o.sky), w).multiplyScalar(o.hemiI);
  paintUniforms.uAmbRef.value = (amb.r + amb.g + amb.b) / 3;
  paintUniforms.uSunRef.value = Math.max(1, o.sunI);
  buildings.setGlow(o.glow);
  scene.background = new THREE.Color(o.fog);
}

// --- Snitt: skjul tak, gavler og forvegg så du ser inn ----------------------------------------
let cut = false;
function cutaway(on: boolean): void {
  cut = on;
  const b = buildings.list[0]!;
  for (const [id, p] of b.parts) {
    const hide = on && (id.startsWith('roof') || id.startsWith('front') || id === 'chimney' || id === 'gableL' || id === 'gableR' || id === 'beams' || id === 'door' || id === 'porchLamp');
    if (!p.broken) p.object.visible = !hide;
  }
}

// --- Knapper ----------------------------------------------------------------------------
const panel = document.getElementById('panel')!;
const bar = document.getElementById('bar')!;
function group(title: string, buttons: [string, () => void, boolean?][]): HTMLButtonElement[] {
  const h = document.createElement('h4');
  h.textContent = title;
  const r = document.createElement('div');
  r.className = 'row';
  const out: HTMLButtonElement[] = [];
  for (const [label, fn, on] of buttons) {
    const b = document.createElement('button');
    b.textContent = label;
    if (on) b.classList.add('on');
    b.onclick = () => {
      fn();
      for (const o of out) o.classList.toggle('on', o === b);
    };
    out.push(b);
    r.append(b);
  }
  panel.append(h, r);
  return out;
}
group('Time of day', [
  ['Day', () => setTime('day'), true],
  ['Evening', () => setTime('evening')],
  ['Dusk', () => setTime('dusk')],
]);
const outlineBtns = group('Outline', [
  ['On', () => setOutline(true), true],
  ['Off', () => setOutline(false)],
]);
void outlineBtns;
function setOutline(on: boolean): void {
  scene.traverse((o) => {
    if (o.name === 'outline') o.visible = on;
  });
}
const stats = document.createElement('div');
stats.id = 'stats';
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'Drag to orbit, scroll to zoom. "Fireball" and "Meteor" blast the cottage with the same damage as in the game.';
panel.append(hint);

const barButtons: [string, string, () => void][] = [
  ['1', 'Front', () => setCam('front')],
  ['2', 'Corner', () => setCam('corner')],
  ['3', 'Back', () => setCam('back')],
  ['4', 'Roof', () => setCam('roof')],
  ['5', 'Inside', () => setCam('inside')],
  ['6', 'Forest hut', () => setCam('hut')],
  ['7', 'Both', () => setCam('both')],
  ['D', 'Open doors', () => toggleDoors()],
  ['F', 'Fireball', () => blast('fire')],
  ['M', 'Meteor', () => blast('meteor')],
  ['R', 'Rebuild', () => location.reload()],
];
const keyMap = new Map<string, () => void>();
for (const [key, label, fn] of barButtons) {
  const b = document.createElement('button');
  b.innerHTML = `<kbd>${key}</kbd>${label}`;
  b.onclick = fn;
  bar.append(b);
  keyMap.set(key.toLowerCase(), fn);
}
window.addEventListener('keydown', (e) => keyMap.get(e.key.toLowerCase())?.());

function toggleDoors(): void {
  for (const d of buildings.doors) d.open = !d.open;
}

/** En ildkule (eller meteor) som treffer hytta: samme skade og trykk som i spillet. */
function blast(kind: 'fire' | 'meteor'): void {
  if (cut) cutaway(false);
  const e = kind === 'fire' ? FIRE_EXPLOSION : METEOR_EXPLOSION;
  const at = kind === 'fire' ? new THREE.Vector3(range(Math.random, -1.5, 1.5), 1.4, -3.4) : new THREE.Vector3(0.5, 0.5, -5.2);
  destruction.blast(at, e);
  // Et kort lysglimt og gnister
  for (let i = 0; i < 120; i++) {
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 6);
    flames.spawn({ x: at.x, y: at.y, z: at.z, vx: v.x, vy: v.y, vz: v.z, color: new THREE.Color(i % 3 ? '#ffb347' : '#ff6a1a'), life: 0.4 + Math.random() * 0.5, size: 0.3 + Math.random() * 0.5, gravity: 2, drag: 2 });
  }
}

// --- Løkka -------------------------------------------------------------------------------
const FIXED = 1 / 60;
let accT = 0;
const feet = new THREE.Vector3(100, 0, 100);
function step(dt: number): void {
  accT += dt;
  while (accT >= FIXED) {
    accT -= FIXED;
    buildings.fixedUpdate(FIXED);
    physics.step(FIXED);
    destruction.fixedUpdate(FIXED);
  }
  physics.sync(accT / FIXED);
  buildings.update(dt, feet, false);
  who.setLoop('idle');
  who.update(dt);
  flames.update(dt);
  smoke.update(dt);
  dust.update(dt);
}

window.addEventListener('resize', () => {
  renderer.setSize(view.clientWidth, view.clientHeight);
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  sizeParticles();
});

const clock = new THREE.Clock();
let frames = 0;
let acc = 0;
let auto = true;
function frame(): void {
  const real = Math.min(clock.getDelta(), 0.1);
  if (auto) step(real);
  controls.update();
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

const params = new URLSearchParams(location.search);
if (params.get('ui') === '0') panel.style.display = bar.style.display = 'none';
setTime((params.get('time') as Time) ?? 'day');
setCam((params.get('view') as View) ?? 'front');
step(FIXED);
frame();

/** For skjermbilder: styr tiden selv. */
(window as unknown as { __preview: unknown }).__preview = {
  camera, controls, scene, renderer, buildings, props, ready: true,
  setCam, setTime, toggleDoors, blast, setOutline,
  manual: () => (auto = false),
  advance: (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += FIXED) step(FIXED);
  },
};
