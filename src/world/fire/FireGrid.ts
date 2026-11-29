/**
 * Brann i gresset: lysningen er delt i et rutenett. Hver rute har brensel
 * (hvor mye gress som står der) og en tilstand: urørt, brenner eller
 * nedbrent. En brennende rute kan tenne naborutene, så brannen sprer seg
 * som en ujevn front. Nedbrent gress gror opp igjen etter en stund.
 *
 * Ren logikk uten grafikk, så den kan testes.
 */
import type { Rng } from '../../core/random';
import { fireBurnRate, fireSpreadFactor, NO_FIRE_WEATHER, type FireWeather } from '../weather/weather';

export const FIRE_GRID = {
  /** Størrelsen på en rute (m). */
  cell: 1.5,
  /** Sjanse per sekund for at en brennende rute tenner en nabo med fullt brensel. */
  spread: 0.17,
  /** Hvor lenge en rute brenner (s), pluss litt ekstra for mye brensel. */
  burnTime: 3,
  burnExtra: 2.5,
  /** Hvor lenge det er svidd før gresset begynner å gro (s). */
  regrowDelay: 45,
  /** Hvor lang tid gresset bruker på å gro opp igjen (s). */
  regrowTime: 15,
} as const;

export const enum CellState {
  Fresh = 0,
  Burning = 1,
  Burnt = 2,
}

const NEIGHBOURS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, 0.7], [1, -1, 0.7], [-1, 1, 0.7], [-1, -1, 0.7],
];

export class FireGrid {
  readonly n: number;
  readonly fuel: Float32Array;
  readonly state: Uint8Array;
  /** Brenner: tid igjen. Nedbrent: tid siden den sluknet. */
  readonly timer: Float32Array;
  /** Ruter som endret tilstand siden sist `takeChanges()`. */
  private readonly changed = new Set<number>();
  private readonly burning = new Set<number>();
  private readonly burnt = new Set<number>();

  /**
   * `half` = halv bredde på området (m). `fuelAt` gir brensel 0–1 for et
   * punkt (0 = ingenting som kan brenne, som vann eller bar jord).
   */
  constructor(
    readonly half: number,
    fuelAt: (x: number, z: number) => number,
  ) {
    this.n = Math.ceil((half * 2) / FIRE_GRID.cell);
    const count = this.n * this.n;
    this.fuel = new Float32Array(count);
    this.state = new Uint8Array(count);
    this.timer = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const { x, z } = this.centre(i);
      this.fuel[i] = Math.max(0, Math.min(1, fuelAt(x, z)));
    }
  }

  index(x: number, z: number): number {
    const ix = Math.floor((x + this.half) / FIRE_GRID.cell);
    const iz = Math.floor((z + this.half) / FIRE_GRID.cell);
    if (ix < 0 || iz < 0 || ix >= this.n || iz >= this.n) return -1;
    return iz * this.n + ix;
  }

  centre(i: number): { x: number; z: number } {
    const ix = i % this.n;
    const iz = Math.floor(i / this.n);
    return { x: -this.half + (ix + 0.5) * FIRE_GRID.cell, z: -this.half + (iz + 0.5) * FIRE_GRID.cell };
  }

  get burningCount(): number {
    return this.burning.size;
  }

  burningCells(): Iterable<number> {
    return this.burning;
  }

  isBurning(x: number, z: number): boolean {
    const i = this.index(x, z);
    return i >= 0 && this.state[i] === CellState.Burning;
  }

  /** Tenner én rute. Returnerer true hvis den tok fyr. */
  igniteCell(i: number, rng: Rng): boolean {
    if (i < 0 || this.state[i] !== CellState.Fresh || this.fuel[i] <= 0.05) return false;
    this.state[i] = CellState.Burning;
    this.timer[i] = FIRE_GRID.burnTime + this.fuel[i] * FIRE_GRID.burnExtra * (0.6 + rng() * 0.8);
    this.burning.add(i);
    this.changed.add(i);
    return true;
  }

  /** Tenner alt gress innenfor `radius` meter fra (x, z). */
  ignite(x: number, z: number, radius: number, rng: Rng): number {
    let lit = 0;
    const r = Math.ceil(radius / FIRE_GRID.cell);
    const c = this.index(x, z);
    if (c < 0) return 0;
    const cx = c % this.n;
    const cz = Math.floor(c / this.n);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const ix = cx + dx;
        const iz = cz + dz;
        if (ix < 0 || iz < 0 || ix >= this.n || iz >= this.n) continue;
        const i = iz * this.n + ix;
        const p = this.centre(i);
        if (Math.hypot(p.x - x, p.z - z) > radius + FIRE_GRID.cell * 0.5) continue;
        if (this.igniteCell(i, rng)) lit++;
      }
    }
    return lit;
  }

  /** Ett steg. Været gjør at ilden sprer seg mindre i regn og mer med vinden. */
  step(dt: number, rng: Rng, weather: FireWeather = NO_FIRE_WEATHER): void {
    const done: number[] = [];
    const lit: number[] = [];
    const burn = fireBurnRate(weather);
    const spread = NEIGHBOURS.map(([dx, dz]) => fireSpreadFactor(weather, dx, dz));
    for (const i of this.burning) {
      this.timer[i] -= dt * burn;
      const ix = i % this.n;
      const iz = Math.floor(i / this.n);
      for (let k = 0; k < NEIGHBOURS.length; k++) {
        const [dx, dz, w] = NEIGHBOURS[k];
        const jx = ix + dx;
        const jz = iz + dz;
        if (jx < 0 || jz < 0 || jx >= this.n || jz >= this.n) continue;
        const j = jz * this.n + jx;
        if (this.state[j] !== CellState.Fresh) continue;
        const chance = FIRE_GRID.spread * w * spread[k] * this.fuel[j] * dt;
        if (rng() < chance) lit.push(j);
      }
      if (this.timer[i] <= 0) done.push(i);
    }
    for (const i of done) {
      this.burning.delete(i);
      this.state[i] = CellState.Burnt;
      this.timer[i] = 0;
      this.burnt.add(i);
      this.changed.add(i);
    }
    for (const j of lit) this.igniteCell(j, rng);

    // Gresset gror opp igjen
    const regrown: number[] = [];
    for (const i of this.burnt) {
      this.timer[i] += dt;
      if (this.timer[i] >= FIRE_GRID.regrowDelay) this.changed.add(i);
      if (this.timer[i] >= FIRE_GRID.regrowDelay + FIRE_GRID.regrowTime) regrown.push(i);
    }
    for (const i of regrown) {
      this.burnt.delete(i);
      this.state[i] = CellState.Fresh;
      this.timer[i] = 0;
      this.changed.add(i);
    }
  }

  /** Hvor svidd en rute ser ut: 0 = grønn, 1 = helt svart. */
  char(i: number): number {
    if (this.state[i] === CellState.Burning) return 0.6;
    if (this.state[i] !== CellState.Burnt) return 0;
    const t = this.timer[i] - FIRE_GRID.regrowDelay;
    return t <= 0 ? 1 : Math.max(0, 1 - t / FIRE_GRID.regrowTime);
  }

  /** Henter (og tømmer) listen over ruter som har endret seg. */
  takeChanges(): number[] {
    const out = [...this.changed];
    this.changed.clear();
    return out;
  }

  /** Slukker alt og lar gresset gro med en gang (ny verden). */
  reset(): void {
    for (const i of this.burning) this.changed.add(i);
    for (const i of this.burnt) this.changed.add(i);
    this.burning.clear();
    this.burnt.clear();
    this.state.fill(CellState.Fresh);
    this.timer.fill(0);
  }
}
