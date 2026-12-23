import { oversToBalls } from './cricket.ts';
import { uid } from './id.ts';
import type {
  AuditEntry,
  BallEvent,
  BatterStats,
  BowlerStats,
  Match,
  MatchResult,
  MatchState,
  Player,
  ResultKind,
  WicketInfo,
  WicketKind,
} from './types';

export type BallKind = 'run' | 'wide' | 'noball' | 'bye' | 'legbye' | 'wicket';

export type Pick = { playerId: string; name: string };

export interface BallInput {
  kind: BallKind;
  /** Runs off the bat, or extra runs beyond the automatic wide/no-ball penalty. */
  runs?: number;
  wicketKind?: WicketKind;
  outPlayer?: Pick;
  newBatter?: Pick;
  newBowler?: Pick;
  /** Batters crossed before a run-out, so the surviving batter keeps strike. */
  crossed?: boolean;
}

export interface ScoreOutcome {
  state: MatchState;
  matchPatch?: Partial<Match>;
  addedPlayers: Player[];
  label: string;
}

export const WICKET_OPTIONS: { value: WicketKind; en: string; te: string }[] = [
  { value: 'out', en: 'Out', te: 'అవుట్' },
  { value: 'bowled', en: 'Bowled', te: 'బౌల్డ్' },
  { value: 'caught', en: 'Caught', te: 'క్యాచ్' },
  { value: 'run_out', en: 'Run out', te: 'రన్ అవుట్' },
  { value: 'lbw', en: 'LBW', te: 'LBW' },
  { value: 'stumped', en: 'Stumped', te: 'స్టంప్డ్' },
  { value: 'hit_wicket', en: 'Hit wicket', te: 'హిట్ వికెట్' },
  { value: 'retired_hurt', en: 'Retired hurt', te: 'గాయపడి వెళ్లాడు' },
  { value: 'retired_out', en: 'Retired out', te: 'రిటైర్డ్ అవుట్' },
];

const BOWLER_WICKETS: WicketKind[] = ['out', 'bowled', 'caught', 'lbw', 'stumped', 'hit_wicket'];
const WICKET_LABELS: Record<WicketKind, string> = {
  out: 'W',
  bowled: 'B',
  caught: 'C',
  run_out: 'RO',
  lbw: 'LBW',
  stumped: 'ST',
  hit_wicket: 'HW',
  retired_hurt: 'RH',
  retired_out: 'Ret',
};
const WICKET_WORDS: Record<WicketKind, string> = {
  out: 'out',
  bowled: 'bowled',
  caught: 'caught',
  run_out: 'run out',
  lbw: 'lbw',
  stumped: 'stumped',
  hit_wicket: 'hit wicket',
  retired_hurt: 'retired hurt',
  retired_out: 'retired out',
};

function clone<T>(value: T): T {
  return structuredClone(value);
}

/** Swap strike without transferring accumulated runs/balls between batters. */
function swap(next: MatchState) {
  const byId = new Map<string, BatterStats>();
  for (const b of [next.striker, next.nonStriker, ...next.battingCard]) {
    if (b && !byId.has(b.playerId)) byId.set(b.playerId, b);
  }
  const live = (b?: BatterStats): BatterStats | undefined => {
    if (!b) return undefined;
    const { out: _out, ...stats } = byId.get(b.playerId) ?? b;
    return stats;
  };
  const striker = live(next.striker);
  const nonStriker = live(next.nonStriker);
  next.striker = nonStriker;
  next.nonStriker = striker;
}

function otherTeam(match: Match, teamId: string) {
  return teamId === match.teamAId ? match.teamBId : match.teamAId;
}

export function effectiveOvers(match: Match, state?: MatchState) {
  return state?.revision?.oversLimit ?? match.oversLimit;
}

export function effectiveTarget(state: MatchState) {
  return state.target ?? (state.firstInningsScore ?? 0) + 1;
}

function batterStats(pick: Pick): BatterStats {
  return { playerId: pick.playerId, name: pick.name, runs: 0, balls: 0, fours: 0, sixes: 0 };
}

function bowlerStats(pick: Pick): BowlerStats {
  return { playerId: pick.playerId, name: pick.name, overs: 0, balls: 0, maidens: 0, runs: 0, wickets: 0 };
}

function upsertBatter(card: BatterStats[], batter: BatterStats, clearOut = false): BatterStats[] {
  const i = card.findIndex(b => b.playerId === batter.playerId || b.name === batter.name);
  const out = batter.out ?? (clearOut ? undefined : i >= 0 ? card[i].out : undefined);
  const row: BatterStats = { ...(i >= 0 ? card[i] : {}), ...batter };
  if (out) row.out = out; else delete row.out;
  if (i < 0) return [...card, row];
  const copy = [...card];
  copy[i] = row;
  return copy;
}

function upsertBowler(card: BowlerStats[], bowler: BowlerStats): BowlerStats[] {
  const i = card.findIndex(b => b.playerId === bowler.playerId || b.name === bowler.name);
  if (i < 0) return [...card, bowler];
  const copy = [...card];
  copy[i] = { ...copy[i], ...bowler };
  return copy;
}

function advanceBowler(bowler: BowlerStats, runs: number, balls: number, wickets: number): BowlerStats {
  const total = oversToBalls(bowler.overs, bowler.balls) + balls;
  return {
    ...bowler,
    overs: Math.floor(total / 6),
    balls: total % 6,
    runs: bowler.runs + runs,
    wickets: bowler.wickets + wickets,
  };
}

function ensurePlayer(pick: Pick | undefined, teamId: string, roster: Player[], added: Player[]): Pick | undefined {
  if (!pick) return undefined;
  const known = roster.find(p => p.id === pick.playerId) ?? added.find(p => p.id === pick.playerId);
  if (known) {
    return known.teamId === teamId ? { playerId: known.id, name: known.name } : undefined;
  }
  const name = pick.name?.trim();
  if (!name) return undefined;
  const id = pick.playerId.startsWith('new_') ? pick.playerId : uid('p');
  if (!added.some(p => p.id === id)) added.push({ id, teamId, name });
  return { playerId: id, name };
}

function auditEntry(kind: AuditEntry['kind'], note: string, detail?: string): AuditEntry {
  return { id: uid('audit'), at: new Date().toISOString(), kind, note, detail };
}

/** Keep scorecard rows identical to the live crease figures after every ball. */
function pushCurrentPlayersToCards(next: MatchState) {
  if (next.striker) {
    const { out: _out, ...live } = next.striker;
    next.battingCard = upsertBatter(next.battingCard, live, true);
  }
  if (next.nonStriker) {
    const { out: _out, ...live } = next.nonStriker;
    next.battingCard = upsertBatter(next.battingCard, live, true);
  }
  if (next.bowler) next.bowlingCard = upsertBowler(next.bowlingCard, { ...next.bowler });
}

function resultText(result: MatchResult, battingName: string, bowlingName: string, lang: 'en' | 'te') {
  const teName = (name: string) => name;
  if (result.kind === 'no_result') return lang === 'te' ? 'ఫలితం లేదు' : 'No result';
  if (result.kind === 'abandoned') return lang === 'te' ? 'మ్యాచ్ రద్దైంది' : 'Match abandoned';
  if (result.kind === 'tie') return lang === 'te' ? 'మ్యాచ్ టై అయింది' : 'Match tied';
  if (result.kind === 'walkover') {
    return lang === 'te'
      ? `${teName(battingName)} వాక్ఓవర్‍లో గెలిచింది`
      : `${battingName} won by walkover`;
  }
  if (result.marginWickets != null) {
    return lang === 'te'
      ? `${teName(battingName)} ${result.marginWickets} వికెట్లతో గెలిచింది`
      : `${battingName} won by ${result.marginWickets} wickets`;
  }
  return lang === 'te'
    ? `${teName(bowlingName)} ${result.marginRuns ?? 0} పరుగులతో గెలిచింది`
    : `${bowlingName} won by ${result.marginRuns ?? 0} runs`;
}

function makeWinResult(match: Match, state: MatchState): MatchResult {
  const target = effectiveTarget(state);
  if (state.score >= target) {
    return {
      kind: 'win',
      winnerTeamId: state.battingTeamId,
      marginWickets: Math.max(0, 10 - state.wickets),
      declaredAt: new Date().toISOString(),
    };
  }
  return {
    kind: 'win',
    winnerTeamId: otherTeam(match, state.battingTeamId),
    marginRuns: Math.max(0, target - 1 - state.score),
    declaredAt: new Date().toISOString(),
  };
}

/** Finalise the current innings. Also used by the manual End Innings button. */
export function finishInnings(
  match: Match,
  state: MatchState,
  battingName: string,
  bowlingName: string,
): { state: MatchState; matchPatch: Partial<Match> } {
  const next = clone(state);
  pushCurrentPlayersToCards(next);

  if (next.innings === 1) {
    next.status = 'innings_break';
    next.firstInningsScore = next.score;
    // Keep an admin's revised target instead of overwriting it with score + 1.
    next.target = next.revision?.target ?? state.target ?? next.score + 1;
    next.resultTextEn = `${battingName} ${next.score}/${next.wickets}`;
    next.resultTextTe = `${battingName} ${next.score}/${next.wickets}`;
    next.lastBallLabel = 'Innings ended';
    return {
      state: next,
      matchPatch: {
        status: 'innings_break',
        battingTeamId: next.battingTeamId,
        bowlingTeamId: next.bowlingTeamId,
      },
    };
  }

  const target = effectiveTarget(next);
  const result: MatchResult = next.score >= target || next.score < target - 1
    ? makeWinResult(match, next)
    : { kind: 'tie', declaredAt: new Date().toISOString() };
  next.status = 'completed';
  next.result = result;
  next.resultTextEn = resultText(result, battingName, bowlingName, 'en');
  next.resultTextTe = resultText(result, battingName, bowlingName, 'te');
  next.lastBallLabel = 'Match ended';
  return { state: next, matchPatch: { status: 'completed' } };
}

/** Used when an admin declares a result before the match has been scored. */
export function emptyMatchState(match: Match): MatchState {
  const battingTeamId = match.battingTeamId ?? match.tossWinnerTeamId ?? match.teamAId;
  return {
    matchId: match.id,
    status: match.status,
    innings: 1,
    battingTeamId,
    bowlingTeamId: match.bowlingTeamId ?? otherTeam(match, battingTeamId),
    score: 0,
    wickets: 0,
    oversCompleted: 0,
    ballsInOver: 0,
    currentOverBalls: [],
    extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 },
    battingCard: [],
    bowlingCard: [],
    overRunsConceded: 0,
    lastUpdatedAt: new Date().toISOString(),
  };
}

/** Admin action: no result, abandoned, walkover, declared winner or tie. Requires a note for the audit log. */
export function markManualResult(
  match: Match,
  state: MatchState,
  params: {
    kind: ResultKind;
    winnerTeamId?: string;
    note: string;
    marginRuns?: number;
    marginWickets?: number;
  },
  teamName: (id?: string) => string,
): { state: MatchState; matchPatch: Partial<Match> } {
  const next = clone(state);
  const note = params.note.trim();
  if (!note) throw new Error('A note is required for manual results.');
  if ((params.kind === 'win' || params.kind === 'walkover') && !params.winnerTeamId) {
    throw new Error('Select a winner.');
  }

  const winnerId = params.winnerTeamId;
  const loserId = winnerId ? otherTeam(match, winnerId) : undefined;
  const result: MatchResult = {
    kind: params.kind,
    winnerTeamId: winnerId,
    marginRuns: params.marginRuns,
    marginWickets: params.marginWickets,
    note,
    declaredAt: new Date().toISOString(),
  };
  const status = params.kind === 'no_result'
    ? 'no_result'
    : params.kind === 'abandoned'
      ? 'abandoned'
      : 'completed';

  next.status = status;
  next.result = result;
  const winnerName = teamName(winnerId);
  const loserName = teamName(loserId);
  const chaseWin = result.kind === 'win' && result.marginWickets != null;
  const battingForText = result.kind === 'walkover' || chaseWin ? winnerName : loserName;
  const bowlingForText = result.kind === 'walkover' || chaseWin ? loserName : winnerName;
  next.resultTextEn = resultText(result, battingForText, bowlingForText, 'en');
  next.resultTextTe = resultText(result, battingForText, bowlingForText, 'te');
  next.auditLog = [...(next.auditLog ?? []), auditEntry('manual_result', note, `Result: ${params.kind}`)];
  next.lastBallLabel = 'Manual result';
  return { state: next, matchPatch: { status } };
}

/** Admin action: change effective overs or target before/during a match. Requires an audit note. */
export function setManualRevision(
  state: MatchState,
  params: { oversLimit?: number; target?: number; note: string },
): MatchState {
  const next = clone(state);
  const note = params.note.trim();
  if (!note) throw new Error('A note is required for revisions.');
  next.revision = {
    oversLimit: params.oversLimit ?? next.revision?.oversLimit,
    target: params.target ?? next.revision?.target,
    note,
    revisedAt: new Date().toISOString(),
  };
  if (params.target != null) next.target = params.target;
  next.auditLog = [...(next.auditLog ?? []), auditEntry('revision', note, `Overs: ${params.oversLimit ?? '-'}; target: ${params.target ?? '-'}`)];
  next.lastBallLabel = 'Target/overs revised';
  return next;
}

/** Start a new over while preserving a returning bowler's cumulative innings figures.
 *  Cricket scoring tracks a bowler's totals across all spells in an innings, not per over. */
export function bowlerForNewOver(state: MatchState, pick: Pick): BowlerStats {
  const prev = state.bowlingCard.find(b => b.playerId === pick.playerId || b.name === pick.name)
    ?? (state.bowler?.playerId === pick.playerId ? state.bowler : undefined);
  return prev ? { ...prev } : bowlerStats(pick);
}

/** Eligible bowlers for the next over, excluding the bowler of the previous over. */
export function eligibleBowlers(state: MatchState, roster: Player[]) {
  const excluded = state.previousBowlerId ?? state.bowler?.playerId;
  return roster
    .filter(p => p.teamId === state.bowlingTeamId && p.id !== excluded)
    .map(player => ({
      player,
      figures: state.bowlingCard.find(b => b.playerId === player.id || b.name === player.name),
    }))
    .sort((a, b) => (a.figures ? oversToBalls(a.figures.overs, a.figures.balls) : 0)
      - (b.figures ? oversToBalls(b.figures.overs, b.figures.balls) : 0));
}

/** Eligible incoming batters: dismissed batters cannot bat again,
 *  except a batter who retired hurt and is allowed to resume the innings. */
export function eligibleBatters(state: MatchState, roster: Player[]) {
  const atCrease = [state.striker, state.nonStriker].filter((p): p is BatterStats => Boolean(p));
  const dismissed = (state.battingCard ?? []).filter(b => b.out && b.out !== 'retired hurt');
  const canReceive = (p: Player) =>
    p.teamId === state.battingTeamId
    && !atCrease.some(b => b.playerId === p.id || b.name === p.name)
    && !dismissed.some(b => b.playerId === p.id || b.name === p.name);
  return roster
    .filter(canReceive)
    .map(player => ({
      player,
      stats: state.battingCard.find(b => b.playerId === player.id || b.name === player.name),
    }));
}

/** Swap strike while keeping each batter's accumulated figures. */
export function swapStrike(state: MatchState): MatchState {
  const next = clone(state);
  swap(next);
  return next;
}

/** Assign the bowler for the next over (or replace one when the previous over ended). */
export function assignNextBowler(
  state: MatchState,
  pick: Pick,
  roster: Player[],
  added: Player[] = [],
): MatchState {
  const resolved = ensurePlayer(pick, state.bowlingTeamId, roster, added);
  if (!resolved) throw new Error('Select a bowler from the bowling team.');
  const excluded = state.previousBowlerId ?? (state.needsBowler ? undefined : state.bowler?.playerId);
  if (resolved.playerId === excluded) throw new Error('The previous over bowler cannot bowl consecutive overs.');
  if (!state.needsBowler && state.bowler?.playerId === resolved.playerId) {
    throw new Error('That bowler is already bowling this over.');
  }
  const bowler = bowlerForNewOver(state, resolved);
  const next = clone(state);
  next.bowler = bowler;
  next.bowlingCard = upsertBowler(next.bowlingCard, bowler);
  next.needsBowler = false;
  if (!next.previousBowlerId) next.previousBowlerId = state.bowler?.playerId;
  next.lastUpdatedAt = new Date().toISOString();
  return next;
}

/**
 * At the end of an over, only an explicitly chosen bowler replaces the outgoing one.
 * Otherwise scoring pauses with needsBowler so the scorer can choose a fresh bowler.
 */
function chooseNextBowler(
  state: MatchState,
  roster: Player[],
  picked: Pick | undefined,
  added: Player[],
): { bowler?: BowlerStats; needsBowler: boolean; previousBowlerId?: string } {
  const previousBowlerId = state.bowler?.playerId;
  const resolved = ensurePlayer(picked, state.bowlingTeamId, roster, added);
  if (resolved && resolved.playerId !== previousBowlerId) {
    return { bowler: bowlerForNewOver(state, resolved), needsBowler: false, previousBowlerId };
  }
  return { bowler: undefined, needsBowler: true, previousBowlerId };
}

/** Apply one scoring event. Pure: returns a new state and keeps an event + audit trail. */
export function applyBall(
  match: Match,
  state: MatchState,
  input: BallInput,
  roster: Player[],
  teamName: (id?: string) => string,
): ScoreOutcome {
  if (state.status !== 'live' || match.status !== 'live') {
    throw new Error('Match is not live. Scoring is locked.');
  }
  if (state.needsBowler || !state.bowler) {
    throw new Error('Select the next bowler before scoring.');
  }
  const next = clone(state);
  const addedPlayers: Player[] = [];
  const now = new Date().toISOString();
  const rawRuns = Math.max(0, Math.floor(input.runs ?? 0));
  const wicketKind = input.kind === 'wicket' ? input.wicketKind ?? 'out' : undefined;

  let runsBat = 0;
  let runsExtra = 0;
  let legalBall = true;
  let consumesBall = true;
  let chargedRuns = 0;
  let creditedWickets = 0;
  let label = String(rawRuns);

  switch (input.kind) {
    case 'run':
      runsBat = rawRuns;
      chargedRuns = rawRuns;
      label = String(rawRuns);
      break;
    case 'wide':
      runsExtra = 1 + rawRuns;
      chargedRuns = runsExtra;
      legalBall = false;
      label = rawRuns > 0 ? `Wd+${rawRuns}` : 'Wd';
      break;
    case 'noball':
      runsBat = rawRuns;
      runsExtra = 1;
      chargedRuns = runsExtra + runsBat;
      legalBall = false;
      label = rawRuns > 0 ? `Nb+${rawRuns}` : 'Nb';
      break;
    case 'bye':
      runsExtra = rawRuns;
      label = `B${rawRuns}`;
      break;
    case 'legbye':
      runsExtra = rawRuns;
      label = `Lb${rawRuns}`;
      break;
    case 'wicket':
      runsBat = rawRuns;
      // Runs completed before a run-out or retirement are not charged to the bowler.
      creditedWickets = wicketKind && BOWLER_WICKETS.includes(wicketKind) ? 1 : 0;
      chargedRuns = creditedWickets ? rawRuns : 0;
      consumesBall = wicketKind !== 'retired_hurt';
      label = rawRuns > 0 ? `${WICKET_LABELS[wicketKind!]}+${rawRuns}` : WICKET_LABELS[wicketKind!];
      break;
  }

  next.score += runsBat + runsExtra;
  next.extras.total += runsExtra;
  if (input.kind === 'wide') next.extras.wides += runsExtra;
  if (input.kind === 'noball') next.extras.noballs += runsExtra;
  if (input.kind === 'bye') next.extras.byes += runsExtra;
  if (input.kind === 'legbye') next.extras.legbyes += runsExtra;

  if (next.bowler) {
    next.bowler = advanceBowler(next.bowler, chargedRuns, legalBall && consumesBall ? 1 : 0, creditedWickets);
  }
  next.overRunsConceded = (next.overRunsConceded ?? 0) + chargedRuns;

  let shouldSwap = false;
  if (input.kind === 'run' || input.kind === 'noball') shouldSwap = runsBat % 2 === 1;
  if (input.kind === 'bye' || input.kind === 'legbye') shouldSwap = runsExtra % 2 === 1;
  if (input.kind === 'wide') shouldSwap = rawRuns % 2 === 1;

  if (input.kind === 'run' || input.kind === 'noball') {
    if (next.striker) {
      next.striker.runs += runsBat;
      if (legalBall && consumesBall) next.striker.balls += 1;
      if (runsBat === 4) next.striker.fours += 1;
      if (runsBat === 6) next.striker.sixes += 1;
    }
  } else if (consumesBall && next.striker && (input.kind === 'bye' || input.kind === 'legbye')) {
    next.striker.balls += 1;
  }

  let wicketInfo: WicketInfo | undefined;
  if (input.kind === 'wicket' && wicketKind) {
    const current = next.striker ?? { playerId: 'unknown', name: 'Batsman', runs: 0, balls: 0, fours: 0, sixes: 0 };
    const outPick = ensurePlayer(
      input.outPlayer ?? { playerId: current.playerId, name: current.name },
      next.battingTeamId,
      roster,
      addedPlayers,
    ) ?? { playerId: current.playerId, name: current.name };
    const replacement = ensurePlayer(input.newBatter, next.battingTeamId, roster, addedPlayers);
    if (!replacement) throw new Error('Select a replacement batter.');
    const previousFigures = [next.striker, next.nonStriker, ...next.battingCard]
      .find(b => b && (b.playerId === replacement.playerId || b.name === replacement.name));
    const returningFromHurt = previousFigures?.out === 'retired hurt';
    if (next.battingCard.some(b => b.out && b.out !== 'retired hurt'
      && (b.playerId === replacement.playerId || b.name === replacement.name))) {
      throw new Error('That batter is already out and cannot bat again.');
    }
    if ([next.striker?.playerId, next.nonStriker?.playerId].includes(replacement.playerId)) {
      throw new Error('That batter is already at the crease.');
    }
    // The striker faces the ball even when the non-striker is run out.
    if (next.striker) {
      if (runsBat > 0) {
        next.striker.runs += runsBat;
        if (runsBat === 4) next.striker.fours += 1;
        if (runsBat === 6) next.striker.sixes += 1;
      }
      if (consumesBall) next.striker.balls += 1;
    }

    const outStats = [next.striker, next.nonStriker, ...next.battingCard]
      .find(b => b?.playerId === outPick.playerId) ?? { ...current, runs: 0, balls: 0, fours: 0, sixes: 0 };
    const outText = wicketKind === 'run_out' || wicketKind === 'retired_hurt' || wicketKind === 'retired_out'
      ? WICKET_WORDS[wicketKind]
      : `${WICKET_WORDS[wicketKind]}${creditedWickets && next.bowler ? ` ${next.bowler.name}` : ''}`;
    next.battingCard = upsertBatter(next.battingCard, { ...outStats, out: outText }, true);
    const incoming = returningFromHurt
      ? { ...previousFigures!, out: undefined }
      : batterStats(replacement);
    delete incoming.out;
    if (returningFromHurt && incoming.playerId !== replacement.playerId) {
      incoming.playerId = replacement.playerId;
      incoming.name = replacement.name;
    }
    next.battingCard = upsertBatter(next.battingCard, incoming, true);

    if (wicketKind !== 'retired_hurt') next.wickets += 1;
    if (input.crossed ?? (runsBat % 2 === 1)) swap(next);
    const incomingCrease: BatterStats = { ...incoming };
    delete incomingCrease.out;
    if (next.striker?.playerId === outPick.playerId) next.striker = incomingCrease;
    else if (next.nonStriker?.playerId === outPick.playerId) next.nonStriker = incomingCrease;
    else next.striker = incomingCrease;

    wicketInfo = {
      isWicket: wicketKind !== 'retired_hurt',
      kind: wicketKind,
      outPlayerId: outPick.playerId,
      outName: outPick.name,
      newPlayerId: replacement.playerId,
      newName: replacement.name,
    };
  }

  if (shouldSwap) swap(next);

  const event: BallEvent = {
    id: uid('ball'),
    matchId: match.id,
    innings: next.innings,
    seq: (next.ballEvents?.at(-1)?.seq ?? 0) + 1,
    type: input.kind,
    runsBat,
    runsExtra,
    totalRuns: runsBat + runsExtra,
    legalBall: legalBall && consumesBall,
    label,
    wicket: wicketInfo,
    strikerId: next.striker?.playerId,
    nonStrikerId: next.nonStriker?.playerId,
    bowlerId: next.bowler?.playerId,
    timestamp: now,
  };
  next.ballEvents = [...(next.ballEvents ?? []), event].slice(-600);
  next.currentOverBalls = [...next.currentOverBalls, label];

  const legalThisBall = legalBall && consumesBall;
  if (legalThisBall) next.ballsInOver += 1;

  const overComplete = legalThisBall && next.ballsInOver >= 6;
  if (overComplete) {
    if (next.bowler && (next.overRunsConceded ?? 0) === 0) {
      next.bowler = { ...next.bowler, maidens: next.bowler.maidens + 1 };
    }
    if (next.bowler) next.bowlingCard = upsertBowler(next.bowlingCard, next.bowler);
    swap(next);
    next.oversCompleted += 1;
    next.ballsInOver = 0;
    next.currentOverBalls = [];
    next.overRunsConceded = 0;
  }

  // Sync both scorecards with the live crease figures on every ball so viewers see
  // exact batter/bowler names and stats without waiting for an over or innings to end.
  pushCurrentPlayersToCards(next);

  const oversLimit = effectiveOvers(match, next);
  const target = effectiveTarget(next);
  const targetReached = next.innings === 2 && next.score >= target;
  const allOut = next.wickets >= 10;
  const oversFinished = overComplete && next.oversCompleted >= oversLimit;

  if (targetReached || allOut || oversFinished) {
    const finished = finishInnings(match, next, teamName(next.battingTeamId), teamName(next.bowlingTeamId));
    return { state: finished.state, matchPatch: finished.matchPatch, addedPlayers, label };
  }

  if (overComplete) {
    const nextBowler = chooseNextBowler(next, roster, input.newBowler, addedPlayers);
    next.bowler = nextBowler.bowler;
    next.previousBowlerId = nextBowler.previousBowlerId;
    next.needsBowler = nextBowler.needsBowler;
  }

  return { state: next, addedPlayers, label };
}

export function initialisePlayer(pick: Pick | undefined, teamId: string, roster: Player[], added: Player[]): Pick | undefined {
  return ensurePlayer(pick, teamId, roster, added);
}
