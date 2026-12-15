import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../lib/i18n';

export function AdminEntry() {
  const { t } = useI18n();
  const nav = useNavigate();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pin === '9999') { sessionStorage.setItem('admin', '1'); nav('/admin/dashboard'); }
    else setErr(t('wrongPin'));
  }
  return (
    <div className="stack" style={{ maxWidth: 480, margin: '0 auto' }}>
      <div>
        <h1 className="page-title">{t('admin')} {t('login')}</h1>
        <p className="muted">{t('adminOnly')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        <div className="field">
          <label>PIN</label>
          <input inputMode="numeric" value={pin} onChange={e => setPin(e.target.value)} placeholder="9999" maxLength={6} />
        </div>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit">{t('continue')}</button>
        <div className="tiny muted">Demo PIN: 9999</div>
      </form>
    </div>
  );
}
