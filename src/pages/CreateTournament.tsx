import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { friendlyAuthError, useAuth } from '../lib/auth';
import { slugify } from '../lib/id';
import { Icon } from '../components/Icon';

export function CreateTournament() {
  const { t } = useI18n();
  const { createTournament } = useStore();
  const { user, signOutUser } = useAuth();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      if (name.trim().length < 2) throw new Error('Enter a tournament name');
      const rawSlug = slug.trim() || name;
      if (!/[a-z0-9]/i.test(rawSlug)) throw new Error('Enter a tournament link name with letters or numbers.');
      const created = await createTournament(name.trim(), rawSlug);
      sessionStorage.setItem(`admin:${created}`, '1');
      nav(withTournamentPath('/admin/setup', created));
    } catch (error) {
      setErr(friendlyAuthError(error));
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 480, margin: '0 auto' }}>
      <div>
        <div className="eyebrow">{t('createTournament')}</div>
        <h1 className="page-title">{t('createTournament')}</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{t('createTournamentHint')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        {user && (
          <div className="notice success small between">
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('signedInAs')}: <strong>{user.email}</strong></span>
            <button type="button" className="btn small" onClick={() => void signOutUser()}>{t('signOut')}</button>
          </div>
        )}
        <div className="field">
          <label>{t('newTournamentName')}</label>
          <input value={name} onChange={e => { setName(e.target.value); if (!slug) setSlug(slugify(e.target.value)); }} placeholder="Pongal Cup 2026" maxLength={80} />
        </div>
        <div className="field">
          <label>{t('slugLabel')}</label>
          <input value={slug} onChange={e => setSlug(slugify(e.target.value))} placeholder="pongal-cup-2026" maxLength={48} />
          <small className="muted" style={{ wordBreak: 'break-all' }}>{t('slugHint')} → <strong>/t/{slug || 'your-link'}</strong></small>
        </div>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}><Icon name="plus" size={17} /> {busy ? '...' : t('createNow')}</button>
        <Link to="/" className="tiny muted" style={{ textAlign: 'center' }}>← {t('home')}</Link>
      </form>
    </div>
  );
}
