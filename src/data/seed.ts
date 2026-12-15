import type { Match, MatchState, Player, PointsRow, Team, Tournament } from '../lib/types';

export const tournament: Tournament = {
  id: 't1',
  nameEn: 'Pongal Cup 2026',
  nameTe: 'పొంగల్ కప్ 2026',
  village: 'Our Village',
  startDate: '2026-01-14',
  endDate: '2026-01-16',
  oversPerMatch: 10,
  pointsWin: 2,
  pointsTie: 1,
  pointsLoss: 0,
};

export const teams: Team[] = [
  { id: 'team-a', name: 'Lakshmi Warriors', shortName: 'LW', color: '#1F7A4A' },
  { id: 'team-b', name: 'Suryodaya Kings', shortName: 'SK', color: '#F4A300' },
  { id: 'team-c', name: 'Nandi Chargers', shortName: 'NC', color: '#2E6FB3' },
  { id: 'team-d', name: 'Kaveri Titans', shortName: 'KT', color: '#D83A3A' },
];

export const players: Player[] = [
  { id: 'p1', teamId: 'team-a', name: 'Ravi' },
  { id: 'p2', teamId: 'team-a', name: 'Kumar' },
  { id: 'p3', teamId: 'team-a', name: 'Siva' },
  { id: 'p4', teamId: 'team-b', name: 'Suresh' },
  { id: 'p5', teamId: 'team-b', name: 'Anil' },
  { id: 'p6', teamId: 'team-b', name: 'Venkat' },
  { id: 'p7', teamId: 'team-c', name: 'Prasad' },
  { id: 'p8', teamId: 'team-d', name: 'Mahesh' },
];

export const matches: Match[] = [
  { id: 'm1', matchNumber: 1, teamAId: 'team-a', teamBId: 'team-b', oversLimit: 10, scheduledAt: '2026-01-14T09:00:00+05:30', status: 'live', battingTeamId: 'team-a', bowlingTeamId: 'team-b', scorerPin: '1234', venue: 'Ground 1', tossWinnerTeamId: 'team-a', tossDecision: 'bat' },
  { id: 'm2', matchNumber: 2, teamAId: 'team-c', teamBId: 'team-d', oversLimit: 10, scheduledAt: '2026-01-14T13:00:00+05:30', status: 'upcoming', scorerPin: '1234', venue: 'Ground 1' },
  { id: 'm3', matchNumber: 3, teamAId: 'team-a', teamBId: 'team-c', oversLimit: 10, scheduledAt: '2026-01-15T09:00:00+05:30', status: 'completed', scorerPin: '1234', venue: 'Ground 1', tossWinnerTeamId: 'team-a', tossDecision: 'bat', battingTeamId: 'team-c', bowlingTeamId: 'team-a' },
];

export const matchStates: Record<string, MatchState> = {
  m1: {
    matchId: 'm1', status: 'live', innings: 1, battingTeamId: 'team-a', bowlingTeamId: 'team-b',
    score: 86, wickets: 2, oversCompleted: 9, ballsInOver: 3,
    striker: { playerId: 'p1', name: 'Ravi', runs: 24, balls: 18, fours: 2, sixes: 1 },
    nonStriker: { playerId: 'p2', name: 'Kumar', runs: 12, balls: 10, fours: 1, sixes: 0 },
    bowler: { playerId: 'p4', name: 'Suresh', overs: 3, balls: 3, maidens: 0, runs: 28, wickets: 1 },
    currentOverBalls: ['1', '4', 'W', '0', '2', '1'],
    extras: { wides: 3, noballs: 1, byes: 1, legbyes: 0, total: 5 },
    battingCard: [
      { playerId: 'p1', name: 'Ravi', runs: 24, balls: 18, fours: 2, sixes: 1 },
      { playerId: 'p2', name: 'Kumar', runs: 12, balls: 10, fours: 1, sixes: 0 },
      { playerId: 'p3', name: 'Siva', runs: 45, balls: 28, fours: 5, sixes: 2, out: 'b Suresh' },
    ],
    bowlingCard: [
      { playerId: 'p4', name: 'Suresh', overs: 3, balls: 3, maidens: 0, runs: 28, wickets: 1 },
      { playerId: 'p5', name: 'Anil', overs: 3, balls: 0, maidens: 0, runs: 30, wickets: 1 },
      { playerId: 'p6', name: 'Venkat', overs: 3, balls: 0, maidens: 0, runs: 28, wickets: 0 },
    ],
    lastBallLabel: '1 run',
    lastUpdatedAt: new Date().toISOString(),
  },
  m3: {
    matchId: 'm3', status: 'completed', innings: 2, battingTeamId: 'team-c', bowlingTeamId: 'team-a',
    score: 118, wickets: 9, oversCompleted: 10, ballsInOver: 0,
    currentOverBalls: ['1', 'W', '0', '2', '1', '0'],
    extras: { wides: 4, noballs: 0, byes: 2, legbyes: 0, total: 6 },
    target: 122, firstInningsScore: 121,
    battingCard: [],
    bowlingCard: [],
    resultTextEn: 'Lakshmi Warriors won by 3 runs',
    resultTextTe: 'లక్ష్మి వారియర్స్ 3 పరుగులతో గెలిచింది',
    lastBallLabel: 'Match ended',
    lastUpdatedAt: '2026-01-15T11:30:00+05:30',
  },
};

export const pointsTable: PointsRow[] = [
  { teamId: 'team-a', played: 1, won: 1, lost: 0, tied: 0, noResult: 0, runsFor: 121, oversFaced: 10, runsAgainst: 118, oversBowled: 10, nrr: 0.3, points: 2 },
  { teamId: 'team-c', played: 1, won: 0, lost: 1, tied: 0, noResult: 0, runsFor: 118, oversFaced: 10, runsAgainst: 121, oversBowled: 10, nrr: -0.3, points: 0 },
  { teamId: 'team-b', played: 0, won: 0, lost: 0, tied: 0, noResult: 0, runsFor: 0, oversFaced: 0, runsAgainst: 0, oversBowled: 0, nrr: 0, points: 0 },
  { teamId: 'team-d', played: 0, won: 0, lost: 0, tied: 0, noResult: 0, runsFor: 0, oversFaced: 0, runsAgainst: 0, oversBowled: 0, nrr: 0, points: 0 },
];

export function getTeam(id: string) { return teams.find(t => t.id === id); }
export function getMatchState(id: string) { return matchStates[id]; }
export function getMatch(id: string) { return matches.find(m => m.id === id); }
