/**
 * Husene i lysningen: bygger dem av delene i tegningen (plan.ts) som ting
 * med fysikk, styrer dørene, lysene og ilden i peisen.
 *
 * Hver del (et veggfelt, en takflate, et møbel) er en vanlig ting i
 * `Props`, så den kan knuses, brenne og kuttes som alt annet. Taket hviler
 * på veggene og raser når de er borte.
 */
import * as THREE from 'three';
import type { Particles } from '../../fx/Particles';
import { MATERIALS } from '../destruction/build';
import type { Prop, Props } from '../Props';
import { BUILDINGS, buildingYaw, type BuildingSite } from '../layout';
import type { Terrain } from '../Terrain';
import { buildingSeed, planBuilding, type BuildingPlan } from './plan';

/** Hvor nær døra du må stå for å åpne den (m). */
const DOOR_REACH = 2.1;
/** Hvor fort døra svinger (radianer per sekund, omtrent). */
const DOOR_SPEED = 3.2;

interface Door {
  prop: Prop;
  hinge: THREE.Vector3;
  base: THREE.Quaternion;
  /** Midten av døråpningen i verden. */
  centre: THREE.Vector3;
  openAngle: number;
  angle: number;
  open: boolean;
}

interface Lamp {
  light: THREE.PointLight;
  prop?: Prop;
  /** Lyset i forhold til delen den følger (eller i verden). */
  local: THREE.Vector3;
  intensity: number;
  flicker: number;
  seed: number;
}

interface Smoke {
  at: THREE.Vector3;
  part: Prop | undefined;
}

interface Fire {
  at: THREE.Vector3;
  hearth: Prop | undefined;
}

export interface Building {
  site: BuildingSite;
  plan: BuildingPlan;
  parts: Map<string, Prop>;
  /** Gulvhøyden i verden. */
  floorY: number;
}

const FLAME = ['#ffd27a', '#ff9a3a', '#ff6a1a'].map((c) => new THREE.Color(c));
const SMOKE = new THREE.Color();

export class Buildings {
  readonly group = new THREE.Group();
  readonly list: Building[] = [];
  readonly doors: Door[] = [];
  private readonly lamps: Lamp[] = [];
  private readonly fires: Fire[] = [];
  private readonly chimneys: Smoke[] = [];
  private smokeAcc = 0;
  /** Colliderne til tregulvene og steinmuren (så fottrinn høres riktige ut). */
  readonly woodFloors = new Set<number>();
  readonly stoneFloors = new Set<number>();
  private readonly hint: HTMLDivElement;
  private nearest: Door | null = null;
  private time = 0;
  private emitAcc = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();
  /** Teksten for bruk-tasten i hjelpelinja. */
  useKey = () => 'F';
  /** Kalles når en dør åpnes eller lukkes (for lyd). */
  onDoor?: (at: THREE.Vector3, open: boolean) => void;

  constructor(
    private readonly props: Props,
    terrain: Pick<Terrain, 'heightAt'>,
    private readonly flames: Particles,
    /** Røyken fra pipa (malte, myke dotter). */
    private readonly smoke?: Particles,
    sites: BuildingSite[] = BUILDINGS,
  ) {
    this.group.name = 'buildings';
    for (const site of sites) this.build(site, terrain);
    this.hint = document.createElement('div');
    this.hint.className = 'area-hint use-hint hidden';
    document.body.append(this.hint);
  }

  private build(site: BuildingSite, terrain: Pick<Terrain, 'heightAt'>): void {
    const yaw = buildingYaw(site);
    const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const toWorld = (v: THREE.Vector3) => v.clone().applyQuaternion(rot).add(new THREE.Vector3(site.x, 0, site.z));
    // Bakken under huset: gulvet legges litt over det høyeste punktet
    let lo = Infinity;
    let hi = -Infinity;
    for (let u = -0.5; u <= 0.5001; u += 0.125) {
      for (let v = -0.5; v <= 0.5001; v += 0.125) {
        const p = toWorld(new THREE.Vector3(u * (site.width + 0.6), 0, v * (site.depth + 0.6)));
        const h = terrain.heightAt(p.x, p.z);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    }
    const floorY = hi + 0.28;
    const doorGround = toWorld(new THREE.Vector3(0, 0, site.depth / 2 + 0.5));
    const step = floorY - terrain.heightAt(doorGround.x, doorGround.z);
    const ground = (x: number, z: number) => {
      const p = toWorld(new THREE.Vector3(x, 0, z));
      return terrain.heightAt(p.x, p.z) - floorY;
    };
    const plan = planBuilding(site.type, site.width, site.depth, floorY - lo, step, buildingSeed(site.x, site.z), ground);
    const origin = new THREE.Vector3(site.x, floorY, site.z);

    const parts = new Map<string, Prop>();
    // Delene som andre hviler på, først
    for (const part of plan.parts) {
      const pos = part.origin.clone().applyQuaternion(rot).add(origin);
      const prop = this.props.addPart({
        kind: part.kind,
        pieces: part.pieces,
        pos,
        rotation: rot.clone(),
        size: part.size,
        body: part.body,
        colliders: null,
        outline: true,
      });
      parts.set(part.id, prop);
      if (part.kind === 'floor') for (const c of prop.colliders) this.woodFloors.add(c.handle);
      if (part.kind === 'foundation' || part.kind === 'chimney') for (const c of prop.colliders) this.stoneFloors.add(c.handle);
    }
    // Hva hviler på hva
    for (const part of plan.parts) {
      const supports = part.supports.map((id) => parts.get(id)).filter((p): p is Prop => !!p);
      if (supports.length) parts.get(part.id)!.supports = supports;
    }

    for (const d of plan.doors) {
      const prop = parts.get(d.part)!;
      const t = prop.body.translation();
      this.doors.push({
        prop,
        hinge: new THREE.Vector3(t.x, t.y, t.z),
        base: rot.clone(),
        centre: d.centre.clone().applyQuaternion(rot).add(origin),
        openAngle: d.openAngle,
        angle: 0,
        open: false,
      });
    }
    for (const l of plan.lights) {
      const light = new THREE.PointLight(l.color, l.intensity, l.distance, 1.6);
      const prop = l.part ? parts.get(l.part) : undefined;
      const local = prop ? l.at.clone().sub(plan.parts.find((p) => p.id === l.part)!.origin) : l.at.clone().applyQuaternion(rot).add(origin);
      if (prop) {
        const t = prop.body.translation();
        light.position.copy(local).applyQuaternion(rot).add(this.tmp.set(t.x, t.y, t.z));
      } else light.position.copy(local);
      this.group.add(light);
      this.lamps.push({ light, prop, local, intensity: l.intensity, flicker: l.flicker, seed: Math.random() * 100 });
    }
    for (const f of plan.fires) this.fires.push({ at: f.clone().applyQuaternion(rot).add(origin), hearth: parts.get('hearth') });
    for (const c of plan.smoke) this.chimneys.push({ at: c.at.clone().applyQuaternion(rot).add(origin), part: parts.get(c.part) });
    this.list.push({ site, plan, parts, floorY });
  }

  /**
   * Hvor sterkt vinduene gløder innenfra (lampelyset). Svakt om dagen,
   * sterkere i skumringen. Felles for alle hyttene.
   */
  setGlow(k: number): void {
    MATERIALS.glassWarm.emissiveIntensity = k;
  }

  /** Bruk-tasten: åpner eller lukker døra du står ved. */
  interact(): boolean {
    const d = this.nearest;
    if (!d) return false;
    d.open = !d.open;
    this.onDoor?.(d.centre, d.open);
    return true;
  }

  /** Fysikk-steg: dørene svinger. */
  fixedUpdate(dt: number): void {
    for (const d of this.doors) {
      if (d.prop.broken || d.prop.body.isDynamic()) continue;
      const target = d.open ? d.openAngle : 0;
      if (d.angle === target) continue;
      const diff = target - d.angle;
      // Myk start og stopp
      const speed = DOOR_SPEED * Math.min(1, 0.25 + Math.abs(diff) * 1.5);
      d.angle = Math.abs(diff) < speed * dt ? target : d.angle + Math.sign(diff) * speed * dt;
      this.tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.angle).premultiply(d.base);
      d.prop.body.setNextKinematicRotation({ x: this.tmpQ.x, y: this.tmpQ.y, z: this.tmpQ.z, w: this.tmpQ.w });
    }
  }

  /** Hver ramme: lys som blafrer, ild i peisen og hjelpeteksten ved dørene. */
  update(dt: number, feet: THREE.Vector3, showHint: boolean): void {
    this.time += dt;
    for (const l of this.lamps) {
      if (l.prop?.broken) {
        // Styrke 0, ikke usynlig: å fjerne et lys bygger alle materialene på nytt (frys)
        l.light.intensity = 0;
        continue;
      }
      if (l.prop) {
        const t = l.prop.body.translation();
        const r = l.prop.body.rotation();
        l.light.position.copy(l.local).applyQuaternion(this.tmpQ.set(r.x, r.y, r.z, r.w)).add(this.tmp.set(t.x, t.y, t.z));
      }
      const n = Math.sin(this.time * 7.3 + l.seed) * 0.5 + Math.sin(this.time * 13.1 + l.seed * 2) * 0.3 + Math.sin(this.time * 23 + l.seed) * 0.2;
      l.light.intensity = l.intensity * (1 + n * l.flicker);
    }
    // Flammer i peisen
    this.emitAcc += dt * 26;
    while (this.emitAcc >= 1) {
      this.emitAcc -= 1;
      for (const f of this.fires) {
        if (f.hearth?.broken) continue;
        this.flames.spawn({
          x: f.at.x + (Math.random() - 0.5) * 0.3, y: f.at.y + Math.random() * 0.05, z: f.at.z + (Math.random() - 0.5) * 0.35,
          vx: (Math.random() - 0.5) * 0.15, vy: 0.5 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.15,
          color: FLAME[Math.floor(Math.random() * FLAME.length)], life: 0.35 + Math.random() * 0.3, size: 0.12 + Math.random() * 0.14, gravity: -0.8, drag: 1.5,
        });
      }
    }
    // Rolig røyk fra pipa: myke dotter som vokser og driver med vinden
    if (this.smoke) {
      this.smokeAcc += dt * 3.2;
      while (this.smokeAcc >= 1) {
        this.smokeAcc -= 1;
        for (const c of this.chimneys) {
          if (c.part?.broken || c.part?.body.isDynamic()) continue;
          const g = 0.58 + Math.random() * 0.12;
          this.smoke.spawn({
            x: c.at.x + (Math.random() - 0.5) * 0.15, y: c.at.y, z: c.at.z + (Math.random() - 0.5) * 0.15,
            vx: 0.18 + (Math.random() - 0.5) * 0.12, vy: 0.55 + Math.random() * 0.3, vz: 0.08 + (Math.random() - 0.5) * 0.12,
            color: SMOKE.setRGB(g, g * 0.99, g * 0.97), life: 4 + Math.random() * 2, size: 0.55 + Math.random() * 0.45, gravity: -0.04, drag: 0.25,
          });
        }
      }
    }
    // Nærmeste dør du kan bruke
    let best = DOOR_REACH;
    this.nearest = null;
    for (const d of this.doors) {
      if (d.prop.broken || d.prop.body.isDynamic()) continue;
      const dist = Math.hypot(d.centre.x - feet.x, d.centre.z - feet.z);
      if (dist < best && Math.abs(feet.y + 1 - d.centre.y) < 1.6) {
        best = dist;
        this.nearest = d;
      }
    }
    const text = this.nearest ? `${this.useKey()}: ${this.nearest.open ? 'close the door' : 'open the door'}` : '';
    this.hint.classList.toggle('hidden', !showHint || !text);
    if (text && this.hint.textContent !== text) this.hint.textContent = text;
  }
}
