/**
 * Dine beste resultater i overlevelses-modus. Lagres i nettleseren.
 */
export interface Records {
  /** Lengst tid holdt ut (s). */
  bestTime: number;
  mostKills: number;
  bestLevel: number;
  /** Hvor mange ganger du har slått den siste sjefen. */
  wins: number;
  /** Raskeste seier (s), 0 = ingen ennå. */
  fastestWin: number;
  runs: number;
}

export const NO_RECORDS: Records = { bestTime: 0, mostKills: 0, bestLevel: 0, wins: 0, fastestWin: 0, runs: 0 };

export interface RunResult {
  won: boolean;
  time: number;
  kills: number;
  level: number;
}

export interface RecordNews {
  time: boolean;
  kills: boolean;
  level: boolean;
  win: boolean;
}

/** Nye rekorder etter en runde, og hva som var nytt. */
export function updateRecords(old: Records, r: RunResult): { records: Records; news: RecordNews } {
  const records = { ...old, runs: old.runs + 1 };
  const runs = old.runs > 0;
  const news: RecordNews = {
    time: runs && r.time > old.bestTime,
    kills: runs && r.kills > old.mostKills,
    level: runs && r.level > old.bestLevel,
    win: false,
  };
  records.bestTime = Math.max(old.bestTime, r.time);
  records.mostKills = Math.max(old.mostKills, r.kills);
  records.bestLevel = Math.max(old.bestLevel, r.level);
  if (r.won) {
    records.wins = old.wins + 1;
    news.win = old.fastestWin === 0 || r.time < old.fastestWin;
    records.fastestWin = old.fastestWin === 0 ? r.time : Math.min(old.fastestWin, r.time);
  }
  return { records, news };
}
