/**
 * Quality harness for the exact Ollama prompt used by the app (src/lib/commentary.ts).
 * Run with Ollama serving locally:
 *   OLLAMA_MODEL=llama3.2 pnpm test:commentary
 *   ONLY=boundary LANG=te OLLAMA_MODEL=llama3.1:8b pnpm test:commentary
 *   REGION=andhra LOCATION='Vijayawada Ground' pnpm test:commentary
 */
import {
  buildBallContext, fallbackCommentary, generateBallCommentary, getCommentaryConfig,
  hasBadWords, regionLabel, resolveRegion,
} from '../src/lib/commentary.ts';
import { CINEMA_DIALOGUES, dialogueFor } from '../src/lib/dialogues.ts';

const config = { ...getCommentaryConfig(), ...(process.env.OLLAMA_URL ? { url: process.env.OLLAMA_URL } : {}) };
if (process.env.OLLAMA_MODEL) config.model = process.env.OLLAMA_MODEL;
if (process.env.REGION && ['auto', 'telangana', 'andhra', 'tamil', 'neutral'].includes(process.env.REGION)) {
  config.region = process.env.REGION;
}
config.enabled = true;
config.cinema = process.env.CINEMA !== '0';
const location = process.env.LOCATION ?? 'Warangal, Telangana';
const lang = process.env.LANG === 'te' ? 'te' : 'en';
const only = process.env.ONLY?.toLowerCase();

function state(patch = {}) {
  return {
    matchId: 'm1', status: 'live', innings: 2, battingTeamId: 'team-a', bowlingTeamId: 'team-b',
    score: 96, wickets: 3, oversCompleted: 17, ballsInOver: 2, target: 112,
    striker: { playerId: 'p1', name: 'Ravi', runs: 42, balls: 30, fours: 3, sixes: 1 },
    nonStriker: { playerId: 'p2', name: 'Kumar', runs: 18, balls: 16, fours: 1, sixes: 0 },
    bowler: { playerId: 'p4', name: 'Suresh', overs: 3, balls: 2, maidens: 0, runs: 21, wickets: 1 },
    ballEvents: [], ...patch,
  };
}

/** Each case uses the real BallEvent shape produced by applyBall(). */
const cases = [
  {
    name: 'boundary-four', tag: 'boundary',
    before: state(),
    ball: { id: 'c1', innings: 2, seq: 1, type: 'run', runsBat: 4, runsExtra: 0, totalRuns: 4, legalBall: true, label: '4', timestamp: new Date().toISOString() },
    afterScore: 100, afterWickets: 3,
    check: { must: ['Ravi'], mustAny: [['4', 'FOUR', 'ఫోర్']], maxWords: 19 },
  },
  {
    name: 'six-death-overs-chase', tag: 'boundary',
    before: state({ score: 106, oversCompleted: 18, ballsInOver: 4 }),
    ball: { id: 'c2', innings: 2, seq: 2, type: 'run', runsBat: 6, runsExtra: 0, totalRuns: 6, legalBall: true, label: '6', timestamp: new Date().toISOString() },
    afterScore: 112, afterWickets: 3, oversLimit: 20,
    check: { must: ['Ravi'], mustAny: [['6', 'SIX', 'సిక్స్']], maxWords: 19 },
  },
  {
    name: 'wicket-bowled', tag: 'wicket',
    before: state(),
    ball: {
      id: 'c3', innings: 2, seq: 3, type: 'wicket', runsBat: 0, runsExtra: 0, totalRuns: 0, legalBall: true, label: 'B',
      wicket: { isWicket: true, kind: 'bowled', outName: 'Ravi', newName: 'Siva' },
      timestamp: new Date().toISOString(),
    },
    afterScore: 96, afterWickets: 4,
    check: { must: ['Ravi'], mustAny: [['Suresh', 'సురేష్']], maxWords: 19 },
  },
  {
    name: 'wicket-run-out-with-runs', tag: 'wicket',
    before: state(),
    ball: {
      id: 'c4', innings: 2, seq: 4, type: 'wicket', runsBat: 2, runsExtra: 0, totalRuns: 2, legalBall: true, label: 'RO+2',
      wicket: { isWicket: true, kind: 'run_out', outName: 'Kumar', newName: 'Siva' },
      timestamp: new Date().toISOString(),
    },
    afterScore: 98, afterWickets: 4,
    check: { must: ['Kumar'], maxWords: 19 },
  },
  {
    name: 'wide-extra', tag: 'extra',
    before: state(),
    ball: { id: 'c5', innings: 2, seq: 5, type: 'wide', runsBat: 0, runsExtra: 1, totalRuns: 1, legalBall: false, label: 'Wd', timestamp: new Date().toISOString() },
    afterScore: 97, afterWickets: 3,
    check: { mustAny: [['Wide', 'వైడ్']], maxWords: 19 },
  },
  {
    name: 'no-ball-with-bat-runs', tag: 'extra',
    before: state(),
    ball: { id: 'c6', innings: 2, seq: 6, type: 'noball', runsBat: 2, runsExtra: 1, totalRuns: 3, legalBall: false, label: 'Nb+2', timestamp: new Date().toISOString() },
    afterScore: 99, afterWickets: 3,
    check: { mustAny: [['No-ball', 'నో బాల్']], maxWords: 19 },
  },
  {
    name: 'dot-ball-powerplay', tag: 'dot',
    before: state({ score: 18, wickets: 0, oversCompleted: 1, ballsInOver: 1 }),
    ball: { id: 'c7', innings: 2, seq: 7, type: 'run', runsBat: 0, runsExtra: 0, totalRuns: 0, legalBall: true, label: '0', timestamp: new Date().toISOString() },
    afterScore: 18, afterWickets: 0, oversLimit: 20,
    check: { mustAny: [['Ravi', 'Suresh']], maxWords: 19 },
  },
  {
    name: 'single-running', tag: 'run',
    before: state(),
    ball: { id: 'c8', innings: 2, seq: 8, type: 'run', runsBat: 1, runsExtra: 0, totalRuns: 1, legalBall: true, label: '1', timestamp: new Date().toISOString() },
    afterScore: 97, afterWickets: 3,
    check: { must: ['Ravi'], mustAny: [['1 run', '1 పరుగులు', 'for 1']], maxWords: 19 },
  },
  {
    name: 'leg-bye', tag: 'extra',
    before: state(),
    ball: { id: 'c9', innings: 2, seq: 9, type: 'legbye', runsBat: 0, runsExtra: 2, totalRuns: 2, legalBall: true, label: 'Lb2', timestamp: new Date().toISOString() },
    afterScore: 98, afterWickets: 3,
    check: { mustAny: [['2 leg-bye', '2 లెగ్ బై']], maxWords: 19 },
  },
  {
    name: 'telugu-boundary', tag: 'boundary', lang: 'te',
    before: state(),
    ball: { id: 'c10', innings: 2, seq: 10, type: 'run', runsBat: 4, runsExtra: 0, totalRuns: 4, legalBall: true, label: '4', timestamp: new Date().toISOString() },
    afterScore: 100, afterWickets: 3,
    check: { mustAny: [['Ravi', 'రవి'], ['4', 'FOUR', 'ఫోర్']], maxWords: 19 },
  },
];

/** Common hallucinations small local models add when not grounded. */
const HALLUCINATION_TERMS = [
  'Australian', 'India', 'England', 'Pakistan', 'IPL', 'World Cup',
  'mid-wicket', 'mid-off', 'mid-on', 'fine leg', 'third man', 'point', 'cover drive', 'slips',
  'yorker', 'full length', 'short ball', 'good length', 'lands it short', 'leg side', 'off side',
  'breaks the stand', 'loose delivery', 'target',
];

/** Offline checks: region auto-detection and the family-friendly bad-word guard. */
const regionChecks = [
  ['Warangal, Telangana', 'telangana'],
  ['Vijayawada Ground', 'andhra'],
  ['Madurai Village', 'tamil'],
  ['Our Village · Ground 1', 'neutral'],
];
for (const [place, expected] of regionChecks) {
  const got = resolveRegion('auto', place);
  if (got !== expected) {
    console.error(`FAIL region detection: "${place}" => ${got}, expected ${expected}`);
    process.exit(1);
  }
}
const badClause = '{"clause":"Ravi is an idiot, what a stupid shot"}';
const realFetch = globalThis.fetch;
globalThis.fetch = async () => ({ ok: true, json: async () => ({ message: { content: badClause } }) });
const probeBall = cases[0].ball;
const probeAfter = { ...cases[0].before, score: 100, ballEvents: [probeBall] };
const probeCtx = buildBallContext(probeBall, cases[0].before, probeAfter, 'en', undefined, location, config.region);
const badResult = await generateBallCommentary(probeCtx, config);
if (badResult !== null || !hasBadWords('what a stupid shot')) {
  console.error('FAIL family-friendly guard did not reject bad clause');
  process.exit(1);
}
globalThis.fetch = realFetch;
for (const [region, bank] of Object.entries(CINEMA_DIALOGUES)) {
  for (const [l, moments] of Object.entries(bank)) {
    for (const [moment, entries] of Object.entries(moments)) {
      for (const d of entries) {
        if (hasBadWords(d.line)) {
          console.error(`FAIL cinema bank bad word: ${region}/${l}/${moment}: ${d.line}`);
          process.exit(1);
        }
      }
    }
  }
}
console.log(`Offline checks PASS: 4 region detections + bad-word guard + ${Object.keys(CINEMA_DIALOGUES).length}-region clean cinema bank\n`);
console.log(`Local cinema line for 4 / 6 / wicket / dot: ${['c1', 'c2', 'c3', 'c7'].map(id => dialogueFor(cases.find(c => c.ball.id === id).ball, resolveRegion(config.region, location), 'en')?.line).join(' | ')}\n`);

const runnable = cases.filter(c => (!only || c.name.includes(only) || c.tag === only) && (c.lang ?? lang) === lang);
if (!runnable.length) {
  console.error('No cases matched. Try ONLY=boundary|wicket|extra|dot LANG=en|te');
  process.exit(1);
}

console.log(`Model: ${config.model} @ ${config.url} | Language: ${lang} | Region: ${regionLabel(resolveRegion(config.region, location), lang)} (${location}) | Cases: ${runnable.length}\n`);
let passed = 0;
let totalMs = 0;
let generated = 0;

for (const c of runnable) {
  const caseLang = c.lang ?? lang;
  const after = { ...c.before, score: c.afterScore, wickets: c.afterWickets, ballEvents: [...(c.before.ballEvents ?? []), c.ball] };
  const ctx = buildBallContext(c.ball, c.before, after, caseLang, c.oversLimit, location, config.region);
  const t0 = performance.now();
  const ai = await generateBallCommentary(ctx, config);
  const ms = Math.round(performance.now() - t0);
  totalMs += ms;
  const line = ai ?? fallbackCommentary(ctx, config);
  if (ai) generated += 1;

  const problems = [];
  const words = line.split(/\s+/).filter(Boolean);
  if (words.length > c.check.maxWords) problems.push(`${words.length} words > ${c.check.maxWords}`);
  for (const needle of c.check.must ?? []) {
    if (!line.toLowerCase().includes(needle.toLowerCase())) problems.push(`missing "${needle}"`);
  }
  for (const group of c.check.mustAny ?? []) {
    if (!group.some(needle => line.toLowerCase().includes(needle.toLowerCase()))) problems.push(`missing one of ${group.join('/')}`);
  }
  for (const term of HALLUCINATION_TERMS) {
    if (caseLang === 'en' && new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(line)) {
      problems.push(`hallucinated "${term}"`);
    }
  }
  if (hasBadWords(line)) problems.push('bad word / unkind language');
  if (/[#*_`]|[\u{1F300}-\u{1FAFF}]/u.test(line)) problems.push('markdown or emoji');
  if (!/[.!?]$/.test(line) && !line.endsWith('—')) problems.push('no sentence ending');

  if (!problems.length) passed += 1;
  console.log(`${problems.length ? 'FAIL' : 'PASS'} ${c.name} (${ms}ms, ${ai ? 'AI' : 'fallback'})`);
  console.log(`     ${line}`);
  if (problems.length) console.log(`     issues: ${problems.join('; ')}`);
  console.log(`     fallback: ${fallbackCommentary(ctx, config)}`);
  console.log('');
}

console.log(`Result: ${passed}/${runnable.length} passed | AI answered ${generated}/${runnable.length} | avg ${Math.round(totalMs / runnable.length)}ms`);
process.exit(passed === runnable.length ? 0 : 1);
