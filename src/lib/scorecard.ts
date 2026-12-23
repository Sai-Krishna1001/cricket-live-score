import type { BatterStats, BowlerStats, MatchState } from './types';

type Keyed = { playerId?: string; name?: string };
const samePlayer = (a: Keyed, b: Keyed) =>
  Boolean(a.playerId && a.playerId === b.playerId) || Boolean(a.name && a.name === b.name);

/** Scorecard rows with live crease figures authoritative over any stored/stale card row. */
export function displayBattingCard(state: MatchState): BatterStats[] {
  const live = [state.striker, state.nonStriker].filter((p): p is BatterStats => Boolean(p));
  const rows: BatterStats[] = [];
  for (const raw of [...live, ...(state.battingCard ?? [])]) {
    const isAtCrease = live.some(p => samePlayer(p, raw));
    const row: BatterStats = { ...raw };
    if (isAtCrease) {
      const current = live.find(p => samePlayer(p, raw))!;
      Object.assign(row, current);
      delete row.out;
    }
    // Never show the same batter twice and never mark a batter at the crease as out.
    const i = rows.findIndex(r => samePlayer(r, row));
    if (i >= 0) rows[i] = { ...rows[i], ...row };
    else rows.push(row);
  }
  return rows;
}

export function displayBowlingCard(state: MatchState): BowlerStats[] {
  const rows: BowlerStats[] = [];
  for (const raw of [state.bowler, ...(state.bowlingCard ?? [])].filter((p): p is BowlerStats => Boolean(p))) {
    const i = rows.findIndex(r => samePlayer(r, raw));
    if (i >= 0) rows[i] = { ...rows[i], ...raw, ...(state.bowler && samePlayer(state.bowler, raw) ? state.bowler : {}) };
    else rows.push({ ...raw });
  }
  return rows;
}
