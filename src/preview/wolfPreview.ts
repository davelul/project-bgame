/**
 * Forhåndsvisning av ulven (åpnes med `npm run wolf`): modellen med skjelettet
 * vi har satt inn, listegangen på jakt, skrittgang og trav, kjeven, ørene,
 * halen og lenka, med trollmannslærlingen ved siden av for å vise størrelsen.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { createRng, range } from '../core/random';
import { WOLF } from '../enemies/monsterMath';
import { WolfFigure, type WolfClip } from '../enemies/wolf/WolfFigure';
import { loadWolf } from '../enemies/wolf/WolfModel';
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

// --- Bakken: en eng som glir bakover når ulven går ----------------------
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

// --- Ulven, og lærlingen for å vise størrelsen ---------------------------------------
const asset = await loadWolf();
const wolf = new WolfFigure(asset, WOLF.size);
scene.add(wolf.group);
const who = new Apprentice();
who.group.position.set(-2.1, 0, 1.3);
who.group.rotation.y = -0.4;
scene.add(who.group);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 });
sun.shadow.camera.updateProjectionMatrix();
const bonesView = new THREE.SkeletonHelper(wolf.model.bones.Root);
(bonesView.material as THREE.LineBasicMaterial).depthTest = false;
bonesView.visible = false;
scene.add(bonesView);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.4;
controls.maxDistance = 40;
controls.maxPolarAngle = Math.PI * 0.52;

type Cam = 'body' | 'face' | 'prey' | 'back' | 'side' | 'above' | 'wide';
const CAMS: Record<Cam, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  body: { label: 'Full body', pos: [-2.6, 1.25, -3.6], target: [0, 0.62, -0.1] },
  face: { label: 'Face', pos: [-0.75, 0.85, -2.25], target: [0, 0.78, -0.75] },
  prey: { label: 'What the prey sees', pos: [0.25, 1.55, -4.4], target: [0, 0.7, -0.4] },
  back: { label: 'Back', pos: [2.2, 1.5, 3.4], target: [0, 0.65, 0] },
  side: { label: 'Side', pos: [4.6, 0.85, -0.1], target: [0, 0.62, -0.1] },
  above: { label: 'Above', pos: [0.4, 4.6, 0.6], target: [0, 0.5, -0.05] },
  wide: { label: 'Wide', pos: [-4.5, 2.2, -7.5], target: [0, 0.7, 0] },
};
let cam: Cam = 'body';
function setCam(c: Cam): void {
  cam = c;
  camera.position.set(...CAMS[c].pos);
  controls.target.set(...CAMS[c].target);
  controls.update();
}
setCam('body');

// Blikket: låst på kameraet (så den stirrer på deg), eller rett fram
let stare = true;

// --- Knapper ---------------------------------------------------------------------
const panel = document.getElementById('panel')!;
const bar = document.getElementById('bar')!;
const stats = document.createElement('div');
stats.id = 'stats';
let slow = false;
let spin = false;
let paused = false;
let scale = true;
let weights = false;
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
let chosen: WolfClip = 'stalk';
const choose = (name: WolfClip) => {
  chosen = name;
  again = 0;
  if (name === 'snarl') wolf.clip = 'watch';
  wolf.play(name);
  refresh();
};
const KEYS: [string, WolfClip, string][] = [['1', 'stalk', 'Stalk: hunting walk'], ['2', 'watch', 'Hunting stance'], ['3', 'idle', 'Idle'], ['4', 'walk', 'Walk'], ['5', 'trot', 'Trot'], ['6', 'snarl', 'Snarl']];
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
  'Look',
  button('Painted', () => !weights && wolf.model.look === 'painted', () => showLook('painted')),
  button('As exported', () => !weights && wolf.model.look === 'original', () => showLook('original')),
  button('Outline', () => wolf.model.contour, () => (wolf.model.contour = !wolf.model.contour)),
  button('Tail and chain swing', () => wolf.jiggle, () => (wolf.jiggle = !wolf.jiggle)),
);
section(
  'Rig',
  button('Skeleton', () => bonesView.visible, () => (bonesView.visible = !bonesView.visible)),
  button('Skin weights', () => weights, () => showWeights(!weights)),
  button('Eyes on camera', () => stare, () => (stare = !stare)),
);
section(
  'Playback',
  button('Slow motion', () => slow, () => (slow = !slow)),
  button('Turntable', () => spin, () => (spin = !spin)),
  button('Pause', () => paused, () => (paused = !paused)),
  button('Wizard for scale', () => scale, () => (scale = !scale)),
);
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'Drag to look around, scroll to zoom, right-drag to move. With Eyes on camera the wolf keeps its gaze locked on you.';
panel.append(hint);
const params = new URLSearchParams(location.search);
if (params.get('ui') === '0') panel.style.display = bar.style.display = 'none';
wolf.play(chosen);
refresh();

window.addEventListener('resize', () => {
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight);
});

// Vektene som farger: hvert bein har sin egen farge, og overgangene i leddene vises som blandinger
const weightPaint = (() => {
  const geo = wolf.model.mesh.geometry;
  const index = geo.getAttribute('skinIndex');
  const weight = geo.getAttribute('skinWeight');
  const colors = new Float32Array(index.count * 3);
  const c = new THREE.Color();
  const sum = new THREE.Color();
  for (let i = 0; i < index.count; i++) {
    sum.setRGB(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = weight.getComponent(i, k);
      if (w <= 0) continue;
      // Naboer i skjelettet får farger langt fra hverandre
      c.setHSL((index.getComponent(i, k) * 0.382) % 1, 0.75, 0.55);
      sum.r += c.r * w;
      sum.g += c.g * w;
      sum.b += c.b * w;
    }
    colors.set([sum.r, sum.g, sum.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
})();
let lookWas = wolf.model.look;
function showLook(look: typeof lookWas): void {
  weights = false;
  lookWas = look;
  wolf.model.look = look;
}
function showWeights(on: boolean): void {
  weights = on;
  wolf.model.look = lookWas;
  if (on) wolf.model.mesh.material = weightPaint;
}

let again = 0;
const eye = new THREE.Vector3();
function step(dt: number): void {
  paintUniforms.uTime.value += dt;
  (sky.material as THREE.ShaderMaterial).uniforms.uTime!.value += dt;
  if (spin) wolf.group.rotation.y += dt * 0.4;
  wolf.lookAt(stare ? eye.copy(camera.position) : null);
  wolf.update(dt);
  who.update(dt);
  // Knurringen spilles om igjen etter en liten pause
  if (chosen === 'snarl' && !wolf.busy) {
    again += dt;
    if (again > 1.3) {
      again = 0;
      wolf.play(chosen);
    }
  }
  scroll += wolf.speed * dt;
  tufts.rotation.y = wolf.group.rotation.y;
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
  who: wolf, wolf, wizard: who, camera, controls, scene, renderer, setCam, ready: true,
  manual: () => (auto = false),
  play: (name: WolfClip) => choose(name),
  stare: (on: boolean) => (stare = on),
  advance: (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60);
  },
};
