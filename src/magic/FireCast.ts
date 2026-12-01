import * as THREE from 'three';
import { PUFF, Strokes } from '../enemies/spiderBoss/strokes';
import { FIRE_T } from '../player/apprentice/poses';
import { glowTexture } from '../player/apprentice/textures';
import { FIRE_CHARGE } from './blast';
import { FIRE_COLORS, flameGeometry, flameLayers, Glints, tailGeometry, tailMaterial, waveGeometry, waveMaterial } from './paintFx';

/**
 * Ildkula før den skytes: en vill flamme tennes i venstre hånd, temmes til
 * en tett, brennende ball med to gylne kontrollringer, flyr i en bue over
 * på stavspissen når knappen slippes, og skytes derfra. Slippes knappen før
 * flammen er under kontroll, slukner den i en røykpuff.
 *
 * Denne klassen eier bare det som synes og hvor langt kastet er kommet.
 * Spillet (main) holder styr på knappen og ber Fireball skyte.
 */
export type FirePhase = 'idle' | 'charge' | 'transfer' | 'after';

const C = FIRE_COLORS;
const EMBERS = [C.core, C.yellow, C.yellow, C.orange, C.red];
/** Så lenge ryker krystallen etter skuddet (s). */
const AFTER = 0.8;
const _mid = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export class FireCast {
  readonly group = new THREE.Group();
  phase: FirePhase = 'idle';
  /** Ladingen: 0 = nettopp tent, 1 = under kontroll. */
  level = 0;
  private t = 0;
  private time = 0;
  private readonly ball = new THREE.Group();
  private readonly flame: ReturnType<typeof flameLayers>;
  private readonly rings: THREE.Mesh[] = [];
  private readonly ringMats = [waveMaterial(C.yellow, C.orange, 2, true), waveMaterial(C.yellow, C.orange, 7, true)];
  private readonly ribbon: THREE.Mesh;
  private readonly ribbonMat = tailMaterial(C.core, C.yellow, C.red, 0.16);
  private readonly glints = new Glints(140, glowTexture());
  private readonly smoke = new Strokes(60);
  // Lyset står rett i scenen, så LightPool henter det inn (se render/LightPool)
  private readonly light = new THREE.PointLight('#ff9a3c', 0, 7, 1.6);
  private readonly from = new THREE.Vector3();
  private readonly prev = new THREE.Vector3();
  private readonly geo = flameGeometry();
  private sparkT = 0;
  private puffT = 0;

  constructor() {
    this.group.name = 'fire-cast';
    this.flame = flameLayers(this.geo, 1.3);
    this.ball.add(this.flame.group);
    // To tynne gylne ringer på skrå: tegnet på at flammen er temmet
    const ringGeo = waveGeometry(0.84, 48);
    this.ringMats.forEach((mat, k) => {
      mat.uniforms.uT!.value = 0.1;
      const holder = new THREE.Group();
      holder.rotation.set(k === 0 ? 1.2 : -1.0, 0, k === 0 ? 0.45 : -0.6);
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.renderOrder = 10;
      holder.add(ring);
      this.ball.add(holder);
      this.rings.push(ring);
    });
    this.ribbon = new THREE.Mesh(tailGeometry(2, 12, 0.5), this.ribbonMat);
    this.ribbon.renderOrder = 5;
    this.ribbon.visible = false;
    this.ball.visible = false;
    this.group.add(this.ball, this.ribbon, this.light, this.smoke.mesh, this.glints.mesh);
  }

  /** Tenner flammen i hånden. */
  begin(): void {
    this.phase = 'charge';
    this.level = 0;
    this.t = 0;
    this.sparkT = 0;
    this.ball.visible = true;
    this.ribbon.visible = false;
  }

  /** Er flammen under kontroll (kan skytes)? */
  get ready(): boolean {
    return this.phase === 'charge' && this.level >= 1;
  }

  /** Holder han på med en ildkule (lader eller fører den over på staven)? */
  get busy(): boolean {
    return this.phase === 'charge' || this.phase === 'transfer';
  }

  /** Knappen slippes med flammen under kontroll: den flyr over på staven. */
  release(): void {
    this.phase = 'transfer';
    this.t = 0;
    this.from.copy(this.ball.position);
    this.prev.copy(this.ball.position);
  }

  /** Flammen slukner i en liten røykpuff (sluppet for tidlig, eller avbrutt). */
  fizzle(): void {
    if (!this.busy) return;
    const p = this.ball.position;
    const n = 3 + Math.round(this.level * 3);
    for (let i = 0; i < n; i++) {
      this.smoke.spawn({ x: p.x + rnd(-0.05, 0.05), y: p.y + rnd(-0.02, 0.08), z: p.z + rnd(-0.05, 0.05), vx: rnd(-0.35, 0.35), vy: rnd(0.5, 1.1), vz: rnd(-0.35, 0.35), drag: 1.6, life: rnd(0.5, 0.85), size: rnd(0.08, 0.12), grow: rnd(0.2, 0.3), color: i % 2 ? C.smoke : C.soot, edge: C.dark, shape: PUFF, rot: rnd(-0.5, 0.5), spin: rnd(-1, 1), erode: true });
    }
    for (let i = 0; i < 5; i++) this.ember(p, rnd(-0.8, 0.8), rnd(0.4, 1.6), rnd(-0.8, 0.8), rnd(0.25, 0.5), 2.5);
    this.stop();
  }

  /** Fjerner alt med en gang (ny runde, besvimt). */
  stop(): void {
    this.phase = 'idle';
    this.level = 0;
    this.ball.visible = false;
    this.ribbon.visible = false;
  }

  private ember(at: THREE.Vector3, vx: number, vy: number, vz: number, life: number, gravity: number): void {
    this.glints.spawn({ x: at.x, y: at.y, z: at.z, vx, vy, vz, gravity, drag: 1.2, life, size: rnd(0.035, 0.07), color: EMBERS[Math.floor(Math.random() * EMBERS.length)]! });
  }

  /**
   * Hvert bilde. `palm` er rett over venstre håndflate, `tip` er
   * krystallen på staven. Returnerer true i det bildet ildkula skal skytes.
   */
  update(dt: number, palm: THREE.Vector3, tip: THREE.Vector3): boolean {
    this.time += dt;
    let launch = false;
    let glow = 0;
    const control = smooth(0.4, 1, this.level);
    for (const m of this.flame.mats) m.uniforms.uTime!.value = this.time;
    this.ribbonMat.uniforms.uTime!.value = this.time;
    this.ringMats[0]!.uniforms.uSpin!.value = this.time * 1.9;
    this.ringMats[1]!.uniforms.uSpin!.value = -this.time * 2.6;

    if (this.phase === 'charge') {
      this.t += dt;
      this.level = Math.min(1, this.level + dt / FIRE_CHARGE.time);
      // Vokser fra en liten flamme til en ball, og puster litt når den holdes
      const r = (0.06 + 0.04 * smooth(0, 0.35, this.level) + 0.04 * control) * (1 + 0.04 * Math.sin(this.time * 11) * control);
      this.flame.group.scale.setScalar(r);
      const wild = 1 - control * 0.94;
      for (const m of this.flame.mats) m.uniforms.uWild!.value = wild;
      this.ball.position.copy(palm);
      this.ball.position.y += r * 0.9;
      this.setRings(r, smooth(0.8, 1, this.level));
      // Vill: glør rømmer oppover. Temmet: noen få virvler rundt
      this.sparkT -= dt;
      if (this.sparkT <= 0) {
        this.sparkT = 0.035 + control * 0.09;
        const a = Math.random() * 6.28;
        _a.copy(this.ball.position);
        _a.x += Math.cos(a) * r * 0.7;
        _a.z += Math.sin(a) * r * 0.7;
        _a.y += r * (0.3 + wild);
        this.ember(_a, Math.cos(a) * rnd(0.1, 0.5) * wild, rnd(0.7, 1.8) * (0.35 + wild), Math.sin(a) * rnd(0.1, 0.5) * wild, rnd(0.3, 0.6), -0.4);
      }
      glow = 2.5 + this.level * 7 + Math.sin(this.time * 37) * (1.6 - control);
    } else if (this.phase === 'transfer') {
      this.t += dt;
      const k = Math.min(1, this.t / FIRE_T.transfer);
      const e = k * k * (3 - 2 * k);
      // Buen fra hånden, opp og over, og ned på krystallen
      _mid.copy(this.from).lerp(tip, 0.5);
      _mid.y += 0.28;
      _a.copy(this.from).lerp(_mid, e);
      _b.copy(_mid).lerp(tip, e);
      this.prev.copy(this.ball.position);
      this.ball.position.copy(_a).lerp(_b, e);
      const r = 0.14 + 0.02 * Math.sin(Math.PI * k);
      this.flame.group.scale.setScalar(r);
      for (const m of this.flame.mats) m.uniforms.uWild!.value = 0.06;
      this.setRings(r, 1 - smooth(0.6, 1, k));
      // Flammebåndet etter kula, så bevegelsen synes også bakfra
      _a.copy(this.ball.position).sub(this.prev);
      const moving = _a.lengthSq() > 1e-8 && k < 1;
      this.ribbon.visible = moving || this.ribbon.visible;
      if (moving) {
        this.ribbon.position.copy(this.ball.position);
        this.ribbon.lookAt(_b.copy(this.ball.position).add(_a));
        const len = Math.min(0.5, this.ball.position.distanceTo(this.from)) * (k < 0.8 ? 1 : (1 - k) / 0.2);
        this.ribbon.scale.set(r * 1.5, r * 1.5, Math.max(0.01, len));
        if (Math.random() < dt * 90) this.ember(this.ball.position, rnd(-0.4, 0.4), rnd(0, 0.8), rnd(-0.4, 0.4), rnd(0.25, 0.45), 1.5);
      } else if (k >= 1) this.ribbon.visible = false;
      glow = 10 + k * 6;
      if (this.t >= FIRE_T.launch) {
        launch = true;
        this.phase = 'after';
        this.t = 0;
        this.puffT = 0.06;
        this.ball.visible = false;
        this.ribbon.visible = false;
      }
    } else if (this.phase === 'after') {
      this.t += dt;
      // En tynn krøll røyk og et par glør stiger fra den varme krystallen
      this.puffT -= dt;
      if (this.puffT <= 0 && this.t > 0.12) {
        this.puffT = 0.11;
        const k = this.t / AFTER;
        const sway = Math.sin(this.t * 9);
        this.smoke.spawn({ x: tip.x, y: tip.y + 0.03, z: tip.z, vx: sway * 0.22, vy: rnd(0.45, 0.7), vz: Math.cos(this.t * 7) * 0.18, drag: 0.8, life: rnd(0.55, 0.8), size: 0.04 + 0.02 * (1 - k), grow: rnd(0.14, 0.2), color: C.smoke, edge: C.soot, shape: PUFF, rot: rnd(-0.5, 0.5), spin: rnd(-1.5, 1.5), erode: true });
        if (Math.random() < 0.45) this.ember(tip, rnd(-0.25, 0.25), rnd(0.5, 1.1), rnd(-0.25, 0.25), rnd(0.5, 0.9), 0.6);
      }
      glow = Math.max(0, 3 * (1 - this.t / 0.3));
      if (this.t >= AFTER) this.phase = 'idle';
    }

    this.light.intensity = glow;
    if (glow > 0) this.light.position.copy(this.phase === 'after' ? tip : this.ball.position);
    this.smoke.update(dt);
    this.glints.update(dt);
    return launch;
  }

  private setRings(r: number, alpha: number): void {
    this.rings.forEach((ring, k) => {
      ring.visible = alpha > 0.01;
      ring.scale.setScalar(r * (k === 0 ? 1.75 : 1.5));
      (ring.material as THREE.ShaderMaterial).uniforms.uAlpha!.value = alpha;
      ring.parent!.rotation.y = this.time * (k === 0 ? 2.4 : -3.1);
    });
  }

  dispose(): void {
    this.geo.dispose();
    for (const m of this.flame.mats) m.dispose();
    for (const m of this.ringMats) m.dispose();
    this.rings[0]!.geometry.dispose();
    this.ribbon.geometry.dispose();
    this.ribbonMat.dispose();
    this.glints.dispose();
    this.smoke.dispose();
  }
}
