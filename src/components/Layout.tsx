import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { Icon } from './Icon';

export function Layout() {
  const { lang, setLang, t } = useI18n();
  const { tournament, slug, ready } = useStore();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const home = withTournamentPath('/', slug);
  const scorer = withTournamentPath('/score', slug);
  const admin = withTournamentPath('/admin', slug);
  const setup = withTournamentPath('/admin/setup', slug);
  const active = (path: string) => location.pathname.startsWith(path.replace(/\/$/, '')) ? 'active' : '';

  return (
    <div>
      <header className="header">
        <div className="header-inner">
          <Link to={home} className="brand">
            <span className="brand-mark"><Icon name="ball" size={20} /></span>
            <span className="brand-text">
              <span className="brand-name">{lang === 'te' ? tournament.nameTe : tournament.nameEn}</span>
              {tournament.village && <span className="brand-sub">{tournament.village}</span>}
            </span>
          </Link>
          <div className="header-actions">
            <nav className="nav-links">
              <Link className="btn small" to={home}>{t('home')}</Link>
              <Link className="btn small" to={scorer}>{t('scorer')}</Link>
              <Link className="btn small" to={admin}>{t('admin')}</Link>
            </nav>
            <div className="lang-toggle" aria-label="Language">
              <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>EN</button>
              <button className={lang === 'te' ? 'active' : ''} onClick={() => setLang('te')}>తెలుగు</button>
            </div>
            <div className="menu-wrap" ref={menuRef}>
              <button className="icon-btn" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}>
                <Icon name="menu" size={20} />
              </button>
              {menuOpen && (
                <nav className="menu-sheet" onClick={() => setMenuOpen(false)}>
                  <Link to={home} className={active(home)}><Icon name="home" size={17} /> {t('home')}</Link>
                  <Link to={scorer} className={active(scorer)}><Icon name="score" size={17} /> {t('scorer')}</Link>
                  <Link to={admin} className={active(admin)}><Icon name="admin" size={17} /> {t('admin')}</Link>
                  <div className="menu-sep" />
                  <Link to={setup} className={active(setup)}><Icon name="plus" size={17} /> {t('setupTournament')}</Link>
                  <Link to="/new" className={active('/new')}><Icon name="plus" size={17} /> {t('createTournament')}</Link>
                </nav>
              )}
            </div>
          </div>
        </div>
        {!ready && <div className="loading-bar" />}
      </header>
      <main className="container">
        <Outlet />
      </main>
    </div>
  );
}
