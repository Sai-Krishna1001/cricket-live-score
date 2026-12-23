import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { uid } from '../lib/id';
import { hasScorerAccess } from '../lib/scorerSession';
import { claimScorerLock, releaseScorerLock } from '../lib/scoringLock';
import { hasFirebase } from '../lib/firebase';
import type { BatterStats, BowlerStats, MatchState, Player } from '../lib/types';
import { initialisePlayer, type Pick } from '../lib/scoring';

const NEW = '__new__';

export function MatchSetup() {
  const { id } = useParams();
  const nav = useNavigate();
  const { t } = useI18n();
  const { getMatch, getTeam, players, updateMatchAndState, slug, canWrite, ready, userEmail } = useStore();
  const match = getMatch(id);
  const authed = Boolean(id && match && hasScorerAccess(slug, match.id, match.scorerPin, userEmail));

  const initialToss = match?.tossWinnerTeamId || match?.teamAId || '';
  const initialDecision = match?.tossDecision || 'bat';
  const initialBatting = initialDecision === 'bat' ? initialToss : (initialToss === match?.teamAId ? match?.teamBId : match?.teamAId) || '';
  const initialBowling = initialDecision === 'bowl' ? initialToss : (initialToss === match?.teamAId ? match?.teamBId : match?.teamAId) || '';

  const [tossWinner, setTossWinner] = useState(initialToss);
  const [decision, setDecision] = useState<'bat' | 'bowl'>(initialDecision);
  const [strikerSel, setStrikerSel] = useState(players.find(p => p.teamId === initialBatting)?.id || '');
  const [nonStrikerSel, setNonStrikerSel] = useState(players.filter(p => p.teamId === initialBatting)[1]?.id || '');
  const [bowlerSel, setBowlerSel] = useState(players.find(p => p.teamId === initialBowling)?.id || '');
  const [strikerNew, setStrikerNew] = useState('');
  const [nonStrikerNew, setNonStrikerNew] = useState('');
  const [bowlerNew, setBowlerNew] = useState('');
  const [error, setError] = useState('');
  const [formKey, setFormKey] = useState('');
  const [lockOk, setLockOk] = useState(!hasFirebase);
  const handoffRef = useRef(false);

  // Re-seed the form once real tournament data arrives (seed data is shown while loading).
  const nextKey = `${ready}:${match?.id ?? ''}:${match?.tossWinnerTeamId ?? ''}:${match?.tossDecision ?? ''}:${players.length}`;
  if (ready && match && formKey !== nextKey) {
    setFormKey(nextKey);
    setTossWinner(initialToss);
    setDecision(initialDecision);
    setStrikerSel(players.find(p => p.teamId === initialBatting)?.id || '');
    setNonStrikerSel(players.filter(p => p.teamId === initialBatting)[1]?.id || '');
    setBowlerSel(players.find(p => p.teamId === initialBowling)?.id || '');
    setStrikerNew(''); setNonStrikerNew(''); setBowlerNew(''); setError('');
  }

  const lockEligible = Boolean(ready && authed && canWrite && id && match?.status === 'upcoming');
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
    return () => {
      active = false;
      window.clearInterval(timer);
      if (claimed && !handoffRef.current) void releaseScorerLock(slug, id);
    };
  }, [slug, id, lockEligible]);

  if (!ready) return <div className="card">{t('syncing')}</div>;
  if (!match || !getTeam(match.teamAId) || !getTeam(match.teamBId)) return <div className="card">Match not found.</div>;

  const a = getTeam(match.teamAId)!;
  const b = getTeam(match.teamBId)!;
  const other = (teamId: string) => teamId === match.teamAId ? match.teamBId : match.teamAId;
  const battingTeamId = decision === 'bat' ? tossWinner : other(tossWinner);
  const bowlingTeamId = other(battingTeamId);
  const batPlayers = players.filter(p => p.teamId === battingTeamId);
  const bowlPlayers = players.filter(p => p.teamId === bowlingTeamId);

  if (!authed || !canWrite) return <div className="card stack"><div>{t('scorerOnly')}</div><Link className="btn btn-primary" to={withTournamentPath(`/score/${match.id}`, slug)}>{t('login')}</Link></div>;
  if (match.status !== 'upcoming') return <div className="card stack"><div className="notice error">{t('matchAlreadyStarted')}</div><Link className="btn btn-primary" to={withTournamentPath(`/score/${match.id}/console`, slug)}>{t('watchLive')}</Link></div>;
  if (!lockOk) return <div className="card stack"><div className="notice error">{t('scorerConflict')}</div><button className="btn btn-primary" onClick={() => void claimScorerLock(slug, match.id).then(setLockOk)}>{t('retry')}</button></div>;

  function resetPlayers(winner: string, choice: 'bat' | 'bowl') {
    const batting = choice === 'bat' ? winner : other(winner);
    const bowling = other(batting);
    const strike = players.find(p => p.teamId === batting);
    setStrikerSel(strike?.id || '');
    setNonStrikerSel(players.find(p => p.teamId === batting && p.id !== strike?.id)?.id || '');
    setBowlerSel(players.find(p => p.teamId === bowling)?.id || '');
    setStrikerNew(''); setNonStrikerNew(''); setBowlerNew('');
  }

  function chooseWinner(teamId: string) {
    setTossWinner(teamId);
    resetPlayers(teamId, decision);
  }

  function chooseDecision(next: 'bat' | 'bowl') {
    setDecision(next);
    resetPlayers(tossWinner, next);
  }

  function resolve(sel: string, typed: string, teamId: string): Pick | null {
    if (sel === NEW) {
      const name = typed.trim();
      return name ? { playerId: uid('p'), name } : null;
    }
    const p = players.find(x => x.id === sel && x.teamId === teamId);
    return p ? { playerId: p.id, name: p.name } : null;
  }

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (!match) return;
    if (hasFirebase && !(await claimScorerLock(slug, match.id))) {
      setError(t('scorerConflict'));
      setLockOk(false);
      return;
    }
    const addedPlayers: Player[] = [];
    const striker = initialisePlayer(resolve(strikerSel, strikerNew, battingTeamId) ?? undefined, battingTeamId, players, addedPlayers);
    const nonStriker = initialisePlayer(resolve(nonStrikerSel, nonStrikerNew, battingTeamId) ?? undefined, battingTeamId, players, addedPlayers);
    const bowler = initialisePlayer(resolve(bowlerSel, bowlerNew, bowlingTeamId) ?? undefined, bowlingTeamId, players, addedPlayers);
    if (!striker || !nonStriker || !bowler
      || striker.playerId === nonStriker.playerId
      || striker.name.toLowerCase() === nonStriker.name.toLowerCase()) { setError(t('selectPlayer')); return; }
    setError('');
    const now = new Date().toISOString();
    const batter = (p: Pick): BatterStats => ({ ...p, runs: 0, balls: 0, fours: 0, sixes: 0 });
    const bowl: BowlerStats = { ...bowler, overs: 0, balls: 0, maidens: 0, runs: 0, wickets: 0 };
    const state: MatchState = {
      matchId: match.id, status: 'live', innings: 1,
      battingTeamId, bowlingTeamId,
      score: 0, wickets: 0, oversCompleted: 0, ballsInOver: 0,
      striker: batter(striker), nonStriker: batter(nonStriker), bowler: bowl,
      currentOverBalls: [], extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 },
      battingCard: [], bowlingCard: [], lastBallLabel: 'Match started', lastUpdatedAt: now,
    };
    updateMatchAndState(match.id, {
      status: 'live',
      tossWinnerTeamId: tossWinner,
      tossDecision: decision,
      battingTeamId,
      bowlingTeamId,
    }, state, addedPlayers);
    // Keep the lock through the setup → console handoff.
    handoffRef.current = true;
    nav(withTournamentPath(`/score/${match.id}/console`, slug));
  }

  function playerField(label: string, value: string, setValue: (v: string) => void, typed: string, setTyped: (v: string) => void, roster: typeof players) {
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

  return (
    <div className="stack" style={{ maxWidth: 560, margin: '0 auto' }}>
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="eyebrow">{t('match')} {match.matchNumber} · {match.oversLimit} {t('overs')}</div>
          <h1 className="page-title">{t('setupMatch')}</h1>
          <div className="small muted">{a.name} {t('vs')} {b.name}</div>
        </div>
        <Link to={withTournamentPath('/score', slug)} className="btn small">{t('back')}</Link>
      </div>

      {batPlayers.length < 2 || bowlPlayers.length < 1 ? (
        <div className="notice error small">
          {t('needPlayers')} <Link to={withTournamentPath('/admin/setup', slug)} style={{ textDecoration: 'underline' }}>{t('editSetup')}</Link>
        </div>
      ) : null}

      <form className="card stack" onSubmit={start}>
        <div className="eyebrow">{t('toss')}</div>
        <div className="grid2 form-grid">
          <div className="field">
            <label>{t('toss')}</label>
            <select value={tossWinner} onChange={e => chooseWinner(e.target.value)}>
              <option value={match.teamAId}>{a.name}</option>
              <option value={match.teamBId}>{b.name}</option>
            </select>
          </div>
          <div className="field">
            <label>{t('choseTo')}</label>
            <select value={decision} onChange={e => chooseDecision(e.target.value as 'bat' | 'bowl')}>
              <option value="bat">{t('bat')}</option>
              <option value="bowl">{t('bowl')}</option>
            </select>
          </div>
        </div>
        <div className="notice small">{t('batting')}: <strong>{getTeam(battingTeamId)?.name}</strong> · {t('bowling')}: <strong>{getTeam(bowlingTeamId)?.name}</strong></div>

        <div className="divider" style={{ margin: '4px 0' }} />
        <div className="eyebrow">{t('selectPlayers')}</div>
        {playerField(t('striker'), strikerSel, setStrikerSel, strikerNew, setStrikerNew, batPlayers)}
        {playerField(t('nonStriker'), nonStrikerSel, setNonStrikerSel, nonStrikerNew, setNonStrikerNew, batPlayers)}
        {playerField(t('openingBowler'), bowlerSel, setBowlerSel, bowlerNew, setBowlerNew, bowlPlayers)}

        {error && <div className="notice error small">{error}</div>}
        <button className="btn btn-primary btn-block" type="submit">{t('startInnings')}</button>
      </form>
    </div>
  );
}
