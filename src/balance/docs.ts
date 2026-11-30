/**
 * Henter forklaringene til balansetallene rett fra kommentarene i koden,
 * så editoren alltid viser det som står ved tallet (og ingenting må skrives
 * to steder). Leser bare teksten i filene, uten å kjøre dem.
 */

export interface FieldDoc {
  doc: string;
  /** Kommentaren sto over feltet før (gjelder flere felt på rad). */
  shared?: boolean;
}

export interface GroupDoc {
  file: string;
  line: number;
  /** Kommentaren over konstanten. */
  doc: string;
  /** Kommentar per felt, med sti som «hopEvery», «chance.swarm» eller «0.hp». */
  fields: Record<string, FieldDoc>;
}

/** Gjør en kommentar om til vanlig tekst. */
export function cleanComment(c: string): string {
  return c
    .replace(/^\/\*\*?|\*\/$/g, '')
    .replace(/^\/\/\s?/, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\*\s?/, '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\{@link\s+([^}]+)\}/g, '$1')
    .trim();
}

/**
 * Kan kommentaren gjelde flere felt på rad? Bare hvis den ramser opp
 * («fart og skade», «tid og høyde …»), ellers hører den bare til
 * feltet rett under.
 */
export const sharable = (doc: string) => /…|(^|[\s(])og\s/.test(doc);

const lineOf = (s: string, i: number) => s.slice(0, i).split('\n').length;

/** Slutten på en streng som starter i `i`. */
function skipString(s: string, i: number): number {
  const q = s[i];
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === '\\') j++;
    else if (s[j] === q) return j + 1;
  }
  return s.length;
}

/**
 * Går gjennom objektet/lista som starter i `start` og samler kommentarene
 * foran hvert felt.
 */
function readLiteral(s: string, start: number): Record<string, FieldDoc> {
  const out: Record<string, FieldDoc> = {};
  type Level = { seg: string; arr: boolean; index: number; last?: { doc: string; line: number } };
  const stack: Level[] = [];
  let pending: string | null = null;
  let pendingKey: string | null = null;
  const path = (key: string) => [...stack.slice(1).map((l) => l.seg), key].join('.');
  let i = start;
  while (i < s.length) {
    const c = s[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (s.startsWith('/*', i)) {
      const e = s.indexOf('*/', i);
      pending = cleanComment(s.slice(i, e + 2));
      i = e + 2;
      continue;
    }
    if (s.startsWith('//', i)) {
      const e = s.indexOf('\n', i);
      pending = cleanComment(s.slice(i, e < 0 ? s.length : e));
      i = e < 0 ? s.length : e;
      continue;
    }
    const top = stack[stack.length - 1];
    if (c === '{' || c === '[') {
      const seg = top ? (top.arr ? String(top.index) : (pendingKey ?? '?')) : '';
      stack.push({ seg, arr: c === '[', index: 0 });
      pendingKey = null;
      pending = null;
      i++;
      continue;
    }
    if (c === '}' || c === ']') {
      stack.pop();
      if (!stack.length) break;
      i++;
      continue;
    }
    if (c === ',') {
      if (top?.arr) top.index++;
      pendingKey = null;
      i++;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const e = skipString(s, i);
      const text = s.slice(i + 1, e - 1);
      i = e;
      // En streng som er nøkkel: 'navn': …
      if (top && !top.arr && /^\s*:/.test(s.slice(e, e + 20))) {
        handleKey(text);
        continue;
      }
      pending = null;
      continue;
    }
    const m = /^([A-Za-z_$][\w$]*|\d+)\s*:/.exec(s.slice(i, i + 80));
    if (m && top && !top.arr) {
      i += m[1]!.length;
      handleKey(m[1]!);
      continue;
    }
    // Alt annet (tall, uttrykk, «as const» …)
    pending = null;
    i++;
  }
  return out;

  function handleKey(key: string): void {
    const top = stack[stack.length - 1]!;
    const line = lineOf(s, i);
    const p = path(key);
    if (pending) {
      out[p] = { doc: pending };
      top.last = { doc: pending, line };
    } else if (top.last && line - top.last.line <= 1 && sharable(top.last.doc)) {
      // Felt rett under et felt med kommentar: samme forklaring
      out[p] = { doc: top.last.doc, shared: true };
      top.last.line = line;
    } else top.last = undefined;
    pending = null;
    pendingKey = key;
  }
}

/** Kommentarene på feltene i alle `interface`-ene i en fil (reserve når feltet ikke har sin egen). */
export function interfaceDocs(s: string, into: Record<string, string> = {}): Record<string, string> {
  for (const m of s.matchAll(/interface\s+\w+[^{]*\{([\s\S]*?)\n\}/g)) {
    let pending = '';
    let comment: string[] | null = null;
    let last = '';
    for (const raw of m[1]!.split('\n')) {
      const l = raw.trim();
      if (comment) {
        comment.push(l);
        if (l.endsWith('*/')) {
          pending = cleanComment(comment.join('\n'));
          comment = null;
        }
        continue;
      }
      if (l.startsWith('/*')) {
        if (l.endsWith('*/')) pending = cleanComment(l);
        else comment = [l];
        continue;
      }
      const f = /^(\w+)\??\s*:/.exec(l);
      if (!f) {
        pending = last = '';
        continue;
      }
      // Felt rett under et felt med kommentar deler forklaringen
      const doc = pending || (sharable(last) ? last : '');
      if (doc) into[f[1]!] ??= doc;
      last = doc;
      pending = '';
    }
  }
  return into;
}

/** Finner alle `tune('fane', 'ID', …)` i filene og kommentarene til tallene deres. */
export function extractDocs(files: Record<string, string>): Record<string, GroupDoc> {
  const out: Record<string, GroupDoc> = {};
  const fallback: Record<string, string> = {};
  for (const s of Object.values(files)) interfaceDocs(s, fallback);
  for (const [file, s] of Object.entries(files)) {
    for (const m of s.matchAll(/tune\(\s*'(\w+)',\s*'(\w+)',\s*/g)) {
      const id = m[2]!;
      const at = m.index + m[0].length;
      // Kommentaren over «export const ID»
      const decl = s.lastIndexOf('export const', m.index);
      const before = s.slice(0, decl).trimEnd();
      let doc = '';
      if (before.endsWith('*/')) doc = cleanComment(before.slice(before.lastIndexOf('/**')));
      const fields = s[at] === '{' || s[at] === '[' ? readLiteral(s, at) : {};
      out[id] = { file, line: lineOf(s, decl), doc, fields };
    }
  }
  // Reserve: forklaringene fra interfacene (f.eks. Explosion.damage)
  out[FALLBACK] = { file: '', line: 0, doc: '', fields: Object.fromEntries(Object.entries(fallback).map(([k, v]) => [k, { doc: v }])) };
  return out;
}

/** Nøkkelen der reserve-forklaringene fra interfacene ligger. */
export const FALLBACK = '__interfaces';

/** Forklaringen til ett felt: egen kommentar, ellers fra interfacet. */
export function fieldDoc(docs: Record<string, GroupDoc>, id: string, path: string): FieldDoc | undefined {
  const own = docs[id]?.fields[path];
  if (own) return own;
  const key = path.split('.').pop()!;
  return docs[FALLBACK]?.fields[key];
}
