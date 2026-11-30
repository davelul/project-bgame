/**
 * Forhåndsvisning av det malte treet (åpnes med `npm run tree`). Viser ett
 * tre på en liten eng under himmelen, med samme lys som i spillet, så
 * utseendet kan godkjennes før noe endres i selve spillet.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createRng, range, valueNoise2D } from '../core/random';
import { WizardModel } from '../player/wizard/WizardModel';
import { paintedMaterial, paintUniforms, type PaintPalette } from '../world/painted/paint';
import { buildPaintedTree, createPaintedTree, PaintedTreeMaterials, type CrownStyle, type PaintedTreeGeometry } from '../world/painted/PaintedTree';
import { createRiver, groundAt, isBlocked } from './river';
import { createPaintedSky } from './sky';

const GRASS_PALETTE: PaintPalette = { shadow: '#1d5a3a', mid: '#45983c', light: '#84c248', highlight: '#c9e670' };

const view = document.getElementById('view')!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(view.clientWidth, view.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
view.appendChild(renderer.domElement);

// Samme lys som i spillet (se render/Renderer.ts)
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#cde6f5', 55, 170);
const camera = new THREE.PerspectiveCamera(55, view.clientWidth / view.clientHeight, 0.1, 900);
const sunDirection = new THREE.Vector3(0.55, 0.75, 0.35).normalize();
const hemi = new THREE.HemisphereLight('#d6ecff', '#5d8a45', 1.25);
const sun = new THREE.DirectionalLight('#fff0d0', 2.6);
sun.position.copy(sunDirection).multiplyScalar(80);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 220 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
sun.shadow.radius = 2.5;
scene.add(hemi, sun, sun.target);

// Hvor sterkt himmellyset er når normalen peker mot sola (se paint.ts)
{
  const w = sunDirection.y * 0.5 + 0.5;
  const amb = new THREE.Color('#5d8a45').lerp(new THREE.Color('#d6ecff'), w).multiplyScalar(1.25);
  paintUniforms.uAmbRef.value = (amb.r + amb.g + amb.b) / 3;
  paintUniforms.uSunRef.value = 2.6;
}

const sky = createPaintedSky(sunDirection);
scene.add(sky);

// --- Bakken: myke bakker -----------------------------------------------------
const river = createRiver(sunDirection);
scene.add(river.group);

const grassMat = paintedMaterial({ palette: GRASS_PALETTE, wind: 'grass', upNormal: true, wrap: 0.3, soft: 0.1, translucency: 0.25, shade: 0.5 }, { side: THREE.DoubleSide });
{
  const geo = new THREE.PlaneGeometry(2, 2, 360, 360);
  geo.rotateX(-Math.PI / 2);
  const p = geo.getAttribute('position');
  // Tett rutenett rundt treet og elva, grovere langt unna
  const spread = (u: number): number => 320 * (0.22 * u + 0.78 * u * u * u);
  const blade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const gx = spread(p.getX(i)) - 7;
    const gz = spread(p.getZ(i)) - 8;
    p.setXYZ(i, gx, groundAt(gx, gz), gz);
    blade.set([0.12, 0.5, 0], i * 3);
  }
  geo.setAttribute('aBlade', new THREE.BufferAttribute(blade, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, grassMat);
  ground.receiveShadow = true;
  scene.add(ground);
}

// --- Gress: tett, lavt og mykt -------------------------------------------------
function createGrass(count: number, radius: number): THREE.InstancedMesh {
  // Ett strå: bredt nederst, spisst øverst, tre ledd så det kan bøye seg
  const w = 0.5;
  const v = [-w, 0, 0, w, 0, 0, -w * 0.75, 0.45, 0, w * 0.75, 0.45, 0, -w * 0.4, 0.8, 0, w * 0.4, 0.8, 0, 0, 1, 0];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const blade: number[] = [];
  for (let i = 0; i < 7; i++) blade.push(v[i * 3 + 1]!, 0.5, 1);
  geo.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(21).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  const mesh = new THREE.InstancedMesh(geo, grassMat, count);
  const rng = createRng(21);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const t = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * radius;
    const x = Math.cos(a) * r - 6;
    const z = Math.sin(a) * r - 4;
    if (isBlocked(x, z)) {
      mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
      continue;
    }
    // Høyere tuer her og der
    const tuft = valueNoise2D(x * 0.25, z * 0.25, 9);
    const h = range(rng, 0.16, 0.3) * (0.75 + tuft * 0.9);
    e.set(range(rng, -0.25, 0.25), rng() * Math.PI * 2, range(rng, -0.25, 0.25));
    q.setFromEuler(e);
    s.set(range(rng, 0.07, 0.12), h, 1);
    t.set(x, groundAt(x, z) - 0.02, z);
    m.compose(t, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.name = 'grass';
  return mesh;
}
const params = new URLSearchParams(location.search);
const grass = createGrass(Number(params.get('grass') ?? 340000), 42);
scene.add(grass);

// --- Blomster: små fargeklatter i enga ---------------------------------------
{
  const geo = new THREE.CircleGeometry(0.05, 6);
  geo.rotateX(-Math.PI / 2);
  const flowers = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }), 1400);
  const rng = createRng(33);
  const m = new THREE.Matrix4();
  const colors = ['#ffffff', '#fff3a8', '#ffd24a', '#ffb7d9', '#bfe0ff'];
  for (let i = 0; i < flowers.count; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 34;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // Blomstene står i flekker, ikke jevnt utover
    const patch = valueNoise2D(x * 0.12, z * 0.12, 17);
    const k = patch > 0.55 && !isBlocked(x, z, 0.3) ? range(rng, 0.7, 1.5) : 0;
    m.makeScale(k, k, k).setPosition(x, groundAt(x, z) + 0.27, z);
    flowers.setMatrixAt(i, m);
    flowers.setColorAt(i, new THREE.Color(colors[Math.floor(rng() * colors.length)]!));
  }
  scene.add(flowers);
}

// --- Trollmannen, for å vise størrelsen --------------------------------------
const wizard = new WizardModel({ gender: 'boy', weapon: 'staff' });
wizard.root.position.set(3.2, groundAt(3.2, 2.4), 2.4);
wizard.root.rotation.y = -0.9;
wizard.root.traverse((o) => {
  o.castShadow = true;
});
scene.add(wizard.root);

// --- Trær ----------------------------------------------------------------------
const mats = new PaintedTreeMaterials();
let style: CrownStyle = (params.get('style') as CrownStyle) ?? 'airy';
let seed = Number(params.get('seed') ?? 6);
let forestOn = params.get('forest') === '1';
let windOn = params.get('wind') !== '0';
let mainTree: THREE.Group | null = null;
let mainGeo: PaintedTreeGeometry | null = null;
const forest = new THREE.Group();
scene.add(forest);

function disposeGeo(g: PaintedTreeGeometry): void {
  g.trunk.dispose();
  g.leaves.dispose();
}

function rebuildMain(): void {
  if (mainTree) scene.remove(mainTree);
  if (mainGeo) disposeGeo(mainGeo);
  mainGeo = buildPaintedTree({ height: 15, trunkRadius: 0.8, style, seed });
  mainTree = createPaintedTree(mainGeo, mats);
  mainTree.position.y = groundAt(0, 0);
  scene.add(mainTree);
}

let forestGeos: PaintedTreeGeometry[] = [];
function rebuildForest(): void {
  forest.clear();
  for (const g of forestGeos) disposeGeo(g);
  forestGeos = [];
  if (!forestOn) return;
  // Som i spillet: noen få former som deles, skaleres og snus
  for (let i = 0; i < 6; i++) forestGeos.push(buildPaintedTree({ height: 12 + i * 1.4, trunkRadius: 0.62 + i * 0.06, style: i % 2 ? 'dense' : style, seed: 100 + i }));
  const rng = createRng(77);
  const spots: { x: number; z: number }[] = [];
  let tries = 0;
  while (spots.length < 90 && tries++ < 5000) {
    const a = rng() * Math.PI * 2;
    const r = range(rng, 16, 95);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 7) || isBlocked(x, z, 3.5)) continue;
    spots.push({ x, z });
    const tree = createPaintedTree(forestGeos[Math.floor(rng() * forestGeos.length)]!, mats);
    tree.position.set(x, groundAt(x, z), z);
    tree.rotation.y = rng() * Math.PI * 2;
    tree.scale.setScalar(range(rng, 0.85, 1.25));
    forest.add(tree);
  }
}

// --- Kamera og knapper -----------------------------------------------------------
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-11, 4, -18);
controls.maxPolarAngle = Math.PI * 0.53;
controls.minDistance = 2;
controls.maxDistance = 120;
camera.position.set(-1, 4.5, 25);
controls.update();

const panel = document.getElementById('panel')!;
const stats = document.createElement('div');
stats.id = 'stats';
function button(label: string, isOn: () => boolean, click: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', () => {
    click();
    refresh();
  });
  (b as unknown as { sync: () => void }).sync = () => b.classList.toggle('on', isOn());
  return b;
}
const buttons: HTMLButtonElement[] = [];
function row(...bs: HTMLButtonElement[]): void {
  const r = document.createElement('div');
  r.className = 'row';
  r.append(...bs);
  buttons.push(...bs);
  panel.append(r);
}
function refresh(): void {
  for (const b of buttons) (b as unknown as { sync: () => void }).sync();
}
row(
  button('Airy crown', () => style === 'airy', () => ((style = 'airy'), rebuildMain())),
  button('Dense crown', () => style === 'dense', () => ((style = 'dense'), rebuildMain())),
);
row(button('New shape', () => false, () => (seed++, rebuildMain())));
row(
  button('One tree', () => !forestOn, () => ((forestOn = false), rebuildForest())),
  button('Forest (90 trees)', () => forestOn, () => ((forestOn = true), rebuildForest())),
);
row(button('Wind', () => windOn, () => (windOn = !windOn)));
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'Drag to look around, scroll to zoom, right-drag to move. The wizard is there for scale.';
panel.append(hint);

if (params.get('ui') === '0') panel.style.display = 'none';
rebuildMain();
rebuildForest();
refresh();

window.addEventListener('resize', () => {
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight);
});

const clock = new THREE.Clock();
let frames = 0;
let acc = 0;
let wind = 0.5;
function frame(): void {
  const dt = Math.min(clock.getDelta(), 0.1);
  wind += ((windOn ? 0.5 : 0) - wind) * Math.min(1, dt * 2);
  paintUniforms.uTime.value += dt;
  paintUniforms.uWind.value.z = wind;
  (sky.material as THREE.ShaderMaterial).uniforms.uTime!.value += dt;
  river.update(dt, renderer.domElement.height, camera.fov);
  controls.update();
  renderer.render(scene, camera);
  frames++;
  acc += dt;
  if (acc >= 0.5) {
    const info = renderer.info.render;
    stats.textContent = `${Math.round(frames / acc)} fps\n${(info.triangles / 1000).toFixed(0)}k triangles · ${info.calls} draw calls\n${mainGeo?.cards ?? 0} leaf dabs in this tree`;
    frames = 0;
    acc = 0;
  }
  requestAnimationFrame(frame);
}
frame();

(window as unknown as { __preview: unknown }).__preview = { camera, controls, scene, renderer, sun, ready: true };
