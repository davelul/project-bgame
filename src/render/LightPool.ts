import * as THREE from 'three';

/**
 * Felles pool av ekte `PointLight`-er.
 *
 * I Three.js blir hvert `PointLight` i scenen kompilert inn i fragment-shaderen
 * til alle opplyste materialer (gress, løv, terreng, trær, figurer), også når
 * `intensity === 0`. Ved å samle inn alle punktlysene i scenen og bare la de
 * `capacity` sterkeste/nærmeste bruke ekte lys-plasser, kutter vi lysarbeidet
 * per piksel kraftig uten synlig forskjell.
 */
export class LightPool {
  readonly group = new THREE.Group();
  private readonly slots: THREE.PointLight[] = [];
  private readonly sources: THREE.PointLight[] = [];
  private readonly scores: number[] = [];
  private readonly picked: number[] = [];
  private active = 0;

  constructor(readonly capacity = 6) {
    this.group.name = 'light-pool';
    for (let i = 0; i < capacity; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 1, 1.6);
      this.slots.push(l);
      this.group.add(l);
    }
  }

  /** Antall kildelys som styres av poolen. */
  get sourceCount(): number {
    return this.sources.length;
  }

  /** Antall plasser som faktisk lyser akkurat nå. */
  get activeCount(): number {
    return this.active;
  }

  /**
   * Henter ut alle ikke-skyggekastende `PointLight`-er fra `scene` (som ikke
   * allerede tilhører poolen) og legger poolens egne lys inn i scenen. Kalles én
   * gang før `compileAsync`, så alle shadere bygges med `capacity` punktlys.
   */
  harvest(scene: THREE.Scene): number {
    scene.updateMatrixWorld(true);
    const found: THREE.PointLight[] = [];
    scene.traverse((o) => {
      if (o === this.group) return;
      const l = o as THREE.PointLight;
      if (!l.isPointLight || l.castShadow || l.parent === this.group) return;
      // Bare lys som allerede står i verdens-koordinater (forelderen er uflyttet)
      if (l.parent && !isIdentity(l.parent.matrixWorld)) return;
      found.push(l);
    });
    for (const l of found) {
      l.removeFromParent();
      this.sources.push(l);
    }
    if (this.group.parent !== scene) scene.add(this.group);
    return found.length;
  }

  /** Velger de sterkeste/nærmeste aktive lysene rundt `eye` og kopierer dem til plassene. */
  update(eye: THREE.Vector3): void {
    const sources = this.sources;
    const scores = this.scores;
    const picked = this.picked;
    picked.length = 0;

    for (let i = 0; i < sources.length; i++) {
      const s = sources[i]!;
      if (!s.visible || s.intensity <= 0.001) continue;
      const dx = s.position.x - eye.x;
      const dy = s.position.y - eye.y;
      const dz = s.position.z - eye.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const r = s.distance > 0 ? s.distance : 50;
      const score = s.intensity / (1 + d2 / Math.max(16, r * r * 0.25));
      scores[i] = score;
      picked.push(i);
    }

    // Sorter bare hvis det faktisk er flere aktive lys enn plasser
    if (picked.length > this.capacity) {
      picked.sort((a, b) => scores[b]! - scores[a]!);
    }

    const n = Math.min(picked.length, this.capacity);
    this.active = n;
    for (let i = 0; i < n; i++) {
      const src = sources[picked[i]!]!;
      const dst = this.slots[i]!;
      dst.position.copy(src.position);
      dst.color.copy(src.color);
      dst.intensity = src.intensity;
      dst.distance = src.distance;
      dst.decay = src.decay;
    }
    for (let i = n; i < this.capacity; i++) {
      this.slots[i]!.intensity = 0;
    }
  }
}

function isIdentity(m: THREE.Matrix4): boolean {
  const e = m.elements;
  return (
    Math.abs(e[0]! - 1) < 1e-5 &&
    Math.abs(e[5]! - 1) < 1e-5 &&
    Math.abs(e[10]! - 1) < 1e-5 &&
    Math.abs(e[15]! - 1) < 1e-5 &&
    Math.abs(e[12]!) < 1e-5 &&
    Math.abs(e[13]!) < 1e-5 &&
    Math.abs(e[14]!) < 1e-5 &&
    Math.abs(e[1]!) < 1e-5 &&
    Math.abs(e[2]!) < 1e-5 &&
    Math.abs(e[4]!) < 1e-5 &&
    Math.abs(e[6]!) < 1e-5 &&
    Math.abs(e[8]!) < 1e-5 &&
    Math.abs(e[9]!) < 1e-5
  );
}
