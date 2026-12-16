import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';
import type { MatchState } from '../lib/types';
import { BallChip, oversText } from '../components/ScoreBits';

type Snapshot = MatchState;

function upsertBatter(card: MatchState['battingCard'], batter: NonNullable<MatchState['striker']>) {
  const i = card.findIndex(b => b.playerId === batter.playerId || b.name === batter.name);
  if (i >= 0) { const copy = [...card]; copy[i] = { ...copy[i], ...batter }; return copy; }
  return [...card, batter];
}
function upsertBowler(card: MatchState['bowlingCard'], bowler: NonNullable<MatchState['bowler']>) {
  const i = card.findIndex(b => b.playerId === bowler.playerId || b.name === bowler.name);
  if (i >= 0) { const copy = [...card]; copy[i] = { ...copy[i], ...bowler }; return copy; }
  return [...card, bowler];
}


export function ScorerConsole() {
  const { id } = useParams();
  const { t } = useI18n();
  const { getMatch, getState, getTeam, setState, setMatch, mode, syncState, syncError, retrySync } = useStore();
  const match = getMatch(id);
  const state = getState(id);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [msg, setMsg] = useState('');

  const authed = id ? sessionStorage.getItem(`scorer:${id}`) === '1' : false;
  if (!match) return <div className="card">Match not found.</div>;
  if (!authed) return <div className="card stack"><div>{t('scorerOnly')}</div><Link className="btn btn-primary" to={`/score/${match.id}`}>{t('login')}</Link></div>;
  if (!state) return <div className="card stack"><div>{t('setupMatch')}</div><Link className="btn btn-primary" to={`/score/${match.id}/setup`}>{t('startMatch')}</Link></div>;

  const batting = getTeam(state.battingTeamId);
  const bowling = getTeam(state.bowlingTeamId);

  function commit(next: MatchState, label: string) {
    setHistory(h => [...h.slice(-30), state!]);
    setState(match!.id, { ...next, lastBallLabel: label, lastUpdatedAt: new Date().toISOString() });
    setMsg(label);
  }

  function addRuns(runs: number) {
    if (!state) return;
    const next: MatchState = structuredClone(state);
    next.score += runs;
    next.currentOverBalls = [...next.currentOverBalls, String(runs)];
    if (next.striker) {
      next.striker.runs += runs;
      next.striker.balls += 1;
      if (runs === 4) next.striker.fours += 1;
      if (runs === 6) next.striker.sixes += 1;
    }
    if (next.bowler) {
      const prevBalls = state.bowler ? state.bowler.overs * 6 + state.bowler.balls : 0;
      const total = prevBalls + 1;
      next.bowler.runs += runs;
      next.bowler.overs = Math.floor(total / 6);
      next.bowler.balls = total % 6;
    }
    next.ballsInOver += 1;
    if (runs % 2 === 1) swap(next);
    endOverIfNeeded(next, state);
    commit(next, `${runs} ${t('runs')}`);
  }

  function addExtra(kind: 'wide' | 'noball' | 'bye' | 'legbye', runs = 1) {
    if (!state) return;
    const next: MatchState = structuredClone(state);
    next.score += runs;
    next.extras.total += runs;
    next.extras[kind === 'wide' ? 'wides' : kind === 'noball' ? 'noballs' : kind === 'bye' ? 'byes' : 'legbyes'] += runs;
    const label = kind === 'wide' ? `Wd+${runs - 1 || 0}` : kind === 'noball' ? `Nb+${runs - 1 || 0}` : kind === 'bye' ? `B${runs}` : `Lb${runs}`;
    next.currentOverBalls = [...next.currentOverBalls, kind === 'wide' ? 'Wd' : kind === 'noball' ? 'Nb' : kind === 'bye' ? `B${runs}` : `Lb${runs}`];
    if (next.bowler) next.bowler.runs += runs;
    // wides/noballs are not legal balls in this simple model; byes/legbyes are legal
    if (kind === 'bye' || kind === 'legbye') {
      if (next.striker) next.striker.balls += 1;
      if (next.bowler) {
        const prevBalls = state.bowler ? state.bowler.overs * 6 + state.bowler.balls : 0;
        const total = prevBalls + 1;
        next.bowler.overs = Math.floor(total / 6);
        next.bowler.balls = total % 6;
      }
      next.ballsInOver += 1;
      if (runs % 2 === 1) swap(next);
      endOverIfNeeded(next, state);
    }
    commit(next, label);
  }

  function addWicket() {
    if (!state) return;
    const name = window.prompt('New batsman name (leave blank to keep same slot):') || '';
    const next: MatchState = structuredClone(state);
    next.wickets += 1;
    next.currentOverBalls = [...next.currentOverBalls, 'W'];
    if (next.striker) {
      next.striker.balls += 1;
      next.battingCard = [...next.battingCard, { ...next.striker, out: 'out' }];
      next.striker = { playerId: `p${Date.now()}`, name: name || `Batsman ${next.wickets + 2}`, runs: 0, balls: 0, fours: 0, sixes: 0 };
    }
    if (next.bowler) {
      const prevBalls = state.bowler ? state.bowler.overs * 6 + state.bowler.balls : 0;
      const total = prevBalls + 1;
      next.bowler.wickets += 1;
      next.bowler.overs = Math.floor(total / 6);
      next.bowler.balls = total % 6;
    }
    next.ballsInOver += 1;
    endOverIfNeeded(next, state);
    commit(next, 'WICKET');
  }

  function swap(next: MatchState) {
    const s = next.striker; next.striker = next.nonStriker; next.nonStriker = s;
  }

  function endOverIfNeeded(next: MatchState, _prev: MatchState) {
    if (next.ballsInOver >= 6) {
      next.oversCompleted += 1;
      next.ballsInOver = 0;
      next.currentOverBalls = [];
      swap(next);
      const nb = window.prompt(t('overComplete'), next.bowler?.name || '');
      if (nb && next.bowler) {
        // store previous bowler in card
        next.bowlingCard = upsertBowler(next.bowlingCard, next.bowler);
        const existing = next.bowlingCard.find(b => b.name.toLowerCase() === nb.toLowerCase());
        next.bowler = existing ? { ...existing } : { playerId: `b${Date.now()}`, name: nb, overs: 0, balls: 0, maidens: 0, runs: 0, wickets: 0 };
      } else if (next.bowler) next.bowler.balls = 0;
    }
    // innings/match end
    const inningsDone = match && (next.oversCompleted >= match.oversLimit || next.wickets >= 10);
    if (inningsDone) {
      // push current players to cards
      if (next.bowler) next.bowlingCard = upsertBowler(next.bowlingCard, next.bowler);
      if (next.striker) next.battingCard = upsertBatter(next.battingCard, { ...next.striker, out: next.striker.out || (next.wickets >= 10 ? 'out' : 'not out') });
      if (next.nonStriker) next.battingCard = upsertBatter(next.battingCard, { ...next.nonStriker, out: next.nonStriker.out || 'not out' });

      if (next.innings === 1) {
        next.status = 'innings_break';
        next.firstInningsScore = next.score;
        next.target = next.score + 1;
        next.resultTextEn = `${batting?.name} ${next.score}/${next.wickets} (${oversText(next.oversCompleted, next.ballsInOver, match.oversLimit)})`;
        next.resultTextTe = next.resultTextEn;
        setMatch(match.id, { status: 'innings_break', battingTeamId: next.battingTeamId, bowlingTeamId: next.bowlingTeamId });
      } else {
        next.status = 'completed';
        const target = next.target ?? (next.firstInningsScore ?? 0) + 1;
        const first = next.firstInningsScore ?? 0;
        if (next.score >= target) {
          const wktsLeft = Math.max(0, 10 - next.wickets);
          next.resultTextEn = `${batting?.name} won by ${wktsLeft} wickets`;
          next.resultTextTe = `${batting?.name} ${wktsLeft} వికెట్లతో గెలిచింది`;
        } else if (next.score === first) {
          next.resultTextEn = 'Match tied';
          next.resultTextTe = 'మ్యాచ్ టై అయింది';
        } else {
          const runsMargin = first - next.score;
          next.resultTextEn = `${bowling?.name} won by ${runsMargin} runs`;
          next.resultTextTe = `${bowling?.name} ${runsMargin} పరుగులతో గెలిచింది`;
        }
        setMatch(match.id, { status: 'completed' });
      }
    }
  }

  function undo() {
    if (!match) return;
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory(h => h.slice(0, -1));
    setState(match.id, { ...prev, lastUpdatedAt: new Date().toISOString() });
    setMsg('Undo');
  }

  function endInnings() {
    if (!state || !match) return;
    if (!window.confirm(t('endInnings') + '?')) return;
    const next: MatchState = structuredClone(state);
    if (next.bowler) next.bowlingCard = upsertBowler(next.bowlingCard, next.bowler);
    if (next.striker) next.battingCard = upsertBatter(next.battingCard, { ...next.striker, out: next.striker.out || 'not out' });
    if (next.nonStriker) next.battingCard = upsertBatter(next.battingCard, { ...next.nonStriker, out: next.nonStriker.out || 'not out' });
    if (next.innings === 1) {
      next.status = 'innings_break';
      next.firstInningsScore = next.score;
      next.target = next.score + 1;
      next.resultTextEn = `${batting?.name} ${next.score}/${next.wickets} (${oversText(next.oversCompleted, next.ballsInOver, match.oversLimit)})`;
      next.resultTextTe = next.resultTextEn;
      setMatch(match.id, { status: 'innings_break', battingTeamId: next.battingTeamId, bowlingTeamId: next.bowlingTeamId });
      commit(next, t('endInnings'));
    } else {
      next.status = 'completed';
      const target = next.target ?? (next.firstInningsScore ?? 0) + 1;
      const first = next.firstInningsScore ?? 0;
      if (next.score >= target) {
        const wktsLeft = Math.max(0, 10 - next.wickets);
        next.resultTextEn = `${batting?.name} won by ${wktsLeft} wickets`;
        next.resultTextTe = `${batting?.name} ${wktsLeft} వికెట్లతో గెలిచింది`;
      } else if (next.score === first) {
        next.resultTextEn = 'Match tied'; next.resultTextTe = 'మ్యాచ్ టై అయింది';
      } else {
        const runsMargin = first - next.score;
        next.resultTextEn = `${bowling?.name} won by ${runsMargin} runs`;
        next.resultTextTe = `${bowling?.name} ${runsMargin} పరుగులతో గెలిచింది`;
      }
      setMatch(match.id, { status: 'completed' });
      commit(next, t('endMatch'));
    }
  }

  function startSecondInnings() {
    if (!state || !match) return;
    const striker = window.prompt('2nd innings striker name:') || 'Striker';
    const nonStriker = window.prompt('2nd innings non-striker name:') || 'Non-striker';
    const bowlerName = window.prompt('2nd innings opening bowler name:') || 'Bowler';
    const next: MatchState = structuredClone(state);
    const prevBat = next.battingTeamId;
    const prevBowl = next.bowlingTeamId;
    next.innings = 2;
    next.status = 'live';
    next.battingTeamId = prevBowl;
    next.bowlingTeamId = prevBat;
    next.score = 0; next.wickets = 0; next.oversCompleted = 0; next.ballsInOver = 0;
    next.currentOverBalls = [];
    next.extras = { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 };
    next.striker = { playerId: `s${Date.now()}`, name: striker, runs: 0, balls: 0, fours: 0, sixes: 0 };
    next.nonStriker = { playerId: `n${Date.now()}`, name: nonStriker, runs: 0, balls: 0, fours: 0, sixes: 0 };
    next.bowler = { playerId: `b${Date.now()}`, name: bowlerName, overs: 0, balls: 0, maidens: 0, runs: 0, wickets: 0 };
    next.battingCard = [];
    next.bowlingCard = [];
    next.firstInningsScore = state.firstInningsScore ?? state.score;
    next.target = (next.firstInningsScore ?? 0) + 1;
    next.lastBallLabel = '2nd innings started';
    setMatch(match.id, { status: 'live', battingTeamId: next.battingTeamId, bowlingTeamId: next.bowlingTeamId });
    commit(next, '2nd innings started');
  }

  const canScore = state.status === 'live';

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between">
        <div>
          <div className="tiny muted">{t('match')} {match.matchNumber} • {t('ground')}</div>
          <div style={{ fontWeight: 900, fontSize: 20 }}>{batting?.name} {state.score}/{state.wickets}</div>
          <div className="muted small">{oversText(state.oversCompleted, state.ballsInOver, match.oversLimit)} • vs {bowling?.name}</div>
        </div>
        <div className="row">
          {syncState === 'error' ? (
            <span className="sync-bad small" title={syncError}>● {t('notSynced')}</span>
          ) : syncState === 'saving' ? (
            <span className="sync-warn small">● {t('syncing')}</span>
          ) : (
            <span className="sync-ok small">● {t('synced')}</span>
          )}
          {syncState === 'error' && <button className="btn small" onClick={retrySync}>{t('retry')}</button>}
          <button className="btn" onClick={undo} disabled={history.length === 0}>{t('undo')}</button>
        </div>
      </div>

      <div className="card stack">
        <div className="between small">
          <div><strong>{t('striker')}:</strong> {state.striker?.name}* {state.striker?.runs}({state.striker?.balls})</div>
          <button className="btn small" onClick={() => { const next = structuredClone(state); swap(next); commit(next, t('swapStriker')); }}>{t('swapStriker')}</button>
        </div>
        <div className="small muted"><strong>{t('nonStriker')}:</strong> {state.nonStriker?.name} {state.nonStriker?.runs}({state.nonStriker?.balls})</div>
        <div className="small muted"><strong>{t('bowler')}:</strong> {state.bowler?.name} ({state.bowler?.overs}.{state.bowler?.balls} ov, {state.bowler?.runs}-{state.bowler?.wickets})</div>
        <div>
          <div className="tiny muted" style={{ marginBottom: 6 }}>{t('thisOver')}</div>
          <div className="balls-row">{state.currentOverBalls.map((b, i) => <BallChip key={i} value={b} />)}</div>
        </div>
        {msg && <div className="notice success small">{msg}</div>}
        {syncState === 'error' && <div className="notice small">{syncError}</div>}
      </div>

      <div className="card stack">
        <div className="grid3">
          {[0, 1, 2, 3, 4, 6].map(r => (
            <button key={r} className={`score-btn ${r === 4 || r === 6 ? 'boundary' : 'run'}`} disabled={!canScore} onClick={() => addRuns(r)}>{r}</button>
          ))}
        </div>
        <div className="grid2">
          <button className="score-btn extra" disabled={!canScore} onClick={() => addExtra('wide', 1)}>{t('wide')}</button>
          <button className="score-btn extra" disabled={!canScore} onClick={() => addExtra('noball', 1)}>{t('noBall')}</button>
          <button className="score-btn extra" disabled={!canScore} onClick={() => addExtra('bye', 1)}>{t('bye')}</button>
          <button className="score-btn extra" disabled={!canScore} onClick={() => addExtra('legbye', 1)}>{t('legBye')}</button>
        </div>
        <button className="score-btn wicket" disabled={!canScore} onClick={addWicket}>{t('wicket')}</button>
      </div>

      <div className="card toolbar">
        {state.status === 'innings_break' && state.innings === 1 && (
          <button className="btn btn-primary" onClick={startSecondInnings}>{t('startInnings')} (2nd)</button>
        )}
        <button className="btn btn-danger" onClick={endInnings}>{state.innings === 1 ? t('endInnings') : t('endMatch')}</button>
        <Link className="btn" to={`/m/${match.id}`}>{t('watchLive')}</Link>
        <Link className="btn" to="/">{t('home')}</Link>
      </div>
      <div className="tiny muted">{mode === 'firebase'
        ? 'Cloud sync enabled. Scores update on every phone viewing this link.'
        : 'Demo scoring mode: saves to this browser (localStorage) and syncs across tabs.'}</div>
    </div>
  );
}
