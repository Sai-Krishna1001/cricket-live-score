import assert from 'node:assert/strict';
import {
  applyBall, assignNextBowler, effectiveTarget, eligibleBatters, eligibleBowlers,
  finishInnings, markManualResult, swapStrike,
} from '../src/lib/scoring.ts';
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

test('over end pauses for an explicit bowler replacement and blocks consecutive overs', () => {
  const state = makeState({
    ballsInOver: 5, overRunsConceded: 6,
    bowler: { playerId: 'p4', name: 'P4', overs: 0, balls: 5, maidens: 0, runs: 6, wickets: 0 },
  });
  const paused = applyBall(makeMatch(), state, { kind: 'run', runs: 1 }, roster, teamName);
  assert.equal(paused.state.oversCompleted, 1);
  assert.equal(paused.state.needsBowler, true);
  assert.equal(paused.state.previousBowlerId, 'p4');
  assert.equal(paused.state.bowler, undefined);
  assert.equal(paused.state.bowlingCard.find((b) => b.playerId === 'p4')?.overs, 1);

  const forced = applyBall(makeMatch(), state, {
    kind: 'run', runs: 1, newBowler: { playerId: 'p4', name: 'P4' },
  }, roster, teamName);
  assert.equal(forced.state.needsBowler, true);

  const chosen = applyBall(makeMatch(), state, {
    kind: 'run', runs: 1, newBowler: { playerId: 'p5', name: 'P5' },
  }, roster, teamName);
  assert.equal(chosen.state.needsBowler, false);
  assert.equal(chosen.state.bowler.playerId, 'p5');
  assert.equal(chosen.state.previousBowlerId, 'p4');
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

test('scoring rejects balls when the match is not live', () => {
  const done = makeState({ status: 'completed' });
  assert.throws(() => applyBall(makeMatch({ status: 'completed' }), done, { kind: 'run', runs: 1 }, roster, teamName), /not live/);
  assert.throws(() => applyBall(makeMatch(), done, { kind: 'run', runs: 1 }, roster, teamName), /not live/);
});

test('scoring rejects balls until the next bowler is assigned', () => {
  const stuck = makeState({ needsBowler: true });
  assert.throws(() => applyBall(makeMatch(), stuck, { kind: 'run', runs: 1 }, roster, teamName), /next bowler/i);
  const noBowler = makeState({ bowler: undefined });
  assert.throws(() => applyBall(makeMatch(), noBowler, { kind: 'run', runs: 1 }, roster, teamName), /next bowler/i);
});

test('non-striker run out credits the striker for runs and balls faced', () => {
  const out = applyBall(makeMatch(), makeState(), {
    kind: 'wicket', runs: 2, wicketKind: 'run_out',
    outPlayer: { playerId: 'p2', name: 'P2' },
    newBatter: { playerId: 'p3', name: 'P3' },
    crossed: true,
  }, roster, teamName);
  assert.equal(out.state.score, 2);
  assert.equal(out.state.wickets, 1);
  assert.equal(out.state.striker.playerId, 'p3');
  assert.equal(out.state.nonStriker.playerId, 'p1');
  assert.equal(out.state.nonStriker.runs, 2);
  assert.equal(out.state.nonStriker.balls, 1);
  assert.equal(out.state.battingCard.find((b) => b.out === 'run out')?.playerId, 'p2');
  assert.equal(out.state.bowler.wickets, 0);
});

test('wicket with odd completed runs keeps the surviving batter on strike and their own stats', () => {
  const out = applyBall(makeMatch(), makeState(), {
    kind: 'wicket', runs: 1, wicketKind: 'run_out',
    outPlayer: { playerId: 'p1', name: 'P1' },
    newBatter: { playerId: 'p3', name: 'P3' },
    crossed: true,
  }, roster, teamName);
  assert.equal(out.state.striker.playerId, 'p2');
  assert.equal(out.state.nonStriker.playerId, 'p3');
  assert.equal(out.state.battingCard.find((b) => b.playerId === 'p1')?.runs, 1);
  assert.equal(out.state.battingCard.find((b) => b.playerId === 'p1')?.balls, 1);
  assert.equal(out.state.striker.runs, 0);
});

test('strike rotation preserves each batter’s runs and balls', () => {
  const first = applyBall(makeMatch(), makeState(), { kind: 'run', runs: 1 }, roster, teamName).state;
  assert.equal(first.striker.playerId, 'p2');
  assert.equal(first.nonStriker.playerId, 'p1');
  assert.equal(first.striker.runs, 0);
  assert.equal(first.nonStriker.runs, 1);
  assert.equal(first.nonStriker.balls, 1);
  const second = applyBall(makeMatch(), first, { kind: 'run', runs: 4 }, roster, teamName).state;
  assert.equal(second.striker.playerId, 'p2');
  assert.equal(second.nonStriker.playerId, 'p1');
  assert.equal(second.striker.runs, 4);
  assert.equal(second.striker.balls, 1);
  assert.equal(second.striker.fours, 1);
  assert.equal(second.nonStriker.runs, 1);
  const third = applyBall(makeMatch(), second, { kind: 'run', runs: 1 }, roster, teamName).state;
  assert.equal(third.striker.playerId, 'p1');
  assert.equal(third.nonStriker.playerId, 'p2');
  assert.equal(third.striker.runs, 1);
  assert.equal(third.striker.balls, 1);
  assert.equal(third.nonStriker.runs, 5);
  assert.equal(third.nonStriker.balls, 2);
});

test('run out with crossed unchecked does not swap strike', () => {
  const out = applyBall(makeMatch(), makeState(), {
    kind: 'wicket', runs: 1, wicketKind: 'run_out', crossed: false,
    newBatter: { playerId: 'p3', name: 'P3' },
  }, roster, teamName);
  assert.equal(out.state.striker.playerId, 'p3');
  assert.equal(out.state.nonStriker.playerId, 'p2');
});

test('wide strike swap follows extra runs run rather than total penalty', () => {
  const swap = applyBall(makeMatch(), makeState(), { kind: 'wide', runs: 1 }, roster, teamName);
  assert.equal(swap.state.score, 2);
  assert.equal(swap.state.striker.playerId, 'p2');
  const stay = applyBall(makeMatch(), makeState(), { kind: 'wide', runs: 2 }, roster, teamName);
  assert.equal(stay.state.score, 3);
  assert.equal(stay.state.striker.playerId, 'p1');
});

test('no ball with odd bat runs swaps strike', () => {
  const out = applyBall(makeMatch(), makeState(), { kind: 'noball', runs: 3 }, roster, teamName);
  assert.equal(out.state.score, 4);
  assert.equal(out.state.striker.playerId, 'p2');
  assert.equal(out.state.ballsInOver, 0);
});

test('byes and leg byes do not add to batter runs', () => {
  const out = applyBall(makeMatch(), makeState(), { kind: 'legbye', runs: 2 }, roster, teamName);
  assert.equal(out.state.score, 2);
  assert.equal(out.state.extras.legbyes, 2);
  assert.equal(out.state.striker.runs, 0);
  assert.equal(out.state.striker.balls, 1);
  assert.equal(out.state.bowler.runs, 0);
});

test('retired hurt does not consume a legal ball but still adds completed runs', () => {
  const out = applyBall(makeMatch(), makeState(), {
    kind: 'wicket', runs: 3, wicketKind: 'retired_hurt',
    newBatter: { playerId: 'p3', name: 'P3' },
  }, roster, teamName);
  assert.equal(out.state.score, 3);
  assert.equal(out.state.wickets, 0);
  assert.equal(out.state.ballsInOver, 0);
  assert.equal(out.state.striker.playerId, 'p2');
  assert.equal(out.state.battingCard.find((b) => b.out === 'retired hurt')?.playerId, 'p1');
  assert.equal(out.state.battingCard.find((b) => b.playerId === 'p1')?.runs, 3);
});

test('all out ends the innings immediately', () => {
  const state = makeState({ wickets: 9, battingCard: [] });
  const out = applyBall(makeMatch(), state, {
    kind: 'wicket', wicketKind: 'bowled', newBatter: { playerId: 'p3', name: 'P3' },
  }, roster, teamName);
  assert.equal(out.state.wickets, 10);
  assert.equal(out.state.status, 'innings_break');
  assert.equal(out.matchPatch.status, 'innings_break');
});

test('completing the overs limit ends the first innings', () => {
  const state = makeState({ oversCompleted: 9, ballsInOver: 5, overRunsConceded: 6, score: 40 });
  const out = applyBall(makeMatch({ oversLimit: 10 }), state, { kind: 'run', runs: 1 }, roster, teamName);
  assert.equal(out.state.oversCompleted, 10);
  assert.equal(out.state.status, 'innings_break');
  assert.equal(out.state.firstInningsScore, 41);
  assert.equal(out.state.target, 42);
});

test('first innings end preserves an admin revised target', () => {
  const state = makeState({ revision: { target: 130, note: 'Rain', revisedAt: '2026-01-01T00:00:00.000Z' } });
  const out = finishInnings(makeMatch(), state, 'Team A', 'Team B');
  assert.equal(out.state.target, 130);
  assert.equal(effectiveTarget(out.state), 130);
});

test('second innings finishing one run short of target is a tie', () => {
  const state = makeState({
    innings: 2, firstInningsScore: 19, target: 20, score: 18, status: 'live',
    oversCompleted: 9, ballsInOver: 5,
  });
  const out = applyBall(makeMatch(), state, { kind: 'run', runs: 1 }, roster, teamName);
  assert.equal(out.state.status, 'completed');
  assert.equal(out.state.result.kind, 'tie');
  assert.equal(out.state.resultTextEn, 'Match tied');
});

test('second innings win margin uses wickets remaining', () => {
  const state = makeState({ innings: 2, firstInningsScore: 19, target: 20, score: 18, wickets: 3 });
  const out = applyBall(makeMatch(), state, { kind: 'run', runs: 6 }, roster, teamName);
  assert.equal(out.state.result.kind, 'win');
  assert.equal(out.state.result.winnerTeamId, 'a');
  assert.equal(out.state.result.marginWickets, 7);
});

test('ball events are numbered in order and capped at 600', () => {
  let state = makeState();
  for (let i = 0; i < 610; i++) {
    state = applyBall(makeMatch(), state, { kind: 'wide', runs: 0 }, roster, teamName).state;
  }
  assert.equal(state.ballEvents.length, 600);
  assert.equal(state.ballEvents.at(-1).seq, 610);
});

test('manual revision is included in points NRR calculation', () => {
  const state = makeState({
    innings: 2, firstInningsScore: 60, target: 61, score: 61, status: 'completed',
    oversCompleted: 5, ballsInOver: 0,
    result: { kind: 'win', winnerTeamId: 'a', marginWickets: 9 },
    revision: { oversLimit: 6, target: 61, note: 'Rain', revisedAt: '2026-01-01T00:00:00.000Z' },
  });
  const rows = calcPoints([makeMatch({ status: 'completed', oversLimit: 10 })], { m1: state }, teams, tournament);
  const a = rows.find((r) => r.teamId === 'a');
  assert.equal(a.won, 1);
  assert.ok(a.runsFor > 0);
  assert.notEqual(a.nrr, 0);
});

test('eligibleBowlers excludes the previous over bowler and sorts by least bowling', () => {
  const state = makeState({
    previousBowlerId: 'p4',
    bowlingCard: [
      { playerId: 'p5', name: 'P5', overs: 2, balls: 0, maidens: 0, runs: 16, wickets: 1 },
      { playerId: 'p6', name: 'P6', overs: 0, balls: 0, maidens: 0, runs: 0, wickets: 0 },
    ],
  });
  const ids = eligibleBowlers(state, roster).map(x => x.player.id);
  assert.deepEqual(ids, ['p6', 'p5']);
});

test('eligibleBatters excludes both batters at the crease and shows prior figures', () => {
  const state = makeState({
    battingCard: [{ playerId: 'p3', name: 'P3', runs: 14, balls: 9, fours: 2, sixes: 0 }],
  });
  const options = eligibleBatters(state, roster);
  assert.deepEqual(options.map(x => x.player.id), ['p3']);
  assert.equal(options[0].stats.runs, 14);
});

test('swapStrike preserves each batter’s runs and balls', () => {
  const state = makeState({
    striker: { playerId: 'p1', name: 'P1', runs: 22, balls: 14, fours: 2, sixes: 1 },
    nonStriker: { playerId: 'p2', name: 'P2', runs: 7, balls: 5, fours: 1, sixes: 0 },
  });
  const next = swapStrike(state);
  assert.equal(next.striker.playerId, 'p2');
  assert.equal(next.striker.runs, 7);
  assert.equal(next.nonStriker.playerId, 'p1');
  assert.equal(next.nonStriker.runs, 22);
  assert.equal(next.nonStriker.balls, 14);
});

test('assignNextBowler replaces the outgoing bowler and blocks consecutive overs', () => {
  const state = makeState({
    oversCompleted: 1, ballsInOver: 0, needsBowler: true, previousBowlerId: 'p4',
    bowlingCard: [{ playerId: 'p4', name: 'P4', overs: 1, balls: 0, maidens: 0, runs: 8, wickets: 0 }],
    bowler: undefined,
  });
  const next = assignNextBowler(state, { playerId: 'p5', name: 'P5' }, roster);
  assert.equal(next.needsBowler, false);
  assert.equal(next.bowler.playerId, 'p5');
  assert.equal(next.previousBowlerId, 'p4');
  assert.equal(next.bowlingCard.find(b => b.playerId === 'p5').overs, 0);
  assert.throws(() => assignNextBowler(next, { playerId: 'p5', name: 'P5' }, roster), /already bowling/);
  assert.throws(() => assignNextBowler(state, { playerId: 'p4', name: 'P4' }, roster), /consecutive overs/);

  const scored = applyBall(makeMatch(), next, { kind: 'run', runs: 1 }, roster, teamName);
  assert.equal(scored.state.bowler.playerId, 'p5');
  assert.equal(scored.state.bowler.balls, 1);
});

test('a full over pauses for bowler replacement and resumes after assignment', () => {
  let state = makeState({ ballsInOver: 5, bowler: { playerId: 'p4', name: 'P4', overs: 0, balls: 5, maidens: 0, runs: 7, wickets: 0 } });
  const out = applyBall(makeMatch(), state, { kind: 'run', runs: 1 }, roster, teamName);
  state = out.state;
  assert.equal(state.oversCompleted, 1);
  assert.equal(state.needsBowler, true);
  assert.equal(state.bowler, undefined);
  assert.equal(state.bowlingCard.find(b => b.playerId === 'p4')?.overs, 1);
  assert.throws(() => applyBall(makeMatch(), state, { kind: 'run', runs: 1 }, roster, teamName), /Select the next bowler/);

  state = assignNextBowler(state, { playerId: 'p6', name: 'P6' }, roster);
  const nextBall = applyBall(makeMatch(), state, { kind: 'run', runs: 2 }, roster, teamName);
  assert.equal(nextBall.state.oversCompleted, 1);
  assert.equal(nextBall.state.ballsInOver, 1);
  assert.equal(nextBall.state.bowler.playerId, 'p6');
  assert.equal(nextBall.state.bowler.runs, 2);
});

test('pre-selecting the next bowler applies cleanly at the over end', () => {
  const state = makeState({
    ballsInOver: 5, overRunsConceded: 6,
    bowler: { playerId: 'p4', name: 'P4', overs: 0, balls: 5, maidens: 0, runs: 6, wickets: 0 },
  });
  const out = applyBall(makeMatch(), state, {
    kind: 'run', runs: 1, newBowler: { playerId: 'p6', name: 'P6' },
  }, roster, teamName);
  assert.ok(!out.state.needsBowler);
  assert.equal(out.state.bowler.playerId, 'p6');
  assert.equal(out.state.bowler.overs, 0);
  assert.equal(out.state.previousBowlerId, 'p4');
  assert.equal(out.state.bowlingCard.find(b => b.playerId === 'p4')?.overs, 1);
});

test('newBowler passed mid-over never replaces the current bowler early', () => {
  const state = makeState({ ballsInOver: 2 });
  const out = applyBall(makeMatch(), state, {
    kind: 'run', runs: 1, newBowler: { playerId: 'p6', name: 'P6' },
  }, roster, teamName);
  assert.equal(out.state.bowler.playerId, 'p4');
  assert.ok(!out.state.needsBowler);
});

test('batting and bowling cards stay in sync with striker, non-striker and bowler on every ball', () => {
  let state = makeState();
  state = applyBall(makeMatch(), state, { kind: 'run', runs: 4 }, roster, teamName).state;
  let p1 = state.battingCard.find(b => b.playerId === 'p1');
  assert.equal(p1?.name, 'P1');
  assert.equal(p1?.runs, 4);
  assert.equal(p1?.balls, 1);
  assert.equal(state.battingCard.find(b => b.playerId === 'p2')?.name, 'P2');
  assert.equal(state.bowlingCard.find(b => b.playerId === 'p4')?.name, 'P4');
  assert.equal(state.bowlingCard.find(b => b.playerId === 'p4')?.runs, 4);
  assert.equal(state.bowlingCard.find(b => b.playerId === 'p4')?.balls, 1);

  // Odd run swaps strike; the striker who faced the ball keeps their own runs.
  state = applyBall(makeMatch(), state, { kind: 'run', runs: 1 }, roster, teamName).state;
  assert.equal(state.striker.playerId, 'p2');
  assert.equal(state.nonStriker.playerId, 'p1');
  assert.equal(state.battingCard.find(b => b.playerId === 'p1')?.runs, 5);
  assert.equal(state.battingCard.find(b => b.playerId === 'p2')?.runs, 0);
  assert.equal(state.battingCard.find(b => b.playerId === 'p1')?.out, undefined);
  assert.equal(state.bowlingCard.find(b => b.playerId === 'p4')?.balls, 2);

  // A wicket marks the dismissed batter out and keeps the incoming batter in the card.
  state = applyBall(makeMatch(), state, {
    kind: 'wicket', wicketKind: 'bowled', outPlayer: { playerId: 'p2', name: 'P2' },
    newBatter: { playerId: 'p3', name: 'P3' },
  }, roster, teamName).state;
  assert.equal(state.battingCard.find(b => b.playerId === 'p2')?.out, 'bowled P4');
  assert.equal(state.battingCard.find(b => b.playerId === 'p3')?.name, 'P3');
  assert.equal(state.battingCard.find(b => b.playerId === 'p3')?.out, undefined);
  assert.equal(state.bowlingCard.find(b => b.playerId === 'p4')?.wickets, 1);
  assert.equal(state.bowler.name, 'P4');
});

console.log('\nAll scoring checks passed.');
