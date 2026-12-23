import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { friendlyAuthError, useAuth } from '../lib/auth';
import { Icon } from './Icon';

/** Creation pages are only reachable while signed in (when Firebase Auth is enabled). */
export function RequireSignIn({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { user, enabled, ready, signIn, signUp } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // LocalStorage demo mode has no Auth backend.
  if (!enabled) return <>{children}</>;
  if (!ready) return <div className="card stack">{t('syncing')}</div>;
  if (user) return <>{children}</>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      if (password.length < 6) throw new Error('Password must be at least 6 characters.');
      if (isSignUp) await signUp(email, password);
      else await signIn(email, password);
    } catch (error) {
      setErr(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 460, margin: '0 auto' }}>
      <div>
        <div className="eyebrow">{t('createTournament')} · {t('createMatch')}</div>
        <h1 className="page-title">{t('signInToCreate')}</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{t('signInToCreateHint')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <button type="button" className={isSignUp ? 'active' : ''} onClick={() => setIsSignUp(true)}>{t('createAccount')}</button>
          <button type="button" className={!isSignUp ? 'active' : ''} onClick={() => setIsSignUp(false)}>{t('signIn')}</button>
        </div>
        <div className="field">
          <label>{t('email')}</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required />
        </div>
        <div className="field">
          <label>{t('password')}</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••" minLength={6} autoComplete={isSignUp ? 'new-password' : 'current-password'} required />
        </div>
        <div className="tiny muted">{t('ownerAccountHint')}</div>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
          <Icon name="admin" size={17} /> {busy ? '...' : isSignUp ? t('createAccount') : t('signIn')}
        </button>
        <Link to="/" className="tiny muted" style={{ textAlign: 'center' }}>← {t('home')}</Link>
      </form>
    </div>
  );
}
