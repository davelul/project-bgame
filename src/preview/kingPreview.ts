/**
 * Forhåndsvisning av Slimkongen (åpnes med `npm run king`): utseendet, alle
 * angrepene, fase to og delingen når han dør. Det er den samme kongen som i
 * spillet, med de samme reglene og tidene; bare verden rundt er forenklet til
 * en flat eng, og trollmannslærlingen står der som mål og for størrelsen.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import type { KingSounds } from '../audio/KingSounds';
import { createRng, range } from '../core/random';
import { KingPuddles } from '../enemies/KingPuddles';
import { KING } from '../enemies/kingMath';
import type { Monster, MonsterWorld } from '../enemies/Monster';
import { SlimeKing, type KingForce } from '../enemies/SlimeKing';
import { INNER_COLORS } from '../enemies/slimeKing/KingModel';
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
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 90 });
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

// --- Bakken: en flat eng som følger med kongen ----------------------------------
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

// --- Verden rundt kongen ------------------------------------------------------------
const physics = await PhysicsWorld.create();
const goo = new Particles(1500, false);
const dust = new Particles(1400, false);
scene.add(goo.points, dust.points);
const sizeParticles = () => {
  goo.setViewportHeight(view.clientHeight * renderer.getPixelRatio(), camera.fov);
  dust.setViewportHeight(view.clientHeight * renderer.getPixelRatio(), camera.fov);
};
sizeParticles();
const puddles = new KingPuddles();
scene.add(puddles.mesh);
const quiet = new Proxy({}, { get: () => () => {} }) as unknown as KingSounds;
const rng = createRng(5);

// Trollmannen: står foran kongen, løper unna når han blir truffet, og kan bli slukt
const who = new Apprentice();
scene.add(who.group);
const player = new THREE.Vector3(0, 0, 9);
const goal = new THREE.Vector3(0, 0, 9);
let held: Monster | null = null;
let heldT = 0;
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
  grabPlayer: (by) => {
    held = by;
    heldT = 0;
    return true;
  },
  hurtHeld: () => {},
  holdAt: () => {},
  releasePlayer: (at, kx, kz) => {
    held = null;
    player.set(at.x, 0, at.z);
    const n = Math.hypot(kx, kz) || 1;
    goal.set(at.x + (kx / n) * 6, 0, at.z + (kz / n) * 6);
  },
  goo,
  dust,
  shake: (amount) => (shake = Math.max(shake, amount)),
};

let kings: SlimeKing[] = [];
const dying: SlimeKing[] = [];
function spawn(at: THREE.Vector3, hp: number, opts: ConstructorParameters<typeof SlimeKing>[5] = {}): SlimeKing {
  const k = new SlimeKing(physics, at, hp, quiet, rng, opts);
  k.auto = false;
  k.boss = true;
  k.spawnPuddle = (x, z, r, color, w) => puddles.add(x, z, r, color, w);
  k.spawnMinion = (p, vel) => spit(p, vel);
  scene.add(k.root, k.fx);
  kings.push(k);
  return k;
}
function remove(k: SlimeKing): void {
  scene.remove(k.root, k.fx);
  physics.unlink(k.body);
  physics.world.removeRigidBody(k.body);
  k.dispose();
}
function reset(): void {
  for (const k of [...kings, ...dying]) remove(k);
  kings = [];
  dying.length = 0;
  for (const m of minions) scene.remove(m.mesh);
  minions.length = 0;
  puddles.clear();
  held = null;
  spawn(new THREE.Vector3(0, 0, 0), 1000);
  player.set(0, 0, 9);
  goal.copy(player);
}

// Småslimene han spytter ut: her bare klumper som spretter bortover og blir borte
const minionGeo = new THREE.SphereGeometry(1, 16, 12);
const minions: { mesh: THREE.Mesh; v: THREE.Vector3; t: number }[] = [];
function spit(p: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }): void {
  const color = INNER_COLORS[Math.floor(rng() * 4)]!;
  const mesh = new THREE.Mesh(minionGeo, solidPaint(color, { gloss: 1, rim: 0.5, wrap: 0.75, shade: 0.6 }));
  mesh.castShadow = true;
  mesh.position.set(p.x, p.y, p.z);
  scene.add(mesh);
  minions.push({ mesh, v: new THREE.Vector3(vel.x, vel.y, vel.z), t: 0 });
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 2;
controls.maxDistance = 70;
controls.maxPolarAngle = Math.PI * 0.52;

type Cam = 'front' | 'face' | 'side' | 'top' | 'wide';
const CAMS: Record<Cam, { label: string; pos: [number, number, number]; target: [number, number, number] }> = {
  front: { label: 'Front', pos: [4.5, 4.2, 15], target: [0, 1.9, 0] },
  face: { label: 'Face', pos: [1.5, 2.8, 8], target: [0, 2.1, 0] },
  side: { label: 'Side', pos: [16, 3.6, 3], target: [0, 1.9, 2] },
  top: { label: 'Game view', pos: [0, 15, -17], target: [0, 1, 3] },
  wide: { label: 'Wide', pos: [14, 12, 30], target: [0, 1, 0] },
};
let cam: Cam = 'front';
const focus = new THREE.Vector3();
function setCam(c: Cam): void {
  cam = c;
  // Kameraene står i forhold til dit kongen ser
  const yaw = kings[0]?.facing ?? 0;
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

type Action = 'idle' | 'hop' | 'jump' | 'spit' | 'swallow' | 'fix' | 'rage' | 'die' | 'reset';
let chosen: Action = 'idle';
/** Gjentar det valgte angrepet etter en liten pause. */
let again = 0;
function act(name: Action): void {
  if (name === 'reset') {
    reset();
    return;
  }
  if (name === 'idle') return;
  if (name === 'die') {
    for (const k of kings) k.damage(1e9);
    return;
  }
  for (const k of kings) {
    if (name === 'swallow') {
      if (k.small) continue;
      // Stiller trollmannen rett foran ham, så han rekker å sluke
      const c = k.centre();
      const a = Math.atan2(player.x - c.x, player.z - c.z);
      player.set(c.x + Math.sin(a) * (k.radius + 2.6), 0, c.z + Math.cos(a) * (k.radius + 2.6));
      goal.copy(player);
    }
    k.force(name as KingForce);
  }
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
  ['2', 'hop', 'Hop'],
  ['3', 'jump', 'Big jump + shockwave'],
  ['4', 'spit', 'Spit'],
  ['5', 'swallow', 'Swallow + burp'],
  ['6', 'fix', 'Fix crown'],
  ['7', 'rage', 'Phase 2: rage'],
  ['8', 'die', 'Death: split'],
  ['0', 'reset', 'Reset'],
];
for (const [key, name, label] of KEYS) {
  const b = button('', () => (name === 'rage' ? kings.some((k) => k.raging && !k.small) : chosen === name), () => choose(name));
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
hint.textContent = 'Drag to look around, scroll to zoom. The chosen attack repeats by itself. In phase 2 the big jump becomes a triple jump. After the split, the buttons control both small kings.';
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
const move = new THREE.Vector3();
const vel = new THREE.Vector3();
const last = new THREE.Vector3();
function step(dt: number): void {
  paintUniforms.uTime.value += dt;
  (sky.material as THREE.ShaderMaterial).uniforms.uTime!.value += dt;

  // Reglene går i faste steg, som i spillet
  carry += dt;
  while (carry >= STEP - 1e-9) {
    carry -= STEP;
    for (const k of [...kings, ...dying]) k.fixedUpdate(STEP, world);
    puddles.step(STEP, world);
    physics.step(STEP);
    // Inni magen: trollmannen kaster formler for å komme seg ut
    if (held) {
      heldT += STEP;
      if (heldT > 0.75) {
        heldT = 0;
        (held as SlimeKing).struggle();
      }
    }
    // De som dør: den store deler seg i to små
    for (let i = kings.length - 1; i >= 0; i--) {
      const k = kings[i]!;
      if (!k.dead) continue;
      kings.splice(i, 1);
      dying.push(k);
      if (k.small) continue;
      const c = k.centre();
      shake = Math.max(shake, 0.6);
      for (const side of [-1, 1]) {
        const kid = spawn(new THREE.Vector3(c.x, 0, c.z), k.maxHp * KING.splitShare, { small: true, crown: side < 0, sulky: side > 0 });
        const a = Math.atan2(player.x - c.x, player.z - c.z) + side * Math.PI * 0.5;
        kid.launch(c.x + Math.sin(a) * 5, c.z + Math.cos(a) * 5, world);
      }
    }
    for (let i = dying.length - 1; i >= 0; i--) {
      if (dying[i]!.deadT < dying[i]!.linger) continue;
      remove(dying[i]!);
      dying.splice(i, 1);
    }
  }
  physics.sync(carry / STEP);

  // Gjentar angrepet når alle er ledige igjen
  const free = kings.length > 0 && kings.every((k) => k.idle);
  if (free && chosen !== 'idle' && chosen !== 'die') {
    again += dt;
    if (again > (chosen === 'hop' ? 0.5 : 1.3)) {
      again = 0;
      act(chosen);
    }
  } else again = 0;

  // Trollmannen holder avstand: for nær eller for langt unna, så løper han til et nytt sted
  const lead = kings[0];
  if (lead) {
    const c = lead.centre();
    const d = Math.hypot(player.x - c.x, player.z - c.z);
    const gd = Math.hypot(goal.x - c.x, goal.z - c.z);
    if (!held && free && (gd < lead.radius + 4 || gd > 13) && chosen !== 'swallow') {
      const a = Math.atan2(player.x - c.x, player.z - c.z) + 0.5;
      goal.set(c.x + Math.sin(a) * 9, 0, c.z + Math.cos(a) * 9);
    }
    void d;
  }
  last.copy(player);
  if (held) {
    const c = held.centre();
    player.set(c.x, 0.5, c.z);
  } else {
    move.copy(goal).sub(player).setY(0);
    const d = move.length();
    if (d > 0.05) player.addScaledVector(move, Math.min(1, (7.5 * dt) / d));
    player.y = 0;
  }
  vel.copy(player).sub(last).divideScalar(Math.max(dt, 1e-4));
  who.group.visible = showWizard;
  who.group.position.copy(player);
  const speed = Math.hypot(vel.x, vel.z);
  if (speed > 0.5 && !held) who.group.rotation.y = Math.atan2(-vel.x, -vel.z);
  else if (lead) {
    const c = lead.centre();
    who.group.rotation.y = Math.atan2(-(c.x - player.x), -(c.z - player.z));
  }
  who.setState(held ? 'hover' : speed > 0.5 ? 'run' : 'idle');
  who.update(dt);

  for (let i = minions.length - 1; i >= 0; i--) {
    const m = minions[i]!;
    m.t += dt;
    m.v.y -= 22 * dt;
    m.mesh.position.addScaledVector(m.v, dt);
    const r = 0.42 * Math.min(1, m.t * 6) * Math.min(1, (2.6 - m.t) * 3);
    if (m.mesh.position.y < r * 0.7) {
      m.mesh.position.y = r * 0.7;
      m.v.y = Math.abs(m.v.y) * 0.45;
      m.v.x *= 0.7;
      m.v.z *= 0.7;
    }
    const stretch = 1 + Math.max(-0.3, Math.min(0.35, m.v.y * 0.03));
    m.mesh.scale.set(r / Math.sqrt(stretch), r * 0.85 * stretch, r / Math.sqrt(stretch));
    if (m.t > 2.6) {
      scene.remove(m.mesh);
      (m.mesh.material as THREE.Material).dispose();
      minions.splice(i, 1);
    }
  }

  for (const k of [...kings, ...dying]) k.update(dt, camera);
  goo.update(dt);
  dust.update(dt);
  shake *= Math.exp(-5 * dt);

  // Kameraet, sola og gresset følger kongen bortover enga
  if (lead) {
    const c = lead.centre();
    move.set(c.x, 0, c.z).sub(focus).multiplyScalar(Math.min(1, dt * 3));
    focus.add(move);
    camera.position.add(move);
    controls.target.add(move);
  }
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
  kings: () => kings,
  manual: () => (auto = false),
  play: (name: Action) => choose(name),
  /** Venter til han er ledig igjen. */
  settle: () => {
    chosen = 'idle';
    for (let i = 0; i < 600 && !(kings.length > 0 && kings.every((k) => k.idle)); i++) step(1 / 60);
  },
  advance: (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += 1 / 60) step(1 / 60);
  },
};
