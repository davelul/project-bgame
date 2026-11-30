/**
 * Spillerens innstillinger. Lagres i nettleseren og leses inn ved start.
 * Alt som kommer fra lagring blir sjekket og holdt innenfor gyldige verdier.
 */
import { WEATHER_CHOICES, type WeatherChoice } from '../world/weather/weather';

export type Quality = 'low' | 'medium' | 'high';

export interface Settings {
  /** Multiplikator for musefølsomhet (1 = standard). */
  sensitivity: number;
  invertY: boolean;
  /** Synsfelt i grader. */
  fov: number;
  quality: Quality;
  soundOn: boolean;
  /** Lydstyrke 0–1. Brukes fra milepæl 3 (lyd). */
  volume: number;
  showFps: boolean;
  /** Fast vær, eller «auto» så det skifter av seg selv. */
  weather: WeatherChoice;
  /** Monstre i skogen (av = fredelig skog). */
  monsters: boolean;
  /** Skadetall over monstrene du treffer. */
  damageNumbers: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  sensitivity: 1,
  invertY: false,
  fov: 70,
  quality: 'high',
  soundOn: true,
  volume: 0.8,
  showFps: true,
  weather: 'auto',
  monsters: true,
  damageNumbers: true,
};

export const LIMITS = {
  sensitivity: { min: 0.2, max: 3, step: 0.05 },
  fov: { min: 55, max: 100, step: 1 },
  volume: { min: 0, max: 1, step: 0.05 },
} as const;

const QUALITIES: Quality[] = ['low', 'medium', 'high'];

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Gjør om hva som helst (f.eks. gamle eller ødelagte lagrede data) til gyldige innstillinger. */
export function sanitizeSettings(raw: Partial<Record<keyof Settings, unknown>>): Settings {
  const d = DEFAULT_SETTINGS;
  const num = (v: unknown, fallback: number, lim: { min: number; max: number }): number =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, lim.min, lim.max) : fallback;
  const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
  return {
    sensitivity: num(raw.sensitivity, d.sensitivity, LIMITS.sensitivity),
    invertY: bool(raw.invertY, d.invertY),
    fov: Math.round(num(raw.fov, d.fov, LIMITS.fov)),
    quality: QUALITIES.includes(raw.quality as Quality) ? (raw.quality as Quality) : d.quality,
    soundOn: bool(raw.soundOn, d.soundOn),
    volume: num(raw.volume, d.volume, LIMITS.volume),
    showFps: bool(raw.showFps, d.showFps),
    monsters: bool(raw.monsters, d.monsters),
    damageNumbers: bool(raw.damageNumbers, d.damageNumbers),
    weather: WEATHER_CHOICES.includes(raw.weather as WeatherChoice) ? (raw.weather as WeatherChoice) : d.weather,
  };
}

/** Hva hver grafikkinnstilling betyr i praksis. */
export interface QualityPreset {
  /** Største pikseltetthet (skjermoppløsning) som tegnes. */
  maxPixelRatio: number;
  /** Skalering av oppløsningen (under 1 = færre piksler, mer ytelse). */
  renderScale: number;
  shadows: boolean;
  shadowMapSize: number;
  softShadows: boolean;
  /** Andel av gress og blomster som vises. */
  grassDensity: number;
  /** Andel av de magiske lysprikkene. */
  moteDensity: number;
  /** Flest små monstre i svermen samtidig (overlevelses-modus). */
  swarmCap: number;
  /** Andel av løvdottene på trærne (færre dotter blir større, så kronene er like fulle). */
  leafDensity: number;
  /** Etterbehandling: myk glød og fargegradering. */
  post: boolean;
  /** Solstråler mellom trærne (krever etterbehandling). */
  sunRays: boolean;
  /** Kantutjevning når etterbehandlingen er på: prøver per piksel. */
  msaa: number;
}

export const QUALITY_PRESETS: Record<Quality, QualityPreset> = {
  low: { maxPixelRatio: 1, renderScale: 0.75, shadows: false, shadowMapSize: 512, softShadows: false, grassDensity: 0.35, moteDensity: 0.4, swarmCap: 240, leafDensity: 0.4, post: false, sunRays: false, msaa: 0 },
  medium: { maxPixelRatio: 1.25, renderScale: 1, shadows: true, shadowMapSize: 1024, softShadows: false, grassDensity: 0.7, moteDensity: 0.7, swarmCap: 450, leafDensity: 0.7, post: true, sunRays: false, msaa: 2 },
  high: { maxPixelRatio: 2, renderScale: 1, shadows: true, shadowMapSize: 2048, softShadows: true, grassDensity: 1, moteDensity: 1, swarmCap: 700, leafDensity: 1, post: true, sunRays: true, msaa: 4 },
};

/** Pikseltettheten som faktisk brukes for en skjerm. */
export function pixelRatioFor(preset: QualityPreset, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio, preset.maxPixelRatio) * preset.renderScale;
}
