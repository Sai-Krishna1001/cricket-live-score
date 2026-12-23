export type Lang = 'en' | 'te';

export type MatchStatus = 'upcoming' | 'live' | 'innings_break' | 'completed' | 'abandoned' | 'no_result';

export type BallKind = 'run' | 'wide' | 'noball' | 'bye' | 'legbye' | 'wicket';

export type WicketKind =
  | 'out'
  | 'bowled'
  | 'caught'
  | 'run_out'
  | 'lbw'
  | 'stumped'
  | 'hit_wicket'
  | 'retired_hurt'
  | 'retired_out';

export type ResultKind = 'win' | 'tie' | 'no_result' | 'abandoned' | 'walkover';

export interface Team {
  id: string;
  name: string;
  shortName: string;
  color?: string;
}

export interface Player {
  id: string;
  teamId: string;
  name: string;
}

export interface Tournament {
  id: string;
  slug?: string;
  nameEn: string;
  nameTe: string;
  village: string;
  startDate: string;
  endDate: string;
  oversPerMatch: number;
  pointsWin: number;
  pointsTie: number;
  pointsLoss: number;
  adminPin?: string;
  kind?: 'tournament' | 'match';
  ownerUid?: string;
  ownerEmail?: string;
  createdAt?: string;
}

export interface Match {
  id: string;
  matchNumber: number;
  teamAId: string;
  teamBId: string;
  oversLimit: number;
  scheduledAt: string;
  status: MatchStatus;
  tossWinnerTeamId?: string;
  tossDecision?: 'bat' | 'bowl';
  battingTeamId?: string;
  bowlingTeamId?: string;
  scorerPin: string;
  venue: string;
}

export interface BatterStats {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out?: string;
}

export interface BowlerStats {
  playerId: string;
  name: string;
  overs: number;
  balls: number;
  maidens: number;
  runs: number;
  wickets: number;
}

export interface MatchResult {
  kind: ResultKind;
  winnerTeamId?: string;
  marginRuns?: number;
  marginWickets?: number;
  note?: string;
  declaredAt?: string;
}

export interface MatchRevision {
  oversLimit?: number;
  target?: number;
  note: string;
  revisedAt: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  kind: 'manual_result' | 'revision' | 'correction' | 'score';
  note: string;
  detail?: string;
}

export interface WicketInfo {
  isWicket: boolean;
  kind: WicketKind;
  outPlayerId?: string;
  outName?: string;
  newPlayerId?: string;
  newName?: string;
}

export interface BallEvent {
  id: string;
  matchId: string;
  innings: 1 | 2;
  seq: number;
  type: BallKind;
  runsBat: number;
  runsExtra: number;
  totalRuns: number;
  legalBall: boolean;
  label: string;
  wicket?: WicketInfo;
  strikerId?: string;
  nonStrikerId?: string;
  bowlerId?: string;
  timestamp: string;
}

export interface MatchState {
  matchId: string;
  status: MatchStatus;
  innings: 1 | 2;
  battingTeamId: string;
  bowlingTeamId: string;
  score: number;
  wickets: number;
  oversCompleted: number;
  ballsInOver: number; // legal balls in current over
  striker?: BatterStats;
  nonStriker?: BatterStats;
  bowler?: BowlerStats;
  currentOverBalls: string[];
  extras: { wides: number; noballs: number; byes: number; legbyes: number; total: number };
  target?: number;
  firstInningsScore?: number;
  battingCard: BatterStats[];
  bowlingCard: BowlerStats[];
  resultTextEn?: string;
  resultTextTe?: string;
  result?: MatchResult;
  revision?: MatchRevision;
  auditLog?: AuditEntry[];
  ballEvents?: BallEvent[];
  overRunsConceded?: number;
  previousBowlerId?: string;
  needsBowler?: boolean;
  lastBallLabel?: string;
  lastUpdatedAt: string;
}

export interface PointsRow {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  runsFor: number;
  oversFaced: number;
  runsAgainst: number;
  oversBowled: number;
  nrr: number;
  points: number;
}
