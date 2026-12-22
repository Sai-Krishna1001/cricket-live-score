import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { useAuth } from '../lib/auth';

export function AdminEntry() {
  const { t } = useI18n();
  const { tournament, slug, canWrite } = useStore();
  const { signIn } = useAuth();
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
    try {
      if (hasOwner) {
        await signIn(email, password);
        sessionStorage.setItem(`admin:${slug}`, '1');
        nav(withTournamentPath('/admin/dashboard', slug));
      } else if (pin.trim() === (tournament.adminPin || '9999')) {
        sessionStorage.setItem(`admin:${slug}`, '1');
        nav(withTournamentPath('/admin/dashboard', slug));
      } else {
        setErr(t('wrongPin'));
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    }
    setBusy(false);
  }

  return (
    <div className="stack" style={{ maxWidth: 480, margin: '0 auto' }}>
      <div>
        <h1 className="page-title">{t('admin')} {t('login')}</h1>
        <p className="muted">{hasOwner ? t('ownerLoginHint') : t('adminOnly')}</p>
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
            <input inputMode="numeric" value={pin} onChange={e => setPin(e.target.value)} placeholder="PIN" maxLength={8} />
          </div>
        )}
        {err && <div className="notice error">{err}</div>}
        {!canWrite && hasOwner && <div className="tiny muted">{t('readOnlyHint')}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? '...' : t('continue')}</button>
        {!hasOwner && <div className="tiny muted">{t('adminPinHint')}</div>}
      </form>
    </div>
  );
}
