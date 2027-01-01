import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { uid } from '../lib/id';
import { hasScorerAccess } from '../lib/scorerSession';
import { claimScorerLock, releaseScorerLock } from '../lib/scoringLock';
import { hasFirebase } from '../lib/firebase';
import type { BallEvent, Match, MatchState, Player, WicketKind } from '../lib/types';
import {
  applyBall,
  assignNextBowler as assignBowlerState,
  effectiveOvers,
  effectiveTarget,
  eligibleBatters,
  eligibleBowlers,
  finishInnings,
  initialisePlayer,
  swapStrike,
  WICKET_OPTIONS,
  type BallInput,
  type Pick as PlayerPick,
} from '../lib/scoring';
import { displayCrease, displayOverBalls } from '../lib/scorecard';
import { buildBallContext, enqueueCommentary, fallbackCommentary, generateBallCommentary, getCommentaryConfig, type CommentaryRegion } from '../lib/commentary';
import type { Lang } from '../lib/types';
import { BallChip, oversText } from '../components/ScoreBits';
import { BallCommentary } from '../components/BallCommentary';
import { PlayerPicker, NEW_PLAYER, type PlayerOption } from '../components/PlayerPicker';

type Snapshot = { state: MatchState; match: Match; players: Player[] };
type Notice = { text: string; ok: boolean };
type EntryMode = 'runs' | 'extras' | 'wicket';
const FINISHED = ['completed', 'abandoned', 'no_result'];

function figure(state: MatchState, id: string) {
  const b = state.bowlingCard.find(x => x.playerId === id);
  return b ? `${b.overs}.${b.balls}-${b.runs}-${b.wickets}` : undefined;
}

/** Save an instant offline-safe line, then upgrade that same ball with Ollama when ready. */
function queueBallCommentary(
  matchId: string,
  before: MatchState,
  after: MatchState,
  lang: Lang,
  oversLimit: number,
  location: string,
  region: CommentaryRegion,
  patch: (matchId: string, ballId: string, text: string, ai?: boolean) => void,
) {
  const ball = after.ballEvents?.at(-1);
  if (!ball || ball.innings !== before.innings) return;
  const ctx = buildBallContext(ball, before, after, lang, oversLimit, location, region);
  patch(matchId, ball.id, fallbackCommentary(ctx), false);
  const config = getCommentaryConfig();
  if (!config.enabled) return;
  void enqueueCommentary(async () => {
    const ai = await generateBallCommentary(ctx, config);
    if (ai) patch(matchId, ball.id, ai, true);
  });
}

export function ScorerConsole() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const {
    getMatch, getState, getTeam, players, setState, patchBallCommentary, updateMatchAndState,
    syncState, syncError, retrySync, slug, canWrite, ready, userEmail, tournament,
  } = useStore();
  const match = getMatch(id);
  const state = getState(id);
  const commentaryLocation = [tournament.village, match?.venue, tournament.nameEn, tournament.nameTe].filter(Boolean).join(' · ');
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [msg, setMsg] = useState<Notice | null>(null);
  const lastLocalAtRef = useRef<string>('');
  const [mode, setMode] = useState<EntryMode>('runs');
  const [nextBatsmanId, setNextBatsmanId] = useState('');
  const [nextBatsmanNew, setNextBatsmanNew] = useState('');
  const [outBatter, setOutBatter] = useState<'striker' | 'non_striker'>('striker');
  const [nextBowlerId, setNextBowlerId] = useState('');
  const [nextBowlerNew, setNextBowlerNew] = useState('');
  const [wicketKind, setWicketKind] = useState<WicketKind>('out');
  const [wicketRuns, setWicketRuns] = useState(0);
  const [crossed, setCrossed] = useState(false);
  const [secondSetup, setSecondSetup] = useState(false);
  const [s2Striker, setS2Striker] = useState('');
  const [s2NonStriker, setS2NonStriker] = useState('');
  const [s2Bowler, setS2Bowler] = useState('');
  const [s2NewStriker, setS2NewStriker] = useState('');
  const [s2NewNonStriker, setS2NewNonStriker] = useState('');
  const [s2NewBowler, setS2NewBowler] = useState('');

  const authed = Boolean(id && match && hasScorerAccess(slug, match.id, match.scorerPin, userEmail));
  const finished = Boolean(match && state && (FINISHED.includes(match.status) || FINISHED.includes(state.status)));
  const lockEligible = Boolean(ready && authed && canWrite && id && match && !finished);
  const [lockOk, setLockOk] = useState(!hasFirebase);
  useEffect(() => {
    if (!lockEligible || !id || !hasFirebase) return;
    let active = true;
    let claimed = false;
    void claimScorerLock(slug, id).then((ok: boolean) => {
      if (active) { claimed = ok; setLockOk(ok); }
      else if (ok) void releaseScorerLock(slug, id);
    });
    const timer = window.setInterval(() => {
      void claimScorerLock(slug, id).then((ok: boolean) => { if (active && !ok) { claimed = false; setLockOk(false); } });
    }, 10000);
    return () => { active = false; window.clearInterval(timer); if (claimed) void releaseScorerLock(slug, id); };
  }, [slug, id, lockEligible]);

  if (!ready) return <div className="card stack">{t('syncing')}</div>;
  if (!match) return <div className="card empty">Match not found.</div>;
  if (!authed || !canWrite) return <div className="card stack"><div>{t('scorerOnly')}</div><Link className="btn btn-primary" to={withTournamentPath(`/score/${match.id}`, slug)}>{t('login')}</Link></div>;
  if (!state) return (
    <div className="card stack">
      <div>{match.status === 'upcoming' ? t('setupMatch') : t('scoreWillAppear')}</div>
      {match.status === 'upcoming' && <Link className="btn btn-primary" to={withTournamentPath(`/score/${match.id}/setup`, slug)}>{t('startMatch')}</Link>}
      <Link className="btn" to={withTournamentPath(`/m/${match.id}`, slug)}>{t('watchLive')}</Link>
    </div>
  );
  if (lockEligible && !lockOk) return (
    <div className="card stack">
      <div className="notice error">{t('scorerConflict')}</div>
      <div className="toolbar">
        <button className="btn btn-primary" onClick={() => void claimScorerLock(slug, match.id).then(setLockOk)}>{t('retry')}</button>
        <Link className="btn" to={withTournamentPath(`/m/${match.id}`, slug)}>{t('watchLive')}</Link>
      </div>
    </div>
  );

  const batting = getTeam(state.battingTeamId);
  const bowling = getTeam(state.bowlingTeamId);
  const oversLimit = effectiveOvers(match, state);
  const ballsRemaining = Math.max(0, oversLimit * 6 - (state.oversCompleted * 6 + state.ballsInOver));
  const runsNeeded = Math.max(0, effectiveTarget(state) - state.score);
  const canScore = state.status === 'live' && match.status === 'live' && !finished && !state.needsBowler && Boolean(state.bowler);
  const locked = Boolean(lockEligible && !lockOk);

  // Replacement options for the end of the current over and for wickets.
  const nextOverOptions: PlayerOption[] = eligibleBowlers({ ...state, previousBowlerId: state.bowler?.playerId }, players)
    .map(({ player, figures }) => ({
      id: player.id,
      name: player.name,
      figures: figures ? `${figures.overs}.${figures.balls}-${figures.runs}-${figures.wickets}` : '0.0-0-0',
    }));
  const replacementBowlerOptions: PlayerOption[] = state.needsBowler
    ? eligibleBowlers(state, players).map(({ player, figures }) => ({
      id: player.id,
      name: player.name,
      figures: figures ? `${figures.overs}.${figures.balls}-${figures.runs}-${figures.wickets}` : '0.0-0-0',
    }))
    : [];
  const incomingBatterOptions: PlayerOption[] = eligibleBatters(state, players).map(({ player, stats }) => ({
    id: player.id,
    name: player.name,
    figures: stats ? `${stats.runs}(${stats.balls})` : undefined,
  }));
  const crease = displayCrease(state);
  const overBalls = displayOverBalls(state);

  function teamName(teamId?: string) {
    return getTeam(teamId)?.name ?? teamId ?? '';
  }

  function commit(next: MatchState, label: string, patch?: Partial<Match>, addedPlayers: Player[] = []) {
    if (!state || !match) return;
    setHistory(h => [...h.slice(-30), { state, match, players }]);
    const stamped = { ...next, lastBallLabel: label, lastUpdatedAt: new Date().toISOString() };
    lastLocalAtRef.current = stamped.lastUpdatedAt;
    if (patch || addedPlayers.length) updateMatchAndState(match.id, patch ?? {}, stamped, addedPlayers);
    else setState(match.id, stamped);
    setMsg({ text: label, ok: true });
  }

  function resolve(sel: string, typed: string, teamId: string): PlayerPick | undefined {
    if (sel === NEW_PLAYER) {
      const name = typed.trim();
      return name ? { playerId: uid('p'), name } : undefined;
    }
    const p = players.find(x => x.id === sel && x.teamId === teamId);
    return p ? { playerId: p.id, name: p.name } : undefined;
  }

  function resetWicketForm() {
    setNextBatsmanId(''); setNextBatsmanNew(''); setCrossed(false); setWicketRuns(0); setOutBatter('striker');
  }

  function resetBowlerForm() {
    setNextBowlerId(''); setNextBowlerNew('');
  }

  function score(input: BallInput) {
    if (!state || !match || !canScore) return;
    try {
      const chosenBowler = resolve(nextBowlerId, nextBowlerNew, state.bowlingTeamId);
      const outcome = applyBall(match, state, { ...input, newBowler: chosenBowler }, players, teamName);
      const overEnded = outcome.state.oversCompleted > state.oversCompleted;
      commit(outcome.state, outcome.label, outcome.matchPatch, outcome.addedPlayers);
      queueBallCommentary(match.id, state, outcome.state, lang, oversLimit, commentaryLocation, getCommentaryConfig().region, patchBallCommentary);
      if (overEnded) {
        resetBowlerForm();
        setMode('runs');
        const next = outcome.state.bowler?.name;
        setMsg({
          text: `${t('overComplete')} · ${next ? `${t('nextBowler')}: ${next} · ` : ''}${t('strikeSwapped')}`,
          ok: true,
        });
      } else if (outcome.state.ballEvents?.at(-1)?.wicket) {
        setMode('runs');
      }
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : String(err), ok: false });
    }
  }

  function regenerateCommentary(ball: BallEvent, commentLang: Lang) {
    if (!match || !state || !canWrite || locked) return;
    const events = state.ballEvents ?? [];
    const idx = events.findIndex(b => b.id === ball.id);
    if (idx < 0) return;
    const prev = history.at(-1)?.state;
    const before: MatchState = prev && prev.oversCompleted * 6 + prev.ballsInOver <= state.oversCompleted * 6 + state.ballsInOver
      ? prev
      : { ...state, ballEvents: events.slice(0, idx), score: Math.max(0, state.score - ball.totalRuns) };
    const after: MatchState = { ...state, ballEvents: events.slice(0, idx + 1) };
    const ctx = buildBallContext(ball, before, after, commentLang, oversLimit, commentaryLocation, getCommentaryConfig().region);
    void enqueueCommentary(async () => {
      const ai = await generateBallCommentary(ctx);
      if (ai) patchBallCommentary(match.id, ball.id, ai, true);
    });
  }

  function confirmBowlerReplacement(pickOverride?: PlayerPick) {
    if (!state || !match || !state.needsBowler || locked) return;
    const pick = pickOverride ?? resolve(nextBowlerId, nextBowlerNew, state.bowlingTeamId);
    if (!pick) { setMsg({ text: t('selectPlayer'), ok: false }); return; }
    const added: Player[] = [];
    try {
      const next = assignBowlerState(state, pick, players, added);
      commit(next, `${t('nextBowler')}: ${next.bowler?.name ?? pick.name}`, {}, added);
      resetBowlerForm();
      setMode('runs');
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : String(err), ok: false });
    }
  }

  function confirmWicket() {
    if (!state || !canScore) return;
    const replacement = resolve(nextBatsmanId, nextBatsmanNew, state.battingTeamId);
    if (!replacement
      || replacement.playerId === state.striker?.playerId
      || replacement.playerId === state.nonStriker?.playerId) {
      setMsg({ text: t('selectPlayer'), ok: false });
      return;
    }
    const out = outBatter === 'non_striker' ? state.nonStriker : state.striker;
    score({
      kind: 'wicket',
      runs: wicketRuns,
      wicketKind,
      crossed: wicketKind === 'run_out' ? crossed : undefined,
      outPlayer: out ? { playerId: out.playerId, name: out.name } : undefined,
      newBatter: replacement,
    });
    resetWicketForm();
  }

  function undo() {
    if (!match || !state || !history.length || !canWrite || locked) return;
    if (lastLocalAtRef.current && state.lastUpdatedAt !== lastLocalAtRef.current) {
      setMsg({ text: t('undoConflict'), ok: false });
      return;
    }
    const prev = history[history.length - 1];
    setHistory(h => h.slice(0, -1));
    const restored: MatchState = {
      ...prev.state,
      lastUpdatedAt: new Date().toISOString(),
      lastBallLabel: t('undo'),
      auditLog: [...(prev.state.auditLog ?? []), {
        id: uid('audit'), at: new Date().toISOString(), kind: 'correction',
        note: `Undo: ${state.lastBallLabel ?? ''}`,
      }],
    };
    lastLocalAtRef.current = restored.lastUpdatedAt;
    const missingPlayers = prev.players.filter(p => !players.some(c => c.id === p.id));
    updateMatchAndState(match.id, {
      status: prev.match.status,
      tossWinnerTeamId: prev.match.tossWinnerTeamId,
      tossDecision: prev.match.tossDecision,
      battingTeamId: prev.match.battingTeamId,
      bowlingTeamId: prev.match.bowlingTeamId,
    }, restored, missingPlayers);
    setMsg({ text: t('undo'), ok: true });
    setMode('runs');
  }

  function endInnings() {
    if (!state || !match || finished || state.status !== 'live') return;
    if (!window.confirm(`${state.innings === 1 ? t('endInnings') : t('endMatch')}?`)) return;
    const outcome = finishInnings(match, state, teamName(state.battingTeamId), teamName(state.bowlingTeamId));
    commit(outcome.state, state.innings === 1 ? t('endInnings') : t('endMatch'), outcome.matchPatch);
    setMode('runs');
  }

  function openSecondSetup() {
    if (!state || state.status !== 'innings_break' || state.innings !== 1) return;
    const chase = players.filter(p => p.teamId === state.bowlingTeamId);
    const defend = players.filter(p => p.teamId === state.battingTeamId);
    setS2Striker(chase[0]?.id || '');
    setS2NonStriker(chase[1]?.id || '');
    setS2Bowler(defend[0]?.id || '');
    setS2NewStriker(''); setS2NewNonStriker(''); setS2NewBowler('');
    setSecondSetup(true);
  }

  function confirmSecond() {
    if (!state || !match || state.status !== 'innings_break' || state.innings !== 1) return;
    const added: Player[] = [];
    const striker = initialisePlayer(resolve(s2Striker, s2NewStriker, state.bowlingTeamId), state.bowlingTeamId, players, added);
    const nonStriker = initialisePlayer(resolve(s2NonStriker, s2NewNonStriker, state.bowlingTeamId), state.bowlingTeamId, players, added);
    const bowler = initialisePlayer(resolve(s2Bowler, s2NewBowler, state.battingTeamId), state.battingTeamId, players, added);
    if (!striker || !nonStriker || !bowler
      || striker.playerId === nonStriker.playerId
      || striker.name.toLowerCase() === nonStriker.name.toLowerCase()) { setMsg({ text: t('selectPlayer'), ok: false }); return; }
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
    next.previousBowlerId = undefined;
    next.firstInningsScore = state.firstInningsScore ?? state.score;
    // Preserve any admin-revised target; otherwise first innings score + 1.
    next.target = effectiveTarget(state);
    setSecondSetup(false);
    commit(next, '2nd innings started', {
      status: 'live',
      battingTeamId: next.battingTeamId,
      bowlingTeamId: next.bowlingTeamId,
    }, added);
  }

  return (
    <div className="stack scorer-page" style={{ gap: 12 }}>
      {/* Live scoreboard & ball timeline */}
      <div className="card scoreboard stack" style={{ gap: 8, padding: 14 }}>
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
          {state.innings === 2 && runsNeeded > 0 && !finished && (
            <div style={{ textAlign: 'right' }}>
              <div className="score-mid" style={{ color: 'var(--lime)' }}>{runsNeeded}</div>
              <div className="tiny muted">{t('need')} · {ballsRemaining} {t('balls')}</div>
            </div>
          )}
        </div>
        <div className="stat-strip" style={{ margin: '4px 0 0' }}>
          <div className="stat"><div className="stat-val small" style={{ fontWeight: 800 }}>{crease.striker?.name ?? '—'}*</div><div className="stat-label">{crease.striker?.runs ?? 0}({crease.striker?.balls ?? 0}) · {t('striker')}</div></div>
          <div className="stat"><div className="stat-val small" style={{ fontWeight: 800 }}>{crease.nonStriker?.name ?? '—'}</div><div className="stat-label">{crease.nonStriker?.runs ?? 0}({crease.nonStriker?.balls ?? 0}) · {t('nonStriker')}</div></div>
          <div className="stat"><div className="stat-val small" style={{ fontWeight: 800 }}>{crease.bowler?.name ?? '—'}</div><div className="stat-label">{crease.bowler ? `${crease.bowler.overs}.${crease.bowler.balls}-${crease.bowler.runs}-${crease.bowler.wickets}` : t('chooseNextBowler')} · {t('bowler')}</div></div>
        </div>
        <div className="between tiny muted">
          <button className="btn small btn-ghost" disabled={!canScore || locked} onClick={() => commit(swapStrike(state), t('swapStriker'))}>⇄ {t('swapStriker')}</button>
          <span>{t('extras')}: {state.extras?.total ?? 0}</span>
        </div>
        <div>
          <div className="between tiny muted" style={{ marginBottom: 6 }}>
            <span>{t('thisOver')}</span>
            {state.lastBallLabel && <span>{t('lastBall')}: {state.lastBallLabel}</span>}
          </div>
          <div className="balls-row">{overBalls.map((b, i) => <BallChip key={i} value={b} />)}</div>
        </div>
        {finished && <div className="notice small">{state.resultTextEn || t('matchFinished')}</div>}
        {msg && <div className={`notice ${msg.ok ? 'success' : 'error'} tiny`}>{msg.text}</div>}
        {syncState === 'error' && <div className="notice error tiny">{syncError} <button className="btn small" onClick={retrySync}>{t('retry')}</button></div>}
      </div>

      <BallCommentary state={state} location={commentaryLocation} limit={6} compact onRegenerate={regenerateCommentary} />

      {/* End-of-over bowler replacement */}
      {state.status === 'live' && !finished && state.needsBowler && (
        <div className="card stack replacement-card">
          <div>
            <div className="eyebrow">{t('overComplete')}</div>
            <h2 className="section-title">{t('chooseNextBowler')}</h2>
            <div className="tiny muted">
              {t('outgoingBowler')}: {players.find(p => p.id === state.previousBowlerId)?.name ?? '—'}
              {figure(state, state.previousBowlerId ?? '') ? ` · ${figure(state, state.previousBowlerId ?? '')}` : ''}
            </div>
          </div>
          <PlayerPicker
            id="replacement-bowler"
            label={`${t('nextBowler')} (${bowling?.name ?? ''})`}
            value={nextBowlerId} typed={nextBowlerNew}
            onSelect={setNextBowlerId} onTyped={setNextBowlerNew}
            options={replacementBowlerOptions}
          />
          {!replacementBowlerOptions.length && <div className="notice small">{t('noEligibleBowler')} <Link to={withTournamentPath('/admin/setup', slug)} style={{ textDecoration: 'underline' }}>{t('editSetup')}</Link></div>}
          <div className="toolbar">
            <button className="btn btn-primary" disabled={locked} onClick={() => confirmBowlerReplacement()}>{t('confirmBowler')}</button>
            {replacementBowlerOptions.length > 0 && (
              <button className="btn" disabled={locked} onClick={() => confirmBowlerReplacement({
                playerId: replacementBowlerOptions[0].id, name: replacementBowlerOptions[0].name,
              })}>{t('autoPick')} · {replacementBowlerOptions[0].name}</button>
            )}
          </div>
        </div>
      )}

      {/* Pre-select the bowler for the upcoming over */}
      {canScore && (
        <details className="card panel">
          <summary><span>{t('preselectBowler')} ({bowling?.name})</span></summary>
          <div className="panel-body">
            <PlayerPicker
              id="preselect-bowler"
              label={t('nextBowler')}
              value={nextBowlerId} typed={nextBowlerNew}
              onSelect={setNextBowlerId} onTyped={setNextBowlerNew}
              options={nextOverOptions}
              placeholder={t('lineupHint')}
            />
          </div>
        </details>
      )}

      {secondSetup && (
        <div className="card stack">
          <h2 className="section-title">{t('selectPlayers')}</h2>
          <div className="tiny muted">{teamName(state.bowlingTeamId)} {t('vs')} {teamName(state.battingTeamId)} · {t('target')} {effectiveTarget(state)}</div>
          <PlayerPicker id="s2-striker" label={t('striker')} value={s2Striker} typed={s2NewStriker} onSelect={setS2Striker} onTyped={setS2NewStriker}
            options={players.filter(p => p.teamId === state.bowlingTeamId).map(p => ({ id: p.id, name: p.name }))} />
          <PlayerPicker id="s2-nonstriker" label={t('nonStriker')} value={s2NonStriker} typed={s2NewNonStriker} onSelect={setS2NonStriker} onTyped={setS2NewNonStriker}
            options={players.filter(p => p.teamId === state.bowlingTeamId).map(p => ({ id: p.id, name: p.name }))} />
          <PlayerPicker id="s2-bowler" label={t('openingBowler')} value={s2Bowler} typed={s2NewBowler} onSelect={setS2Bowler} onTyped={setS2NewBowler}
            options={players.filter(p => p.teamId === state.battingTeamId).map(p => ({ id: p.id, name: p.name }))} />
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
        {state.status === 'live' && !finished && (
          <button className="btn btn-danger" onClick={endInnings}>{state.innings === 1 ? t('endInnings') : t('endMatch')}</button>
        )}
        <Link className="btn" to={withTournamentPath(`/m/${match.id}`, slug)}>{t('watchLive')}</Link>
      </div>

      {/* Modern per-ball entry dock */}
      <div className="score-dock">
        <div className="dock-label tiny muted">
          <span>{t('ballEntry')} · {batting?.shortName || batting?.name}</span>
          <span>{t('thisOver')}: {overBalls.length}/6</span>
        </div>
        <div className="mode-bar">
          <div className="mode-tabs" role="tablist" aria-label={t('ballEntry')}>
            {(['runs', 'extras', 'wicket'] as EntryMode[]).map(m => (
              <button key={m} type="button" role="tab" aria-selected={mode === m}
                className={`mode-tab ${mode === m ? 'active' : ''}`}
                onClick={() => setMode(m)}>
                {m === 'runs' ? t('modeRuns') : m === 'extras' ? t('modeExtras') : t('modeWicket')}
              </button>
            ))}
          </div>
          <button type="button" className="mode-tab undo-tab" disabled={!history.length || !canWrite || locked} onClick={undo}>↩ {t('undo')}</button>
        </div>

        {mode === 'runs' && (
          <div className="score-pad" role="tabpanel">
            {[0, 1, 2, 3, 4, 5, 6].map(r => (
              <button key={r} type="button" className={`score-btn ${r === 4 || r === 6 ? 'boundary' : 'run'}`} disabled={!canScore} onClick={() => score({ kind: 'run', runs: r })}>{r}</button>
            ))}
          </div>
        )}

        {mode === 'extras' && (
          <div className="grid4 dock-body" role="tabpanel">
            {[0, 1, 2].map(r => (
              <button key={`wd${r}`} type="button" className="score-btn compact extra" disabled={!canScore} onClick={() => score({ kind: 'wide', runs: r })}>{r === 0 ? 'WD' : `WD+${r}`}</button>
            ))}
            {[0, 1, 2].map(r => (
              <button key={`nb${r}`} type="button" className="score-btn compact extra" disabled={!canScore} onClick={() => score({ kind: 'noball', runs: r })}>{r === 0 ? 'NB' : `NB+${r}`}</button>
            ))}
            {[1, 2, 3].map(r => (
              <button key={`b${r}`} type="button" className="score-btn compact extra" disabled={!canScore} onClick={() => score({ kind: 'bye', runs: r })}>B{r}</button>
            ))}
            {[1, 2, 3].map(r => (
              <button key={`lb${r}`} type="button" className="score-btn compact extra" disabled={!canScore} onClick={() => score({ kind: 'legbye', runs: r })}>LB{r}</button>
            ))}
          </div>
        )}

        {mode === 'wicket' && (
          <div className="stack dock-body dock-wicket" role="tabpanel" style={{ gap: 10 }}>
            <div className="grid2 form-grid">
              <div className="field">
                <label htmlFor="wicket-kind">{t('wicketType')}</label>
                <select id="wicket-kind" value={wicketKind} onChange={e => setWicketKind(e.target.value as WicketKind)}>
                  {WICKET_OPTIONS.map(o => <option key={o.value} value={o.value}>{lang === 'te' ? o.te : o.en}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="wicket-runs">{t('runsCompleted')}</label>
                <select id="wicket-runs" value={wicketRuns} onChange={e => setWicketRuns(Number(e.target.value))}>
                  {[0, 1, 2, 3].map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="out-batter">{t('outBatter')}</label>
              <select id="out-batter" value={outBatter} onChange={e => setOutBatter(e.target.value as 'striker' | 'non_striker')}>
                <option value="striker">{state.striker?.name ?? t('striker')} ({t('striker')})</option>
                <option value="non_striker">{state.nonStriker?.name ?? t('nonStriker')} ({t('nonStriker')})</option>
              </select>
            </div>
            {wicketKind === 'run_out' && (
              <label className="small row" style={{ gap: 8 }}>
                <input type="checkbox" checked={crossed} onChange={e => setCrossed(e.target.checked)} /> {t('crossed')}
              </label>
            )}
            <PlayerPicker
              id="incoming-batter"
              label={`${t('incomingBatter')} (${batting?.name ?? ''})`}
              value={nextBatsmanId} typed={nextBatsmanNew}
              onSelect={setNextBatsmanId} onTyped={setNextBatsmanNew}
              options={incomingBatterOptions}
            />
            {!incomingBatterOptions.length && <div className="notice small">{t('noEligibleBatter')}</div>}
            <button type="button" className="score-btn wicket btn-block" disabled={!canScore} onClick={confirmWicket}>{t('confirmWicket')}</button>
          </div>
        )}
      </div>
    </div>
  );
}
