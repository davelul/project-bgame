/**
 * Skjult testpanel for sandkassen: trykk F9 mens du spiller, så pauser
 * spillet og panelet dukker opp ved siden av pausemenyen. Her kan du hente
 * fram sjefene med en gang, sette livet deres, slå på udødelighet osv., så
 * du slipper å spille i 7 minutter for å teste en sjef.
 *
 * Teksten er på engelsk, som resten av spillet skal bli.
 */
export interface TestActions {
  spawnBoss(index: number): void;
  /** Leshy, skogvokteren: importert, men uten angrep ennå. */
  spawnLeshy(): void;
  /** Storeteren (arbeidsnavn «Glutton»): importert, men uten angrep ennå. */
  spawnGlutton(): void;
  /** Ulven: rigget og animert, men uten angrep ennå. */
  spawnWolf(): void;
  setBossHealth(fraction: number): void;
  toggleGod(): boolean;
  clearMonsters(): void;
  forgetTrophies(): void;
  /** Lukk panelet og spill videre. */
  resume(): void;
}

export class TestPanel {
  /** Slås på første gang du trykker F9 i sandkassen. */
  enabled = false;
  private readonly el: HTMLDivElement;
  private readonly godBtn: HTMLButtonElement;

  constructor(
    bosses: readonly { name: string }[],
    private readonly act: TestActions,
    private readonly god: () => boolean,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'test-panel hidden';
    const title = document.createElement('div');
    title.className = 'test-title';
    title.textContent = 'Test mode';
    const hint = document.createElement('div');
    hint.className = 'test-hint';
    hint.textContent = 'Sandbox only · F9';
    this.el.append(title, hint);

    const group = (name: string) => {
      const h = document.createElement('div');
      h.className = 'test-group';
      h.textContent = name;
      this.el.append(h);
    };
    /** `stay`: panelet blir stående (ellers spiller du videre med en gang). */
    const button = (label: string, fn: () => void, stay = false) => {
      const b = document.createElement('button');
      b.className = 'menu-button test-button';
      b.textContent = label;
      b.addEventListener('click', () => {
        // Spill videre først, så en ny sjef får vist introen sin
        if (!stay) this.act.resume();
        fn();
      });
      this.el.append(b);
      return b;
    };

    group('Spawn boss');
    bosses.forEach((b, i) => button(b.name, () => act.spawnBoss(i)));
    group('Spawn monster');
    button('Leshy (no attacks yet)', () => act.spawnLeshy());
    button('Glutton (working name, no attacks yet)', () => act.spawnGlutton());
    button('Wolf (no attacks yet)', () => act.spawnWolf());
    group('Current boss');
    button('Set to 50 % (phase two)', () => act.setBossHealth(0.49));
    button('Set to 5 %', () => act.setBossHealth(0.05));
    button('Kill', () => act.setBossHealth(0));
    group('Other');
    this.godBtn = button('', () => act.toggleGod(), true);
    button('Clear monsters', () => act.clearMonsters());
    button('Forget trophies', () => act.forgetTrophies(), true);
    this.godBtn.addEventListener('click', () => this.refresh());
    this.refresh();
    document.body.append(this.el);
  }

  setVisible(v: boolean): void {
    if (v) this.refresh();
    this.el.classList.toggle('hidden', !v);
  }

  private refresh(): void {
    this.godBtn.textContent = `God mode: ${this.god() ? 'ON' : 'off'}`;
    this.godBtn.classList.toggle('on', this.god());
  }
}
