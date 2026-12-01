/**
 * Forhåndsvisning av skogsedderkoppene (åpnes med `npm run spiders`): de fire
 * fargevariantene, størrelsene, og bevegelsene: stå, gå, løpe, sitte på lur
 * i en trestamme, krumme seg og bykse, og dø på ryggen. Det er den samme
 * kroppen og animasjonen som i spillet (se enemies/forestSpider); her er det
 * bare en liten regissør som bestemmer hva den gjør.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { ForestSpider, SPIDER_STANCE, SPIDER_VARIANTS, type SpiderState } from '../enemies/forestSpider/ForestSpider';
import { PUFF, Strokes } from '../enemies/spiderBoss/strokes';
import { swarmPreview } from '../enemies/Swarm';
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
const sky = createPaintedSky(sunDirection);
scene.add(sky);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), solidPaint('#6aa548', { shade: 0.55, wrap: 0.6 }));
ground.receiveShadow = true;
scene.add(ground);
// En trestamme å sitte på lur i
const TRUNK = { x: 2.6, z: 1.2, r: 0.55 };
{
  const geo = new THREE.CylinderGeometry(TRUNK.r * 0.92, TRUNK.r * 1.15, 9, 14, 6);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const k = 1 + Math.sin(a * 5 + pos.getY(i) * 0.8) * 0.04;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  const trunk = new THREE.Mesh(geo, solidPaint('#6b5140', { shade: 0.5, wrap: 0.5 }));
  trunk.position.set(TRUNK.x, 4.5, TRUNK.z);
  trunk.castShadow = trunk.receiveShadow = true;
  scene.add(trunk);
}
const who = new Apprentice();
who.group.position.set(-2.6, 0, 0.8);
who.group.rotation.y = 0.9;
scene.add(who.group);
const dust = new Strokes(200);
scene.add(dust.mesh);

// --- Edderkoppen vi ser på, og rekka med alle fire slagene --------------------------
let variant = 0;
let big = true;
const pivot = new THREE.Group();
scene.add(pivot);
let spider = new ForestSpider(SPIDER_VARIANTS[0]!, 1.2, 0.3);
pivot.add(spider.group);
function rebuild(): void {
  pivot.remove(spider.group);
  spider.dispose();
  spider = new ForestSpider(SPIDER_VARIANTS[variant]!, big ? 1.2 : 0.85, 0.3);
  pivot.add(spider.group);
}
const family: { s: ForestSpider; g: THREE.Group }[] = [];
SPIDER_VARIANTS.forEach((v, i) => {
  const s = new ForestSpider(v, [1.2, 0.95, 0.84, 1.1][i]!, i + 1);
  const g = new THREE.Group();
  g.position.set(-4.6 + i * 2.2, SPIDER_STANCE, 5.2);
  g.rotation.y = (i - 1.5) * -0.12;
  g.add(s.group);
  g.visible = false;
  scene.add(g);
  family.push({ s, g });
});

// Svermedderkoppene: en liten flokk som tripper på stedet
const brood = swarmPreview(
  'spiderling',
  Array.from({ length: 11 }, (_, i) => ({ x: -6.5 + (i % 4) * 0.95 + (Math.floor(i / 4) % 2) * 0.45, z: -5.6 + Math.floor(i / 4) * 0.9, yaw: Math.PI + Math.sin(i * 2.3) * 0.5, size: 0.8 + ((i * 7) % 5) * 0.14, color: i })),
);
scene.add(brood.group);
let broodT = 0;

// --- Regissøren ---------------------------------------------------------------------
type Clip = 'idle' | 'walk' | 'run' | 'lurk' | 'pounce' | 'die';
let clip: Clip = 'idle';
let clipT = 0;
const at = new THREE.Vector3(0, SPIDER_STANCE, 0);
const vel = new THREE.Vector3();
let yaw = 0.45;
let state: SpiderState = 'ground';
let dead = false;
let deadT = 0;
let puffed = false;
const upV = new THREE.Vector3();
const fwd = new THREE.Vector3();
const back = new THREE.Vector3();
const right = new THREE.Vector3();
const basis = new THREE.Matrix4();
const targetQ = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const G = 9.81 * 1.4;
// Veggen på stammen som vender mot kameraet
const wallN = new THREE.Vector3(-0.55, 0, -0.84).normalize();
const perchAt = new THREE.Vector3(TRUNK.x, 2.3, TRUNK.z).addScaledVector(wallN, TRUNK.r + SPIDER_STANCE * 0.8);

function play(name: Clip): void {
  clip = name;
  clipT = 0;
  dead = false;
  deadT = 0;
  puffed = false;
  spider.alert = 0;
  spider.group.scale.setScalar(spider.size);
  vel.set(0, 0, 0);
  state = 'ground';
  if (name === 'lurk') {
    at.copy(perchAt);
    state = 'perch';
  } else if (name === 'walk' || name === 'run') {
    at.set(0, SPIDER_STANCE, 0);
  } else {
    at.set(0, SPIDER_STANCE, 0);
    yaw = 0.45;
  }
}

function leap(to: THREE.Vector3, speed: number): void {
  const dx = to.x - at.x;
  const dz = to.z - at.z;
  const t = THREE.MathUtils.clamp(Math.hypot(dx, dz) / speed, 0.35, 0.9);
  vel.set(dx / t, (to.y - at.y + 0.5 * G * t * t) / t, dz / t);
  yaw = Math.atan2(-dx, -dz);
  state = 'air';
}

const target = new THREE.Vector3();
function direct(dt: number): void {
  clipT += dt;
  let speed = 0;
  if (clip === 'walk' || clip === 'run') {
    // Rundt i en ring
    speed = clip === 'walk' ? 2.6 : 6.2;
    const r = clip === 'walk' ? 2.0 : 3.2;
    yaw += (speed / r) * dt;
    at.set(-Math.cos(yaw) * r, SPIDER_STANCE, Math.sin(yaw) * r);
  } else if (clip === 'pounce') {
    // Krummer seg, bykser, lander, og snur for et nytt hopp
    if (state === 'ground' && clipT > 1.3) {
      state = 'crouch';
      clipT = 0;
    } else if (state === 'crouch' && clipT > 0.32) {
      leap(target.set(at.x > 0 ? -2.4 : 2.4, SPIDER_STANCE, at.z > 0 ? -1.2 : 1.2), 10);
      clipT = 0;
    }
  } else if (clip === 'lurk') {
    // Sitter med hodet ned, får øye på deg, spenner seg et øyeblikk og hopper
    if (state === 'perch') {
      spider.alert = THREE.MathUtils.clamp((clipT - 3) / 0.15, 0, 1);
      if (clipT > 3.15) {
        spider.alert = 0;
        leap(target.set(-0.4, SPIDER_STANCE, -1.6), 10);
        clipT = 0;
      }
    } else if (state === 'ground' && clipT > 1.6) play('lurk');
  } else if (clip === 'die') {
    if (!dead && clipT > 0.6) {
      dead = true;
      deadT = 0;
    }
    if (dead) {
      deadT += dt;
      if (!puffed && deadT > 0.12) {
        puffed = true;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2 + i;
          dust.spawn({ x: at.x + Math.cos(a) * 0.3, y: 0.15, z: at.z + Math.sin(a) * 0.3, vx: Math.cos(a) * 1.6, vy: 0.5, vz: Math.sin(a) * 1.6, drag: 3, life: 0.55, size: 0.28, grow: 0.9, color: new THREE.Color('#cdbfa0'), edge: new THREE.Color('#6b5a40'), shape: PUFF, erode: true });
        }
      }
      // Krymper bort til slutt, og reiser seg igjen
      spider.group.scale.setScalar(spider.size * THREE.MathUtils.clamp((1.6 - deadT) / 0.4, 0.01, 1));
      if (deadT > 2.6) play('die');
    }
  }
  if (state === 'air') {
    vel.y -= G * dt;
    at.addScaledVector(vel, dt);
    if (at.y <= SPIDER_STANCE && vel.y < 0) {
      at.y = SPIDER_STANCE;
      vel.set(0, 0, 0);
      state = 'ground';
      clipT = 0;
    }
  }
  spider.state = state;
  spider.speed = speed;
  spider.rise = vel.y;
  spider.dead = dead;

  // Hvilken vei er opp og fram (som i Spider)
  fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  if (dead) upV.set(0, -1, 0);
  else if (state === 'perch') {
    upV.copy(wallN);
    fwd.set(0, -1, 0);
  } else {
    upV.copy(UP);
    if (state === 'air') fwd.y += THREE.MathUtils.clamp(vel.y * 0.06, -0.6, 0.6);
  }
  fwd.addScaledVector(upV, -fwd.dot(upV)).normalize();
  back.copy(fwd).negate();
  right.crossVectors(upV, back);
  basis.makeBasis(right, upV, back);
  targetQ.setFromRotationMatrix(basis);
  pivot.quaternion.slerp(targetQ, 1 - Math.exp(-dt * 14));
  pivot.position.copy(at);
  spider.update(dt);
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.6;
controls.maxDistance = 30;
controls.maxPolarAngle = Math.PI * 0.52;
type Cam = 'body' | 'face' | 'top' | 'side' | 'tree' | 'family' | 'brood';
const CAMS: Record<Cam, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  body: { label: 'Full body', pos: [-2.2, 1.7, -4.6], target: [0, 0.45, 0] },
  face: { label: 'Face', pos: [-1.0, 0.7, -2.1], target: [-0.1, 0.45, -0.3] },
  top: { label: 'From above', pos: [-0.6, 4.2, -1.6], target: [0, 0.3, 0] },
  side: { label: 'Side', pos: [-5.2, 1.1, 0.2], target: [0, 0.5, 0] },
  tree: { label: 'Tree', pos: [-2.6, 2.4, -5.4], target: [1.2, 1.5, 0] },
  brood: { label: 'Spiderlings', pos: [-5.6, 1.5, -9.2], target: [-5.0, 0.2, -5.0] },
  family: { label: 'All four', pos: [-1.3, 3.4, -3.4], target: [-1.3, 0.3, 5.0] },
};
let cam: Cam = 'body';
function setCam(c: Cam): void {
  cam = c;
  camera.position.set(...CAMS[c].pos);
  controls.target.set(...CAMS[c].target);
  controls.update();
  for (const f of family) f.g.visible = c === 'family';
}
setCam('body');

// --- Knapper ---------------------------------------------------------------------
const panel = document.getElementById('panel')!;
const bar = document.getElementById('bar')!;
const stats = document.createElement('div');
stats.id = 'stats';
let slow = false;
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
const choose = (name: Clip) => {
  play(name);
  if (name === 'lurk') setCam('tree');
  else if (cam === 'tree' || cam === 'family' || cam === 'brood') setCam('body');
  refresh();
};
const KEYS: [string, Clip, string][] = [['1', 'idle', 'Idle'], ['2', 'walk', 'Walk'], ['3', 'run', 'Run'], ['4', 'lurk', 'Lurk on tree'], ['5', 'pounce', 'Crouch & pounce'], ['6', 'die', 'Death']];
for (const [key, name, label] of KEYS) {
  const b = button('', () => clip === name, () => choose(name));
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
const NAMES = ['Plum & amber', 'Bark & mint', 'Moss & gold', 'Slate & crimson'];
section('Colour', ...NAMES.map((n, i) => button(n, () => variant === i, () => ((variant = i), rebuild()))));
section('Size', button('Big (moss on back)', () => big, () => ((big = true), rebuild())), button('Small', () => !big, () => ((big = false), rebuild())));
section('Camera', ...(Object.keys(CAMS) as Cam[]).map((c) => button(CAMS[c].label, () => cam === c, () => setCam(c))));
section(
  'Playback',
  button('Slow motion', () => slow, () => (slow = !slow)),
  button('Pause', () => paused, () => (paused = !paused)),
  button('Wizard for scale', () => scale, () => (scale = !scale)),
);
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'Drag to look around, scroll to zoom, right-drag to move. Lurk, pounce and death replay by themselves.';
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
  direct(dt);
  for (const f of family) if (f.g.visible) f.s.update(dt);
  dust.update(dt);
  broodT += dt;
  brood.update(broodT, 0.5 + 0.5 * Math.sin(broodT * 0.5));
  who.update(dt);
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
  camera, controls, scene, renderer, ready: true,
  get spider() {
    return spider;
  },
  setCam: (c: Cam | [number, number, number, number, number, number]) => {
    if (typeof c === 'string') return setCam(c);
    camera.position.set(c[0], c[1], c[2]);
    controls.target.set(c[3], c[4], c[5]);
    controls.update();
  },
  look: (v: number, isBig: boolean) => {
    variant = v;
    big = isBig;
    rebuild();
  },
  manual: () => (auto = false),
  play: (name: Clip) => choose(name),
  advance: (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60);
  },
};
