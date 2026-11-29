/**
 * Samler tastatur og mus på ett sted, med navngitte handlinger i stedet for
 * taster. Da kan keybinds endres i innstillinger (milepæl 2) uten å røre
 * spillkoden.
 */
export type Action =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'sprint'
  | 'toggleView'
  | 'switchCharacter'
  | 'switchWeapon';

export const DEFAULT_BINDINGS: Record<Action, string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  toggleView: ['KeyV'],
  // Midlertidig til karaktervalget kommer i menyen (milepæl 2)
  switchCharacter: ['KeyC'],
  switchWeapon: ['KeyX'],
};

export class Input {
  bindings: Record<Action, string[]> = structuredClone(DEFAULT_BINDINGS);
  /** Musebevegelse siden forrige gang den ble lest (piksler). */
  mouseDX = 0;
  mouseDY = 0;
  /** Musehjul siden forrige lesing (positiv = rulle mot deg). */
  wheel = 0;
  pointerLocked = false;

  private down = new Set<string>();
  private pressedThisFrame = new Set<string>();

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (this.isBound(e.code)) e.preventDefault();
      if (!e.repeat) this.pressedThisFrame.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());

    target.addEventListener('click', () => {
      if (!this.pointerLocked) void target.requestPointerLock();
    });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === target;
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    target.addEventListener('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });
  }

  private isBound(code: string): boolean {
    return Object.values(this.bindings).some((codes) => codes.includes(code));
  }

  /** Holdes handlingen inne akkurat nå? */
  held(action: Action): boolean {
    return this.bindings[action].some((c) => this.down.has(c));
  }

  /** Ble handlingen trykket ned siden forrige `endFrame()`? */
  pressed(action: Action): boolean {
    return this.bindings[action].some((c) => this.pressedThisFrame.has(c));
  }

  /** Henter og nullstiller musebevegelsen. */
  consumeMouse(): { dx: number; dy: number; wheel: number } {
    const m = { dx: this.mouseDX, dy: this.mouseDY, wheel: this.wheel };
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    return m;
  }

  /** Kalles etter hvert fysikk-steg som har lest `pressed`. */
  endFrame(): void {
    this.pressedThisFrame.clear();
  }
}
