import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { db, hasFirebase } from '../lib/firebase';
import { feedFromDb, isCompletedStatus, isLiveStatus, normalizeFeed } from '../lib/feed';
import type { FeedDoc, FeedMatch } from '../lib/feed';
import { StatusPill, TeamCrest, copyText, formatTime, oversText, shareWhatsApp } from '../components/ScoreBits';
import { Icon } from '../components/Icon';

type Tab = 'live' | 'upcoming' | 'completed';
type Entry = { feed: FeedDoc; match: FeedMatch };

const matchUrl = (slug: string, matchId: string) => withTournamentPath(`/m/${matchId}`, slug);
const entryKey = (e: Entry) => `${e.feed.slug}:${e.match.id}`;

export function AllMatches() {
  const { t, lang } = useI18n();
  const { tournament, teams, matches, states, ready } = useStore();
  const [remoteFeeds, setRemoteFeeds] = useState<FeedDoc[]>([]);
  const [tab, setTab] = useState<Tab>('live');
  const [copied, setCopied] = useState(false);

  const localFeed = useMemo(
    () => feedFromDb({ tournament, teams, matches, states }),
    [tournament, teams, matches, states],
  );

  useEffect(() => {
    if (!hasFirebase || !db) return;
    return onSnapshot(collection(db, 'feed'), (snap) => {
      const list: FeedDoc[] = [];
      snap.forEach(d => {
        const doc = normalizeFeed(d.data());
        if (doc) list.push(doc);
      });
      setRemoteFeeds(list.sort((a, b) => a.nameEn.localeCompare(b.nameEn)));
    }, (err) => console.error('Feed subscription error', err));
  }, []);

  const feeds = useMemo(() => hasFirebase ? remoteFeeds : [localFeed], [remoteFeeds, localFeed]);
  const all: Entry[] = useMemo(() => feeds.flatMap(feed => feed.matches.map(match => ({ feed, match }))), [feeds]);
  const live = useMemo(() => all.filter(e => isLiveStatus(e.match.status)).sort((a, b) => (b.match.updatedAt || '').localeCompare(a.match.updatedAt || '')), [all]);
  const upcoming = useMemo(() => all.filter(e => e.match.status === 'upcoming').sort((a, b) => (a.match.scheduledAt || '').localeCompare(b.match.scheduledAt || '')), [all]);
  const completed = useMemo(() => all.filter(e => isCompletedStatus(e.match.status)).sort((a, b) => (b.match.scheduledAt || '').localeCompare(a.match.scheduledAt || '')), [all]);

  const activeTab: Tab = tab === 'live' && !live.length && upcoming.length ? 'upcoming' : tab;
  const counts: Record<Tab, number> = { live: live.length, upcoming: upcoming.length, completed: completed.length };
  const list = activeTab === 'live' ? live : activeTab === 'upcoming' ? upcoming : completed;
  const featured: Entry | undefined = live[0];

  const feedTitle = (f: FeedDoc) => lang === 'te' ? f.nameTe : f.nameEn;
  const shareUrl = window.location.origin;
  const shareText = featured
    ? `🏏 ${feedTitle(featured.feed)} LIVE: ${featured.match.battingTeamName || featured.match.teamAName} ${featured.match.score ?? 0}/${featured.match.wickets ?? 0} vs ${featured.match.battingTeamName === featured.match.teamAName ? featured.match.teamBName : featured.match.teamAName}. Watch: ${matchUrl(featured.feed.slug, featured.match.id)}`
    : `🏏 Follow all live cricket scores: ${shareUrl}`;

  if (!ready) {
    return (
      <div className="stack">
        <div className="skeleton" style={{ height: 44, width: '60%' }} />
        <div className="skeleton" style={{ height: 260, borderRadius: 24 }} />
        <div className="skeleton" style={{ height: 110 }} />
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div className="row" style={{ gap: 7, marginBottom: 6 }}>
            <span className="eyebrow">{t('allMatches')}</span>
            {live.length > 0 && <span className="dot red" aria-hidden="true" />}
          </div>
          <h1 className="page-title">{t('appName')}</h1>
          <div className="tiny muted" style={{ marginTop: 5 }}>
            {feeds.length} {t('events')} · {live.length} {t('liveNow')} · {t('autoUpdates')}
          </div>
        </div>
        <div className="toolbar" style={{ flex: 'none' }}>
          <button className="btn small" onClick={() => void copyText(shareUrl).then(ok => { if (ok) { setCopied(true); window.setTimeout(() => setCopied(false), 1800); } })}>
            <Icon name="copy" size={15} /> {copied ? t('copied') : t('copyLink')}
          </button>
          <button className="btn whatsapp small" onClick={() => shareWhatsApp(shareText)}><Icon name="share" size={15} /> {t('share')}</button>
        </div>
      </div>

      {featured ? (
        <section className="card hero stack" style={{ gap: 13 }} aria-label={t('liveScore')}>
          <div className="between">
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <StatusPill status={featured.match.status} />
              <span className="tiny">{feedTitle(featured.feed)} · {t('match')} {featured.match.matchNumber}{featured.match.venue ? ` · ${featured.match.venue}` : ''}</span>
            </div>
            {featured.match.updatedAt && <span className="tiny mono">{t('updated')} {new Date(featured.match.updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>}
          </div>

          <div className="hero-matchup">
            <TeamCrest name={featured.match.battingTeamName || featured.match.teamAName} shortName={featured.match.teamAShort} size="lg" />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="hero-team">{featured.match.battingTeamName || featured.match.teamAName} <span className="hero-tag">{t('batting')}</span></div>
              <div className="tiny">vs {featured.match.battingTeamName === featured.match.teamAName ? featured.match.teamBName : featured.match.teamAName}</div>
            </div>
            <span className="hero-vs-badge">{featured.match.battingTeamName === featured.match.teamAName ? featured.match.teamBShort : featured.match.teamAShort}</span>
          </div>

          <div className="hero-scoreline">
            <div>
              <div className="score-big">{featured.match.score ?? 0}/{featured.match.wickets ?? 0}</div>
              <div className="small">{oversText(featured.match.overs ?? 0, featured.match.balls ?? 0)}</div>
            </div>
            {featured.match.target ? (
              <div className="hero-vs" style={{ textAlign: 'right' }}>
                <div className="tiny">{t('target')}</div>
                <div className="small" style={{ fontWeight: 850, marginTop: 6, color: 'var(--lime)' }}>{t('need')} {Math.max(0, featured.match.target - (featured.match.score ?? 0))} {t('runs')}</div>
              </div>
            ) : null}
          </div>

          <Link className="btn btn-primary btn-block" to={matchUrl(featured.feed.slug, featured.match.id)}>
            <Icon name="score" size={17} /> {t('viewDetails')} <Icon name="arrow" size={16} />
          </Link>
        </section>
      ) : null}

      <section className="stack" style={{ gap: 10 }}>
        <div className="segmented" role="tablist">
          {(['live', 'upcoming', 'completed'] as Tab[]).map(x => (
            <button key={x} role="tab" aria-selected={activeTab === x} className={activeTab === x ? 'active' : ''} onClick={() => setTab(x)}>
              {x === 'live' ? t('liveTab') : x === 'upcoming' ? t('upcomingTab') : t('completedTab')}
              <span className="tab-count">{counts[x]}</span>
            </button>
          ))}
        </div>
        <div className="list">
          {list.length === 0 && <div className="card empty">{activeTab === 'live' ? t('noLive') : activeTab === 'upcoming' ? t('noUpcoming') : t('noCompleted')}</div>}
          {list.map(e => {
            const m = e.match;
            const isLive = isLiveStatus(m.status);
            const scoreState = m.score !== undefined ? {
              score: m.score, wickets: m.wickets ?? 0, oversCompleted: m.overs ?? 0, ballsInOver: m.balls ?? 0,
            } : undefined;
            const resultText = lang === 'te' && m.resultTextTe ? m.resultTextTe : m.resultTextEn;
            return (
              <Link key={entryKey(e)} to={matchUrl(e.feed.slug, m.id)} className={`card match-card${isLive ? ' is-live' : ''}`}>
                <div className="between meta">
                  <span className="row" style={{ gap: 6, minWidth: 0 }}>
                    <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{feedTitle(e.feed)}</strong>
                    <span className="tiny muted">· {t('match')} {m.matchNumber} · {formatTime(m.scheduledAt)}{m.venue ? ` · ${m.venue}` : ''}</span>
                  </span>
                  <StatusPill status={m.status} />
                </div>
                <div className="between" style={{ alignItems: 'center', gap: 10, marginTop: 8 }}>
                  <div className="team-id" style={{ minWidth: 0 }}>
                    <TeamCrest name={m.teamAName} shortName={m.teamAShort} />
                    <div className="teams" style={{ margin: 0 }}>{m.teamAShort} <span className="muted small">{t('vs')}</span> {m.teamBShort}</div>
                  </div>
                  {scoreState && <div className="score-chip">{scoreState.score}/{scoreState.wickets} <span>({oversText(scoreState.oversCompleted, scoreState.ballsInOver)})</span></div>}
                </div>
                <div className="sub" style={{ marginTop: 7 }}>
                  {m.battingTeamName ? `${m.battingTeamName} ${t('batting')}` : `${m.teamAName} ${t('vs')} ${m.teamBName}`}
                  {m.target && isLive ? ` · ${t('target')} ${m.target}` : null}
                  {resultText && isCompletedStatus(m.status) ? ` · ${resultText}` : null}
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
