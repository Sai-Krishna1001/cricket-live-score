import type { Match, MatchState, Player, PointsRow, Team, Tournament } from './types';

export type MatchSummary = {
  battingTeamId: string;
  score: number;
  wickets: number;
  overs: number;
  balls: number;
  target?: number;
  innings?: 1 | 2;
  firstInningsScore?: number;
  result?: MatchState['result'];
  revision?: MatchState['revision'];
  resultTextEn?: string;
  resultTextTe?: string;
};

export type MetaDoc = {
  tournament: Tournament;
  teams: Team[];
  players: Player[];
  matches: Match[];
  points: PointsRow[];
  results: Record<string, MatchSummary>;
  live?: { matchId: string; state: MatchState } | null;
  states?: Record<string, MatchState>; // legacy single-document format
  updatedAt?: unknown;
};

// Build a complete, render-safe display state from the small public results summary.
// Full ball-by-ball data arrives later from tournaments/{slug}/states/{matchId}.
export function emptyDisplayState(r: MatchSummary, matchId: string): MatchState {
  return {
    matchId,
    status: 'completed',
    innings: r.innings ?? 1,
    battingTeamId: r.battingTeamId || '',
    bowlingTeamId: '',
    score: r.score ?? 0,
    wickets: r.wickets ?? 0,
    oversCompleted: r.overs ?? 0,
    ballsInOver: r.balls ?? 0,
    currentOverBalls: [],
    extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 },
    battingCard: [],
    bowlingCard: [],
    target: r.target,
    firstInningsScore: r.firstInningsScore,
    result: r.result,
    revision: r.revision,
    resultTextEn: r.resultTextEn,
    resultTextTe: r.resultTextTe,
    lastUpdatedAt: new Date(0).toISOString(),
  };
}

export function statesFromMeta(meta: MetaDoc | null): Record<string, MatchState> {
  const out: Record<string, MatchState> = {};
  if (!meta) return out;
  if (meta.states) Object.assign(out, meta.states);
  if (meta.live?.state) out[meta.live.matchId] = meta.live.state;
  for (const [id, r] of Object.entries(meta.results || {})) {
    out[id] = emptyDisplayState(r, id);
  }
  return out;
}
