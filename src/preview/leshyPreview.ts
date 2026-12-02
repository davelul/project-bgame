/**
 * Åpnes med `npm run leshy`: skogvokteren Leshy (modell fra Meshy) i malt
 * stil, med de nye tunge gå- og løpeanimasjonene. Bakken glir under ham i
 * samme fart som han går, så en ser om føttene står i ro mot bakken.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { createRng, range } from '../core/random';
import { LESHY_RUN_SPEED, LESHY_WALK_SPEED, LeshyFigure } from '../enemies/leshy/LeshyFigure';
import { LESHY_FAR, loadLeshy, type LeshyAsset } from '../enemies/leshy/LeshyModel';
import { stepDust } from '../enemies/leshy/stepDust';
import { Strokes } from '../enemies/spiderBoss/strokes';
import { Apprentice } from '../player/apprentice/Apprentice';
import { loadMeshy, MeshyBody } from '../player/meshy/MeshyBody';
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
sun.position.copy(sunDirection).multiplyScalar(40);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 110 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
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

// --- Bakken: en eng som glir bakover når han går og løper ----------------------
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), solidPaint('#6aa548', { shade: 0.55, wrap: 0.6 }));
ground.receiveShadow = true;
scene.add(ground);
const AREA = 44;
const TUFTS = 5200;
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
    tuftAt.push({ x: range(rng, -AREA / 2, AREA / 2), z: range(rng, -AREA / 2, AREA / 2), s: flower ? range(rng, 0.6, 1) : range(rng, 0.9, 2.2), r: rng() * 6.28, flower });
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
/** Hvor langt bakken har glidd (m). */
let scroll = 0;
function placeTufts(): void {
  for (let i = 0; i < TUFTS; i++) {
    const t = tuftAt[i]!;
    let z = (t.z + scroll + AREA / 2) % AREA;
    if (z < 0) z += AREA;
    z -= AREA / 2;
    const edge = Math.min(1, (AREA / 2 - Math.abs(z)) / 2);
    tq.setFromEuler(te.set(0, t.r, 0));
    tm.compose(tv.set(t.x, 0, z), tq, ts.set(t.s, t.s * edge * (t.flower ? 0.45 : 1), t.s));
    tufts.setMatrixAt(i, tm);
  }
  tufts.instanceMatrix.needsUpdate = true;
}

// Støvet fra føttene følger bakken bakover
const strokes = new Strokes(400);
scene.add(strokes.mesh);
const dustRng = createRng(5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.8;
controls.maxDistance = 60;
controls.maxPolarAngle = Math.PI * 0.52;

type Cam = 'body' | 'side' | 'front' | 'back' | 'face' | 'feet' | 'herd';
const CAMS: Record<Cam, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  body: { label: 'Full body', pos: [-3.6, 2.3, -10.5], target: [0, 1.55, 0] },
  side: { label: 'Side', pos: [-11.5, 1.9, -0.6], target: [0, 1.5, 0] },
  front: { label: 'Front', pos: [0, 1.9, -11.5], target: [0, 1.5, 0] },
  back: { label: 'Back', pos: [3, 2.6, 10], target: [0, 1.55, 0] },
  face: { label: 'Skull & heart', pos: [-0.9, 2.55, -3.6], target: [0, 2.25, 0] },
  feet: { label: 'Feet', pos: [-4.2, 0.9, -3.6], target: [0, 0.55, 0] },
  herd: { label: 'Herd', pos: [-14, 9, -24], target: [0, 1, 6] },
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
let dust = true;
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

type Mode = 'idle' | 'walk' | 'run' | 'cycle' | 'fileWalk' | 'fileRun';
const MODES: [string, Mode, string][] = [
  ['I', 'idle', 'Idle'],
  ['1', 'walk', 'Walk'],
  ['2', 'run', 'Charge (run)'],
  ['3', 'cycle', 'Stand → walk → charge → stop'],
  ['8', 'fileWalk', 'Old walk (from file)'],
  ['9', 'fileRun', 'Old run (from file)'],
];
let mode: Mode = 'idle';
let modeT = 0;
/** Farten bakken glir med nå (m/s), og farten han er på vei mot. */
let speed = 0;

let asset: LeshyAsset | null = null;
/** Hovedfiguren først, så resten av flokken. */
const herd: { fig: LeshyFigure; x: number; z: number }[] = [];
let herdSize = 1;

/** Animasjonene som fulgte med fila, til sammenligning (spilles bare på hovedfiguren). */
let mixer: THREE.AnimationMixer | null = null;
const fileClips: Partial<Record<'fileWalk' | 'fileRun', { action: THREE.AnimationAction; speed: number }>> = {};

// Trollmannen ved siden av, så en ser hvor stor Leshy er
let wizard: { driver: Apprentice; body: MeshyBody } | null = null;
let showWizard = true;

function setHerd(n: number): void {
  if (!asset) return;
  herdSize = n;
  const rng = createRng(31);
  while (herd.length < n) {
    const i = herd.length;
    const fig = new LeshyFigure(asset);
    fig.stride = rng() * 4;
    fig.time = rng() * 20;
    // Hovedfiguren i midten, de andre i rader bak og til siden
    const row = Math.floor((i + 3) / 7);
    const col = ((i + 3) % 7) - 3;
    const x = i === 0 ? 0 : col * 4.2 + (rng() - 0.5) * 1.4;
    const z = i === 0 ? 0 : row * 5 + (rng() - 0.5) * 1.6;
    fig.group.position.set(x, 0, z);
    fig.onStep = (side, weight) => {
      if (!dust || (mode !== 'walk' && mode !== 'run' && mode !== 'cycle')) return;
      const at = fig.footWorld(side, tv);
      stepDust(strokes, at.setZ(at.z - strokes.shift.z), 0, weight, fig.scale, dustRng);
    };
    scene.add(fig.group);
    herd.push({ fig, x, z });
  }
  herd.forEach((h, i) => (h.fig.group.visible = i < n));
  if (n > 1 && cam !== 'herd') setCam('herd');
  if (n === 1 && cam === 'herd') setCam('body');
}

const choose = (m: Mode) => {
  mode = m;
  modeT = 0;
  for (const c of Object.values(fileClips)) c.action.stop();
  if (m === 'fileWalk' || m === 'fileRun') fileClips[m]?.action.reset().play();
  else herd[0]?.fig.snap();
  refresh();
};

const bar = document.getElementById('bar')!;
for (const [key, m, label] of MODES) {
  const b = button('', () => mode === m, () => choose(m));
  const k = document.createElement('kbd');
  k.textContent = key;
  b.append(k, label);
  bar.append(b);
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const hit = MODES.find(([key]) => key.toLowerCase() === e.key.toLowerCase());
  if (hit) choose(hit[1]);
});

const eachBody = (f: (fig: LeshyFigure) => void) => herd.forEach((h) => f(h.fig));
section(
  'Look',
  button('Painted', () => herd[0]?.fig.body.look === 'painted', () => eachBody((f) => (f.body.look = 'painted'))),
  button('As exported', () => herd[0]?.fig.body.look === 'original', () => eachBody((f) => (f.body.look = 'original'))),
  button('Outline', () => !!herd[0]?.fig.body.contour, () => {
    const on = !herd[0]?.fig.body.contour;
    eachBody((f) => (f.body.contour = on));
  }),
  button('Footstep dust', () => dust, () => (dust = !dust)),
);
section('Size', button('Wizard for scale', () => showWizard, () => (showWizard = !showWizard)));
section(
  'How many',
  ...[1, 12, 40].map((n) => button(String(n), () => herdSize === n, () => setHerd(n))),
);
section('Camera', ...(Object.keys(CAMS) as Cam[]).map((c) => button(CAMS[c].label, () => cam === c, () => setCam(c))));
section(
  'Playback',
  button('Slow motion', () => slow, () => (slow = !slow)),
  button('Turntable', () => spin, () => (spin = !spin)),
  button('Pause', () => paused, () => (paused = !paused)),
);
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'The ground slides at his real speed, so you can see that the feet stay planted. Drag to look around, scroll to zoom.';
panel.append(hint);
const params = new URLSearchParams(location.search);
if (params.get('ui') === '0') panel.style.display = bar.style.display = 'none';
refresh();

window.addEventListener('resize', () => {
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight);
});

/** Farten han skal ha i denne modusen (m/s). */
function wantedSpeed(): number {
  if (mode === 'walk') return LESHY_WALK_SPEED;
  if (mode === 'run') return LESHY_RUN_SPEED;
  if (mode === 'cycle') {
    const t = modeT % 19;
    return t < 2.5 ? 0 : t < 8 ? LESHY_WALK_SPEED : t < 14.5 ? LESHY_RUN_SPEED : t < 17 ? LESHY_WALK_SPEED : 0;
  }
  return 0;
}

const _cam = new THREE.Vector3();
function step(dt: number): void {
  paintUniforms.uTime.value += dt;
  (sky.material as THREE.ShaderMaterial).uniforms.uTime!.value += dt;
  modeT += dt;
  const file = mode === 'fileWalk' || mode === 'fileRun' ? fileClips[mode] : undefined;
  // Han er tung: farten bygger seg sakte opp, og det tar tid å stanse
  const want = wantedSpeed();
  const rate = want > speed ? 1.5 : 2.2;
  speed += Math.sign(want - speed) * Math.min(Math.abs(want - speed), rate * dt);
  herd.forEach((h, i) => {
    if (i >= herdSize) return;
    const fig = h.fig;
    if (spin) fig.group.rotation.y += dt * 0.5;
    if (i === 0 && file) return;
    fig.move(speed);
    fig.update(dt);
    // Som i spillet: langt unna tegnes han uten kontur
    fig.body.distant = _cam.copy(fig.group.position).distanceTo(camera.position) > LESHY_FAR;
  });
  if (file) mixer?.update(dt);
  const ground = file ? file.speed : speed;
  scroll += ground * dt;
  strokes.shift.z += ground * dt;
  strokes.update(dt);
  tufts.rotation.y = herd[0]?.fig.group.rotation.y ?? 0;
  placeTufts();
  if (wizard) {
    const on = showWizard && mode === 'idle' && herdSize === 1;
    wizard.driver.group.visible = on;
    if (on) {
      wizard.driver.update(dt);
      wizard.body.update(dt);
    }
  }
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
    stats.textContent = `${Math.round(frames / acc)} fps\n${(info.triangles / 1000).toFixed(0)}k triangles · ${info.calls} draw calls\nspeed ${speed.toFixed(2)} m/s`;
    frames = 0;
    acc = 0;
  }
  requestAnimationFrame(frame);
}

/** Farten en animasjon fra fila går med: hvor fort foten som står i bakken glir bakover. */
function clipSpeed(fig: LeshyFigure, action: THREE.AnimationAction, duration: number): number {
  const feet = [fig.body.bones.LeftFoot, fig.body.bones.RightFoot];
  const at = [new THREE.Vector3(), new THREE.Vector3()];
  const prev = [new THREE.Vector3(), new THREE.Vector3()];
  let sum = 0;
  let n = 0;
  const steps = 60;
  action.play();
  for (let i = 0; i <= steps; i++) {
    action.time = (i / steps) * duration;
    mixer!.update(0);
    fig.group.updateMatrixWorld(true);
    feet.forEach((f, k) => f.getWorldPosition(at[k]!));
    if (i > 0) {
      const k = at[0]!.y < at[1]!.y ? 0 : 1;
      // Figuren ser mot −z: foten i bakken glir mot +z
      const v = (at[k]!.z - prev[k]!.z) / (duration / steps);
      if (v > 0) {
        sum += v;
        n++;
      }
    }
    prev.forEach((p, k) => p.copy(at[k]!));
  }
  action.stop();
  return n ? sum / n : 0;
}

const hook = {
  herd, camera, controls, scene, renderer, setCam, ready: false,
  manual: () => (auto = false),
  play: (m: Mode) => choose(m),
  set: (o: { herd?: number; wizard?: boolean; dust?: boolean; look?: 'painted' | 'original'; contour?: boolean }) => {
    if (o.herd !== undefined) setHerd(o.herd);
    if (o.wizard !== undefined) showWizard = o.wizard;
    if (o.dust !== undefined) dust = o.dust;
    if (o.look !== undefined) eachBody((f) => (f.body.look = o.look!));
    if (o.contour !== undefined) eachBody((f) => (f.body.contour = o.contour!));
    refresh();
  },
  advance: (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60);
  },
  render: () => renderer.render(scene, camera),
  info: () => ({ triangles: renderer.info.render.triangles, calls: renderer.info.render.calls, speed }),
};
(window as unknown as { __preview: unknown }).__preview = hook;

void loadLeshy().then((a) => {
  asset = a;
  setHerd(1);
  const main = herd[0]!.fig;
  mixer = new THREE.AnimationMixer(main.body.root);
  for (const [m, name] of [['fileWalk', 'walking'], ['fileRun', 'running']] as const) {
    const clip = a.clips.find((c) => c.name.toLowerCase() === name);
    if (!clip) continue;
    const action = mixer.clipAction(clip);
    fileClips[m] = { action, speed: clipSpeed(main, action, clip.duration) };
  }
  mixer.stopAllAction();
  refresh();
  step(1 / 60);
  hook.ready = true;
  frame();
  // Trollmannen hentes etterpå: mangler modellen hans, vises bare Leshy
  void loadMeshy()
    .then((w) => {
      const driver = new Apprentice();
      driver.repeat = true;
      driver.play('idle');
      driver.group.position.set(-2.1, 0, -0.6);
      driver.group.rotation.y = 0.5;
      scene.add(driver.group);
      wizard = { driver, body: new MeshyBody(w, driver) };
    })
    .catch(() => {});
});
