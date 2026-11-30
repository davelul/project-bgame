/**
 * Sjefene i overlevelses-modus: en stor sjef etter 5, 10 og 15 minutter,
 * og den siste etter 20. Hver sjef har en egen livslinje øverst på
 * skjermen. Slår du en, slipper den en skattekiste (et gratis valgkort).
 * Slår du den siste, har du vunnet runden.
 *
 * Utseende og egne angrep for sjefene designes senere (sammen med Petter):
 * nå er de store, seige utgaver av trollet og edderkoppen.
 */
import * as THREE from 'three';
import type { Monster, MonsterWorld } from '../enemies/Monster';
import type { Monsters } from '../enemies/Monsters';
import type { Particles } from '../fx/Particles';
import { BOSSES, type BossSpec } from './bossMath';

export class Bosses {
  readonly group = new THREE.Group();
  /** En sjef har dukket opp (navnet), eller er slått. */
  onAppear?: (spec: BossSpec) => void;
  /** Du åpnet en skattekiste. */
  onChest?: () => void;
  /** Den siste sjefen er slått. */
  onVictory?: () => void;

  /** Hvor mange skattekister hver sjef slipper (talentet Skattejeger gir to). */
  chestsPerBoss = 1;
  /** Sjefene (indeks i BOSSES) du har slått denne runden. */
  readonly killed: number[] = [];

  private next = 0;
  private current: { spec: BossSpec; m: Monster } | null = null;
  private readonly chests: { g: THREE.Group; t: number; x: number; y: number; z: number }[] = [];
  private readonly bar: HTMLDivElement;
  private readonly barName: HTMLSpanElement;
  private readonly barFill: HTMLDivElement;
  private shownHp = -1;
  private visible = false;
  private readonly chestGeo: { box: THREE.BufferGeometry; lid: THREE.BufferGeometry; band: THREE.BufferGeometry; lock: THREE.BufferGeometry };
  private readonly chestMats: { wood: THREE.Material; gold: THREE.Material };
  private readonly glowColor = new THREE.Color('#ffd166');

  constructor(
    private readonly monsters: Monsters,
    private readonly sparks: Particles,
  ) {
    this.group.name = 'bosses';
    this.bar = document.createElement('div');
    this.bar.className = 'boss-bar hidden';
    this.bar.innerHTML = '<span class="boss-name"></span><div class="boss-track"><div class="boss-fill"></div></div>';
    this.barName = this.bar.querySelector('.boss-name')!;
    this.barFill = this.bar.querySelector('.boss-fill')!;
    document.body.append(this.bar);

    this.chestGeo = {
      box: new THREE.BoxGeometry(0.9, 0.5, 0.6),
      lid: new THREE.CylinderGeometry(0.3, 0.3, 0.9, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2),
      band: new THREE.BoxGeometry(0.14, 0.82, 0.64),
      lock: new THREE.BoxGeometry(0.16, 0.18, 0.06),
    };
    this.chestMats = {
      wood: new THREE.MeshStandardMaterial({ color: '#8a4b25', roughness: 0.8, flatShading: true }),
      gold: new THREE.MeshStandardMaterial({ color: '#ffcf4a', emissive: '#a86a00', emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.6, flatShading: true }),
    };
  }

  /** Livet til sjefen som er ute nå (0–1), eller null. */
  get bossHealth(): number | null {
    return this.current ? Math.max(0, this.current.m.hp / this.current.m.maxHp) : null;
  }

  /** Ny runde. */
  reset(): void {
    this.next = 0;
    this.current = null;
    this.killed.length = 0;
    for (const c of this.chests) this.group.remove(c.g);
    this.chests.length = 0;
    this.bar.classList.add('hidden');
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.bar.classList.toggle('hidden', !v || !this.current);
  }

  update(dt: number, time: number, w: MonsterWorld, spot: (rng: () => number) => { x: number; z: number } | null): void {
    // Tid for neste sjef?
    const spec = BOSSES[this.next];
    if (spec && time >= spec.at && !this.current) {
      const at = spot(w.rng);
      if (at) {
        this.next++;
        const m = this.monsters.spawnBoss(spec.kind, w, at, spec.hp, spec.scale, spec.look);
        this.current = { spec, m };
        this.shownHp = -1;
        this.barName.textContent = spec.name;
        this.bar.classList.toggle('hidden', !this.visible);
        this.bar.classList.remove('appear');
        void this.bar.offsetWidth;
        this.bar.classList.add('appear');
        this.onAppear?.(spec);
      }
    }
    if (this.current) {
      const f = Math.max(0, this.current.m.hp / this.current.m.maxHp);
      if (Math.abs(f - this.shownHp) > 0.001) {
        this.shownHp = f;
        this.barFill.style.width = `${(f * 100).toFixed(1)}%`;
      }
      // Forsvant den uten å dø (verden ryddet)? Da er den borte.
      if (!this.monsters.list.includes(this.current.m)) this.current = null;
    }
    // Kistene: gløder, og åpnes når du kommer bort til dem
    for (let i = this.chests.length - 1; i >= 0; i--) {
      const c = this.chests[i]!;
      c.t += dt;
      c.g.position.y = c.y + Math.min(0, (c.t - 0.6) * 2) + Math.sin(c.t * 2.2) * 0.05;
      c.g.rotation.y += dt * 0.6;
      if (Math.random() < dt * 14) {
        const a = Math.random() * Math.PI * 2;
        this.sparks.spawn({ x: c.x + Math.cos(a) * 0.5, y: c.y + 0.3, z: c.z + Math.sin(a) * 0.5, vx: 0, vy: 1.4 + Math.random(), vz: 0, color: this.glowColor, life: 0.8, size: 0.12 });
      }
      const d = Math.hypot(w.player.x - c.x, w.player.z - c.z);
      if (c.t > 0.8 && d < 1.8 && w.playerAlive) {
        this.open(i);
      }
    }
  }

  /** Kalles når et monster dør: var det sjefen? */
  onMonsterDeath(m: Monster, x: number, y: number, z: number): void {
    if (!this.current || this.current.m !== m) return;
    const spec = this.current.spec;
    this.current = null;
    this.bar.classList.add('hidden');
    this.killed.push(BOSSES.indexOf(spec));
    if (spec.final) {
      this.onVictory?.();
      return;
    }
    for (let i = 0; i < this.chestsPerBoss; i++) this.dropChest(x + (i ? 1.4 : 0), y, z + (i ? 0.6 : 0));
  }

  private dropChest(x: number, y: number, z: number): void {
    const g = new THREE.Group();
    const box = new THREE.Mesh(this.chestGeo.box, this.chestMats.wood);
    box.position.y = 0.25;
    const lid = new THREE.Mesh(this.chestGeo.lid, this.chestMats.wood);
    lid.position.y = 0.5;
    const band1 = new THREE.Mesh(this.chestGeo.band, this.chestMats.gold);
    band1.position.set(-0.28, 0.4, 0);
    const band2 = band1.clone();
    band2.position.x = 0.28;
    const lock = new THREE.Mesh(this.chestGeo.lock, this.chestMats.gold);
    lock.position.set(0, 0.45, 0.32);
    g.add(box, lid, band1, band2, lock);
    g.position.set(x, y + 1.2, z);
    this.group.add(g);
    this.chests.push({ g, t: 0, x, y: y - 0.9, z });
  }

  private open(i: number): void {
    const c = this.chests[i]!;
    this.chests.splice(i, 1);
    this.group.remove(c.g);
    for (let k = 0; k < 50; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 4;
      this.sparks.spawn({ x: c.x, y: c.y + 0.5, z: c.z, vx: Math.cos(a) * s, vy: 3 + Math.random() * 5, vz: Math.sin(a) * s, color: this.glowColor, life: 0.8 + Math.random() * 0.5, size: 0.16, gravity: 6, drag: 1 });
    }
    this.onChest?.();
  }
}
