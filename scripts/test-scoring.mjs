import assert from 'node:assert/strict';
import { applyBall, markManualResult } from '../src/lib/scoring.ts';
import { calcPoints } from '../src/lib/cricket.ts';

const roster = [
  { id: 'p1', teamId: 'a', name: 'P1' },
  { id: 'p2', teamId: 'a', name: 'P2' },
  { id: 'p3', teamId: 'a', name: 'P3' },
  { id: 'p4', teamId: 'b', name: 'P4' },
  { id: 'p5', teamId: 'b', name: 'P5' },
  { id: 'p6', teamId: 'b', name: 'P6' },
];
const teams = [
  { id: 'a', name: 'Team A', shortName: 'A' },
  { id: 'b', name: 'Team B', shortName: 'B' },
];
const tournament = {
  id: 't1', nameEn: 'Test Cup', nameTe: '', village: '', startDate: '', endDate: '',
  oversPerMatch: 10, pointsWin: 2, pointsTie: 1, pointsLoss: 0,
};
const teamName = (id) => (id === 'a' ? 'Team A' : id === 'b' ? 'Team B' : id ?? '');

function makeMatch(overrides = {}) {
  return {
    id: 'm1', matchNumber: 1, teamAId: 'a', teamBId: 'b', oversLimit: 10,
    scheduledAt: '2026-01-01T09:00:00+05:30', status: 'live', scorerPin: '1234', venue: 'Ground',
    ...overrides,
  };
}

function makeState(overrides = {}) {
  return {
    matchId: 'm1', status: 'live', innings: 1, battingTeamId: 'a', bowlingTeamId: 'b',
    score: 0, wickets: 0, oversCompleted: 0, ballsInOver: 0, overRunsConceded: 0,
    striker: { playerId: 'p1', name: 'P1', runs: 0, balls: 0, fours: 0, sixes: 0 },
    nonStriker: { playerId: 'p2', name: 'P2', runs: 0, balls: 0, fours: 0, sixes: 0 },
    bowler: { playerId: 'p4', name: 'P4', overs: 0, balls: 0, maidens: 0, runs: 0, wickets: 0 },
    currentOverBalls: [],
    extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 },
    battingCard: [], bowlingCard: [],
    lastUpdatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

test('wide adds 2 runs as one non-legal ball', () => {
  const out = applyBall(makeMatch(), makeState(), { kind: 'wide', runs: 1 }, roster, teamName);
  assert.equal(out.state.score, 2);
  assert.equal(out.state.extras.wides, 2);
  assert.equal(out.state.extras.total, 2);
  assert.equal(out.state.ballsInOver, 0);
  assert.equal(out.state.bowler.runs, 2);
  assert.equal(out.state.bowler.balls, 0);
  assert.equal(out.state.currentOverBalls.at(-1), 'Wd+1');
});

test('no ball adds penalty plus bat runs without consuming a ball', () => {
  const out = applyBall(makeMatch(), makeState(), { kind: 'noball', runs: 2 }, roster, teamName);
  assert.equal(out.state.score, 3);
  assert.equal(out.state.extras.noballs, 1);
  assert.equal(out.state.striker.runs, 2);
  assert.equal(out.state.striker.balls, 0);
  assert.equal(out.state.bowler.runs, 3);
  assert.equal(out.state.bowler.balls, 0);
  assert.equal(out.state.currentOverBalls.at(-1), 'Nb+2');
});

test('byes are legal balls, extras, and not charged to the bowler', () => {
  const out = applyBall(makeMatch(), makeState(), { kind: 'bye', runs: 1 }, roster, teamName);
  assert.equal(out.state.score, 1);
  assert.equal(out.state.extras.byes, 1);
  assert.equal(out.state.nonStriker.balls, 1); // odd bye swaps strike
  assert.equal(out.state.bowler.runs, 0);
  assert.equal(out.state.bowler.balls, 1);
});

test('run out can include completed runs and uses a replacement batter', () => {
  const out = applyBall(makeMatch(), makeState(), {
    kind: 'wicket', runs: 2, wicketKind: 'run_out', newBatter: { playerId: 'p3', name: 'P3' },
  }, roster, teamName);
  assert.equal(out.state.score, 2);
  assert.equal(out.state.wickets, 1);
  assert.equal(out.state.bowler.wickets, 0);
  assert.equal(out.state.striker.playerId, 'p3');
  assert.equal(out.state.battingCard.find((b) => b.out === 'run out')?.playerId, 'p1');
});

test('retired hurt does not count as a wicket', () => {
  const out = applyBall(makeMatch(), makeState(), {
    kind: 'wicket', wicketKind: 'retired_hurt', newBatter: { playerId: 'p3', name: 'P3' },
  }, roster, teamName);
  assert.equal(out.state.wickets, 0);
  assert.equal(out.state.ballsInOver, 0);
  assert.equal(out.state.striker.playerId, 'p3');
  assert.equal(out.state.battingCard.find((b) => b.out === 'retired hurt')?.playerId, 'p1');
});

test('target reached mid-over ends the match immediately', () => {
  const state = makeState({
    innings: 2, target: 20, firstInningsScore: 19, score: 18,
    oversCompleted: 2, ballsInOver: 3, overRunsConceded: 6,
    bowler: { playerId: 'p4', name: 'P4', overs: 0, balls: 3, maidens: 0, runs: 6, wickets: 0 },
  });
  const out = applyBall(makeMatch(), state, { kind: 'run', runs: 4 }, roster, teamName);
  assert.equal(out.state.status, 'completed');
  assert.equal(out.state.score, 22);
  assert.equal(out.state.oversCompleted, 2);
  assert.equal(out.matchPatch.status, 'completed');
  assert.equal(out.state.result.kind, 'win');
  assert.equal(out.state.result.winnerTeamId, 'a');
});

test('same bowler cannot bowl consecutive overs', () => {
  const state = makeState({
    ballsInOver: 5, overRunsConceded: 6,
    bowler: { playerId: 'p4', name: 'P4', overs: 0, balls: 5, maidens: 0, runs: 6, wickets: 0 },
  });
  const out = applyBall(makeMatch(), state, { kind: 'run', runs: 1 }, roster, teamName);
  assert.equal(out.state.oversCompleted, 1);
  assert.notEqual(out.state.bowler.playerId, 'p4');
  assert.equal(out.state.bowler.playerId, 'p5');
  assert.equal(out.state.needsBowler, false);

  const forced = applyBall(makeMatch(), state, {
    kind: 'run', runs: 1, newBowler: { playerId: 'p4', name: 'P4' },
  }, roster, teamName);
  assert.notEqual(forced.state.bowler.playerId, 'p4');
});

test('maiden is credited when an over is completed without conceded runs', () => {
  const state = makeState({
    ballsInOver: 5, overRunsConceded: 0,
    bowler: { playerId: 'p4', name: 'P4', overs: 0, balls: 5, maidens: 0, runs: 0, wickets: 0 },
  });
  const out = applyBall(makeMatch(), state, { kind: 'run', runs: 0 }, roster, teamName);
  assert.equal(out.state.bowlingCard.find((b) => b.playerId === 'p4')?.maidens, 1);
});

test('abandoned matches give both teams NR points without NRR impact', () => {
  const match = makeMatch({ status: 'abandoned' });
  const rows = calcPoints([match], {}, teams, tournament);
  const a = rows.find((r) => r.teamId === 'a');
  const b = rows.find((r) => r.teamId === 'b');
  assert.equal(a.played, 1);
  assert.equal(a.noResult, 1);
  assert.equal(a.points, 1);
  assert.equal(b.points, 1);
  assert.equal(a.nrr, 0);
});

test('manual win-by-runs names the winning team', () => {
  const outcome = markManualResult(makeMatch(), makeState(), {
    kind: 'win', winnerTeamId: 'a', marginRuns: 5, note: 'Rain shortened',
  }, teamName);
  assert.equal(outcome.state.resultTextEn, 'Team A won by 5 runs');
  assert.equal(outcome.state.auditLog.length, 1);
});

test('walkover awards points but keeps NRR neutral', () => {
  const match = makeMatch({ status: 'completed' });
  const state = makeState({
    status: 'completed',
    result: { kind: 'walkover', winnerTeamId: 'a', declaredAt: '2026-01-01T00:00:00.000Z' },
  });
  const rows = calcPoints([match], { m1: state }, teams, tournament);
  const a = rows.find((r) => r.teamId === 'a');
  const b = rows.find((r) => r.teamId === 'b');
  assert.equal(a.won, 1);
  assert.equal(a.points, 2);
  assert.equal(b.lost, 1);
  assert.equal(a.runsFor, 0);
  assert.equal(a.nrr, 0);
});

console.log('\nAll scoring checks passed.');
