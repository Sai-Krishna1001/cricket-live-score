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

export function calcPoints(matches: Match[], states: Record<string, MatchState>, teams: Team[], tournament: Tournament): PointsRow[] {
  const rows: Record<string, PointsRow> = {};
  for (const t of teams) {
    rows[t.id] = { teamId: t.id, played: 0, won: 0, lost: 0, tied: 0, noResult: 0, runsFor: 0, oversFaced: 0, runsAgainst: 0, oversBowled: 0, nrr: 0, points: 0 };
  }
  for (const m of matches) {
    if (m.status !== 'completed') continue;
    const s = states[m.id];
    if (!s || s.firstInningsScore == null) {
      // try to infer from result only; skip NRR if no details
      continue;
    }
    const a = rows[m.teamAId]; const b = rows[m.teamBId];
    if (!a || !b) continue;
    a.played++; b.played++;
    // determine innings scores
    const firstBat = s.innings === 2 ? (s.battingTeamId === m.teamAId ? m.teamBId : m.teamAId) : s.battingTeamId;
    const secondBat = s.innings === 2 ? s.battingTeamId : (s.battingTeamId === m.teamAId ? m.teamBId : m.teamAId);
    const firstScore = s.firstInningsScore;
    const secondScore = s.innings === 2 ? s.score : 0;
    const firstWickets = s.innings === 2 ? 10 : s.wickets; // unknown; approximate
    const secondWickets = s.innings === 2 ? s.wickets : 0;
    const limitBalls = m.oversLimit * 6;
    // overs faced: if all out assume full overs for NRR
    const firstBallsFaced = (s.innings === 2 ? limitBalls : oversToBalls(s.oversCompleted, s.ballsInOver)); // if second innings happened, first was completed
    const firstAllOut = s.innings === 2 ? false : s.wickets >= 10; // rough
    const firstOversNrr = (firstAllOut ? limitBalls : Math.min(firstBallsFaced || limitBalls, limitBalls)) / 6;
    const secondBallsFaced = s.innings === 2 ? oversToBalls(s.oversCompleted, s.ballsInOver) : 0;
    const secondAllOut = s.innings === 2 ? s.wickets >= 10 : false;
    const secondOversNrr = s.innings === 2 ? ((secondAllOut || (secondScore >= firstScore + 1) ? Math.min(secondBallsFaced, limitBalls) : limitBalls) / 6) : 0;

    const rowFirst = rows[firstBat];
    const rowSecond = rows[secondBat];
    if (rowFirst) { rowFirst.runsFor += firstScore; rowFirst.oversFaced += firstOversNrr || m.oversLimit; rowFirst.runsAgainst += secondScore; rowFirst.oversBowled += (s.innings === 2 ? (secondOversNrr || (secondBallsFaced/6)) : 0); }
    if (rowSecond && s.innings === 2) { rowSecond.runsFor += secondScore; rowSecond.oversFaced += (secondOversNrr || (secondBallsFaced/6)); rowSecond.runsAgainst += firstScore; rowSecond.oversBowled += firstOversNrr || m.oversLimit; }

    // result
    if (s.innings === 2) {
      if (secondScore > firstScore) { rowSecond!.won++; rowSecond!.points += tournament.pointsWin; rowFirst!.lost++; rowFirst!.points += tournament.pointsLoss; }
      else if (secondScore < firstScore) { rowFirst!.won++; rowFirst!.points += tournament.pointsWin; rowSecond!.lost++; rowSecond!.points += tournament.pointsLoss; }
      else { rowFirst!.tied++; rowSecond!.tied++; rowFirst!.points += tournament.pointsTie; rowSecond!.points += tournament.pointsTie; }
    } else {
      // only one innings recorded as completed
      if (firstScore > secondScore) { rowFirst!.won++; rowFirst!.points += tournament.pointsWin; rowSecond!.lost++; rowSecond!.points += tournament.pointsLoss; }
    }
    void firstWickets; void secondWickets;
  }
  for (const r of Object.values(rows)) {
    const rf = r.oversFaced > 0 ? r.runsFor / r.oversFaced : 0;
    const ra = r.oversBowled > 0 ? r.runsAgainst / r.oversBowled : 0;
    r.nrr = +(rf - ra).toFixed(3);
  }
  return Object.values(rows).sort((x, y) => y.points - x.points || y.nrr - x.nrr);
}

export function makeResultText(state: MatchState, match: Match, battingName: string, bowlingName: string, lang: 'en' | 'te') {
  // called when match ends
  if (state.innings === 1) {
    const en = `${battingName} scored ${state.score}/${state.wickets} (${formatOvers(state.oversCompleted, state.ballsInOver, match.oversLimit)}).`;
    const te = `${battingName} ${state.score}/${state.wickets} (${formatOvers(state.oversCompleted, state.ballsInOver, match.oversLimit)}) చేసింది.`;
    return lang === 'te' ? te : en;
  }
  const target = state.target ?? (state.firstInningsScore ?? 0) + 1;
  const first = state.firstInningsScore ?? 0;
  if (state.score >= target) {
    const wkts = 10 - state.wickets;
    return lang === 'te' ? `${battingName} ${wkts} వికెట్లతో గెలిచింది` : `${battingName} won by ${wkts} wickets`;
  }
  if (state.score === first) {
    return lang === 'te' ? `మ్యాచ్ టై అయింది` : `Match tied`;
  }
  const runs = first - state.score;
  return lang === 'te' ? `${bowlingName} ${runs} పరుగులతో గెలిచింది` : `${bowlingName} won by ${runs} runs`;
}
