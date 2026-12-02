import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cleanComment, extractDocs, fieldDoc } from './docs';
import { applyOverrides, unusedOverrides } from './tune';

function sources(dir: string, out: Record<string, string> = {}): Record<string, string> {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (p.endsWith('.ts') && !p.endsWith('.test.ts')) out['/' + p.replace(/\\/g, '/')] = readFileSync(p, 'utf8');
  }
  return out;
}

describe('balansefila', () => {
  it('legger bare tall oppå koden, og bare der koden har tallet', () => {
    const base = { a: 1, b: { c: 2, color: 0xff0000 }, list: [{ hp: 5 }, { hp: 6 }], name: 'x' };
    applyOverrides(base, { a: 3, b: { c: 'nei', color: 1 }, list: { 1: { hp: 9 } }, name: 4, gone: 7 });
    expect(base).toEqual({ a: 3, b: { c: 2, color: 0xff0000 }, list: [{ hp: 5 }, { hp: 9 }], name: 'x' });
    expect(applyOverrides(15, 20)).toBe(20);
    expect(applyOverrides(15, Number.NaN)).toBe(15);
  });

  it('finner endringer som ikke lenger passer koden', () => {
    expect(unusedOverrides({ a: 1, b: { c: 2 } }, { a: 2, b: { c: 3, d: 1 }, e: 1 })).toEqual(['b.d', 'e']);
  });
});

describe('forklaringene i editoren', () => {
  const docs = extractDocs(sources('src'));

  it('rydder kommentarer', () => {
    expect(cleanComment('/**\n   * Hei\n   * du\n   */')).toBe('Hei du');
    expect(cleanComment('// Kraft')).toBe('Kraft');
  });

  it('finner alle tallgruppene og kommentarene deres', () => {
    for (const id of ['KING', 'SWARM', 'SURVIVAL', 'BOSSES', 'TALENT_FX', 'MAX_LEVEL', 'HEART', 'FORCE_EXPLOSION']) expect(docs[id], id).toBeDefined();
    expect(docs.KING!.fields.ringSpeed!.doc).toMatch(/Sjokkbølgen/);
    expect(docs.KING!.fields.ringMax!.shared).toBe(true);
    expect(docs.HEART!.fields['chance']!.doc).toMatch(/Sjansen/);
    expect(docs.MAX_LEVEL!.doc).toMatch(/nivå/);
    expect(docs.SURVIVAL!.file).toBe('/src/enemies/swarmMath.ts');
  });

  it('bruker kommentaren i interfacet når feltet ikke har sin egen', () => {
    expect(fieldDoc(docs, 'FIRE_EXPLOSION', 'selfDamage')?.doc).toMatch(/magikeren/);
    expect(fieldDoc(docs, 'BOSSES', '0.at')?.doc).toMatch(/Sekunder/);
    expect(fieldDoc(docs, 'SWARM', 'beetle.hitEvery')?.doc).toMatch(/bitt/);
    expect(fieldDoc(docs, 'WAVES', '3.rate')?.doc).toMatch(/per sekund/);
    expect(fieldDoc(docs, 'WAVES', '0.beetle')?.doc).toMatch(/biller/);
  });
});
