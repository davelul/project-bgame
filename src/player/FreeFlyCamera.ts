import * as THREE from 'three';

/**
 * Midlertidig fritt kamera for å fly rundt og se på verdenen.
 * Byttes ut med ekte spillerbevegelse i PR 1.3.
 *
 * Klikk for å låse musa. WASD flytt, Q/E ned/opp, Shift raskere, Esc slipp.
 */
export class FreeFlyCamera {
  private keys = new Set<string>();
  private yaw: number;
  private pitch: number;
  private locked = false;
  private lookDirty = false;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    dom: HTMLElement,
    private readonly hint: HTMLElement,
  ) {
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    this.yaw = e.y;
    this.pitch = e.x;

    dom.addEventListener('click', () => {
      if (!this.locked) void dom.requestPointerLock();
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === dom;
      this.hint.classList.toggle('hidden', this.locked);
      if (!this.locked) this.keys.clear();
    });
    document.addEventListener('mousemove', (ev) => {
      if (!this.locked) return;
      this.yaw -= ev.movementX * 0.0022;
      this.pitch -= ev.movementY * 0.0022;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
      this.lookDirty = true;
    });
    window.addEventListener('keydown', (ev) => this.keys.add(ev.code));
    window.addEventListener('keyup', (ev) => this.keys.delete(ev.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  update(dt: number): void {
    if (this.lookDirty) {
      this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
      this.lookDirty = false;
    } else {
      // Kameraet kan ha blitt flyttet utenfra (f.eks. i tester): les retningen tilbake.
      const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.yaw = e.y;
      this.pitch = e.x;
    }
    const k = this.keys;
    const move = new THREE.Vector3(
      (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
      (k.has('KeyE') || k.has('Space') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0),
      (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0),
    );
    if (move.lengthSq() === 0) return;
    const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? 28 : 9;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const delta = new THREE.Vector3()
      .addScaledVector(right, move.x)
      .addScaledVector(forward, -move.z)
      .addScaledVector(new THREE.Vector3(0, 1, 0), move.y)
      .normalize()
      .multiplyScalar(speed * dt);
    this.camera.position.add(delta);
  }
}
