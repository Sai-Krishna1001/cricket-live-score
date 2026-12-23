import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { friendlyAuthError, useAuth } from '../lib/auth';
import { grantScorerAccess } from '../lib/scorerSession';
import { clearFailures, lockSeconds, recordFailure } from '../lib/rateLimit';
import { Icon } from '../components/Icon';

export function ScorerEntry() {
  const { id } = useParams();
  const { t } = useI18n();
  const { matches, getMatch, getTeam, slug, canWrite, isAdmin, userEmail, ready } = useStore();
  const { user, ready: authReady, signIn, signUp, signOutUser } = useAuth();
  const nav = useNavigate();
  const [selectedId, setSelectedId] = useState('');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const matchId = id || (matches.some(m => m.id === selectedId) ? selectedId : (matches[0]?.id || ''));
  const match = getMatch(matchId);

  async function authSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      if (creating) await signUp(email, password);
      else await signIn(email, password);
    } catch (error) {
      setErr(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const m = getMatch(matchId);
      const scope = `scorer:${slug}:${matchId}:${userEmail}`;
      const wait = lockSeconds(scope);
      if (wait > 0) { setErr(`${t('tooManyAttempts')} ${wait}s`); return; }
      if (!m) throw new Error('Select a match first.');
      if (!pin.trim() || pin.trim() !== m.scorerPin) {
        const locked = recordFailure(scope);
        setErr(locked > 0 ? `${t('tooManyAttempts')} ${locked}s` : t('wrongPin'));
        return;
      }
      clearFailures(scope);
      grantScorerAccess(slug, m.id, m.scorerPin, userEmail);
      if (!['live', 'innings_break'].includes(m.status)) {
        if (m.status === 'upcoming') nav(withTournamentPath(`/score/${m.id}/setup`, slug));
        else nav(withTournamentPath(`/m/${m.id}`, slug));
      } else {
        nav(withTournamentPath(`/score/${m.id}/console`, slug));
      }
    } catch (error) {
      setErr(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  }

  if (!authReady || !ready) return <div className="card stack">{t('syncing')}</div>;

  if (!user) {
    return (
      <div className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
        <div>
          <div className="eyebrow">{t('scorerAccess')}</div>
          <h1 className="page-title">{t('login')}</h1>
          <p className="small muted" style={{ margin: '6px 0 0' }}>{t('scorerInviteOnly')}</p>
        </div>
        <form className="card stack" onSubmit={authSubmit}>
          <div className="field"><label>{t('email')}</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></div>
          <div className="field"><label>{t('password')}</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={creating ? 'new-password' : 'current-password'} minLength={6} required /></div>
          {err && <div className="notice error">{err}</div>}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}><Icon name="admin" size={17} /> {busy ? '...' : creating ? t('createAccount') : t('signIn')}</button>
          <button type="button" className="btn btn-ghost small btn-block" onClick={() => { setCreating(v => !v); setErr(''); }}>
            {creating ? t('signIn') : t('createAccount')}
          </button>
        </form>
        <Link className="btn small btn-block" to={withTournamentPath('/', slug)}>{t('home')}</Link>
      </div>
    );
  }

  if (!canWrite) {
    return (
      <div className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
        <div>
          <div className="eyebrow">{t('scorerAccess')}</div>
          <h1 className="page-title">{t('noScorerInvite')}</h1>
          <p className="small muted">{user.email}</p>
        </div>
        <div className="toolbar">
          <button className="btn" onClick={() => void signOutUser()}>{t('signOut')}</button>
          <Link className="btn btn-primary" to={withTournamentPath('/', slug)}>{t('home')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
      <div>
        <div className="eyebrow">{t('scorerAccess')} · {isAdmin ? t('admin') : user.email}</div>
        <h1 className="page-title">{t('login')}</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{t('matchPinHint')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        <div className="field">
          <label>{t('match')}</label>
          <select value={matchId} onChange={e => setSelectedId(e.target.value)} disabled={!matches.length}>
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
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy || !matches.length}><Icon name="score" size={17} /> {busy ? '...' : t('continue')}</button>
      </form>
      <div className="toolbar">
        <Link className="btn small" to={withTournamentPath('/', slug)}>{t('home')}</Link>
        <button className="btn small" onClick={() => void signOutUser()}>{t('signOut')}</button>
      </div>
    </div>
  );
}
