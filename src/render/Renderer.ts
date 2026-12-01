import * as THREE from 'three';
import { pixelRatioFor, type QualityPreset } from '../core/settings';
import { LightPool } from './LightPool';
import { PostFx } from './PostFx';

/** Hvor langt unna sola står når skyggene tegnes (m). Må være over de høyeste trekronene. */
const SUN_DISTANCE = 120;

/** Oppretter renderer, scene, kamera og lys. */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  /** Felles pool av punktlys, så shaderne ikke regner på 18 lys per piksel. */
  readonly lights = new LightPool(6);
  /** Retningen mot sola. Endres av stemningen når sola går ned (se world/mood.ts). */
  readonly sunDirection = new THREE.Vector3(0.55, 0.75, 0.35).normalize();
  /** Glød, solstråler og fargegradering. */
  readonly post: PostFx;

  constructor(container: HTMLElement) {
    // Kantutjevning gjøres i PostFx (sceneRT); på lav kvalitet er den av uansett.
    this.renderer = new THREE.WebGLRenderer({ antialias: false });
    // Monstre som kløyves tegnes med et kuttplan hver (se enemies/Cleaved)
    this.renderer.localClippingEnabled = true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);
    this.post = new PostFx(this.renderer);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#cde6f5', 55, 160);

    this.camera = new THREE.PerspectiveCamera(65, container.clientWidth / container.clientHeight, 0.1, 900);

    this.hemi = new THREE.HemisphereLight('#d6ecff', '#5d8a45', 1.25);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff0d0', 2.6);
    this.sun.position.copy(this.sunDirection).multiplyScalar(SUN_DISTANCE);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const s = 48;
    Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: SUN_DISTANCE + 110 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);

    window.addEventListener('resize', () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });
  }

  /**
   * Skyggeboksen følger spilleren, så det er skygger der du er, også langt
   * ute i skogen. Den flyttes i hele piksler i skyggekartet, så kantene
   * ikke flimrer når du går.
   */
  followShadow(x: number, y: number, z: number): void {
    const cam = this.sun.shadow.camera;
    const texel = (cam.right - cam.left) / this.sun.shadow.mapSize.x;
    const fwd = this.tmpA.copy(this.sunDirection).negate();
    const right = this.tmpB.crossVectors(fwd, Renderer.UP).normalize();
    const up = this.tmpC.crossVectors(right, fwd);
    const p = this.tmpD.set(x, y, z);
    const r = p.dot(right);
    const u = p.dot(up);
    p.addScaledVector(right, Math.round(r / texel) * texel - r).addScaledVector(up, Math.round(u / texel) * texel - u);
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(this.sunDirection, SUN_DISTANCE);
  }
  private static readonly UP = new THREE.Vector3(0, 1, 0);
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpC = new THREE.Vector3();
  private readonly tmpD = new THREE.Vector3();

  /** Samler inn punktlysene i scenen i poolen. Kalles én gang før `compileAsync`. */
  poolLights(): number {
    return this.lights.harvest(this.scene);
  }

  /** Bytter grafikkvalitet mens spillet kjører. */
  applyQuality(q: QualityPreset): void {
    this.renderer.setPixelRatio(pixelRatioFor(q, window.devicePixelRatio || 1));
    this.post.setLevel({ post: q.post, rays: q.sunRays, samples: q.msaa });
    const sm = this.renderer.shadowMap;
    // Three har bare én myk skyggetype nå, så mykheten styres med radien. Materialene
    // bygges bare på nytt når skyggene faktisk slås av eller på, ikke ved hvert værbytte.
    const changed = sm.enabled !== q.shadows;
    sm.enabled = q.shadows;
    sm.type = THREE.PCFShadowMap;
    this.sun.shadow.radius = q.softShadows ? 1.6 : 1;
    this.forceShadow = true;
    this.sun.castShadow = q.shadows;
    if (this.sun.shadow.mapSize.x !== q.shadowMapSize) {
      this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    // Materialene må bygges på nytt når skyggene slås av eller på
    if (changed) {
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) mat.needsUpdate = true;
      });
    }
  }

  private frame = 0;
  /** Tegn skyggekartet i neste bilde uansett (etter bytte av innstillinger). */
  private forceShadow = true;

  render(): void {
    this.camera.getWorldPosition(this.tmpD);
    this.lights.update(this.tmpD);
    // Skyggekartet tegnes annethvert bilde. Ved 240 bilder i sekundet er det fortsatt
    // 120 oppdateringer i sekundet, og det sparer en hel gjennomtegning av skogen.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = this.frame++ % 2 === 0 || this.forceShadow;
    this.forceShadow = false;
    this.post.render(this.scene, this.camera, this.sunDirection);
  }
}
