import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grantScorerAccess, hasScorerAccess, revokeScorerAccess } from '../src/lib/scorerSession.ts';
import { clearFailures, lockSeconds, recordFailure } from '../src/lib/rateLimit.ts';
import { isLeaseFresh, STALE_MS } from '../src/lib/scoringLease.ts';
import { bowlerForNewOver } from '../src/lib/scoring.ts';
import { statesFromMeta } from '../src/lib/metaState.ts';
import { feedFromDb, isCompletedStatus, isLiveStatus, normalizeFeed } from '../src/lib/feed.ts';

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
  assert.match(layout, /\{!globalPage && isAdmin && <Link className="btn small" to=\{admin\}>/);
  assert.match(layout, /\{!globalPage && canWrite && <Link to=\{scorer\} className/);
  const privilegedLinks = layout.split('\n').filter(line => /to=\{scorer\}|to=\{admin\}/.test(line));
  assert.ok(privilegedLinks.length >= 2);
  assert.ok(privilegedLinks.every(line => /isAdmin &&|canWrite &&/.test(line)), 'every scorer/admin link must be guarded');
});

test('viewer routes only render read-only match and tournament pages', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const viewRoutes = [
    '<Route path="/" element={<AllMatches />}',
    '<Route path="/t/:slug" element={<Home />}',
    '<Route path="/m/:id" element={<MatchLive />}',
    '<Route path="/t/:slug/m/:id" element={<MatchLive />}',
  ];
  for (const r of viewRoutes) assert.ok(app.includes(r), `missing viewer route ${r}`);
});

test('global all-matches feed is public and owner-scoped updates cannot touch other accounts', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const feed = readFileSync(new URL('../src/pages/AllMatches.tsx', import.meta.url), 'utf8');
  const mine = readFileSync(new URL('../src/pages/MyEvents.tsx', import.meta.url), 'utf8');
  const store = readFileSync(new URL('../src/lib/store.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

  assert.match(rules, /match \/feed\/\{slug\} \{\s*allow read: if true;\s*allow create, update: if canManage\(slug\)/);
  assert.match(rules, /allow create, update: if canManage\(slug\) &&\s*request\.resource\.data\.keys\(\)\.hasOnly\(\['slug', 'nameEn', 'nameTe', 'kind', 'village', 'matches', 'updatedAt'\]\)/);
  assert.ok(feed.includes("onSnapshot(collection(db, 'feed')"), 'home must subscribe to the public feed collection');
  assert.ok(feed.includes('isLiveStatus(e.match.status)') && feed.includes('isCompletedStatus(e.match.status)'));
  assert.ok(app.includes('<Route path="/mine" element={<RequireSignIn><MyEvents /></RequireSignIn>}'));
  assert.ok(mine.includes('listMyEvents(user)'), 'my events must list only the signed-in account’s events');
  assert.ok(store.includes("where('tournament.ownerUid', '==', u.uid)"));
  assert.ok(store.includes("batch.set(doc(db, 'feed', id)"), 'writes must publish to the lightweight feed');
  assert.ok(!feed.includes('pin') && !feed.includes('scorerInvites'), 'public feed must not include PINs');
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

test('public feed projection carries scores and results without PINs or players', () => {
  const doc = feedFromDb({
    tournament: { id: 't1', slug: 'cup-2026', nameEn: 'Cup 2026', nameTe: 'కప్ 2026', kind: 'match', village: '', startDate: '', endDate: '', oversPerMatch: 10, pointsWin: 2, pointsTie: 1, pointsLoss: 0, adminPin: '9999', createdAt: '' },
    teams: [
      { id: 'a', name: 'Alpha XI', shortName: 'ALP', color: '#047857' },
      { id: 'b', name: 'Beta XI', shortName: 'BET', color: '#F59E0B' },
    ],
    players: [],
    matches: [
      { id: 'm1', matchNumber: 1, teamAId: 'a', teamBId: 'b', scheduledAt: '2026-12-24T10:00:00.000Z', status: 'live', scorerPin: '4321', venue: 'Ground 1', oversLimit: 10 },
      { id: 'm2', matchNumber: 2, teamAId: 'a', teamBId: 'b', scheduledAt: '2026-12-25T10:00:00.000Z', status: 'upcoming', scorerPin: '4321', venue: '', oversLimit: 10 },
      { id: 'm3', matchNumber: 3, teamAId: 'a', teamBId: 'b', scheduledAt: '2026-12-26T10:00:00.000Z', status: 'completed', scorerPin: '4321', venue: '', oversLimit: 10 },
    ],
    states: {
      m1: { matchId: 'm1', status: 'live', score: 45, wickets: 2, oversCompleted: 5, ballsInOver: 1, battingTeamId: 'a', bowlingTeamId: 'b', target: 93, currentOverBalls: [], extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 }, battingCard: [], bowlingCard: [], lastUpdatedAt: '2026-12-24T10:30:00.000Z' },
      m3: { matchId: 'm3', status: 'completed', score: 92, wickets: 2, oversCompleted: 10, ballsInOver: 0, battingTeamId: 'a', bowlingTeamId: 'b', resultTextEn: 'ALP won by 3 runs', currentOverBalls: [], extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 }, battingCard: [], bowlingCard: [], lastUpdatedAt: '2026-12-26T11:30:00.000Z' },
    },
    points: [],
  });
  assert.equal(doc.slug, 'cup-2026');
  assert.equal(doc.kind, 'match');
  assert.equal(doc.matches.length, 3);
  assert.ok(doc.matches.filter(m => isLiveStatus(m.status)).some(m => m.score === 45 && m.battingTeamName === 'Alpha XI'));
  assert.equal(doc.matches.filter(m => m.status === 'upcoming').length, 1);
  assert.ok(doc.matches.filter(m => isCompletedStatus(m.status)).some(m => m.resultTextEn === 'ALP won by 3 runs'));
  assert.ok(!JSON.stringify(doc).includes('4321') && !JSON.stringify(doc).includes('9999'));
  assert.equal(normalizeFeed({ slug: 'x' }).matches.length, 0);
  assert.equal(normalizeFeed(null), null);
});

test('viewer scoreboard clearly labels both batters and the bowler, with accurate scorecards', () => {
  const matchLive = readFileSync(new URL('../src/pages/MatchLive.tsx', import.meta.url), 'utf8');
  const scorecard = readFileSync(new URL('../src/lib/scorecard.ts', import.meta.url), 'utf8');
  const scoring = readFileSync(new URL('../src/lib/scoring.ts', import.meta.url), 'utf8');
  const firebase = readFileSync(new URL('../src/lib/firebase.ts', import.meta.url), 'utf8');
  assert.match(matchLive, /<span className="eyebrow">\{t\('striker'\)\}<\/span>/);
  assert.match(matchLive, /<span className="eyebrow">\{t\('nonStriker'\)\}<\/span>/);
  assert.match(matchLive, /<span className="eyebrow">\{t\('bowler'\)\}<\/span>/);
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.crease-strip { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));'), 'crease strip must stay one row with 3 columns');
  assert.ok(!/\.crease-strip \{ grid-template-columns: 1fr/.test(css), 'crease strip must never collapse into multiple rows');
  assert.ok(!matchLive.includes('hero-chase'), 'remove the duplicate target/need chase banner');
  assert.equal((matchLive.match(/\{t\('need'\)\}/g) ?? []).length, 1, 'need runs should be shown once');
  assert.ok(matchLive.includes('displayBattingCard(state)') && matchLive.includes('displayBowlingCard(state)'));
  assert.ok(
    matchLive.indexOf('className="crease-strip"') < matchLive.indexOf('className="stat-strip"')
    && matchLive.indexOf('className="crease-strip"') < matchLive.indexOf('className="balls-row"'),
    'striker, non-striker and bowler must appear at the top of the card above target and balls',
  );
  assert.ok(scorecard.includes('live crease figures authoritative'), 'scorecard must prioritise live crease stats');
  assert.ok(scoring.includes('pushCurrentPlayersToCards(next);'), 'cards must be synced on every ball');
  assert.ok(firebase.includes('memoryLocalCache()'), 'avoid stale cached demo scores/names');
});

console.log('\nAll scorer helper and access checks passed.');
