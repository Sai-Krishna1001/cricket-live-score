import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grantScorerAccess, hasScorerAccess, revokeScorerAccess } from '../src/lib/scorerSession.ts';
import { clearFailures, lockSeconds, recordFailure } from '../src/lib/rateLimit.ts';
import { isLeaseFresh, STALE_MS } from '../src/lib/scoringLease.ts';
import { bowlerForNewOver } from '../src/lib/scoring.ts';
import { statesFromMeta } from '../src/lib/metaState.ts';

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

test('scorer access is bound to the signed-in scorer email', () => {
  grantScorerAccess('cup', 'm1', '1234', 'Scorer@Example.com');
  assert.equal(hasScorerAccess('cup', 'm1', '1234', 'scorer@example.com'), true);
  assert.equal(hasScorerAccess('cup', 'm1', '1234', 'viewer@example.com'), false);
  assert.equal(hasScorerAccess('cup', 'm1', '1234', ''), false);
  revokeScorerAccess('cup', 'm1');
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

test('Firestore rules give scorer/admin writes only to owner-invited accounts', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/states\/\{matchId\} \{\s*allow read: if true;\s*allow write: if canManage\(slug\);/);
  assert.match(rules, /match \/locks\/\{matchId\}/);
  assert.match(rules, /hasOnly\(\['scorerId', 'updatedAt', 'claimedAtMs'\]\)/);
  assert.match(rules, /match \/scorerInvites\/\{email\} \{\s*allow read: if canAdmin\(slug\)/);
  assert.match(rules, /allow create, update: if canAdmin\(slug\)/);
  assert.match(rules, /get\(\/databases\/\$\(database\)\/documents\/tournaments\/\$\(slug\)\/scorerInvites\/\$\(viewerEmail\(\)\)\)\.data\.active == true/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test('viewer header never exposes scorer or admin links without authorization', () => {
  const layout = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /\{isAdmin && <Link className="btn small" to=\{admin\}>/);
  assert.match(layout, /\{canWrite && <Link to=\{scorer\} className/);
  const privilegedLinks = layout.split('\n').filter(line => /to=\{scorer\}|to=\{admin\}/.test(line));
  assert.ok(privilegedLinks.length >= 2);
  assert.ok(privilegedLinks.every(line => /\{(canWrite|isAdmin) &&/.test(line)), 'every scorer/admin link must be guarded');
});

test('viewer routes only render read-only match and tournament pages', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const viewRoutes = ['<Route path="/" element={<Home />}', '<Route path="/m/:id" element={<MatchLive />}', '<Route path="/t/:slug/m/:id" element={<MatchLive />}'];
  for (const r of viewRoutes) assert.ok(app.includes(r), `missing viewer route ${r}`);
});

test('sign-in is a separate page and creation requires sign-in in the UI and Firestore rules', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const layout = readFileSync(new URL('../src/components/Layout.tsx', import.meta.url), 'utf8');
  const gate = readFileSync(new URL('../src/components/RequireSignIn.tsx', import.meta.url), 'utf8');
  const signIn = readFileSync(new URL('../src/pages/SignInPage.tsx', import.meta.url), 'utf8');
  const createHub = readFileSync(new URL('../src/pages/CreateHub.tsx', import.meta.url), 'utf8');
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

  for (const path of ['/new', '/new/tournament', '/new/match', '/t/:slug/new', '/t/:slug/new/tournament', '/t/:slug/new/match']) {
    assert.ok(app.includes(`<Route path="${path}" element={<RequireSignIn>`), `creation route ${path} must be sign-in gated`);
  }
  assert.ok(app.includes('<Route path="/signin" element={<SignInPage />}'), 'dedicated sign-in route must exist');
  assert.match(gate, /return <Navigate to=\{signInPath\} state=\{\{ from: location\.pathname \}\} replace \/>/);
  assert.match(signIn, /signUp|signIn/);
  assert.ok(!signIn.includes('createTournament(') && !signIn.includes('createStandaloneMatch('), 'sign-in page must not contain creation forms');
  assert.ok(!createHub.includes('signUp(') && !createHub.includes('signIn('), 'creation hub must not contain sign-in forms');
  assert.match(layout, /const showCreate = !authEnabled \|\| \(authReady && Boolean\(user\)\);/);
  assert.match(layout, /const showSignIn = authEnabled && authReady && !user;/);
  const createLinks = layout.split('\n').filter(line => /to="\/new\//.test(line));
  assert.equal(createLinks.length, 2, 'Create tournament and Create match links must both exist');
  assert.ok(createLinks.every(line => /\{showCreate &&/.test(line)), 'creation links must be hidden when signed out');
  assert.ok(layout.includes('{showSignIn && <Link className="btn small" to={signInPath}>'), 'signed-out viewers need a Sign in link');
  assert.match(rules, /request\.resource\.data\.tournament\.ownerUid == request\.auth\.uid/);
  assert.match(rules, /hasOwner\(resource\.data\)[\s\S]*?ownerOf\(resource\.data\)/);
});

test('results-derived display states are render-safe before full state arrives', () => {
  const states = statesFromMeta({
    results: {
      m3: { battingTeamId: 'team-c', score: 118, wickets: 9, overs: 10, balls: 0, innings: 2, target: 122, resultTextEn: 'LW won by 3 runs' },
    },
  });
  const s = states.m3;
  assert.ok(s);
  assert.equal(s.matchId, 'm3');
  assert.equal(s.score, 118);
  assert.equal(s.extras.total, 0);
  assert.equal(s.extras.wides, 0);
  assert.deepEqual(s.battingCard, []);
  assert.deepEqual(s.bowlingCard, []);
  assert.deepEqual(s.currentOverBalls, []);
  assert.equal(typeof s.lastUpdatedAt, 'string');
  assert.equal(statesFromMeta(null).m3, undefined);
});

console.log('\nAll scorer helper and access checks passed.');
