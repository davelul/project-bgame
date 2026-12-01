import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SolarBeamSounds } from '../audio/SolarBeamSounds';
import type { Particles } from '../fx/Particles';
import { PLAYER_GROUPS } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { starTexture } from '../player/apprentice/textures';
import { Glints, orbMaterial, waveGeometry, waveMaterial } from './paintFx';
import { SOLAR_BEAM, solarTickDamage } from './solarBeamMath';

/**
 * Solstråle (Solar Beam — Boss 3 / The Troll):
 * Kanalisert, sveipbar og gjennomtrengende solstråle i håndmalt Ghibli-stil.
 *
 * - 0.25 s sol-samling ved stavtuppen (krympende gullringer + stjernegnister).
 * - Full stråle: hvitglødende kjerne-sylinder, malt gull/rav ytre aura,
 *   2 roterende spiral-plasmabånd langs strålen, pulserende fokus-ringer ved
 *   stavtuppen, glødende nedslagspunkt med sjokkbølge og dynamisk sol-lys.
 * - Piercer gjennom hele svermen og alle monstre langs strålen, og stopper
 *   rent mot terreng, trær, steiner og hus.
 */

const SOLAR_GLINT_COLORS = ['#fffdf0', '#ffe86b', '#ffba3b', '#ff8c24'].map((c) => new THREE.Color(c));
const SPARK_COLORS = ['#fff9d6', '#ffe066', '#ffaa2b', '#ff6e1a'].map((c) => new THREE.Color(c));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)]!;

const BEAM_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

/** Hvitglødende kjerne-sylinder med gyllen fresnel-kant og levende puls. */
function coreBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 1 },
      uCore: { value: new THREE.Color('#fffdf0') },
      uMid: { value: new THREE.Color('#ffe86b') },
    },
    vertexShader: BEAM_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uCore;
      uniform vec3 uMid;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float edge = 1.0 - facing;
        float flutter = 0.06 * sin(vUv.y * 42.0 - uTime * 34.0);
        // Myk tenning ved munningen og svakt avrundet ved enden
        float cap = smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.96, vUv.y);
        vec3 col = mix(uCore, uMid, smoothstep(0.28 + flutter, 0.62, edge));
        float a = smoothstep(0.95, 0.35, edge) * cap * uAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(col * a, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
  });
}

/** Ytre håndmalt sol-aura med løpende gylne/ravfargede cel-striper langs strålen. */
function auraBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uLen: { value: 16 },
      uAlpha: { value: 1 },
      uGold: { value: new THREE.Color('#ffd84d') },
      uAmber: { value: new THREE.Color('#ff8c24') },
    },
    vertexShader: BEAM_VERT,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLen;
      uniform float uAlpha;
      uniform vec3 uGold;
      uniform vec3 uAmber;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float s = vUv.y * uLen * 0.45 - uTime * 9.5;
        float band1 = 0.5 + 0.5 * sin(vUv.x * 6.2832 * 4.0 + s * 2.2);
        float band2 = 0.5 + 0.5 * sin(vUv.x * 6.2832 * 7.0 - s * 3.1 + 1.4);
        float streak = step(0.36, band1 * 0.65 + band2 * 0.35);
        float rim = smoothstep(0.08, 0.65, facing);
        float cap = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
        float a = (0.28 + 0.42 * streak) * rim * cap * uAlpha;
        if (a < 0.01) discard;
        vec3 col = mix(uAmber, uGold, streak);
        gl_FragColor = vec4(col * a, 0.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    toneMapped: false,
  });
}

/**
 * Bygger 2 flettede, håndmalte spiral-bånd (helices) langs +Z fra z=0 til z=1.
 * Båndene vender utover fra senteraksen og skalerer med (radius, radius, len).
 */
function helixRibbonGeometry(strands = 2, turns = 3.2, segments = 72, halfWidth = 0.24): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const r = 1.05;
  for (let s = 0; s < strands; s++) {
    const base = pos.length / 3;
    const offset = (s / strands) * Math.PI * 2;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const a = offset + u * turns * Math.PI * 2;
      // Litt smalere helt inne ved stavtuppen og ved treffet
      const taper = Math.sin(Math.min(1, u * 10) * (Math.PI * 0.5)) * Math.sin(Math.min(1, (1 - u) * 8) * (Math.PI * 0.5));
      const w = halfWidth * (0.35 + 0.65 * taper);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const cx = ca * r;
      const cy = sa * r;
      // Tangent-normal i xy-planet så båndet får tydelig malerisk bredde fra alle vinkler
      const tx = -sa * w;
      const ty = ca * w;
      pos.push(cx - tx, cy - ty, u, cx + tx, cy + ty, u);
      uv.push(u, 0, u, 1);
      if (i < segments) {
        idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function helixRibbonMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 1 },
      uCore: { value: new THREE.Color('#fff4b8') },
      uMid: { value: new THREE.Color('#ffaa2b') },
      uEdge: { value: new THREE.Color('#d95714') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uCore;
      uniform vec3 uMid;
      uniform vec3 uEdge;
      varying vec2 vUv;
      void main() {
        float c = abs(vUv.y - 0.5) * 2.0;
        float flow = 0.14 * sin(vUv.x * 28.0 - uTime * 22.0);
        float body = 1.0 - c + flow;
        if (body < 0.12) discard;
        vec3 col = body > 0.72 ? uCore : body > 0.38 ? uMid : uEdge;
        float a = smoothstep(0.12, 0.35, body) * uAlpha;
        gl_FragColor = vec4(col * a, a * 0.65);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    toneMapped: false,
  });
}

export type SolarPhase = 'idle' | 'windup' | 'firing';

export class SolarBeam {
  readonly group = new THREE.Group();
  /** Oppgraderinger fra kort og meta. */
  damageMul = 1;
  areaMul = 1;
  durationMul = 1;
  /** Kalles hvert `tickEvery` sekund mens strålen brenner (for skade på sverm og monstre). */
  onTick?: (from: THREE.Vector3, to: THREE.Vector3, radius: number, damage: number, push: number) => void;
  /** Kalles hvert tick ved treffpunktet (for ødeleggelse av kasser/gjerder). */
  onImpact?: (point: THREE.Vector3, radius: number, damage: number) => void;
  /** Kalles idet strålen tenner etter lading (for kamerastøt). */
  onIgnite?: () => void;

  phase: SolarPhase = 'idle';
  /** Tid brukt på full stråle i dette kastet (s). */
  spent = 0;
  private windupT = 0;
  private tickT = 0;
  private time = 0;
  private fadeOut = 0;
  private lastLen = 10;

  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  private readonly rayFlags: number;

  // 3D-grafikk
  private readonly beamRoot = new THREE.Group();
  private readonly coreMesh: THREE.Mesh;
  private readonly coreMat: THREE.ShaderMaterial;
  private readonly auraMesh: THREE.Mesh;
  private readonly auraMat: THREE.ShaderMaterial;
  private readonly helixMesh: THREE.Mesh;
  private readonly helixMat: THREE.ShaderMaterial;
  private readonly muzzleOrb: THREE.Mesh;
  private readonly windupRings: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private readonly muzzleRings: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[] = [];
  private readonly impactOrb: THREE.Mesh;
  private readonly impactRing: THREE.Mesh;
  private readonly impactRingMat: THREE.ShaderMaterial;
  private readonly light = new THREE.PointLight('#ffd25a', 0, 16, 1.5);
  private readonly glints = new Glints(420, starTexture());

  // Scratch-vektorer (null GC i frame-løkka)
  private readonly dir = new THREE.Vector3();
  private readonly endPoint = new THREE.Vector3();
  private readonly hitNormal = new THREE.Vector3(0, 1, 0);
  private readonly lookAtTmp = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly zAxis = new THREE.Vector3(0, 0, 1);
  private readonly qTmp = new THREE.Quaternion();

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sounds: SolarBeamSounds,
    private readonly sparks: Particles,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
    this.rayFlags = this.R.QueryFilterFlags.EXCLUDE_DYNAMIC | this.R.QueryFilterFlags.EXCLUDE_SENSORS;

    // Enhets-sylinder langs +Z fra z=0 til z=1
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
    cylGeo.rotateX(Math.PI * 0.5);
    cylGeo.translate(0, 0, 0.5);

    this.coreMat = coreBeamMaterial();
    this.coreMesh = new THREE.Mesh(cylGeo, this.coreMat);
    this.coreMesh.renderOrder = 6;
    this.coreMesh.frustumCulled = false;

    this.auraMat = auraBeamMaterial();
    this.auraMesh = new THREE.Mesh(cylGeo, this.auraMat);
    this.auraMesh.renderOrder = 5;
    this.auraMesh.frustumCulled = false;

    this.helixMat = helixRibbonMaterial();
    this.helixMesh = new THREE.Mesh(helixRibbonGeometry(2, 3.4, 72, 0.24), this.helixMat);
    this.helixMesh.renderOrder = 7;
    this.helixMesh.frustumCulled = false;

    this.beamRoot.add(this.auraMesh, this.coreMesh, this.helixMesh);

    // 3 konsentriske fokus-ringer ved stavtuppen som sykler fremover langs strålen
    const ringGeo = waveGeometry(0.65, 48);
    ringGeo.rotateX(Math.PI * 0.5); // ligg i XY-planet (vinkelrett på +Z)
    for (let i = 0; i < 3; i++) {
      const mat = waveMaterial('#fff6c2', '#ffaa2b', 2.1 + i * 1.9, true);
      mat.uniforms.uThin!.value = 0.09;
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.renderOrder = 7;
      mesh.frustumCulled = false;
      this.beamRoot.add(mesh);
      this.muzzleRings.push({ mesh, mat });
    }
    this.beamRoot.visible = false;

    // Solkule ved stavtuppen (brukes både i lading og mens strålen går)
    const orbGeo = new THREE.SphereGeometry(1, 14, 10);
    this.muzzleOrb = new THREE.Mesh(orbGeo, orbMaterial('#fffdf0', '#ffd43b', 0.42));
    this.muzzleOrb.renderOrder = 8;
    this.muzzleOrb.visible = false;

    // 2 skråstilte lade-ringer rundt stavtuppen under 0.25 s sol-samling
    const flatRingGeo = waveGeometry(0.72, 40);
    for (let i = 0; i < 2; i++) {
      const mat = waveMaterial('#fff3b0', '#ffaa2b', 5.3 + i * 2.7, true);
      mat.uniforms.uThin!.value = 0.08;
      const mesh = new THREE.Mesh(flatRingGeo, mat);
      mesh.renderOrder = 7;
      mesh.visible = false;
      this.group.add(mesh);
      this.windupRings.push({ mesh, mat });
    }

    // Nedslagspunkt: glødende sol-bluss + malt bakkering langs treffnormalen
    this.impactOrb = new THREE.Mesh(orbGeo, orbMaterial('#fffdf0', '#ffaa2b', 0.35));
    this.impactOrb.renderOrder = 8;
    this.impactOrb.visible = false;

    this.impactRingMat = waveMaterial('#ffe86b', '#e8621a', 7.7, true);
    this.impactRing = new THREE.Mesh(waveGeometry(0.45, 52), this.impactRingMat);
    this.impactRing.renderOrder = 5;
    this.impactRing.visible = false;

    this.group.name = 'solarBeam';
    this.group.add(this.beamRoot, this.muzzleOrb, this.impactOrb, this.impactRing, this.light, this.glints.mesh);
  }

  get active(): boolean {
    return this.phase !== 'idle';
  }

  get firing(): boolean {
    return this.phase === 'firing';
  }

  /** Maks varighet med oppgraderinger (s). */
  get maxDuration(): number {
    return SOLAR_BEAM.duration * this.durationMul;
  }

  /** Gjeldende treffradius (m). */
  get beamRadius(): number {
    return SOLAR_BEAM.radius * Math.sqrt(this.areaMul);
  }

  /** Gjeldende rekkevidde (m). */
  get beamRange(): number {
    return SOLAR_BEAM.range * (1 + (this.areaMul - 1) * 0.55);
  }

  /** 0–1 nivå for lærling-animasjonen og HUD (0..0.5 i lading, 1 i full stråle). */
  get animLevel(): number {
    if (this.phase === 'windup') return Math.min(0.5, (this.windupT / SOLAR_BEAM.windup) * 0.5);
    if (this.phase === 'firing') return 1;
    return 0;
  }

  /** Andel igjen av kanaliseringen (1 → 0) for spell-badge. */
  get remainingFraction(): number {
    if (this.phase === 'windup') return 1;
    if (this.phase === 'firing') return Math.max(0, 1 - this.spent / this.maxDuration);
    return 0;
  }

  /** Begynner ladingen (0.25 s sol-samling ved stavkrystallen). */
  begin(): boolean {
    if (this.phase !== 'idle') return false;
    this.phase = 'windup';
    this.windupT = 0;
    this.spent = 0;
    this.tickT = 0;
    this.fadeOut = 0;
    this.sounds.startWindup();
    return true;
  }

  /**
   * Avslutter strålen (sluppet tidlig, maks varighet, eller avbrutt).
   * Returnerer sekunder med full stråle (0 hvis avbrutt under lading).
   */
  stop(): number {
    if (this.phase === 'idle') return 0;
    const wasFiring = this.phase === 'firing';
    const spent = this.spent;
    this.phase = 'idle';
    this.windupT = 0;
    this.spent = 0;
    this.tickT = 0;
    this.fadeOut = wasFiring ? 0.16 : 0;
    this.sounds.stop();
    if (!wasFiring) this.hideVisuals();
    return wasFiring ? spent : 0;
  }

  /** Nullstiller alt umiddelbart (ny runde / besvimelse). */
  reset(): void {
    this.phase = 'idle';
    this.windupT = 0;
    this.spent = 0;
    this.tickT = 0;
    this.fadeOut = 0;
    this.sounds.stop(0.02);
    this.hideVisuals();
  }

  private hideVisuals(): void {
    this.beamRoot.visible = false;
    this.muzzleOrb.visible = false;
    this.impactOrb.visible = false;
    this.impactRing.visible = false;
    for (const r of this.windupRings) r.mesh.visible = false;
    this.light.intensity = 0;
  }

  /**
   * Oppdaterer strålen hver frame. Returnerer `true` hvis maks varighet akkurat ble nådd
   * (slik at `main.ts` kan sette cooldown og stoppe kast-animasjonen).
   */
  update(dt: number, tip: THREE.Vector3, aimFrom: THREE.Vector3, aimDir: THREE.Vector3): boolean {
    this.time += dt;
    this.glints.update(dt);

    if (this.phase === 'idle') {
      if (this.fadeOut > 0) {
        this.fadeOut = Math.max(0, this.fadeOut - dt);
        const k = this.fadeOut / 0.16;
        this.coreMat.uniforms.uAlpha!.value = k;
        this.auraMat.uniforms.uAlpha!.value = k;
        this.helixMat.uniforms.uAlpha!.value = k;
        this.light.intensity = 28 * k;
        const r = this.beamRadius * (0.4 + 0.6 * k);
        this.coreMesh.scale.set(r * 0.42, r * 0.42, this.lastLen);
        this.auraMesh.scale.set(r * 0.9, r * 0.9, this.lastLen);
        if (this.fadeOut <= 0) this.hideVisuals();
      }
      return false;
    }

    if (this.phase === 'windup') {
      this.windupT += dt;
      const k = Math.min(1, this.windupT / SOLAR_BEAM.windup);
      this.beamRoot.visible = false;
      this.impactOrb.visible = false;
      this.impactRing.visible = false;
      this.muzzleOrb.visible = true;
      this.muzzleOrb.position.copy(tip);
      this.muzzleOrb.scale.setScalar(0.08 + k * 0.22);
      this.light.position.copy(tip);
      this.light.intensity = 10 + k * 24;

      // 2 krympende gyldne samlingsringer rundt stavtuppen
      for (let i = 0; i < this.windupRings.length; i++) {
        const wr = this.windupRings[i]!;
        wr.mesh.visible = true;
        wr.mesh.position.copy(tip);
        wr.mesh.rotation.set(this.time * (3.5 + i * 1.4) + i, this.time * (2.8 - i * 1.1), i * 1.1);
        wr.mesh.scale.setScalar(0.85 * (1 - k * 0.65) + 0.15);
        wr.mat.uniforms.uAlpha!.value = 0.45 + k * 0.55;
        wr.mat.uniforms.uT!.value = 0;
      }

      // Sol-gnister som trekkes INN mot stavkrystallen
      if (Math.random() < dt * 70) {
        const a = Math.random() * Math.PI * 2;
        const el = (Math.random() - 0.5) * Math.PI;
        const dist = 0.7 + Math.random() * 0.6;
        const ox = Math.cos(a) * Math.cos(el) * dist;
        const oy = Math.sin(el) * dist;
        const oz = Math.sin(a) * Math.cos(el) * dist;
        this.glints.spawn({
          x: tip.x + ox,
          y: tip.y + oy,
          z: tip.z + oz,
          vx: -ox * 4.2,
          vy: -oy * 4.2,
          vz: -oz * 4.2,
          life: 0.2,
          size: 0.18 + Math.random() * 0.12,
          color: pick(SOLAR_GLINT_COLORS),
          spin: 5,
        });
      }

      if (this.windupT >= SOLAR_BEAM.windup) {
        this.phase = 'firing';
        this.spent = 0;
        this.tickT = SOLAR_BEAM.tickEvery; // første treff-tick skjer umiddelbart!
        for (const r of this.windupRings) r.mesh.visible = false;
        this.computeEndPoint(tip, aimFrom, aimDir);
        this.sounds.ignite(this.endPoint.x, this.endPoint.y, this.endPoint.z);
        this.onIgnite?.();
        // Tennings-sprut ved stavtuppen
        for (let i = 0; i < 18; i++) {
          const spread = 0.5;
          const spd = 4 + Math.random() * 7;
          this.glints.spawn({
            x: tip.x,
            y: tip.y,
            z: tip.z,
            vx: (this.dir.x + (Math.random() - 0.5) * spread) * spd,
            vy: (this.dir.y + (Math.random() - 0.5) * spread) * spd,
            vz: (this.dir.z + (Math.random() - 0.5) * spread) * spd,
            life: 0.28 + Math.random() * 0.2,
            size: 0.22 + Math.random() * 0.14,
            color: pick(SOLAR_GLINT_COLORS),
            streak: 3.2,
          });
        }
      }
      return false;
    }

    // --- FULL SOLSTRÅLE ---
    this.spent += dt;
    const len = this.computeEndPoint(tip, aimFrom, aimDir);
    this.lastLen = len;
    const r = this.beamRadius;
    const pulse = 1 + Math.sin(this.time * 36) * 0.08;
    const ramp = Math.min(1, this.spent * 16);

    this.beamRoot.visible = true;
    this.beamRoot.position.copy(tip);
    this.lookAtTmp.copy(tip).add(this.dir);
    this.beamRoot.lookAt(this.lookAtTmp);

    this.coreMat.uniforms.uTime!.value = this.time;
    this.coreMat.uniforms.uAlpha!.value = 1;
    this.coreMesh.scale.set(r * 0.42 * pulse * ramp, r * 0.42 * pulse * ramp, len);

    this.auraMat.uniforms.uTime!.value = this.time;
    this.auraMat.uniforms.uLen!.value = len;
    this.auraMat.uniforms.uAlpha!.value = 0.92 * ramp;
    this.auraMesh.scale.set(r * 0.95 * pulse * ramp, r * 0.95 * pulse * ramp, len);

    this.helixMat.uniforms.uTime!.value = this.time;
    this.helixMat.uniforms.uAlpha!.value = 0.95 * ramp;
    this.helixMesh.rotation.z = this.time * 7.5;
    this.helixMesh.scale.set(r * 0.85 * ramp, r * 0.85 * ramp, len);

    // Fokus-ringer som skytes ut langs strålen fra stavtuppen
    for (let i = 0; i < this.muzzleRings.length; i++) {
      const mr = this.muzzleRings[i]!;
      const p = (this.time * 3.4 + i / this.muzzleRings.length) % 1;
      mr.mesh.position.set(0, 0, Math.min(len * 0.6, 0.25 + p * 2.4));
      mr.mesh.scale.setScalar(r * (0.75 + p * 0.85));
      mr.mesh.rotation.z = this.time * 3 + i * 2;
      mr.mat.uniforms.uT!.value = p * 0.7;
      mr.mat.uniforms.uAlpha!.value = (1 - p) * 0.85;
    }

    // Munnings-sol ved stavtuppen
    this.muzzleOrb.visible = true;
    this.muzzleOrb.position.copy(tip);
    this.muzzleOrb.scale.setScalar(r * 0.58 * pulse);

    // Nedslagspunkt: sol-bluss, roterende bakkering langs treffnormal og sol-lys
    this.impactOrb.visible = true;
    this.impactOrb.position.copy(this.endPoint);
    this.impactOrb.scale.setScalar(r * (0.85 + Math.sin(this.time * 28) * 0.14));

    this.impactRing.visible = true;
    this.impactRing.position.copy(this.endPoint).addScaledVector(this.hitNormal, 0.06);
    this.qTmp.setFromUnitVectors(this.upVec, this.hitNormal);
    this.impactRing.quaternion.copy(this.qTmp);
    const ringPhase = (this.time * 2.8) % 1;
    this.impactRing.scale.setScalar(r * (1.2 + ringPhase * 2.2));
    this.impactRingMat.uniforms.uT!.value = ringPhase;
    this.impactRingMat.uniforms.uSpin!.value = this.time * 0.9;
    this.impactRingMat.uniforms.uAlpha!.value = (1 - ringPhase) * 0.9;

    this.light.position.copy(this.endPoint).addScaledVector(this.hitNormal, 0.5);
    this.light.intensity = 34 + Math.sin(this.time * 30) * 5;

    // 4-taggede sol-glints langs strålen + gnistfontene ved treffpunktet
    const beamGlints = Math.min(5, Math.floor(dt * 90) + (Math.random() < (dt * 90) % 1 ? 1 : 0));
    for (let i = 0; i < beamGlints; i++) {
      const f = Math.random();
      const px = tip.x + this.dir.x * len * f + (Math.random() - 0.5) * r * 1.4;
      const py = tip.y + this.dir.y * len * f + (Math.random() - 0.5) * r * 1.4;
      const pz = tip.z + this.dir.z * len * f + (Math.random() - 0.5) * r * 1.4;
      this.glints.spawn({
        x: px,
        y: py,
        z: pz,
        vx: this.dir.x * 3.5 + (Math.random() - 0.5) * 1.8,
        vy: 1.0 + Math.random() * 2.2,
        vz: this.dir.z * 3.5 + (Math.random() - 0.5) * 1.8,
        life: 0.25 + Math.random() * 0.25,
        size: 0.16 + Math.random() * 0.14,
        color: pick(SOLAR_GLINT_COLORS),
        spin: 4,
      });
    }
    const impactSparks = Math.min(6, Math.floor(dt * 110) + (Math.random() < (dt * 110) % 1 ? 1 : 0));
    for (let i = 0; i < impactSparks; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.5;
      this.sparks.spawn({
        x: this.endPoint.x,
        y: this.endPoint.y + 0.1,
        z: this.endPoint.z,
        vx: Math.cos(a) * spd + this.hitNormal.x * 2,
        vy: 1.8 + Math.random() * 4.5 + this.hitNormal.y * 2,
        vz: Math.sin(a) * spd + this.hitNormal.z * 2,
        color: pick(SPARK_COLORS),
        life: 0.28 + Math.random() * 0.28,
        size: 0.08 + Math.random() * 0.08,
        gravity: 8,
        drag: 1.8,
      });
    }

    this.sounds.updateImpact(dt, this.endPoint.x, this.endPoint.y, this.endPoint.z);

    // Skade-ticks hvert 0.1 s
    this.tickT += dt;
    while (this.tickT >= SOLAR_BEAM.tickEvery) {
      this.tickT -= SOLAR_BEAM.tickEvery;
      const dmg = solarTickDamage(SOLAR_BEAM.dps * this.damageMul, SOLAR_BEAM.tickEvery);
      this.onTick?.(tip, this.endPoint, r, dmg, SOLAR_BEAM.push);
      this.onImpact?.(this.endPoint, r * 1.6, dmg * 0.9);
    }

    return this.spent >= this.maxDuration;
  }

  /**
   * Sikter fra kameraet (siktet) til et punkt ute i verden, og legger strålen
   * fra stavtuppen (`tip`) mot dette punktet (stoppet av terreng/trær/vegger).
   */
  private computeEndPoint(tip: THREE.Vector3, aimFrom: THREE.Vector3, aimDir: THREE.Vector3): number {
    const maxRange = this.beamRange;
    // 1. Finn hva siktet peker på fra kameraet
    this.ray.origin = { x: aimFrom.x, y: aimFrom.y, z: aimFrom.z };
    this.ray.dir = { x: aimDir.x, y: aimDir.y, z: aimDir.z };
    const camHit = this.physics.world.castRayAndGetNormal(this.ray, maxRange + 8, true, this.rayFlags, PLAYER_GROUPS, this.exclude);
    const camDist = camHit ? Math.max(2.5, camHit.timeOfImpact) : maxRange + 4;
    this.endPoint.copy(aimFrom).addScaledVector(aimDir, camDist);

    // 2. Retningen fra stavtuppen til siktepunktet, klippet mot hindringer langs strålen
    this.dir.copy(this.endPoint).sub(tip);
    const rawLen = this.dir.length();
    if (rawLen > 1e-4) this.dir.divideScalar(rawLen);
    else this.dir.copy(aimDir);

    const beamMax = Math.min(maxRange, rawLen + 0.5);
    this.ray.origin = { x: tip.x, y: tip.y, z: tip.z };
    this.ray.dir = { x: this.dir.x, y: this.dir.y, z: this.dir.z };
    const hit = this.physics.world.castRayAndGetNormal(this.ray, beamMax, true, this.rayFlags, PLAYER_GROUPS, this.exclude);
    const len = hit ? Math.max(0.6, hit.timeOfImpact) : maxRange;
    this.endPoint.copy(tip).addScaledVector(this.dir, len);
    if (hit) {
      this.hitNormal.set(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
    } else {
      this.hitNormal.copy(this.dir).negate();
      if (this.hitNormal.lengthSq() < 1e-4) this.hitNormal.copy(this.zAxis);
    }
    return len;
  }
}
