/**
 * Forhåndsvisning av trollmannslærlingen (åpnes med `npm run wizard`). Viser
 * figuren under samme lys som i spillet, med en knapp per animasjon, så
 * utseendet og bevegelsene kan godkjennes før han settes inn i spillet.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { createRng, range } from '../core/random';
import { Apprentice } from '../player/apprentice/Apprentice';
import { ApprenticeFx } from '../player/apprentice/fx';
import { CLIPS, type ClipName } from '../player/apprentice/poses';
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
const AREA = 22;
const TUFTS = 2600;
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

// --- Lærlingen -----------------------------------------------------------------
const who = new Apprentice();
who.repeat = true;
scene.add(who.group);
const fx = new ApprenticeFx(who);
scene.add(fx.group);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.4;
controls.maxDistance = 14;
controls.maxPolarAngle = Math.PI * 0.52;

type Cam = 'body' | 'face' | 'hands' | 'back' | 'side';
const CAMS: Record<Cam, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  body: { label: 'Full body', pos: [-2.2, 1.5, -4.6], target: [0, 1.0, 0] },
  side: { label: 'Side', pos: [-5.2, 1.3, -0.4], target: [0, 1.0, 0] },
  back: { label: 'Back', pos: [1.6, 1.6, 4.2], target: [0, 1.05, 0] },
  face: { label: 'Face', pos: [-0.35, 1.68, -1.25], target: [0, 1.6, 0] },
  hands: { label: 'Hands & staff', pos: [-0.9, 1.25, -1.5], target: [0.2, 1.12, -0.15] },
};
let cam: Cam = 'body';
function setCam(c: Cam): void {
  cam = c;
  camera.position.set(...CAMS[c].pos);
  controls.target.set(...CAMS[c].target);
  controls.update();
}
setCam('body');

// --- Knapper ---------------------------------------------------------------------
const panel = document.getElementById('panel')!;
const stats = document.createElement('div');
stats.id = 'stats';
let slow = false;
let spin = false;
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
// Knapperad nederst: alle animasjonene, med tastene 1–9 og 0 (I = stå i ro)
const bar = document.getElementById('bar')!;
let chosen: ClipName = 'idle';
const choose = (name: ClipName) => {
  chosen = name;
  who.play(name);
  refresh();
};
const KEYS: [string, ClipName][] = [
  ['I', 'idle'], ['1', 'walk'], ['2', 'run'], ['3', 'sprint'], ['B', 'backpedal'], ['4', 'jump'], ['5', 'hover'],
  ['6', 'raise'], ['7', 'claw'], ['8', 'slam'], ['9', 'snap'], ['0', 'cut'],
];
for (const [key, name] of KEYS) {
  const b = button('', () => chosen === name, () => choose(name));
  const k = document.createElement('kbd');
  k.textContent = key;
  const label = CLIPS[name].label.replace('Cast: ', '');
  b.append(k, label.charAt(0).toUpperCase() + label.slice(1));
  bar.append(b);
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const hit = KEYS.find(([key]) => key.toLowerCase() === e.key.toLowerCase());
  if (hit) choose(hit[1]);
});
section('Camera', ...(Object.keys(CAMS) as Cam[]).map((c) => button(CAMS[c].label, () => cam === c, () => setCam(c))));
section(
  'Playback',
  button('Slow motion', () => slow, () => (slow = !slow)),
  button('Turntable', () => spin, () => (spin = !spin)),
  button('Pause', () => paused, () => (paused = !paused)),
);
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'Drag to look around, scroll to zoom, right-drag to move.';
panel.append(hint);
const params = new URLSearchParams(location.search);
if (params.get('ui') === '0') panel.style.display = bar.style.display = 'none';
refresh();

window.addEventListener('resize', () => {
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight);
});

function step(dt: number): void {
  paintUniforms.uTime.value += dt;
  (sky.material as THREE.ShaderMaterial).uniforms.uTime!.value += dt;
  if (spin) who.group.rotation.y += dt * 0.5;
  who.update(dt);
  fx.setView(renderer.domElement.height / renderer.getPixelRatio(), camera.fov);
  fx.update(dt);
  scroll += who.pose.wind * dt;
  tufts.rotation.y = who.group.rotation.y;
  placeTufts();
}

const clock = new THREE.Clock();
let frames = 0;
let acc = 0;
let auto = true;
function frame(): void {
  const real = Math.min(clock.getDelta(), 0.1);
  if (auto && !paused) step(real * (slow ? 0.25 : 1));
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
step(1 / 60);
frame();

/** For skjermbilder: styr tiden selv. */
(window as unknown as { __preview: unknown }).__preview = {
  who, fx, camera, controls, scene, renderer, setCam, ready: true,
  manual: () => (auto = false),
  play: (name: ClipName) => choose(name),
  advance: (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60);
  },
};
