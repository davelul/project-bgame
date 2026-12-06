import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { EventBus, type GameEvents } from './core/EventBus';
import { FixedStepLoop } from './core/FixedStepLoop';
import { Ambience } from './audio/Ambience';
import { AudioEngine } from './audio/AudioEngine';
import { MagicSounds } from './audio/MagicSounds';
import { PlayerSounds } from './audio/PlayerSounds';
import { surfaceAt } from './audio/surface';
import { UiSounds } from './audio/UiSounds';
import { GameStateMachine } from './core/GameState';
import { Input } from './core/Input';
import { DEFAULT_BINDINGS, sanitizeBindings, type Bindings } from './core/keybinds';
import { DEFAULT_SETTINGS, QUALITY_PRESETS, sanitizeSettings, type Settings } from './core/settings';
import { load, save } from './core/storage';
import { PLAYER_GROUPS } from './physics/groups';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { aimRayOrigin } from './player/aimMath';
import { CameraRig } from './player/CameraRig';
import { BODY, PlayerController } from './player/PlayerController';
import { loadMeshy } from './player/meshy/MeshyBody';
import { THRUST_RELEASE } from './player/apprentice/poses';
import { Wizard } from './player/Wizard';
import { Renderer } from './render/Renderer';
import { Particles } from './fx/Particles';
import { ForceBlast } from './magic/ForceBlast';
import { BreakSounds } from './audio/BreakSounds';
import { HealthSounds } from './audio/HealthSounds';
import { FireSounds } from './audio/FireSounds';
import { Fireball } from './magic/Fireball';
import { FireCast } from './magic/FireCast';
import { SolarBeam } from './magic/SolarBeam';
import { SOLAR_BEAM, solarCooldown } from './magic/solarBeamMath';
import { SolarBeamSounds } from './audio/SolarBeamSounds';
import { GravitySounds } from './audio/GravitySounds';
import { DemonSkullSounds } from './audio/DemonSkullSounds';
import { DemonSkullSpell } from './magic/DemonSkullSpell';
import { GravityCrush } from './magic/GravityCrush';
import { COLUMN_HEIGHT, GravityFx } from './magic/GravityFx';
import { GRAVITY, GRAVITY_T } from './magic/gravityMath';
import { Shield } from './magic/Shield';
import { Teleport } from './magic/Teleport';
import { AreaTeleport } from './magic/AreaTeleport';
import { AREA, ChargePool, TELEPORT } from './magic/teleportMath';
import { TeleportSounds } from './audio/TeleportSounds';
import { SHIELD } from './magic/shieldMath';
import { ShieldSounds } from './audio/ShieldSounds';
import { HouseSounds } from './audio/HouseSounds';
import { FIRE_CHARGE, FIRE_EXPLOSION, FIRE_PROPS, FORCE_EXPLOSION, METEOR, METEOR_EXPLOSION, shakeAt, STAGGER, type Explosion } from './magic/blast';
import { FireGround } from './magic/FireGround';
import { FIRE_GROUND } from './magic/fireGroundMath';
import { Meteor } from './magic/Meteor';
import { BlackHole } from './magic/BlackHole';
import { VoidSounds } from './audio/VoidSounds';
import { collapseExplosion } from './magic/voidMath';
import { MeteorSounds } from './audio/MeteorSounds';
import { cleaveBodies, pushBodies } from './magic/push';
import { CRATER } from './world/crater';
import { RadialPicker } from './magic/radial';
import { FOREST_SPELLS, SpellBook, SPELLS, WHEEL_SPELL_INDICES, type SpellId } from './magic/spells';
import { SpellWheel } from './ui/SpellWheel';
import { keyLabel, SPELL_ACTIONS } from './core/keybinds';
import { fallDamage, Health, selfBlastDamage } from './player/health';
import { Hud } from './ui/Hud';
import { Ragdoll } from './player/Ragdoll';
import { FpsCounter } from './ui/FpsCounter';
import { Menus, type Profile } from './ui/Menus';
import { menuArt } from './ui/MenuArt';
import { Swarm, type SwarmWorld } from './enemies/Swarm';
import { SwarmSounds } from './audio/SwarmSounds';
import { Survival } from './game/Survival';
import { Forest } from './world/Forest';
import { Destruction } from './world/destruction/Destruction';
import { Props, type Prop } from './world/Props';
import { Wildfire } from './world/fire/Wildfire';
import { Chunks } from './world/cut/Chunks';
import { Buildings } from './world/buildings/Buildings';
import { WorldCutter } from './world/cut/WorldCutter';
import { CutMagic } from './magic/CutMagic';
import { WeatherState, WIND } from './world/weather/weather';
import { WeatherFx } from './world/weather/WeatherFx';
import { ECLIPSE_MOOD, mixMood, moodAt, sunDirectionFor } from './world/mood';
import { paintUniforms } from './world/painted/paint';
import { pushWithWind } from './world/weather/windPush';
import { createRng } from './core/random';
import { Lightning } from './world/weather/Lightning';
import { LIGHTNING, LIGHTNING_EXPLOSION, type StrikeCandidate } from './world/weather/lightningMath';
import { ThunderSounds } from './audio/ThunderSounds';
import { WaterSounds } from './audio/WaterSounds';
import { Water, type FloatInfo } from './world/water/Water';
import { BROOK, nearestOnLine, WORLD } from './world/layout';
import { brookBed } from './world/terrainHeight';
import { waterUniforms } from './world/water/paintedWater';
import { FallingLeaves } from './world/FallingLeaves';
import { Monsters } from './enemies/Monsters';
import { loadGlutton } from './enemies/glutton/GluttonModel';
import { loadLeshy } from './enemies/leshy/LeshyModel';
import { TestPanel } from './ui/TestPanel';
import { BossIntro } from './ui/BossIntro';
import type { BossSpec } from './game/bossMath';
import { BOSSES } from './game/bossMath';
import type { MonsterWorld } from './enemies/Monster';
import { SlimeSounds } from './audio/SlimeSounds';
import { TrollSounds } from './audio/TrollSounds';
import { SpiderSounds } from './audio/SpiderSounds';
import { blastListeners, blastResist } from './magic/push';
import type { PieceMaterial } from './world/destruction/pieces';
import { CutEffects } from './magic/CutEffects';
import { CUT, strokeDistance, strokeWedge } from './magic/cutMath';
import { CutSounds } from './audio/CutSounds';
import { Eclipse } from './magic/Eclipse';
import { EclipseFx, type EclipseSource } from './magic/EclipseFx';
import { ECLIPSE, ECLIPSE_T, type EclipseCam, type EclipseScreen } from './magic/eclipseMath';
import { EclipseSounds } from './audio/EclipseSounds';
import { ExpSounds } from './audio/ExpSounds';
import { ExpOrbs, type OrbWorld } from './game/ExpOrbs';
import { Slime } from './enemies/Slime';
import { SlimeKing } from './enemies/SlimeKing';
import { KingSounds } from './audio/KingSounds';
import { SpiderBossSounds } from './audio/SpiderBossSounds';
import { TrollBossSounds } from './audio/TrollBossSounds';
import { Monster } from './enemies/Monster';
import { DamageNumbers } from './fx/DamageNumbers';
import { Leveling } from './game/Leveling';
import { LevelUpCards } from './ui/LevelUpCards';
import {
  applyCard,
  areaMul,
  blinkCharges,
  collapseMul,
  cooldownMul,
  chargeMul,
  critChanceBonus,
  damageMul,
  durationMul,
  expGainMul,
  globalDamageMul,
  healFraction,
  knows,
  magnetMul,
  maxHp,
  newBuild,
  projectiles,
  pulseMul,
  rangeMul,
  reachMul,
  rollCards,
  SURE_UPGRADE_LEVELS,
  speedMul,
  staminaMul,
  strengthMul,
  type Build,
  type Card,
  HEAL_CHANCE,
  banKey,
  openKinds,
} from './game/upgrades';
import { HEALTH } from './player/health';
import { STAMINA, Stamina } from './player/stamina';
import { VOID } from './magic/voidMath';
import { SilkTrail } from './magic/SilkTrail';
import { SLIME_PULSE, SlimePulseFx } from './magic/SlimePulse';
import { ArcaneOrbs } from './magic/ArcaneOrbs';
import { ARCANE_ORBS, orbCount } from './magic/arcaneOrbsMath';
import { ChainSpark } from './magic/ChainSpark';
import { ChainSparkCaster } from './magic/chainSparkCast';
import { CHAIN_SPARK, sparkJumps } from './magic/chainSparkMath';
import { RootSpikes } from './magic/RootSpikes';
import { RootSpikesCaster } from './magic/rootSpikesCast';
import { ROOT_SPIKES } from './magic/rootSpikesMath';
import { EXP, HEART, MONSTER_EXP } from './game/expMath';
import { ringSpot, SWARM, waveAt } from './enemies/swarmMath';
import { Bosses } from './game/Bosses';
import { NO_RECORDS, updateRecords } from './game/records';
import { RunResults } from './ui/RunResults';
import { awardRun, claimGoals, clearMap, ITEMS, metaBonus, newMeta, pointsFree, sanitizeMeta, savedMetaDefaults, unlockBossSpells, type GoalDef, type MetaBonus } from './game/meta';
import { mapById, pickMap, type MapId } from './game/maps';
import { MapScreen } from './ui/MapScreen';
import { TalentScreen } from './ui/TalentScreen';

/**
 * Skoglysning og magiker, med startmeny (velg magiker og våpen) og
 * pausemeny på Esc.
 */
async function main(): Promise<void> {
  const container = document.getElementById('app')!;
  // Magikeren og staven hentes mens resten av verden bygges
  const meshyLoading = loadMeshy().catch((e: unknown) => {
    console.warn('Fikk ikke hentet modellen av magikeren, bruker kroppen som bygges i kode', e);
    return null;
  });
  const bus = new EventBus<GameEvents>();
  const gfx = new Renderer(container);
  const physics = await PhysicsWorld.create();
  const R = physics.rapier;

  const forest = new Forest(gfx.scene, gfx.sunDirection);
  forest.createColliders(physics.world, R);

  const spawn = new THREE.Vector3(-7, 0, 7);
  spawn.y = forest.terrain.heightAt(spawn.x, spawn.z) + 0.05;
  const player = new PlayerController(physics.world, R, spawn);
  const props = new Props(physics, forest.terrain);
  gfx.scene.add(props.group);
  // Blader som daler ned inne i skogen
  const leaves = new FallingLeaves();
  gfx.scene.add(leaves.points);
  const sparks = new Particles(1500, true);
  const dust = new Particles(1400, false);
  gfx.scene.add(sparks.points, dust.points);
  const rig = new CameraRig(gfx.camera, physics.world, R);
  const spawnYaw = Math.atan2(-(9 - spawn.x), -(-7 - spawn.z)) + 0.35; // se mot dammen
  rig.yaw = spawnYaw;
  const stored = load<Partial<Profile>>('profile', {});
  const profile: Profile = {
    mode: stored.mode === 'sandbox' ? 'sandbox' : 'survival',
  };
  let mode = profile.mode;
  const wizard = new Wizard();
  wizard.face(rig.yaw + Math.PI); // står med ryggen mot dammen i menyen
  gfx.scene.add(wizard.group);
  // Kroppen og staven er ferdige 3D-modeller (se player/meshy). Animasjonen er vår egen.
  // Får vi ikke hentet dem, brukes kroppen som bygges i kode.
  const meshy = await meshyLoading;
  if (meshy) wizard.useMeshy(meshy);
  gfx.scene.add(gfx.camera);

  const input = new Input(gfx.renderer.domElement);

  input.clickToLock = false;
  const canvas = gfx.renderer.domElement;

  const crosshair = document.createElement('div');
  crosshair.className = 'crosshair hidden';
  document.body.appendChild(crosshair);

  const state = new GameStateMachine('menu');
  let menuBlend = 1; // 1 = menykamera, 0 = vanlig kamera

  const audio = new AudioEngine();
  const ambience = new Ambience(audio);
  // Været: skifter av seg selv, eller fast fra innstillingene
  const weather = new WeatherState(createRng(Date.now() % 100000));
  // Solretningen i himmelen følger stemningen
  const skySun = (forest.sky.material as THREE.ShaderMaterial).uniforms.sunDir.value as THREE.Vector3;
  /** Bare for testing: lås stemningen til et tidspunkt i runden (s). */
  let moodPreview: number | null = null;
  const weatherFx = new WeatherFx(
    gfx.scene,
    forest.sky,
    gfx.sun,
    gfx.hemi,
    gfx.renderer,
    forest.terrain,
    dust,
    (x, z) => forest.terrain.heightAt(x, z),
  );
  // Står noe over et punkt (et tak)? Da når verken vind eller regn dit.
  const upRay = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  function sheltered(x: number, y: number, z: number, body?: RAPIER.RigidBody): boolean {
    upRay.origin = { x, y, z };
    return !!physics.world.castRay(upRay, 7, true, undefined, undefined, player.collider, body);
  }
  let rainShelter = 0;
  const ui = new UiSounds(audio);
  const steps = new PlayerSounds(audio);
  /** Dagslyset som sommerfugler og fugler farges av. */
  const critterLight = new THREE.Color();
  const GREY_LIGHT = new THREE.Color(0.62, 0.66, 0.7);

  // Hva står spilleren på? Stråle rett ned fra føttene.
  const downRay = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  function surfaceUnderPlayer() {
    const f = player.feet;
    downRay.origin = { x: f.x, y: f.y + 0.25, z: f.z };
    const hit = physics.world.castRay(downRay, 0.6, true, undefined, undefined, player.collider);
    const h = hit?.collider.handle ?? -1;
    const onRock = !!hit && (forest.rocks.colliderHandles.has(h) || buildings.stoneFloors.has(h) || chunks.byHandle(h)?.material === 'stone');
    const onWood = !!hit && (buildings.woodFloors.has(h) || forest.places.woodHandles.has(h) || (!!props.byHandle(h) && !onRock) || chunks.byHandle(h)?.material === 'wood');
    return surfaceAt(f.x, f.z, f.y, onRock, onWood);
  }
  wizard.onFootstep = (foot, speed) => {
    if (state.state === 'playing') steps.footstep(surfaceUnderPlayer(), foot, speed);
  };

  let settings = sanitizeSettings(load<Settings>('settings', DEFAULT_SETTINGS));
  function applySettings(s: Settings): void {
    damageNumbers.enabled = s.damageNumbers;
    if (!s.damageNumbers) damageNumbers.clear();
    rig.sensitivity = CameraRig.BASE_SENSITIVITY * s.sensitivity;
    rig.invertY = s.invertY;
    rig.setFov(s.fov);
    const q = QUALITY_PRESETS[s.quality];
    gfx.applyQuality(q);
    forest.setQuality(q);
    paintUniforms.uLeafLod.value.x = q.leafDensity;
    leaves.setDensity(q.moteDensity);
    fps.setVisible(s.showFps && state.state !== 'menu');
    audio.setVolume(s.volume, s.soundOn);
    weather.clock.choose(s.weather);
    monsters.enabled = s.monsters;
    weatherFx.setQuality(s.quality);
    swarm.setLimit(q.swarmCap);
  }

  const bindings = sanitizeBindings(load<Bindings>('keybinds', DEFAULT_BINDINGS));
  input.setBindings(bindings);

  const menus = new Menus(profile, settings, bindings, {
    onProfileChange: (p) => {
      mode = p.mode;
      save('profile', p);
    },
    onStart: () => {
      // Eventyret går langs veien på kartet: velg kart først. Fri lek er alltid i Skogen.
      if (mode === 'survival') mapScreen.show();
      else beginAdventure();
    },
    onTalents: () => talents.show(),
    onResume: () => {
      if (state.go('playing')) input.lock();
    },
    onRespawn: () => {
      if (faintT >= 0) wakeUp();
      if (health.dead) health.reset();
      player.teleport(spawn);
      // I overlevelses-modus betyr det en ny runde
      if (survival.active) {
        health.reset();
        survival.start();
      }
      if (state.go('playing')) input.lock();
    },
    onMainMenu: () => {
      state.go('menu');
    },
    onBindingsChange: (b) => {
      input.setBindings(b);
      save('keybinds', b);
      ui.play('bind');
    },
    onSettingsChange: (s) => {
      settings = s;
      applySettings(s);
      save('settings', s);
    },
  });

  /** Ut av menyen og inn i verden: ny runde i overlevelses-modus, eller tilbake til fri lek. */
  function beginAdventure(): void {
    if (faintT >= 0) wakeUp();
    if (health.dead || health.hp < health.max) health.reset();
    if (mode === 'survival') {
      player.teleport(spawn);
      survival.start();
    } else if (survival.active) survival.stop();
    wizard.turnTo(rig.yaw); // snu seg samme vei som kameraet ser
    if (state.go('playing')) input.lock();
  }

  state.onChange((to, from) => {
    if (to === 'playing' && from !== 'choosing' && from !== 'intro') ui.play(from === 'menu' ? 'start' : 'resume');
    if (to === 'paused') ui.play('pause');
    menus.showMain(to === 'menu');
    menus.showPause(to === 'paused');
    // Det malte bildet ligger bak menyen og toner rett inn i skogen ved start
    menuArt()?.show(to === 'menu');
    fps.setVisible(settings.showFps && to !== 'menu');
    hud.setVisible(to !== 'menu' && to !== 'intro');
    survival.setVisible(to !== 'menu');
    leveling.setVisible(to !== 'menu' && survival.active);
    bosses.setVisible(to !== 'menu' && to !== 'intro');
    wheel.setVisible(to !== 'menu' && to !== 'intro');
    input.clickToLock = to === 'playing' || to === 'intro';
    input.releaseAll();
    if (to !== 'playing') {
      teleportAiming = false;
      teleportCanceled = true;
      teleport.showMarker(null);
      stopSolarBeam();
    }
    if (to !== 'playing' && to !== 'intro') input.unlock();
  });

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    crosshair.classList.toggle('hidden', !locked);
    // Esc slipper musa i nettleseren: da pauser vi spillet
    if (!locked && (state.state === 'playing' || state.state === 'intro')) state.go('paused');
  });

  // --- Liv: HUD, skade og besvimelse -------------------------------------
  /** Hvor fort magikeren kan gå akkurat nå (slimpøler), nullstilles hvert steg. */
  let slowMul = 1;
  /** Grunnhastighet fra bygg + meta (brukes sammen med Blink-fartboost). */
  let baseSpeedMul = 1;
  /** Phase Blink (hold E): sikter på bakken, avbrutt, eller fartboost etter landing. */
  let teleportAiming = false;
  let teleportCanceled = false;
  let blinkBoostT = 0;
  /** Udødelig (testpanelet i sandkassen). */
  let testGod = false;
  const health = new Health();
  const stamina = new Stamina();
  const hud = new Hud();
  const healthSounds = new HealthSounds(audio);
  /** Sekunder siden magikeren besvimte, eller -1 hvis våken. */
  let faintT = -1;
  let heartbeatT = 0;
  /** Den slappe kroppen mens magikeren ligger besvimt. */
  let ragdoll: Ragdoll | null = null;
  const camFeet = new THREE.Vector3();
  const tmpCentre = new THREE.Vector3();
  // Først flyr/faller kroppen slapt, så blir skjermen mørk og du våkner ved start
  const FAINT = { fadeOut: 3.2, dark: 4.0, respawn: 4.2, text: [3.5, 4.9], fadeIn: 4.9, done: 5.7 } as const;
  let lastHurtSound = -1;
  const closeCallAt = new THREE.Vector3();
  function hurt(amount: number, from?: THREE.Vector3, e: Explosion = FORCE_EXPLOSION): void {
    // Den gylne auraen under Eclipse: ingenting biter
    if (testGod || eclipse.immune) return;
    // Hard hud: mindre skade fra alt (bare i overlevelse)
    const lost = health.damage(amount * bonus.damageTaken);
    if (lost <= 0) return;
    hud.hurt(lost);
    // Små, jevne skader (som flammer) gir ikke lyd og kamerastøt hver gang
    if (lost >= 8 || time - lastHurtSound > 0.9) {
      lastHurtSound = time;
      healthSounds.hurt(lost);
      rig.land(6 + lost * 0.3); // kameraet får et lite støt
    }
    if (health.dead && revivesLeft > 0) {
      // Andre sjanse: du reiser deg igjen med halve livet
      revivesLeft--;
      health.hp = health.max * 0.5;
      health.protection = HEALTH.spawnProtection;
      stamina.reset();
      leveling.announce('Second Chance!');
      expSounds.levelUp();
      swarm.blast(levelPushAt.set(player.feet.x, player.feet.y + 0.5, player.feet.z), REVIVE_PUSH);
      return;
    }
    if (health.dead) {
      faint(from, e);
      return;
    }
    // Close Call: lite liv igjen? Et gratis Force Blast rundt deg kaster dem unna
    if (bonus.closeCallCooldown > 0 && closeCallT <= 0 && health.hp < health.max * bonus.closeCallBelow) {
      closeCallT = bonus.closeCallCooldown;
      leveling.announce('Close Call!');
      blast.burstAt(closeCallAt.set(player.feet.x, player.feet.y + 0.4, player.feet.z));
    }
  }
  function faint(from?: THREE.Vector3, e: Explosion = FORCE_EXPLOSION): void {
    faintT = 0;
    // I overlevelses-modus er runden over: vis hvor lenge du holdt ut
    hud.setFaintText(survival.active ? '' : 'You fainted …');
    shield.lower(true, true);
    stopSolarBeam(true);
    resetGravity();
    teleportAiming = false;
    teleportCanceled = true;
    teleport.showMarker(null);
    area.cancel();
    cutMagic.cancel();
    stopEclipse();
    healthSounds.faint();
    ragdoll = new Ragdoll(physics.world, R, wizard.group, wizard.bones, player.velocity);
    wizard.limp = true;
    // Ble du truffet av noe som smalt? Da flyr du av gårde.
    if (from) ragdoll.knock(from, 1.8, e);
  }
  function wakeUp(): void {
    shield.lower(false, true);
    ragdoll?.dispose();
    ragdoll = null;
    wizard.limp = false;
    stamina.reset();
    faintT = -1;
  }
  function updateHealth(dt: number): void {
    if (faintT >= 0) {
      const before = faintT;
      faintT += dt;
      if (before < FAINT.respawn && faintT >= FAINT.respawn) {
        // Overlevelse: ett liv per runde. Skjermen er mørk, og resultatet vises.
        if (survival.active) {
          endRun(false);
          return;
        }
        ragdoll?.dispose();
        ragdoll = null;
        wizard.limp = false;
        player.teleport(spawn);
        rig.yaw = spawnYaw;
        wizard.face(spawnYaw);
        health.reset();
        stamina.reset();
      }
      if (before < FAINT.fadeIn && faintT >= FAINT.fadeIn) healthSounds.wake();
      if (faintT >= FAINT.done) faintT = -1;
      return;
    }
    health.update(dt);
    // Hjerteslag når livet er lavt
    const f = health.fraction;
    if (f > 0 && f < 0.3) {
      heartbeatT -= dt;
      if (heartbeatT <= 0) {
        healthSounds.heartbeat(1 - f / 0.3);
        heartbeatT = 0.75 + f * 1.5;
      }
    } else heartbeatT = 0;
  }
  function faintAmount(): number {
    if (faintT < 0) return 0;
    if (faintT < FAINT.fadeOut) return 0;
    if (faintT < FAINT.dark) return (faintT - FAINT.fadeOut) / (FAINT.dark - FAINT.fadeOut);
    if (faintT < FAINT.fadeIn) return 1;
    return Math.max(0, 1 - (faintT - FAINT.fadeIn) / (FAINT.done - FAINT.fadeIn));
  }

  // --- Magi: kraftstøt på venstreklikk -------------------------------------
  const magicSounds = new MagicSounds(audio);
  const blast = new ForceBlast(physics, magicSounds, player.collider);
  gfx.scene.add(blast.group);
  const aimRay = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
  const aimFrom = new THREE.Vector3();
  const aimDir = new THREE.Vector3();
  const aimTo = new THREE.Vector3();
  const tip = new THREE.Vector3();
  // --- Trylleformler: velges med hjulet (hold høyre mus) eller talltastene --------
  const spells = new SpellBook();
  /** Hva du har lært og oppgradert i denne runden (i fri lek: alle Skog-formler). */
  let build: Build = newBuild(FOREST_SPELLS);
  // --- Det permanente: nivå, oppgraderingstre, troféer og opplåste formler ---
  const meta = sanitizeMeta(load('meta', savedMetaDefaults()));
  /** Ingen talenter i fri lek. */
  const NO_BONUS: MetaBonus = metaBonus(newMeta());
  /** Det talentene og troféene gir i runden som pågår. */
  let bonus: MetaBonus = NO_BONUS;
  let rerollsLeft = 0;
  let banishesLeft = 0;
  let revivesLeft = 0;
  /** Nye formler låst opp i løpet av denne runden (for RunResults-banneret). */
  let runUnlockedSpells: SpellId[] = [];
  /** Mål nådd i løpet av denne runden (for RunResults-banneret), og elites slått så langt. */
  let runGoals: GoalDef[] = [];
  let runElites = 0;
  let goalCheckT = 0;
  /** Sekunder til Close Call (talentet) kan gå av igjen. */
  let closeCallT = 0;
  const saveMeta = () => {
    save('meta', meta);
    menus.setTalentBadge(pointsFree(meta));
  };
  const talents = new TalentScreen(() => meta);
  talents.onChange = saveMeta;
  talents.onSound = (kind) => ui.play(kind === 'learn' ? 'select' : kind === 'deny' ? 'pause' : 'click');
  menus.setTalentBadge(pointsFree(meta));
  // --- Kartene: veien gjennom eventyret -------------------------------------
  // Har du vunnet før kartene fantes, er Skogen allerede slått
  if (load('records', NO_RECORDS).wins > 0 && clearMap(meta, 'forest')) save('meta', meta);
  // Mål du alt har klart i dine beste runder (fra før målene fantes) krysses av med en gang
  {
    const rec = load('records', NO_RECORDS);
    if (claimGoals(meta, { time: rec.bestTime, level: rec.bestLevel, elites: 0, bosses: meta.bossesBeaten }).length) saveMeta();
  }
  /** Kartet som er valgt på kartskjermen, og som rundene spilles på. */
  let currentMap: MapId = pickMap(meta.mapsCleared, load('map', { id: '' }).id);
  /** Kartet som ble slått for første gang i denne runden (for RunResults-banneret). */
  let runClearedMap: MapId | null = null;
  const mapScreen = new MapScreen(() => ({
    cleared: meta.mapsCleared,
    selected: currentMap,
    info: () => {
      // Skogen er eneste kart så langt, så sjefene og rekordene gjelder den
      const rec = load('records', NO_RECORDS);
      return { bossesBeaten: BOSSES.map((_, i) => meta.bossesBeaten.includes(i)), bestTime: rec.bestTime, wins: rec.wins, fastestWin: rec.fastestWin };
    },
  }));
  mapScreen.onSelect = (id) => {
    currentMap = id;
    save('map', { id });
  };
  mapScreen.onStart = (id) => {
    currentMap = id;
    beginAdventure();
  };
  mapScreen.onSound = (kind) => ui.play(kind === 'deny' ? 'pause' : kind);
  state.onChange((to) => {
    if (to !== 'menu') mapScreen.hide();
  });
  const picker = new RadialPicker(WHEEL_SPELL_INDICES.length);
  const wheel = new SpellWheel();
  let wheelHover: number | null = null;
  const fireSounds = new FireSounds(audio);
  const fireball = new Fireball(physics, fireSounds, player.collider);
  gfx.scene.add(fireball.group);
  // Ildkula før den skytes: flammen i hånden, og veien over på staven
  const fireCast = new FireCast();
  gfx.scene.add(fireCast.group);
  const palm = new THREE.Vector3();
  const fireTip = new THREE.Vector3();
  // Solstråle (Solar Beam — Boss 3 / The Troll): kanalisert, sveipbar solstråle
  const solarBeam = new SolarBeam(physics, new SolarBeamSounds(audio), sparks, player.collider);
  gfx.scene.add(solarBeam.group);
  const solarIndex = SPELLS.findIndex((s) => s.id === 'solarBeam');
  solarBeam.onIgnite = () => {
    rig.kick(SOLAR_BEAM.fovKick);
    rig.shake(0.28);
  };
  solarBeam.onTick = (from, to, radius, dmg, push) => {
    const mods = blastMods();
    swarm.beam(from, to, radius, dmg, push, mods);
    monsters.beam(from, to, radius, dmg, push, mods);
  };
  solarBeam.onImpact = (point, radius, dmg) => {
    destruction.blast(point, { radius, strength: 4, lift: 0.25, damage: dmg, damageReach: radius, selfDamage: 0, selfReach: 0, element: 'solar' });
  };
  function stopSolarBeam(immediate = false): void {
    if (!solarBeam.active) return;
    if (immediate) {
      solarBeam.reset();
      wizard.who.stopCast();
      return;
    }
    const spent = solarBeam.stop();
    wizard.who.stopCast();
    if (spent > 0 && solarIndex >= 0) {
      const cd = solarCooldown(spent, solarBeam.maxDuration) * cooldownMul(build, 'solarBeam') * bonus.cooldownMul;
      spells.setCooldown(solarIndex, cd);
    }
  }
  // Arcane Aegis (hurtigkast på Q): HP-skjold, Perfect Parry (0.5s) og Shatter Nova
  const shield = new Shield(physics, new ShieldSounds(audio), sparks);
  gfx.scene.add(shield.group);
  fireball.deflector = shield;
  blast.deflector = shield;
  // Phase Blink (hold E for indikator, slipp for å blinke): ladninger, avreise-implosjon og i-frames
  const teleportSounds = new TeleportSounds(audio);
  const teleport = new Teleport(physics, teleportSounds, sparks, player.collider);
  gfx.scene.add(teleport.group);
  const blinkPool = new ChargePool();
  const teleportCooldownSec = () => TELEPORT.cooldown * cooldownMul(build, 'teleport') * bonus.cooldownMul * bonus.blinkCooldownMul;
  const area = new AreaTeleport(physics, teleportSounds, sparks, player.collider);
  gfx.scene.add(area.group);
  const teleportIndex = SPELLS.findIndex((s) => s.id === 'teleport');
  area.onSend = () => spells.setCooldown(teleportIndex, AREA.cooldown);
  area.onEject = (body) => destruction.protect(body, 2.5);
  area.solids = forest.trees.group.children;
  area.altKey = () => keyLabel(bindings.altCast[0] || bindings.altCast[1] || 'KeyR');
  const shieldIndex = SPELLS.findIndex((s) => s.id === 'shield');
  const parryAt = new THREE.Vector3();
  shield.onLower = (_broke, parried) =>
    spells.setCooldown(shieldIndex, SHIELD.recharge * cooldownMul(build, 'shield') * bonus.cooldownMul * (parried ? SHIELD.parryCooldownScale : 1));
  shield.onParry = (at) => {
    if (faintT >= 0) return;
    leveling.announce('Perfect Parry!');
    expSounds.levelUp();
    parryAt.copy(at);
    const parryExp: Explosion = {
      radius: 4.2,
      strength: 16,
      lift: 0.55,
      damage: 25 * globalDamageMul(build) * bonus.damageMul,
      damageReach: 4.2,
      selfDamage: 0,
      selfReach: 0,
      element: 'ice',
    };
    pushBodies(physics, parryAt, parryExp);
  };
  shield.onShatter = (center, dmg, radius) => {
    const shatterExp: Explosion = {
      radius,
      strength: SHIELD.shatterStrength,
      lift: 0.65,
      damage: dmg * globalDamageMul(build) * bonus.damageMul * bonus.shieldNovaMul,
      damageReach: radius,
      selfDamage: 0,
      selfReach: 0,
      element: 'ice',
    };
    pushBodies(physics, center, shatterExp);
    destruction.blast(center, shatterExp);
  };
  teleport.onImplode = (point, radius, dmg) => {
    const implodeExp: Explosion = {
      radius,
      strength: 10,
      lift: 0.7,
      damage: dmg,
      damageReach: radius,
      selfDamage: 0,
      selfReach: 0,
      element: 'void',
    };
    pushBodies(physics, point, implodeExp);
    destruction.blast(point, implodeExp);
  };

  function selectSpell(i: number): void {
    if (i === spells.selected || eclipse.active) return;
    if (spells.select(i)) {
      ui.play('select');
      if (SPELLS[i].id !== 'cut') cutMagic.cancel();
      if (SPELLS[i].id !== 'solarBeam') stopSolarBeam();
    }
  }

  const camPosTmp = new THREE.Vector3();
  /** Henter siktelinjen fra midten av skjermen, skjøvet frem til rett foran magikeren i tredjeperson. */
  function setCameraAim(): void {
    gfx.camera.getWorldPosition(camPosTmp);
    gfx.camera.getWorldDirection(aimDir);
    const o = aimRayOrigin(camPosTmp, aimDir, player.feet, BODY.eyeHeight);
    aimFrom.set(o.x, o.y, o.z);
  }

  /** Sikter rett frem fra midten av skjermen (der siktet er), og finner tuppen av staven. */
  function aimNow(): void {
    setCameraAim();
    aimRay.origin = { x: aimFrom.x, y: aimFrom.y, z: aimFrom.z };
    aimRay.dir = { x: aimDir.x, y: aimDir.y, z: aimDir.z };
    const hit = physics.world.castRay(aimRay, 90, true, undefined, PLAYER_GROUPS, player.collider);
    aimTo.copy(aimFrom).addScaledVector(aimDir, hit ? hit.timeOfImpact : 90);
    wizard.tipWorld(tip);
  }
  /** Kraftstøt som er kastet, men ikke har forlatt staven ennå: tid igjen (s) og hvor mange. */
  let forceWait = 0;
  let forceShots = 0;

  /** Begynner å merke av et kutt (settes lenger ned, der kuttemagien lages). */
  let beginCut = (): void => {};
  /** Kaster Gravity Crush der ringen ligger (settes lenger ned). Gir true om den ble kastet. */
  let castGravity = (): boolean => false;
  /** Rydder bort Gravity Crush (ny runde, eller runden er over). Settes lenger ned. */
  let resetGravity = (): void => {};
  /** Ofrer monsteret du sikter på til Demon Skull (settes lenger ned). Gir true om det ble ofret. */
  let castDemon = (): boolean => false;
  /** Rydder bort demonskallen (ny runde). Settes lenger ned. */
  let resetDemon = (): void => {};
  /** Begynner å kanalisere Eclipse (settes lenger ned). */
  let beginEclipse = (): void => {};

  /** Hurtigkast: Arcane Aegis (Q). Trykk igjen mens aktivt for å utløse Shatter Nova tidlig. */
  function castQuickShield(): void {
    if (!knows(build, 'shield') || grabbedBy || eclipse.active) return;
    if (shield.active) {
      shield.lower(false);
      return;
    }
    if (!spells.ready(shieldIndex)) return;
    shield.raise(player.feet);
    wizard.turnTo(rig.yaw);
    wizard.cast('shield');
  }

  /** Hurtigkast: Phase Blink (slipp E etter sikting). */
  function castQuickTeleport(): void {
    if (!knows(build, 'teleport') || !blinkPool.ready || grabbedBy || eclipse.active) return;
    aimNow();
    const target = teleport.findTarget(aimFrom, aimDir, player.feet);
    if (!target) {
      teleport.fizzle(tip);
      return;
    }
    blinkPool.spend(teleportCooldownSec());
    teleport.jump(player.feet.clone(), target);
    player.teleport(target.feet);
    rig.kick(TELEPORT.fovKick);
    health.protection = Math.max(health.protection, TELEPORT.iframeDuration);
    blinkBoostT = TELEPORT.speedBoostDuration;
    wizard.turnTo(rig.yaw);
    wizard.cast('teleport');
  }

  /** Kaster den valgte trylleformelen mot siktet. */
  function castSpell(): void {
    // Sandkasse: område-teleport har aktiv merking
    if (area.active) {
      if (area.click() !== 'none') {
        wizard.turnTo(rig.yaw);
        wizard.cast('teleport');
      }
      return;
    }
    // Slukt: hver formel du kaster gir ham vondt i magen
    if (grabbedBy) {
      // (Trollet vrir du deg løs fra med bevegelsestastene, ikke med formler)
      if (!grabbedBy.mashToEscape) grabStruggle?.();
    }
    if (!spells.ready()) return;
    aimNow();
    let cast = false;
    switch (spells.current.id) {
      case 'force':
        // Støtet forlater staven et øyeblikk etter klikket, midt i stavstøtet.
        // Flere støt i en vifte når formelen er oppgradert.
        forceShots = projectiles(build, 'force') + bonus.extraCast;
        forceWait = THRUST_RELEASE;
        cast = true;
        break;
      case 'fire':
        // Ildkula må tennes og temmes i hånden først: hold knappen inne (se frame-løkka)
        if (!fireCast.busy) {
          fireCast.begin();
          wizard.turnTo(rig.yaw);
          wizard.who.cast('charge');
        }
        break;
      case 'solarBeam':
        // Solstråle: hold knappen for å samle lys og sveipe strålen (se frame-løkka)
        if (!solarBeam.active && !grabbedBy) {
          solarBeam.begin();
          wizard.turnTo(rig.yaw);
          wizard.who.castLevel = 0;
          wizard.who.cast('solar');
        }
        break;
      case 'gravityCrush':
        // Sonen ligger der ringen lyser (se updateGravity)
        cast = castGravity();
        break;
      case 'demonSkull':
        // Monsteret seglet lyser over blir ofret (se updateDemon)
        cast = castDemon();
        break;
      case 'meteor':
        cast = meteor.call(player.feet);
        break;
      case 'void':
        cast = blackHole.open(gfx.camera.getWorldPosition(new THREE.Vector3()));
        break;
      case 'cut':
        // Hold og sveip siktet over det som skal kuttes (selve kuttet skjer når knappen slippes, se frame-løkka)
        beginCut();
        break;
      case 'eclipse':
        // Hold knappen for å kanalisere (resten skjer i frame-løkka, se updateEclipse)
        beginEclipse();
        break;
      default:
        break;
    }
    if (cast) {
      spells.trigger();
      wizard.turnTo(rig.yaw);
      wizard.cast(spells.current.id);
    }
  }
  const castForceBlast = castSpell;
  const fanDir = new THREE.Vector3();
  const fanTo = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  /** Kaster `n` ganger i en vifte rundt siktet. */
  function fan(n: number, shoot: (to: THREE.Vector3) => boolean): boolean {
    let any = false;
    for (let k = 0; k < n; k++) {
      // 0, +1, -1, +2, -2 … ganger vinkelen
      const step = Math.ceil(k / 2) * (k % 2 === 1 ? 1 : -1);
      fanDir.copy(aimTo).sub(tip).applyAxisAngle(UP, step * 0.16);
      fanTo.copy(tip).add(fanDir);
      if (shoot(fanTo)) any = true;
    }
    return any;
  }
  /** Ekstra-tasten (R i sandkassen): teleportering av et område (eller avbryter). */
  function altCast(): void {
    if (survival.active || area.mode === 'transit') return;
    area.toggle();
  }

  // Knusing: kraftstøtet og harde støt gir skade, ting går i biter
  const breakSounds = new BreakSounds(audio);
  const destruction = new Destruction(physics, props, dust, breakSounds, magicSounds);
  gfx.scene.add(destruction.group);
  /** Valgfri Split Cast-eksplosjon (The Slime King's Crown) — settes etter monstre/sverm er opprettet. */
  let onSplitCast: ((point: THREE.Vector3, base: Explosion) => void) | null = null;
  blast.onImpact = (point) => {
    destruction.blast(point);
    onSplitCast?.(point, blast.explosion);
    // For nærme ditt eget smell? Det gjør litt vondt (redusert av Blast Ward).
    const c = player.feet;
    const dmg = selfBlastDamage(Math.hypot(point.x - c.x, point.y - (c.y + 0.9), point.z - c.z)) * bonus.selfDamageMul;
    if (dmg > 0 && shield.absorb(point, dmg)) return;
    hurt(dmg, point);
  };
  // Skogbrann (deaktivert, beholdes kun for krater-gressrydding)
  const fireFlames = new Particles(5000, true);
  const fireSmoke = new Particles(2500, false);
  gfx.scene.add(fireFlames.points, fireSmoke.points);
  // Hus og hytter: bygget av deler som kan knuses, med dører, lys og ild i peisen
  const buildings = new Buildings(props, forest.terrain, fireFlames, fireSmoke);
  gfx.scene.add(buildings.group);
  // Vegger, tak og gjerder som står fast tegnes samlet
  props.batchFixed();
  gfx.scene.add(props.batched);
  buildings.useKey = () => keyLabel(bindings.interact[0] || bindings.interact[1] || 'KeyF');
  // Møblene kan dunke litt i hverandre når de legger seg til rette: ingen skade da
  for (const b of buildings.list) for (const p of b.parts.values()) if (p.body.isDynamic()) destruction.protect(p.body, 3);
  const houseSounds = new HouseSounds(audio);
  buildings.onDoor = (at, open) => houseSounds.door(at.x, at.y, at.z, open);
  const wildfire = new Wildfire(forest, props, destruction, fireFlames, fireSmoke, fireSounds);
  gfx.scene.add(wildfire.group);
  wildfire.onPlayerBurn = (amount) => {
    if (!shield.absorbBurn(amount)) hurt(amount);
  };

  // Mot hus og ting gjør ildkula det samme som før, selv om smellet mot monstre er større
  const FIRE_PROP_BLAST: Explosion = { ...FIRE_EXPLOSION, ...FIRE_PROPS };
  // Den brennende bakken etter en Fireball: skader alt som går i den (ikke magikeren)
  const fireGround = new FireGround(sparks, {
    groundAt: (x, z) => forest.terrain.heightAt(x, z),
    wetAt: (x, z) => water.depthAt(x, z) > 0.05,
  });
  gfx.scene.add(fireGround.group);
  const blazeAt = { k: 0, x: 0, y: 0, z: 0 };
  fireball.onImpact = (point) => {
    destruction.blast(point, FIRE_PROP_BLAST);
    onSplitCast?.(point, fireball.explosion);
    // Bakken under smellet tar fyr (ikke hvis kula smalt høyt oppe i lufta, eller i vann)
    if (point.y - forest.terrain.heightAt(point.x, point.z) <= FIRE_GROUND.maxHeight) {
      const lit = fireGround.ignite(
        point.x,
        point.z,
        FIRE_GROUND.radius * areaMul(build, 'fire') * bonus.areaMul,
        FIRE_GROUND.dps * damageMul(build, 'fire') * bonus.damageMul * bonus.fireDamageMul,
        FIRE_GROUND.duration * bonus.burnDurationMul,
      );
      if (!lit) water.steam(point.x, water.pool.level, point.z, 1.2);
    }
    const c = player.feet;
    const dmg = selfBlastDamage(Math.hypot(point.x - c.x, point.y - (c.y + 0.9), point.z - c.z), FIRE_EXPLOSION) * bonus.selfDamageMul;
    if (dmg > 0 && shield.absorb(point, dmg)) return;
    hurt(dmg, point, FIRE_EXPLOSION);
  };
  // Område-teleporten kutter alt nøyaktig langs kula; bitene som blir igjen har fysikk
  const chunks = new Chunks(physics, breakSounds);
  gfx.scene.add(chunks.group);
  // Dammen: ting flyter eller synker, spruter og plasker
  const SINKS = (m: PieceMaterial) => m.startsWith('stone') || m === 'metal' || m === 'brass' || m === 'glass';
  const sizeOf = (mesh: THREE.Object3D): number => {
    const g = (mesh as THREE.Mesh).geometry;
    if (!g) return 0.4;
    if (!g.boundingSphere) g.computeBoundingSphere();
    return Math.max(0.1, (g.boundingSphere?.radius ?? 0.5) * 0.7);
  };
  function floatInfo(body: RAPIER.RigidBody): FloatInfo | null {
    const c = body.numColliders() > 0 ? body.collider(0) : null;
    if (!c) return null;
    const h = c.handle;
    const prop = props.byHandle(h);
    if (prop) {
      const stone = prop.kind === 'rock' || SINKS(prop.pieces[0]?.material ?? 'wood');
      return { material: stone ? 'stone' : 'wood', half: Math.max(0.15, prop.size * 0.6) };
    }
    const chunk = chunks.byHandle(h);
    if (chunk) return { material: chunk.material === 'stone' ? 'stone' : 'wood', half: sizeOf(chunk.mesh) };
    const deb = destruction.debrisAt(h);
    if (deb) return { material: deb.stone ? 'stone' : 'wood', half: sizeOf(deb.mesh) };
    // Monstre (slim) flyter og guppet
    const mon = monsters.byHandle(h);
    if (mon) return { material: mon.kind === 'troll' ? 'stone' : 'wood', half: mon.radius };
    return { material: 'other', half: 0.3 };
  }
  const water = new Water(
    { x: WORLD.pond.x, z: WORLD.pond.z, radius: WORLD.pond.radius * 1.3, level: WORLD.pond.waterLevel },
    physics.world,
    (x, z) => forest.terrain.heightAt(x, z),
    floatInfo,
    dust,
    new WaterSounds(audio),
  );
  gfx.scene.add(water.group);
  // Froskene plasker når de stuper i dammen
  forest.pond.onPlop = (x, z) => water.splash(x, z, 0.12);
  fireball.water = water;
  fireball.onFizzle = (p) => {
    water.splash(p.x, p.z, 0.3, false);
    water.steam(p.x, p.y, p.z, 1);
  };
  wildfire.wetAt = (x, y, z) => water.isWet(x, y, z);
  wildfire.onDoused = (x, y, z) => water.steam(x, y, z, 0.8);
  let wadeT = 0;
  let cullT = 0;
  let brookNear = nearestOnLine(0, 0, BROOK.points);
  let wasWading = false;
  // Monstre: slim, troll og edderkopper som dukker opp i skogen
  const spawnBall = new R.Ball(0.9);
  const monsters = new Monsters(physics, new SlimeSounds(audio), new TrollSounds(audio), new SpiderSounds(audio), new KingSounds(audio), new SpiderBossSounds(audio), new TrollBossSounds(audio), (x, z) => {
    if (water.depthAt(x, z) > 0) return false;
    // Ingen trær, steiner eller hus der det skal stå
    const y = forest.terrain.heightAt(x, z) + 1.3;
    let blocked = false;
    physics.world.intersectionsWithShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, spawnBall, () => {
      blocked = true;
      return false;
    });
    return !blocked;
  });
  gfx.scene.add(monsters.group);
  const blastMods = () => ({
    critChance: bonus.critChance + critChanceBonus(build),
    critMul: bonus.critMul,
    bossDamageMul: bonus.bossDamageMul,
  });
  blastListeners.push((point, e) => monsters.blast(point, e, blastMods()));
  blastResist.of = (body) => monsters.pushResist(body);
  const knock = new THREE.Vector3();
  // Slukt av Slimkongen: magikeren holdes fast inni ham
  let grabbedBy: Monster | null = null;
  let grabStruggle: (() => void) | null = null;
  const grabAt = new THREE.Vector3();
  /** Kastet av The Troll: dyttet varer til du lander. */
  let flung = false;
  function releaseGrab(at?: { x: number; y: number; z: number }, kx = 0, kz = 0, up = 0): void {
    if (!grabbedBy) return;
    grabbedBy = null;
    grabStruggle = null;
    if (at) player.teleport(new THREE.Vector3(at.x, at.y, at.z));
    knock.set(kx, 0, kz);
    if (up > 0) {
      player.velocity.y = up;
      flung = true;
    }
    rig.pullBack = 0;
  }
  const monsterRng = createRng(Date.now() % 104729);
  const monsterWorld: MonsterWorld = {
    physics,
    rng: monsterRng,
    player: player.feet,
    playerAlive: true,
    groundAt: (x, z) => forest.terrain.heightAt(x, z),
    burningAt: (x, z) => wildfire.isBurningAt(x, z),
    fireAt: (x, z) => fireGround.burnAt(x, z),
    hurtPlayer: (amount, from) => {
      if (faintT >= 0) return;
      // Inni Slimkongen når ingen andre monstre deg
      if (grabbedBy) return;
      if (shield.absorb(from, amount, true)) return;
      hurt(amount, from);
    },
    slowPlayer: (f) => {
      slowMul = Math.min(slowMul, f);
    },
    knockPlayer: (x, z) => {
      if (shield.active || eclipse.active) return;
      knock.set(x, 0, z);
    },
    get playerMaxHp() {
      return health.max;
    },
    grabPlayer: (by, at) => {
      if (grabbedBy || shield.active || eclipse.active || faintT >= 0 || health.dead) return false;
      grabbedBy = by;
      grabStruggle = () => by.struggle();
      grabAt.set(at.x, at.y, at.z);
      area.cancel();
      cutMagic.cancel();
      rig.pullBack = 8;
      return true;
    },
    releasePlayer: (at, kx, kz, up) => releaseGrab(at, kx, kz, up),
    holdAt: (at) => {
      if (grabbedBy) grabAt.set(at.x, at.y, at.z);
    },
    hurtHeld: (amount) => {
      if (grabbedBy && faintT < 0) hurt(amount);
    },
    goo: dust,
    dust,
    shake: (amount, x, z) => {
      const d = Math.hypot(x - player.feet.x, z - player.feet.z);
      rig.shake(amount * Math.max(0, 1 - d / 16));
    },
  };
  // Svermen: hundrevis av små monstre i overlevelses-modus
  const swarm = new Swarm(new SwarmSounds(audio), dust);
  // Skadetall over monstrene du treffer, i fargen til elementet
  const damageNumbers = new DamageNumbers();
  gfx.scene.add(damageNumbers.mesh);
  Monster.onDamaged = (m, lost, element, dot) => {
    const c = m.centre();
    const top = c.y + m.radius * (m.boss ? 1 : 0.9);
    const spread = 0.3 + m.radius * 0.4;
    if (dot) damageNumbers.addDot(m, c.x, top, c.z, lost, element, spread);
    else damageNumbers.add(c.x, top, c.z, lost, element, spread);
  };
  swarm.onDamaged = (x, y, z, lost, element, dot) => {
    if (dot >= 0) damageNumbers.addDot(dot, x, y, z, lost, element);
    else damageNumbers.add(x, y, z, lost, element);
  };
  gfx.scene.add(swarm.group);
  // Monstre som brenner slipper glør
  const emberColors = [new THREE.Color('#ffd43b'), new THREE.Color('#ff7b1a'), new THREE.Color('#d92b1a')];
  const shedEmber = (x: number, y: number, z: number, spread = 0.25): void => {
    sparks.spawn({ x: x + (Math.random() - 0.5) * spread, y, z: z + (Math.random() - 0.5) * spread, vx: (Math.random() - 0.5) * 0.9, vy: 1.2 + Math.random() * 1.8, vz: (Math.random() - 0.5) * 0.9, color: emberColors[Math.floor(Math.random() * 3)]!, life: 0.35 + Math.random() * 0.4, size: 0.08 + Math.random() * 0.06, gravity: -2, drag: 1.2 });
  };
  swarm.onBurning = (x, y, z) => shedEmber(x, y, z);
  blastListeners.push((point, e) => swarm.blast(point, e, blastMods()));
  // Silkesone (The Spider's Silk) og Slim-trykkbølge (Slime Pulse passivt kort)
  const silkTrail = new SilkTrail();
  gfx.scene.add(silkTrail.group);
  const slimePulseFx = new SlimePulseFx(dust);
  gfx.scene.add(slimePulseFx.group);
  const slimePulseIndex = SPELLS.findIndex((s) => s.id === 'slimePulse');
  const slimePulseAt = new THREE.Vector3();
  const splitAt = new THREE.Vector3();
  const splitColor = new THREE.Color('#a6ff96');
  function triggerSlimePulse(): void {
    if (slimePulseIndex < 0 || !knows(build, 'slimePulse') || !spells.ready(slimePulseIndex)) return;
    if (faintT >= 0 || health.dead) return;
    spells.trigger(slimePulseIndex);
    const radius = SLIME_PULSE.radius * areaMul(build, 'slimePulse') * bonus.areaMul;
    const dmg = SLIME_PULSE.damage * damageMul(build, 'slimePulse') * bonus.damageMul * bonus.passiveDamageMul;
    slimePulseFx.burst(player.feet, radius);
    slimePulseAt.set(player.feet.x, player.feet.y + 0.5, player.feet.z);
    const exp: Explosion = { radius, strength: SLIME_PULSE.strength, lift: SLIME_PULSE.lift, damage: dmg, damageReach: radius, selfDamage: 0, selfReach: 0, element: 'slime' };
    const mods = blastMods();
    swarm.blast(slimePulseAt, exp, mods);
    monsters.blast(slimePulseAt, exp, mods);
    swarm.slowInRadius(player.feet.x, player.feet.z, radius, SLIME_PULSE.slowDuration);
  }
  // Arcane Orbs (passiv): kuler i bane rundt magikeren som slår til alt de streifer
  const arcaneOrbs = new ArcaneOrbs();
  gfx.scene.add(arcaneOrbs.group);
  let orbHitT = 0;
  arcaneOrbs.onTouch = (x, y, z, dirX, dirZ) => {
    const dmg = ARCANE_ORBS.damage * damageMul(build, 'arcaneOrbs') * bonus.damageMul * bonus.passiveDamageMul;
    const mods = blastMods();
    return (
      swarm.touch(x, y, z, arcaneOrbs.size, dmg, ARCANE_ORBS.hitGap, dirX * ARCANE_ORBS.knock, dirZ * ARCANE_ORBS.knock, 'arcane', mods) +
      monsters.touch(x, y, z, arcaneOrbs.size, dmg, ARCANE_ORBS.hitGap, 'arcane', mods)
    );
  };
  arcaneOrbs.onHit = (x, y, z) => {
    // Mange treff på en gang skal ikke bli en vegg av lyd
    if (orbHitT > 0) return;
    orbHitT = 0.07;
    magicSounds.orbHit(x, y, z);
  };
  // Chain Spark (passiv): et lyn fra staven som hopper fra monster til monster
  const chainSpark = new ChainSpark();
  gfx.scene.add(chainSpark.group);
  const chainCaster = new ChainSparkCaster(chainSpark, swarm, monsters);
  const chainSparkIndex = SPELLS.findIndex((s) => s.id === 'chainSpark');
  const sparkTip = new THREE.Vector3();
  chainSpark.onHit = (x, y, z, link) => magicSounds.sparkZap(x, y, z, link);
  function triggerChainSpark(): void {
    wizard.tipWorld(sparkTip);
    const dmg = CHAIN_SPARK.damage * damageMul(build, 'chainSpark') * bonus.damageMul * bonus.passiveDamageMul;
    const jumps = sparkJumps(build.spells.chainSpark?.value.count ?? 0);
    // Ventetiden starter først når lynet faktisk har noe å slå i
    if (chainCaster.cast(sparkTip.x, sparkTip.y, sparkTip.z, jumps, dmg, blastMods()) > 0) spells.trigger(chainSparkIndex);
  }
  // Root Spikes (passiv): røtter som bryter opp der monstrene står tettest
  const rootSpikes = new RootSpikes(dust);
  gfx.scene.add(rootSpikes.group);
  rootSpikes.groundAt = (x, z) => forest.terrain.heightAt(x, z);
  const rootCaster = new RootSpikesCaster(rootSpikes, swarm, monsters);
  const rootSpikesIndex = SPELLS.findIndex((s) => s.id === 'rootSpikes');
  rootSpikes.onWarn = (x, y, z) => magicSounds.rootRumble(x, y, z);
  const rootErupt = rootSpikes.onErupt;
  rootSpikes.onErupt = (x, y, z, radius) => {
    rootErupt?.(x, y, z, radius);
    magicSounds.rootBurst(x, y, z);
    // Et lite rykk i kameraet når røttene bryter opp nær deg
    const d = Math.hypot(x - player.feet.x, z - player.feet.z);
    if (d < 14) rig.shake(0.07 * (1 - d / 14));
  };
  function triggerRootSpikes(): void {
    const radius = ROOT_SPIKES.radius * areaMul(build, 'rootSpikes') * bonus.areaMul;
    const dmg = ROOT_SPIKES.damage * damageMul(build, 'rootSpikes') * bonus.damageMul * bonus.passiveDamageMul;
    // Ventetiden starter først når røttene faktisk har noe å bryte opp under
    if (rootCaster.cast(player.feet.x, player.feet.z, radius, dmg, ROOT_SPIKES.root, blastMods()) > 0) spells.trigger(rootSpikesIndex);
  }
  onSplitCast = (point, base) => {
    if (bonus.splitCastChance <= 0 || Math.random() >= bonus.splitCastChance) return;
    const a = Math.random() * Math.PI * 2;
    const off = 0.8 + Math.random() * 0.9;
    splitAt.set(point.x + Math.cos(a) * off, point.y + 0.25, point.z + Math.sin(a) * off);
    const sub: Explosion = {
      ...base,
      radius: base.radius * 0.72,
      damage: base.damage * bonus.splitCastDamage,
      damageReach: base.damageReach * 0.72,
      strength: base.strength * 0.6,
      selfDamage: 0,
      selfReach: 0,
    };
    const mods = blastMods();
    swarm.blast(splitAt, sub, mods);
    monsters.blast(splitAt, sub, mods);
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 4.5;
      sparks.spawn({ x: splitAt.x, y: splitAt.y, z: splitAt.z, vx: Math.cos(ang) * spd, vy: 2 + Math.random() * 3.5, vz: Math.sin(ang) * spd, color: splitColor, life: 0.4 + Math.random() * 0.3, size: 0.13, gravity: 9, drag: 1.8 });
    }
  };
  const blockBall = new R.Ball(0.28);
  const blockFlags = R.QueryFilterFlags.EXCLUDE_DYNAMIC | R.QueryFilterFlags.EXCLUDE_SENSORS;
  const shieldSphere = { x: 0, y: 0, z: 0, r: SHIELD.radius };
  const swarmWorld: SwarmWorld = {
    player: player.feet,
    playerAlive: true,
    groundAt: (x, z) => forest.terrain.heightAt(x, z),
    blockedAt: (x, z) => {
      if (water.depthAt(x, z) > 0.6) return true;
      const y = forest.terrain.heightAt(x, z) + 0.5;
      let hit = false;
      physics.world.intersectionsWithShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, blockBall, () => {
        hit = true;
        return false;
      }, blockFlags, undefined, player.collider);
      return hit;
    },
    burningAt: (x, z) => wildfire.isBurningAt(x, z),
    fireAt: (x, z) => fireGround.burnAt(x, z),
    hurtPlayer: (amount, from) => monsterWorld.hurtPlayer(amount, from),
    shield: null,
    slowAt: (x, z) => silkTrail.slowAt(x, z),
  };
  const survival = new Survival(swarm, monsters);
  // Eggsekkene til The Spider klekkes til små edderkopper i svermen (like seige som resten av bølgen)
  monsters.onBrood = (x, y, z, n) => {
    const hp = survival.active ? waveAt(survival.time, swarm.maxAlive).hp : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      swarm.spawn('spiderling', x + Math.cos(a) * 0.6, y, z + Math.sin(a) * 0.6, hp, monsterRng);
    }
  };
  const survivalSpot = (x: number, z: number) => water.depthAt(x, z) <= 0 && !swarmWorld.blockedAt(x, z);
  fireball.targets = swarm;
  blast.targets = swarm;

  // Exp: kuler som faller når monstre dør, og nivåene du går opp
  const orbs = new ExpOrbs(sparks);
  gfx.scene.add(orbs.group);
  const expSounds = new ExpSounds(audio);
  const leveling = new Leveling();
  const orbWorld: OrbWorld = {
    player: player.feet,
    canCollect: true,
    groundAt: (x, z) => forest.terrain.heightAt(x, z),
  };
  orbs.onCollect = (value, tier) => {
    if (value < 0) {
      // Livskule
      health.heal(-value + bonus.heartBonus);
    } else leveling.add(value * bonus.expMul * expGainMul(build));
    expSounds.pickup(tier);
  };
  const levelColor = new THREE.Color();
  leveling.onLevelUp = () => {
    expSounds.levelUp();
    // En ring av glitter rundt magikeren, og svermen dyttes litt unna
    const f = player.feet;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const s = 5 + Math.random() * 2;
      levelColor.setHSL(0.42 + Math.random() * 0.12, 0.9, 0.65);
      sparks.spawn({
        x: f.x + Math.cos(a) * 0.4,
        y: f.y + 0.3 + Math.random() * 0.4,
        z: f.z + Math.sin(a) * 0.4,
        vx: Math.cos(a) * s,
        vy: 1.5 + Math.random() * 2.5,
        vz: Math.sin(a) * s,
        color: levelColor,
        life: 0.7 + Math.random() * 0.4,
        size: 0.18,
        drag: 2.2,
        gravity: 2,
      });
    }
    swarm.blast(levelPushAt.set(f.x, f.y + 0.5, f.z), LEVEL_PUSH);
  };
  const levelPushAt = new THREE.Vector3();
  const LEVEL_PUSH: Explosion = { radius: 4.5, strength: 9, lift: 0.6, damage: 0, damageReach: 0, selfDamage: 0, selfReach: 0 };
  const REVIVE_PUSH: Explosion = { ...LEVEL_PUSH, radius: 7, strength: 16 };
  // Soul Burst (talentet): døde monstre smeller og skader de som står rundt. Smellene
  // går i kø og tas noen få om gangen, så en kjedereaksjon aldri gir et hakk.
  const soulQueue: { x: number; y: number; z: number; damage: number }[] = [];
  const soulAt = new THREE.Vector3();
  const soulColor = new THREE.Color('#b9a2ff');
  const SOUL_PER_FRAME = 6;
  const SOUL_QUEUE_MAX = 120;
  function queueSoulBurst(x: number, y: number, z: number, maxHp: number): void {
    if (bonus.soulBurst <= 0 || soulQueue.length >= SOUL_QUEUE_MAX) return;
    soulQueue.push({ x, y, z, damage: maxHp * bonus.soulBurst });
  }
  function updateSoulBursts(): void {
    for (let n = 0; n < SOUL_PER_FRAME && soulQueue.length; n++) {
      const b = soulQueue.shift()!;
      const radius = bonus.soulBurstRadius;
      const exp: Explosion = { radius, strength: 2.5, lift: 0.3, damage: b.damage, damageReach: radius, selfDamage: 0, selfReach: 0, element: 'void' };
      soulAt.set(b.x, b.y, b.z);
      swarm.blast(soulAt, exp);
      monsters.blast(soulAt, exp);
      // En liten krans av lysstriper: sjelen som slipper taket
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = radius * (1.6 + Math.random() * 1.2);
        sparks.spawn({ x: b.x, y: b.y + 0.1, z: b.z, vx: Math.cos(a) * sp, vy: 0.6 + Math.random() * 1.8, vz: Math.sin(a) * sp, color: soulColor, life: 0.28 + Math.random() * 0.18, size: 0.11, drag: 3.2, gravity: 1 });
      }
    }
  }
  swarm.onDeath = (kind, x, y, z, maxHp) => {
    if (!survival.active) return;
    queueSoulBurst(x, y, z, maxHp);
    orbs.drop(x, y, z, SWARM[kind].exp, player.feet, monsterRng);
    if (monsterRng() < (kind === 'beetle' ? HEART.chance.beetle : HEART.chance.swarm) * bonus.heartChanceMul) orbs.dropHeart(x, y, z, monsterRng);
  };
  monsters.onDeath = (m, x, y, z) => {
    // Sjefene kan også hentes fram i sandkassen (testpanelet)
    bosses.onMonsterDeath(m, x, y, z);
    if (!survival.active) return;
    const v =
      m instanceof SlimeKing
        ? m.small
          ? MONSTER_EXP.smallKing
          : MONSTER_EXP.king
        : m instanceof Slime
          ? (MONSTER_EXP.slime[m.size] ?? 2)
          : m.kind === 'troll'
            ? MONSTER_EXP.troll
            : m.kind === 'spiderBoss'
              ? MONSTER_EXP.spiderBoss
              : m.kind === 'trollBoss'
                ? MONSTER_EXP.trollBoss
              : m.kind === 'egg'
                ? MONSTER_EXP.egg
                : MONSTER_EXP.spider;
    const big = m.elite || m.boss;
    orbs.drop(x, y, z, big ? Math.round(v * bonus.eliteExpMul) : v, player.feet, monsterRng);
    if (m.elite) runElites++;
    // Elite Feast: litt liv tilbake for hver elite og sjef som faller
    if (big && bonus.eliteHeal > 0 && !health.dead) health.heal(bonus.eliteHeal);
    // Sjefene er for store til å smelle (da ville følget deres dø med dem)
    if (!m.boss) queueSoulBurst(x, y, z, m.maxHp);
    // Elitene slipper alltid en livskule: det er lønna for å ta dem
    if (m.elite || monsterRng() < HEART.chance[m.kind] * bonus.heartChanceMul) orbs.dropHeart(x, y, z, monsterRng);
  };
  // Valgkortene: ny formel, en oppgradering eller en styrke hver gang du går opp et nivå
  const cards = new LevelUpCards();
  cards.onHover = () => ui.play('hover');
  const cardRng = createRng(Date.now() % 7919);
  let cardDelay = 0;
  /** Gjør oppgraderingene i `build` gjeldende for formlene og magikeren. */
  function applyBuild(): void {
    SPELLS.forEach((s, i) => {
      spells.known[i] = s.enabled && !!build.spells[s.id];
      spells.cooldownMul[i] = cooldownMul(build, s.id) * bonus.cooldownMul * (s.id === 'teleport' ? bonus.blinkCooldownMul : 1);
    });
    if (!spells.known[spells.selected] || SPELLS[spells.selected]?.passive || SPELLS[spells.selected]?.hotkey) {
      const next = WHEEL_SPELL_INDICES.find((i) => spells.known[i]);
      if (next !== undefined) spells.selected = next;
    }
    wheel.setKnown(spells.known);
    blast.explosion = { ...FORCE_EXPLOSION, damage: FORCE_EXPLOSION.damage * damageMul(build, 'force') * bonus.damageMul * bonus.forceDamageMul, radius: FORCE_EXPLOSION.radius * areaMul(build, 'force') * bonus.areaMul * bonus.forceAreaMul, damageReach: FORCE_EXPLOSION.damageReach * areaMul(build, 'force') * bonus.areaMul * bonus.forceAreaMul, stagger: { bonus: STAGGER.bonus + bonus.staggerBonus, seconds: STAGGER.seconds } };
    fireball.explosion = { ...FIRE_EXPLOSION, damage: FIRE_EXPLOSION.damage * damageMul(build, 'fire') * bonus.damageMul * bonus.fireDamageMul, radius: FIRE_EXPLOSION.radius * areaMul(build, 'fire') * bonus.areaMul, damageReach: FIRE_EXPLOSION.damageReach * areaMul(build, 'fire') * bonus.areaMul };
    fireCast.chargeMul = chargeMul(build, 'fire');
    solarBeam.damageMul = damageMul(build, 'solarBeam') * bonus.damageMul;
    solarBeam.areaMul = areaMul(build, 'solarBeam') * bonus.areaMul;
    solarBeam.durationMul = durationMul(build, 'solarBeam');
    meteor.explosion = { ...METEOR_EXPLOSION, damage: METEOR_EXPLOSION.damage * damageMul(build, 'meteor') * bonus.damageMul, radius: METEOR_EXPLOSION.radius * areaMul(build, 'meteor') * bonus.areaMul, damageReach: METEOR_EXPLOSION.damageReach * areaMul(build, 'meteor') * bonus.areaMul };
    shield.strengthMul = strengthMul(build, 'shield') * bonus.shieldHpMul;
    shield.durationMul = durationMul(build, 'shield');
    shield.pulseMul = pulseMul(build, 'shield');
    shield.areaMul = areaMul(build, 'shield') * bonus.areaMul;
    teleport.rangeMul = rangeMul(build, 'teleport');
    teleport.areaMul = areaMul(build, 'teleport') * bonus.areaMul;
    teleport.damageMul = damageMul(build, 'teleport') * bonus.damageMul * bonus.blinkDamageMul;
    blinkPool.setMax(blinkCharges(build));
    // Kort gir flere kuler, og «større område» gir både større bane og større kuler
    const orbArea = areaMul(build, 'arcaneOrbs') * bonus.areaMul;
    arcaneOrbs.count = knows(build, 'arcaneOrbs') ? orbCount(build.spells.arcaneOrbs?.value.count ?? 0) : 0;
    arcaneOrbs.orbit = ARCANE_ORBS.orbit * orbArea;
    arcaneOrbs.size = ARCANE_ORBS.size * Math.sqrt(orbArea);
    const max = maxHp(build, HEALTH.max) + bonus.maxHpBonus;
    if (max > health.max) health.heal(max - health.max);
    health.max = max;
    health.hp = Math.min(health.hp, max);
    health.naturalRegen = !survival.active;
    stamina.setMax(STAMINA.max * staminaMul(build) * bonus.staminaMaxMul);
    stamina.regenMul = staminaMul(build) * bonus.staminaRegenMul;
    baseSpeedMul = speedMul(build) * bonus.speedMul;
    player.speedMul = baseSpeedMul * (blinkBoostT > 0 ? TELEPORT.speedBoost : 1);
    orbs.pickupRadius = EXP.pickupRadius * magnetMul(build) * bonus.magnetMul;
  }
  function openCards(): void {
    if (eclipse.active || !state.go('choosing')) return;
    stopSolarBeam();
    teleportAiming = false;
    teleportCanceled = true;
    teleport.showMarker(null);
    area.cancel();
    cutMagic.cancel();
    wheel.show(false);
    showNextCards();
  }
  /** Skattekister fra sjefene som ikke er åpnet ennå (gir et gratis Rare/Epic-kort hver). */
  let chestPending = 0;
  /** Gratis kort fra talentet Forberedt, i starten av runden. */
  let preparedPending = 0;
  const cardsWaiting = () => leveling.pending > 0 || chestPending > 0 || preparedPending > 0;
  function showNextCards(): void {
    const isChest = preparedPending <= 0 && chestPending > 0;
    const title = preparedPending > 0 ? 'Prepared' : isChest ? 'Treasure chest!' : `Level ${leveling.level - leveling.pending + 1}!`;
    const shownLevel = leveling.level - leveling.pending + 1;
    const early = preparedPending <= 0 && !isChest && shownLevel <= SURE_UPGRADE_LEVELS;
    const hand = rollCards(build, bonus.spells, cardRng, bonus.cardCount, health.hp < health.max - 0.5, HEAL_CHANCE * bonus.healChanceMul, isChest, early, { rare: bonus.rareLuck, chestEpic: bonus.chestEpicLuck });
    cards.show(title, hand, rerollsLeft, banishesLeft);
  }
  cards.onReroll = () => {
    if (rerollsLeft <= 0) return;
    rerollsLeft--;
    ui.play('click');
    showNextCards();
  };
  cards.onBanish = (card) => {
    const key = banKey(card);
    if (banishesLeft <= 0 || !key) return;
    banishesLeft--;
    build.banned.push(key);
    ui.play('pause');
    showNextCards();
  };
  cards.onPick = (card: Card) => {
    ui.play('select');
    if (card.type === 'heal') health.heal(health.max * healFraction(card.rarity, bonus.healBonus));
    applyCard(build, card);
    // Erkemagiker: en ny formel kommer med en tilfeldig oppgradering
    if (card.type === 'learn' && bonus.freeUpgradeOnLearn) {
      const kinds = openKinds(build, card.spell);
      const kind = kinds[Math.floor(cardRng() * kinds.length)];
      if (kind) applyCard(build, { type: 'upgrade', spell: card.spell, kind, level: 2, rarity: kind === 'charges' ? 'epic' : kind === 'count' ? 'rare' : 'common' });
    }
    applyBuild();
    // En ny aktiv hovedformel blir valgt med en gang, så du kan prøve den (ikke passive eller Q/E-hurtigkast)
    if (card.type === 'learn') {
      const idx = SPELLS.findIndex((s) => s.id === card.spell);
      if (idx >= 0 && !SPELLS[idx]?.passive && !SPELLS[idx]?.hotkey) spells.select(idx);
    }
    if (preparedPending > 0) preparedPending--;
    else if (chestPending > 0) chestPending--;
    else leveling.pending = Math.max(0, leveling.pending - 1);
    if (cardsWaiting()) {
      showNextCards();
      return;
    }
    if (state.go('playing')) input.lock();
  };
  // Sjefene, skattekistene og slutten på runden
  const bosses = new Bosses(monsters, sparks);
  gfx.scene.add(bosses.group);
  const bossSpot = (rng: () => number) => ringSpot(rng, player.feet, survivalSpot);
  bosses.onAppear = (spec) => startIntro(spec);

  // Introen når en sjef kommer: alt står stille, kameraet svinger bort til
  // sjefen mens navnet glir inn, og så tilbake. Fra andre gang kan du klikke
  // deg forbi den.
  const bossIntro = new BossIntro();
  const INTRO = { in: 0.8, text: 0.45, out: 2.9, end: 3.6 };
  const introsSeen = load('intros', { seen: [] as string[] });
  let intro: { spec: BossSpec; t: number; skippable: boolean; outShown: boolean } | null = null;
  const introPos = new THREE.Vector3();
  const introLook = new THREE.Vector3();
  const introQuat = new THREE.Quaternion();
  function startIntro(spec: BossSpec): void {
    if (!state.go('intro')) {
      // Kunne ikke stoppe spillet (f.eks. i pausen): bare et kort varsel
      leveling.announce(`${spec.name}!`);
      return;
    }
    stopSolarBeam();
    teleportAiming = false;
    teleportCanceled = true;
    teleport.showMarker(null);
    area.cancel();
    cutMagic.cancel();
    wheel.show(false);
    const skippable = introsSeen.seen.includes(spec.kind);
    if (!skippable) {
      introsSeen.seen.push(spec.kind);
      save('intros', introsSeen);
    }
    intro = { spec, t: 0, skippable, outShown: false };
    bossIntro.show(spec, skippable);
  }
  function endIntro(): void {
    if (!intro) return;
    intro = null;
    bossIntro.hide();
    if (state.state === 'intro') state.go('playing');
  }
  /** Kameraet under introen. Kalles etter det vanlige kameraet hver frame. */
  function updateIntro(dt: number): void {
    if (!intro) return;
    if (state.state !== 'intro') {
      // Pause eller meny midt i introen: dropp resten
      intro = null;
      bossIntro.hide();
      return;
    }
    const it = intro;
    const before = it.t;
    it.t += dt;
    if (before < INTRO.text && it.t >= INTRO.text) {
      bossIntro.showText();
      rig.shake(0.35);
    }
    if (!it.outShown && it.t >= INTRO.out) {
      it.outShown = true;
      bossIntro.out();
    }
    if (it.t >= INTRO.end) {
      endIntro();
      return;
    }
    const m = bosses.bossMonster;
    if (!m) {
      endIntro();
      return;
    }
    // Stå mellom magikeren og sjefen, litt over og til siden, og se på sjefen
    const c = m.centre();
    let dx = player.feet.x - c.x;
    let dz = player.feet.z - c.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const hold = it.t - INTRO.in;
    const dist = m.radius * 2.6 + 5 - Math.max(0, hold) * 0.5; // glir sakte innover
    introPos.set(c.x + dx * dist - dz * dist * 0.35, c.y + m.radius * 0.9 + 1.6, c.z + dz * dist + dx * dist * 0.35);
    // Se litt til venstre for sjefen, så han står til høyre i bildet og navnet får plass
    const side = m.radius * 1.1 + 1.2;
    introLook.set(c.x - dz * side, c.y + m.radius * 0.35, c.z + dx * side);
    lookHelper.position.copy(introPos);
    lookHelper.lookAt(introLook);
    introQuat.copy(lookHelper.quaternion);
    const k = it.t < INTRO.in ? it.t / INTRO.in : it.t > INTRO.out ? 1 - (it.t - INTRO.out) / (INTRO.end - INTRO.out) : 1;
    const e = k * k * (3 - 2 * k);
    gfx.camera.position.lerp(introPos, e);
    gfx.camera.quaternion.slerp(introQuat, e);
  }
  // Klikk eller mellomrom hopper over introen (fra andre gang)
  const skipIntro = () => {
    if (intro && intro.skippable && intro.t > 0.3 && intro.t < INTRO.out) {
      intro.t = INTRO.out;
      intro.outShown = true;
      bossIntro.out();
    }
  };
  window.addEventListener('mousedown', skipIntro);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'Enter') skipIntro();
  });
  bosses.onChest = () => {
    chestPending++;
    expSounds.levelUp();
  };
  /** Sekunder til seiersskjermen (etter at siste sjef er slått), eller -1. */
  let victoryT = -1;
  bosses.hasTrophy = (id) => meta.items.includes(id);
  bosses.onTrophy = (id) => {
    // Lagres med en gang sjefen er slått, så det ikke kan gå tapt (og låser opp bossens formler!)
    if (!meta.items.includes(id)) meta.items.push(id);
    const bossIdx = BOSSES.findIndex((b) => b.trophy === id);
    if (bossIdx >= 0) {
      for (const s of unlockBossSpells(meta, bossIdx)) {
        if (!runUnlockedSpells.includes(s)) runUnlockedSpells.push(s);
      }
    }
    if (survival.active) {
      bonus = metaBonus(meta);
      applyBuild();
    }
    saveMeta();
  };
  bosses.onTrophyArrive = (id) => {
    leveling.announce(`${ITEMS.find((i) => i.id === id)?.name ?? 'Trophy'}!`);
    expSounds.levelUp();
  };
  // Ro en liten stund etter hver sjef, så du rekker å hente kista
  bosses.onDefeated = () => survival.calm();
  bosses.onVictory = () => {
    // Den siste sjefen på kartet er slått: veien til neste kart åpnes (lagres med en gang)
    if (survival.active && clearMap(meta, currentMap)) {
      runClearedMap = currentMap;
      saveMeta();
    }
    victoryT = 2.5;
    leveling.announce('Victory!');
    expSounds.levelUp();
  };
  // Skjult testpanel i sandkassen (F9): hent sjefene fram med en gang
  const testPanel = new TestPanel(
    BOSSES,
    {
      spawnBoss: (i) => {
        const f = rig.forward(new THREE.Vector3());
        bosses.spawnNow(i, monsterWorld, { x: player.feet.x + f.x * 14, z: player.feet.z + f.z * 14 });
      },
      spawnLeshy: () => {
        // Modellen hentes først når den trengs (han er ikke med i vanlige runder ennå)
        const f = rig.forward(new THREE.Vector3());
        const at = { x: player.feet.x + f.x * 16, z: player.feet.z + f.z * 16 };
        void loadLeshy().then((asset) => monsters.spawnLeshy(asset, monsterWorld, at));
      },
      spawnGlutton: () => {
        // Hentes også først når den trengs
        const f = rig.forward(new THREE.Vector3());
        const at = { x: player.feet.x + f.x * 16, z: player.feet.z + f.z * 16 };
        void loadGlutton().then((asset) => monsters.spawnGlutton(asset, monsterWorld, at));
      },
      setBossHealth: (f) => bosses.setHealth(f),
      toggleGod: () => (testGod = !testGod),
      clearMonsters: () => {
        monsters.clear();
        swarm.clear();
      },
      forgetTrophies: () => {
        meta.items.length = 0;
        saveMeta();
      },
      resume: () => {
        if (state.go('playing')) input.lock();
      },
    },
    () => testGod,
  );
  state.onChange((to) => testPanel.setVisible(to === 'paused' && testPanel.enabled && !survival.active));
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'F9' || e.repeat || survival.active) return;
    e.preventDefault();
    if (state.state === 'playing') {
      testPanel.enabled = true;
      state.go('paused');
    } else if (state.state === 'paused' && testPanel.enabled) {
      testPanel.setVisible(true);
    }
  });
  const results = new RunResults();
  function endRun(won: boolean): void {
    if (!survival.active || state.state !== 'playing') return;
    victoryT = -1;
    const old = load('records', NO_RECORDS);
    const run = { won, time: survival.time, kills: survival.kills, level: leveling.level };
    const { records, news } = updateRecords(old, run);
    save('records', records);
    const learned = SPELLS.filter((s) => build.spells[s.id]).map((s) => ({ id: s.id, name: s.name, level: build.spells[s.id]!.level }));
    const gain = awardRun(meta, leveling.state.total, bosses.killed, { time: survival.time, level: leveling.level, elites: runElites });
    for (const g of gain.goals) if (!runGoals.includes(g)) runGoals.push(g);
    const unlockedSpells = [...runUnlockedSpells];
    for (const s of gain.unlockedSpells) if (!unlockedSpells.includes(s)) unlockedSpells.push(s);
    saveMeta();
    results.show({ ...run, spells: learned }, records, news, {
      exp: gain.exp,
      levels: gain.levels,
      level: meta.level,
      pointsFree: pointsFree(meta),
      unlockedSpells,
      goals: runGoals.map((g) => ({ name: g.name, points: g.points })),
      clearedMap: runClearedMap ? mapById(runClearedMap)?.name : undefined,
    });
    state.go('over');
  }
  function leaveResults(): void {
    releaseGrab();
    stopEclipse();
    stopSolarBeam(true);
    resetGravity();
    resetDemon();
    shield.lower(false, true);
    teleportAiming = false;
    teleportCanceled = true;
    blinkBoostT = 0;
    teleport.clear();
    blinkPool.reset();
    results.hide();
    if (faintT >= 0) wakeUp();
    health.reset();
    stamina.reset();
    player.teleport(spawn);
    rig.yaw = spawnYaw;
    wizard.face(spawnYaw);
  }
  results.onRetry = () => {
    leaveResults();
    survival.start();
    if (state.go('playing')) input.lock();
  };
  results.onMenu = () => {
    leaveResults();
    survival.stop();
    state.go('menu');
  };
  survival.onStart = () => {
    damageNumbers.clear();
    silkTrail.clear();
    slimePulseFx.clear();
    arcaneOrbs.clear();
    chainSpark.clear();
    rootSpikes.clear();
    fireGround.clear();
    stopSolarBeam(true);
    resetGravity();
    resetDemon();
    if (solarIndex >= 0) spells.setCooldown(solarIndex, 0);
    shield.lower(false, true);
    spells.setCooldown(shieldIndex, 0);
    teleportAiming = false;
    teleportCanceled = true;
    blinkBoostT = 0;
    teleport.clear();
    releaseGrab();
    bosses.reset();
    victoryT = -1;
    runUnlockedSpells = [];
    runGoals = [];
    runElites = 0;
    goalCheckT = 0;
    closeCallT = 0;
    soulQueue.length = 0;
    runClearedMap = null;
    orbs.clear();
    leveling.reset();
    leveling.setVisible(state.state !== 'menu');
    build = newBuild(['force']);
    bonus = metaBonus(meta);
    rerollsLeft = bonus.rerolls;
    banishesLeft = bonus.banishes;
    revivesLeft = bonus.revives;
    bosses.chestsPerBoss = bonus.chestsPerBoss;
    health.max = HEALTH.max;
    stamina.max = STAMINA.max;
    applyBuild();
    blinkPool.reset();
    health.hp = health.max;
    stamina.reset();
    spells.select(0);
    cardDelay = 0;
    chestPending = 0;
    preparedPending = bonus.startCards;
  };
  survival.onStop = () => {
    silkTrail.clear();
    slimePulseFx.clear();
    arcaneOrbs.clear();
    chainSpark.clear();
    rootSpikes.clear();
    fireGround.clear();
    stopSolarBeam(true);
    resetGravity();
    resetDemon();
    if (solarIndex >= 0) spells.setCooldown(solarIndex, 0);
    shield.lower(false, true);
    spells.setCooldown(shieldIndex, 0);
    teleportAiming = false;
    teleportCanceled = true;
    blinkBoostT = 0;
    teleport.clear();
    bosses.reset();
    bosses.setVisible(false);
    orbs.clear();
    leveling.reset();
    leveling.setVisible(false);
    build = newBuild(FOREST_SPELLS);
    bonus = NO_BONUS;
    rerollsLeft = banishesLeft = revivesLeft = 0;
    preparedPending = 0;
    health.max = HEALTH.max;
    stamina.max = STAMINA.max;
    applyBuild();
    blinkPool.reset();
    stamina.reset();
  };

  // Gravity Crush: ringen ligger på bakken der du sikter. Klikk, og alt i sonen
  // mister vekten, svever opp i søyla og smelles så i bakken.
  const gravity = new GravityCrush();
  const gravityFx = new GravityFx((x, z) => forest.terrain.heightAt(x, z));
  gfx.scene.add(gravityFx.group);
  const gravitySounds = new GravitySounds(audio);
  const gravityIndex = SPELLS.findIndex((s) => s.id === 'gravityCrush');
  const gravAt = new THREE.Vector3();
  let gravRadius: number = GRAVITY.radius;
  let gravDamage: number = GRAVITY.damage;
  monsters.onCrushed = (m, x, _y, z, died) => {
    if (died && m instanceof Slime) gravityFx.splat(x, z, new THREE.Color(m.color), m.radius * 2.6);
  };
  swarm.onCrushed = (kind, x, _y, z, color, size, died) => {
    if (died && kind === 'slimeling') gravityFx.splat(x, z, color, 0.75 * size);
  };
  /** Der sonen havner: bakken under siktet, men ikke lenger unna enn formelen rekker. */
  function aimGravity(): void {
    aimNow();
    const f = player.feet;
    let dx = aimTo.x - f.x;
    let dz = aimTo.z - f.z;
    const d = Math.hypot(dx, dz);
    if (d > GRAVITY.range) {
      dx *= GRAVITY.range / d;
      dz *= GRAVITY.range / d;
    }
    gravAt.set(f.x + dx, 0, f.z + dz);
    gravAt.y = forest.terrain.heightAt(gravAt.x, gravAt.z);
    gravRadius = GRAVITY.radius * areaMul(build, 'gravityCrush') * bonus.areaMul;
  }
  castGravity = () => {
    if (gravity.active || grabbedBy) return false;
    aimGravity();
    gravDamage = GRAVITY.damage * damageMul(build, 'gravityCrush') * bonus.damageMul;
    gravity.aim(gravAt.x, gravAt.y, gravAt.z);
    if (!gravity.cast()) return false;
    gravityFx.place(gravAt.x, gravAt.z, gravRadius);
    gravityFx.begin(tip);
    gravitySounds.cast(gravAt.x, gravAt.y + 2, gravAt.z);
    return true;
  };
  resetGravity = () => {
    gravity.reset();
    gravityFx.reset();
    gravitySounds.stop();
    gfx.post.gravity.on = false;
    paintUniforms.uGrassGrav.value.w = 0;
    paintUniforms.uGrassGravB.value.set(0, 0, 0, 0);
  };
  /**
   * Hver ramme, med ekte tid (`dt`) og verdens tid (`worldDt`, som står nesten
   * stille et øyeblikk i smellet): ringen følger siktet, og det som skal skje
   * i hvert slag på tidslinja blir gjort.
   */
  function updateGravity(dt: number, worldDt: number, playing: boolean, show: boolean): void {
    const canAim = show && playing && faintT < 0 && !wheel.open && !grabbedBy && !eclipse.active && !gravity.active && spells.current.id === 'gravityCrush' && spells.known[gravityIndex] && spells.ready(gravityIndex);
    if (canAim) {
      // Krateret fra forrige kast ryddes bort når ringen tennes igjen
      if (!gravity.aiming && gravityFx.busy) gravityFx.reset();
      aimGravity();
      gravity.aim(gravAt.x, gravAt.y, gravAt.z);
      gravityFx.place(gravAt.x, gravAt.z, gravRadius);
    } else gravity.lower();
    gravitySounds.aim(gravity.aiming, gravAt.x, gravAt.y + 0.5, gravAt.z);
    for (const beat of playing ? gravity.tick(worldDt, dt) : []) {
      if (beat === 'slam') {
        monsters.slam(GRAVITY.fall, gravDamage, blastMods());
        swarm.slam(GRAVITY.fall, gravDamage, blastMods());
        if (faintT < 0 && !grabbedBy) wizard.who.cast('slam');
      } else if (beat === 'impact') {
        // Sjefene er for tunge til å løftes, men trykket tar dem
        monsters.crush(gravity.at.x, gravity.at.z, gravRadius, gravDamage, GRAVITY.bossShare, { bossDamageMul: bonus.bossDamageMul });
        const d = Math.hypot(gravity.at.x - player.feet.x, gravity.at.z - player.feet.z);
        rig.shake(0.75 * Math.max(0.25, 1 - d / 45));
      }
    }
    // Smellet i lyden starter litt før treffet, så toppen ligger på det
    gravitySounds.follow(gravity.t, gravity.at.x, gravity.at.y + 0.5, gravity.at.z);
    // Så lenge søyla står, løftes også de som går inn i den
    if (playing && gravity.lifting) {
      monsters.levitate(gravity.at.x, gravity.at.z, gravRadius, GRAVITY.height);
      swarm.levitate(gravity.at.x, gravity.at.z, gravRadius, GRAVITY.height);
    }
    const look = gravity.look();
    gravityFx.update(playing ? worldDt : 0, look, gravity.t, gfx.camera);
    const gr = gravityFx.grass;
    paintUniforms.uGrassGrav.value.set(gravityFx.at.x, gravityFx.at.z, gravityFx.radius, gr.glow);
    paintUniforms.uGrassGravB.value.set(gr.lift, gr.press, gr.shockR, gr.shock);
    // Lufta i søyla bøyer bildet, og smellet rykker i det
    const g = gfx.post.gravity;
    if (show && gravity.active) {
      gfx.camera.updateMatrixWorld();
      const after = gravity.t - GRAVITY_T.impact;
      if (g.aim(gfx.camera, gravityFx.at, gravityFx.radius, COLUMN_HEIGHT * (0.15 + 0.85 * look.rise), look.dustR)) {
        g.bend = look.bend;
        g.flow = look.flow;
        g.smear = look.smear;
        g.flash = look.flash;
        g.shockAmount = after < 0 ? 0 : Math.exp(-after * 2.2);
        g.time += dt;
      }
    } else g.on = false;
    if (playing) loop.timeScale *= gravity.timeScale;
  }
  // Demon Skull: seglet lyser over monsteret du sikter på. Klikk, og det ofres: en
  // demonskalle kommer ut av en rift, følger deg resten av runden og sprenger monstre.
  const demon = new DemonSkullSpell(swarm, monsters, new DemonSkullSounds(audio), {
    groundAt: (x, z) => forest.terrain.heightAt(x, z),
    damageMul: () => damageMul(build, 'demonSkull') * bonus.damageMul,
    areaMul: () => areaMul(build, 'demonSkull') * bonus.areaMul,
    cooldownMul: () => cooldownMul(build, 'demonSkull') * bonus.cooldownMul,
    mods: () => blastMods(),
    shake: (amount, x, z) => rig.shake(amount * Math.max(0.2, 1 - Math.hypot(x - player.feet.x, z - player.feet.z) / 45)),
  });
  gfx.scene.add(demon.fx.group);
  const demonIndex = SPELLS.findIndex((s) => s.id === 'demonSkull');
  // Sjelene til de som dør i smellene flyr til skallen
  const swarmDied = swarm.onDeath;
  swarm.onDeath = (kind, x, y, z, maxHp) => {
    swarmDied?.(kind, x, y, z, maxHp);
    demon.died(x, y, z);
  };
  const monsterDied = monsters.onDeath;
  monsters.onDeath = (m, x, y, z) => {
    monsterDied?.(m, x, y, z);
    demon.died(x, y, z);
  };
  castDemon = () => !grabbedBy && demon.cast(player.feet.x, player.feet.z);
  resetDemon = () => {
    demon.reset();
    gfx.post.demon.on = false;
  };
  const demonFacing = new THREE.Vector3();
  /**
   * Hver ramme, med ekte tid (`dt`) og verdens tid (`worldDt`, som bremser et
   * øyeblikk idet offeret brenner opp): seglet følger siktet, skallen følger
   * deg, og smellene og sjelene tegnes.
   */
  function updateDemon(dt: number, worldDt: number, playing: boolean, show: boolean): void {
    const canAim = show && playing && faintT < 0 && !wheel.open && !grabbedBy && !eclipse.active && spells.current.id === 'demonSkull' && spells.known[demonIndex] && spells.ready(demonIndex);
    if (canAim) {
      setCameraAim();
      demon.aim(aimFrom, aimDir);
    } else demon.lower();
    // Skallen svever til høyre i bildet, så den følger kameraet og ikke kroppen
    gfx.camera.getWorldDirection(demonFacing);
    const f = player.feet;
    demon.fx.sun.copy(gfx.sun.position).sub(gfx.sun.target.position).normalize();
    demon.update(worldDt, dt, playing, f.x, f.y, f.z, Math.atan2(demonFacing.x, demonFacing.z), gfx.camera);
    const look = gfx.post.demon;
    const scr = demon.fx.screen;
    look.on = show && (scr.drain > 0.002 || scr.dark > 0.002 || scr.flash > 0.002);
    look.drain = scr.drain;
    look.dark = scr.dark;
    look.flash = scr.flash;
    if (playing) loop.timeScale *= demon.timeScale;
  }
  const worldCutter = new WorldCutter(physics, props, destruction, chunks, forest.trees, forest.rocks, player.collider);
  area.cutter = (centre, radius, rotation) => worldCutter.cut(centre, radius, rotation);
  // Dimensjonskuttet (ultimatet): hold knappen og sveip siktet over det som skal kuttes.
  // Når du slipper hugger magikeren, riften står stille et øyeblikk, og så kløyves alt langs den.
  const cutMagic = new CutMagic();
  const cutFx = new CutEffects((x, z) => forest.terrain.heightAt(x, z));
  gfx.scene.add(cutFx.group);
  const cutSounds = new CutSounds(audio);
  const cutIndex = SPELLS.findIndex((s) => s.id === 'cut');
  /** Der siktet pekte da du trykket (et punkt ute i verden), og kuttet slik det ble låst da du slapp. */
  const cutAnchor = new THREE.Vector3();
  const cutEye = new THREE.Vector3();
  const cutA = new THREE.Vector3();
  const cutB = new THREE.Vector3();
  const cutLocal = new THREE.Vector3();
  const cutMid = new THREE.Vector3();
  let cutReach: number = CUT.reach;
  let cutNear = 6;
  beginCut = () => {
    if (cutMagic.phase !== 'idle') return;
    cutMagic.begin();
    gfx.camera.getWorldPosition(cutEye);
    gfx.camera.getWorldDirection(cutB);
    cutAnchor.copy(cutEye).addScaledVector(cutB, 30);
    wizard.turnTo(rig.yaw);
    wizard.who.castLevel = 0;
    wizard.who.cast('cutAim');
    cutSounds.draw();
  };
  /** Kuttet slik det ligger nå: fra der du trykket til der siktet peker. */
  function aimCut(): void {
    gfx.camera.updateMatrixWorld();
    gfx.camera.getWorldPosition(cutEye);
    gfx.camera.getWorldDirection(cutB);
    cutA.copy(cutAnchor).sub(cutEye).normalize();
    // Riften begynner et stykke foran magikeren
    cutNear = cutEye.distanceTo(player.feet) + 3;
    // Retningen streken går på skjermen bestemmer hvilken vei han hugger
    cutLocal.copy(cutA).transformDirection(gfx.camera.matrixWorldInverse);
    if (Math.hypot(cutLocal.x, cutLocal.y) > 0.03) wizard.who.castLevel = Math.atan2(-cutLocal.y, -cutLocal.x) - Math.PI;
  }
  function stopCut(): void {
    cutMagic.cancel();
    wizard.who.stopCast();
  }
  /**
   * Hver ramme, med ekte tid (verden går sakte mens kuttet henger): følger
   * knappen, og gjør det som skal skje i hvert slag på tidslinja.
   */
  function updateCut(dt: number, playing: boolean, show: boolean): void {
    if (cutMagic.marking) {
      aimCut();
      wizard.turnTo(rig.yaw);
      if (!show || faintT >= 0 || spells.current.id !== 'cut') stopCut();
      else if (!input.held('attack')) {
        if (cutA.angleTo(cutB) >= CUT.minAngle) {
          // Sluppet: lufta kuttes, og kuttet ligger fast fra nå
          cutReach = CUT.reach * reachMul(build, 'cut');
          cutMagic.release();
          spells.trigger(cutIndex);
          wizard.who.cast('cleave');
          cutSounds.swing(true);
        } else stopCut();
      }
    }
    const beat = playing ? cutMagic.tick(dt) : null;
    if (beat === 'slow') cutSounds.inhale();
    else if (beat === 'split') cutSounds.rend();
    else if (beat === 'impact') cleave();
    cutMagic.update(dt, show, spells.current.id === 'cut', spells.ready(cutIndex));
    // Selve kuttet tegnes i skjermbildet, der det ligger sett fra kameraet nå
    const rift = gfx.post.rift;
    if (show && cutMagic.visible) {
      gfx.camera.updateMatrixWorld();
      if (rift.aim(gfx.camera, cutEye, cutA, cutB)) cutMagic.apply(rift);
    } else rift.on = false;
    loop.timeScale = playing ? cutMagic.timeScale : 1;
  }
  /** Tiden slipper taket: alt langs kuttflaten kløyves, og trykket tar det som står nær den. */
  function cleave(): void {
    const wedge = strokeWedge(cutEye, cutA, cutB, cutReach);
    if (!wedge) return;
    const report = worldCutter.slice(wedge.geometry, wedge.normal);
    monsters.cleave(cutEye, cutA, cutB, cutReach, CUT.core, CUT.aoe, CUT.bossShare);
    swarm.cleave(cutEye, cutA, cutB, cutReach, CUT.aoe);
    // Løse ting (også de nye halvdelene) slenges ut til hver sin side
    cleaveBodies(physics, (p, out) => strokeDistance(cutEye, cutA, cutB, cutReach, p, out), wedge.normal, CUT.aoe, CUT.push);
    cutFx.detonate(cutEye, cutA, cutB, cutReach, cutNear, report.points);
    rig.shake(0.95);
    rig.kick(5);
    cutSounds.cleave();
    if (report.cut > 0) {
      cutMid.set(0, 0, 0);
      for (const p of report.points) cutMid.add(p);
      if (report.points.length) cutMid.divideScalar(report.points.length);
      cutSounds.slice(cutMid.x, cutMid.y, cutMid.z, Math.min(1, report.cut / 3), report.stone);
    }
  }
  // Ultimaten Eclipse: hold knappen og kanaliser. Sola formørkes, skogen rives opp og samles til
  // en planet, og nedslaget tar alle vanlige monstre på kartet. Sjefer mister en stor del av livet.
  const eclipse = new Eclipse();
  const eclipseFx = new EclipseFx((x, z) => forest.terrain.heightAt(x, z));
  gfx.scene.add(eclipseFx.group);
  const eclipseSounds = new EclipseSounds(audio);
  const eclipseIndex = SPELLS.findIndex((s) => s.id === 'eclipse');
  const eclipseHit = new Set<Monster>();
  const eclipseTarget = new THREE.Vector3();
  const eclipseChest = new THREE.Vector3();
  const eclipseCam: EclipseCam = { weight: 0, pitch: 0, back: 4.2, fov: 0 };
  const eclipseScreen: EclipseScreen = { sun: 0, lens: 0, lines: 0, duo: 0, invert: 0, flash: 0, aberr: 0, shock: 0, shockAmount: 0 };
  /** Dit løvet suges: der planeten samles. */
  const eclipsePull = new THREE.Vector4();
  /** Trærne som mister løvet mens planeten samles (nærmest først), og hvor mange som er tatt. */
  let eclipseLeafTrees: number[] = [];
  let eclipseLeafDone = 0;
  /** Sjokkbølgen: trær og ting i den rekkefølgen bølgen når dem, hvor langt vi er kommet, og hvor langt ut bølgen var sist. */
  let eclipseWaveTrees: { i: number; d: number }[] = [];
  let eclipseWaveProps: { prop: Prop; d: number }[] = [];
  let eclipseTreeDone = 0;
  let eclipsePropDone = 0;
  let eclipseWaveR = -1;
  const eclipseBlastAt = new THREE.Vector3();
  const ECLIPSE_BLAST: Explosion = { radius: 60, strength: 30, lift: 1.3, damage: 0, damageReach: 0, selfDamage: 0, selfReach: 0 };
  /** Hvor formørket det er (0–1), til stemningen. */
  let eclipseDark = 0;
  const earth = [new THREE.Color('#6b4a30'), new THREE.Color('#8a6a48'), new THREE.Color('#4a3a2c')];
  eclipseFx.cb = {
    // Ekte trær rives opp med rot: borte resten av runden
    uproot: (s) => {
      if (s.kind === 'tree' && s.index !== undefined) forest.trees.uproot(s.index, physics.world, R, eclipsePull);
    },
    dust: (x, y, z, size) => {
      const n = Math.round(8 + size * 16);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 1 + Math.random() * 3.5;
        dust.spawn({ x, y: y + 0.2, z, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 5, vz: Math.sin(a) * sp, color: earth[i % 3]!.clone(), life: 0.7 + Math.random() * 0.7, size: 0.18 + Math.random() * 0.25 * (0.5 + size), gravity: 9 });
      }
    },
  };
  eclipseFx.onThud = (at) => eclipseSounds.thud(at.x, at.y, at.z, Math.random() < 0.3);
  // Trær som veltes av sjokkbølgen: støv og et dunk der krona slår i bakken
  forest.trees.onTreeDown = (x, y, z, height) => {
    const n = Math.round(10 + height * 0.5);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 4;
      dust.spawn({ x: x + (Math.random() - 0.5) * 4, y: y + 0.3, z: z + (Math.random() - 0.5) * 4, vx: Math.cos(a) * sp, vy: 1 + Math.random() * 3, vz: Math.sin(a) * sp, color: earth[i % 3]!.clone(), life: 0.8 + Math.random() * 0.9, size: 0.3 + Math.random() * 0.5, gravity: 5 });
    }
    eclipseSounds.treeDown(x, y, z);
  };
  /** Det som kan rives opp: de nærmeste trærne i skogen, og jord og kampestein fra bakken rundt deg. */
  function eclipseSources(): EclipseSource[] {
    const out: EclipseSource[] = [];
    const t = forest.trees;
    const feet = player.feet;
    const near: { i: number; d: number }[] = [];
    t.trees.forEach((info, i) => {
      // (Kjempetreet med døra blir stående)
      if (!t.colliders[i] || t.fallen[i] || info.height < 2 || info.height > 48) return;
      const d = Math.hypot(info.x - feet.x, info.z - feet.z);
      if (d < ECLIPSE.gatherRadius && d > 3) near.push({ i, d });
    });
    near.sort((a, b) => a.d - b.d);
    for (const { i } of near.slice(0, ECLIPSE.maxTrees)) {
      const info = t.trees[i]!;
      out.push({ kind: 'tree', x: info.x, y: t.groundY[i] ?? forest.terrain.heightAt(info.x, info.z), z: info.z, size: info.height, index: i });
    }
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = 5 + Math.random() * (ECLIPSE.gatherRadius - 5);
      const x = feet.x + Math.cos(a) * d;
      const z = feet.z + Math.sin(a) * d;
      if (water.depthAt(x, z) > 0.05) continue;
      out.push({ kind: 'rock', x, y: forest.terrain.heightAt(x, z), z, size: 0.45 + Math.random() * Math.random() * 1.4 });
    }
    return out;
  }
  beginEclipse = () => {
    if (!eclipse.begin()) return;
    // Planeten slippes der du sikter, men aldri nærmere eller lenger unna enn grensene
    aimNow();
    rig.forward(eclipseTarget);
    const reach = Math.hypot(aimTo.x - player.feet.x, aimTo.z - player.feet.z);
    const dist = Math.min(ECLIPSE.farthest, Math.max(ECLIPSE.nearest, reach > 85 ? ECLIPSE.farthest : reach));
    eclipseTarget.multiplyScalar(dist).add(player.feet);
    eclipseTarget.y = forest.terrain.heightAt(eclipseTarget.x, eclipseTarget.z);
    eclipseHit.clear();
    eclipsePull.set(eclipseTarget.x, eclipseTarget.y + ECLIPSE.height, eclipseTarget.z, 1);
    // Trekronene rundt deg og rundt nedslaget suges opp i planeten, så himmelen er fri
    const lt = forest.trees;
    const near: { i: number; d: number }[] = [];
    lt.trees.forEach((info, i) => {
      if (info.height <= 0) return;
      const d = Math.min(Math.hypot(info.x - player.feet.x, info.z - player.feet.z), Math.hypot(info.x - eclipseTarget.x, info.z - eclipseTarget.z));
      if (d < ECLIPSE.leafRadius) near.push({ i, d });
    });
    near.sort((a, b) => a.d - b.d);
    eclipseLeafTrees = near.map((n) => n.i);
    eclipseLeafDone = 0;
    eclipseWaveR = -1;
    gfx.camera.getWorldPosition(aimFrom);
    eclipseFx.start(player.feet, eclipseTarget, aimFrom, eclipseSources());
    spells.trigger(eclipseIndex);
    wizard.turnTo(rig.yaw);
    wizard.who.cast('eclipse');
    eclipseSounds.begin();
    area.cancel();
  };
  /** Avbryter alt med en gang (besvimt, ny runde). */
  function stopEclipse(): void {
    if (!eclipse.active) return;
    eclipse.reset();
    eclipseFx.reset();
    eclipseWaveR = -1;
    eclipseSounds.breakOff();
    wizard.who.stopCast();
  }
  /**
   * Hver ramme, med ekte tid (`dt`) og verdens tid (`worldDt`): følger
   * knappen, gjør det som skal skje i hvert slag på tidslinja, og styrer
   * kameraet, himmelen og skjermbildet.
   */
  function updateEclipse(dt: number, worldDt: number, playing: boolean, show: boolean): void {
    if (eclipse.channeling && playing && (!input.held('attack') || wheel.open || faintT >= 0)) {
      // Sluppet før planeten var samlet: formelen brytes
      eclipse.letGo();
      eclipseFx.breakOff();
      eclipseSounds.breakOff();
      wizard.who.stopCast();
      spells.setCooldown(eclipseIndex, ECLIPSE.breakCooldown);
    }
    const beat = playing ? eclipse.tick(dt) : null;
    if (beat === 'release') eclipseSounds.release();
    else if (beat === 'impact') eclipseImpact();
    else if (beat === 'burst') eclipseBurst();
    // Mens planeten samles: trekronene rundt rakner og suges opp, de nærmeste først
    if (eclipse.channeling && eclipseLeafDone < eclipseLeafTrees.length) {
      const k = Math.min(1, Math.max(0, (eclipse.t - ECLIPSE_T.darkFrom) / (ECLIPSE_T.gatherTo - 0.8 - ECLIPSE_T.darkFrom)));
      const want = Math.ceil(k * eclipseLeafTrees.length);
      // Noen få per bilde, så det ikke hakker
      for (let n = 0; n < 3 && eclipseLeafDone < want; n++) forest.trees.stripLeaves(eclipseLeafTrees[eclipseLeafDone++]!, eclipsePull);
    }
    // Sjokkbølgen tar alt etter hvert som den når det: monstre, trær, hus og løse ting
    if (eclipseWaveR >= 0 && (eclipse.phase === 'auto' || beat === 'done')) {
      eclipseWave(eclipse.t >= ECLIPSE_T.waveEnd || beat === 'done' ? Infinity : eclipseFx.waveRadius);
      if (beat === 'done') eclipseWaveR = -1;
    }
    forest.trees.tickFalls(worldDt, physics.world, R);
    eclipse.update(show, spells.current.id === 'eclipse', spells.ready(eclipseIndex));
    if (eclipse.active) {
      // Han snur seg mot der planeten skal treffe
      wizard.turnTo(Math.atan2(-(eclipseTarget.x - player.feet.x), -(eclipseTarget.z - player.feet.z)));
      rig.shake(eclipse.shake);
    }
    wizard.group.updateMatrixWorld(true);
    wizard.who.model.joints.spine.getWorldPosition(eclipseChest);
    eclipseFx.update(eclipse.active ? eclipse.t : ECLIPSE_T.end + 5, worldDt, gfx.camera, eclipseChest);
    // Kameraet: tilter opp mot den svarte sola, og følger planeten ned
    eclipse.cam(eclipseCam);
    const c = rig.cine;
    c.weight = eclipseCam.weight;
    c.pitch = eclipseCam.pitch;
    c.back = eclipseCam.back;
    c.fov = eclipseCam.fov;
    c.rise = eclipse.active ? Math.max(0, wizard.who.model.root.position.y) : 0;
    // Skjermbildet og formørkelsen
    eclipse.screen(eclipseScreen);
    eclipseDark = eclipse.active ? eclipseScreen.sun : Math.max(0, eclipseDark - dt);
    const look = gfx.post.eclipse;
    look.on = show && (eclipse.active || eclipseDark > 0.001);
    if (look.on) {
      look.lens = eclipseScreen.lens;
      look.lines = eclipseScreen.lines;
      look.duo = eclipseScreen.duo;
      look.invert = eclipseScreen.invert;
      look.flash = eclipseScreen.flash;
      look.aberr = eclipseScreen.aberr;
      look.shock = eclipseScreen.shock;
      look.shockAmount = eclipseScreen.shockAmount;
      look.time += dt;
      gfx.camera.updateMatrixWorld();
      look.aim(gfx.camera, eclipseFx.sunAt, eclipseFx.sunRadius, eclipse.t >= ECLIPSE_T.impact ? eclipseTarget : eclipseFx.centre);
    }
    if (playing) loop.timeScale *= eclipse.timeScale;
  }
  /** Planeten treffer: den borer seg ned og graver et krater, og så står tiden stille. */
  function eclipseImpact(): void {
    const p = eclipseTarget;
    const terrain = forest.terrain;
    const faces = terrain.dig(p.x, p.z, ECLIPSE.craterRadius, ECLIPSE.craterRadius * 0.4);
    terrain.rebuildCollider(physics.world, R);
    const reach = ECLIPSE.craterRadius * CRATER.reach * 1.2;
    wildfire.groundChanged(faces, p.x, p.z, ECLIPSE.craterRadius * 0.85, reach, (x, z) => terrain.heightAt(x, z));
    forest.grass.reshape(p.x, p.z, ECLIPSE.craterRadius * 0.85, reach, (x, z) => terrain.heightAt(x, z));
    biteQ.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    worldCutter.cut(p.clone().setY(p.y + 1), ECLIPSE.craterRadius * 0.8, biteQ);
    eclipseSounds.impact();
  }
  /** Smellet etter stillstanden: sjokkbølgen farer ut. Her legges det fram hva den skal ta, i den rekkefølgen den når det. */
  function eclipseBurst(): void {
    const p = eclipseTarget;
    eclipseBlastAt.set(p.x, p.y + 1.5, p.z);
    const t = forest.trees;
    eclipseWaveTrees = [];
    t.trees.forEach((info, i) => {
      if (t.canTopple(i)) eclipseWaveTrees.push({ i, d: Math.hypot(info.x - p.x, info.z - p.z) });
    });
    eclipseWaveTrees.sort((a, b) => a.d - b.d);
    eclipseWaveProps = [];
    for (const prop of props.list) {
      if (prop.broken) continue;
      const at = prop.body.translation();
      eclipseWaveProps.push({ prop, d: Math.hypot(at.x - p.x, at.z - p.z) });
    }
    eclipseWaveProps.sort((a, b) => a.d - b.d);
    eclipseTreeDone = eclipsePropDone = 0;
    eclipseWaveR = 0;
    // Alt løst rundt nedslaget kastes til værs med en gang
    pushBodies(physics, eclipseBlastAt, ECLIPSE_BLAST);
    eclipseSounds.burst();
    rig.kick(14);
  }
  const eclipsePushed: [RAPIER.RigidBody, number, number, number][] = [];
  /** Sjokkbølgen er kommet `r` m ut: alt mellom forrige og denne radiusen veltes, knuses, drepes og slenges av gårde. */
  function eclipseWave(r: number): void {
    const p = eclipseTarget;
    const from = eclipseWaveR;
    eclipseWaveR = r;
    eclipseFx.vapor(monsters.eclipse(p.x, p.z, r, ECLIPSE.bossShare, eclipseHit));
    eclipseFx.vapor(swarm.eclipse(p.x, p.z, r));
    // Trærne knekker og deiser i bakken, bort fra smellet (kjempetreet med døra blir stående)
    const terrain = forest.terrain;
    while (eclipseTreeDone < eclipseWaveTrees.length && eclipseWaveTrees[eclipseTreeDone]!.d <= r) {
      forest.trees.topple(eclipseWaveTrees[eclipseTreeDone++]!.i, p.x, p.z, physics.world, (x, z) => terrain.heightAt(x, z));
    }
    // Hus, gjerder, kasser og tønner knuses
    while (eclipsePropDone < eclipseWaveProps.length && eclipseWaveProps[eclipsePropDone]!.d <= r) {
      const { prop } = eclipseWaveProps[eclipsePropDone++]!;
      if (!prop.broken) destruction.damage(prop, 1e6, eclipseBlastAt, ECLIPSE_BLAST);
    }
    // Løse ting (biter, steiner, det som nettopp ble knust) slenges utover idet bølgen passerer
    eclipsePushed.length = 0;
    physics.world.bodies.forEach((body) => {
      if (!body.isDynamic() || body.handle === player.body.handle) return;
      const at = body.translation();
      const dx = at.x - p.x;
      const dz = at.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d <= from || d > r || d < 1e-3) return;
      const m = body.mass() * blastResist.of(body) * ECLIPSE.wavePush * Math.max(0.4, 1 - d / 260);
      eclipsePushed.push([body, (dx / d) * m, m * 0.55, (dz / d) * m]);
    });
    for (const [body, x, y, z] of eclipsePushed) {
      const at = body.translation();
      body.applyImpulseAtPoint({ x, y, z }, { x: at.x, y: at.y - 0.15, z: at.z }, true);
    }
  }
  // Meteor: faller fra himmelen, river opp alt rundt seg og graver et krater
  const meteor = new Meteor(physics, fireFlames, fireSmoke, dust, new MeteorSounds(audio), player.collider, (x, z) => forest.terrain.heightAt(x, z));
  gfx.scene.add(meteor.group);
  const biteQ = new THREE.Quaternion();
  meteor.onImpact = (point) => {
    // Biter av alt rundt treffet (trær, hus, steiner); bitene blåses ut
    biteQ.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    worldCutter.cut(point.clone().setY(point.y + 0.3), METEOR.bite, biteQ);
    // Krater i bakken (hvis den traff bakken eller noe som står på den)
    const terrain = forest.terrain;
    if (point.y - terrain.heightAt(point.x, point.z) < 4) {
      const faces = terrain.dig(point.x, point.z);
      terrain.rebuildCollider(physics.world, R);
      wildfire.groundChanged(faces, point.x, point.z, CRATER.radius * 0.85, CRATER.radius * CRATER.reach * 1.2, (x, z) => terrain.heightAt(x, z));
      forest.grass.reshape(point.x, point.z, CRATER.radius * 0.85, CRATER.radius * CRATER.reach * 1.2, (x, z) => terrain.heightAt(x, z));
    }
    pushBodies(physics, point, meteor.explosion);
    destruction.blast(point, METEOR_EXPLOSION);
    // I dammen: en svær vannsøyle og damp i stedet for brann
    if (water.depthAt(point.x, point.z) > 0.1) {
      water.splash(point.x, point.z, 1);
      water.steam(point.x, water.pool.level, point.z, 2);
    } else wildfire.igniteAt(point, 4.5);
    const c = player.feet;
    const dist = Math.hypot(point.x - c.x, point.y - (c.y + 0.9), point.z - c.z);
    rig.shake(shakeAt(dist));
    const dmg = selfBlastDamage(dist, METEOR_EXPLOSION);
    if (dmg > 0 && shield.absorb(point, dmg)) return;
    hurt(dmg, point, METEOR_EXPLOSION);
  };
  // Lyn i stormen: slår helst ned i høye trær, tenner ild og dytter ting
  const lightning = new Lightning(createRng(Date.now() % 7919), sparks);
  gfx.scene.add(lightning.group);
  const thunder = new ThunderSounds(audio);
  const strikeList: StrikeCandidate[] = [];
  const strikeIndex: number[] = [];
  function strikeCandidates() {
    strikeList.length = 0;
    strikeIndex.length = 0;
    const t = forest.trees;
    t.trees.forEach((info, i) => {
      if (!t.colliders[i] || info.height < 2) return;
      const ground = t.groundY[i] ?? forest.terrain.heightAt(info.x, info.z);
      strikeList.push({ x: info.x, y: ground + info.height * 0.92, z: info.z, height: info.height });
      strikeIndex.push(i);
    });
    return { list: strikeList, index: strikeIndex };
  }
  lightning.onThunder = (point, dist, delay) => {
    thunder.strike(point.x, point.y, point.z, dist, delay);
  };
  lightning.onStrike = (point, tree) => {
    // Toppen av treet splintres
    if (tree >= 0) {
      biteQ.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      worldCutter.cut(point, 1.3, biteQ);
      const info = forest.trees.trees[tree];
      const base = new THREE.Vector3(info.x, forest.trees.groundY[tree] ?? point.y, info.z);
      wildfire.igniteAt(base, LIGHTNING.ignite);
    }
    wildfire.igniteAt(point, LIGHTNING.ignite);
    pushBodies(physics, point, LIGHTNING_EXPLOSION);
    destruction.blast(point, LIGHTNING_EXPLOSION);
    const c = player.feet;
    const dist = Math.hypot(point.x - c.x, point.y - (c.y + 0.9), point.z - c.z);
    rig.shake(shakeAt(dist, LIGHTNING_EXPLOSION.radius * 2) * 0.7);
    const dmg = selfBlastDamage(dist, LIGHTNING_EXPLOSION);
    if (dmg > 0 && shield.absorb(point, dmg)) return;
    hurt(dmg, point, LIGHTNING_EXPLOSION);
  };
  // Svart hull: drar alt inn i en virvel, spiser det og kollapser til slutt
  const blackHole = new BlackHole(physics, props, chunks, destruction, sparks, dust, new VoidSounds(audio), player.collider);
  gfx.scene.add(blackHole.group);
  const holeQ = new THREE.Quaternion();
  blackHole.onBite = (centre, radius) => {
    holeQ.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    worldCutter.cut(centre, radius, holeQ);
  };
  blackHole.onHurt = (amount, from) => hurt(amount, from);
  blackHole.eatOther = (body) => monsters.eat(body);
  blackHole.onCollapse = (centre, eaten) => {
    const base = collapseExplosion(eaten);
    const e = { ...base, damage: base.damage * collapseMul(build, 'void') };
    pushBodies(physics, centre, e);
    destruction.blast(centre, e);
    const c = player.feet;
    const dist = Math.hypot(centre.x - c.x, centre.y - (c.y + 0.9), centre.z - c.z);
    rig.shake(shakeAt(dist, e.radius) * 0.8);
    const dmg = selfBlastDamage(dist, e);
    if (dmg > 0 && shield.absorb(centre, dmg)) return;
    hurt(dmg, centre, e);
  };
  physics.onContactForce = (h1, h2, force) => {
    destruction.contact(h1, h2, force);
    chunks.contact(h1, h2, force);
  };

  const fps = new FpsCounter(() => {
    const p = player.feet;
    return `${player.speed.toFixed(1)} m/s${player.grounded ? '' : ' · in the air'}\nx ${p.x.toFixed(0)} y ${p.y.toFixed(1)} z ${p.z.toFixed(0)}`;
  });

  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const feet = new THREE.Vector3();
  let time = 0;
  let wantBackpedal = false;
  const still = new THREE.Vector3();

  // Menykamera: foran magikeren, litt til siden så menyen får plass til venstre
  const showPos = new THREE.Vector3();
  const showLook = new THREE.Vector3();
  const showQuat = new THREE.Quaternion();
  const lookHelper = new THREE.PerspectiveCamera();
  function showcase(at: THREE.Vector3, heading: number, t: number, blend: number): void {
    const a = heading + 0.35 + Math.sin(t * 0.12) * 0.18;
    showPos.set(at.x - Math.sin(a) * 3.6, at.y + 1.55, at.z - Math.cos(a) * 3.6);
    // Se litt til venstre for magikeren, så han står til høyre i bildet
    const side = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
    showLook.set(at.x, at.y + 1.05, at.z).addScaledVector(side, 1.15);
    lookHelper.position.copy(showPos);
    lookHelper.lookAt(showLook);
    showQuat.copy(lookHelper.quaternion);
    const k = blend * blend * (3 - 2 * blend); // myk overgang
    gfx.camera.position.lerp(showPos, k);
    gfx.camera.quaternion.slerp(showQuat, k);
  }

  if (settings.weather !== 'auto') {
    weather.snap(settings.weather);
    weather.clock.choice = settings.weather;
  } else weather.snap('sun');
  applySettings(settings);
  gfx.camera.fov = settings.fov;
  gfx.camera.updateProjectionMatrix();

  const loop = new FixedStepLoop({
    fixedUpdate: (dt) => {
      if (state.state !== 'playing') {
        wantBackpedal = false;
        input.endFrame();
        return;
      }

      rig.forward(fwd);
      rig.right(right);
      // Besvimt: ingen styring
      const awake = faintT < 0;
      // Fast i edderkoppnett: hvert nytt trykk på en bevegelsestast river litt
      const webbed = monsters.webs.stuck;
      const tugged = awake && (input.pressed('forward') || input.pressed('back') || input.pressed('left') || input.pressed('right'));
      if (webbed && tugged) monsters.webs.struggle();
      // I hånda til The Troll: hvert trykk vrir deg litt løsere
      if (grabbedBy?.mashToEscape && tugged) grabStruggle?.();
      // Under Eclipse svever han, og kan ikke gå
      const steer = awake && !eclipse.active;
      const f = steer ? (input.held('forward') ? 1 : 0) - (input.held('back') ? 1 : 0) : 0;
      const s = steer ? (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0) : 0;
      const wish = new THREE.Vector3().addScaledVector(fwd, grabbedBy ? 0 : f).addScaledVector(right, grabbedBy ? 0 : s);
      if (wish.lengthSq() > 1) wish.normalize();
      // Vannet bremser deg ikke, men du plasker og lager ringer når du vasser
      const wading = Math.min(water.depthAt(player.feet.x, player.feet.z), water.pool.level - player.feet.y) > 0.05;
      // Slim (Slimkongens pøler), ildkule-lading og solstråle-kanalisering bremser deg litt
      wish.multiplyScalar(slowMul * (fireCast.phase === 'charge' ? FIRE_CHARGE.slow : 1) * (solarBeam.active ? SOLAR_BEAM.moveSlow : 1));
      slowMul = 1;

      // Vær og vann påvirker ikke hvordan du beveger deg: alltid fullt grep, ingen vind som dytter
      // Kanten av verden: åsene blir for bratte, og et mildt dytt holder deg inne
      const edge = Math.hypot(player.feet.x, player.feet.z) - WORLD.playRadius;
      if (edge > 0) {
        const k = (-Math.min(edge, 4) * 4) / Math.hypot(player.feet.x, player.feet.z);
        player.drift.x += player.feet.x * k;
        player.drift.z += player.feet.z * k;
      }
      // Et monster traff deg: du dyttes bakover en liten stund
      if (knock.lengthSq() > 0.01) {
        player.drift.add(knock);
        // Kastet gjennom lufta: farten holder seg til du lander
        if (flung && player.grounded && player.velocity.y <= 0) flung = false;
        if (!flung) knock.multiplyScalar(Math.exp(-dt * 7));
      } else knock.set(0, 0, 0);
      const wasGrounded = player.grounded;
      blinkPool.update(dt, teleportCooldownSec());
      if (blinkBoostT > 0) blinkBoostT = Math.max(0, blinkBoostT - dt);
      player.speedMul = baseSpeedMul * (blinkBoostT > 0 ? TELEPORT.speedBoost : 1);
      const moving = wish.lengthSq() > 1e-4;
      const sprinting = stamina.step(steer && !grabbedBy && !webbed && input.held('sprint'), moving, dt);
      wantBackpedal = steer && !grabbedBy && !webbed && f < 0 && !sprinting;
      player.step(
        {
          wishX: wish.x,
          wishZ: wish.z,
          sprint: sprinting,
          jumpPressed: steer && !grabbedBy && !webbed && input.pressed('jump'),
          jumpHeld: steer && !grabbedBy && !webbed && input.held('jump'),
        },
        dt,
      );
      if (sprinting && bonus.silkTrail && player.grounded) {
        silkTrail.drop(player.feet.x, player.feet.y, player.feet.z);
      }
      // Inni Slimkongen: du sitter fast der han holder deg (eller er fri hvis han er borte)
      if (grabbedBy) {
        if (grabbedBy.dead || !monsters.list.includes(grabbedBy)) releaseGrab({ x: grabAt.x, y: grabAt.y + 0.5, z: grabAt.z });
        else player.teleport(grabAt);
      }
      // Plask når du hopper uti, og små ringer når du vasser
      if (wading && !wasWading && player.velocity.y < -2) water.splash(player.feet.x, player.feet.z, Math.min(1, 0.3 + -player.velocity.y * 0.06));
      wasWading = wading;
      wadeT -= dt;
      if (wading && player.speed > 0.6 && wadeT <= 0) {
        water.ripple(player.feet.x, player.feet.z, 0.6 + player.speed * 0.12);
        water.splash(player.feet.x, player.feet.z, 0.12, false);
        wadeT = 0.32;
      }
      if (!wasGrounded && player.grounded) {
        rig.land(player.lastLandingSpeed);
        wizard.land(player.lastLandingSpeed);
        steps.land(surfaceUnderPlayer(), player.lastLandingSpeed);
        hurt(fallDamage(player.lastLandingSpeed) * bonus.selfDamageMul);
      }
      if (player.justJumped) steps.jump(surfaceUnderPlayer());
      if (awake && !wheel.open && input.pressed('attack')) castSpell();
      if (awake && !wheel.open && input.pressed('castShield')) castQuickShield();
      // Hold E for å vise teleport-indikatoren, slipp E for å blinke (høyreklikk avbryter)
      const canBlinkAim = awake && !wheel.open && !grabbedBy && !eclipse.active && knows(build, 'teleport') && blinkPool.ready;
      if (input.pressed('castTeleport')) {
        teleportCanceled = false;
        if (canBlinkAim) teleportAiming = true;
      }
      if (teleportAiming && (!awake || wheel.open || grabbedBy || eclipse.active || input.held('spellMenu'))) {
        teleportAiming = false;
        teleportCanceled = true;
        teleport.showMarker(null);
      }
      if (teleportAiming && !input.held('castTeleport')) {
        teleportAiming = false;
        teleport.showMarker(null);
        if (!teleportCanceled) castQuickTeleport();
      }
      if (awake && !wheel.open && !grabbedBy && input.pressed('altCast')) altCast();
      if (awake && !wheel.open && input.pressed('interact')) buildings.interact();
      SPELL_ACTIONS.forEach((a, i) => {
        const idx = WHEEL_SPELL_INDICES[i];
        if (awake && idx !== undefined && input.pressed(a)) selectSpell(idx);
      });
      // Passiv Slim-trykkbølge: en ring i fast takt (ventetiden til formelen), så lenge det er noe innenfor rekkevidde
      if (awake && slimePulseIndex >= 0 && knows(build, 'slimePulse') && spells.ready(slimePulseIndex)) {
        const reach = SLIME_PULSE.radius * areaMul(build, 'slimePulse') * bonus.areaMul;
        const f = player.feet;
        if (swarm.countNear(f.x, f.z, reach) > 0 || monsters.list.some((m) => !m.dead && Math.hypot(m.centre().x - f.x, m.centre().z - f.z) < reach + m.radius)) triggerSlimePulse();
      }
      // Passiv Chain Spark: lynet slår i fast takt så lenge noe står innen rekkevidde
      if (awake && !health.dead && chainSparkIndex >= 0 && knows(build, 'chainSpark') && spells.ready(chainSparkIndex) && chainCaster.inReach(player.feet.x, player.feet.z)) triggerChainSpark();
      // Passiv Root Spikes: røttene bryter opp i fast takt så lenge noe står innen rekkevidde
      if (awake && !health.dead && rootSpikesIndex >= 0 && knows(build, 'rootSpikes') && spells.ready(rootSpikesIndex) && rootCaster.inReach(player.feet.x, player.feet.z)) triggerRootSpikes();
      input.endFrame();

      fireball.wind.set(weather.wind.x * WIND.fireball, 0, weather.wind.z * WIND.fireball);
      wildfire.weather = weather.fire;
      pushWithWind(physics.world, player.feet, weather.wind, weather.strength, dt, (b) => {
        const t = b.translation();
        return sheltered(t.x, t.y + 0.6, t.z, b);
      });
      blast.fixedUpdate(dt);
      meteor.fixedUpdate(dt);
      if (faintT < 0) blackHole.fixedUpdate(dt, player);
      else blackHole.fixedUpdate(dt, { feet: player.feet, drift: new THREE.Vector3() });
      const hole = blackHole.pullInfo();
      if (hole) swarm.pull(hole.centre, hole.scale, dt, VOID.reach * reachMul(build, 'void'));
      fireball.fixedUpdate(dt);
      fireGround.fixedUpdate(dt);
      water.fixedUpdate(dt);
      monsterWorld.playerAlive = faintT < 0 && !health.dead;
      monsters.fixedUpdate(dt, monsterWorld);
      shield.fixedUpdate(dt, player.feet);
      area.fixedUpdate(dt);
      buildings.fixedUpdate(dt);
      wildfire.fixedUpdate(dt, player.feet);
      spells.update(dt);
      destruction.fixedUpdate(dt);
      chunks.fixedUpdate(dt);
      updateHealth(dt);
      physics.step(dt);
      ragdoll?.capture();

      // Falt ut av verden? Tilbake til start.
      if (player.feet.y < -25 && faintT < 0) {
        player.teleport(spawn);
        hurt(20);
      }
    },
    render: (alpha, frameDt, realDt) => {
      if (menuArt()?.covering) {
        input.consumeMouse();
        ambience.update(frameDt);
        fps.update(realDt);
        return;
      }
      time += frameDt;
      hud.update(frameDt, health, stamina);
      const heldByTroll = grabbedBy?.mashToEscape ? grabbedBy : null;
      hud.struggle(monsters.webs.stuck ? monsters.webs.struggleProgress : heldByTroll ? heldByTroll.struggleProgress : null, monsters.webs.stuck ? 'Stuck in a web!' : 'Grabbed!', () => ['forward', 'left', 'back', 'right'].map((a) => keyLabel(bindings[a as 'forward'][0] || bindings[a as 'forward'][1] || '')).join(' '));
      const fa = faintAmount();
      hud.faint(fa, faintT >= FAINT.text[0] && faintT < FAINT.text[1]);
      physics.sync(alpha);
      const playing = state.state === 'playing';
      const m = input.consumeMouse();
      // Hjulet: hold høyre mus og dra mot en trylleformel, slipp for å velge
      const wantWheel = playing && faintT < 0 && input.pointerLocked && input.held('spellMenu');
      if (wantWheel && !wheel.open) {
        wheel.show(true);
        picker.reset();
        wheelHover = null;
      }
      if (wheel.open) {
        picker.move(m.dx, m.dy);
        const h = picker.hovered;
        if (h !== wheelHover && h !== null) ui.play('hover');
        wheelHover = h;
        wheel.updateWheel(picker.x, picker.y, h, spells.selected);
        if (!wantWheel) {
          wheel.show(false);
          if (h !== null) {
            const idx = WHEEL_SPELL_INDICES[h];
            if (idx !== undefined) selectSpell(idx);
          }
        }
      } else if (playing) {
        rig.look(m.dx, m.dy);
        // Hjulet endrer størrelsen på området når du merker et område
        if (area.mode === 'aim') area.wheel(m.wheel);
        else if (m.wheel) rig.zoom(m.wheel);
      }
      const drawOk = playing && faintT < 0 && !wheel.open && input.pointerLocked;
      menus.showLockHint(playing && !input.pointerLocked);

      player.renderFeet(alpha, feet);
      if (ragdoll) {
        // Kameraet følger den slappe kroppen
        ragdoll.sync(alpha);
        ragdoll.centre(tmpCentre);
        tmpCentre.y -= BODY.eyeHeight - 1.1;
        camFeet.lerp(tmpCentre, Math.min(1, frameDt * 8));
      } else camFeet.copy(feet);
      // Off-side skulderkamera under Solar Beam så både magikerens positur og strålen leses rått!
      if (solarBeam.active && playing && faintT < 0) {
        rig.focus.weight = 1;
        rig.focus.side = solarBeam.firing ? 0.88 : 0.72;
        rig.focus.up = solarBeam.firing ? -0.1 : -0.06;
        rig.focus.back = solarBeam.firing ? -0.55 : -0.35;
        rig.focus.fov = solarBeam.firing ? 5.5 : 1.5;
      } else {
        rig.focus.weight = 0;
      }
      rig.update(camFeet, ragdoll ? 0 : player.speed, player.grounded, stamina.sprinting, frameDt, player.collider);

      // I menyen viser kameraet magikeren forfra. Glir over til vanlig kamera.
      const inMenu = state.state === 'menu';
      menuBlend += ((inMenu ? 1 : 0) - menuBlend) * Math.min(1, frameDt * 3.5);
      if (!inMenu && menuBlend < 0.002) menuBlend = 0;
      if (menuBlend > 0) showcase(feet, wizard.group.rotation.y, time, menuBlend);
      updateIntro(frameDt);

      wizard.floating = !!grabbedBy && faintT < 0;
      wizard.update(feet, playing ? player.velocity : still, player.grounded || inMenu, frameDt, playing && wantBackpedal, rig.yaw);
      forest.update(time);
      leaves.update(time, frameDt, gfx.camera.position, weather.wind, weather.strength);
      props.syncBatches();
      // Den store skogen: skyggene følger deg, og trær langt inne i tåka tegnes ikke
      gfx.followShadow(feet.x, feet.y, feet.z);
      cullT -= frameDt;
      if (cullT <= 0) {
        cullT = 0.25;
        const fogFar = (gfx.scene.fog as THREE.Fog).far;
        forest.terrain.cull(gfx.camera.position.x, gfx.camera.position.z, fogFar);
        forest.trees.cull(gfx.camera.position.x, gfx.camera.position.z, fogFar * 0.85);
        forest.grass.cull(gfx.camera.position.x, gfx.camera.position.z, fogFar * 0.85);
        forest.undergrowth.bushes.cull(gfx.camera.position.x, gfx.camera.position.z, fogFar * 0.85);
      }
      brookNear = nearestOnLine(feet.x, feet.z, BROOK.points);
      ambience.setBrook(brookNear.x, brookBed(brookNear.t) + BROOK.water, brookNear.z);
      ambience.setListener(feet.x, feet.z);
      if (forceWait > 0) {
        forceWait -= frameDt;
        if (forceWait <= 0) {
          aimNow();
          fan(forceShots, (to) => blast.fire(tip, to, true));
        }
      }
      blast.update(frameDt, alpha);
      if (fireCast.phase !== 'idle') {
        if (fireCast.phase === 'charge') {
          wizard.turnTo(rig.yaw);
          wizard.who.castLevel = fireCast.level;
          const stopped = !playing || faintT >= 0 || wheel.open || spells.current.id !== 'fire';
          if (!stopped && !input.held('attack') && fireCast.ready) {
            // Under kontroll og sluppet: flammen flyr over på staven og skytes
            fireCast.release();
            wizard.who.cast('fire');
          } else if (stopped || !input.held('attack')) {
            // Sluppet for tidlig (eller avbrutt): flammen slukner
            fireCast.fizzle();
            wizard.who.stopCast();
          }
        }
        wizard.palmWorld(palm);
        wizard.tipWorld(fireTip);
        if (fireCast.update(frameDt, palm, fireTip)) {
          aimNow();
          fan(projectiles(build, 'fire') + bonus.extraCast, (to) => {
            fireball.fire(tip, to);
            return true;
          });
          spells.trigger();
        }
      }
      fireball.update(frameDt, alpha);
      fireGround.update(playing ? frameDt : 0);
      // Gresset der det brenner svis svart og brenner ned
      paintUniforms.uGrassBurnCount.value = fireGround.scorch(paintUniforms.uGrassBurn.value);
      // Brannen høres fra flekken som er nærmest
      fireGround.loudest(player.feet.x, player.feet.z, blazeAt);
      fireSounds.setBlaze(playing ? blazeAt.k * 0.55 : 0, blazeAt.x, blazeAt.y, blazeAt.z, frameDt);
      if (solarBeam.active) {
        wizard.turnTo(rig.yaw);
        wizard.who.castLevel = solarBeam.animLevel;
        const stopped = !playing || faintT >= 0 || wheel.open || !!grabbedBy || eclipse.active || spells.current.id !== 'solarBeam' || !input.held('attack');
        if (stopped) {
          stopSolarBeam();
        } else {
          setCameraAim();
          wizard.tipWorld(tip);
          if (solarBeam.firing) rig.shake(0.045);
          if (solarBeam.update(frameDt, tip, aimFrom, aimDir)) stopSolarBeam();
        }
      } else {
        solarBeam.update(frameDt, tip, aimFrom, aimDir);
      }
      updateCut(realDt, playing, drawOk);
      cutFx.update(frameDt);
      updateEclipse(realDt, frameDt, playing, drawOk);
      updateGravity(realDt, frameDt, playing, drawOk);
      updateDemon(realDt, frameDt, playing, drawOk);
      // Ringen som viser hvor meteoren treffer
      const meteorAim = playing && faintT < 0 && !wheel.open && spells.current.id === 'meteor';
      if (meteorAim) setCameraAim();
      meteor.aim(aimFrom, aimDir, meteorAim);
      meteor.update(frameDt, alpha);
      const holeAim = playing && faintT < 0 && !wheel.open && spells.current.id === 'void';
      if (holeAim) setCameraAim();
      blackHole.aim(aimFrom, aimDir, holeAim);
      blackHole.update(frameDt);
      wildfire.update(frameDt, playing);
      shield.update(frameDt, alpha, gfx.camera);
      // Markør der du havner mens du holder E inne (Phase Blink) eller bruker sandkasse-område
      if (playing && faintT < 0 && !wheel.open && area.active) {
        setCameraAim();
        teleport.showMarker(null);
        area.aim(aimFrom, aimDir, player.feet);
      } else if (playing && faintT < 0 && !wheel.open && teleportAiming && blinkPool.ready) {
        setCameraAim();
        teleport.showMarker(teleport.findTarget(aimFrom, aimDir, player.feet));
      } else teleport.showMarker(null);
      area.update(frameDt, playing && faintT < 0 && !wheel.open);
      buildings.update(frameDt, player.feet, playing && faintT < 0 && !wheel.open && !area.active && !cutMagic.active);
      teleport.update(frameDt);
      silkTrail.update(frameDt);
      slimePulseFx.update(frameDt);
      orbHitT = Math.max(0, orbHitT - frameDt);
      arcaneOrbs.update(playing ? frameDt : 0, player.feet.x, player.feet.y, player.feet.z, faintT < 0 && !health.dead);
      chainSpark.update(playing ? frameDt : 0);
      rootSpikes.sun.copy(gfx.sun.position).sub(gfx.sun.target.position).normalize();
      rootSpikes.update(playing ? frameDt : 0);
      wheel.updateBadge(spells, solarBeam.active && spells.current.id === 'solarBeam' ? solarBeam.remainingFraction : undefined);
      hud.updateQuickSlots(
        {
          known: knows(build, 'shield'),
          key: keyLabel(bindings.castShield[0] || bindings.castShield[1] || 'KeyQ'),
          cooldown: spells.cooldownFraction(shieldIndex),
          active: shield.active ? shield.level : undefined,
        },
        {
          known: knows(build, 'teleport'),
          key: keyLabel(bindings.castTeleport[0] || bindings.castTeleport[1] || 'KeyE'),
          cooldown: blinkPool.cooldownFraction,
          aiming: teleportAiming,
          charges: blinkPool.charges,
          maxCharges: blinkPool.maxCharges,
        },
      );
      const h = gfx.renderer.domElement.height;
      sparks.setViewportHeight(h, gfx.camera.fov);
      fireFlames.setViewportHeight(h, gfx.camera.fov);
      fireSmoke.setViewportHeight(h, gfx.camera.fov);
      dust.setViewportHeight(h, gfx.camera.fov);
      sparks.update(frameDt);
      fireFlames.update(frameDt);
      fireSmoke.update(frameDt);
      dust.update(frameDt);
      ambience.update(frameDt);
      weather.update(frameDt, ambience.gust);
      const wp = weather.params;
      ambience.setWeather(wp.wind, wp.rain * (1 - rainShelter * 0.45), wp.fog);
      // Regnet vises ikke inne i husene
      gfx.camera.getWorldPosition(aimFrom);
      const under = wp.rain > 0.01 && sheltered(aimFrom.x, aimFrom.y + 0.3, aimFrom.z);
      rainShelter += ((under ? 1 : 0) - rainShelter) * Math.min(1, frameDt * 5);
      // Lyn bare mens du spiller (ikke i menyen eller pausen)
      if (playing) lightning.update(frameDt, wp.storm, player.feet, strikeCandidates, (x, z) => forest.terrain.heightAt(x, z));
      // Stemningen følger rundetiden: dag, gyllen kveld og skumring. Sandkassa har alltid dag.
      const mood = moodAt(moodPreview ?? (survival.active ? survival.time : null), weatherFx.mood);
      // Eclipse: sola formørkes, og dagen blir til trolsk indigo-skumring med stjerner
      if (eclipseDark > 0.001) {
        ECLIPSE_MOOD.elevation = mood.elevation;
        mixMood(mood, ECLIPSE_MOOD, eclipseDark, mood);
      }
      sunDirectionFor(mood.elevation, gfx.sunDirection);
      skySun.copy(gfx.sunDirection);
      waterUniforms.uSunDir.value.copy(gfx.sunDirection);
      forest.brook.setView(gfx.renderer.domElement.height / gfx.renderer.getPixelRatio(), gfx.camera.fov);
      gfx.post.setLook({ tint: mood.tint, shadowTint: mood.shadowTint, saturation: mood.saturation, contrast: mood.contrast, bloom: mood.bloom, rays: mood.rays * (1 - wp.cloud * 0.8) * (1 - wp.fog), rayColor: mood.sunColor });
      forest.motes.setGlow(mood.glow);
      // Vinduene i hyttene lyser sterkere når det mørkner
      buildings.setGlow(0.5 + mood.glow * 1.4);
      critterLight.setRGB(mood.sunColor[0], mood.sunColor[1], mood.sunColor[2]).multiplyScalar(0.5 + 0.5 * Math.min(1, mood.sun)).lerp(GREY_LIGHT, wp.cloud * 0.5);
      forest.critters.update(time, frameDt, mood.glow, wp.rain, critterLight, gfx.renderer.getPixelRatio());
      // Krateret og støvet fra Gravity Crush lyser ikke i skumringen
      gravityFx.daylight.copy(critterLight);
      weatherFx.update(frameDt, weather, gfx.camera, feet, playing, rainShelter, lightning.flash);
      // Regndråper lager små ringer på dammen
      if (Math.random() < frameDt * wp.rain * 14) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * WORLD.pond.radius * 0.85;
        water.ripple(WORLD.pond.x + Math.cos(a) * r, WORLD.pond.z + Math.sin(a) * r, 0.35 + Math.random() * 0.3);
      }
      forest.pond.update(time, frameDt, feet.x, feet.z);
      water.update(frameDt);
      monsters.update(frameDt, gfx.camera);
      // De store som brenner slipper også glør
      if (playing) {
        for (const m of monsters.list) {
          if (m.dead || m.burnT <= 0 || Math.random() > frameDt * 14) continue;
          const c = m.centre();
          shedEmber(c.x, c.y + (Math.random() - 0.3) * m.radius, c.z, m.radius * 1.6);
        }
      }
      // Svermen og bølgene står stille i pausen og menyen
      if (playing) {
        swarmWorld.playerAlive = faintT < 0 && !health.dead;
        if (shield.active) {
          shieldSphere.x = player.feet.x;
          shieldSphere.y = player.feet.y + SHIELD.centerY;
          shieldSphere.z = player.feet.z;
          swarmWorld.shield = shieldSphere;
        } else swarmWorld.shield = null;
        swarm.update(frameDt, swarmWorld);
        survival.bossOut = bosses.bossMonster !== null;
        if (faintT < 0) survival.update(frameDt, monsterWorld, survivalSpot);
        orbWorld.canCollect = faintT < 0 && !health.dead;
        if (faintT < 0) bosses.update(frameDt, survival.active ? survival.time : null, monsterWorld, bossSpot);
        if (victoryT > 0) {
          victoryT -= frameDt;
          if (victoryT <= 0) endRun(true);
        }
        closeCallT = Math.max(0, closeCallT - frameDt);
        updateSoulBursts();
        // Mål som nås midt i runden gir talentpoenget med en gang (og lagres, så det ikke kan gå tapt)
        goalCheckT -= frameDt;
        if (survival.active && goalCheckT <= 0 && faintT < 0 && !health.dead) {
          goalCheckT = 0.5;
          const fresh = claimGoals(meta, { time: survival.time, level: leveling.level, elites: runElites, bosses: bosses.killed });
          if (fresh.length) {
            runGoals.push(...fresh);
            saveMeta();
            // Sjefene har sin egen fanfare (troféet); de andre målene får en liten hilsen
            const shown = fresh.find((g) => g.kind !== 'boss');
            if (shown) {
              const spell = shown.unlocks && SPELLS.find((s) => s.id === shown.unlocks)?.name;
              leveling.announce(spell ? `Goal reached: ${spell} unlocked!` : `Goal reached: +${shown.points} upgrade point${shown.points === 1 ? '' : 's'}`);
              expSounds.levelUp();
            }
            // Et mål kan låse opp en passiv formel: kortet kan komme allerede i denne runden
            if (fresh.some((g) => g.unlocks)) {
              bonus = metaBonus(meta);
              applyBuild();
            }
          }
        }
        orbs.update(frameDt, orbWorld);
        damageNumbers.update(frameDt);
        expSounds.update(frameDt);
        leveling.update(frameDt);
        // Nytt nivå: valgkortene kommer et lite øyeblikk etter «Nivå N!»
        if (survival.active && cardsWaiting() && faintT < 0 && !health.dead && !wheel.open && !cutMagic.active && !eclipse.active && !solarBeam.active) {
          cardDelay += frameDt;
          if (cardDelay > 0.45) {
            cardDelay = 0;
            openCards();
          }
        } else cardDelay = 0;
      }
      orbs.setViewportHeight(h, gfx.camera.fov);
      orbs.draw();
      // Malte ting (trærne) svaier i samme vind, og løvet tynnes ut etter avstand fra kameraet
      paintUniforms.uTime.value = time;
      paintUniforms.uWind.value.set(Math.cos(weather.windAngle), Math.sin(weather.windAngle), 0.25 + weather.strength * 0.75 + ambience.gust * 0.1);
      gfx.camera.getWorldPosition(paintUniforms.uPaintEye.value);
      audio.updateListener(gfx.camera);
      // Bak det malte menybildet trengs ikke 3D-verdenen å tegnes
      if (!menuArt()?.covering) gfx.render();
      fps.update(realDt);
    },
  });
  // Bygg alle materialene med en gang (også de inne i husene og bitene etter
  // kutting), så spillet ikke hakker første gang noe nytt kommer i bildet.
  // Skjulte ting (portaler, kupler, skjoldet) vises et øyeblikk mens det bygges.
  // Lys røres ikke: antallet lys må være det samme som når spillet kjører.
  // Et usynlig slim, troll og edderkopp langt under bakken, så materialene deres bygges nå
  monsters.spawnSlime(1, '#6fd36a', new THREE.Vector3(0, -60, 0), Math.random).body.setEnabled(false);
  monsters.spawnTroll('#7f9a5a', new THREE.Vector3(4, -60, 0), Math.random).body.setEnabled(false);
  monsters.spawnSpider(['#3e3352', '#ff9f43'], new THREE.Vector3(8, -60, 0), Math.random).body.setEnabled(false);
  swarm.warmup();
  orbs.warmup();
  chunks.warmup(true);
  const hidden: THREE.Object3D[] = [];
  gfx.scene.traverse((o) => {
    if (!o.visible && !(o as THREE.Light).isLight) {
      hidden.push(o);
      o.visible = true;
    }
  });
  // Samler alle punktlysene (magi, brann, lyn, lamper) i en liten felles pool før
  // shaderne bygges, så hver piksel bare regner på 6 punktlys i stedet for 18.
  gfx.poolLights();
  // Lar nettleseren bygge flere materialer samtidig (der den kan), og tegner
  // ett bilde bak lasteskjermen så også skyggene er klare før du ser noe
  await gfx.renderer.compileAsync(gfx.scene, gfx.camera);
  gfx.render();
  for (const o of hidden) o.visible = false;
  chunks.warmup(false);
  monsters.clear();
  swarm.clear();
  orbs.clear();
  loop.start();

  // Lasteskjermen toner over i hovedmenyen oppå det samme bildet
  const loading = document.getElementById('loading');
  loading?.classList.add('done');
  document.body.classList.remove('is-loading');
  window.setTimeout(() => loading?.remove(), 900);
  bus.emit('ready', { physicsBodies: physics.bodyCount });

  // Gjør tilstanden synlig for automatiske tester.
  (window as unknown as { __game: unknown }).__game = { physics, fps, camera: gfx.camera, forest, player, rig, wizard, state, menus, input, gfx, getSettings: () => settings, audio, ambience, weather, weatherFx, lightning, water, monsters, steps, surfaceUnderPlayer, props, blast, castForceBlast, altCast, sparks, dust, destruction, fireball, wildfire, shield, teleport, area, buildings, chunks, worldCutter, cutMagic, swarm, survival, swarmWorld, orbs, leveling, cards, bosses, damageNumbers, results, getBuild: () => build, getMeta: () => meta, isGrabbed: () => !!grabbedBy, monsterWorld, survivalSpot, meteor, blackHole, spells, selectSpell, eclipse, eclipseFx, wheel, picker, health, stamina, silkTrail, slimePulseFx, arcaneOrbs, chainSpark, chainCaster, rootSpikes, rootCaster, gravity, gravityFx, gravitySounds, demon, fireGround, hud, hurt, getRagdoll: () => ragdoll, setMood: (seconds: number | null) => (moodPreview = seconds), ready: true };
}

main().catch((err) => {
  console.error(err);
  const el = document.querySelector('#loading .loading-text') ?? document.getElementById('loading');
  if (el) el.textContent = `Something went wrong: ${String(err)}`;
});
