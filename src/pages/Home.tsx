import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { effectiveOvers } from '../lib/scoring';
import { BallChip, StatusPill, formatTime, oversText, shareWhatsApp } from '../components/ScoreBits';
import { Icon } from '../components/Icon';

type Tab = 'live' | 'upcoming' | 'completed';

export function Home() {
  const { t, lang } = useI18n();
  const { tournament, matches, getTeam, getState, points, slug, analytics, recordView, ready } = useStore();
  const [tab, setTab] = useState<Tab>('live');
  const live = matches.find(m => m.status === 'live' || m.status === 'innings_break');
  const liveState = live ? getState(live.id) : undefined;
  const upcoming = useMemo(() => matches.filter(m => m.status === 'upcoming'), [matches]);
  const done = useMemo(() => matches.filter(m => ['completed', 'abandoned', 'no_result'].includes(m.status)), [matches]);

  useEffect(() => { recordView(); }, [slug, recordView]);
  const activeTab: Tab = tab === 'live' && !live && upcoming.length ? 'upcoming' : tab;

  const liveUrl = live ? `${window.location.origin}${withTournamentPath(`/m/${live.id}`, slug)}` : `${window.location.origin}${withTournamentPath('/', slug)}`;
  const liveOpponent = live && liveState ? getTeam(liveState.battingTeamId === live.teamAId ? live.teamBId : live.teamAId) : undefined;
  const shareText = live && liveState
    ? `🏏 ${tournament.nameEn} LIVE: ${getTeam(liveState.battingTeamId)?.name} ${liveState.score}/${liveState.wickets} (${oversText(liveState.oversCompleted, liveState.ballsInOver)}) vs ${liveOpponent?.name}. Watch: ${liveUrl}`
    : `Follow ${tournament.nameEn} live scores: ${liveUrl}`;

  const list = activeTab === 'live' ? matches.filter(m => m.status === 'live' || m.status === 'innings_break') : activeTab === 'upcoming' ? upcoming : done;
  const counts: Record<Tab, number> = {
    live: matches.filter(m => m.status === 'live' || m.status === 'innings_break').length,
    upcoming: upcoming.length,
    completed: done.length,
  };
  const crr = liveState && liveState.oversCompleted * 6 + liveState.ballsInOver > 0
    ? (liveState.score / ((liveState.oversCompleted * 6 + liveState.ballsInOver) / 6)).toFixed(2)
    : '0.00';

  if (!ready) {
    return (
      <div className="stack">
        <div className="skeleton" style={{ height: 44, width: '60%' }} />
        <div className="skeleton" style={{ height: 220 }} />
        <div className="skeleton" style={{ height: 110 }} />
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">{tournament.village || t('live')}</div>
          <h1 className="page-title">{lang === 'te' ? tournament.nameTe : tournament.nameEn}</h1>
          {analytics ? <div className="tiny muted" style={{ marginTop: 4 }}>{analytics.views.toLocaleString()} {t('viewCount')}</div> : null}
        </div>
        <button className="btn whatsapp small" onClick={() => shareWhatsApp(shareText)}><Icon name="share" size={16} /> {t('share')}</button>
      </div>

      {live && liveState ? (
        <section className="card hero stack" style={{ gap: 12 }}>
          <div className="between">
            <div className="row">
              <StatusPill status={live.status} />
              <span className="tiny">{t('match')} {live.matchNumber}{live.venue ? ` • ${live.venue}` : ''}</span>
            </div>
            {liveState.lastUpdatedAt && <span className="tiny mono">{t('updated')} {new Date(liveState.lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>}
          </div>

          <div>
            <div className="small">{getTeam(liveState.battingTeamId)?.name} · {t('batting')}</div>
            <div className="score-big">{liveState.score}/{liveState.wickets}</div>
            <div className="small">{oversText(liveState.oversCompleted, liveState.ballsInOver, effectiveOvers(live, liveState))}</div>
          </div>

          <div className="stat-strip" style={{ margin: '2px 0' }}>
            <div className="stat"><div className="stat-val">{liveOpponent?.shortName || liveOpponent?.name || '—'}</div><div className="stat-label">{t('bowling')}</div></div>
            <div className="stat"><div className="stat-val">{crr}</div><div className="stat-label">{t('runRate')}</div></div>
            <div className="stat"><div className="stat-val">{liveState.target ? Math.max(0, liveState.target - liveState.score) : `${effectiveOvers(live, liveState)} ${t('overs')}`}</div><div className="stat-label">{liveState.target ? t('need') : t('overs')}</div></div>
          </div>

          {liveState.currentOverBalls.length > 0 && (
            <div>
              <div className="tiny" style={{ marginBottom: 6 }}>{t('thisOver')}</div>
              <div className="balls-row">{liveState.currentOverBalls.map((b, i) => <BallChip key={i} value={b} />)}</div>
            </div>
          )}

          {(liveState.striker || liveState.bowler) && (
            <div className="tiny">
              {liveState.striker && <span>{liveState.striker.name}* {liveState.striker.runs}({liveState.striker.balls})</span>}
              {liveState.nonStriker && <span> · {liveState.nonStriker.name} {liveState.nonStriker.runs}({liveState.nonStriker.balls})</span>}
              {liveState.bowler && <span> · {liveState.bowler.name} {liveState.bowler.wickets}-{liveState.bowler.runs}</span>}
            </div>
          )}

          <Link className="btn btn-primary btn-block" to={withTournamentPath(`/m/${live.id}`, slug)}>{t('watchLive')}</Link>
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
          {list.map(m => {
            const s = getState(m.id);
            const a = getTeam(m.teamAId); const b = getTeam(m.teamBId);
            return (
              <Link key={m.id} to={withTournamentPath(`/m/${m.id}`, slug)} className="card match-card">
                <div className="between meta">
                  <span>{t('match')} {m.matchNumber} · {formatTime(m.scheduledAt)}</span>
                  <StatusPill status={m.status} />
                </div>
                <div className="teams">{a?.name} {t('vs')} {b?.name}</div>
                <div className="sub">
                  {s ? `${getTeam(s.battingTeamId)?.shortName || getTeam(s.battingTeamId)?.name || t('batting')} ${s.score}/${s.wickets} (${oversText(s.oversCompleted, s.ballsInOver, effectiveOvers(m, s))})` : `${m.oversLimit} ${t('overs')} · ${m.venue || t('ground')}`}
                  {s?.target && (m.status === 'live' || m.status === 'innings_break') ? ` · ${t('target')} ${s.target}` : null}
                  {s?.resultTextEn && ['completed', 'abandoned', 'no_result'].includes(m.status) ? ` · ${lang === 'te' && s.resultTextTe ? s.resultTextTe : s.resultTextEn}` : null}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="card stack" style={{ gap: 10 }}>
        <div className="between">
          <h2 className="section-title">{t('pointsTable')}</h2>
          <span className="tiny muted">{t('autoCalculated')}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>#</th><th>{t('teams')}</th><th className="num">{t('played')}</th><th className="num">{t('won')}</th><th className="num">{t('lost')}</th><th className="num">{t('tied')}</th><th className="num">{t('nrr')}</th><th className="num">{t('points')}</th></tr></thead>
            <tbody>
              {[...points].sort((x, y) => y.points - x.points || y.nrr - x.nrr || y.won - x.won).map((r, i) => (
                <tr key={r.teamId}>
                  <td><span className="rank">{i + 1}</span></td>
                  <td><strong>{getTeam(r.teamId)?.shortName}</strong> <span className="muted small">{getTeam(r.teamId)?.name}</span></td>
                  <td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.lost}</td><td className="num">{r.tied}</td>
                  <td className="num">{r.nrr > 0 ? '+' : ''}{r.nrr.toFixed(3)}</td><td className="num" style={{ fontWeight: 850 }}>{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
