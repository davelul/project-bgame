import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { TeleportSounds } from '../audio/TeleportSounds';
import type { Particles } from '../fx/Particles';
import { PLAYER_GROUPS } from '../physics/groups';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { AREA, stepRadius, TELEPORT } from './teleportMath';
import { BATCHED_LAYER } from '../world/SectorBatch';

/**
 * Teleportering av et område: trykk E, juster størrelsen med hjulet,
 * venstreklikk for å merke et område og venstreklikk igjen for å sende det.
 * Alt løst i området suges opp i en portal i lufta, og spyttes ut av en ny
 * portal over stedet du valgte, der det faller ned på bakken.
 */
export type AreaMode = 'off' | 'aim' | 'marked' | 'transit';

interface Traveller {
  body: RAPIER.RigidBody;
  obj: THREE.Object3D;
  scale: THREE.Vector3;
  start: THREE.Vector3;
  startQ: THREE.Quaternion;
  offset: THREE.Vector3;
  /** 0–1: hvor tidlig den suges inn (de nærmeste portalen først). */
  delay: number;
  /** Når den spyttes ut (s inn i tidslinjen). */
  ejectAt: number;
  spinAxis: THREE.Vector3;
  spin: number;
  /** Tid siden den kom ut (-1 = ikke ute ennå). */
  outAge: number;
  gone: boolean;
}

const COLORS = ['#f3e8ff', '#c9a6ff', '#a36bff', '#7fd8ff', '#ff9ef0'].map((c) => new THREE.Color(c));
const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const smooth = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

const SWIRL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SWIRL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpen;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float a = atan(p.y, p.x);
    float arms = sin(a * 3.0 + r * 12.0 - uTime * 5.0);
    float arms2 = sin(a * 5.0 - r * 9.0 + uTime * 3.0);
    vec3 deep = vec3(0.10, 0.02, 0.25);
    vec3 mid = vec3(0.55, 0.30, 1.0);
    vec3 hot = vec3(1.0, 0.75, 1.0);
    vec3 col = mix(deep, mid, smoothstep(-0.2, 1.0, arms) * (0.4 + r * 0.6));
    col = mix(col, hot, smoothstep(0.6, 1.0, arms2) * 0.35);
    col += vec3(0.9, 0.8, 1.0) * smoothstep(0.35, 0.0, r) * 0.8;
    float edge = smoothstep(1.0, 0.86, r);
    float alpha = edge * uOpen * (0.75 + 0.25 * smoothstep(0.2, 1.0, r));
    gl_FragColor = vec4(col, alpha);
  }
`;

/** En virvlende portal i lufta: en glødende ring rundt en spiral. */
class Portal {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly disc: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly light = new THREE.PointLight('#b98cff', 0, 14, 1.6);
  private readonly shape = new THREE.Group();
  /** 0 = lukket, 1 = helt åpen. */
  private open = 0;
  private target = 0;
  private time = Math.random() * 10;
  radius = 1;

  constructor() {
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.09, 5, 24).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#d9c2ff' }),
    );
    this.mat = new THREE.ShaderMaterial({
      vertexShader: SWIRL_VERT,
      fragmentShader: SWIRL_FRAG,
      uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), this.mat);
    // Lyset er alltid med i scenen (bare med styrke 0 når portalen er lukket):
    // å legge til eller fjerne et lys tvinger nettleseren til å bygge alle
    // materialene på nytt, og det fryser spillet et øyeblikk.
    this.shape.add(this.disc, this.ring);
    this.shape.visible = false;
    this.group.add(this.shape, this.light);
  }

  get isOpen(): boolean {
    return this.open > 0.6;
  }

  openAt(at: THREE.Vector3, radius: number): void {
    this.group.position.copy(at);
    this.radius = radius;
    this.target = 1;
    this.shape.visible = true;
  }

  close(): void {
    this.target = 0;
  }

  update(dt: number, sparks: Particles): void {
    if (!this.shape.visible) return;
    this.time += dt;
    const speed = this.target > this.open ? 2.6 : 3.5;
    this.open = this.target > this.open ? Math.min(1, this.open + dt * speed) : Math.max(0, this.open - dt * speed);
    if (this.open <= 0 && this.target === 0) {
      this.shape.visible = false;
      this.light.intensity = 0;
      return;
    }
    // Spretter frem med litt overskudd
    const g = this.open;
    const s = this.target === 1 ? 1 + 2.2 * Math.pow(g - 1, 3) + 1.2 * Math.pow(g - 1, 2) : g;
    this.group.scale.setScalar(Math.max(0.01, s * this.radius));
    this.group.rotation.y += dt * 1.6;
    this.mat.uniforms.uTime.value = this.time;
    this.mat.uniforms.uOpen.value = Math.min(1, g * 1.3);
    this.light.intensity = 25 * g;
    // Gnister som virvler rundt kanten
    const n = Math.floor(dt * 60 * g) + (Math.random() < (dt * 60 * g) % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = this.radius * s;
      const p = this.group.position;
      this.sparks(sparks, p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, -Math.sin(a) * 3, (Math.random() - 0.5) * 0.6, Math.cos(a) * 3);
    }
  }

  private sparks(s: Particles, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    s.spawn({ x, y, z, vx, vy, vz, color: pick(COLORS), life: 0.4 + Math.random() * 0.3, size: 0.06 + Math.random() * 0.06, drag: 1.5 });
  }
}

export class AreaTeleport {
  readonly group = new THREE.Group();
  mode: AreaMode = 'off';
  radius: number = AREA.radius;
  /** Kalles når noe sendes (for ventetid). */
  onSend?: () => void;
  /** Kalles når en ting spyttes ut (så den ikke knuses av fallet). */
  onEject?: (body: RAPIER.RigidBody) => void;
  /**
   * Kutter alt langs kula (samme form og rotasjon som kuppelen) og gir
   * tilbake det som skal gjennom portalen. Uten denne tas bare løse ting med.
   */
  cutter?: (centre: THREE.Vector3, radius: number, rotation: THREE.Quaternion) => { travel: RAPIER.RigidBody[]; cut: number; points: THREE.Vector3[] };
  /** Teksten for ekstra-tasten i hjelpelinja. */
  altKey = () => 'E';
  private readonly aimDome: THREE.Group;
  private readonly markDome: THREE.Group;
  private readonly targetRing: THREE.Mesh;
  private readonly targetDome: THREE.Group;
  private readonly source = new Portal();
  private readonly dest = new Portal();
  private readonly markCentre = new THREE.Vector3();
  private readonly destCentre = new THREE.Vector3();
  private readonly aimPoint = new THREE.Vector3();
  /** Når du merker oppe i et tre eller mot en stein: midten av kula der siktet traff. */
  private readonly airPoint = new THREE.Vector3();
  private aimInAir = false;
  /** Ting siktet kan treffe som ikke har egen fysikk (trekronene). */
  solids: THREE.Object3D[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private aimValid = false;
  private markRadius: number = AREA.radius;
  private travellers: Traveller[] = [];
  private t = 0;
  private time = 0;
  private glitterT = 0;
  private readonly R: typeof RAPIER;
  private readonly ray: RAPIER.Ray;
  private readonly bodies = new Map<number, RAPIER.RigidBody>();
  private readonly hint: HTMLDivElement;
  private readonly tmp = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly sounds: TeleportSounds,
    private readonly sparks: Particles,
    private readonly exclude: RAPIER.Collider,
  ) {
    this.R = physics.rapier;
    this.ray = new this.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.group.name = 'area-teleport';
    this.aimDome = this.makeDome('#c9a6ff', 0.08, 0.55);
    this.markDome = this.makeDome('#a36bff', 0.14, 0.8);
    this.targetDome = this.makeDome('#7fd8ff', 0.05, 0.35);
    this.targetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.93, 1, 6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#9b5cff', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.targetRing.visible = false;
    this.targetRing.renderOrder = 4;
    this.group.add(this.aimDome, this.markDome, this.targetDome, this.targetRing, this.source.group, this.dest.group);

    this.hint = document.createElement('div');
    this.hint.className = 'area-hint hidden';
    document.body.append(this.hint);
  }

  get active(): boolean {
    return this.mode !== 'off';
  }

  /** Ekstra-tasten: slå på (eller avbryt). */
  toggle(): void {
    if (this.mode === 'off') {
      this.mode = 'aim';
      this.sounds.mark();
    } else this.cancel();
  }

  /** Avbryter merkingen (ikke en flytting som er i gang). */
  cancel(): void {
    if (this.mode === 'aim' || this.mode === 'marked') {
      this.mode = 'off';
      this.sounds.fizzle();
    }
  }

  /** Hjulet: større eller mindre område. */
  wheel(steps: number): void {
    if (this.mode !== 'aim' || !steps) return;
    this.radius = stepRadius(this.radius, steps);
  }

  /**
   * Venstreklikk: merker området der du sikter, eller sender det merkede
   * området dit. Returnerer hva som skjedde.
   */
  click(): 'marked' | 'sent' | 'none' {
    if (this.mode === 'aim') {
      if (!this.aimValid) {
        this.sounds.fizzle();
        return 'none';
      }
      this.markRadius = this.radius;
      this.aimCentre(this.markCentre, this.markRadius);
      this.mode = 'marked';
      this.sounds.mark();
      this.glitter();
      return 'marked';
    }
    if (this.mode === 'marked') {
      if (!this.aimValid) {
        this.sounds.fizzle();
        return 'none';
      }
      this.destCentre.copy(this.aimPoint).setY(this.aimPoint.y + this.markRadius * AREA.centerUp);
      this.send();
      return 'sent';
    }
    return 'none';
  }

  /** Hver ramme: hvor siktet treffer bakken, og om det er et gyldig sted. */
  aim(from: THREE.Vector3, dir: THREE.Vector3, feet: THREE.Vector3): void {
    if (this.mode !== 'aim' && this.mode !== 'marked') {
      this.aimValid = false;
      return;
    }
    const g = this.groundAt(from, dir);
    this.aimInAir = false;
    if (this.mode === 'aim') {
      // Oppe i et tre eller mot en stein? Da legges kula der siktet traff.
      const air = this.airHit(from, dir);
      if (air) {
        this.airPoint.copy(air);
        this.aimInAir = true;
        this.aimValid = true;
        if (g) this.aimPoint.copy(g);
        return;
      }
    }
    this.aimValid = !!g;
    if (!g) return;
    this.aimPoint.copy(g);
    if (this.mode === 'marked') {
      // Ikke oppå deg selv, og ikke samme sted
      const r = this.markRadius;
      const tooClose = Math.hypot(g.x - feet.x, g.z - feet.z) < r + 0.8;
      const same = Math.hypot(g.x - this.markCentre.x, g.z - this.markCentre.z) < r * 0.5;
      this.aimValid = !tooClose && !same;
    }
  }

  /** Fysikk-steg: tidslinjen for en flytting. */
  fixedUpdate(dt: number): void {
    if (this.mode !== 'transit') return;
    const before = this.t;
    this.t += dt;
    const at = (x: number) => before < x && this.t >= x;
    const sourcePortal = this.tmp.copy(this.markCentre).setY(this.markCentre.y + this.markRadius + AREA.portalGap);
    if (at(AREA.suckStart)) this.sounds.suck(sourcePortal.x, sourcePortal.y, sourcePortal.z);
    if (at(AREA.closeSource)) {
      this.source.close();
      this.sounds.portalClose(sourcePortal.x, sourcePortal.y, sourcePortal.z);
    }
    const destPortal = this.destPortal();
    if (at(AREA.openTarget)) {
      this.dest.openAt(destPortal, Math.max(1, this.markRadius * 0.75));
      this.sounds.portalOpen(destPortal.x, destPortal.y, destPortal.z);
    }
    // Spytt ut tingene én etter én
    for (const tr of this.travellers) {
      if (tr.gone || tr.outAge >= 0 || this.t < tr.ejectAt) continue;
      if (!this.physics.alive(tr.body)) {
        tr.gone = true;
        continue;
      }
      const p = this.tmp.set(destPortal.x + tr.offset.x * 0.85, destPortal.y - 0.4, destPortal.z + tr.offset.z * 0.85);
      tr.body.setTranslation(p, true);
      tr.body.setRotation(tr.obj.quaternion, true);
      tr.body.setEnabled(true);
      const out = 1.2;
      tr.body.setLinvel({ x: tr.offset.x * out + (Math.random() - 0.5), y: -1.5 - Math.random(), z: tr.offset.z * out + (Math.random() - 0.5) }, true);
      tr.body.setAngvel({ x: (Math.random() - 0.5) * 6, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 6 }, true);
      this.physics.link(tr.body, tr.obj);
      this.physics.warped(tr.body);
      this.onEject?.(tr.body);
      tr.outAge = 0;
      this.sounds.spit(p.x, p.y, p.z);
      for (let i = 0; i < 10; i++) this.spark(p, 3, true);
    }
    if (at(AREA.closeTarget)) {
      this.dest.close();
      this.sounds.portalClose(destPortal.x, destPortal.y, destPortal.z);
    }
    if (this.t > AREA.closeTarget + 0.6) {
      // Ferdig. Sørg for at alt er ute (og kan tegnes vanlig igjen)
      for (const tr of this.travellers) tr.obj.scale.copy(tr.scale);
      this.travellers = [];
      this.mode = 'off';
    }
  }

  /** Tegning: kupler, markører, portaler og tingene som suges inn. */
  update(dt: number, showHint: boolean): void {
    this.time += dt;
    const aiming = this.mode === 'aim';
    const marked = this.mode === 'marked';
    // Kuppelen som følger siktet
    this.aimDome.visible = aiming && this.aimValid;
    if (this.aimDome.visible) {
      this.aimCentre(this.aimDome.position, this.radius);
      this.aimDome.scale.setScalar(this.radius);
      this.aimDome.rotation.y += dt * 0.4;
    }
    // Det merkede området
    this.markDome.visible = marked || (this.mode === 'transit' && this.t < AREA.suckEnd);
    if (this.markDome.visible) {
      this.markDome.position.copy(this.markCentre);
      const k = this.mode === 'transit' ? 1 - smooth(clamp01(this.t / AREA.suckEnd)) : 1;
      this.markDome.scale.setScalar(this.markRadius * Math.max(0.01, k));
      this.markDome.rotation.y += dt * (0.3 + (this.mode === 'transit' ? 6 * (1 - k) : 0));
    }
    // Der det havner
    const target = marked && this.aimValid;
    this.targetRing.visible = target;
    this.targetDome.visible = target;
    if (target) {
      this.targetRing.position.copy(this.aimPoint).setY(this.aimPoint.y + 0.05);
      this.targetRing.scale.setScalar(this.markRadius * (1 + Math.sin(this.time * 5) * 0.03));
      this.targetDome.position.copy(this.aimPoint).setY(this.aimPoint.y + this.markRadius * AREA.centerUp);
      this.targetDome.scale.setScalar(this.markRadius);
      this.targetDome.rotation.y -= dt * 0.4;
    }
    if (marked) {
      this.glitterT += dt;
      if (this.glitterT > 0.25) {
        this.glitterT = 0;
        this.glitter();
      }
    }
    this.source.update(dt, this.sparks);
    this.dest.update(dt, this.sparks);
    if (this.mode === 'transit') this.animate(dt);

    // Hjelpelinje nederst
    const text = aiming
      ? `Hjul: størrelse · Venstreklikk: merk området · ${this.altKey()}: avbryt`
      : marked
        ? `Venstreklikk: send det dit du sikter · ${this.altKey()}: avbryt`
        : '';
    this.hint.classList.toggle('hidden', !showHint || !text);
    if (text && this.hint.textContent !== text) this.hint.textContent = text;
  }

  /** Setter i gang flyttingen. */
  private send(): void {
    this.mode = 'transit';
    this.t = 0;
    this.onSend?.();
    const portal = this.tmp.copy(this.markCentre).setY(this.markCentre.y + this.markRadius + AREA.portalGap);
    this.source.openAt(portal, Math.max(1, this.markRadius * 0.75));
    this.sounds.portalOpen(portal.x, portal.y, portal.z);
    // Kutt alt nøyaktig langs kula, og ta med det som er inni
    const report = this.cutter?.(this.markCentre, this.markRadius, this.markDome.quaternion);
    const bodies = report ? report.travel : this.collect(this.markCentre, this.markRadius);
    if (report?.cut) {
      this.sounds.slice(this.markCentre.x, this.markCentre.y, this.markCentre.z, Math.min(1, report.cut / 4));
      // Glitter langs kuttene
      const step = Math.max(1, Math.floor(report.points.length / 90));
      for (let i = 0; i < report.points.length; i += step) this.spark(report.points[i], 1.2, false);
    }
    // Koble fra fysikken, så vi kan styre tingene selv
    const list: Traveller[] = [];
    for (const body of bodies) {
      const obj = this.physics.objectOf(body);
      if (!obj) continue;
      const p = body.translation();
      const r = body.rotation();
      this.physics.unlink(body);
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      body.setEnabled(false);
      const start = new THREE.Vector3(p.x, p.y, p.z);
      obj.position.copy(start);
      obj.quaternion.set(r.x, r.y, r.z, r.w);
      list.push({
        body,
        obj,
        scale: obj.scale.clone(),
        start,
        startQ: obj.quaternion.clone(),
        offset: start.clone().sub(this.markCentre),
        delay: 0,
        ejectAt: 0,
        spinAxis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spin: 3 + Math.random() * 5,
        outAge: -1,
        gone: false,
      });
    }
    // De øverste suges inn først; de nederste spyttes ut først
    const span = Math.max(0.01, this.markRadius * 2);
    for (const tr of list) tr.delay = clamp01(1 - (tr.offset.y + this.markRadius) / span);
    const order = [...list].sort((a, b) => a.offset.y - b.offset.y);
    const gap = Math.min(0.16, (AREA.spitEnd - AREA.spitStart) / Math.max(1, order.length));
    order.forEach((tr, i) => (tr.ejectAt = AREA.spitStart + i * gap));
    this.travellers = list;
  }

  /** Tingene rister, løftes og virvles opp i portalen; og vokser frem når de spyttes ut. */
  private animate(dt: number): void {
    const t = this.t;
    const portal = this.tmp.copy(this.markCentre).setY(this.markCentre.y + this.markRadius + AREA.portalGap);
    for (const tr of this.travellers) {
      if (tr.gone) continue;
      if (tr.outAge >= 0) {
        // Ute: vokser tilbake til full størrelse
        tr.outAge += dt;
        const k = clamp01(tr.outAge / 0.3);
        tr.obj.scale.copy(tr.scale).multiplyScalar(0.15 + 0.85 * smooth(k));
        tr.obj.visible = true;
        continue;
      }
      if (t < AREA.suckStart) {
        // Rister og løftes litt
        const k = t / AREA.suckStart;
        tr.obj.position.set(
          tr.start.x + (Math.random() - 0.5) * 0.06 * k,
          tr.start.y + 0.25 * smooth(k),
          tr.start.z + (Math.random() - 0.5) * 0.06 * k,
        );
        continue;
      }
      const begin = AREA.suckStart + tr.delay * 0.35;
      const u = clamp01((t - begin) / (AREA.suckEnd - 0.1 - begin));
      if (u >= 1) {
        tr.obj.visible = false;
        continue;
      }
      // Spiral opp mot portalen: snurrer rundt og trekkes inn mot midten
      const e = u * u * (1.4 - 0.4 * u);
      const angle = e * Math.PI * 2.2;
      const ox = tr.start.x - portal.x;
      const oz = tr.start.z - portal.z;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const shrink = 1 - e;
      tr.obj.position.set(
        portal.x + (ox * c - oz * s) * shrink,
        tr.start.y + 0.25 + (portal.y - tr.start.y - 0.25) * e,
        portal.z + (ox * s + oz * c) * shrink,
      );
      this.tmpQ.setFromAxisAngle(tr.spinAxis, tr.spin * (t - begin));
      tr.obj.quaternion.copy(tr.startQ).premultiply(this.tmpQ);
      tr.obj.scale.copy(tr.scale).multiplyScalar(Math.max(0.03, Math.pow(1 - u, 0.8)));
      if (Math.random() < dt * 20) this.spark(tr.obj.position, 1, false);
    }
  }

  private destPortal(): THREE.Vector3 {
    return new THREE.Vector3(this.destCentre.x, this.destCentre.y + this.markRadius + AREA.portalGap, this.destCentre.z);
  }

  /** Alle løse ting i kula rundt `centre`. */
  private collect(centre: THREE.Vector3, radius: number): RAPIER.RigidBody[] {
    this.bodies.clear();
    this.physics.world.intersectionsWithShape(centre, IDENTITY, new this.R.Ball(radius), (c) => {
      const b = c.parent();
      if (b && b.isDynamic()) this.bodies.set(b.handle, b);
      return true;
    }, undefined, undefined, this.exclude);
    return [...this.bodies.values()];
  }

  /** Midten av kula du sikter med: der siktet traff i lufta, ellers litt over bakken. */
  private aimCentre(out: THREE.Vector3, radius: number): THREE.Vector3 {
    if (this.aimInAir) return out.copy(this.airPoint);
    return out.copy(this.aimPoint).setY(this.aimPoint.y + radius * AREA.centerUp);
  }

  /**
   * Treffer siktet noe som står opp fra bakken (en trestamme, en trekrone,
   * siden av en stein) før det treffer bakken? Da er det punktet.
   */
  private airHit(from: THREE.Vector3, dir: THREE.Vector3): THREE.Vector3 | null {
    let best: number = TELEPORT.range;
    let point: THREE.Vector3 | null = null;
    // Trekronene og stammene, nøyaktig etter formen
    this.raycaster.set(from, dir);
    // Urørte trær ligger på et eget lag mens de tegnes samlet
    this.raycaster.layers.enable(BATCHED_LAYER);
    this.raycaster.far = TELEPORT.range;
    const hits = this.raycaster.intersectObjects(this.solids, false);
    if (hits.length && hits[0].distance < best) {
      best = hits[0].distance;
      point = hits[0].point.clone();
    }
    // Bratte flater i fysikken (steiner, gjerder): ikke bakken
    this.ray.origin = { x: from.x, y: from.y, z: from.z };
    this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = this.physics.world.castRayAndGetNormal(this.ray, best, true, this.R.QueryFilterFlags.EXCLUDE_DYNAMIC, PLAYER_GROUPS, this.exclude);
    if (hit) {
      if (hit.normal.y > 0.75) return null; // bakken (eller flat topp) er nærmest
      point = new THREE.Vector3().copy(from).addScaledVector(dir, hit.timeOfImpact);
    }
    return point;
  }

  /** Bakken der siktet treffer (eller under punktet lengst ute). */
  private groundAt(from: THREE.Vector3, dir: THREE.Vector3): THREE.Vector3 | null {
    const world = this.physics.world;
    this.ray.origin = { x: from.x, y: from.y, z: from.z };
    this.ray.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = world.castRay(this.ray, TELEPORT.range, true, this.R.QueryFilterFlags.EXCLUDE_DYNAMIC, PLAYER_GROUPS, this.exclude);
    const d = hit ? Math.max(0, hit.timeOfImpact - 0.1) : TELEPORT.range;
    const p = new THREE.Vector3().copy(from).addScaledVector(dir, d);
    this.ray.origin = { x: p.x, y: p.y + 0.5, z: p.z };
    this.ray.dir = { x: 0, y: -1, z: 0 };
    const down = world.castRay(this.ray, TELEPORT.dropDepth, true, this.R.QueryFilterFlags.EXCLUDE_DYNAMIC, PLAYER_GROUPS, this.exclude);
    if (!down) return null;
    return p.setY(p.y + 0.5 - down.timeOfImpact);
  }

  /** Glitter rundt det som er merket, så du ser hva som blir med. */
  private glitter(): void {
    for (const b of this.collect(this.markCentre, this.markRadius)) {
      const p = b.translation();
      for (let i = 0; i < 2; i++) {
        this.sparks.spawn({
          x: p.x + (Math.random() - 0.5) * 0.9, y: p.y + (Math.random() - 0.3) * 0.8, z: p.z + (Math.random() - 0.5) * 0.9,
          vx: 0, vy: 0.4 + Math.random() * 0.6, vz: 0,
          color: pick(COLORS), life: 0.5 + Math.random() * 0.4, size: 0.06 + Math.random() * 0.05, drag: 1,
        });
      }
    }
  }

  private spark(p: THREE.Vector3, speed: number, down: boolean): void {
    const v = new THREE.Vector3(Math.random() - 0.5, down ? -Math.random() : Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.5 + Math.random()));
    this.sparks.spawn({
      x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z,
      color: pick(COLORS), life: 0.3 + Math.random() * 0.3, size: 0.06 + Math.random() * 0.06, drag: 2,
    });
  }

  private makeDome(color: string, fill: number, edge: number): THREE.Group {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const g = new THREE.Group();
    g.add(
      new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: fill, depthWrite: false, side: THREE.DoubleSide })),
      new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, transparent: true, opacity: edge, depthWrite: false })),
    );
    g.renderOrder = 4;
    g.visible = false;
    return g;
  }
}
