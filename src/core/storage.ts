/**
 * Trygg lagring i nettleseren. localStorage kan mangle eller kaste feil
 * (privat modus, blokkerte data), så alt er pakket inn og faller tilbake
 * til standardverdier.
 */
const PREFIX = 'project-wizard:';

export function load<T extends object>(key: string, defaults: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(PREFIX + key);
    if (!raw) return { ...defaults };
    const parsed = JSON.parse(raw) as Partial<T>;
    // Bare kjente felt med riktig type tas med
    const out = { ...defaults };
    for (const k of Object.keys(defaults) as (keyof T)[]) {
      if (parsed[k] !== undefined && typeof parsed[k] === typeof defaults[k]) out[k] = parsed[k] as T[keyof T];
    }
    return out;
  } catch {
    return { ...defaults };
  }
}

export function save<T extends object>(key: string, value: T): void {
  try {
    globalThis.localStorage?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Ikke lagret, men spillet fungerer likevel
  }
}
