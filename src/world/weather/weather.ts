/**
 * Været: hvilken type vær det er, og hvordan det glir over fra ett til et
 * annet. Alt som påvirkes av været (himmel, lys, tåke, regn, vind, lyn, ild
 * og fysikk) leser de samme fem tallene. Ren logikk, så den kan testes.
 */
import type { Rng } from '../../core/random';

export type WeatherKind = 'sun' | 'rain' | 'fog' | 'wind' | 'storm';
/** Valget i innstillingene: et fast vær, eller at det skifter av seg selv. */
export type WeatherChoice = 'auto' | WeatherKind;

export const WEATHER_KINDS: WeatherKind[] = ['sun', 'rain', 'fog', 'wind', 'storm'];
export const WEATHER_CHOICES: WeatherChoice[] = ['auto', ...WEATHER_KINDS];

export const WEATHER_NAMES: Record<WeatherKind, string> = {
  sun: 'Sol',
  rain: 'Regn',
  fog: 'Tåke',
  wind: 'Vind',
  storm: 'Storm',
};

/** Fem tall fra 0 til 1 som beskriver været akkurat nå. */
export interface WeatherParams {
  /** Hvor overskyet det er. */
  cloud: number;
  /** Hvor mye det regner. */
  rain: number;
  /** Hvor tett tåka er. */
  fog: number;
  /** Hvor mye det blåser. */
  wind: number;
  /** Hvor mye storm det er: mørkere himmel og lyn. */
  storm: number;
}

export const WEATHER_PRESETS: Record<WeatherKind, WeatherParams> = {
  sun: { cloud: 0.12, rain: 0, fog: 0, wind: 0.2, storm: 0 },
  rain: { cloud: 0.9, rain: 1, fog: 0.3, wind: 0.4, storm: 0 },
  fog: { cloud: 0.6, rain: 0, fog: 1, wind: 0.05, storm: 0 },
  wind: { cloud: 0.4, rain: 0, fog: 0.05, wind: 1, storm: 0 },
  storm: { cloud: 1, rain: 1, fog: 0.2, wind: 0.85, storm: 1 },
};

export const WEATHER = {
  /** Hvor lenge et vær varer før det kan skifte (s), når det skifter av seg selv. */
  minSpell: 100,
  maxSpell: 200,
  /** Hvor lang tid et skifte tar (s). */
  blend: 25,
  /** Skifte når du velger i innstillingene (s): raskt, men ikke et blink. */
  quickBlend: 4,
  /** Hvor ofte hvert vær kommer når det skifter av seg selv. */
  weights: { sun: 4, rain: 2, fog: 1.2, wind: 1.5, storm: 0.8 } as Record<WeatherKind, number>,
} as const;

export function mixParams(a: WeatherParams, b: WeatherParams, t: number): WeatherParams {
  const k = Math.min(1, Math.max(0, t));
  // Myk overgang, ikke rett linje
  const s = k * k * (3 - 2 * k);
  return {
    cloud: a.cloud + (b.cloud - a.cloud) * s,
    rain: a.rain + (b.rain - a.rain) * s,
    fog: a.fog + (b.fog - a.fog) * s,
    wind: a.wind + (b.wind - a.wind) * s,
    storm: a.storm + (b.storm - a.storm) * s,
  };
}

/** Velger neste vær (aldri det samme som nå). */
export function nextKind(current: WeatherKind, rng: Rng): WeatherKind {
  const options = WEATHER_KINDS.filter((k) => k !== current);
  const total = options.reduce((s, k) => s + WEATHER.weights[k], 0);
  let r = rng() * total;
  for (const k of options) {
    r -= WEATHER.weights[k];
    if (r <= 0) return k;
  }
  return options[options.length - 1];
}

/** Holder styr på været: hva det er nå, hva det skifter mot, og hvor langt det har kommet. */
export class WeatherClock {
  kind: WeatherKind = 'sun';
  choice: WeatherChoice = 'auto';
  private from: WeatherParams = { ...WEATHER_PRESETS.sun };
  private blendT = 1;
  private blendTime: number = WEATHER.blend;
  private timer: number;
  /** Været akkurat nå. */
  params: WeatherParams = { ...WEATHER_PRESETS.sun };

  constructor(private readonly rng: Rng) {
    this.timer = this.spell();
  }

  private spell(): number {
    return WEATHER.minSpell + this.rng() * (WEATHER.maxSpell - WEATHER.minSpell);
  }

  /** Velger fra innstillingene. Et fast vær kommer raskt; «auto» lar det skifte av seg selv igjen. */
  choose(choice: WeatherChoice): void {
    if (choice === this.choice) return;
    this.choice = choice;
    if (choice === 'auto') {
      this.timer = this.spell();
      return;
    }
    this.go(choice, WEATHER.quickBlend);
  }

  /** Starter et skifte mot `kind` over `time` sekunder. */
  go(kind: WeatherKind, time: number = WEATHER.blend): void {
    this.from = { ...this.params };
    this.kind = kind;
    this.blendT = 0;
    this.blendTime = Math.max(0.001, time);
  }

  /** Hopper rett til et vær (f.eks. ved start). */
  snap(kind: WeatherKind): void {
    this.kind = kind;
    this.params = { ...WEATHER_PRESETS[kind] };
    this.from = { ...this.params };
    this.blendT = 1;
  }

  update(dt: number): WeatherParams {
    if (this.choice === 'auto') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.go(nextKind(this.kind, this.rng));
        this.timer = this.spell();
      }
    }
    if (this.blendT < 1) {
      this.blendT = Math.min(1, this.blendT + dt / this.blendTime);
      this.params = mixParams(this.from, WEATHER_PRESETS[this.kind], this.blendT);
    }
    return this.params;
  }
}

/** Hvordan været virker inn på verden. */
export const WEATHER_FX = {
  /** Hvor fort bakken blir våt i regn, og tørker igjen (andel per sekund). */
  wetRate: 1 / 14,
  dryRate: 1 / 70,
  /** Grep på våt bakken (1 = tørr, lavere = glattere). */
  wetGrip: 0.32,
  /** Hvor mye mindre ild sprer seg når alt er vått. */
  dampSpread: 0.88,
  /** Hvor mye fortere flammene brenner ut når alt er vått. */
  dampBurn: 2.6,
  /** Hvor mye mer ild sprer seg med vinden i ryggen. */
  windSpread: 1.1,
  /** Hvor fort vindretningen dreier (rad/s). */
  windTurn: 0.035,
} as const;

/** Hvor hardt vinden tar i ting, ildkuler og magikeren. */
export const WIND = {
  /** Under denne styrken merkes ikke vinden i fysikken. */
  calm: 0.3,
  /** Akselerasjon på lette ting ved full vind (m/s²). */
  bodyAccel: 12,
  /** Ting tyngre enn dette tas mindre av vinden (kg). */
  lightMass: 30,
  /** Hvor langt fra magikeren vinden dytter ting (m). */
  reach: 45,
  /** Vinden kan ikke dytte ting fortere enn dette (m/s), ved full vind. */
  maxSpeed: 4,
  /** Ildkula bøyer av med denne akselerasjonen ved full vind (m/s²). */
  fireball: 8,
  /** Hvor fort vinden skyver magikeren (m/s), på bakken og i lufta. */
  player: 0.6,
  playerAir: 3.4,
} as const;

/** Hvor sterkt det blåser akkurat nå: værets vind ganger vindkastene (0–1.45). */
export function windStrength(wind: number, gust: number): number {
  return wind * (0.55 + gust * 0.9);
}

/** Hvor vått det er for ilden: regn, våt bakke og litt tåke. */
export function dampness(p: WeatherParams, wet: number): number {
  return Math.min(1, Math.max(p.rain, wet * 0.75, p.fog * 0.3));
}

/** Grep på bakken (1 = tørt, `WEATHER_FX.wetGrip` = gjennomvått). */
export function groundGrip(wet: number): number {
  const w = Math.min(1, Math.max(0, wet));
  return 1 - (1 - WEATHER_FX.wetGrip) * w;
}

/** Bakken blir våt i regnet og tørker sakte etterpå. */
export function nextWetness(wet: number, rain: number, dt: number): number {
  if (rain > wet) return Math.min(rain, wet + (rain - wet + 0.05) * WEATHER_FX.wetRate * dt * 3);
  return Math.max(rain, wet - WEATHER_FX.dryRate * dt);
}

/** Det som påvirker ilden: hvor vått det er og hvilken vei det blåser (m/s-retning × styrke). */
export interface FireWeather {
  damp: number;
  windX: number;
  windZ: number;
}

export const NO_FIRE_WEATHER: FireWeather = { damp: 0, windX: 0, windZ: 0 };

/**
 * Hvor mye lettere ild sprer seg i retning (dx, dz): mye mindre når det er
 * vått, mer med vinden og mindre mot den.
 */
export function fireSpreadFactor(w: FireWeather, dx: number, dz: number): number {
  const wet = 1 - WEATHER_FX.dampSpread * Math.min(1, Math.max(0, w.damp));
  const len = Math.hypot(dx, dz);
  if (len === 0) return wet;
  const along = (w.windX * dx + w.windZ * dz) / len;
  return wet * Math.max(0.25, 1 + WEATHER_FX.windSpread * along);
}

/** Hvor fort flammene brenner ut (1 = vanlig). */
export function fireBurnRate(w: FireWeather): number {
  return 1 + WEATHER_FX.dampBurn * Math.min(1, Math.max(0, w.damp));
}

/**
 * Akselerasjon vinden gir en ting med masse `mass` ved vindstyrke `strength`.
 * `along` = farten tingen allerede har med vinden (m/s): vinden tar mindre
 * tak jo fortere tingen går, så ingenting ruller av gårde i full fart.
 */
export function windAccel(strength: number, mass: number, along = 0): number {
  if (strength < WIND.calm) return 0;
  const k = Math.min(1, (strength - WIND.calm) / (1 - WIND.calm));
  const light = Math.min(1, Math.max(0.12, WIND.lightMass / Math.max(1, mass)));
  const top = WIND.maxSpeed * (0.4 + 0.6 * k);
  const slack = Math.max(0, 1 - along / top);
  return WIND.bodyAccel * k * light * slack;
}

/**
 * Hele været samlet: klokka som velger vær, hvor vått det er, og vinden
 * (retning og styrke). Dette er det resten av spillet leser.
 */
export class WeatherState {
  readonly clock: WeatherClock;
  /** Hvor våt bakken er (0–1). */
  wet = 0;
  /** Vindretning (radianer, 0 = mot +x). */
  windAngle: number;
  /** Vindstyrke nå, med vindkast. */
  strength = 0;
  /** Vinden som vektor (retning × styrke). */
  readonly wind = { x: 0, z: 0 };
  readonly fire: FireWeather = { damp: 0, windX: 0, windZ: 0 };
  private turn: number;

  constructor(private readonly rng: Rng) {
    this.clock = new WeatherClock(rng);
    this.windAngle = rng() * Math.PI * 2;
    this.turn = (rng() - 0.5) * 2;
  }

  get params(): WeatherParams {
    return this.clock.params;
  }

  /** Hopper rett til et vær, også våt bakke i regn. */
  snap(kind: WeatherKind): void {
    this.clock.snap(kind);
    this.wet = WEATHER_PRESETS[kind].rain;
    this.refresh(0.3);
  }

  update(dt: number, gust: number): void {
    const p = this.clock.update(dt);
    this.wet = nextWetness(this.wet, p.rain, dt);
    // Vinden dreier sakte, og bytter av og til retning på dreiningen
    if (this.rng() < dt * 0.02) this.turn = (this.rng() - 0.5) * 2;
    this.windAngle += this.turn * WEATHER_FX.windTurn * dt;
    this.refresh(gust);
  }

  private refresh(gust: number): void {
    const p = this.clock.params;
    this.strength = windStrength(p.wind, gust);
    this.wind.x = Math.cos(this.windAngle) * this.strength;
    this.wind.z = Math.sin(this.windAngle) * this.strength;
    this.fire.damp = dampness(p, this.wet);
    this.fire.windX = this.wind.x;
    this.fire.windZ = this.wind.z;
  }
}
