import { describe, expect, it } from 'vitest';
import { NO_RECORDS, updateRecords } from './records';

describe('rekorder', () => {
  it('første runde setter rekordene, men kalles ikke ny rekord', () => {
    const { records, news } = updateRecords(NO_RECORDS, { won: false, time: 120, kills: 300, level: 8 });
    expect(records).toMatchObject({ bestTime: 120, mostKills: 300, bestLevel: 8, runs: 1, wins: 0 });
    expect(news.time).toBe(false);
  });

  it('melder nye rekorder og holder på de gamle', () => {
    const a = updateRecords(NO_RECORDS, { won: false, time: 120, kills: 300, level: 8 }).records;
    const { records, news } = updateRecords(a, { won: false, time: 200, kills: 100, level: 9 });
    expect(news).toMatchObject({ time: true, kills: false, level: true });
    expect(records.mostKills).toBe(300);
    expect(records.bestTime).toBe(200);
  });

  it('teller seire og husker den raskeste', () => {
    let r = updateRecords(NO_RECORDS, { won: true, time: 1300, kills: 5000, level: 40 });
    expect(r.records.wins).toBe(1);
    expect(r.news.win).toBe(true);
    r = updateRecords(r.records, { won: true, time: 1250, kills: 5000, level: 40 });
    expect(r.records.fastestWin).toBe(1250);
    expect(r.records.wins).toBe(2);
  });
});
