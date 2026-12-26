import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { Icon } from '../components/Icon';

/** Signed-in creation hub: tournaments and individual matches are equal first-class options. */
export function CreateHub() {
  const { t } = useI18n();
  const { user, signOutUser } = useAuth();

  return (
    <div className="stack" style={{ maxWidth: 720, margin: '0 auto' }}>
      <div>
        <div className="eyebrow">{t('create')}</div>
        <h1 className="page-title">{t('createChoiceTitle')}</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{t('createChoiceHint')}</p>
      </div>
      {user && (
        <div className="notice success small between">
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('signedInAs')}: <strong>{user.email}</strong></span>
          <button type="button" className="btn small" onClick={() => void signOutUser()}>{t('signOut')}</button>
        </div>
      )}
      <div className="grid2">
        <Link className="card stack hub-card" to="/new/tournament">
          <span className="brand-mark"><Icon name="ball" size={22} /></span>
          <h2 className="section-title">{t('createTournament')}</h2>
          <p className="small muted" style={{ margin: 0 }}>{t('createTournamentHint')}</p>
          <span className="btn btn-primary small" style={{ alignSelf: 'flex-start', marginTop: 4 }}>{t('createTournament')} <span className="card-arrow">→</span></span>
        </Link>
        <Link className="card stack hub-card" to="/new/match">
          <span className="brand-mark"><Icon name="score" size={22} /></span>
          <h2 className="section-title">{t('createMatch')}</h2>
          <p className="small muted" style={{ margin: 0 }}>{t('createMatchHint')}</p>
          <span className="btn btn-primary small" style={{ alignSelf: 'flex-start', marginTop: 4 }}>{t('createMatch')} <span className="card-arrow">→</span></span>
        </Link>
      </div>
      <Link to="/" className="tiny muted" style={{ textAlign: 'center' }}>← {t('home')}</Link>
    </div>
  );
}
