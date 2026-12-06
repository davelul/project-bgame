/**
 * Forhåndsvisning av trylleformlene (åpnes med `npm run spells`): lærlingen
 * kaster mot en stein, med de samme kastebevegelsene, prosjektilene og
 * treffene som i spillet. Bare verden rundt er forenklet til en flat eng.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import type { MagicSounds } from '../audio/MagicSounds';
import type { FireSounds } from '../audio/FireSounds';
import type { SolarBeamSounds } from '../audio/SolarBeamSounds';
import { CutEffects } from '../magic/CutEffects';
import { CutMagic } from '../magic/CutMagic';
import { CUT } from '../magic/cutMath';
import { Fireball } from '../magic/Fireball';
import { FireCast } from '../magic/FireCast';
import { ArcaneOrbs } from '../magic/ArcaneOrbs';
import { ARCANE_ORBS } from '../magic/arcaneOrbsMath';
import { ChainSpark } from '../magic/ChainSpark';
import { ChainSparkCaster } from '../magic/chainSparkCast';
import { CHAIN_SPARK, sparkJumps } from '../magic/chainSparkMath';
import { RootSpikes } from '../magic/RootSpikes';
import { RootSpikesCaster } from '../magic/rootSpikesCast';
import { ROOT_SPIKES } from '../magic/rootSpikesMath';
import { SPELLS } from '../magic/spells';
import { FireGround } from '../magic/FireGround';
import { FIRE_GROUND } from '../magic/fireGroundMath';
import { FORCE_EXPLOSION, STAGGER } from '../magic/blast';
import { blastListeners } from '../magic/push';
import { ForceBlast } from '../magic/ForceBlast';
import { SolarBeam } from '../magic/SolarBeam';
import { AudioEngine } from '../audio/AudioEngine';
import { GravitySounds } from '../audio/GravitySounds';
import { DemonSkullSounds } from '../audio/DemonSkullSounds';
import { DemonSkullSpell } from '../magic/DemonSkullSpell';
import { blastInterval, type SkullTier } from '../magic/demonSkullMath';
import { GravityCrush } from '../magic/GravityCrush';
import { COLUMN_HEIGHT, GravityFx } from '../magic/GravityFx';
import { GRAVITY, GRAVITY_T } from '../magic/gravityMath';
import { Slime } from '../enemies/Slime';
import { grassMaterial, grassTuft } from '../world/Grass';
import { PostFx } from '../render/PostFx';
import { Eclipse } from '../magic/Eclipse';
import { EclipseFx, KIT_HEIGHT, rockGeometry, TreeKit, type EclipseSource } from '../magic/EclipseFx';
import { ECLIPSE, ECLIPSE_T, type EclipseCam, type EclipseScreen } from '../magic/eclipseMath';
import { lineMaterial, ramp } from '../player/apprentice/build';
import type { Monster } from '../enemies/Monster';
import { Monsters } from '../enemies/Monsters';
import type { MonsterWorld } from '../enemies/Monster';
import { SPIDER_COLORS } from '../enemies/Spider';
import { Troll, TROLL_SKINS } from '../enemies/Troll';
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
// Den brennende bakken etter en Fireball (bakken her er flat)
const emberSparks = new Particles(1500, true);
const fireGround = new FireGround(emberSparks, { groundAt: () => 0 });
scene.add(fireGround.group, emberSparks.points);
fireball.onImpact = (point) => {
  if (point.y <= FIRE_GROUND.maxHeight) fireGround.ignite(point.x, point.z, FIRE_GROUND.radius, FIRE_GROUND.dps, FIRE_GROUND.duration);
};
// Force Blast gir Stagger, og smellene skader monstrene i flokk-scenene
blast.explosion = { ...FORCE_EXPLOSION, stagger: { bonus: STAGGER.bonus, seconds: STAGGER.seconds } };
blastListeners.push((point, e) => {
  swarm.blast(point, e);
  monsters.blast(point, e);
});
const solarSparks = new Particles(1200, true);
const solarBeam = new SolarBeam(physics, quiet as unknown as SolarBeamSounds, solarSparks, self);
scene.add(solarBeam.group, solarSparks.points);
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
solarBeam.onTick = (from, to, radius, dmg, push) => {
  swarm.beam(from, to, radius, dmg, push);
  monsters.beam(from, to, radius, dmg, push);
};
const HOME = new THREE.Vector3();
const nothing = () => {};
const monsterWorld: MonsterWorld = { physics, rng: Math.random, player: HOME, playerAlive: false, groundAt: () => 0, burningAt: () => false, fireAt: (x, z) => fireGround.burnAt(x, z), hurtPlayer: nothing, slowPlayer: nothing, knockPlayer: nothing, playerMaxHp: 100, grabPlayer: () => false, hurtHeld: nothing, holdAt: nothing, releasePlayer: nothing, goo, dust: goo, shake: nothing };
const swarmWorld: SwarmWorld = { player: HOME, playerAlive: false, groundAt: () => 0, blockedAt: () => false, burningAt: () => false, fireAt: (x, z) => fireGround.burnAt(x, z), hurtPlayer: nothing, shield: null };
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

// --- Eclipse: en skog å rive opp, og monstre over hele enga -------------------------
const eclipse = new Eclipse();
const eclipseFx = new EclipseFx(() => 0);
scene.add(eclipseFx.group);
const ECL_TARGET = new THREE.Vector3(0, 0, -32);
const forestTrees: { x: number; z: number; h: number }[] = [];
const forestRocks: { x: number; z: number; r: number }[] = [];
{
  const rng = createRng(31);
  // Trær rundt enga (ikke i veien for utsikten mot der planeten treffer)
  while (forestTrees.length < 56) {
    const a = rng() * Math.PI * 2;
    const d = 9 + Math.pow(rng(), 0.7) * 70;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d - 14;
    if (Math.abs(x) < 7 && z < 4 && z > -40) continue;
    if (forestTrees.some((t) => Math.hypot(t.x - x, t.z - z) < 3.5)) continue;
    if (forestTrees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) continue;
    forestTrees.push({ x, z, h: 9 + rng() * 7 });
  }
  while (forestRocks.length < 60) {
    const a = rng() * Math.PI * 2;
    const d = 5 + Math.pow(rng(), 0.8) * 40;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d - 12;
    if (Math.abs(x) < 2.5 && z < 2 && z > -12) continue;
    forestRocks.push({ x, z, r: 0.35 + rng() * rng() * 1.3 });
  }
}
/** Trær som sjokkbølgen har veltet: hvor lenge siden, og hvilken vei de faller. */
const felled = new Map<number, { t: number; time: number; axis: THREE.Vector3; yaw: number }>();
const toonV = () => new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
const rockGeo = rockGeometry(5);
const treeKit = new TreeKit();
const forestGroup = new THREE.Group();
const forestObjs = forestTrees.map((t, i) => {
  const tree = treeKit.make(i * 7 + 1);
  tree.position.set(t.x, 0, t.z);
  tree.rotation.y = i * 2.4;
  forestGroup.add(tree);
  return tree;
});
const forestStones = new THREE.InstancedMesh(rockGeo, toonV(), forestRocks.length);
const forestStoneLines = new THREE.InstancedMesh(rockGeo, lineMaterial('#2c241e', 0.035), forestRocks.length);
forestStones.castShadow = forestStones.receiveShadow = true;
const placeForest = (show: boolean) => {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  felled.clear();
  forestTrees.forEach((t, i) => {
    forestObjs[i]!.scale.setScalar(t.h / KIT_HEIGHT);
    forestObjs[i]!.rotation.set(0, i * 2.4, 0);
    forestObjs[i]!.visible = show;
  });
  forestRocks.forEach((r, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7);
    m.compose(new THREE.Vector3(r.x, r.r * 0.35, r.z), q, new THREE.Vector3().setScalar(show ? r.r : 1e-4));
    forestStones.setMatrixAt(i, m);
    forestStoneLines.setMatrixAt(i, m);
  });
  for (const x of [forestStones, forestStoneLines]) {
    x.instanceMatrix.needsUpdate = true;
    x.computeBoundingSphere();
  }
};
placeForest(true);
scene.add(forestGroup, forestStones, forestStoneLines);
forestGroup.visible = forestStones.visible = forestStoneLines.visible = false;
const hideOne = (mesh: THREE.InstancedMesh, lines: THREE.InstancedMesh, i: number) => {
  const m = new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4);
  mesh.setMatrixAt(i, m);
  lines.setMatrixAt(i, m);
  mesh.instanceMatrix.needsUpdate = lines.instanceMatrix.needsUpdate = true;
};
eclipseFx.cb = {
  uproot: (s) => {
    if (s.index === undefined) return;
    if (s.kind === 'tree') forestObjs[s.index]!.visible = false;
    else hideOne(forestStones, forestStoneLines, s.index);
  },
  dust: (x, y, z, size) => {
    for (let i = 0; i < 10 + size * 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 3;
      goo.spawn({ x, y: y + 0.2, z, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 4, vz: Math.sin(a) * sp, color: new THREE.Color(Math.random() < 0.6 ? '#7a5a3c' : '#a08868'), life: 0.6 + Math.random() * 0.6, size: 0.15 + Math.random() * 0.2, gravity: 9 });
    }
  },
};
function eclipseSources(): EclipseSource[] {
  const out: EclipseSource[] = [];
  forestTrees.forEach((t, i) => {
    if (Math.hypot(t.x, t.z) < ECLIPSE.gatherRadius && out.filter((o) => o.kind === 'tree').length < ECLIPSE.maxTrees) out.push({ kind: 'tree', x: t.x, y: 0, z: t.z, size: t.h, index: i });
  });
  forestRocks.forEach((r, i) => {
    if (Math.hypot(r.x, r.z) < ECLIPSE.gatherRadius) out.push({ kind: 'rock', x: r.x, y: r.r * 0.35, z: r.z, size: r.r * 1.6, index: i });
  });
  // Og jord og stein som rives opp av bakken der det ikke står noe
  const rng = createRng(9);
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2;
    const d = 6 + rng() * 26;
    out.push({ kind: 'rock', x: Math.cos(a) * d, y: 0, z: Math.sin(a) * d - 10, size: 0.5 + rng() * 1.1 });
  }
  return out;
}
const hitBosses = new Set<Monster>();
let eclipseKind: 'full' | 'break' = 'full';
let eclipseDark = 0;
const eclCam: EclipseCam = { weight: 0, pitch: 0, back: 4.4, fov: 0 };
const eclScreen: EclipseScreen = { sun: 0, lens: 0, lines: 0, duo: 0, invert: 0, flash: 0, aberr: 0, shock: 0, shockAmount: 0 };
const fellQ = new THREE.Quaternion();
const fellYaw = new THREE.Quaternion();
const UP_Y = new THREE.Vector3(0, 1, 0);
/** Bølgen er kommet `r` m ut fra nedslaget: trærne den når knekker og deiser i bakken, bort fra smellet. */
function fellForest(r: number, dt: number): void {
  forestTrees.forEach((t, i) => {
    const obj = forestObjs[i]!;
    if (!obj.visible || felled.has(i)) return;
    const dx = t.x - ECL_TARGET.x;
    const dz = t.z - ECL_TARGET.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > r) return;
    felled.set(i, { t: 0, time: 0.5 + t.h * 0.02 + Math.random() * 0.25, axis: new THREE.Vector3(dz / d, 0, -dx / d), yaw: i * 2.4 });
  });
  for (const [i, f] of felled) {
    f.t += dt;
    const k = Math.min(1, f.t / f.time);
    fellQ.setFromAxisAngle(f.axis, 1.5 * Math.pow(k, 1.9));
    forestObjs[i]!.quaternion.copy(fellQ).multiply(fellYaw.setFromAxisAngle(UP_Y, f.yaw));
  }
}
function populateWide(): void {
  monsters.clear();
  swarm.clear();
  const rng = Math.random;
  for (let i = 0; i < 4; i++) monsters.spawnTroll(TROLL_SKINS[i % TROLL_SKINS.length]!, new THREE.Vector3(-14 + i * 9, 0.1, -26 - rng() * 14), rng);
  for (let i = 0; i < 6; i++) monsters.spawnSpider(SPIDER_COLORS[i % SPIDER_COLORS.length]!, new THREE.Vector3(-20 + i * 8, 0.1, -14 - rng() * 30), rng);
  const cols = ['#6fd36a', '#58c7e8', '#f28fd0', '#f2c94c'];
  for (let i = 0; i < 10; i++) monsters.spawnSlime(rng() < 0.5 ? 2 : 1, cols[i % 4]!, new THREE.Vector3(-24 + rng() * 48, 0.1, -8 - rng() * 40), rng);
  const kinds = ['slimeling', 'spiderling', 'beetle'] as const;
  for (let i = 0; i < 160; i++) swarm.spawn(kinds[i % 3]!, -30 + Math.random() * 60, 0, -4 - Math.random() * 50);
}

// --- Gravity Crush: en eng med ekte gress, og monstre som står i sonen ----------------
const gravity = new GravityCrush();
const gravityFx = new GravityFx(() => 0);
// Lyden låses opp av første klikk eller tastetrykk (de andre formlene er stille her)
const audioEngine = new AudioEngine();
const gravitySounds = new GravitySounds(audioEngine);
let soundOn = true;
scene.add(gravityFx.group);
/** Der sonen legges (til høyre foran magikeren, klar av steinen), og hvor han må snu seg for å se dit. */
const GRAV_AT = new THREE.Vector3(6.0, 0, -7.2);
const GRAV_YAW = Math.atan2(-GRAV_AT.x, -GRAV_AT.z);
const meadow = (() => {
  const rng = createRng(77);
  const n = 70000;
  const mesh = new THREE.InstancedMesh(grassTuft(rng), grassMaterial(), n);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * 30;
    const x = GRAV_AT.x * 0.6 + Math.cos(a) * d;
    const z = GRAV_AT.z * 0.6 + Math.sin(a) * d;
    e.set((rng() - 0.5) * 0.24, rng() * Math.PI * 2, (rng() - 0.5) * 0.24);
    const tall = (0.2 + rng() * 0.14) * (0.75 + (Math.sin(x * 0.31) * Math.sin(z * 0.27 + 1.3) * 0.5 + 0.5) * 0.9);
    const k = 0.85 + rng() * 0.5;
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, -0.02, z), q.setFromEuler(e), new THREE.Vector3(k, tall, k)));
    mesh.setColorAt(i, c.set('#6aa548').offsetHSL((rng() - 0.5) * 0.03, 0, (rng() - 0.5) * 0.09));
  }
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
})();
/** Skogen bak enga (som i spillet står formelen sjelden mot åpen himmel). Bygges første gang den trengs. */
const gravForest = new THREE.Group();
gravForest.visible = false;
scene.add(gravForest);
function growGravForest(): void {
  if (gravForest.children.length) return;
  const rng = createRng(53);
  const spots: { x: number; z: number }[] = [];
  let tries = 0;
  while (spots.length < 34 && tries++ < 4000) {
    const a = rng() * Math.PI * 2;
    const d = 13 + Math.pow(rng(), 0.8) * 42;
    const x = GRAV_AT.x + Math.cos(a) * d;
    const z = GRAV_AT.z + Math.sin(a) * d;
    // Ikke mellom kameraet og sonen, og ikke for tett
    if (Math.hypot(x, z) < 11 || (z > -2 && x < 14 && x > -22)) continue;
    if (spots.some((t) => Math.hypot(t.x - x, t.z - z) < 6)) continue;
    spots.push({ x, z });
    const tree = treeKit.make(spots.length * 11 + 3);
    tree.position.set(x, 0, z);
    tree.rotation.y = rng() * Math.PI * 2;
    tree.scale.setScalar((15 + rng() * 11) / KIT_HEIGHT);
    gravForest.add(tree);
  }
}
monsters.onCrushed = (m, x, _y, z, died) => {
  if (died && m instanceof Slime) gravityFx.splat(x, z, new THREE.Color(m.color), m.radius * 2.6);
};
swarm.onCrushed = (kind, x, _y, z, color, size, died) => {
  if (died && kind === 'slimeling') gravityFx.splat(x, z, color, 0.75 * size);
};
/** Monstrene som står i sonen: troll, edderkopper og slim i fire farger, pluss småkryp. */
function populateZone(packed: boolean): void {
  monsters.clear();
  swarm.clear();
  const rng = Math.random;
  const at = (dx: number, dz: number) => new THREE.Vector3(GRAV_AT.x + dx, 0.1, GRAV_AT.z + dz);
  if (!packed) {
    monsters.spawnTroll(TROLL_SKINS[0]!, at(1.2, -2.9), rng);
    monsters.spawnSpider(SPIDER_COLORS[0]!, at(-2.9, -1.0), rng);
    monsters.spawnSpider(SPIDER_COLORS[2 % SPIDER_COLORS.length]!, at(3.4, 0.2), rng);
    monsters.spawnSpider(SPIDER_COLORS[1 % SPIDER_COLORS.length]!, at(0.2, 0.9), rng);
    monsters.spawnSlime(1, '#6fd36a', at(-1.6, 2.6), rng);
    monsters.spawnSlime(1, '#f08bd0', at(2.2, 2.4), rng);
    monsters.spawnSlime(1, '#5fb8f0', at(-1.2, -2.4), rng);
    monsters.spawnSlime(1, '#f5a04a', at(3.6, -2.4), rng);
  }
  const kinds = ['slimeling', 'spiderling', 'beetle'] as const;
  const n = packed ? 80 : 7;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * (packed ? 6.2 : 4.4);
    swarm.spawn(kinds[packed ? i % 3 : (i % 2) * 2]!, GRAV_AT.x + Math.cos(a) * d, 0, GRAV_AT.z + Math.sin(a) * d, 1);
  }
}
/** Hvor langt han er kommet: −1 = venter, ellers sekunder han har siktet. */
let gravAim = -1;

// --- Regissøren ---------------------------------------------------------------------
type Spell = 'force' | 'forcePack' | 'fire' | 'firePack' | 'orbs' | 'spark' | 'roots' | 'fizzle' | 'cutSide' | 'cutDiagonal' | 'cutDown' | 'eclipse' | 'eclipseBreak' | 'solar' | 'gravity' | 'gravityPack' | 'skull';
const isGravity = () => spell === 'gravity' || spell === 'gravityPack';
let spell: Spell = 'force';
let running = false;
let again = 0.6;
let release = -1;
/** Ildkula: hvor lenge knappen har vært holdt (s), eller −1 når den ikke holdes. */
let held = -1;
/** Sikter han i bakken foran steinen (for å vise svimerket)? */
let atGround = false;
/** Flokk-scenene (brennende bakke, Stagger) sikter alltid i bakken, midt i flokken. */
const PACK_AT = new THREE.Vector3(0, 0, -7.5);
const packScene = () => spell === 'firePack' || spell === 'forcePack';
const isFire = () => spell === 'fire' || spell === 'firePack';
const aimPoint = () => (packScene() ? aim.copy(PACK_AT) : atGround ? aim.set(0, 0, -6.5) : aim.copy(TARGET).setY(1.25));
/** En flokk seige sverm-monstre rundt siktepunktet, så brannen og Stagger kan ses på dem. */
function spawnPack(): void {
  swarm.clear();
  const kinds = ['slimeling', 'spiderling', 'beetle'] as const;
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * 8.5;
    swarm.spawn(kinds[i % 3]!, PACK_AT.x + Math.cos(a) * d, 0, PACK_AT.z + Math.sin(a) * d, spell === 'firePack' ? 14 : 9);
  }
}
/** Arcane Orbs: kulene går i bane rundt magikeren mens monstrene kommer mot ham. */
const arcaneOrbs = new ArcaneOrbs();
scene.add(arcaneOrbs.group);
let orbCards = 0;
let orbWide = false;
arcaneOrbs.onTouch = (x, y, z, dirX, dirZ) =>
  swarm.touch(x, y, z, arcaneOrbs.size, ARCANE_ORBS.damage, ARCANE_ORBS.hitGap, dirX * ARCANE_ORBS.knock, dirZ * ARCANE_ORBS.knock, 'arcane') +
  monsters.touch(x, y, z, arcaneOrbs.size, ARCANE_ORBS.damage, ARCANE_ORBS.hitGap, 'arcane');
function spawnRing(n: number): void {
  const kinds = ['slimeling', 'spiderling', 'beetle'] as const;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 7 + Math.random() * 5;
    swarm.spawn(kinds[i % 3]!, Math.cos(a) * d, 0, Math.sin(a) * d, 1);
  }
}
/** Chain Spark: lynet slår fra staven og hopper gjennom en spredt flokk. */
const chainSpark = new ChainSpark();
scene.add(chainSpark.group);
const chainCaster = new ChainSparkCaster(chainSpark, swarm, monsters);
const SPARK_EVERY = SPELLS.find((s) => s.id === 'chainSpark')?.cooldown ?? 3;
let sparkCards = 0;
let sparkT = 0.6;
function spawnScatter(n: number): void {
  const kinds = ['slimeling', 'spiderling', 'beetle'] as const;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 3 + Math.random() * 7;
    swarm.spawn(kinds[i % 3]!, Math.cos(a) * d, 0, Math.sin(a) * d, 2);
  }
}
/** Root Spikes: røtter bryter opp under den tetteste flokken mens monstrene kommer mot magikeren. */
const rootSpikes = new RootSpikes(goo);
scene.add(rootSpikes.group);
rootSpikes.sun.copy(sun.position).normalize();
const rootCaster = new RootSpikesCaster(rootSpikes, swarm, monsters);
/** Hvor røttene sist brøt opp (for skjermbilder). */
const rootsAt = { x: 0, z: 0 };
rootSpikes.onWarn = (x, _y, z) => {
  rootsAt.x = x;
  rootsAt.z = z;
};
const ROOTS_EVERY = SPELLS.find((s) => s.id === 'rootSpikes')?.cooldown ?? 4;
let rootsWide = false;
let rootsT = 0.8;
/** Tre små flokker et stykke unna, så en ser at røttene velger den tetteste. */
function spawnClumps(): void {
  const kinds = ['slimeling', 'spiderling', 'beetle'] as const;
  const turn = Math.random() * Math.PI * 2;
  [7, 4, 2].forEach((n, c) => {
    const a = turn + c * 2.1 + Math.random() * 0.5;
    const d = 6.5 + Math.random() * 3;
    for (let i = 0; i < n; i++) {
      const sa = Math.random() * Math.PI * 2;
      const sd = Math.sqrt(Math.random()) * 1.7;
      swarm.spawn(kinds[(i + c) % 3]!, Math.cos(a) * d + Math.cos(sa) * sd, 0, Math.sin(a) * d + Math.sin(sa) * sd, 3);
    }
  });
}
// --- Demon Skull: ofre et monster, og skallen sprenger flokken som kommer mot deg ----------
const demonSounds = new DemonSkullSounds(audioEngine);
/** Kort: ventetiden mellom smellene ganges med dette (forhåndsvisningen har en knapp for det). */
let skullFast = true;
let skullWide = false;
/** Hvor stort det neste offeret er. */
let skullNext: SkullTier = 'medium';
const demon = new DemonSkullSpell(swarm, monsters, demonSounds, {
  groundAt: () => 0,
  damageMul: () => 1,
  areaMul: () => (skullWide ? 1.6 : 1),
  cooldownMul: () => (skullFast ? 0.45 : 1),
  mods: () => undefined,
  shake: (amount) => (skullShake = Math.max(skullShake, amount)),
});
scene.add(demon.fx.group);
demon.fx.sun.copy(sunDirection);
let skullShake = 0;
const swarmDied = swarm.onDeath;
swarm.onDeath = (kind, x, y, z, maxHp) => {
  swarmDied?.(kind, x, y, z, maxHp);
  demon.died(x, y, z);
};
const bigDied = monsters.onDeath;
monsters.onDeath = (m, x, y, z) => {
  bigDied?.(m, x, y, z);
  demon.died(x, y, z);
};
/** Flokken samler seg her, et stykke foran magikeren, så du ser både den og skallen. */
const LURE = new THREE.Vector3(0.5, 0, -8.5);
/** Der offeret står, og hvor lenge han har siktet på det (−1 = sikter ikke). */
const SKULL_AT = new THREE.Vector3(1.2, 0, -9.5);
let skullAim = -1;
/** Smell siden forrige ofring (etter noen ofrer han på nytt, så du ser den gamle brenne bort). */
let skullBlasts = 0;
const skullFrom = new THREE.Vector3();
const skullDir = new THREE.Vector3();
/** Flokken som kommer mot magikeren, i klynger så skallen har noe å velge mellom. */
function spawnHorde(n: number): void {
  const kinds = ['slimeling', 'spiderling', 'slimeling', 'beetle'] as const;
  for (let c = 0; c < n; c++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
    const d = 9 + Math.random() * 8;
    const cx = LURE.x + Math.cos(a) * d;
    const cz = LURE.z + Math.sin(a) * d;
    const m = 4 + Math.floor(Math.random() * 5);
    for (let i = 0; i < m; i++) swarm.spawn(kinds[(c + i) % kinds.length]!, cx + (Math.random() - 0.5) * 3.4, 0, cz + (Math.random() - 0.5) * 3.4, 1);
  }
}
/** Setter ut offeret: en slimklatt (lite), en edderkopp (middels) eller et troll (stort). */
function spawnVictim(): void {
  const at = SKULL_AT.clone().setY(0.1);
  if (skullNext === 'large') monsters.spawnTroll(TROLL_SKINS[0]!, at, Math.random);
  else if (skullNext === 'medium') monsters.spawnSpider(SPIDER_COLORS[0]!, at, Math.random);
  else swarm.spawn('slimeling', at.x, 0, at.z, 1);
}
function directSkull(dt: number, real: number): void {
  if (spell !== 'skull') return;
  const skull = demon.skull;
  if (swarm.countNear(LURE.x, LURE.z, 22) < 26) spawnHorde(3);
  if (again <= 0 && skullAim < 0 && !skull.busy && (!skull.out || skullBlasts >= 4)) {
    spawnVictim();
    skullAim = 0;
    skullBlasts = 0;
  }
  if (skullAim >= 0) {
    skullAim += dt;
    // Han sikter på offeret (seglet lyser over det), og så ofrer han det
    who.model.joints.spine.getWorldPosition(skullFrom);
    skullFrom.y += 0.4;
    skullDir.set(SKULL_AT.x, skullNext === 'large' ? 1.6 : 0.45, SKULL_AT.z).sub(skullFrom).normalize();
    const found = skullAim > 0.25 && demon.aim(skullFrom, skullDir);
    if (skullAim > 1.1 && found && demon.cast(HOME.x, HOME.z)) {
      who.cast('claw');
      skullAim = -1;
      again = 1;
    } else if (skullAim > 3) skullAim = -1;
  }
  const before = skull.sinceBlast;
  demon.update(dt, real, true, HOME.x, 0, HOME.z, Math.PI, camera);
  if (before < 0 && skull.sinceBlast >= 0) skullBlasts++;
}

const chest = new THREE.Vector3();
const tip = new THREE.Vector3();
const palm = new THREE.Vector3();
const aim = new THREE.Vector3();
const solarFrom = new THREE.Vector3();
const solarDir = new THREE.Vector3();
function castForce(): void {
  who.cast('thrust');
  release = THRUST_RELEASE;
}
function direct(dt: number, real: number): void {
  again -= dt;
  if ((spell === 'force' || spell === 'forcePack') && again <= 0) {
    if (spell === 'forcePack' && swarm.countNear(PACK_AT.x, PACK_AT.z, 12) < 16) spawnPack();
    castForce();
    again = spell === 'forcePack' ? 4.2 : 1.4;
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
  if ((isFire() || spell === 'fizzle') && again <= 0 && !fireCast.busy) {
    if (spell === 'firePack' && swarm.countNear(PACK_AT.x, PACK_AT.z, 12) < 16) spawnPack();
    fireCast.begin();
    who.cast('charge');
    held = 0;
    again = spell === 'firePack' ? 8.5 : spell === 'fire' ? 3.4 : 2.2;
  }
  if (held >= 0) {
    held += dt;
    who.castLevel = fireCast.level;
    if (held >= (isFire() ? 1.35 : 0.42) || (!isFire() && spell !== 'fizzle')) {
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
  // Solstråle (Solar Beam): samler gull ved stavtuppen og sveiper gjennom svermen
  if (spell === 'solar' && again <= 0 && !solarBeam.active) {
    populate();
    solarBeam.begin();
    who.castLevel = 0;
    who.cast('solar');
    again = 3.8;
  }
  if (solarBeam.active && spell !== 'solar') {
    solarBeam.reset();
    who.stopCast();
    who.group.rotation.y = 0;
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
  // Eclipse: knappen holdes (eller slippes for tidlig), og nedslaget tar alle monstrene
  if ((spell === 'eclipse' || spell === 'eclipseBreak') && again <= 0 && eclipse.phase === 'idle') {
    eclipseKind = spell === 'eclipse' ? 'full' : 'break';
    placeForest(true);
    populateWide();
    hitBosses.clear();
    eclipse.begin();
    who.group.updateMatrixWorld(true);
    eclipseFx.start(HOME, ECL_TARGET, camera.position, eclipseSources());
    who.cast('eclipse');
    again = 3.5;
  }
  if (eclipseKind === 'break' && eclipse.channeling && eclipse.t > 3.3) {
    eclipse.letGo();
    eclipseFx.breakOff();
    who.stopCast();
  }
  const beat = eclipse.tick(real);
  if (eclipseKind === 'full' && eclipse.t >= ECLIPSE_T.burst) fellForest(eclipse.phase === 'idle' ? Infinity : eclipseFx.waveRadius, dt);
  if (eclipse.phase !== 'idle' && eclipse.t >= ECLIPSE_T.burst && eclipseKind === 'full') {
    const r = eclipseFx.waveRadius;
    eclipseFx.vapor(monsters.eclipse(ECL_TARGET.x, ECL_TARGET.z, r, ECLIPSE.bossShare, hitBosses));
    eclipseFx.vapor(swarm.eclipse(ECL_TARGET.x, ECL_TARGET.z, r));
  }
  if (beat === 'done') again = 2.5;
  who.group.updateMatrixWorld(true);
  who.model.joints.spine.getWorldPosition(chest);
  eclipseFx.update(eclipse.phase === 'idle' ? ECLIPSE_T.end + 2 : eclipse.t, dt, camera, chest);
  directGravity(dt, real);
  directSkull(dt, real);
  who.setLoop(running ? 'run' : 'idle');
}
/** Gravity Crush: han sikter (ringen lyser), kaster, og resten går av seg selv. */
function directGravity(dt: number, real: number): void {
  if (isGravity() && again <= 0 && !gravity.active && gravAim < 0) {
    populateZone(spell === 'gravityPack');
    gravityFx.reset();
    gravAim = 0;
    who.cast('raise');
    gravitySounds.aim(true, GRAV_AT.x, 0.5, GRAV_AT.z);
  }
  if (gravAim >= 0 && isGravity()) {
    gravAim += dt;
    gravity.aim(GRAV_AT.x, 0, GRAV_AT.z);
    if (gravAim >= 1.5) {
      gravAim = -1;
      gravity.cast();
      who.cast('thrust');
      who.group.updateMatrixWorld(true);
      who.tipWorld(tip);
      gravityFx.place(GRAV_AT.x, GRAV_AT.z);
      gravityFx.begin(tip);
      gravitySounds.cast(GRAV_AT.x, 2, GRAV_AT.z);
    }
  } else if (gravAim >= 0) {
    gravAim = -1;
    gravity.lower();
    gravitySounds.stop();
  }
  for (const beat of gravity.tick(dt, real)) {
    if (beat === 'slam') {
      monsters.slam(GRAVITY.fall, GRAVITY.damage);
      swarm.slam(GRAVITY.fall, GRAVITY.damage);
      who.cast('slam');
    } else if (beat === 'impact') {
      monsters.crush(gravity.at.x, gravity.at.z, GRAVITY.radius, GRAVITY.damage, GRAVITY.bossShare);
    } else if (beat === 'done') again = 2.2;
  }
  gravitySounds.follow(gravity.t, gravity.at.x, 0.5, gravity.at.z);
  // Så lenge søyla står, løftes også de som går inn i den
  if (gravity.lifting) {
    // Trollet høyest, som på concept art-bildet
    monsters.levitate(gravity.at.x, gravity.at.z, GRAVITY.radius, GRAVITY.height, (m) => (m instanceof Troll ? 0.62 : 0.15 + Math.random() * 0.85));
    swarm.levitate(gravity.at.x, gravity.at.z, GRAVITY.radius, GRAVITY.height);
  }
  if (gravity.active || gravity.aiming) gravityFx.place(gravity.at.x, gravity.at.z);
  gravityFx.update(dt, gravity.look(), gravity.t, camera);
  const gr = gravityFx.grass;
  paintUniforms.uGrassGrav.value.set(gravityFx.at.x, gravityFx.at.z, gravityFx.radius, gr.glow);
  paintUniforms.uGrassGravB.value.set(gr.lift, gr.press, gr.shockR, gr.shock);
}
/** Etter at figuren er flyttet: flammen følger hånden, og solstrålen sveiper fra stavtuppen. */
function fireStep(dt: number): void {
  if (solarBeam.active) {
    const frac = Math.min(1, solarBeam.spent / solarBeam.maxDuration);
    const yaw = solarBeam.firing ? Math.sin((frac - 0.5) * Math.PI) * 0.44 : -0.44;
    who.group.rotation.y = yaw;
    who.castLevel = solarBeam.animLevel;
  } else if (spell !== 'solar') {
    who.group.rotation.y = isGravity() ? GRAV_YAW : 0;
  }
  who.group.updateMatrixWorld(true);
  who.model.joints.handL.getWorldPosition(palm);
  palm.y += 0.07;
  who.tipWorld(tip);
  if (fireCast.update(dt, palm, tip)) fireball.fire(tip, aimPoint());
  if (solarBeam.active) {
    const yaw = who.group.rotation.y;
    const dist = atGround ? 7.5 : 14;
    const ty = atGround ? 0.0 : 0.9;
    solarFrom.set(0, 1.55, 0);
    aim.set(-Math.sin(yaw) * dist, ty, -Math.cos(yaw) * dist);
    solarDir.copy(aim).sub(solarFrom).normalize();
    if (solarBeam.update(dt, tip, solarFrom, solarDir)) {
      solarBeam.stop();
      who.stopCast();
      again = 1.2;
    }
  } else {
    solarBeam.update(dt, tip, solarFrom, solarDir);
  }
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.6;
controls.maxDistance = 40;
controls.maxPolarAngle = Math.PI * 0.52;
type Cam = 'game' | 'behind' | 'side' | 'around' | 'wide' | 'close' | 'impact' | 'front' | 'valley' | 'gravity' | 'gravityWide' | 'skull' | 'skullFace' | 'skullWide';
const CAMS: Record<Cam, { label: string; pos: [number, number, number]; target: [number, number, number]; fov?: number }> = {
  behind: { label: 'Behind (in game)', pos: [0.9, 2.5, 4.6], target: [0, 1.5, -4] },
  side: { label: 'Side', pos: [-12, 2.6, -4.8], target: [0, 1.2, -4.9] },
  around: { label: 'Around the wizard', pos: [-4.4, 3.1, 4.8], target: [0, 0.9, 0] },
  wide: { label: 'Wide around', pos: [-8.2, 6.2, 9.4], target: [0, 0.6, -0.6] },
  close: { label: 'Wizard close', pos: [-2.3, 1.6, -1.5], target: [0, 1.2, -0.3] },
  front: { label: 'Front', pos: [-1.6, 1.5, -3.6], target: [0, 1.15, 0] },
  impact: { label: 'Impact', pos: [-4.2, 2.2, -6.6], target: [0, 1.0, -9.6] },
  game: { label: 'In game (Eclipse)', pos: [0.9, 2.5, 4.6], target: [0, 1.5, -4] },
  valley: { label: 'Valley (wide)', pos: [-46, 14, 10], target: [0, 10, -28] },
  gravity: { label: 'Gravity Crush', pos: [-0.46, 2.3, 3.52], target: [6.2, 3.0, -7.0], fov: 58 },
  gravityWide: { label: 'Gravity Crush (wide)', pos: [-7.5, 6.5, 8.5], target: [4.8, 2.4, -7.2], fov: 50 },
  skull: { label: 'Demon Skull (in game)', pos: [1.0, 2.9, 5.6], target: [0.2, 1.7, -5.5], fov: 55 },
  skullFace: { label: 'Demon Skull (face)', pos: [-0.75, 2.5, -1.15], target: [1.45, 2.5, 0.2], fov: 38 },
  skullWide: { label: 'Demon Skull (wide)', pos: [-11, 7, 6], target: [0.5, 1.2, -7], fov: 48 },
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
  // Kuttet og Solstråle ses best bak skulderen / fra siden
  if (name in CUTS && cam !== 'behind') setCam('behind');
  if (name === 'solar' && cam !== 'behind' && cam !== 'side') setCam('behind');
  const ecl = name === 'eclipse' || name === 'eclipseBreak';
  if (ecl && cam !== 'game' && cam !== 'valley') setCam('game');
  if (!ecl && cam === 'game') setCam('side');
  if (!ecl) {
    eclipse.reset();
    eclipseFx.reset();
  }
  if (name !== 'solar') {
    solarBeam.reset();
    who.group.rotation.y = 0;
  }
  forestGroup.visible = forestStones.visible = forestStoneLines.visible = ecl;
  if (!(name in CUTS) && !ecl && name !== 'solar') {
    monsters.clear();
    swarm.clear();
  }
  // Gravity Crush vises på en eng med ekte gress, sett bak skulderen
  const grav = name === 'gravity' || name === 'gravityPack';
  meadow.visible = gravForest.visible = grav;
  if (grav) growGravForest();
  gravity.reset();
  gravityFx.reset();
  gravitySounds.stop();
  gravAim = -1;
  if (grav && cam !== 'gravity' && cam !== 'gravityWide') setCam('gravity');
  if (!grav && (cam === 'gravity' || cam === 'gravityWide')) setCam('side');
  fireGround.clear();
  // Demon Skull: flokken kommer mot magikeren, sett bak skulderen som i spillet
  const sk = name === 'skull';
  const skCam = cam === 'skull' || cam === 'skullFace' || cam === 'skullWide';
  demon.reset();
  skullAim = -1;
  skullBlasts = 0;
  if (sk && !skCam) setCam('skull');
  if (!sk && skCam) setCam('side');
  if (sk) spawnHorde(7);
  // Arcane Orbs: monstrene går mot magikeren (uten å skade ham), så kulene har noe å treffe
  swarmWorld.playerAlive = name === 'orbs' || name === 'roots' || sk;
  swarmWorld.player = sk ? LURE : HOME;
  if (name === 'orbs') {
    spawnRing(14);
    if (cam !== 'around' && cam !== 'behind') setCam('around');
  } else if (name === 'spark') {
    chainSpark.clear();
    spawnScatter(16);
    sparkT = 0.6;
    if (cam !== 'wide' && cam !== 'around' && cam !== 'behind') setCam('wide');
  } else if (name === 'roots') {
    rootSpikes.clear();
    spawnClumps();
    rootsT = 0.8;
    if (cam !== 'wide' && cam !== 'around' && cam !== 'behind') setCam('wide');
  } else if (!sk && (cam === 'around' || cam === 'wide')) setCam('side');
  if (name === 'firePack' || name === 'forcePack') {
    spawnPack();
    if (cam !== 'side' && cam !== 'behind') setCam('side');
  }
  refresh();
};
const KEYS: [string, Spell, string][] = [
  ['1', 'force', 'Force Blast'],
  ['2', 'fire', 'Fireball'],
  ['3', 'fizzle', 'Fireball: let go too early'],
  ['0', 'firePack', 'Fireball: burning ground'],
  ['p', 'forcePack', 'Force Blast: Stagger'],
  ['o', 'orbs', 'Arcane Orbs'],
  ['l', 'spark', 'Chain Spark'],
  ['r', 'roots', 'Root Spikes'],
  ['4', 'cutSide', 'Cut: sideways'],
  ['5', 'cutDiagonal', 'Cut: diagonal'],
  ['6', 'cutDown', 'Cut: overhead'],
  ['7', 'eclipse', 'Eclipse'],
  ['8', 'eclipseBreak', 'Eclipse: let go too early'],
  ['9', 'solar', 'Solar Beam'],
  ['g', 'gravity', 'Gravity Crush'],
  ['h', 'gravityPack', 'Gravity Crush: swarm'],
  ['k', 'skull', 'Demon Skull'],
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
  button('Sound', () => soundOn, () => audioEngine.setVolume(0.8, (soundOn = !soundOn))),
);
section(
  'Arcane Orbs',
  button('2 orbs', () => orbCards === 0, () => (orbCards = 0)),
  button('4 orbs', () => orbCards === 2, () => (orbCards = 2)),
  button('6 orbs', () => orbCards === 4, () => (orbCards = 4)),
  button('Wide orbit', () => orbWide, () => (orbWide = !orbWide)),
);
section(
  'Chain Spark',
  button('4 jumps', () => sparkCards === 0, () => (sparkCards = 0)),
  button('6 jumps', () => sparkCards === 2, () => (sparkCards = 2)),
  button('8 jumps', () => sparkCards === 4, () => (sparkCards = 4)),
);
section('Root Spikes', button('Wide patch', () => rootsWide, () => (rootsWide = !rootsWide)));
const resacrifice = (tier: SkullTier) => {
  skullNext = tier;
  if (spell === 'skull') {
    skullBlasts = 99;
    again = 0;
  }
};
section(
  'Demon Skull',
  button('Small sacrifice', () => skullNext === 'small', () => resacrifice('small')),
  button('Medium sacrifice', () => skullNext === 'medium', () => resacrifice('medium')),
  button('Large sacrifice', () => skullNext === 'large', () => resacrifice('large')),
  button(`Blast every ${blastInterval(0.45).toFixed(1)} s (cards)`, () => skullFast, () => (skullFast = !skullFast)),
  button('Bigger blast (cards)', () => skullWide, () => (skullWide = !skullWide)),
);
panel.append(stats);
const hint = document.createElement('small');
hint.textContent = 'Drag to look around, scroll to zoom, right-drag to move. The spell is cast again by itself.';
panel.append(hint);
const params = new URLSearchParams(location.search);
if (params.get('ui') === '0') panel.style.display = bar.style.display = 'none';
const initSpell = (params.get('spell') ?? (window as unknown as { __DEFAULT_SPELL?: string }).__DEFAULT_SPELL) as Spell | undefined;
if (initSpell && KEYS.some(([, n]) => n === initSpell)) choose(initSpell);
refresh();

window.addEventListener('resize', () => {
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight);
});

let fixed = 0;
function step(real: number): void {
  // Verden går sakte mens kuttet henger
  const dt = real * cutMagic.timeScale * eclipse.timeScale * gravity.timeScale * demon.timeScale;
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
  solarSparks.update(dt);
  solarSparks.setViewportHeight(view.clientHeight, camera.fov);
  blast.update(dt, fixed * 60);
  fireball.update(dt, fixed * 60);
  fireGround.fixedUpdate(dt);
  fireGround.update(dt);
  const orbArea = orbWide ? 1.6 : 1;
  arcaneOrbs.count = spell === 'orbs' ? ARCANE_ORBS.count + orbCards : 0;
  arcaneOrbs.orbit = ARCANE_ORBS.orbit * orbArea;
  arcaneOrbs.size = ARCANE_ORBS.size * Math.sqrt(orbArea);
  arcaneOrbs.update(dt, HOME.x, HOME.y, HOME.z);
  if (spell === 'orbs' && swarm.countNear(0, 0, 16) < 8) spawnRing(8);
  if (spell === 'spark') {
    sparkT -= dt;
    if (swarm.countNear(0, 0, 11) < 11) spawnScatter(7);
    if (sparkT <= 0) {
      who.group.updateMatrixWorld(true);
      who.tipWorld(tip);
      if (chainCaster.cast(tip.x, tip.y, tip.z, sparkJumps(sparkCards), CHAIN_SPARK.damage) > 0) sparkT = SPARK_EVERY;
    }
  }
  chainSpark.update(dt);
  if (spell === 'roots') {
    rootsT -= dt;
    if (swarm.countNear(0, 0, 14) < 7) spawnClumps();
    if (rootsT <= 0 && rootCaster.cast(HOME.x, HOME.z, ROOT_SPIKES.radius * (rootsWide ? 1.6 : 1), ROOT_SPIKES.damage, ROOT_SPIKES.root) > 0) rootsT = ROOTS_EVERY;
  }
  rootSpikes.update(dt);
  emberSparks.update(dt);
  emberSparks.setViewportHeight(view.clientHeight, camera.fov);
}

const post = new PostFx(renderer);
/** Kameraet slik det står i spillet (bak skulderen), med Eclipse sin filmatiske overstyring. */
let shakeT = 0;
function gameCamera(real: number): void {
  controls.enabled = false;
  eclipse.cam(eclCam);
  const w = eclCam.weight;
  const lift = who.model.root.position.y;
  const pitch = -0.08 + (eclCam.pitch + 0.08) * w;
  const back = 4.4 + (eclCam.back - 4.4) * w;
  const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, 0, 'YXZ'));
  const pivot = new THREE.Vector3(0, 1.62 + lift, 0).add(new THREE.Vector3(0.45, 0.15, 0).applyQuaternion(rot));
  const backV = new THREE.Vector3(0, 0, 1).applyQuaternion(rot);
  camera.position.copy(pivot).addScaledVector(backV, back);
  camera.position.y = Math.max(0.35, camera.position.y);
  camera.quaternion.copy(rot);
  shakeT += real;
  const a = eclipse.shake * eclipse.shake * 0.045;
  if (a > 0) {
    camera.rotateX(a * (Math.sin(shakeT * 47) * 0.6 + Math.sin(shakeT * 83 + 1.3) * 0.4));
    camera.rotateY(a * (Math.sin(shakeT * 53 + 2.1) * 0.6 + Math.sin(shakeT * 71 + 0.4) * 0.4));
    camera.rotateZ(a * 0.5 * Math.sin(shakeT * 61 + 0.9));
  }
  const fov = 62 + eclCam.fov * w;
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}
const skyU = (sky.material as THREE.ShaderMaterial).uniforms;
const HEMI_SKY = new THREE.Color('#c4ece6');
const HEMI_NIGHT = new THREE.Color('#4a4f9a');
const FOG_DAY = new THREE.Color('#cde6f5');
const FOG_NIGHT = new THREE.Color('#23244a');
/** Formørkelsen: lyset dempes til trolsk indigo-skumring, og bildet får sola, lysbøyingen og blitsen. */
function applyEclipseLook(real: number): void {
  const look = post.eclipse;
  const on = eclipse.active;
  eclipse.screen(eclScreen);
  eclipseDark = on ? eclScreen.sun : Math.max(0, eclipseDark - real);
  const a = eclipseDark;
  skyU.uDark!.value = a;
  sun.intensity = 2.6 * (1 - 0.72 * a) + 6 * eclScreen.flash;
  hemi.intensity = 1.25 * (1 - 0.3 * a) + 2 * eclScreen.flash;
  hemi.color.copy(HEMI_SKY).lerp(HEMI_NIGHT, a);
  (scene.fog as THREE.Fog).color.copy(FOG_DAY).lerp(FOG_NIGHT, a);
  post.setLook({ tint: [1 - 0.22 * a, 1 - 0.2 * a, 1 + 0.02 * a], shadowTint: [0.03 * a, 0.02 * a, 0.09 * a], saturation: 1.05 - 0.1 * a, contrast: 1.03 + 0.06 * a, bloom: 0.5 + 0.7 * a, rays: 0, rayColor: [1, 1, 1] });
  look.on = on || a > 0.001;
  if (!look.on) return;
  look.lens = eclScreen.lens;
  look.lines = eclScreen.lines;
  look.duo = eclScreen.duo;
  look.invert = eclScreen.invert;
  look.flash = eclScreen.flash;
  look.aberr = eclScreen.aberr;
  look.shock = eclScreen.shock;
  look.shockAmount = eclScreen.shockAmount;
  look.time += real;
  look.aim(camera, eclipseFx.sunAt, eclipseFx.sunRadius, eclipse.t >= ECLIPSE_T.impact ? ECL_TARGET : eclipseFx.centre);
}
/** Gravity Crush: lufta i søyla bøyer bildet, og smellet rykker i det. */
function applyGravityLook(real: number): void {
  const g = post.gravity;
  if (!gravity.active) {
    g.on = false;
    return;
  }
  const look = gravity.look();
  const after = gravity.t - GRAVITY_T.impact;
  if (!g.aim(camera, gravityFx.at, gravityFx.radius, COLUMN_HEIGHT * (0.15 + 0.85 * look.rise), look.dustR)) return;
  g.bend = look.bend;
  g.flow = look.flow;
  g.smear = look.smear;
  g.flash = look.flash;
  g.shockAmount = after < 0 ? 0 : Math.exp(-after * 2.2);
  g.time += real;
}
const SUN = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
const clock = new THREE.Clock();
let frames = 0;
let acc = 0;
let auto = true;
function frame(): void {
  const real = Math.min(clock.getDelta(), 0.1);
  if (auto && !paused) step(real * (slow ? 0.2 : 1));
  if (cam === 'game') gameCamera(real);
  else {
    controls.enabled = true;
    controls.update();
    const fov = CAMS[cam].fov ?? 38;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }
  if (cam === 'valley' && eclipse.active) {
    const sh = eclipse.shake * eclipse.shake * 0.02;
    camera.rotateX(sh * Math.sin(clock.elapsedTime * 47));
    camera.rotateY(sh * Math.sin(clock.elapsedTime * 53 + 2));
  }
  camera.updateMatrixWorld();
  applyEclipseLook(real);
  if (cutMagic.visible && post.rift.aim(camera, CUT_EYE, cutA, cutB)) cutMagic.apply(post.rift);
  else post.rift.on = false;
  applyGravityLook(real);
  // Demon Skull: fargene tappes ut under ofringen, og smellene rister og mørkner bildet
  const dl = post.demon;
  const ds = demon.fx.screen;
  dl.on = spell === 'skull' && (ds.drain > 0.002 || ds.dark > 0.002 || ds.flash > 0.002);
  dl.drain = ds.drain;
  dl.dark = ds.dark;
  dl.flash = ds.flash;
  if (skullShake > 0.001) {
    const sh = skullShake * skullShake * 0.05;
    camera.rotateX(sh * Math.sin(clock.elapsedTime * 61));
    camera.rotateY(sh * Math.sin(clock.elapsedTime * 47 + 1));
    skullShake *= Math.exp(-real * 7);
    camera.updateMatrixWorld();
  }
  audioEngine.updateListener(camera);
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
  camera, controls, scene, renderer, who, monsters, swarm, ready: true,
  rootsAt: () => rootsAt,
  demon,
  skull: (tier: SkullTier, fast = true, wide = false) => {
    skullNext = tier;
    skullFast = fast;
    skullWide = wide;
    refresh();
  },
  roots: (wide: boolean) => {
    rootsWide = wide;
    refresh();
  },
  spark: (cards: number) => {
    sparkCards = cards;
    refresh();
  },
  orbs: (cards: number, wide = false) => {
    orbCards = cards;
    orbWide = wide;
    refresh();
  },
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
