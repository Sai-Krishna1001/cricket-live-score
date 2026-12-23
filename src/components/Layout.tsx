import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { useStore, withTournamentPath } from '../lib/store';
import { shareWhatsApp } from './ScoreBits';
import { Icon } from './Icon';

export function Layout() {
  const { lang, setLang, t } = useI18n();
  const { tournament, slug, ready, isAdmin, invitedScorer, canWrite } = useStore();
  const { user, enabled: authEnabled, ready: authReady, signOutUser } = useAuth();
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

  const globalPage = !/^\/(t\/|m\/|score|admin)/.test(location.pathname);
  const home = globalPage ? '/' : withTournamentPath('/', slug);
  const scorer = withTournamentPath('/score', slug);
  const admin = withTournamentPath('/admin', slug);
  const setup = withTournamentPath('/admin/setup', slug);
  const mine = globalPage ? '/mine' : withTournamentPath('/mine', slug);
  const active = (path: string) => location.pathname.replace(/\/$/, '') === path.replace(/\/$/, '') ? 'active' : '';
  const showCreate = !authEnabled || (authReady && Boolean(user));
  const showSignIn = authEnabled && authReady && !user;
  const showOwnerOnly = authEnabled && !globalPage && Boolean(user) && !isAdmin && !invitedScorer;
  const parts = location.pathname.split('/').filter(Boolean);
  const signInPath = parts[0] === 't' && parts[1] ? `/t/${encodeURIComponent(parts[1])}/signin` : '/signin';
  const title = globalPage ? t('appName') : (lang === 'te' ? tournament.nameTe : tournament.nameEn);
  const sub = globalPage ? t('allMatches') : tournament.village;
  const followText = globalPage
    ? `🏏 Follow all live cricket scores: ${window.location.origin}/`
    : `🏏 Follow ${tournament.nameEn} live scores: ${window.location.origin}${home}`;

  return (
    <div>
      <header className="header">
        <div className="header-inner">
          <Link to={home} className="brand">
            <span className="brand-mark"><Icon name="ball" size={20} /></span>
            <span className="brand-text">
              <span className="brand-name">{title}</span>
              {sub && <span className="brand-sub">{sub}</span>}
            </span>
          </Link>
          <div className="header-actions">
            <nav className="nav-links" aria-label="Main navigation">
              <Link className={`btn small ${active(home)}`} to={home}>{t('home')}</Link>
              <button className="btn small" onClick={() => shareWhatsApp(followText)}><Icon name="share" size={15} /> {t('share')}</button>
              {!globalPage && isAdmin && <Link className="btn small" to={admin}>{t('admin')}</Link>}
              {showSignIn && <Link className="btn small" to={signInPath}>{t('signIn')}</Link>}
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
                  <button type="button" onClick={() => shareWhatsApp(followText)}><Icon name="share" size={17} /> {t('shareWhatsApp')}</button>
                  {showSignIn && <div className="menu-sep" />}
                  {showSignIn && <Link to={signInPath} className={active(signInPath)}><Icon name="admin" size={17} /> {t('signIn')} / {t('createAccount')}</Link>}
                  {showCreate && <div className="menu-sep" />}
                  {showCreate && <Link to={mine} className={active(mine)}><Icon name="admin" size={17} /> {t('myEvents')}</Link>}
                  {showCreate && <Link to="/new/tournament" className={active('/new/tournament')}><Icon name="plus" size={17} /> {t('createTournament')}</Link>}
                  {showCreate && <Link to="/new/match" className={active('/new/match')}><Icon name="score" size={17} /> {t('createMatch')}</Link>}
                  {!globalPage && canWrite && <div className="menu-sep" />}
                  {!globalPage && canWrite && <Link to={scorer} className={active(scorer)}><Icon name="score" size={17} /> {t('scorer')}</Link>}
                  {!globalPage && isAdmin && <Link to={admin} className={active(admin)}><Icon name="admin" size={17} /> {t('admin')}</Link>}
                  {!globalPage && isAdmin && <Link to={setup} className={active(setup)}><Icon name="plus" size={17} /> {t('setupTournament')}</Link>}
                  {showOwnerOnly && <div className="tiny muted" style={{ padding: '4px 12px' }}>{t('otherAccountReadOnly')}</div>}
                  {user && <div className="menu-sep" />}
                  {user && <div className="tiny muted" style={{ padding: '4px 12px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</div>}
                  {user && <button type="button" onClick={() => void signOutUser()}><Icon name="back" size={17} /> {t('signOut')}</button>}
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
