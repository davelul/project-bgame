/**
 * Samler tastatur og mus på ett sted, med navngitte handlinger i stedet for
 * taster. Da kan keybinds endres i innstillinger (milepæl 2) uten å røre
 * spillkoden.
 */
import { cloneBindings, DEFAULT_BINDINGS, type Action, type Bindings } from './keybinds';
import { MouseSpikeFilter } from './MouseFilter';

export type { Action } from './keybinds';

export class Input {
  private bindings: Bindings = cloneBindings(DEFAULT_BINDINGS);

  /** Musebevegelse siden forrige gang den ble lest (piksler). */
  mouseDX = 0;
  mouseDY = 0;
  /** Musehjul siden forrige lesing (positiv = rulle mot deg). */
  wheel = 0;
  pointerLocked = false;
  /** Om et klikk på spillet skal låse musa (av i menyer). */
  clickToLock = true;
  private readonly target: HTMLElement;

  private down = new Set<string>();
  private readonly mouseFilter = new MouseSpikeFilter();
  private pressedThisFrame = new Set<string>();

  constructor(target: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (this.isBound(e.code)) e.preventDefault();
      if (!e.repeat) this.pressedThisFrame.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());

    // Museknapper kan også bindes (Mouse0 = venstre, Mouse2 = høyre ...)
    window.addEventListener('mousedown', (e) => {
      if (!this.pointerLocked) return;
      const code = `Mouse${e.button}`;
      this.pressedThisFrame.add(code);
      this.down.add(code);
    });
    window.addEventListener('mouseup', (e) => this.down.delete(`Mouse${e.button}`));
    window.addEventListener('contextmenu', (e) => {
      if (this.pointerLocked) e.preventDefault();
    });

    this.target = target;
    target.addEventListener('click', () => {
      if (!this.pointerLocked && this.clickToLock) this.lock();
    });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === target;
      this.mouseFilter.reset();
      // Første hendelse etter låsing kan inneholde et stort hopp
      this.skipNextMove = true;
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) return;
      if (this.skipNextMove) {
        this.skipNextMove = false;
        return;
      }
      if (!this.mouseFilter.accept(e.movementX, e.movementY)) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    target.addEventListener('wheel', (e) => {
      this.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });
  }

  private skipNextMove = false;

  /**
   * Låser musa. «unadjustedMovement» gir rå musebevegelse uten
   * Windows-akselerasjon, og unngår de fleste falske hopp. Nettlesere som
   * ikke støtter det faller tilbake til vanlig lås.
   */
  lock(): void {
    const target = this.target;
    try {
      const result = (target.requestPointerLock as (o?: { unadjustedMovement?: boolean }) => Promise<void> | void)
        .call(target, { unadjustedMovement: true });
      if (result && typeof result.catch === 'function') {
        result.catch(() => this.fallbackLock());
      }
    } catch {
      this.fallbackLock();
    }
  }

  /** Vanlig lås uten ekstra valg. Feil meldes via «pointerlockerror». */
  private fallbackLock(): void {
    try {
      const r = this.target.requestPointerLock() as unknown as Promise<void> | undefined;
      if (r && typeof r.catch === 'function') r.catch(() => undefined);
    } catch {
      // Nettleseren nektet. Spilleren kan klikke igjen.
    }
  }

  setBindings(b: Bindings): void {
    this.bindings = cloneBindings(b);
    this.releaseAll();
  }

  private isBound(code: string): boolean {
    return !!code && Object.values(this.bindings).some((codes) => codes.includes(code));
  }

  /** Holdes handlingen inne akkurat nå? */
  held(action: Action): boolean {
    return this.bindings[action].some((c) => c !== '' && this.down.has(c));
  }

  unlock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Slipper alle taster (f.eks. når spillet pauses). */
  releaseAll(): void {
    this.down.clear();
    this.pressedThisFrame.clear();
    this.consumeMouse();
  }

  /** Ble handlingen trykket ned siden forrige `endFrame()`? */
  pressed(action: Action): boolean {
    return this.bindings[action].some((c) => c !== '' && this.pressedThisFrame.has(c));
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
