import { afterEach, describe, expect, it } from 'vitest';
import { load, save } from './storage';

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

describe('storage', () => {
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('gir standardverdier uten localStorage', () => {
    expect(load('x', { a: 1 })).toEqual({ a: 1 });
    expect(() => save('x', { a: 2 })).not.toThrow();
  });

  it('lagrer og leser tilbake', () => {
    (globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();
    save('profil', { gender: 'girl', weapon: 'wand' });
    expect(load('profil', { gender: 'boy', weapon: 'staff' })).toEqual({ gender: 'girl', weapon: 'wand' });
  });

  it('ignorerer ødelagte eller feil typer', () => {
    const mem = new MemoryStorage();
    (globalThis as { localStorage?: unknown }).localStorage = mem;
    mem.setItem('project-wizard:a', '{ikke json');
    expect(load('a', { v: 1 })).toEqual({ v: 1 });
    mem.setItem('project-wizard:b', JSON.stringify({ v: 'tekst', ekstra: true }));
    expect(load('b', { v: 1 })).toEqual({ v: 1 });
  });

  it('tåler at localStorage kaster feil', () => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem() {
        throw new Error('blokkert');
      },
      setItem() {
        throw new Error('blokkert');
      },
    };
    expect(load('a', { v: 1 })).toEqual({ v: 1 });
    expect(() => save('a', { v: 2 })).not.toThrow();
  });
});
