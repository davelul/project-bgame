import * as THREE from 'three';

import type { ApprenticeModel } from '../apprentice/ApprenticeModel';
import { LINE, lineMaterial, ramp } from '../apprentice/build';

/**
 * TEST: staven som ferdig 3D-modell fra Meshy. Den settes inn der kodestaven
 * er (samme ledd, så alle animasjonene og grepene virker som før), og
 * kodestavens egne deler skjules. Toppen (der magien kommer ut) og lysglimtet
 * flyttes til krystallen på den nye staven.
 */
/** Modellen er 1,9 m med midten i origo. Litt forstørret og løftet, så lærgrepet havner i hånden. */
const SCALE = 1.1;
const LIFT = 0.05;
const HALF = 0.951;
/** Midten av krystallen, målt fra midten av modellen. */
const CRYSTAL = 0.79;

export class MeshyStaff {
  private readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh;
  private readonly outline: THREE.Mesh;
  private readonly original: THREE.Material;
  private readonly painted: THREE.MeshToonMaterial;
  private readonly hidden: THREE.Object3D[] = [];
  private readonly tipY: number;
  private readonly glowY: number;
  private shown = true;

  constructor(asset: THREE.Object3D, private readonly model: ApprenticeModel) {
    const staff = model.joints.staff;
    // Kodestavens deler (skaft, krystall, amuletter): skjules så lenge den nye er i bruk
    const hide = (o: THREE.Object3D) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Line).isLine) this.hidden.push(o);
      for (const c of o.children) hide(c);
    };
    hide(staff);

    const copy = asset.clone(true);
    let mesh: THREE.Mesh | null = null;
    copy.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
    });
    if (!mesh) throw new Error('Stav-modellen har ingen form');
    this.mesh = mesh as THREE.Mesh;
    this.mesh.castShadow = true;
    this.original = this.mesh.material as THREE.Material;
    this.painted = new THREE.MeshToonMaterial({ map: (this.original as THREE.MeshStandardMaterial).map, gradientMap: ramp, side: THREE.DoubleSide });
    this.painted.color.setScalar(1.12);
    this.outline = new THREE.Mesh(this.mesh.geometry, lineMaterial(LINE.dark, 0.0028));
    this.outline.name = 'outline';
    this.mesh.parent!.add(this.outline);
    this.group.name = 'meshy-staff';
    this.group.add(copy);
    this.group.scale.setScalar(SCALE);
    this.group.position.y = HALF * SCALE + LIFT;
    staff.add(this.group);

    this.tipY = model.weaponTip.position.y;
    this.glowY = model.glows.staffCrystal?.position.y ?? 0;
    this.look = 'painted';
    this.visible = true;
  }

  set look(look: 'painted' | 'original') {
    this.mesh.material = look === 'painted' ? this.painted : this.original;
    this.outline.visible = look === 'painted';
  }

  get visible(): boolean {
    return this.shown;
  }

  /** Av: kodestaven kommer tilbake. */
  set visible(on: boolean) {
    this.shown = on;
    this.group.visible = on;
    for (const o of this.hidden) o.visible = !on;
    const y = (HALF + CRYSTAL) * SCALE + LIFT;
    this.model.weaponTip.position.y = on ? y : this.tipY;
    const glow = this.model.glows.staffCrystal;
    if (glow) glow.position.y = on ? y : this.glowY;
  }

  dispose(): void {
    this.visible = false;
    this.group.removeFromParent();
    this.painted.dispose();
  }
}
