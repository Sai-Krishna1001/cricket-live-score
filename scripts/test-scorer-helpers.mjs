import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grantScorerAccess, hasScorerAccess, revokeScorerAccess } from '../src/lib/scorerSession.ts';
import { clearFailures, lockSeconds, recordFailure } from '../src/lib/rateLimit.ts';
import { isLeaseFresh, STALE_MS } from '../src/lib/scoringLease.ts';
import { bowlerForNewOver } from '../src/lib/scoring.ts';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}
globalThis.sessionStorage = memoryStorage();
globalThis.localStorage = memoryStorage();

function test(name, fn) {
  fn();
  console.log(`✓ ${name}`);
}

test('scorer access is bound to the match PIN and slug', () => {
  grantScorerAccess('cup', 'm1', '1234');
  assert.equal(hasScorerAccess('cup', 'm1', '1234'), true);
  assert.equal(hasScorerAccess('cup', 'm1', '4321'), false);
  assert.equal(hasScorerAccess('other', 'm1', '1234'), false);
  assert.equal(hasScorerAccess('cup', 'm2', '1234'), false);
  assert.equal(hasScorerAccess('cup', 'm1'), false);
  revokeScorerAccess('cup', 'm1');
  assert.equal(hasScorerAccess('cup', 'm1', '1234'), false);
});

test('changing the PIN invalidates previously authorised scorer tabs', () => {
  grantScorerAccess('cup', 'm1', '1234');
  grantScorerAccess('cup', 'm1', '5678');
  assert.equal(hasScorerAccess('cup', 'm1', '1234'), false);
  assert.equal(hasScorerAccess('cup', 'm1', '5678'), true);
});

test('five wrong PINs lock that match for ten minutes', () => {
  clearFailures('scorer:cup:m1');
  for (let i = 0; i < 4; i++) assert.equal(recordFailure('scorer:cup:m1'), 0);
  const locked = recordFailure('scorer:cup:m1');
  assert.ok(locked > 590 && locked <= 600, `expected ~600s lockout, got ${locked}`);
  assert.equal(lockSeconds('scorer:cup:m1'), locked);
  assert.equal(lockSeconds('scorer:cup:m2'), 0);
  clearFailures('scorer:cup:m1');
  assert.equal(lockSeconds('scorer:cup:m1'), 0);
  assert.equal(recordFailure('scorer:cup:m1'), 0);
});

test('scorer lease freshness handles Timestamp, ms and stale claims', () => {
  const now = 1_000_000;
  assert.equal(isLeaseFresh(undefined, now), false);
  assert.equal(isLeaseFresh({ claimedAtMs: now - 5000 }, now), true);
  assert.equal(isLeaseFresh({ claimedAtMs: now - STALE_MS }, now), false);
  assert.equal(isLeaseFresh({ updatedAt: { toMillis: () => now - 1000 } }, now), true);
  assert.equal(isLeaseFresh({ updatedAt: { toMillis: () => now - 60000 } }, now), false);
  assert.equal(isLeaseFresh({ claimedAtMs: 'bad' }, now), false);
});

test('returning bowler keeps cumulative figures while starting a new over at zero balls', () => {
  const state = {
    bowlingCard: [{ playerId: 'p4', name: 'P4', overs: 2, balls: 0, maidens: 1, runs: 18, wickets: 1 }],
    bowler: { playerId: 'p5', name: 'P5', overs: 1, balls: 0, maidens: 0, runs: 9, wickets: 0 },
  };
  const returning = bowlerForNewOver(state, { playerId: 'p4', name: 'P4' });
  assert.equal(returning.overs, 0);
  assert.equal(returning.balls, 0);
  assert.equal(returning.maidens, 1);
  assert.equal(returning.runs, 18);
  assert.equal(returning.wickets, 1);
  const fresh = bowlerForNewOver(state, { playerId: 'p6', name: 'P6' });
  assert.equal(fresh.runs, 0);
  assert.equal(fresh.wickets, 0);
});

test('Firestore rules restrict scorer state and lease writes to the owner', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/states\/\{matchId\} \{\s*allow read: if true;\s*allow write: if canManage\(slug\);/);
  assert.match(rules, /match \/locks\/\{matchId\}/);
  assert.match(rules, /hasOnly\(\['scorerId', 'updatedAt', 'claimedAtMs'\]\)/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

console.log('\nAll scorer helper checks passed.');
