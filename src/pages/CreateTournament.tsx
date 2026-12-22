import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { useAuth } from '../lib/auth';
import { slugify } from '../lib/id';

export function CreateTournament() {
  const { t } = useI18n();
  const { createTournament, mode } = useStore();
  const { user, enabled, signUp, signIn, signOutUser } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      if (enabled && !user) {
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        if (isSignUp) await signUp(email, password);
        else await signIn(email, password);
      }
      if (name.trim().length < 2) throw new Error('Enter a tournament name');
      const s = slugify(slug.trim() || name);
      const created = await createTournament(name.trim(), s);
      nav(withTournamentPath('/admin/setup', created));
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 520, margin: '0 auto' }}>
      <div>
        <h1 className="page-title">{t('createTournament')}</h1>
        <p className="muted">{t('createTournamentHint')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        {enabled && (user ? (
          <div className="notice success small between">
            <span>{t('signedInAs')}: <strong>{user.email}</strong></span>
            <button type="button" className="btn small" onClick={() => void signOutUser()}>{t('signOut')}</button>
          </div>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button type="button" className={`btn small ${isSignUp ? 'btn-primary' : ''}`} onClick={() => setIsSignUp(true)}>{t('createAccount')}</button>
              <button type="button" className={`btn small ${!isSignUp ? 'btn-primary' : ''}`} onClick={() => setIsSignUp(false)}>{t('signIn')}</button>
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
          </div>
        ))}
        <div className="field">
          <label>{t('newTournamentName')}</label>
          <input value={name} onChange={e => { setName(e.target.value); if (!slug) setSlug(slugify(e.target.value)); }} placeholder="Pongal Cup 2026" maxLength={80} />
        </div>
        <div className="field">
          <label>{t('slugLabel')}</label>
          <input value={slug} onChange={e => setSlug(slugify(e.target.value))} placeholder="pongal-cup-2026" maxLength={48} />
          <small className="muted">{t('slugHint')} → <strong>{window.location.origin}/t/{slug || 'your-link'}</strong></small>
        </div>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? '...' : t('createNow')}</button>
        <div className="tiny muted"><Link to="/" style={{ textDecoration: 'underline' }}>← {t('home')}</Link> {mode === 'local' && '• Local demo mode'}</div>
      </form>
    </div>
  );
}
