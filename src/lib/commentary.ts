import type { BallEvent, Lang, MatchState, WicketKind } from './types';

/** Optional, additive AI commentary layer (Ollama). Scoring never depends on it. */
export type CommentaryRegion = 'auto' | 'telangana' | 'andhra' | 'tamil' | 'neutral';
export type ResolvedRegion = Exclude<CommentaryRegion, 'auto'>;

export type CommentaryConfig = {
  enabled: boolean;
  url: string;
  model: string;
  region: CommentaryRegion;
  /** Off by default: general-purpose local models garble Telugu; enable with a Telugu-capable model. */
  teluguAi: boolean;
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
  persona: string;
  /** Geographic hints used for auto-detection from tournament village / match venue. */
  hints: string[];
  /** Approved, family-friendly local cheer words the model may use (never forced). */
  words: { en: string[]; te: string[] };
};

/** Curated, respectful village-announcer vocabulary. No slang that mocks or insults anyone. */
export const REGION_PROFILES: Record<ResolvedRegion, RegionProfile> = {
  telangana: {
    labelEn: 'Telangana',
    labelTe: 'తెలంగాణ',
    persona: 'A warm Telangana village ground announcer; lively, respectful and family-friendly.',
    hints: [
      'telangana', 'తెలంగాణ', 'hyderabad', 'హైదరాబాద్', 'warangal', 'వరంగల్',
      'karimnagar', 'కరీంనగర్', 'khammam', 'ఖమ్మం', 'nizamabad', 'నిజామాబాద్',
      'adilabad', 'మహబూబ్', 'nalgonda', 'నల్గొండ', 'medak', 'సిద్దిపేట',
      'jayashankar', 'bhupalpally', 'narayanpet', 'mahabubabad', 'ramagundam', 'siddipet',
    ],
    words: {
      en: ['Shabash!', 'What a moment!'],
      te: ['అదిరిపోయింది!', 'బాగుంది లే!', 'శభాష్!', 'ఊరంతా సందడి!'],
    },
  },
  andhra: {
    labelEn: 'Andhra',
    labelTe: 'ఆంధ్ర',
    persona: 'A cheerful Andhra village ground announcer; energetic, respectful and family-friendly.',
    hints: [
      'andhra', 'ఆంధ్ర', 'visakhapatnam', 'vizag', 'vijayawada', 'విజయవాడ',
      'guntur', 'గుంటూరు', 'tirupati', 'తిరుపతి', 'nellore', 'నెల్లూరు',
      'kakinada', 'కాకినాడ', 'rajahmundry', 'రాజమండ్రి', 'kadapa', 'అనంతపురం',
      'kurnool', 'కర్నూలు', 'machilipatnam', 'eluru', 'ongole', 'chittoor',
      'srikakulam', 'vizianagaram', 'west godavari', 'east godavari',
    ],
    words: {
      en: ['Shabash!', 'What a moment!'],
      te: ['బాగుందే!', 'అద్భుతమే!', 'శభాష్!', 'వావ్!'],
    },
  },
  tamil: {
    labelEn: 'Tamil Nadu',
    labelTe: 'తమిళనాడు',
    persona: 'A warm Tamil Nadu village ground announcer; upbeat, respectful and family-friendly.',
    hints: [
      'tamil', 'தமிழ்', 'chennai', 'madurai', 'coimbatore', 'trichy',
      'tiruchirappalli', 'salem', 'erode', 'thanjavur', 'vellore',
      'கிராமம்', 'ஊர்',
    ],
    words: {
      en: ['Shabash!', 'What a moment!'],
      te: ['శభాష్!', 'అద్భుతం!', 'బాగుంది!'],
    },
  },
  neutral: {
    labelEn: 'Village broadcast',
    labelTe: 'ఊరి వ్యాఖ్యానం',
    persona: 'A friendly village cricket announcer; clear, warm, respectful and family-friendly.',
    hints: [],
    words: {
      en: ['Shabash!', 'What a moment!', 'Well played!'],
      te: ['శభాష్!', 'అద్భుతం!', 'బాగుంది!'],
    },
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

function cheerFor(ctx: BallContext): string {
  const picks = REGION_PROFILES[ctx.region].words[ctx.lang];
  if (!picks.length) return '';
  const n = [...ctx.ball.id].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return picks[n % picks.length];
}

const CONFIG_KEY = 'pcl_commentary_v1';
export const COMMENTARY_EVENT = 'cricket:commentary-config';

const env = import.meta.env;
const DEFAULT_URL = (env?.VITE_OLLAMA_URL as string | undefined)?.trim() || 'http://localhost:11434';
const DEFAULT_MODEL = (env?.VITE_OLLAMA_MODEL as string | undefined)?.trim() || 'llama3.1:8b';

export const COMMENTARY_REGIONS: CommentaryRegion[] = ['auto', 'telangana', 'andhra', 'tamil', 'neutral'];

function defaults(): CommentaryConfig {
  return { enabled: true, url: DEFAULT_URL, model: DEFAULT_MODEL, region: 'auto', teluguAi: false };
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
      teluguAi: typeof parsed.teluguAi === 'boolean' ? parsed.teluguAi : base.teluguAi,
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
export function fallbackCommentary(ctx: BallContext): string {
  const { ball, batter, bowler, outName, wicketKind, lang, scoreAfter } = ctx;
  const te = lang === 'te';
  const who = outName || batter;
  // Local cheer only on big moments, so routine balls stay calm and factual.
  const cheer = ball.wicket?.isWicket || ball.totalRuns === 4 || ball.totalRuns === 6 ? cheerFor(ctx) : '';
  const finish = (line: string) => (cheer ? `${line} ${cheer}` : line);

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
      return te ? `వైడ్ బంతి ${bowler} వేశాడు — ఒక ఎక్స్‍ట్రా పరుగు.` : `Wide from ${bowler} — an extra run to the total.`;
    case 'noball':
      return te
        ? `నో బాల్! ${bowler} ఓవర్‍స్టెప్ అయ్యాడు${ball.runsBat ? `, ${batter} ${ball.runsBat} పరుగులు కొట్టాడు` : ''}.`
        : `No-ball from ${bowler}!${ball.runsBat ? ` ${batter} cashes in for ${ball.runsBat} run${ball.runsBat === 1 ? '' : 's'}.` : ' An extra run awarded.'}`;
    case 'bye':
      return te ? `${ball.totalRuns} బై పరుగులు — బ్యాటర్లు పరుగెత్తారు.` : `${ball.totalRuns} bye${ball.totalRuns === 1 ? '' : 's'} — quick running as the ball beats the keeper.`;
    case 'legbye':
      return te ? `${ball.totalRuns} లెగ్ బై — పాదానికి తగిలి పరుగులు వచ్చాయి.` : `${ball.totalRuns} leg-bye${ball.totalRuns === 1 ? '' : 's'} — off the pad and they scamper through.`;
    default: {
      const runs = ball.totalRuns;
      if (runs === 0) return te ? `డాట్ బంతి! ${bowler} ${batter}ని ఆపాడు, పరుగు రాలేదు.` : `Dot ball! ${bowler} keeps it tight to ${batter} — no run.`;
      if (runs === 4) return finish(te ? `ఫోర్! ${batter} గ్యాప్‍లోకి ఆడి బౌండరీ కొట్టాడు!` : `FOUR! ${batter} pierces the gap and races to the boundary!`);
      if (runs === 6) return finish(te ? `సిక్స్! ${batter} ${bowler}ని గాల్లోకి లిఫ్ట్ చేశాడు — బౌండరీ దాటింది!` : `SIX! ${batter} launches ${bowler} over the ropes — magnificent!`);
      if (te) return `${batter} ${runs} పరుగులు తీశాడు — స్కోరు ${scoreAfter}.`;
      return `${batter} works it away for ${runs} — smart running, ${scoreAfter}.`;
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

const SYSTEM_PROMPT = [
  'You write short live cricket commentary clauses for a village tournament scoreboard.',
  'Write ONE clause (max 12 words) in the requested language. Do NOT repeat runs, wicket labels, or headlines; the app adds those.',
  'Write in the local voice described by "persona" and, when natural, use at most one word from "localWords".',
  'FAMILY-FRIENDLY ONLY: zero bad words, abuse, insults, teasing, mockery, or caste/religion/community remarks. Praise skill, effort and sportsmanship; stay warm and respectful to everyone.',
  'Use ONLY the exact player names and wicket type from the JSON.',
  'Match the clause to the exact ball type. NEVER invent fielders, field positions, leg/off side, bowling length, loose deliveries, team or country names, score maths, or other players.',
  'No emoji, no quotes, no markdown. Return JSON: {"clause":"..."}',
  'Example: {"type":"run","runs":4,"batter":"Ravi","bowler":"Suresh"} => {"clause":"Ravi times it cleanly and the ball races to the boundary."}',
  'Example: {"type":"wicket","wicket":"bowled","outBatter":"Ravi","bowler":"Suresh"} => {"clause":"Ravi departs as Suresh claims the wicket."}',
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

/** Output guard: small local models sometimes invent field names or bowling length.
 *  Reject those clauses so the deterministic, factually exact line is shown instead. */
const FORBIDDEN_CLAUSE = /\b(mid[- ]?wicket|mid[- ]?off|mid[- ]?on|fine leg|square leg|third man|long on|long off|point|cover|keeper|slips|slip|gully|leg side|off side|down the leg|down leg|yorker|full[- ]?length|short ball|good length|breaks the stand|loose delivery|free hit|extras added|a beauty|start the over|first delivery|Australian|India|England|Pakistan|IPL|World Cup)\b/i;

/** Family-friendly guard: reject profanity, insults, and unkind personal remarks in any supported script. */
const BAD_WORDS = /\b(fuck|fucking|shit|bullshit|bastard|bloody|asshole|bitch|idiot|stupid|moron|dumb|loser|pathetic|useless|bakwaas|bakra|chutiya|mader|sala|harami|kamina|pagal|bewakoof|mookur|mookuru)\b|(చెత్త|మూర్ఖ|పిచ్చి|అవమాన|బాస్టర్డ్|ఫక్|శిట్|బద్ధకం|అధఃపాతాళం)|(செத்த|மூர்க்க|பித்த|அவமான|கேவல|துப்பு|இழிவு)/i;

/** Public guard used to verify commentary stays respectful in every script. */
export function hasBadWords(text: string): boolean {
  return BAD_WORDS.test(text);
}

function cleanClause(raw: string, lang: Lang): string | null {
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
  if (!text || text.length > 140 || FORBIDDEN_CLAUSE.test(text) || hasBadWords(text)) return null;
  // Reject leaked JSON fragments and code-mixed/wrong-language output from small models.
  if (/[{}]|"clause"|"line"/.test(text)) return null;
  const hasTelugu = /[\u0C00-\u0C7F]/.test(text);
  if (lang === 'te' && !hasTelugu) return null;
  if (lang === 'en' && hasTelugu) return null;
  return text;
}

/** Deterministic factual headline + model's colourful clause + local cheer on big moments. */
function composeLine(ctx: BallContext, clause: string | null): string | null {
  const headline = headlineFor(ctx);
  if (!clause) return null;
  const big = Boolean(ctx.ball.wicket?.isWicket) || ctx.ball.totalRuns === 4 || ctx.ball.totalRuns === 6;
  const cheer = big ? cheerFor(ctx) : '';
  const localWords = cheer ? REGION_PROFILES[ctx.region].words[ctx.lang] : [];
  const alreadyLocal = localWords.some(w => `${headline} ${clause}`.toLowerCase().includes(w.toLowerCase()));
  const tail = cheer && !alreadyLocal ? cheer : '';
  // Never cut a sentence mid-clause: if too long for the local cheer, use the curated local fallback.
  const words = clause.split(/\s+/);
  if (words.length > (tail ? 9 : 14)) return null;
  const clean = words.join(' ').replace(/[,;:\s]+$/, '');
  if (!clean || clean.toLowerCase().startsWith(headline.toLowerCase())) return `${headline}${tail ? ` ${tail}` : ''}`;
  return `${headline} ${clean}${tail ? ` ${tail}` : ''}`;
}

/** Ask the configured Ollama endpoint for one commentary line. Never throws. */
export async function generateBallCommentary(ctx: BallContext, config = getCommentaryConfig()): Promise<string | null> {
  if (!config.enabled || !config.url) return null;
  if (ctx.lang === 'te' && !config.teluguAi) return null;
  const profile = REGION_PROFILES[ctx.region];
  const facts = {
    language: ctx.lang === 'te' ? 'Telugu' : 'English',
    location: ctx.location || 'village ground',
    region: regionLabel(ctx.region, ctx.lang),
    persona: profile.persona,
    localWords: profile.words[ctx.lang],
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
    let clause = cleanClause(data.message?.content ?? '', ctx.lang);
    // Small models often transliterate/mangle Telugu player names; keep only exact scorecard names.
    if (clause && ctx.lang === 'te') {
      const names = [ctx.batter, ctx.bowler, ctx.outName, ctx.newBatter]
        .filter((n): n is string => Boolean(n)).map(n => n.toLowerCase());
      if (!names.some(n => clause!.toLowerCase().includes(n))) clause = null;
    }
    return composeLine(ctx, clause);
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
