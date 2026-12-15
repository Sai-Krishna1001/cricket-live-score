import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';
import type { MatchState } from '../lib/types';
import { BallChip, oversText } from '../components/ScoreBits';

type Snapshot = MatchState;

export function ScorerConsole() {
  const { id } = useParams();
  const { t } = useI18n();
  const { getMatch, getState, getTeam, setState, setMatch } = useStore();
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

  function endOverIfNeeded(next: MatchState, prev: MatchState) {
    if (next.ballsInOver >= 6) {
      next.oversCompleted += 1;
      next.ballsInOver = 0;
      next.currentOverBalls = [];
      swap(next);
      const nb = window.prompt(t('overComplete'), next.bowler?.name || '');
      if (nb && next.bowler) next.bowler = { playerId: `b${Date.now()}`, name: nb, overs: Math.floor((prev.bowler ? prev.bowler.overs * 6 + prev.bowler.balls : 0) / 6) + 1, balls: 0, maidens: 0, runs: 0, wickets: 0 };
      else if (next.bowler) next.bowler.balls = 0;
    }
    if (match && (next.oversCompleted >= match.oversLimit || next.wickets >= 10)) {
      next.status = 'completed';
      next.resultTextEn = `${batting?.name} ${next.score}/${next.wickets} (${oversText(next.oversCompleted, next.ballsInOver, match.oversLimit)})`;
      next.resultTextTe = next.resultTextEn;
      setMatch(match.id, { status: 'completed' });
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
    next.status = 'completed';
    next.resultTextEn = `${batting?.name} ${next.score}/${next.wickets} (${oversText(next.oversCompleted, next.ballsInOver, match.oversLimit)})`;
    next.resultTextTe = next.resultTextEn;
    setMatch(match.id, { status: 'completed' });
    commit(next, t('endInnings'));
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
          <span className="sync-ok small">● {t('synced')}</span>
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
        <button className="btn btn-danger" onClick={endInnings}>{t('endInnings')}</button>
        <Link className="btn" to={`/m/${match.id}`}>{t('watchLive')}</Link>
        <Link className="btn" to="/">{t('home')}</Link>
      </div>
      <div className="tiny muted">Demo scoring mode: saves to this browser (localStorage) and syncs across tabs. Real-time cloud sync is the next integration step (Firebase/Supabase).</div>
    </div>
  );
}
