import * as THREE from 'three';
import type { ApprenticeModel } from './apprentice/ApprenticeModel';
import { ball, LINE, lineMaterial, toon, tube, v3 } from './apprentice/build';
import { SKIN, TUNIC } from './apprentice/textures';

/** Hvor på staven (meter fra foten) hånden holder i førsteperson. */
const GRIP = 1.12;

/**
 * Det du ser av deg selv i førsteperson: høyre hånd rundt staven, og et glimt
 * av det grønne ermet. Staven er den samme som lærlingen bærer. Henger fast i
 * kameraet og vugger med gangen og musebevegelsen.
 */
export class Viewmodel {
  readonly group = new THREE.Group();
  private readonly hand = new THREE.Group();
  private readonly tip: THREE.Object3D;
  private readonly amulets: THREE.Object3D[] = [];
  private swayX = 0;
  private swayY = 0;
  private lagX = 0;
  private lagY = 0;
  private bob = 0;
  private time = 0;
  private castT = 0;

  constructor(model: ApprenticeModel) {
    this.group.add(this.hand);
    this.group.name = 'viewmodel';

    // Staven: en kopi som deler form og materialer med den lærlingen bærer
    const source = model.joints.staff;
    const staff = source.clone(true);
    staff.position.set(0, -GRIP, 0);
    staff.quaternion.identity();
    staff.scale.set(1, 1, 1);
    this.tip = staff.children[source.children.indexOf(model.weaponTip)]!;
    staff.traverse((o) => {
      if (o.name === 'staffAmulet') this.amulets.push(o);
    });
    // Staven roteres rundt hånden, så den alltid går gjennom grepet, og heller litt frem og innover
    const holder = new THREE.Group();
    holder.rotation.set(-0.3, 0, 0.14);
    holder.add(staff);

    // Knyttet hånd rundt staven, og ermet som forsvinner ned mot kanten av bildet
    const skin = toon(SKIN);
    const fist = new THREE.Group();
    const add = (g: THREE.BufferGeometry, material: THREE.Material, line: string, x = 0, y = 0, z = 0) => {
      g.translate(x, y, z);
      const m = new THREE.Mesh(g, material);
      const o = new THREE.Mesh(g, lineMaterial(line, 0.0032));
      o.name = 'outline';
      fist.add(m, o);
    };
    add(ball(0.04, 0.045, 0.036), skin, LINE.brown, 0.022, 0, 0.012);
    // Fingrene ligger rundt staven, tommelen på tvers foran
    for (let i = 0; i < 4; i++) add(tube([v3(0.03, 0, -0.012), v3(0.004, 0, -0.034), v3(-0.026, 0, -0.016), v3(-0.024, 0, 0.012)], () => 0.0115, 7), skin, LINE.brown, 0, 0.033 - i * 0.022, 0);
    add(tube([v3(0.03, 0.03, 0.02), v3(0.004, 0.05, -0.022), v3(-0.02, 0.055, -0.014)], (t) => 0.013 - t * 0.003, 7), skin, LINE.brown);
    add(tube([v3(0.034, -0.01, 0.03), v3(0.07, -0.06, 0.13), v3(0.11, -0.16, 0.36), v3(0.13, -0.26, 0.6)], (t) => 0.04 + t * 0.03, 12), toon(TUNIC), LINE.green);
    // Lærreim rundt håndleddet, som på figuren
    add(tube([v3(0.04, -0.018, 0.045), v3(0.05, -0.032, 0.075)], () => 0.047, 12), toon('#7c5433'), LINE.brown);
    fist.rotation.copy(holder.rotation);
    this.hand.add(holder, fist);

    this.hand.traverse((o) => {
      o.castShadow = false;
      o.frustumCulled = false;
      if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) o.renderOrder = 10;
    });
  }

  cast(): void {
    this.castT = 0.0001;
  }

  /** Hvor magien kommer ut, i verden. */
  tipWorld(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.tip.getWorldPosition(out);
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
    this.hand.position.set(0.4 + this.swayX + bx - thrust * 0.08, -0.36 + this.swayY - by + (grounded ? 0 : 0.03) + thrust * 0.05, -0.72 - thrust * 0.18);
    this.hand.rotation.set(0.1 + this.swayY * 2 - thrust * 0.5, -0.15 + this.swayX * 2 + thrust * 0.15, 0);

    // Amulettene og fjæra henger litt etter når du snur deg og går
    this.lagX += (this.swayX * 9 + bx * 6 - this.lagX) * Math.min(1, dt * 5);
    this.lagY += (this.swayY * 9 + thrust * 0.6 - this.lagY) * Math.min(1, dt * 5);
    for (let i = 0; i < this.amulets.length; i++) {
      const a = this.amulets[i]!;
      a.rotation.z = this.lagX + Math.sin(this.time * 1.7 + i * 2.1) * 0.05;
      a.rotation.x = this.lagY + Math.sin(this.time * 1.3 + i * 1.3) * 0.04 + moving * Math.sin(this.bob + i) * 0.12;
    }
  }
}
