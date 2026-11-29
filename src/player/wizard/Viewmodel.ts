import * as THREE from 'three';
import { buildWeapon, type Gender, type Weapon } from './WizardModel';
import { mat, mesh } from './parts';

/**
 * Det du ser av deg selv i førsteperson: høyre hånd med staven eller
 * tryllestaven, og et glimt av ermet. Henger fast i kameraet og vugger
 * med gangen og musebevegelsen.
 */
export class Viewmodel {
  readonly group = new THREE.Group();
  private readonly hand = new THREE.Group();
  private readonly tip = new THREE.Object3D();
  private swayX = 0;
  private swayY = 0;
  private bob = 0;
  private time = 0;
  private castT = 0;

  cast(): void {
    this.castT = 0.0001;
  }

  /** Hvor magien kommer ut, i verden. */
  tipWorld(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.tip.getWorldPosition(out);
  }

  constructor(private gender: Gender, private weapon: Weapon) {
    this.group.add(this.hand);
    this.group.name = 'viewmodel';
    this.build();
  }

  setOptions(gender: Gender, weapon: Weapon): void {
    this.gender = gender;
    this.weapon = weapon;
    this.build();
  }

  private build(): void {
    this.hand.clear();
    const sleeveColor = this.gender === 'boy' ? '#3d5fd9' : '#8b45d6';

    // Erme og hånd
    const sleeve = new THREE.CylinderGeometry(0.06, 0.075, 0.35, 7);
    sleeve.rotateX(Math.PI / 2 - 0.35);
    this.hand.add(mesh(sleeve, mat(sleeveColor), 0.02, -0.08, 0.2));
    this.hand.add(mesh(new THREE.IcosahedronGeometry(0.04, 1), mat('#f3c9a2', { roughness: 0.7, emissive: '#5a3020', emissiveIntensity: 0.25 }), 0, 0, -0.03));

    // Våpenet roteres rundt hånden, så det alltid går gjennom grepet
    const holder = new THREE.Group();
    holder.position.set(0, 0, -0.03);
    const inner = new THREE.Group();
    holder.add(inner);
    if (this.weapon === 'staff') {
      // Staven skrår litt innover, og vi griper den et stykke nedenfor toppen
      holder.rotation.set(-0.2, 0, 0.12);
      inner.position.y = -0.85;
    } else {
      holder.rotation.set(0.15, 0.05, 0);
    }
    buildWeapon(this.weapon, inner, this.tip);
    this.hand.add(holder);

    this.hand.traverse((o) => {
      o.castShadow = false;
      o.frustumCulled = false;
      if (o instanceof THREE.Mesh) o.renderOrder = 10;
    });
  }

  update(dt: number, speed: number, grounded: boolean, mouseDX: number, mouseDY: number, visible: boolean): void {
    this.group.visible = visible;
    if (!visible) return;
    this.time += dt;
    this.swayX += (-mouseDX * 0.0006 - this.swayX) * Math.min(1, dt * 10);
    this.swayY += (mouseDY * 0.0006 - this.swayY) * Math.min(1, dt * 10);
    const moving = grounded ? Math.min(1, speed / 6) : 0;
    this.bob += dt * speed * 1.9;
    const bx = Math.cos(this.bob * 0.5) * 0.018 * moving;
    const by = Math.abs(Math.sin(this.bob * 0.5)) * 0.022 * moving + Math.sin(this.time * 2) * 0.004;

    // Kast: hånden støter frem og vipper toppen fremover
    let thrust = 0;
    if (this.castT > 0) {
      this.castT += dt / 0.3;
      if (this.castT >= 1) this.castT = 0;
      const k = this.castT < 0.2 ? this.castT / 0.2 : 1 - (this.castT - 0.2) / 0.8;
      thrust = k * k * (3 - 2 * k);
    }
    const base = this.weapon === 'staff' ? new THREE.Vector3(0.42, -0.34, -0.75) : new THREE.Vector3(0.25, -0.21, -0.52);
    this.hand.position.set(base.x + this.swayX + bx - thrust * 0.08, base.y + this.swayY - by + (grounded ? 0 : 0.03) + thrust * 0.05, base.z - thrust * 0.18);
    this.hand.rotation.set(0.1 + this.swayY * 2 - thrust * 0.5, -0.15 + this.swayX * 2 + thrust * 0.15, 0);
    const crystal = this.hand.getObjectByName('crystal');
    if (crystal) crystal.rotation.y = this.time * 1.5;
  }
}
