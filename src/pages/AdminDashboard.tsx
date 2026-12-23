import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { useI18n } from '../lib/i18n';
import { DEMO_OWNER_EMAIL, useStore, withTournamentPath } from '../lib/store';
import { db, hasFirebase } from '../lib/firebase';
import { emptyMatchState, markManualResult, setManualRevision } from '../lib/scoring';
import type { ResultKind } from '../lib/types';
import { StatusPill, formatTime, shareWhatsApp, copyText } from '../components/ScoreBits';
import { Icon } from '../components/Icon';

type ScorerInvite = { email: string; label?: string; active: boolean; addedBy?: string };

const RESULT_KINDS: { value: ResultKind; en: string; te: string }[] = [
  { value: 'no_result', en: 'No result', te: 'ఫలితం లేదు' },
  { value: 'abandoned', en: 'Abandoned', te: 'రద్దైంది' },
  { value: 'tie', en: 'Tie', te: 'టై' },
  { value: 'win', en: 'Declared winner', te: 'విజేతను ప్రకటించు' },
  { value: 'walkover', en: 'Walkover', te: 'వాక్ఓవర్' },
];

export function AdminDashboard() {
  const { t, lang } = useI18n();
  const {
    tournament, teams, players, matches, getTeam, getState, updateMatchAndState, setState,
    resetDemo, slug, isAdmin, userEmail, ready,
  } = useStore();

  const [showPins, setShowPins] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState(matches[0]?.id ?? '');
  const [resultKind, setResultKind] = useState<ResultKind>('no_result');
  const [resultWinner, setResultWinner] = useState('');
  const [resultNote, setResultNote] = useState('');
  const [marginRuns, setMarginRuns] = useState('');
  const [marginWickets, setMarginWickets] = useState('');
  const [revisedOvers, setRevisedOvers] = useState('');
  const [revisedTarget, setRevisedTarget] = useState('');
  const [revisionNote, setRevisionNote] = useState('');
  const [notice, setNotice] = useState('');
  const [resetText, setResetText] = useState('');
  const [invites, setInvites] = useState<ScorerInvite[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteLabel, setInviteLabel] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState('');

  useEffect(() => {
    if (!hasFirebase || !db || !isAdmin || !slug) return;
    return onSnapshot(collection(db, 'tournaments', slug, 'scorerInvites'), (snap) => {
      const list: ScorerInvite[] = [];
      snap.forEach(d => list.push(d.data() as ScorerInvite));
      setInvites(list.sort((a, b) => a.email.localeCompare(b.email)));
    }, () => setInvites([]));
  }, [slug, isAdmin]);
  const visibleInvites = hasFirebase && isAdmin ? invites : [];

  if (!ready) return <div className="card stack">{t('syncing')}</div>;
  if (!isAdmin) return <div className="card stack"><div>{t('adminOnly')}</div><Link className="btn btn-primary" to={withTournamentPath('/admin', slug)}>{t('login')}</Link></div>;

  const selectedMatch = matches.find(m => m.id === selectedMatchId) ?? matches[0];
  const selectedState = selectedMatch ? getState(selectedMatch.id) : undefined;
  const teamName = (id?: string) => getTeam(id)?.name ?? id ?? '';
  const scorerLoginUrl = `${window.location.origin}${withTournamentPath('/score', slug)}`;

  function declareResult(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMatch) return;
    if (!resultNote.trim()) { setNotice(t('noteRequired')); return; }
    if ((resultKind === 'win' || resultKind === 'walkover') && !resultWinner) { setNotice(t('winner')); return; }
    try {
      const outcome = markManualResult(selectedMatch, selectedState ?? emptyMatchState(selectedMatch), {
        kind: resultKind,
        winnerTeamId: (resultKind === 'win' || resultKind === 'walkover') ? resultWinner : undefined,
        marginRuns: marginRuns ? Number(marginRuns) : undefined,
        marginWickets: marginWickets ? Number(marginWickets) : undefined,
        note: resultNote,
      }, teamName);
      updateMatchAndState(selectedMatch.id, outcome.matchPatch, outcome.state);
      setNotice(`${t('declareResult')}: ${outcome.state.resultTextEn ?? ''}`);
      setResultNote('');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  }

  function applyRevision(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMatch) return;
    if (!revisionNote.trim()) { setNotice(t('noteRequired')); return; }
    const revised = setManualRevision(selectedState ?? emptyMatchState(selectedMatch), {
      oversLimit: revisedOvers ? Number(revisedOvers) : undefined,
      target: revisedTarget ? Number(revisedTarget) : undefined,
      note: revisionNote,
    });
    setState(selectedMatch.id, revised);
    setNotice(t('applyRevision'));
    setRevisionNote('');
  }

  async function saveInvite(active: boolean, label?: string) {
    const email = inviteEmail.trim().toLowerCase();
    if (!hasFirebase || !db || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInviteError('Enter a valid email address.');
      return;
    }
    setInviteBusy(true); setInviteError('');
    try {
      await setDoc(doc(db, 'tournaments', slug, 'scorerInvites', email), {
        email,
        label: label ?? inviteLabel.trim(),
        active,
        addedBy: userEmail || DEMO_OWNER_EMAIL,
        createdAt: serverTimestamp(),
      }, { merge: true });
      setInviteEmail(''); setInviteLabel('');
      setNotice(t('inviteSaved'));
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : String(err));
    } finally { setInviteBusy(false); }
  }

  async function toggleInvite(invite: ScorerInvite) {
    if (!hasFirebase || !db) return;
    setInviteBusy(true);
    try {
      await setDoc(doc(db, 'tournaments', slug, 'scorerInvites', invite.email), {
        ...invite,
        active: !invite.active,
        revokedAt: invite.active ? serverTimestamp() : null,
      }, { merge: true });
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : String(err));
    } finally { setInviteBusy(false); }
  }

  async function removeInvite(email: string) {
    if (!hasFirebase || !db) return;
    setInviteBusy(true);
    try { await deleteDoc(doc(db, 'tournaments', slug, 'scorerInvites', email)); }
    catch (err) { setInviteError(err instanceof Error ? err.message : String(err)); }
    finally { setInviteBusy(false); }
  }

  function reset() {
    if (resetText.trim() !== 'RESET') { setNotice(t('resetConfirm')); return; }
    if (!window.confirm('Reset all tournament data to demo?')) return;
    resetDemo();
    location.reload();
  }

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">{lang === 'te' ? tournament.nameTe : tournament.nameEn}</div>
          <h1 className="page-title">{t('admin')} · {t('dashboard')}</h1>
          <div className="tiny muted">{teams.length} {t('teams')} · {players.length} {t('players')} · {matches.length} {t('fixtures')}</div>
        </div>
        <Link className="btn btn-primary small" to={withTournamentPath('/admin/setup', slug)}>{t('editSetup')}</Link>
      </div>

      {notice && <div className="notice success small">{notice}</div>}

      {hasFirebase && (
        <section className="card stack" style={{ gap: 10 }}>
          <div className="between">
            <h2 className="section-title">{t('scorerAccess')}</h2>
            <span className="tiny muted">{t('admin')} {t('manage')}</span>
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>{t('scorerInviteOnly')}</p>
          <form className="grid2 form-grid" onSubmit={e => { e.preventDefault(); void saveInvite(true); }}>
            <div className="field">
              <label>{t('scorerEmail')}</label>
              <input type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="scorer@example.com" autoComplete="off" required />
            </div>
            <div className="field">
              <label>{t('scorerLabel')}</label>
              <input value={inviteLabel} onChange={e => setInviteLabel(e.target.value)} placeholder="Scorer 1" />
            </div>
            <button className="btn btn-primary" type="submit" disabled={inviteBusy}><Icon name="plus" size={16} /> {t('inviteScorer')}</button>
          </form>
          {inviteError && <div className="notice error small">{inviteError}</div>}
          <div className="field">
            <label>{t('scorerLoginLink')}</label>
            <div className="row">
              <input readOnly value={scorerLoginUrl} onFocus={e => e.currentTarget.select()} />
              <button className="btn small" type="button" onClick={() => void copyText(scorerLoginUrl).then(ok => ok && setNotice(t('linkCopied')))}><Icon name="copy" size={15} /> {t('copyLink')}</button>
            </div>
          </div>
          {visibleInvites.length ? (
            <div className="list">
              {visibleInvites.map(inv => (
                <div key={inv.email} className="between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="small" style={{ fontWeight: 750, overflowWrap: 'anywhere' }}>{inv.label || inv.email}</div>
                    <div className="tiny muted">{inv.email} · <span style={{ color: inv.active ? 'var(--accent)' : 'var(--red)' }}>{inv.active ? t('active') : t('revoked')}</span></div>
                  </div>
                  <div className="toolbar">
                    <button className="btn small" disabled={inviteBusy} onClick={() => void toggleInvite(inv)}>{inv.active ? t('revoke') : t('reinvite')}</button>
                    <button className="btn small btn-ghost" disabled={inviteBusy} onClick={() => void removeInvite(inv.email)}>{t('removeInvite')}</button>
                  </div>
                </div>
              ))}
            </div>
          ) : <div className="tiny muted">{t('noScorersYet')}</div>}
        </section>
      )}

      <section className="card stack" style={{ gap: 10 }}>
        <div className="between">
          <h2 className="section-title">{t('fixtures')}</h2>
          <button className="btn small btn-ghost" onClick={() => setShowPins(v => !v)}>{showPins ? t('hide') : t('reveal')} PIN</button>
        </div>
        <div className="list">
          {matches.map(m => (
            <div key={m.id} className="card" style={{ padding: 12, boxShadow: 'none' }}>
              <div className="between">
                <div className="small muted">{t('match')} {m.matchNumber} · {formatTime(m.scheduledAt)}</div>
                <StatusPill status={m.status} />
              </div>
              <div style={{ fontWeight: 800, margin: '4px 0' }}>{getTeam(m.teamAId)?.name} {t('vs')} {getTeam(m.teamBId)?.name}</div>
              <div className="between">
                <span className="tiny muted">{m.oversLimit} {t('overs')} · PIN: {showPins ? m.scorerPin : '••••'}</span>
                <div className="toolbar">
                  <Link className="btn small" to={withTournamentPath(`/score/${m.id}`, slug)}>{t('scorer')}</Link>
                  <Link className="btn small" to={withTournamentPath(`/m/${m.id}`, slug)}>{t('watchLive')}</Link>
                </div>
              </div>
            </div>
          ))}
        </div>
        <button className="btn small btn-ghost" onClick={() => shareWhatsApp(`Follow ${tournament.nameEn} live scores: ${window.location.origin}${withTournamentPath('/', slug)}`)}>
          <Icon name="share" size={15} /> {t('share')}
        </button>
      </section>

      <section className="card stack" style={{ gap: 10 }}>
        <div className="between">
          <h2 className="section-title">{t('manualResult')}</h2>
          <span className="tiny muted">{t('auditLog')}</span>
        </div>
        <div className="field">
          <label>{t('selectMatch')}</label>
          <select value={selectedMatch?.id ?? ''} onChange={e => { setSelectedMatchId(e.target.value); setNotice(''); }}>
            {matches.map(m => <option key={m.id} value={m.id}>{t('match')} {m.matchNumber}: {getTeam(m.teamAId)?.shortName} {t('vs')} {getTeam(m.teamBId)?.shortName}</option>)}
          </select>
        </div>
        {selectedState?.revision && (
          <div className="notice small">
            {t('revisedOvers')}: {selectedState.revision.oversLimit ?? '-'} · {t('revisedTarget')}: {selectedState.revision.target ?? '-'} · {selectedState.revision.note}
          </div>
        )}

        <form className="stack" onSubmit={declareResult}>
          <div className="grid2 form-grid">
            <div className="field">
              <label>{t('resultType')}</label>
              <select value={resultKind} onChange={e => setResultKind(e.target.value as ResultKind)}>
                {RESULT_KINDS.map(k => <option key={k.value} value={k.value}>{lang === 'te' ? k.te : k.en}</option>)}
              </select>
            </div>
            {(resultKind === 'win' || resultKind === 'walkover') && (
              <div className="field">
                <label>{t('winner')}</label>
                <select value={resultWinner} onChange={e => setResultWinner(e.target.value)}>
                  <option value="">{t('selectMatch')}</option>
                  {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
                </select>
              </div>
            )}
          </div>
          {resultKind === 'win' && (
            <div className="grid2 form-grid">
              <div className="field"><label>{t('marginRuns')}</label><input type="number" min="0" value={marginRuns} onChange={e => setMarginRuns(e.target.value)} /></div>
              <div className="field"><label>{t('marginWickets')}</label><input type="number" min="0" max="10" value={marginWickets} onChange={e => setMarginWickets(e.target.value)} /></div>
            </div>
          )}
          <div className="field">
            <label>{t('optionalNote')}</label>
            <input value={resultNote} onChange={e => setResultNote(e.target.value)} placeholder={t('optionalNote')} />
          </div>
          <button className="btn btn-primary" type="submit">{t('declareResult')}</button>
        </form>

        <details className="card panel" style={{ boxShadow: 'none' }}>
          <summary><span>{t('applyRevision')}</span></summary>
          <div className="panel-body">
            <form className="stack" onSubmit={applyRevision}>
              <div className="grid2 form-grid">
                <div className="field"><label>{t('revisedOvers')}</label><input type="number" min="1" value={revisedOvers} onChange={e => setRevisedOvers(e.target.value)} /></div>
                <div className="field"><label>{t('revisedTarget')}</label><input type="number" min="1" value={revisedTarget} onChange={e => setRevisedTarget(e.target.value)} /></div>
              </div>
              <div className="field">
                <label>{t('optionalNote')}</label>
                <input value={revisionNote} onChange={e => setRevisionNote(e.target.value)} placeholder={t('optionalNote')} />
              </div>
              <button className="btn" type="submit">{t('applyRevision')}</button>
            </form>
          </div>
        </details>

        <details className="card panel" style={{ boxShadow: 'none' }}>
          <summary><span>{t('auditLog')}</span></summary>
          <div className="panel-body">
            {selectedState?.auditLog?.length ? (
              <div className="list">
                {[...selectedState.auditLog].reverse().map(entry => (
                  <div key={entry.id} className="small" style={{ paddingBottom: 6, borderBottom: '1px solid var(--line)' }}>
                    <div className="tiny muted">{new Date(entry.at).toLocaleString()} · {entry.kind}</div>
                    <div>{entry.note}</div>
                    {entry.detail && <div className="tiny muted">{entry.detail}</div>}
                  </div>
                ))}
              </div>
            ) : <div className="tiny muted">{t('noAuditYet')}</div>}
          </div>
        </details>
      </section>

      <details className="card panel">
        <summary><span>{t('resetDemo')}</span></summary>
        <div className="panel-body">
          <div className="tiny muted">{t('resetConfirm')}</div>
          <div className="row">
            <input value={resetText} onChange={e => setResetText(e.target.value)} placeholder="RESET" style={{ maxWidth: 160 }} />
            <button className="btn btn-danger" onClick={reset}>{t('resetDemo')}</button>
          </div>
        </div>
      </details>
    </div>
  );
}
