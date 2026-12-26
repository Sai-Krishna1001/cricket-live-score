import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { effectiveOvers, effectiveTarget } from '../lib/scoring';
import { displayCrease, displayOverBalls } from '../lib/scorecard';
import { BallChip, StatusPill, TeamCrest, copyText, formatTime, oversText, shareWhatsApp } from '../components/ScoreBits';
import { Icon } from '../components/Icon';

type Tab = 'live' | 'upcoming' | 'completed';

export function Home() {
  const { t, lang } = useI18n();
  const { tournament, matches, getTeam, getState, points, slug, analytics, recordView, ready } = useStore();
  const [tab, setTab] = useState<Tab>('live');
  const [copied, setCopied] = useState(false);
  const live = matches.find(m => m.status === 'live' || m.status === 'innings_break');
  const liveState = live ? getState(live.id) : undefined;
  const upcoming = useMemo(() => matches.filter(m => m.status === 'upcoming'), [matches]);
  const done = useMemo(() => matches.filter(m => ['completed', 'abandoned', 'no_result'].includes(m.status)), [matches]);

  useEffect(() => { recordView(); }, [slug, recordView]);
  const activeTab: Tab = tab === 'live' && !live && upcoming.length ? 'upcoming' : tab;

  const liveUrl = live ? `${window.location.origin}${withTournamentPath(`/m/${live.id}`, slug)}` : `${window.location.origin}${withTournamentPath('/', slug)}`;
  const battingTeam = liveState ? getTeam(liveState.battingTeamId) : undefined;
  const liveOpponent = live && liveState ? getTeam(liveState.battingTeamId === live.teamAId ? live.teamBId : live.teamAId) : undefined;
  const shareText = live && liveState
    ? `🏏 ${tournament.nameEn} LIVE: ${battingTeam?.name} ${liveState.score}/${liveState.wickets} (${oversText(liveState.oversCompleted, liveState.ballsInOver)}) vs ${liveOpponent?.name}. Watch: ${liveUrl}`
    : `Follow ${tournament.nameEn} live scores: ${liveUrl}`;

  const list = activeTab === 'live' ? matches.filter(m => m.status === 'live' || m.status === 'innings_break') : activeTab === 'upcoming' ? upcoming : done;
  const counts: Record<Tab, number> = {
    live: matches.filter(m => m.status === 'live' || m.status === 'innings_break').length,
    upcoming: upcoming.length,
    completed: done.length,
  };
  const legalBalls = liveState ? liveState.oversCompleted * 6 + liveState.ballsInOver : 0;
  const crr = liveState && legalBalls > 0 ? (liveState.score / (legalBalls / 6)).toFixed(2) : '0.00';
  const oversLimit = live && liveState ? effectiveOvers(live, liveState) : undefined;
  const target = liveState && (liveState.innings === 2 || live?.status === 'innings_break') ? effectiveTarget(liveState) : undefined;
  const chaseLive = live?.status === 'live' && liveState?.innings === 2 && Boolean(target);
  const needed = chaseLive && target && liveState ? Math.max(0, target - liveState.score) : 0;
  const reqRate = chaseLive && target && live && liveState
    ? needed / (Math.max(0, oversLimit ? oversLimit * 6 - legalBalls : 0) / 6)
    : 0;
  const crease = liveState ? displayCrease(liveState) : {};
  const overBalls = liveState ? displayOverBalls(liveState) : [];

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
            <span className="eyebrow">{tournament.kind === 'match' ? t('individualMatch') : (tournament.village || t('followTournament'))}</span>
            {live && <span className="dot red" aria-hidden="true" />}
          </div>
          <h1 className="page-title">{lang === 'te' ? tournament.nameTe : tournament.nameEn}</h1>
          <div className="tiny muted" style={{ marginTop: 5 }}>
            {analytics ? `${analytics.views.toLocaleString()} ${t('viewCount')} · ` : ''}{t('autoUpdates')}
          </div>
        </div>
        <div className="toolbar" style={{ flex: 'none' }}>
          <button className="btn small" onClick={() => void copyText(liveUrl).then(ok => { if (ok) { setCopied(true); window.setTimeout(() => setCopied(false), 1800); } })}>
            <Icon name="copy" size={15} /> {copied ? t('copied') : t('copyLink')}
          </button>
          <button className="btn whatsapp small" onClick={() => shareWhatsApp(shareText)}><Icon name="share" size={15} /> {t('share')}</button>
        </div>
      </div>

      {live && liveState ? (
        <section className="card hero stack" style={{ gap: 13 }} aria-label={t('liveScore')}>
          <div className="between">
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <StatusPill status={live.status} />
              <span className="tiny">{t('liveScore')} · {t('match')} {live.matchNumber}{live.venue ? ` · ${live.venue}` : ''}</span>
            </div>
            {liveState.lastUpdatedAt && <span className="tiny mono">{t('updated')} {new Date(liveState.lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>}
          </div>

          <div className="hero-matchup">
            {battingTeam && <TeamCrest id={battingTeam.id} name={battingTeam.name} shortName={battingTeam.shortName} size="lg" />}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="hero-team">{battingTeam?.name} <span className="hero-tag">{t('batting')}</span></div>
              <div className="tiny">vs {liveOpponent?.name}</div>
            </div>
            {liveOpponent && <span className="hero-vs-badge">{liveOpponent.shortName}</span>}
          </div>

          <div className="hero-scoreline">
            <div>
              <div className="score-big">{liveState.score}/{liveState.wickets}</div>
              <div className="small">{oversText(liveState.oversCompleted, liveState.ballsInOver, oversLimit)}</div>
            </div>
            {liveOpponent && (
              <div className="hero-vs" style={{ textAlign: 'right' }}>
                <div className="tiny">{t('bowling')}</div>
                <div className="hero-team-sm">{liveOpponent.name}</div>
                {liveState.target ? (
                  <div className="small" style={{ fontWeight: 850, marginTop: 6, color: 'var(--lime)' }}>{t('need')} {needed} {t('runs')}</div>
                ) : null}
              </div>
            )}
          </div>

          <div className="crease-strip" aria-label={`${t('batsman')} / ${t('bowler')}`}>
            <div className="crease-player">
              <strong>{crease.striker?.name ?? '—'} <span className="mono">{crease.striker ? `${crease.striker.runs}(${crease.striker.balls})*` : ''}</span></strong>
              <span className="eyebrow">{t('striker')}</span>
            </div>
            <div className="crease-player">
              <strong>{crease.nonStriker?.name ?? '—'} <span className="mono">{crease.nonStriker ? `${crease.nonStriker.runs}(${crease.nonStriker.balls})` : ''}</span></strong>
              <span className="eyebrow">{t('nonStriker')}</span>
            </div>
            <div className="crease-player">
              <strong>{crease.bowler?.name ?? '—'} <span className="mono">{crease.bowler ? `${crease.bowler.overs}.${crease.bowler.balls}-${crease.bowler.runs}-${crease.bowler.wickets}` : ''}</span></strong>
              <span className="eyebrow">{t('bowler')}</span>
            </div>
          </div>

          {chaseLive && target ? (
            <div className="notice"><strong>{t('need')} {needed} {t('runs')}</strong> · {t('reqRate')} {reqRate.toFixed(2)}</div>
          ) : null}

          <div className="stat-strip" style={{ margin: '0' }}>
            <div className="stat"><div className="stat-val">{crr}</div><div className="stat-label">{t('runRate')}</div></div>
            <div className="stat"><div className="stat-val">{target ?? '—'}</div><div className="stat-label">{t('target')}</div></div>
            <div className="stat"><div className="stat-val">{Math.max(0, (oversLimit ?? 0) * 6 - legalBalls) || '—'}</div><div className="stat-label">{t('balls')}</div></div>
          </div>

          {overBalls.length > 0 && (
            <div>
              <div className="tiny" style={{ marginBottom: 7, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{t('thisOver')}</div>
              <div className="balls-row">{overBalls.map((b, i) => <BallChip key={i} value={b} />)}</div>
            </div>
          )}

          <Link className="btn btn-primary btn-block" to={withTournamentPath(`/m/${live.id}`, slug)}>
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
          {list.map(m => {
            const s = getState(m.id);
            const a = getTeam(m.teamAId); const b = getTeam(m.teamBId);
            const isLive = m.status === 'live' || m.status === 'innings_break';
            return (
              <Link key={m.id} to={withTournamentPath(`/m/${m.id}`, slug)} className={`card match-card${isLive ? ' is-live' : ''}`}>
                <div className="between meta">
                  <span>{t('match')} {m.matchNumber} · {formatTime(m.scheduledAt)}{m.venue ? ` · ${m.venue}` : ''}</span>
                  <StatusPill status={m.status} />
                </div>
                <div className="between" style={{ alignItems: 'center', gap: 10, marginTop: 8 }}>
                  <div className="team-id" style={{ minWidth: 0 }}>
                    <TeamCrest id={a?.id} name={a?.name} shortName={a?.shortName} />
                    <div className="teams" style={{ margin: 0 }}>{a?.shortName || a?.name} <span className="muted small">{t('vs')}</span> {b?.shortName || b?.name}</div>
                  </div>
                  {s && <div className="score-chip">{s.score}/{s.wickets} <span>({oversText(s.oversCompleted, s.ballsInOver, effectiveOvers(m, s))})</span></div>}
                </div>
                <div className="sub" style={{ marginTop: 7 }}>
                  {s ? `${getTeam(s.battingTeamId)?.name || t('batting')} ${t('batting')}` : `${a?.name} ${t('vs')} ${b?.name}`}
                  {s?.target && isLive ? ` · ${t('target')} ${s.target}` : null}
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
              {[...points].sort((x, y) => y.points - x.points || y.nrr - x.nrr || y.won - x.won).map((r, i) => {
                const team = getTeam(r.teamId);
                return (
                  <tr key={r.teamId}>
                    <td><span className="rank">{i + 1}</span></td>
                    <td>
                      <div className="team-id">
                        <TeamCrest id={team?.id} name={team?.name} shortName={team?.shortName} size="sm" />
                        <strong>{team?.shortName}</strong> <span className="muted small">{team?.name}</span>
                      </div>
                    </td>
                    <td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.lost}</td><td className="num">{r.tied}</td>
                    <td className="num" style={{ color: r.nrr > 0 ? 'var(--accent)' : r.nrr < 0 ? 'var(--red)' : undefined }}>{r.nrr > 0 ? '+' : ''}{r.nrr.toFixed(3)}</td>
                    <td className="num" style={{ fontWeight: 850 }}>{r.points}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
