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
  | 'attack'
  | 'castShield'
  | 'castTeleport'
  | 'altCast'
  | 'interact'
  | 'spellMenu'
  | 'spell1'
  | 'spell2'
  | 'spell3'
  | 'spell4'
  | 'spell5'
  | 'spell6'
  | 'spell7'
  | 'spell8';

/** Handlingene som velger hovedformel 1–8. */
export const SPELL_ACTIONS: Action[] = ['spell1', 'spell2', 'spell3', 'spell4', 'spell5', 'spell6', 'spell7', 'spell8'];

export type Bindings = Record<Action, [string, string]>;

/** Rekkefølge og navn slik de vises i innstillingene. */
export const ACTIONS: { action: Action; label: string }[] = [
  { action: 'forward', label: 'Move forward' },
  { action: 'back', label: 'Move back' },
  { action: 'left', label: 'Move left' },
  { action: 'right', label: 'Move right' },
  { action: 'jump', label: 'Jump' },
  { action: 'sprint', label: 'Run (stamina)' },
  { action: 'attack', label: 'Cast spell' },
  { action: 'castShield', label: 'Shield (quick cast)' },
  { action: 'castTeleport', label: 'Teleport (hold to aim)' },
  { action: 'altCast', label: 'Alt cast (sandbox)' },
  { action: 'interact', label: 'Use (open doors)' },
  { action: 'spellMenu', label: 'Pick spell (wheel)' },
  { action: 'spell1', label: 'Spell slot 1' },
  { action: 'spell2', label: 'Spell slot 2' },
  { action: 'spell3', label: 'Spell slot 3' },
  { action: 'spell4', label: 'Spell slot 4' },
  { action: 'spell5', label: 'Spell slot 5' },
  { action: 'spell6', label: 'Spell slot 6' },
  { action: 'spell7', label: 'Spell slot 7' },
  { action: 'spell8', label: 'Spell slot 8' },
];

export const DEFAULT_BINDINGS: Bindings = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space', ''],
  sprint: ['ShiftLeft', 'ShiftRight'],
  attack: ['Mouse0', ''],
  castShield: ['KeyQ', ''],
  castTeleport: ['KeyE', ''],
  altCast: ['KeyR', ''],
  interact: ['KeyF', ''],
  spellMenu: ['Mouse2', ''],
  spell1: ['Digit1', ''],
  spell2: ['Digit2', ''],
  spell3: ['Digit3', ''],
  spell4: ['Digit4', ''],
  spell5: ['Digit5', ''],
  spell6: ['Digit6', ''],
  spell7: ['Digit7', ''],
  spell8: ['Digit8', ''],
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
  Space: 'Space',
  ShiftLeft: 'Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Alt Gr',
  ArrowUp: 'Up arrow',
  ArrowDown: 'Down arrow',
  ArrowLeft: 'Left arrow',
  ArrowRight: 'Right arrow',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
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
  Mouse0: 'Left mouse',
  Mouse1: 'Middle mouse',
  Mouse2: 'Right mouse',
  Mouse3: 'Mouse 4',
  Mouse4: 'Mouse 5',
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
