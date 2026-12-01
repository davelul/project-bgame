import type { Monsters } from '../enemies/Monsters';
import type { MonsterWorld } from '../enemies/Monster';
import type { Swarm } from '../enemies/Swarm';
import { formatTime, pickKind, ringSpot, SURVIVAL, waveAt } from '../enemies/swarmMath';

/**
 * Overlevelses-modus: monstrene strømmer inn fra alle kanter, tettere og
 * tøffere for hvert minutt. En flokk edderkoppunger kommer fra én kant
 * innimellom, og et troll dukker opp som sjefsmonster. Klokka og hvor
 * mange du har beseiret vises øverst på skjermen.
 */
export class Survival {
  /** Er en runde i gang? */
  active = false;
  /** Sekunder siden runden startet (står stille i pausen). */
  time = 0;
  /** Store monstre beseiret før runden startet (de telles fra null). */
  private monstersBase = 0;
  private spawnAcc = 0;
  private nextRush: number = SURVIVAL.rushFirst;
  private nextTroll: number = SURVIVAL.trollFirst;
  private readonly el: HTMLDivElement;
  private readonly timeEl: HTMLSpanElement;
  private readonly killEl: HTMLSpanElement;
  private shownSecond = -1;
  private shownKills = -1;
  /** Kalles når en ny runde starter, og når du går tilbake til sandkassen. */
  onStart?: () => void;
  onStop?: () => void;

  constructor(
    private readonly swarm: Swarm,
    private readonly monsters: Monsters,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'survival-hud hidden';
    this.el.innerHTML = '<span class="survival-time">0:00</span><span class="survival-kills">0</span>';
    this.timeEl = this.el.querySelector('.survival-time')!;
    this.killEl = this.el.querySelector('.survival-kills')!;
    document.body.append(this.el);
  }

  /** Starter en ny runde: rydder bort alle monstre og nullstiller klokka. */
  start(): void {
    this.active = true;
    this.time = 0;
    this.spawnAcc = 0;
    this.nextRush = SURVIVAL.rushFirst;
    this.nextTroll = SURVIVAL.trollFirst;
    this.swarm.clear();
    this.swarm.damageScale = 1;
    this.monsters.clear();
    this.monstersBase = this.monsters.defeated;
    this.monsters.autoSpawn = false;
    this.shownSecond = -1;
    this.onStart?.();
  }

  /** Tilbake til sandkassen: svermen forsvinner, og de vanlige monstrene kommer som før. */
  stop(): void {
    this.active = false;
    this.swarm.clear();
    this.monsters.clear();
    this.monsters.autoSpawn = true;
    this.onStop?.();
  }

  /** Monstre du har beseiret denne runden (sverm og store monstre). */
  get kills(): number {
    return this.swarm.defeated + this.monsters.defeated - this.monstersBase;
  }

  setVisible(v: boolean): void {
    this.el.classList.toggle('hidden', !v || !this.active);
  }

  /** Kalles hver frame mens du spiller (ikke i pausen eller mens du ligger besvimt). */
  update(dt: number, w: MonsterWorld, ok: (x: number, z: number) => boolean): void {
    if (!this.active) return;
    this.time += dt;
    const wave = waveAt(this.time, this.swarm.maxAlive);
    this.swarm.damageScale = wave.damage;
    this.spawnAcc = Math.min(this.spawnAcc + wave.rate * dt, 8);
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1;
      if (this.swarm.alive >= wave.maxAlive) break;
      const at = ringSpot(w.rng, w.player, ok);
      if (!at) continue;
      // To–tre sammen innimellom, så de kommer i små klynger
      const n = w.rng() < 0.3 ? 3 : 1;
      for (let k = 0; k < n; k++) {
        const x = at.x + (w.rng() - 0.5) * 2;
        const z = at.z + (w.rng() - 0.5) * 2;
        this.swarm.spawn(pickKind(wave.mix, w.rng()), x, w.groundAt(x, z), z, wave.hp, w.rng);
      }
    }
    // En flokk edderkoppunger fra én kant
    if (this.time >= this.nextRush) {
      this.nextRush += SURVIVAL.rushEvery;
      const dir = w.rng() * Math.PI * 2;
      const count = Math.round(16 + this.time / 8);
      for (let k = 0; k < count; k++) {
        const at = ringSpot(w.rng, w.player, ok, dir, 0.35);
        if (at) this.swarm.spawn('spiderling', at.x, w.groundAt(at.x, at.z), at.z, wave.hp, w.rng);
      }
    }
    // Sjefsmonster (elites skalerer forsiktig med tiden så de holder seg farlige)
    if (this.time >= this.nextTroll) {
      this.nextTroll += SURVIVAL.trollEvery;
      const eliteHp = 1 + 0.15 * (this.time / 60);
      const at = ringSpot(w.rng, w.player, ok);
      if (at) this.monsters.spawnElite('troll', w, at, eliteHp);
      const at2 = ringSpot(w.rng, w.player, ok);
      if (at2 && this.time > 240) this.monsters.spawnElite('spider', w, at2, eliteHp);
    }
    this.draw();
  }

  private draw(): void {
    const sec = Math.floor(this.time);
    if (sec !== this.shownSecond) {
      this.shownSecond = sec;
      this.timeEl.textContent = formatTime(sec);
    }
    const kills = this.kills;
    if (kills !== this.shownKills) {
      this.shownKills = kills;
      this.killEl.textContent = `${kills}`;
    }
  }

  /** Teksten når magikeren besvimer og runden er over. */
  summary(): string {
    return `You held out for ${formatTime(this.time)} and defeated ${this.kills} monsters`;
  }
}
