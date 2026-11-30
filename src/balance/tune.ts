/**
 * Balansefila: alle tallene for skade, liv, fart, exp osv. står i koden som
 * før, men pakkes inn i `tune(...)`. Da kan Balance Editor (`npm run balance`)
 * vise dem og lagre endringer i `balance.json`, som legges oppå tallene i
 * koden når spillet starter.
 *
 * `balance.json` inneholder bare det som er endret, f.eks.
 * `{ "KING": { "landDamage": 0.4 } }`. Bare tall kan endres (ikke navn,
 * farger eller av/på).
 *
 * Testene bruker alltid tallene i koden, så de ikke brekker av at du
 * balanserer.
 */
import overrides from './balance.json';

/** Fanene i editoren. */
export type BalanceTab = 'monsters' | 'waves' | 'bosses' | 'spells' | 'player' | 'exp' | 'cards' | 'talents';

export interface TuneEntry {
  tab: BalanceTab;
  id: string;
  /** Tallene slik de står i koden (før balansefila). */
  defaults: unknown;
  /** Det som faktisk brukes nå. */
  value: unknown;
}

/** Alt som er pakket inn i `tune`, i den rekkefølgen det ble lastet. */
export const TUNED: TuneEntry[] = [];

/** Felt som aldri er balanse (farger lagres som tall). */
const SKIP = new Set(['color']);

export type Overrides = Record<string, unknown>;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Dyp kopi av tall, lister og objekter. */
export function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

/**
 * Legger endringene `over` oppå `base`. Bare tall byttes ut, og bare der
 * koden fortsatt har et tall (felt som er fjernet eller omdøpt i koden
 * hoppes over). Objekter endres på stedet; et rent tall gis tilbake.
 */
export function applyOverrides<T>(base: T, over: unknown): T {
  if (typeof base === 'number') return (typeof over === 'number' && Number.isFinite(over) ? over : base) as T;
  if (!isObj(base) || !isObj(over)) return base;
  const b = base as Record<string, unknown>;
  for (const [k, v] of Object.entries(over)) {
    if (SKIP.has(k) || !(k in b)) continue;
    const cur = b[k];
    if (typeof cur === 'number') {
      if (typeof v === 'number' && Number.isFinite(v)) b[k] = v;
    } else if (isObj(cur)) applyOverrides(cur, v);
  }
  return base;
}

/** Endringer som ikke lenger passer noe i koden (f.eks. et felt som er omdøpt). */
export function unusedOverrides(base: unknown, over: unknown, path = ''): string[] {
  if (!isObj(over)) return [];
  if (!isObj(base)) return [path];
  const out: string[] = [];
  for (const [k, v] of Object.entries(over)) {
    const p = path ? `${path}.${k}` : k;
    const cur = (base as Record<string, unknown>)[k];
    if (cur === undefined || SKIP.has(k)) out.push(p);
    else if (typeof cur === 'number') {
      if (typeof v !== 'number') out.push(p);
    } else out.push(...unusedOverrides(cur, v, p));
  }
  return out;
}

const inTests = import.meta.env?.MODE === 'test';

/**
 * Gjør tallene i `value` justerbare fra Balance Editor. `id` er navnet i
 * balansefila (samme som konstanten i koden).
 */
export function tune<T>(tab: BalanceTab, id: string, value: T): T {
  const defaults = clone(value);
  const over = (overrides as Overrides)[id];
  const v = inTests || over === undefined ? value : applyOverrides(value, over);
  TUNED.push({ tab, id, defaults, value: v });
  return v;
}
