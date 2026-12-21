import type { Match, MatchState, PointsRow, Team, Tournament } from './types';

export function oversToBalls(overs: number, balls: number) {
  return overs * 6 + balls;
}
export function ballsToOvers(totalBalls: number) {
  return { overs: Math.floor(totalBalls / 6), balls: totalBalls % 6 };
}
export function oversFloat(overs: number, balls: number) {
  return overs + balls / 6;
}
export function formatOvers(overs: number, balls: number, limit?: number) {
  return `${overs}.${balls}${limit ? `/${limit}` : ''}`;
}
export function crr(runs: number, overs: number, balls: number) {
  const o = oversFloat(overs, balls);
  return o > 0 ? runs / o : 0;
}

function otherTeam(match: Match, teamId: string) {
  return teamId === match.teamAId ? match.teamBId : match.teamAId;
}

function oversLimit(match: Match, state?: MatchState) {
  return state?.revision?.oversLimit ?? match.oversLimit;
}

export function calcPoints(matches: Match[], states: Record<string, MatchState>, teams: Team[], tournament: Tournament): PointsRow[] {
  const rows: Record<string, PointsRow> = {};
  for (const t of teams) {
    rows[t.id] = {
      teamId: t.id, played: 0, won: 0, lost: 0, tied: 0, noResult: 0,
      runsFor: 0, oversFaced: 0, runsAgainst: 0, oversBowled: 0, nrr: 0, points: 0,
    };
  }

  for (const m of matches) {
    if (!['completed', 'abandoned', 'no_result'].includes(m.status)) continue;
    const s = states[m.id];
    const a = rows[m.teamAId];
    const b = rows[m.teamBId];
    if (!a || !b) continue;
    a.played++; b.played++;

    const explicit = s?.result;
    if (m.status === 'abandoned' || m.status === 'no_result' || explicit?.kind === 'abandoned' || explicit?.kind === 'no_result') {
      a.noResult++; b.noResult++;
      a.points += tournament.pointsTie;
      b.points += tournament.pointsTie;
      continue;
    }

    if (explicit?.kind === 'walkover') {
      const winnerId = explicit.winnerTeamId;
      if (!winnerId) continue;
      const winner = rows[winnerId];
      const loser = rows[otherTeam(m, winnerId)];
      if (!winner || !loser) continue;
      winner.won++; winner.points += tournament.pointsWin;
      loser.lost++; loser.points += tournament.pointsLoss;
      // Walkover NRR stays neutral by design.
      continue;
    }

    let winnerId: string | undefined;
    let tied = false;
    if (explicit?.kind === 'win') {
      winnerId = explicit.winnerTeamId;
    } else if (explicit?.kind === 'tie') {
      tied = true;
    } else if (s?.innings === 2 && s.firstInningsScore != null) {
      const target = s.target ?? s.firstInningsScore + 1;
      if (s.score >= target) winnerId = s.battingTeamId;
      else if (s.score === target - 1) tied = true;
      else winnerId = otherTeam(m, s.battingTeamId);
    } else {
      // A completed first-innings-only score never awards a win by itself.
      a.noResult++; b.noResult++;
      a.points += tournament.pointsTie;
      b.points += tournament.pointsTie;
      continue;
    }

    if (tied) {
      a.tied++; b.tied++;
      a.points += tournament.pointsTie;
      b.points += tournament.pointsTie;
    } else if (winnerId) {
      const winner = rows[winnerId];
      const loser = rows[otherTeam(m, winnerId)];
      if (!winner || !loser) continue;
      winner.won++; winner.points += tournament.pointsWin;
      loser.lost++; loser.points += tournament.pointsLoss;
    }

    if (!s || s.innings !== 2 || s.firstInningsScore == null) continue;

    const quotaBalls = oversLimit(m, s) * 6;
    const firstBat = otherTeam(m, s.battingTeamId);
    const secondBat = s.battingTeamId;
    const firstScore = s.firstInningsScore;
    const secondScore = s.score;
    const firstBalls = Math.min(oversToBalls(s.oversCompleted, s.ballsInOver), quotaBalls);
    const secondBalls = Math.min(oversToBalls(s.oversCompleted, s.ballsInOver), quotaBalls);
    const firstOvers = (quotaBalls / 6) || (firstBalls / 6);
    const secondOvers = winnerId === secondBat ? Math.max(secondBalls, 1) / 6 : quotaBalls / 6;
    if (secondOvers <= 0) continue;

    const rowFirst = rows[firstBat];
    const rowSecond = rows[secondBat];
    if (!rowFirst || !rowSecond) continue;
    rowFirst.runsFor += firstScore;
    rowFirst.oversFaced += firstOvers;
    rowFirst.runsAgainst += secondScore;
    rowFirst.oversBowled += secondOvers;
    rowSecond.runsFor += secondScore;
    rowSecond.oversFaced += secondOvers;
    rowSecond.runsAgainst += firstScore;
    rowSecond.oversBowled += firstOvers;
  }

  for (const r of Object.values(rows)) {
    const rf = r.oversFaced > 0 ? r.runsFor / r.oversFaced : 0;
    const ra = r.oversBowled > 0 ? r.runsAgainst / r.oversBowled : 0;
    r.nrr = +(rf - ra).toFixed(3);
  }
  return Object.values(rows).sort((x, y) => y.points - x.points || y.nrr - x.nrr || y.won - x.won);
}

export function makeResultText(state: MatchState, match: Match, battingName: string, bowlingName: string, lang: 'en' | 'te') {
  void match;
  const result = state.result;
  if (result?.kind === 'no_result') return lang === 'te' ? 'ఫలితం లేదు' : 'No result';
  if (result?.kind === 'abandoned') return lang === 'te' ? 'మ్యాచ్ రద్దైంది' : 'Match abandoned';
  if (result?.kind === 'tie') return lang === 'te' ? 'మ్యాచ్ టై అయింది' : 'Match tied';
  if (result?.kind === 'walkover') {
    return lang === 'te' ? `${battingName} వాక్ఓవర్‍లో గెలిచింది` : `${battingName} won by walkover`;
  }
  if (result?.kind === 'win' && result.winnerTeamId) {
    const name = result.winnerTeamId === state.battingTeamId ? battingName : bowlingName;
    if (result.marginWickets != null) {
      return lang === 'te' ? `${name} ${result.marginWickets} వికెట్లతో గెలిచింది` : `${name} won by ${result.marginWickets} wickets`;
    }
    return lang === 'te' ? `${name} ${result.marginRuns ?? 0} పరుగులతో గెలిచింది` : `${name} won by ${result.marginRuns ?? 0} runs`;
  }
  if (state.innings === 1) {
    return lang === 'te'
      ? `${battingName} ${state.score}/${state.wickets} చేసింది.`
      : `${battingName} scored ${state.score}/${state.wickets}.`;
  }
  const target = state.target ?? (state.firstInningsScore ?? 0) + 1;
  if (state.score >= target) {
    const wkts = Math.max(0, 10 - state.wickets);
    return lang === 'te' ? `${battingName} ${wkts} వికెట్లతో గెలిచింది` : `${battingName} won by ${wkts} wickets`;
  }
  if (state.score === target - 1) return lang === 'te' ? 'మ్యాచ్ టై అయింది' : 'Match tied';
  return lang === 'te'
    ? `${bowlingName} ${target - 1 - state.score} పరుగులతో గెలిచింది`
    : `${bowlingName} won by ${target - 1 - state.score} runs`;
}
