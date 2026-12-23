import type { BatterStats, BallEvent, BowlerStats, MatchState } from './types';

type Keyed = { playerId?: string; name?: string };
const samePlayer = (a: Keyed, b: Keyed) =>
  Boolean(a.playerId && a.playerId === b.playerId) || Boolean(a.name && a.name === b.name);

const BOWLER_WICKET_LABELS = new Set(['W', 'B', 'C', 'LBW', 'ST', 'HW']);
const WICKET_WORDS: Record<string, string> = {
  W: 'out',
  B: 'bowled',
  C: 'caught',
  RO: 'run out',
  LBW: 'lbw',
  ST: 'stumped',
  HW: 'hit wicket',
  RH: 'retired hurt',
  RET: 'retired out',
};

function wicketPrefix(e: BallEvent) {
  return e.label.split('+')[0].toUpperCase().replace(/^\d+/, '');
}

function isBowlerWicket(e: BallEvent) {
  return Boolean(e.wicket?.isWicket && BOWLER_WICKET_LABELS.has(wicketPrefix(e)));
}

function runsChargedToBowler(e: BallEvent) {
  if (e.type === 'bye' || e.type === 'legbye') return 0;
  if (e.type === 'wide') return e.runsExtra ?? 0;
  if (e.type === 'wicket') return isBowlerWicket(e) ? (e.runsBat ?? 0) : 0;
  return (e.runsBat ?? 0) + (e.type === 'noball' ? (e.runsExtra ?? 0) : 0);
}

function oddRunsCrossed(e: BallEvent) {
  const runs = e.type === 'wide'
    ? (e.runsExtra ?? 1) - 1
    : e.type === 'bye' || e.type === 'legbye'
      ? (e.runsExtra ?? 0)
      : (e.runsBat ?? 0);
  return runs % 2 !== 0;
}

/** Current-innings ball events, only when they account for every run, extra and legal ball. */
function completeInningsEvents(state: MatchState): BallEvent[] | null {
  const events = (state.ballEvents ?? []).filter(e => e.innings === state.innings);
  if (!events.length) return null;
  const legal = events.filter(e => e.legalBall).length;
  if (legal !== state.oversCompleted * 6 + state.ballsInOver) return null;
  const runs = events.reduce((a, e) => a + (e.totalRuns ?? (e.runsBat ?? 0) + (e.runsExtra ?? 0)), 0);
  if (runs !== state.score) return null;
  const extras = events.reduce((a, e) => a + (e.runsExtra ?? 0), 0);
  if (extras !== (state.extras?.total ?? 0)) return null;
  return events;
}

function nameMap(state: MatchState, events: BallEvent[]) {
  const names = new Map<string, string>();
  for (const b of [state.striker, state.nonStriker, state.bowler, ...(state.battingCard ?? []), ...(state.bowlingCard ?? [])]) {
    if (b?.playerId && b.name) names.set(b.playerId, b.name);
  }
  for (const e of events) {
    if (e.wicket?.newPlayerId && e.wicket.newName) names.set(e.wicket.newPlayerId, e.wicket.newName);
    if (e.wicket?.outPlayerId && e.wicket.outName) names.set(e.wicket.outPlayerId, e.wicket.outName);
  }
  return names;
}

/** Rebuild cumulative bowling figures from ball-by-ball events, repairing stored
 *  states that reset a returning bowler's overs/runs between spells. */
export function bowlingFiguresFromEvents(state: MatchState): BowlerStats[] | null {
  const events = completeInningsEvents(state);
  if (!events) return null;
  const names = nameMap(state, events);
  const rows = new Map<string, BowlerStats>();
  const totalBalls = new Map<string, number>();
  const overBalls = new Map<string, number>();
  const overRuns = new Map<string, number>();

  for (const e of events) {
    const id = e.bowlerId;
    if (!id) continue;
    let row = rows.get(id);
    if (!row) {
      row = { playerId: id, name: names.get(id) ?? id, overs: 0, balls: 0, maidens: 0, runs: 0, wickets: 0 };
      rows.set(id, row);
    }
    const runs = runsChargedToBowler(e);
    row.runs += runs;
    if (e.legalBall) {
      const total = (totalBalls.get(id) ?? 0) + 1;
      totalBalls.set(id, total);
      row.overs = Math.floor(total / 6);
      row.balls = total % 6;
      const balls = (overBalls.get(id) ?? 0) + 1;
      const conceded = (overRuns.get(id) ?? 0) + runs;
      if (balls >= 6) {
        if (conceded === 0) row.maidens += 1;
        overBalls.set(id, 0);
        overRuns.set(id, 0);
      } else {
        overBalls.set(id, balls);
        overRuns.set(id, conceded);
      }
    } else {
      overRuns.set(id, (overRuns.get(id) ?? 0) + runs);
    }
    if (isBowlerWicket(e)) row.wickets += 1;
  }
  return [...rows.values()];
}

/** Replay ball-by-ball events into complete batting figures and the current crease.
 *  Returns null if the event log cannot explain the stored score/crease. */
export function battingFiguresFromEvents(state: MatchState, events: BallEvent[]): {
  striker?: BatterStats;
  nonStriker?: BatterStats;
  card: BatterStats[];
  mismatches: number;
} | null {
  const first = events[0];
  if (!first?.strikerId || !first.nonStrikerId) return null;
  const firstStrikerId: string = first.strikerId;
  const firstNonStrikerId: string = first.nonStrikerId;
  const names = nameMap(state, events);

  const simulate = (firstStrikerId: string, firstNonStrikerId: string) => {
    let s: string = firstStrikerId;
    let ns: string = firstNonStrikerId;
    if (!s || !ns || s === ns) return null;
    const card = new Map<string, BatterStats>();
    const get = (id: string) => {
      let row = card.get(id);
      if (!row) {
        row = { playerId: id, name: names.get(id) ?? id, runs: 0, balls: 0, fours: 0, sixes: 0 };
        card.set(id, row);
      }
      return row;
    };
    let mismatches = 0;
    let legalBalls = 0;

    for (const e of events) {
      const faced = get(s);
      if (e.type === 'run' || e.type === 'noball') {
        faced.runs += e.runsBat ?? 0;
        if (e.type === 'run' && e.legalBall) faced.balls += 1;
        if (e.runsBat === 4) faced.fours += 1;
        if (e.runsBat === 6) faced.sixes += 1;
      } else if ((e.type === 'bye' || e.type === 'legbye') && e.legalBall) {
        faced.balls += 1;
      } else if (e.type === 'wicket') {
        faced.runs += e.runsBat ?? 0;
        if (e.legalBall) faced.balls += 1;
        if (e.runsBat === 4) faced.fours += 1;
        if (e.runsBat === 6) faced.sixes += 1;
      }

      let ps = s;
      let pns = ns;
      if (e.wicket) {
        const outId = e.wicket.outPlayerId ?? s;
        const newId = e.wicket.newPlayerId;
        const prefix = wicketPrefix(e);
        const word = WICKET_WORDS[prefix] ?? 'out';
        const outRow = get(outId);
        const bowlerName = e.bowlerId ? names.get(e.bowlerId) : undefined;
        outRow.out = BOWLER_WICKET_LABELS.has(prefix)
          ? `${word}${bowlerName ? ` ${bowlerName}` : ''}`
          : word;
        if (newId) {
          const incoming = get(newId);
          // A batter returning after retiring hurt keeps their earlier figures.
          if (incoming.out !== 'retired hurt') {
            incoming.runs = 0;
            incoming.balls = 0;
            incoming.fours = 0;
            incoming.sixes = 0;
          }
          delete incoming.out;
          const withReplacement = (pair: string[]) => pair.map(id => (id === outId ? newId : id));
          const crossed = JSON.stringify(withReplacement([pns, ps])) === JSON.stringify([e.strikerId, e.nonStrikerId]);
          if (crossed) { const tmp = ps; ps = pns; pns = tmp; }
          if (ps === outId) ps = newId;
          else if (pns === outId) pns = newId;
          else ps = newId;
        } else if (oddRunsCrossed(e)) {
          const tmp = ps; ps = pns; pns = tmp;
        }
      } else if (oddRunsCrossed(e)) {
        const tmp = ps; ps = pns; pns = tmp;
      }
      if (e.strikerId && e.nonStrikerId && (ps !== e.strikerId || pns !== e.nonStrikerId)) mismatches += 1;
      const overEnd = e.legalBall && (++legalBalls % 6 === 0);
      // Events are recorded before the end-of-over strike swap.
      s = overEnd ? (e.nonStrikerId ?? pns) : (e.strikerId ?? ps);
      ns = overEnd ? (e.strikerId ?? ps) : (e.nonStrikerId ?? pns);
    }

    const cardRows = [...card.values()];
    return {
      striker: card.get(s),
      nonStriker: card.get(ns),
      card: cardRows,
      mismatches,
    };
  };

  const candidates = [
    simulate(firstStrikerId, firstNonStrikerId),
    simulate(firstNonStrikerId, firstStrikerId),
  ]
    .filter((c): c is NonNullable<ReturnType<typeof simulate>> => Boolean(c));
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.mismatches - b.mismatches);
  const best = candidates[0];
  const legal = state.oversCompleted * 6 + state.ballsInOver;
  const runsSum = best.card.reduce((a, b) => a + b.runs, 0);
  const ballsSum = best.card.reduce((a, b) => a + b.balls, 0);
  // Only trust the replay when it explains every ball, run and crease change.
  // Extras are not credited to batters, so compare bat runs against score minus extras.
  const batRuns = state.score - (state.extras?.total ?? 0);
  if (runsSum !== batRuns || ballsSum !== legal || best.mismatches !== 0) return null;
  if (state.striker?.playerId && state.nonStriker?.playerId
    && (best.striker?.playerId !== state.striker.playerId || best.nonStriker?.playerId !== state.nonStriker.playerId)) {
    return null;
  }
  return best;
}

/** Viewer display state rebuilt from the authoritative ball-by-ball log when it can
 *  fully explain the innings. Bowling figures are always derived from events (repairing
 *  per-spell resets and run-out wicket/run charging); batting figures are replayed only
 *  when they account for every run, ball and strike change. */
export function repairDisplayState(state: MatchState): MatchState {
  const events = completeInningsEvents(state);
  if (!events) return state;
  const batting = battingFiguresFromEvents(state, events);
  const bowling = bowlingFiguresFromEvents(state);
  if (!bowling) return state;

  const storedBowlers = [state.bowler, ...(state.bowlingCard ?? [])].filter((p): p is BowlerStats => Boolean(p));
  const bowlers = [...bowling];
  for (const raw of storedBowlers) {
    if (!bowlers.some(r => samePlayer(r, raw))) bowlers.push({ ...raw });
  }
  const bowlerId = state.bowler?.playerId ?? events.at(-1)?.bowlerId;
  const currentBowler = bowlers.find(b => b.playerId === bowlerId) ?? state.bowler;
  return {
    ...state,
    striker: batting?.striker ?? state.striker,
    nonStriker: batting?.nonStriker ?? state.nonStriker,
    bowler: currentBowler,
    battingCard: batting?.card ?? state.battingCard,
    bowlingCard: bowlers,
  };
}

/** Scorecard rows with live crease figures authoritative over any stored/stale card row. */
export function displayBattingCard(state: MatchState): BatterStats[] {
  const safe = repairDisplayState(state);
  const live = [safe.striker, safe.nonStriker].filter((p): p is BatterStats => Boolean(p));
  const rows: BatterStats[] = [];
  for (const raw of [...live, ...(safe.battingCard ?? [])]) {
    const isAtCrease = live.some(p => samePlayer(p, raw));
    const row: BatterStats = { ...raw };
    if (isAtCrease) {
      const current = live.find(p => samePlayer(p, raw))!;
      Object.assign(row, current);
      delete row.out;
    }
    const i = rows.findIndex(r => samePlayer(r, row));
    if (i >= 0) rows[i] = { ...rows[i], ...row };
    else rows.push(row);
  }
  return rows;
}

export function displayBowlingCard(state: MatchState): BowlerStats[] {
  const safe = repairDisplayState(state);
  const stored = [safe.bowler, ...(safe.bowlingCard ?? [])].filter((p): p is BowlerStats => Boolean(p));
  const derived = bowlingFiguresFromEvents(safe);
  const rows: BowlerStats[] = [];
  for (const raw of derived ?? stored) {
    const i = rows.findIndex(r => samePlayer(r, raw));
    if (i >= 0) rows[i] = { ...rows[i], ...raw };
    else rows.push({ ...raw });
  }
  if (derived) {
    for (const raw of stored) {
      if (!rows.some(r => samePlayer(r, raw))) rows.push({ ...raw });
    }
  }
  return rows;
}

export function displayCrease(state: MatchState): {
  striker?: BatterStats;
  nonStriker?: BatterStats;
  bowler?: BowlerStats;
} {
  const safe = repairDisplayState(state);
  return { striker: safe.striker, nonStriker: safe.nonStriker, bowler: safe.bowler };
}

/** Balls of the current over, or the just-completed over when an over has just ended. */
export function displayOverBalls(state: MatchState): string[] {
  if (state.currentOverBalls?.length) return state.currentOverBalls;
  const events = (state.ballEvents ?? []).filter(e => e.innings === state.innings);
  if (!events.length) return [];
  const overs: string[][] = [[]];
  let balls = 0;
  for (const e of events) {
    overs[overs.length - 1].push(e.label);
    if (e.legalBall) {
      balls += 1;
      if (balls >= 6) { overs.push([]); balls = 0; }
    }
  }
  const last = overs[overs.length - 1];
  return last.length ? last : (overs[overs.length - 2] ?? []);
}
