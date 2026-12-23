import { Navigate, useLocation } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';

/** Creation pages are only reachable after signing in on the dedicated /signin page. */
export function RequireSignIn({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { user, enabled, ready } = useAuth();
  const location = useLocation();

  // LocalStorage demo mode has no Auth backend.
  if (!enabled) return <>{children}</>;
  if (!ready) return <div className="card stack">{t('syncing')}</div>;
  if (!user) {
    const parts = location.pathname.split('/').filter(Boolean);
    const signInPath = parts[0] === 't' && parts[1] ? `/t/${encodeURIComponent(parts[1])}/signin` : '/signin';
    return <Navigate to={signInPath} state={{ from: location.pathname }} replace />;
  }
  return <>{children}</>;
}
