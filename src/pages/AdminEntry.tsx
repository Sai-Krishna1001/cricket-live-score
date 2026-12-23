import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { friendlyAuthError, useAuth } from '../lib/auth';
import { clearFailures, lockSeconds, recordFailure } from '../lib/rateLimit';
import { hasFirebase } from '../lib/firebase';
import { Icon } from '../components/Icon';

export function AdminEntry() {
  const { t } = useI18n();
  const { tournament, slug, isAdmin } = useStore();
  const { user, signIn, signOutUser } = useAuth();
  const nav = useNavigate();
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (isAdmin) return <Navigate to={withTournamentPath('/admin/dashboard', slug)} replace />;

  // A signed-in account that does not own this event can never manage it.
  if (hasFirebase && user) {
    return (
      <div className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
        <div>
          <div className="eyebrow">{t('admin')}</div>
          <h1 className="page-title">{t('otherAccountReadOnly')}</h1>
          <p className="small muted" style={{ margin: '6px 0 0' }}>{user.email}</p>
        </div>
        <div className="card stack">
          <div className="small">{t('myEventsHint')}</div>
          <Link className="btn btn-primary" to="/mine">{t('myEvents')}</Link>
          <button className="btn small" onClick={() => void signOutUser()}>{t('signOut')}</button>
          <Link className="tiny muted" style={{ textAlign: 'center' }} to={withTournamentPath('/', slug)}>← {t('home')}</Link>
        </div>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    const scope = `admin:${slug}`;
    const wait = lockSeconds(scope);
    if (wait > 0) { setErr(`${t('tooManyAttempts')} ${wait}s`); setBusy(false); return; }
    try {
      if (hasFirebase) {
        const signed = await signIn(email, password);
        const emailMatches = !tournament.ownerEmail || signed.email?.toLowerCase() === tournament.ownerEmail.toLowerCase();
        const uidMatches = !tournament.ownerUid || signed.uid === tournament.ownerUid;
        const demoOwner = slug === 'default' && !tournament.ownerUid && signed.email?.toLowerCase() === 'ksai58247@gmail.com';
        const ownsTournament = tournament.ownerUid || tournament.ownerEmail
          ? emailMatches && uidMatches
          : demoOwner;
        if (!ownsTournament) {
          await signOutUser();
          throw new Error('This account does not own this tournament.');
        }
        clearFailures(scope);
        nav(withTournamentPath('/admin/dashboard', slug));
      } else if (pin.trim() === (tournament.adminPin || '9999')) {
        clearFailures(scope);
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

  return (
    <div className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
      <div>
        <div className="eyebrow">{t('admin')}</div>
        <h1 className="page-title">{t('login')}</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{hasFirebase ? t('adminSignInHint') : t('adminOnly')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        {hasFirebase ? (
          <>
            <div className="field"><label>{t('email')}</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></div>
            <div className="field"><label>{t('password')}</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></div>
          </>
        ) : (
          <div className="field"><label>PIN</label><input inputMode="numeric" type="password" value={pin} onChange={e => setPin(e.target.value)} placeholder="••••" maxLength={8} autoComplete="off" /></div>
        )}
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}><Icon name="admin" size={17} /> {busy ? '...' : t('continue')}</button>
      </form>
      <Link className="btn small btn-block" to={withTournamentPath('/', slug)}>{t('home')}</Link>
    </div>
  );
}
