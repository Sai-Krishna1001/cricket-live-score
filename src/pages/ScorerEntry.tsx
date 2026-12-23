import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { friendlyAuthError, useAuth } from '../lib/auth';
import { clearFailures, lockSeconds, recordFailure } from '../lib/rateLimit';
import { Icon } from '../components/Icon';

export function ScorerEntry() {
  const { id } = useParams();
  const { t } = useI18n();
  const { matches, getMatch, getTeam, tournament, slug, canWrite } = useStore();
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [matchId, setMatchId] = useState(id || matches[0]?.id || '');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const match = getMatch(matchId || id);
  const hasOwner = Boolean(tournament.ownerEmail);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    const m = getMatch(matchId);
    const scope = `scorer:${slug}:${matchId}`;
    const wait = lockSeconds(scope);
    if (wait > 0) { setErr(`${t('tooManyAttempts')} ${wait}s`); setBusy(false); return; }
    try {
      if (!m) throw new Error('Select a match first.');
      if (!pin.trim() || pin.trim() !== m.scorerPin) {
        const locked = recordFailure(scope);
        setErr(locked > 0 ? `${t('tooManyAttempts')} ${locked}s` : t('wrongPin'));
        return;
      }
      if (hasOwner && !canWrite) {
        const signed = await signIn(email, password);
        const ownerMatches = (!tournament.ownerEmail || signed.email?.toLowerCase() === tournament.ownerEmail.toLowerCase())
          && (!tournament.ownerUid || signed.uid === tournament.ownerUid);
        if (!ownerMatches) throw new Error('This account does not own this tournament.');
      }
      clearFailures(scope);
      sessionStorage.setItem(`scorer:${slug}:${m.id}`, '1');
      nav(withTournamentPath(m.status === 'upcoming' ? `/score/${m.id}/setup` : `/score/${m.id}/console`, slug));
    } catch (error) {
      setErr(friendlyAuthError(error));
    }
    setBusy(false);
  }

  return (
    <div className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
      <div>
        <div className="eyebrow">{t('scorer')}</div>
        <h1 className="page-title">{t('login')}</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{t('scorerOnly')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        <div className="field">
          <label>{t('match')}</label>
          <select value={matchId} onChange={e => setMatchId(e.target.value)}>
            {matches.map(m => {
              const a = getTeam(m.teamAId); const b = getTeam(m.teamBId);
              return <option key={m.id} value={m.id}>#{m.matchNumber} {a?.shortName} vs {b?.shortName}</option>;
            })}
          </select>
        </div>
        {match && <div className="notice small">{getTeam(match.teamAId)?.name} {t('vs')} {getTeam(match.teamBId)?.name}</div>}
        <div className="field">
          <label>PIN</label>
          <input inputMode="numeric" type="password" value={pin} onChange={e => setPin(e.target.value)} placeholder="••••" maxLength={8} autoComplete="off" />
        </div>
        {hasOwner && !canWrite && (
          <div className="stack" style={{ gap: 10 }}>
            <div className="tiny muted">{t('ownerLoginHint')}</div>
            <div className="field"><label>{t('email')}</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></div>
            <div className="field"><label>{t('password')}</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></div>
          </div>
        )}
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}><Icon name="admin" size={17} /> {busy ? '...' : t('continue')}</button>
      </form>
    </div>
  );
}
