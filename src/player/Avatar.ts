import * as THREE from 'three';

/**
 * Midlertidig figur: en kappe og en spiss hatt, så du ser hvor du er i
 * tredjeperson. Byttes ut med den ekte magikeren i PR 1.4.
 */
export class Avatar {
  readonly group = new THREE.Group();
  private readonly hat: THREE.Mesh;
  private sway = 0;

  constructor() {
    const robeMat = new THREE.MeshStandardMaterial({ color: '#6b4fd8', flatShading: true, roughness: 0.8 });
    const hatMat = new THREE.MeshStandardMaterial({ color: '#4433a6', flatShading: true, roughness: 0.7 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#f2c9a0', flatShading: true });

    const robe = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.35, 8), robeMat);
    robe.position.y = 0.68;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), skinMat);
    head.position.y = 1.5;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 10), hatMat);
    brim.position.y = 1.64;
    this.hat = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 8), hatMat);
    this.hat.position.y = 1.95;
    // En stjerne på hatten
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshStandardMaterial({ color: '#ffd84a', emissive: '#7a5a00' }));
    star.position.set(0, 1.9, -0.15);

    for (const m of [robe, head, brim, this.hat, star]) {
      m.castShadow = true;
      this.group.add(m);
    }
    this.group.name = 'avatar';
  }

  private heading = 0;

  /** `vx`/`vz` = fart, figuren snur seg mot retningen den går. Fronten er -Z. */
  update(feet: THREE.Vector3, vx: number, vz: number, grounded: boolean, visibility: number, dt: number): void {
    this.group.position.copy(feet);
    const speed = Math.hypot(vx, vz);
    if (speed > 0.3) this.heading = Math.atan2(-vx, -vz);
    let diff = this.heading - this.group.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.group.rotation.y += diff * Math.min(1, dt * 12);
    // Litt vugging når den går, og bøy hatten bakover når den løper
    this.sway += dt * speed * 2;
    this.group.rotation.z = Math.sin(this.sway) * 0.04 * Math.min(1, speed / 4) * (grounded ? 1 : 0);
    this.hat.rotation.x = -Math.min(0.35, speed * 0.035);
    this.group.visible = visibility > 0.35;
  }
}
