import { Link, Outlet } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';

export function Layout() {
  const { lang, setLang, t } = useI18n();
  const { tournament } = useStore();
  return (
    <div>
      <header className="header">
        <div className="header-inner">
          <Link to="/" className="brand">
            {lang === 'te' ? tournament.nameTe : tournament.nameEn}
            <small>{tournament.village}</small>
          </Link>
          <div className="row">
            <nav className="nav-links hide-mobile">
              <Link className="btn small" to="/">{t('home')}</Link>
              <Link className="btn small" to="/score">{t('scorer')}</Link>
              <Link className="btn small" to="/admin">{t('admin')}</Link>
            </nav>
            <div className="lang-toggle" aria-label="Language toggle">
              <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>EN</button>
              <button className={lang === 'te' ? 'active' : ''} onClick={() => setLang('te')}>తెలుగు</button>
            </div>
          </div>
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
      <footer className="footer">
        {t('shareTournament')} • <Link to="/admin" style={{ textDecoration: 'underline' }}>{t('admin')}</Link>
      </footer>
    </div>
  );
}
