import { describe, expect, it } from 'vitest';
import { MAP_COUNT, MAPS, mapOpen, mapSlots, pickMap, roman, unlockedCount } from './maps';
import { awardRun, clearMap, newMeta, sanitizeMeta } from './meta';
import { BOSSES } from './bossMath';

describe('veien gjennom eventyret', () => {
  it('en ny spiller har Skogen åpen, neste kart som spørsmålstegn og resten langt framme', () => {
    const slots = mapSlots([]);
    expect(slots).toHaveLength(MAP_COUNT);
    expect(slots[0]).toMatchObject({ state: 'open', cleared: false });
    expect(slots[0]!.map?.id).toBe('forest');
    expect(slots[1]).toMatchObject({ state: 'next', map: null });
    expect(slots.slice(2).every((s) => s.state === 'far' && s.map === null)).toBe(true);
    expect(unlockedCount([])).toBe(1);
  });

  it('når den siste sjefen er slått, åpnes veien til neste rute', () => {
    const slots = mapSlots(['forest']);
    expect(slots[0]).toMatchObject({ state: 'open', cleared: true });
    // Kart nummer to er ikke laget ennå: veien er åpen, men ruta kan ikke spilles
    expect(slots[1]!.state).toBe(MAPS[1] ? 'open' : 'soon');
    expect(unlockedCount(['forest'])).toBe(2);
    expect(slots.filter((s) => s.state === 'next')).toHaveLength(MAPS[1] ? 1 : 0);
  });

  it('bare åpne kart kan velges, og et ugyldig valg faller tilbake til det siste åpne', () => {
    expect(mapOpen([], 'forest')).toBe(true);
    expect(pickMap([], 'forest')).toBe('forest');
    expect(pickMap([], 'desert')).toBe('forest');
    expect(pickMap(['forest'], undefined)).toBe('forest');
  });

  it('rutene nummereres med romertall', () => {
    expect([0, 3, 8, 9].map(roman)).toEqual(['I', 'IV', 'IX', 'X']);
  });
});

describe('opplåste kart lagres i det permanente', () => {
  const final = BOSSES.findIndex((b) => b.final);

  it('clearMap gir true bare første gang', () => {
    const m = newMeta();
    expect(m.mapsCleared).toEqual([]);
    expect(clearMap(m, 'forest')).toBe(true);
    expect(clearMap(m, 'forest')).toBe(false);
    expect(m.mapsCleared).toEqual(['forest']);
  });

  it('overlever lagring og lasting, og ukjente kart lukes ut', () => {
    const m = newMeta();
    clearMap(m, 'forest');
    expect(sanitizeMeta(JSON.parse(JSON.stringify(m))).mapsCleared).toEqual(['forest']);
    expect(sanitizeMeta({ ...newMeta(), mapsCleared: ['moon', 7, 'forest', 'forest'] }).mapsCleared).toEqual(['forest']);
    expect(sanitizeMeta({ ...newMeta(), mapsCleared: 'forest' }).mapsCleared).toEqual([]);
  });

  it('gamle lagringer der den siste skogsbossen er slått, får Skogen som slått', () => {
    const old = newMeta();
    awardRun(old, 0, [final]);
    const raw = JSON.parse(JSON.stringify(old)) as Record<string, unknown>;
    delete raw.mapsCleared;
    expect(sanitizeMeta(raw).mapsCleared).toEqual(['forest']);
    // Å slå de første sjefene er ikke nok
    const early = newMeta();
    awardRun(early, 0, [0, 1]);
    expect(sanitizeMeta(JSON.parse(JSON.stringify(early))).mapsCleared).toEqual([]);
  });
});
