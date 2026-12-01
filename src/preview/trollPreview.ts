/**
 * Forhåndsvisning av skogstrollet (åpnes med `npm run troll`): utseendet,
 * animasjonene og dødssekvensen (forsteining, sprekker, knusing), med
 * trollmannslærlingen ved siden av for å vise størrelsen.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { createRng, range } from '../core/random';
import { Apprentice } from '../player/apprentice/Apprentice';
import { ForestTroll, type TrollClip } from '../enemies/forestTroll/ForestTroll';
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
scene.fog = new THREE.Fog('#cde6f5', 40, 150);
const camera = new THREE.PerspectiveCamera(38, view.clientWidth / view.clientHeight, 0.05, 600);
const sunDirection = new THREE.Vector3(-0.72, 0.66, -0.2).normalize();
const hemi = new THREE.HemisphereLight('#c4ece6', '#4f8a68', 1.25);
const sun = new THREE.DirectionalLight('#ffe6bc', 2.6);
sun.position.copy(sunDirection).multiplyScalar(30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 80 });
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
sky.scale.setScalar(1);
scene.add(sky);

// --- Bakken: en eng som glir bakover når han går og løper ----------------------
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), solidPaint('#6aa548', { shade: 0.55, wrap: 0.6 }));
ground.receiveShadow = true;
scene.add(ground);
const AREA = 44;
const TUFTS = 5200;
const tuftGeo = new THREE.BufferGeometry();
{
  // En tue: fem tynne strå som spriker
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
    tuftAt.push({ x: range(rng, -AREA / 2, AREA / 2), z: range(rng, -AREA / 2, AREA / 2), s: flower ? range(rng, 0.5, 0.8) : range(rng, 0.6, 1.5), r: rng() * 6.28, flower });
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
let scroll = 0;
function placeTufts(): void {
  for (let i = 0; i < TUFTS; i++) {
    const t = tuftAt[i]!;
    let z = (t.z + scroll + AREA / 2) % AREA;
    if (z < 0) z += AREA;
    z -= AREA / 2;
    // Krymper mot kanten, så de ikke popper inn og ut
    const edge = Math.min(1, (AREA / 2 - Math.abs(z)) / 2);
    tq.setFromEuler(te.set(0, t.r, 0));
    tm.compose(tv.set(t.x, 0, z), tq, ts.set(t.s, t.s * edge * (t.flower ? 0.45 : 1), t.s));
    tufts.setMatrixAt(i, tm);
  }
  tufts.instanceMatrix.needsUpdate = true;
}

// --- Trollet, og lærlingen for å vise størrelsen ------------------------------------
const troll = new ForestTroll();
scene.add(troll.group, troll.debris.group);
const who = new Apprentice();
who.group.position.set(-3.4, 0, -0.6);
who.group.rotation.y = -0.5;
scene.add(who.group);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 });
sun.shadow.camera.updateProjectionMatrix();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 1;
controls.maxDistance = 40;
controls.maxPolarAngle = Math.PI * 0.52;

type Cam = 'body' | 'face' | 'back' | 'side' | 'wide';
const CAMS: Record<Cam, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  body: { label: 'Full body', pos: [-4.6, 3.0, -10.5], target: [0, 2.0, 0] },
  face: { label: 'Face', pos: [-1.3, 3.5, -4.2], target: [0, 3.1, -0.6] },
  back: { label: 'Back', pos: [4.2, 4.2, 9.5], target: [0, 2.2, 0] },
  side: { label: 'Side', pos: [-11, 2.6, 0.4], target: [0, 2.0, 0] },
  wide: { label: 'Wide', pos: [-8, 4.5, -16], target: [0, 1.6, 0] },
};
let cam: Cam = 'body';
function setCam(c: Cam): void {
  cam = c;
  camera.position.set(...CAMS[c].pos);
  controls.target.set(...CAMS[c].target);
  controls.update();
}
setCam('body');

// Kameraristing når nevene treffer bakken og når trollet knuses
let shake = 0;
const shakeOff = new THREE.Vector3();
const fist = new THREE.Vector3();
const up = new THREE.Vector3();
troll.onEvent = (name, strength) => {
  shake = Math.max(shake, strength);
  if (name === 'slam') {
    troll.fists(fist);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      troll.debris.puff(up.set(fist.x + Math.cos(a) * 0.5, 0.3, fist.z + Math.sin(a) * 0.5), 1.1, new THREE.Vector3(Math.cos(a) * 4.5, 0.6, Math.sin(a) * 4.5), 1.3, 0.6);
    }
  }
};

// --- Knapper ---------------------------------------------------------------------
const panel = document.getElementById('panel')!;
const bar = document.getElementById('bar')!;
const stats = document.createElement('div');
stats.id = 'stats';
let slow = false;
let spin = false;
let paused = false;
let scale = true;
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
  who.group.visible = scale;
}
function section(title: string, ...bs: HTMLButtonElement[]): void {
  const h = document.createElement('h4');
  h.textContent = title;
  const r = document.createElement('div');
  r.className = 'row';
  r.append(...bs);
  panel.append(h, r);
}
type Action = TrollClip | 'die';
let chosen: Action = 'idle';
const choose = (name: Action) => {
  chosen = name;
  if (name === 'die') {
    if (!troll.alive) troll.revive();
    troll.die();
  } else troll.play(name);
  refresh();
};
const KEYS: [string, Action, string][] = [['1', 'idle', 'Idle'], ['2', 'walk', 'Walk'], ['3', 'slam', 'Attack: slam'], ['4', 'die', 'Death: turn to stone']];
for (const [key, name, label] of KEYS) {
  const b = button('', () => chosen === name, () => choose(name));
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
  button('Turntable', () => spin, () => (spin = !spin)),
  button('Pause', () => paused, () => (paused = !paused)),
  button('Wizard for scale', () => scale, () => (scale = !scale)),
);
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'Drag to look around, scroll to zoom, right-drag to move. The attack and the death replay by themselves.';
panel.append(hint);
const params = new URLSearchParams(location.search);
if (params.get('ui') === '0') panel.style.display = bar.style.display = 'none';
refresh();

window.addEventListener('resize', () => {
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight);
});

let again = 0;
function step(dt: number): void {
  paintUniforms.uTime.value += dt;
  (sky.material as THREE.ShaderMaterial).uniforms.uTime!.value += dt;
  if (spin) troll.group.rotation.y += dt * 0.4;
  troll.update(dt);
  who.update(dt);
  // Angrepet og døden spilles om igjen etter en liten pause
  if (chosen === 'slam' && troll.clip !== 'slam' && troll.alive) {
    again += dt;
    if (again > 1.2) {
      again = 0;
      troll.play('slam');
    }
  } else if (chosen === 'die' && troll.death > 12.5) {
    troll.revive();
    troll.play('idle');
    again = -1.5;
  } else if (chosen === 'die' && troll.alive) {
    again += dt;
    if (again > 0) {
      again = 0;
      troll.die();
    }
  } else again = 0;
  scroll += troll.speed * dt;
  tufts.rotation.y = troll.group.rotation.y;
  placeTufts();
  shake *= Math.exp(-5 * dt);
}

const clock = new THREE.Clock();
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
  who: troll, troll, camera, controls, scene, renderer, setCam, ready: true,
  manual: () => (auto = false),
  play: (name: Action) => choose(name),
  advance: (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60);
  },
};
