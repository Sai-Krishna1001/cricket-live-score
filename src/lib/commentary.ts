import type { BallEvent, Lang, MatchState, WicketKind } from './types';
import { dialogueFor } from './dialogues.ts';

/** Optional, additive AI commentary layer (Ollama). Scoring never depends on it. */
export type CommentaryRegion = 'auto' | 'telangana' | 'andhra' | 'tamil' | 'neutral';
export type ResolvedRegion = Exclude<CommentaryRegion, 'auto'>;

export type CommentaryConfig = {
  enabled: boolean;
  url: string;
  model: string;
  region: CommentaryRegion;
  /** Clean local cinema-style dialogue matched to the ball movement. */
  cinema: boolean;
};

export type BallContext = {
  ball: BallEvent;
  batter: string;
  bowler: string;
  nonStriker?: string;
  outName?: string;
  newBatter?: string;
  wicketKind?: WicketKind;
  overLabel: string;
  phase: 'powerplay' | 'middle' | 'death';
  scoreBefore: string;
  scoreAfter: string;
  target?: number;
  innings: 1 | 2;
  recentLabels: string[];
  lang: Lang;
  location: string;
  region: ResolvedRegion;
};

type RegionProfile = {
  labelEn: string;
  labelTe: string;
  /** Geographic hints used for auto-detection from tournament village / match venue. */
  hints: string[];
};

/** Curated, respectful village-announcer vocabulary. No slang that mocks or insults anyone. */
export const REGION_PROFILES: Record<ResolvedRegion, RegionProfile> = {
  telangana: {
    labelEn: 'Telangana',
    labelTe: 'తెలంగాణ',
    hints: [
      'telangana', 'తెలంగాణ', 'hyderabad', 'హైదరాబాద్', 'warangal', 'వరంగల్',
      'karimnagar', 'కరీంనగర్', 'khammam', 'ఖమ్మం', 'nizamabad', 'నిజామాబాద్',
      'adilabad', 'మహబూబ్', 'nalgonda', 'నల్గొండ', 'medak', 'సిద్దిపేట',
      'jayashankar', 'bhupalpally', 'narayanpet', 'mahabubabad', 'ramagundam', 'siddipet',
    ],
  },
  andhra: {
    labelEn: 'Andhra',
    labelTe: 'ఆంధ్ర',
    hints: [
      'andhra', 'ఆంధ్ర', 'visakhapatnam', 'vizag', 'vijayawada', 'విజయవాడ',
      'guntur', 'గుంటూరు', 'tirupati', 'తిరుపతి', 'nellore', 'నెల్లూరు',
      'kakinada', 'కాకినాడ', 'rajahmundry', 'రాజమండ్రి', 'kadapa', 'అనంతపురం',
      'kurnool', 'కర్నూలు', 'machilipatnam', 'eluru', 'ongole', 'chittoor',
      'srikakulam', 'vizianagaram', 'west godavari', 'east godavari',
    ],
  },
  tamil: {
    labelEn: 'Tamil Nadu',
    labelTe: 'తమిళనాడు',
    hints: [
      'tamil', 'தமிழ்', 'chennai', 'madurai', 'coimbatore', 'trichy',
      'tiruchirappalli', 'salem', 'erode', 'thanjavur', 'vellore',
      'கிராமம்', 'ஊர்',
    ],
  },
  neutral: {
    labelEn: 'Village broadcast',
    labelTe: 'ఊరి వ్యాఖ్యానం',
    hints: [],
  },
};

export function resolveRegion(choice: CommentaryRegion, location = ''): ResolvedRegion {
  if (choice !== 'auto') return choice;
  const text = `${location}`.toLowerCase();
  if (!text.trim()) return 'neutral';
  for (const id of ['telangana', 'andhra', 'tamil'] as const) {
    if (REGION_PROFILES[id].hints.some(h => text.includes(h))) return id;
  }
  return 'neutral';
}

export function regionLabel(region: ResolvedRegion, lang: Lang): string {
  const p = REGION_PROFILES[region];
  return lang === 'te' ? p.labelTe : p.labelEn;
}

/** Local cinema-style line for this ball's movement, when the organiser keeps Cinema on. */
function cinemaTail(ctx: BallContext, config: CommentaryConfig): string {
  if (!config.cinema) return '';
  return dialogueFor(ctx.ball, ctx.region, ctx.lang)?.line ?? '';
}

const CONFIG_KEY = 'pcl_commentary_v1';
export const COMMENTARY_EVENT = 'cricket:commentary-config';

const env = import.meta.env;
const DEFAULT_URL = (env?.VITE_OLLAMA_URL as string | undefined)?.trim() || 'http://localhost:11434';
const DEFAULT_MODEL = (env?.VITE_OLLAMA_MODEL as string | undefined)?.trim() || 'llama3.1:8b';

export const COMMENTARY_REGIONS: CommentaryRegion[] = ['auto', 'telangana', 'andhra', 'tamil', 'neutral'];

function defaults(): CommentaryConfig {
  return { enabled: true, url: DEFAULT_URL, model: DEFAULT_MODEL, region: 'auto', cinema: true };
}

export function getCommentaryConfig(): CommentaryConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return defaults();
    const parsed = JSON.parse(raw) as Partial<CommentaryConfig>;
    const base = defaults();
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : base.enabled,
      url: typeof parsed.url === 'string' && parsed.url.trim() ? parsed.url.trim().replace(/\/+$/, '') : base.url,
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : base.model,
      region: parsed.region && COMMENTARY_REGIONS.includes(parsed.region) ? parsed.region : base.region,
      cinema: typeof parsed.cinema === 'boolean' ? parsed.cinema : base.cinema,
    };
  } catch {
    return defaults();
  }
}

export function saveCommentaryConfig(patch: Partial<CommentaryConfig>): CommentaryConfig {
  const next = { ...getCommentaryConfig(), ...patch };
  next.url = next.url.trim().replace(/\/+$/, '');
  next.model = next.model.trim();
  try { localStorage.setItem(CONFIG_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(COMMENTARY_EVENT, { detail: next }));
  return next;
}

/** Build the exact facts of a ball from the score immediately before and after it. */
export function buildBallContext(
  ball: BallEvent,
  before: MatchState,
  after: MatchState,
  lang: Lang,
  oversLimit?: number,
  location = '',
  regionChoice: CommentaryRegion = 'auto',
): BallContext {
  const legalBefore = before.oversCompleted * 6 + before.ballsInOver;
  const over = Math.floor(legalBefore / 6);
  const ballInOver = (legalBefore % 6) + 1;
  const limit = after.revision?.oversLimit ?? oversLimit;
  return {
    ball,
    batter: before.striker?.name ?? ball.wicket?.outName ?? 'the batter',
    bowler: before.bowler?.name ?? 'the bowler',
    nonStriker: before.nonStriker?.name,
    outName: ball.wicket?.outName,
    newBatter: ball.wicket?.newName,
    wicketKind: ball.wicket?.kind,
    overLabel: `${over}.${ballInOver}${ball.legalBall ? '' : ` (${ball.label})`}`,
    phase: limit && over >= limit - 2 ? 'death' : over < 2 ? 'powerplay' : 'middle',
    scoreBefore: `${before.score}/${before.wickets}`,
    scoreAfter: `${after.score}/${after.wickets}`,
    target: after.target,
    innings: ball.innings,
    recentLabels: (after.ballEvents ?? []).slice(-5, -1).map(b => b.label),
    lang,
    location,
    region: resolveRegion(regionChoice, location),
  };
}

const WICKET_WORDS: Record<WicketKind, { en: string; te: string }> = {
  out: { en: 'out', te: 'అవుట్' },
  bowled: { en: 'bowled', te: 'బౌల్డ్' },
  caught: { en: 'caught', te: 'క్యాచ్' },
  run_out: { en: 'run out', te: 'రన్ అవుట్' },
  lbw: { en: 'LBW', te: 'LBW' },
  stumped: { en: 'stumped', te: 'స్టంప్డ్' },
  hit_wicket: { en: 'hit wicket', te: 'హిట్ వికెట్' },
  retired_hurt: { en: 'retired hurt', te: 'గాయపడి వెళ్లాడు' },
  retired_out: { en: 'retired out', te: 'రిటైర్డ్ అవుట్' },
};

/** Instant, offline-safe line. Used until Ollama replies (or when AI is turned off). */
export function fallbackCommentary(ctx: BallContext, config: CommentaryConfig = getCommentaryConfig()): string {
  const { ball, batter, bowler, outName, wicketKind, lang, scoreAfter } = ctx;
  const te = lang === 'te';
  const who = outName || batter;
  const cheer = cinemaTail(ctx, config);
  const norm = (s: string) => s.toLowerCase().replace(/[.!?]/g, '').trim();
  const finish = (line: string) => (cheer && !norm(line).includes(norm(cheer)) ? `${line} ${cheer}` : line);

  if (ball.wicket?.isWicket) {
    const kind = wicketKind ?? 'out';
    if (te) {
      if (kind === 'bowled') return finish(`వికెట్! ${bowler} ${who}ని బౌల్డ్ చేశాడు — స్టంప్స్ ఎగిరాయి!`);
      if (kind === 'caught') return finish(`వికెట్! ${who} క్యాచ్ ఇచ్చాడు, ${bowler}కి బ్రేక్‍త్రూ!`);
      if (kind === 'lbw') return finish(`LBW! ${bowler} ${who}ని ఫ్రంట్‍లో ట్రాప్ చేశాడు!`);
      if (kind === 'run_out') return finish(`రన్ అవుట్! ${who} కొంచెం తడబడ్డాడు — ఫీల్డింగ్ బాగుంది.`);
      return finish(`వికెట్! ${who} ${WICKET_WORDS[kind].te} — స్కోరు ${scoreAfter}.`);
    }
    if (kind === 'bowled') return finish(`Bowled! ${bowler} crashes through ${who}'s defence — the stumps fly!`);
    if (kind === 'caught') return finish(`Caught! ${who} holes out and ${bowler} gets the breakthrough!`);
    if (kind === 'lbw') return finish(`LBW! ${bowler} traps ${who} right in front — the appeal is upheld!`);
    if (kind === 'run_out') return finish(`Run out! ${who} is caught short — sharp fielding ends the stand.`);
    if (kind === 'stumped') return finish(`Stumped! ${who} steps out, misses, and the bails are off in a flash.`);
    return finish(`Wicket! ${who} is ${WICKET_WORDS[kind].en} — ${scoreAfter} now.`);
  }

  switch (ball.type) {
    case 'wide':
      return finish(te ? `వైడ్ బంతి ${bowler} వేశాడు — ఒక ఎక్స్‍ట్రా పరుగు.` : `Wide from ${bowler} — an extra run to the total.`);
    case 'noball':
      return finish(te
        ? `నో బాల్! ${bowler} ఓవర్‍స్టెప్ అయ్యాడు${ball.runsBat ? `, ${batter} ${ball.runsBat} పరుగులు కొట్టాడు` : ''}.`
        : `No-ball from ${bowler}!${ball.runsBat ? ` ${batter} cashes in for ${ball.runsBat} run${ball.runsBat === 1 ? '' : 's'}.` : ' An extra run awarded.'}`);
    case 'bye':
      return finish(te ? `${ball.totalRuns} బై పరుగులు — బ్యాటర్లు పరుగెత్తారు.` : `${ball.totalRuns} bye${ball.totalRuns === 1 ? '' : 's'} — quick running as the ball beats the keeper.`);
    case 'legbye':
      return finish(te ? `${ball.totalRuns} లెగ్ బై — పాదానికి తగిలి పరుగులు వచ్చాయి.` : `${ball.totalRuns} leg-bye${ball.totalRuns === 1 ? '' : 's'} — off the pad and they scamper through.`);
    default: {
      const runs = ball.totalRuns;
      if (runs === 0) return finish(te ? `డాట్ బంతి! ${bowler} ${batter}ని ఆపాడు, పరుగు రాలేదు.` : `Dot ball! ${bowler} keeps it tight to ${batter} — no run.`);
      if (runs === 4) return finish(te ? `ఫోర్! ${batter} గ్యాప్‍లోకి ఆడి బౌండరీ కొట్టాడు!` : `FOUR! ${batter} pierces the gap and races to the boundary!`);
      if (runs === 6) return finish(te ? `సిక్స్! ${batter} ${bowler}ని గాల్లోకి లిఫ్ట్ చేశాడు — బౌండరీ దాటింది!` : `SIX! ${batter} launches ${bowler} over the ropes — magnificent!`);
      if (te) return finish(`${batter} ${runs} పరుగులు తీశాడు — స్కోరు ${scoreAfter}.`);
      return finish(`${batter} works it away for ${runs} — smart running, ${scoreAfter}.`);
    }
  }
}

/** Truthful, name-free line for legacy balls that predate saved commentary. */
export function describeBallOnly(ball: BallEvent, lang: Lang): string {
  const te = lang === 'te';
  if (ball.wicket?.isWicket) {
    const kind = ball.wicket.kind;
    const word = WICKET_WORDS[kind][lang];
    return te ? `వికెట్ — ${word} (${ball.totalRuns} పరుగులు).` : `Wicket — ${word}${ball.totalRuns ? `, ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} completed` : ''}.`;
  }
  if (ball.type === 'wide') return te ? `వైడ్ — ${ball.totalRuns} ఎక్స్‍ట్రా పరుగులు.` : `Wide — ${ball.totalRuns} extra run${ball.totalRuns === 1 ? '' : 's'}.`;
  if (ball.type === 'noball') return te ? `నో బాల్ — ${ball.totalRuns} పరుగులు.` : `No-ball — ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}.`;
  if (ball.type === 'bye' || ball.type === 'legbye') {
    const name = ball.type === 'bye' ? (te ? 'బై' : 'bye') : (te ? 'లెగ్ బై' : 'leg-bye');
    return te ? `${ball.totalRuns} ${name} పరుగులు.` : `${ball.totalRuns} ${name}${ball.totalRuns === 1 ? '' : 's'}.`;
  }
  if (ball.totalRuns === 4) return te ? 'బౌండరీ — ఫోర్ పరుగులు!' : 'Boundary — FOUR runs!';
  if (ball.totalRuns === 6) return te ? 'బౌండరీ — సిక్స్ పరుగులు!' : 'Over the ropes — SIX runs!';
  if (ball.totalRuns === 0) return te ? 'డాట్ బంతి — పరుగు రాలేదు.' : 'Dot ball — no run.';
  return te ? `${ball.totalRuns} పరుగులు.` : `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}.`;
}

/** Basic, simple English prompt. The app adds the score headline and local cinema dialogue. */
const SYSTEM_PROMPT = [
  'You write ONE short, simple English clause (max 9 words) that names the batter or bowler from the JSON and describes this ball.',
  'Use easy words. The app already adds the score headline and a local cinema dialogue, so do NOT add cheers, slogans, film quotes, runs, wicket labels, or umpire signals.',
  'NEVER describe what a cricket ball is. Use ONLY the exact player names and ball type from the JSON.',
  'Be kind and family-friendly: no bad words, no insults, no mocking, no caste or religion remarks.',
  'NEVER invent fielders, field positions, bowling length, team names, or score maths.',
  'No emoji, no quotes, no markdown. Return JSON: {"clause":"..."}',
  'Example: {"type":"run","runs":4,"batter":"Ravi","bowler":"Suresh"} => {"clause":"Ravi plays a clean shot off Suresh."}',
  'Example: {"type":"wicket","wicket":"bowled","outBatter":"Ravi","bowler":"Suresh"} => {"clause":"Suresh beats Ravi with a straight delivery."}',
  'Example: {"type":"wide","batter":"Ravi","bowler":"Suresh"} => {"clause":"Suresh bowls too wide for Ravi."}',
].join(' ');

/** Deterministic opening token that keeps the model factually anchored. */
function headlineFor(ctx: BallContext): string {
  const { ball, lang, wicketKind, outName } = ctx;
  const te = lang === 'te';
  if (ball.wicket?.isWicket) {
    const word = wicketKind ? WICKET_WORDS[wicketKind][lang] : (te ? 'అవుట్' : 'out');
    return `${te ? 'వికెట్!' : 'WICKET!'} ${outName ?? ''} ${word}.`.replace(/\s+/g, ' ');
  }
  switch (ball.type) {
    case 'wide': return te ? 'వైడ్!' : 'Wide!';
    case 'noball': return te ? 'నో బాల్!' : 'No-ball!';
    case 'bye': return te ? `${ball.totalRuns} బై —` : `${ball.totalRuns} bye${ball.totalRuns === 1 ? '' : 's'} —`;
    case 'legbye': return te ? `${ball.totalRuns} లెగ్ బై —` : `${ball.totalRuns} leg-bye${ball.totalRuns === 1 ? '' : 's'} —`;
    default:
      if (ball.totalRuns === 4) return te ? 'ఫోర్!' : 'FOUR!';
      if (ball.totalRuns === 6) return te ? 'సిక్స్!' : 'SIX!';
      if (ball.totalRuns === 0) return te ? 'డాట్ బంతి!' : 'Dot ball!';
      return te ? `${ball.totalRuns} పరుగులు —` : `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} —`;
  }
}

/** Output guard: small local models sometimes invent field names or repeat the score call.
 *  Reject those clauses so the deterministic, factually exact line is shown instead. */
const REPEAT_CALL = /\b(four|six|dot ball|no[- ]?ball|wide ball|leg[- ]?byes?|byes?)\b/i;

const FORBIDDEN_CLAUSE = /\b(mid[- ]?wicket|mid[- ]?off|mid[- ]?on|fine leg|square leg|third man|long on|long off|point|cover|keeper|slips|slip|gully|leg side|off side|down the leg|down leg|yorker|full[- ]?length|short ball|good length|breaks the stand|loose delivery|free hit|extras added|a beauty|start the over|first delivery|leather|hard ball|umpire|Australian|India|England|Pakistan|IPL|World Cup)\b/i;

/** Family-friendly guard: reject profanity, insults, and unkind personal remarks in any supported script. */
const BAD_WORDS = /\b(fuck|fucking|shit|bullshit|bastard|bloody|asshole|bitch|idiot|stupid|moron|dumb|loser|pathetic|useless|bakwaas|bakra|chutiya|mader|sala|harami|kamina|pagal|bewakoof|mookur|mookuru)\b|(చెత్త|మూర్ఖ|పిచ్చి|అవమాన|బాస్టర్డ్|ఫక్|శిట్|బద్ధకం|అధఃపాతాళం)|(செத்த|மூர்க்க|பித்த|அவமான|கேவல|துப்பு|இழிவு)/i;

/** Public guard used to verify commentary stays respectful in every script. */
export function hasBadWords(text: string): boolean {
  return BAD_WORDS.test(text);
}

function cleanClause(raw: string): string | null {
  let text = raw.trim();
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (typeof parsed.clause === 'string') text = parsed.clause;
      else if (typeof parsed.line === 'string') text = parsed.line;
      else if (typeof parsed.text === 'string') text = parsed.text;
      else if (typeof parsed.commentary === 'string') text = parsed.commentary;
    } catch { /* fall through to plain text */ }
  }
  text = text.replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 140 || FORBIDDEN_CLAUSE.test(text) || REPEAT_CALL.test(text) || hasBadWords(text)) return null;
  // Reject leaked JSON fragments and any non-English script; local-language lines come from the cinema bank.
  if (/[{}]|"clause"|"line"|[\u0C00-\u0C7F\u0B80-\u0BFF]/.test(text)) return null;
  return text;
}

/** Deterministic score headline + simple English AI clause + local cinema dialogue. */
function composeLine(ctx: BallContext, clause: string | null, config: CommentaryConfig): string | null {
  const headline = headlineFor(ctx);
  if (!clause) return null;
  const rawTail = cinemaTail(ctx, config);
  const norm = (s: string) => s.toLowerCase().replace(/[.!?]/g, '').trim();
  const tail = rawTail && !norm(`${headline} ${clause}`).includes(norm(rawTail)) ? rawTail : '';
  // Never cut a sentence mid-clause: if too long, use the curated local fallback line instead.
  const words = clause.split(/\s+/);
  if (words.length > (tail ? 8 : 14)) return null;
  const clean = words.join(' ').replace(/[,;:\s]+$/, '');
  if (!clean || clean.toLowerCase().startsWith(headline.toLowerCase())) return `${headline}${tail ? ` ${tail}` : ''}`;
  return `${headline} ${clean}${tail ? ` ${tail}` : ''}`;
}

/** Ask the configured Ollama endpoint for one commentary line. Never throws. */
export async function generateBallCommentary(ctx: BallContext, config = getCommentaryConfig()): Promise<string | null> {
  if (!config.enabled || !config.url) return null;
  // Ollama only supplies a simple English ball clause; local-language cinema lines come from the curated bank.
  if (ctx.lang !== 'en') return null;
  const facts = {
    headline: headlineFor(ctx),
    over: ctx.overLabel,
    innings: ctx.innings,
    phase: ctx.phase,
    bowler: ctx.bowler,
    batter: ctx.batter,
    ballLabel: ctx.ball.label,
    type: ctx.ball.type,
    runs: ctx.ball.totalRuns,
    legalBall: ctx.ball.legalBall,
    wicket: ctx.wicketKind ? WICKET_WORDS[ctx.wicketKind][ctx.lang] : null,
    outBatter: ctx.outName ?? null,
    newBatter: ctx.newBatter ?? null,
    recentBalls: ctx.recentLabels,
  };
  try {
    const res = await fetch(`${config.url}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        stream: false,
        format: 'json',
        options: { temperature: 0.3, num_predict: 60, repeat_penalty: 1.1 },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify(facts) },
        ],
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = await res.json() as { message?: { content?: string } };
    let clause = cleanClause(data.message?.content ?? '');
    // Ground the line in an exact scorecard name (also stops generic filler and mangled Telugu names).
    if (clause) {
      const names = [ctx.batter, ctx.bowler, ctx.outName, ctx.newBatter]
        .filter((n): n is string => Boolean(n)).map(n => n.toLowerCase());
      if (!names.some(n => clause!.toLowerCase().includes(n))) clause = null;
    }
    return composeLine(ctx, clause, config);
  } catch {
    return null;
  }
}

/** Serial queue so a fast scorer never floods a local Ollama instance. */
let queue: Promise<void> = Promise.resolve();
export function enqueueCommentary(task: () => Promise<void>): Promise<void> {
  const next = queue.then(task, task);
  queue = next.catch(() => { /* keep queue alive */ });
  return next;
}
