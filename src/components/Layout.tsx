import { Link, Outlet } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';

export function Layout() {
  const { lang, setLang, t } = useI18n();
  const { tournament, slug } = useStore();
  const home = withTournamentPath('/', slug);
  return (
    <div>
      <header className="header">
        <div className="header-inner">
          <Link to={home} className="brand">
            {lang === 'te' ? tournament.nameTe : tournament.nameEn}
            <small>{tournament.village || t('shareTournament')}</small>
          </Link>
          <div className="row">
            <nav className="nav-links hide-mobile">
              <Link className="btn small" to={home}>{t('home')}</Link>
              <Link className="btn small" to={withTournamentPath('/score', slug)}>{t('scorer')}</Link>
              <Link className="btn small" to={withTournamentPath('/admin', slug)}>{t('admin')}</Link>
            </nav>
            <div className="lang-toggle" aria-label="Language toggle">
              <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>EN</button>
              <button className={lang === 'te' ? 'active' : ''} onClick={() => setLang('te')}>తెలుగు</button>
            </div>
          </div>
        </div>
        <nav className="mobile-nav">
          <Link to={home}>{t('home')}</Link>
          <Link to={withTournamentPath('/score', slug)}>{t('scorer')}</Link>
          <Link to={withTournamentPath('/admin', slug)}>{t('admin')}</Link>
        </nav>
      </header>
      <main className="container">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link to={withTournamentPath('/admin/setup', slug)} style={{ textDecoration: 'underline' }}>{t('setupTournament')}</Link>
          <span>•</span>
          <Link to="/new" style={{ textDecoration: 'underline' }}>{t('createTournament')}</Link>
        </div>
      </footer>
    </div>
  );
}
