import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { friendlyAuthError, useAuth } from '../lib/auth';
import { clearFailures, lockSeconds, recordFailure } from '../lib/rateLimit';
import { Icon } from '../components/Icon';

export function AdminEntry() {
  const { t } = useI18n();
  const { tournament, slug, canWrite } = useStore();
  const { signIn, signOutUser } = useAuth();
  const nav = useNavigate();
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const hasOwner = Boolean(tournament.ownerEmail);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    const scope = `admin:${slug}`;
    const wait = lockSeconds(scope);
    if (wait > 0) { setErr(`${t('tooManyAttempts')} ${wait}s`); setBusy(false); return; }
    try {
      if (hasOwner) {
        if (tournament.ownerEmail && email.trim().toLowerCase() !== tournament.ownerEmail.toLowerCase()) {
          throw new Error(`Use the owner email for this tournament (${tournament.ownerEmail}).`);
        }
        const signed = await signIn(email, password);
        const ownerMatches = (!tournament.ownerEmail || signed.email?.toLowerCase() === tournament.ownerEmail.toLowerCase())
          && (!tournament.ownerUid || signed.uid === tournament.ownerUid);
        if (!ownerMatches) {
          await signOutUser();
          throw new Error('This account does not own this tournament.');
        }
        clearFailures(scope);
        sessionStorage.setItem(`admin:${slug}`, '1');
        nav(withTournamentPath('/admin/dashboard', slug));
      } else if (pin.trim() === (tournament.adminPin || '9999')) {
        clearFailures(scope);
        sessionStorage.setItem(`admin:${slug}`, '1');
        nav(withTournamentPath('/admin/dashboard', slug));
      } else {
        const locked = recordFailure(scope);
        setErr(locked > 0 ? `${t('tooManyAttempts')} ${locked}s` : t('wrongPin'));
      }
    } catch (error) {
      setErr(friendlyAuthError(error));
    }
    setBusy(false);
  }

  if (hasOwner && canWrite) {
    sessionStorage.setItem(`admin:${slug}`, '1');
    return <Navigate to={withTournamentPath('/admin/dashboard', slug)} replace />;
  }

  return (
    <div className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
      <div>
        <div className="eyebrow">{t('admin')}</div>
        <h1 className="page-title">{t('login')}</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{hasOwner ? t('ownerLoginHint') : t('adminOnly')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        {hasOwner ? (
          <>
            <div className="field">
              <label>{t('email')}</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required />
            </div>
            <div className="field">
              <label>{t('password')}</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
            </div>
            <div className="tiny muted">{t('ownerAccountHint')}</div>
          </>
        ) : (
          <div className="field">
            <label>PIN</label>
            <input inputMode="numeric" type="password" value={pin} onChange={e => setPin(e.target.value)} placeholder="••••" maxLength={8} autoComplete="off" />
          </div>
        )}
        {err && <div className="notice error">{err}</div>}
        {!canWrite && hasOwner && <div className="tiny muted">{t('readOnlyHint')}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}><Icon name="admin" size={17} /> {busy ? '...' : t('continue')}</button>
      </form>
    </div>
  );
}
