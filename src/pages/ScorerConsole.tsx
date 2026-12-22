import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { uid } from '../lib/id';
import type { Match, MatchState, Player, WicketKind } from '../lib/types';
import {
  applyBall,
  effectiveOvers,
  finishInnings,
  initialisePlayer,
  WICKET_OPTIONS,
  type BallInput,
  type Pick as PlayerPick,
} from '../lib/scoring';
import { BallChip, oversText } from '../components/ScoreBits';
import { claimScorerLock, releaseScorerLock } from '../lib/scoringLock';
import { hasFirebase } from '../lib/firebase';

type Snapshot = MatchState;
const NEW = '__new__';

export function ScorerConsole() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { getMatch, getState, getTeam, players, setState, updateMatchAndState, syncState, syncError, retrySync, slug, canWrite } = useStore();
  const match = getMatch(id);
  const state = getState(id);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [msg, setMsg] = useState('');
  const [secondSetup, setSecondSetup] = useState(false);
  const [s2Striker, setS2Striker] = useState('');
  const [s2NonStriker, setS2NonStriker] = useState('');
  const [s2Bowler, setS2Bowler] = useState('');
  const [s2NewStriker, setS2NewStriker] = useState('');
  const [s2NewNonStriker, setS2NewNonStriker] = useState('');
  const [s2NewBowler, setS2NewBowler] = useState('');
  const [nextBatsmanId, setNextBatsmanId] = useState('');
  const [nextBatsmanNew, setNextBatsmanNew] = useState('');
  const [nextBowlerId, setNextBowlerId] = useState('');
  const [nextBowlerNew, setNextBowlerNew] = useState('');
  const [wicketKind, setWicketKind] = useState<WicketKind>('out');
  const [wicketRuns, setWicketRuns] = useState(0);
  const [crossed, setCrossed] = useState(false);

  const [lockOk, setLockOk] = useState(true);
  useEffect(() => {
    if (!id || !hasFirebase) return;
    let active = true;
    void claimScorerLock(slug, id).then((ok: boolean) => { if (active) setLockOk(ok); });
    const timer = window.setInterval(() => {
      void claimScorerLock(slug, id).then((ok: boolean) => { if (active && !ok) setLockOk(false); });
    }, 10000);
    return () => { active = false; window.clearInterval(timer); void releaseScorerLock(slug, id); };
  }, [slug, id]);

  const authed = id ? (sessionStorage.getItem(`scorer:${slug}:${id}`) === '1' || sessionStorage.getItem(`scorer:${id}`) === '1') : false;
  if (!match) return <div className="card empty">Match not found.</div>;
  if (!authed) return <div className="card stack"><div>{t('scorerOnly')}</div><Link className="btn btn-primary" to={withTournamentPath(`/score/${match.id}`, slug)}>{t('login')}</Link></div>;
  if (!lockOk) return <div className="card stack"><div className="notice error">{t('scorerConflict')}</div><button className="btn btn-primary" onClick={() => void claimScorerLock(slug, match.id).then(setLockOk)}>{t('retry')}</button><Link className="btn" to={withTournamentPath(`/m/${match.id}`, slug)}>{t('watchLive')}</Link></div>;
  if (!canWrite) return <div className="card stack"><div>{t('readOnlyHint')}</div><Link className="btn btn-primary" to={withTournamentPath(`/score/${match.id}`, slug)}>{t('login')}</Link></div>;
  if (!state) return <div className="card stack"><div>{t('setupMatch')}</div><Link className="btn btn-primary" to={withTournamentPath(`/score/${match.id}/setup`, slug)}>{t('startMatch')}</Link></div>;

  const batting = getTeam(state.battingTeamId);
  const bowling = getTeam(state.bowlingTeamId);
  const oversLimit = effectiveOvers(match, state);
  const ballsRemaining = Math.max(0, oversLimit * 6 - (state.oversCompleted * 6 + state.ballsInOver));
  const runsNeeded = Math.max(0, (state.target ?? 0) - state.score);

  function teamName(teamId?: string) {
    return getTeam(teamId)?.name ?? teamId ?? '';
  }

  function commit(next: MatchState, label: string, patch?: Partial<Match>, addedPlayers: Player[] = []) {
    setHistory(h => [...h.slice(-30), state!]);
    const stamped = { ...next, lastBallLabel: label, lastUpdatedAt: new Date().toISOString() };
    if (patch || addedPlayers.length) updateMatchAndState(match!.id, patch ?? {}, stamped, addedPlayers);
    else setState(match!.id, stamped);
    setMsg(label);
  }

  function score(input: BallInput) {
    if (!state || !match) return;
    try {
      const chosenBowler = resolve(nextBowlerId, nextBowlerNew, state.bowlingTeamId);
      const outcome = applyBall(match, state, { ...input, newBowler: chosenBowler }, players, teamName);
      const overFinished = outcome.state.oversCompleted > state.oversCompleted;
      commit(outcome.state, outcome.label, outcome.matchPatch, outcome.addedPlayers);
      if (overFinished) { setNextBowlerId(''); setNextBowlerNew(''); }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : String(err));
    }
  }

  function resolve(sel: string, typed: string, teamId: string): PlayerPick | undefined {
    if (sel === NEW) {
      const name = typed.trim();
      return name ? { playerId: uid('p'), name } : undefined;
    }
    const p = players.find(x => x.id === sel && x.teamId === teamId);
    return p ? { playerId: p.id, name: p.name } : undefined;
  }

  function addRuns(runs: number) {
    score({ kind: 'run', runs });
  }

  function addExtra(kind: 'wide' | 'noball' | 'bye' | 'legbye', runs: number) {
    score({ kind, runs });
  }

  function addWicket() {
    if (!state) return;
    const replacement = resolve(nextBatsmanId, nextBatsmanNew, state.battingTeamId);
    if (!replacement) { setMsg(t('selectPlayer')); return; }
    score({
      kind: 'wicket',
      runs: wicketRuns,
      wicketKind,
      crossed,
      outPlayer: state.striker ? { playerId: state.striker.playerId, name: state.striker.name } : undefined,
      newBatter: replacement,
    });
    setNextBatsmanId(''); setNextBatsmanNew(''); setCrossed(false); setWicketRuns(0);
  }

  function undo() {
    if (!match) return;
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory(h => h.slice(0, -1));
    setState(match.id, { ...prev, lastUpdatedAt: new Date().toISOString() });
    setMsg(t('undo'));
  }

  function endInnings() {
    if (!state || !match) return;
    if (!window.confirm(t('endInnings') + '?')) return;
    const finished = finishInnings(match, state, teamName(state.battingTeamId), teamName(state.bowlingTeamId));
    commit(finished.state, state.innings === 1 ? t('endInnings') : t('endMatch'), finished.matchPatch);
  }

  function openSecondSetup() {
    if (!state) return;
    const chase = players.filter(p => p.teamId === state.bowlingTeamId);
    const defend = players.filter(p => p.teamId === state.battingTeamId);
    setS2Striker(chase[0]?.id || '');
    setS2NonStriker(chase[1]?.id || '');
    setS2Bowler(defend.find(p => p.id !== state.previousBowlerId)?.id || defend[0]?.id || '');
    setS2NewStriker(''); setS2NewNonStriker(''); setS2NewBowler('');
    setSecondSetup(true);
  }

  function confirmSecond() {
    if (!state || !match) return;
    const added: Player[] = [];
    const striker = initialisePlayer(resolve(s2Striker, s2NewStriker, state.bowlingTeamId), state.bowlingTeamId, players, added);
    const nonStriker = initialisePlayer(resolve(s2NonStriker, s2NewNonStriker, state.bowlingTeamId), state.bowlingTeamId, players, added);
    const bowler = initialisePlayer(resolve(s2Bowler, s2NewBowler, state.battingTeamId), state.battingTeamId, players, added);
    if (!striker || !nonStriker || !bowler || striker.playerId === nonStriker.playerId) { setMsg(t('selectPlayer')); return; }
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
    next.striker = { ...striker, runs: 0, balls: 0, fours: 0, sixes: 0 };
    next.nonStriker = { ...nonStriker, runs: 0, balls: 0, fours: 0, sixes: 0 };
    next.bowler = { ...bowler, overs: 0, balls: 0, maidens: 0, runs: 0, wickets: 0 };
    next.battingCard = [];
    next.bowlingCard = [];
    next.overRunsConceded = 0;
    next.needsBowler = false;
    next.firstInningsScore = state.firstInningsScore ?? state.score;
    next.target = effectiveOvers(match, state) > 0 ? (next.firstInningsScore ?? 0) + 1 : next.target;
    setSecondSetup(false);
    commit(next, '2nd innings started', {
      status: 'live',
      battingTeamId: next.battingTeamId,
      bowlingTeamId: next.bowlingTeamId,
    }, added);
  }

  function secondField(label: string, value: string, setValue: (v: string) => void, typed: string, setTyped: (v: string) => void, roster: Player[]) {
    return (
      <div className="field">
        <label>{label}</label>
        <select value={value} onChange={e => setValue(e.target.value)}>
          <option value="">{t('selectPlayer')}</option>
          {roster.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value={NEW}>{t('typeNewName')}</option>
        </select>
        {value === NEW && <input value={typed} onChange={e => setTyped(e.target.value)} placeholder={t('typeNewName')} />}
      </div>
    );
  }

  const canScore = state.status === 'live' && !state.needsBowler;

  return (
    <div className="stack scorer-page" style={{ gap: 12 }}>
      <div className="card stack" style={{ gap: 8, padding: 14 }}>
        <div className="between">
          <div className="eyebrow">{t('match')} {match.matchNumber}{match.venue ? ` · ${match.venue}` : ''}</div>
          {syncState === 'error' ? (
            <span className="sync-bad tiny" title={syncError}>● {t('notSynced')}</span>
          ) : syncState === 'saving' ? (
            <span className="sync-warn tiny">● {t('syncing')}</span>
          ) : (
            <span className="sync-ok tiny">● {t('synced')}</span>
          )}
        </div>
        <div className="between" style={{ alignItems: 'flex-end' }}>
          <div>
            <div className="small muted">{batting?.name} · {t('batting')}</div>
            <div className="score-mid">{state.score}/{state.wickets}</div>
            <div className="small muted">{oversText(state.oversCompleted, state.ballsInOver, oversLimit)} · vs {bowling?.name}</div>
          </div>
          {state.innings === 2 && runsNeeded > 0 && (
            <div style={{ textAlign: 'right' }}>
              <div className="score-mid" style={{ color: 'var(--green)' }}>{runsNeeded}</div>
              <div className="tiny muted">{t('need')} · {ballsRemaining} {t('balls')}</div>
            </div>
          )}
        </div>
        <div className="stat-strip" style={{ margin: '4px 0 0' }}>
          <div className="stat"><div className="stat-val small" style={{ fontWeight: 800 }}>{state.striker?.name ?? '—'}*</div><div className="stat-label">{state.striker?.runs ?? 0}({state.striker?.balls ?? 0}) · {t('striker')}</div></div>
          <div className="stat"><div className="stat-val small" style={{ fontWeight: 800 }}>{state.nonStriker?.name ?? '—'}</div><div className="stat-label">{state.nonStriker?.runs ?? 0}({state.nonStriker?.balls ?? 0}) · {t('nonStriker')}</div></div>
          <div className="stat"><div className="stat-val small" style={{ fontWeight: 800 }}>{state.bowler?.name ?? '—'}</div><div className="stat-label">{state.bowler?.runs ?? 0}-{state.bowler?.wickets ?? 0} · {t('bowler')}</div></div>
        </div>
        <div className="between tiny muted">
          <button className="btn small btn-ghost" disabled={!canScore} onClick={() => {
            if (!state) return;
            const next = structuredClone(state);
            const s = next.striker; next.striker = next.nonStriker; next.nonStriker = s;
            commit(next, t('swapStriker'));
          }}>⇄ {t('swapStriker')}</button>
          <span>{t('extras')}: {state.extras.total}</span>
        </div>
        <div>
          <div className="tiny muted" style={{ marginBottom: 6 }}>{t('thisOver')}</div>
          <div className="balls-row">{state.currentOverBalls.map((b, i) => <BallChip key={i} value={b} />)}</div>
        </div>
        {state.needsBowler && <div className="notice error tiny">{t('needNextBowler')}</div>}
        {msg && <div className="notice success tiny">{msg}</div>}
        {syncState === 'error' && <div className="notice error tiny">{syncError} <button className="btn small" onClick={retrySync}>{t('retry')}</button></div>}
      </div>

      {canScore && (
        <details className="card panel">
          <summary><span>{t('nextBowler')} ({bowling?.name})</span></summary>
          <div className="panel-body">
            <div className="field">
              <label>{t('nextBowler')}</label>
              <select value={nextBowlerId} onChange={e => setNextBowlerId(e.target.value)}>
                <option value="">{t('lineupHint')}</option>
                {players.filter(p => p.teamId === state.bowlingTeamId && p.id !== state.bowler?.playerId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                <option value={NEW}>{t('typeNewName')}</option>
              </select>
              {nextBowlerId === NEW && <input value={nextBowlerNew} onChange={e => setNextBowlerNew(e.target.value)} placeholder={t('typeNewName')} />}
            </div>
          </div>
        </details>
      )}

      <details className="card panel">
        <summary><span>{t('extras')}</span></summary>
        <div className="panel-body">
          <div className="grid3">
            {[0, 1, 2].map(r => (
              <button key={`wd${r}`} className="score-btn compact extra" disabled={!canScore} onClick={() => addExtra('wide', r)}>{r === 0 ? 'WD' : `WD+${r}`}</button>
            ))}
            {[0, 1, 2].map(r => (
              <button key={`nb${r}`} className="score-btn compact extra" disabled={!canScore} onClick={() => addExtra('noball', r)}>{r === 0 ? 'NB' : `NB+${r}`}</button>
            ))}
            {[1, 2, 3].map(r => (
              <button key={`b${r}`} className="score-btn compact extra" disabled={!canScore} onClick={() => addExtra('bye', r)}>B{r}</button>
            ))}
            {[1, 2, 3].map(r => (
              <button key={`lb${r}`} className="score-btn compact extra" disabled={!canScore} onClick={() => addExtra('legbye', r)}>LB{r}</button>
            ))}
          </div>
        </div>
      </details>

      <details className="card panel">
        <summary><span>{t('wicket')}</span></summary>
        <div className="panel-body">
          <div className="grid2 form-grid">
            <div className="field">
              <label>{t('wicketType')}</label>
              <select value={wicketKind} onChange={e => setWicketKind(e.target.value as WicketKind)}>
                {WICKET_OPTIONS.map(o => <option key={o.value} value={o.value}>{lang === 'te' ? o.te : o.en}</option>)}
              </select>
            </div>
            <div className="field">
              <label>{t('runsCompleted')}</label>
              <select value={wicketRuns} onChange={e => setWicketRuns(Number(e.target.value))}>
                {[0, 1, 2, 3].map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
          </div>
          {wicketKind === 'run_out' && (
            <label className="small row" style={{ gap: 8 }}>
              <input type="checkbox" checked={crossed} onChange={e => setCrossed(e.target.checked)} /> {t('crossed')}
            </label>
          )}
          <div className="field">
            <label>{t('newBatsman')} ({batting?.name})</label>
            <select value={nextBatsmanId} onChange={e => setNextBatsmanId(e.target.value)}>
              <option value="">{t('selectPlayer')}</option>
              {players.filter(p => p.teamId === state.battingTeamId && p.id !== state.striker?.playerId && p.id !== state.nonStriker?.playerId).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value={NEW}>{t('typeNewName')}</option>
            </select>
            {nextBatsmanId === NEW && <input value={nextBatsmanNew} onChange={e => setNextBatsmanNew(e.target.value)} placeholder={t('typeNewName')} />}
          </div>
          <button className="score-btn wicket" disabled={!canScore} onClick={addWicket}>{t('confirmWicket')}</button>
        </div>
      </details>

      {secondSetup && (
        <div className="card stack">
          <h2 className="section-title">{t('selectPlayers')}</h2>
          <div className="tiny muted">{teamName(state.battingTeamId)} {t('vs')} {teamName(state.bowlingTeamId)} · {t('target')} {state.target}</div>
          {secondField(t('striker'), s2Striker, setS2Striker, s2NewStriker, setS2NewStriker, players.filter(p => p.teamId === state.bowlingTeamId))}
          {secondField(t('nonStriker'), s2NonStriker, setS2NonStriker, s2NewNonStriker, setS2NewNonStriker, players.filter(p => p.teamId === state.bowlingTeamId))}
          {secondField(t('openingBowler'), s2Bowler, setS2Bowler, s2NewBowler, setS2NewBowler, players.filter(p => p.teamId === state.battingTeamId))}
          <div className="toolbar">
            <button className="btn btn-primary" onClick={confirmSecond}>{t('confirm')}</button>
            <button className="btn" onClick={() => setSecondSetup(false)}>{t('cancel')}</button>
          </div>
        </div>
      )}

      <div className="card toolbar">
        {state.status === 'innings_break' && state.innings === 1 && (
          <button className="btn btn-primary" onClick={openSecondSetup}>{t('startInnings')} (2nd)</button>
        )}
        <button className="btn btn-danger" onClick={endInnings}>{state.innings === 1 ? t('endInnings') : t('endMatch')}</button>
        <Link className="btn" to={withTournamentPath(`/m/${match.id}`, slug)}>{t('watchLive')}</Link>
      </div>

      <div className="score-dock">
        <div className="dock-label tiny muted">
          <span>{t('score')} · {batting?.shortName || batting?.name}</span>
          <span>{t('thisOver')}: {state.currentOverBalls.length}</span>
        </div>
        <div className="score-pad">
          {[0, 1, 2, 3, 4, 5, 6].map(r => (
            <button key={r} className={`score-btn ${r === 4 || r === 6 ? 'boundary' : 'run'}`} disabled={!canScore} onClick={() => addRuns(r)}>{r}</button>
          ))}
          <button className="score-btn undo-btn" disabled={history.length === 0} onClick={undo}>↩ {t('undo')}</button>
        </div>
      </div>
    </div>
  );
}
