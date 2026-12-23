import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { listMyEvents, useStore, withTournamentPath } from '../lib/store';
import type { OwnedEvent } from '../lib/store';
import { db, hasFirebase } from '../lib/firebase';
import { isCompletedStatus, isLiveStatus } from '../lib/feed';
import { Icon } from '../components/Icon';

/** Signed-in organizer's own tournaments and individual matches only. */
export function MyEvents() {
  const { t, lang } = useI18n();
  const { user, signOutUser } = useAuth();
  const { tournament, matches } = useStore();
  const [remoteEvents, setRemoteEvents] = useState<OwnedEvent[] | null>(null);
  const [err, setErr] = useState('');

  const localEvents = useMemo<OwnedEvent[]>(() => {
    const ms = matches;
    return [{
      slug: tournament.slug || 'default', name: tournament.nameEn, nameTe: tournament.nameTe,
      kind: tournament.kind === 'match' ? 'match' : 'tournament',
      village: tournament.village || '', matches: ms.length,
      live: ms.filter(m => isLiveStatus(m.status)).length,
      upcoming: ms.filter(m => m.status === 'upcoming').length,
      completed: ms.filter(m => isCompletedStatus(m.status)).length,
    }];
  }, [tournament, matches]);

  useEffect(() => {
    if (!hasFirebase || !db || !user) return;
    let cancelled = false;
    void listMyEvents(user).then(list => {
      if (!cancelled) setRemoteEvents(list);
    }).catch((e: unknown) => {
      if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
    });
    return () => { cancelled = true; };
  }, [user]);

  const events = hasFirebase ? (remoteEvents ?? []) : localEvents;
  const loading = hasFirebase && remoteEvents === null && !err;

  return (
    <div className="stack" style={{ maxWidth: 820, margin: '0 auto' }}>
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">{t('manage')}</div>
          <h1 className="page-title">{t('myEvents')}</h1>
          <p className="small muted" style={{ margin: '6px 0 0' }}>{t('myEventsHint')}</p>
        </div>
        {user && <button className="btn small" onClick={() => void signOutUser()}>{t('signOut')}</button>}
      </div>
      {user && <div className="notice success small">{t('signedInAs')}: <strong>{user.email}</strong></div>}
      {err && <div className="notice error">{err}</div>}
      {loading ? <div className="card stack"><div className="skeleton" style={{ height: 80 }} /><div className="skeleton" style={{ height: 80 }} /></div> : (
        events.length === 0 ? (
          <div className="card stack" style={{ textAlign: 'center', gap: 12 }}>
            <div className="small muted">{t('noOwnedEvents')}</div>
            <Link className="btn btn-primary" to="/new">{t('create')} →</Link>
          </div>
        ) : (
          <div className="list">
            {events.map(e => (
              <div key={e.slug} className="card stack" style={{ gap: 10 }}>
                <div className="between" style={{ alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="eyebrow">{e.kind === 'match' ? t('individualMatch') : t('createTournament')}</span>
                      {e.village && <span className="tiny muted">· {e.village}</span>}
                    </div>
                    <h2 className="section-title" style={{ margin: '4px 0 0' }}>{lang === 'te' ? e.nameTe : e.name}</h2>
                    <div className="tiny muted" style={{ marginTop: 4 }}>
                      {e.matches} {t('fixtures')} · {e.live} {t('liveTab')} · {e.upcoming} {t('upcomingTab')} · {e.completed} {t('completedTab')}
                    </div>
                  </div>
                  <span className="tiny muted" style={{ wordBreak: 'break-all' }}>/t/{e.slug}</span>
                </div>
                <div className="toolbar" style={{ flexWrap: 'wrap' }}>
                  <Link className="btn btn-primary small" to={withTournamentPath('/admin/dashboard', e.slug)}><Icon name="admin" size={15} /> {t('dashboard')}</Link>
                  <Link className="btn small" to={withTournamentPath('/admin/setup', e.slug)}><Icon name="score" size={15} /> {t('editSetup')}</Link>
                  <Link className="btn small" to={withTournamentPath('/', e.slug)}><Icon name="arrow" size={15} /> {t('publicLink')}</Link>
                </div>
              </div>
            ))}
          </div>
        )
      )}
      <Link to="/" className="tiny muted" style={{ textAlign: 'center' }}>← {t('allMatches')}</Link>
    </div>
  );
}
