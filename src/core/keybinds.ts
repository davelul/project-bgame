/**
 * Tastebindinger: hvilke taster (eller museknapper) som utfører hver handling.
 * Hver handling har to plasser, en hovedtast og en ekstra. Tom plass = ''.
 * Ren logikk uten DOM, så alt kan testes.
 */
export type Action =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'sprint'
  | 'toggleView'
  | 'attack'
  | 'altCast'
  | 'interact'
  | 'spellMenu'
  | 'spell1'
  | 'spell2'
  | 'spell3'
  | 'spell4'
  | 'spell5'
  | 'spell6'
  | 'spell7';

/** Handlingene som velger trylleformel 1–7. */
export const SPELL_ACTIONS: Action[] = ['spell1', 'spell2', 'spell3', 'spell4', 'spell5', 'spell6', 'spell7'];

export type Bindings = Record<Action, [string, string]>;

/** Rekkefølge og norske navn slik de vises i innstillingene. */
export const ACTIONS: { action: Action; label: string }[] = [
  { action: 'forward', label: 'Gå fremover' },
  { action: 'back', label: 'Gå bakover' },
  { action: 'left', label: 'Gå til venstre' },
  { action: 'right', label: 'Gå til høyre' },
  { action: 'jump', label: 'Hopp' },
  { action: 'sprint', label: 'Løp' },
  { action: 'toggleView', label: 'Bytt kamera' },
  { action: 'attack', label: 'Kast trylleformel' },
  { action: 'altCast', label: 'Teleporter område / tegn kutt' },
  { action: 'interact', label: 'Bruk (åpne dører)' },
  { action: 'spellMenu', label: 'Velg trylleformel (hjul)' },
  { action: 'spell1', label: 'Kraftstøt' },
  { action: 'spell2', label: 'Ildkule' },
  { action: 'spell3', label: 'Skjold' },
  { action: 'spell4', label: 'Teleport' },
  { action: 'spell5', label: 'Kutt' },
  { action: 'spell6', label: 'Meteor' },
  { action: 'spell7', label: 'Svart hull' },
];

export const DEFAULT_BINDINGS: Bindings = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space', ''],
  sprint: ['ShiftLeft', 'ShiftRight'],
  toggleView: ['KeyV', ''],
  attack: ['Mouse0', ''],
  altCast: ['KeyE', ''],
  interact: ['KeyF', ''],
  spellMenu: ['Mouse2', ''],
  spell1: ['Digit1', ''],
  spell2: ['Digit2', ''],
  spell3: ['Digit3', ''],
  spell4: ['Digit4', ''],
  spell5: ['Digit5', ''],
  spell6: ['Digit6', ''],
  spell7: ['Digit7', ''],
};

/** Taster som ikke kan brukes fordi nettleseren eller spillet trenger dem. */
export const RESERVED = new Set(['Escape', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight']);

export function cloneBindings(b: Bindings): Bindings {
  const out = {} as Bindings;
  for (const { action } of ACTIONS) out[action] = [b[action][0], b[action][1]];
  return out;
}

/** Gjør lagrede data om til gyldige bindinger. Ukjente eller ødelagte felt får standardverdi. */
export function sanitizeBindings(raw: unknown): Bindings {
  const out = cloneBindings(DEFAULT_BINDINGS);
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  const used = new Set<string>();
  for (const { action } of ACTIONS) {
    const v = r[action];
    if (!Array.isArray(v) || v.length !== 2 || !v.every((c) => typeof c === 'string')) continue;
    out[action] = [v[0], v[1]].map((c: string) => (RESERVED.has(c) ? '' : c)) as [string, string];
  }
  // En tast kan bare høre til én handling. Første forekomst vinner.
  for (const { action } of ACTIONS) {
    out[action] = out[action].map((c) => {
      if (!c) return '';
      if (used.has(c)) return '';
      used.add(c);
      return c;
    }) as [string, string];
  }
  return out;
}

export interface RebindResult {
  bindings: Bindings;
  /** Handlingen som mistet tasten, hvis den var i bruk et annet sted. */
  takenFrom: Action | null;
}

/**
 * Setter en tast på en handling og plass. Var tasten brukt et annet sted,
 * fjernes den derfra (og vi sier fra hvor). `code = ''` tømmer plassen.
 */
export function rebind(b: Bindings, action: Action, slot: 0 | 1, code: string): RebindResult {
  const next = cloneBindings(b);
  let takenFrom: Action | null = null;
  if (code) {
    for (const { action: a } of ACTIONS) {
      for (const s of [0, 1] as const) {
        if (next[a][s] === code && !(a === action && s === slot)) {
          next[a][s] = '';
          if (a !== action) takenFrom = a;
        }
      }
    }
  }
  next[action][slot] = code;
  return { bindings: next, takenFrom };
}

/** Handlinger som ikke har noen tast i det hele tatt. */
export function unboundActions(b: Bindings): Action[] {
  return ACTIONS.filter(({ action }) => !b[action][0] && !b[action][1]).map((a) => a.action);
}

const NAMED: Record<string, string> = {
  Space: 'Mellomrom',
  ShiftLeft: 'Shift',
  ShiftRight: 'Høyre Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Høyre Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Alt Gr',
  ArrowUp: 'Pil opp',
  ArrowDown: 'Pil ned',
  ArrowLeft: 'Pil venstre',
  ArrowRight: 'Pil høyre',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Tilbake',
  CapsLock: 'Caps Lock',
  Backquote: '§',
  Minus: '+',
  Equal: '\\',
  BracketLeft: 'Å',
  BracketRight: '¨',
  Semicolon: 'Ø',
  Quote: 'Æ',
  Backslash: "'",
  Comma: ',',
  Period: '.',
  Slash: '-',
  IntlBackslash: '<',
  Mouse0: 'Venstre mus',
  Mouse1: 'Midtre mus',
  Mouse2: 'Høyre mus',
  Mouse3: 'Mus 4',
  Mouse4: 'Mus 5',
};

/** Lesbart navn på en tast. Bruker norsk tastaturoppsett for tegnene. */
export function keyLabel(code: string): string {
  if (!code) return '–';
  if (NAMED[code]) return NAMED[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}
