import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { emptyMatchState, markManualResult, setManualRevision } from '../lib/scoring';
import type { ResultKind } from '../lib/types';
import { StatusPill, formatTime, shareWhatsApp } from '../components/ScoreBits';

const RESULT_KINDS: { value: ResultKind; en: string; te: string }[] = [
  { value: 'no_result', en: 'No result', te: 'ఫలితం లేదు' },
  { value: 'abandoned', en: 'Abandoned', te: 'రద్దైంది' },
  { value: 'tie', en: 'Tie', te: 'టై' },
  { value: 'win', en: 'Declared winner', te: 'విజేతను ప్రకటించు' },
  { value: 'walkover', en: 'Walkover', te: 'వాక్ఓవర్' },
];

export function AdminDashboard() {
  const { t, lang } = useI18n();
  const { tournament, teams, players, matches, getTeam, getState, points, updateMatchAndState, setState, resetDemo, slug, canWrite } = useStore();
  const authed = sessionStorage.getItem(`admin:${slug}`) === '1';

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

  if (!canWrite) return <div className="card stack"><div>{t('readOnlyHint')}</div><Link className="btn btn-primary" to={withTournamentPath('/admin', slug)}>{t('login')}</Link></div>;
  if (!authed) return <div className="card stack"><div>{t('adminOnly')}</div><Link className="btn btn-primary" to={withTournamentPath('/admin', slug)}>{t('login')}</Link></div>;

  const selectedMatch = matches.find(m => m.id === selectedMatchId) ?? matches[0];
  const selectedState = selectedMatch ? getState(selectedMatch.id) : undefined;
  const teamName = (id?: string) => getTeam(id)?.name ?? id ?? '';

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

  function reset() {
    if (resetText.trim() !== 'RESET') { setNotice(t('resetConfirm')); return; }
    if (!window.confirm('Reset all tournament data to demo?')) return;
    resetDemo();
    location.reload();
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="between">
        <div>
          <h1 className="page-title">{t('admin')} {t('dashboard')}</h1>
          <div className="muted">{lang === 'te' ? tournament.nameTe : tournament.nameEn}</div>
        </div>
        <div className="toolbar">
          <Link className="btn btn-primary" to={withTournamentPath("/admin/setup", slug)}>{t('editSetup')}</Link>
          <button className="btn small" onClick={() => setShowPins(v => !v)}>{showPins ? t('hide') : t('reveal')} PIN</button>
        </div>
      </div>

      {notice && <div className="notice success small">{notice}</div>}

      <section className="card stack">
        <div className="between"><h2 className="section-title" style={{ margin: 0 }}>{t('teams')}</h2></div>
        <div className="list">
          {teams.map(team => (
            <div key={team.id} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
              <div><strong>{team.shortName}</strong> <span className="muted">{team.name}</span></div>
              <span className="tiny muted">{players.filter(p => p.teamId === team.id).length} {t('players')}</span>
            </div>
          ))}
        </div>
        <div className="tiny muted">{teams.length} {t('teams')} • {players.length} {t('players')} • <Link to={withTournamentPath("/admin/setup", slug)} style={{ textDecoration: 'underline' }}>{t('editSetup')}</Link></div>
      </section>

      <section className="card stack">
        <div className="between">
          <h2 className="section-title" style={{ margin: 0 }}>{t('fixtures')}</h2>
          <button className="btn whatsapp small" onClick={() => shareWhatsApp(`Follow ${tournament.nameEn} live scores: ${window.location.origin}${withTournamentPath('/', slug)}`)}>{t('share')}</button>
        </div>
        <div className="list">
          {matches.map(m => (
            <div key={m.id} className="card" style={{ padding: 12 }}>
              <div className="between">
                <div>
                  <div className="tiny muted">{t('match')} {m.matchNumber} • {formatTime(m.scheduledAt)}</div>
                  <div style={{ fontWeight: 800 }}>{getTeam(m.teamAId)?.name} {t('vs')} {getTeam(m.teamBId)?.name}</div>
                  <div className="tiny muted">{m.oversLimit} {t('overs')} • PIN: {showPins ? m.scorerPin : '••••'}</div>
                </div>
                <StatusPill status={m.status} />
              </div>
              <div className="toolbar" style={{ marginTop: 10 }}>
                <Link className="btn small" to={`/score/${m.id}`}>{t('scorer')}</Link>
                <Link className="btn small" to={withTournamentPath(`/m/${m.id}`, slug)}>{t('watchLive')}</Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>{t('manualResult')}</h2>
        <div className="field">
          <label>{t('selectMatch')}</label>
          <select value={selectedMatch?.id ?? ''} onChange={e => { setSelectedMatchId(e.target.value); setNotice(''); }}>
            {matches.map(m => <option key={m.id} value={m.id}>{t('match')} {m.matchNumber}: {getTeam(m.teamAId)?.shortName} {t('vs')} {getTeam(m.teamBId)?.shortName}</option>)}
          </select>
        </div>
        {selectedState?.revision && (
          <div className="notice small">
            {t('revisedOvers')}: {selectedState.revision.oversLimit ?? '-'} • {t('revisedTarget')}: {selectedState.revision.target ?? '-'} • {selectedState.revision.note}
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

        <div className="divider" />
        <form className="stack" onSubmit={applyRevision}>
          <div className="section-title" style={{ margin: 0 }}>{t('applyRevision')}</div>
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

        <div className="divider" />
        <div className="section-title" style={{ margin: 0 }}>{t('auditLog')}</div>
        {selectedState?.auditLog?.length ? (
          <div className="list">
            {[...selectedState.auditLog].reverse().map(entry => (
              <div key={entry.id} className="small" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                <div className="tiny muted">{new Date(entry.at).toLocaleString()} • {entry.kind}</div>
                <div>{entry.note}</div>
                {entry.detail && <div className="tiny muted">{entry.detail}</div>}
              </div>
            ))}
          </div>
        ) : <div className="tiny muted">{t('noAuditYet')}</div>}
      </section>

      <section className="card">
        <div className="between" style={{ marginBottom: 10 }}>
          <h2 className="section-title" style={{ margin: 0 }}>{t('pointsTable')}</h2>
          <span className="tiny muted">{t('autoCalculated')}</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>#</th><th>{t('teams')}</th><th className="num">{t('played')}</th><th className="num">{t('won')}</th><th className="num">{t('lost')}</th><th className="num">{t('tied')}</th><th className="num">{t('nrr')}</th><th className="num">{t('points')}</th></tr></thead>
            <tbody>
              {points.map((r, i) => (
                <tr key={r.teamId}>
                  <td>{i + 1}</td>
                  <td style={{ fontWeight: 700 }}>{getTeam(r.teamId)?.name}</td>
                  <td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.lost}</td><td className="num">{r.tied + r.noResult}</td>
                  <td className="num">{r.nrr > 0 ? '+' : ''}{r.nrr.toFixed(3)}</td><td className="num" style={{ fontWeight: 800 }}>{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>{t('resetDemo')}</h2>
        <div className="tiny muted">{t('resetConfirm')}</div>
        <div className="row">
          <input value={resetText} onChange={e => setResetText(e.target.value)} placeholder="RESET" style={{ maxWidth: 160 }} />
          <button className="btn btn-danger" onClick={reset}>{t('resetDemo')}</button>
        </div>
      </section>
    </div>
  );
}
