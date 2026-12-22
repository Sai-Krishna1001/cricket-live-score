import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { effectiveOvers } from '../lib/scoring';
import { BallChip, StatusPill, formatTime, oversText, shareWhatsApp } from '../components/ScoreBits';

type Tab = 'live' | 'upcoming' | 'completed';

export function Home() {
  const { t, lang } = useI18n();
  const { tournament, matches, getTeam, getState, points, slug, analytics, recordView } = useStore();
  const [tab, setTab] = useState<Tab>('live');
  const live = matches.find(m => m.status === 'live' || m.status === 'innings_break');
  const liveState = live ? getState(live.id) : undefined;
  const upcoming = useMemo(() => matches.filter(m => m.status === 'upcoming'), [matches]);
  const done = useMemo(() => matches.filter(m => ['completed', 'abandoned', 'no_result'].includes(m.status)), [matches]);

  useEffect(() => { recordView(); }, [slug, recordView]);
  const activeTab: Tab = tab === 'live' && !live && upcoming.length ? 'upcoming' : tab;

  const shareUrl = `${window.location.origin}${withTournamentPath('/', slug)}`;
  const shareText = live && liveState
    ? `🏏 ${tournament.nameEn} LIVE: ${getTeam(liveState.battingTeamId)?.name} ${liveState.score}/${liveState.wickets} (${oversText(liveState.oversCompleted, liveState.ballsInOver)}) vs ${getTeam(liveState.battingTeamId === live.teamAId ? live.teamBId : live.teamAId)?.name}. Watch: ${window.location.origin}${withTournamentPath(`/m/${live.id}`, slug)}`
    : `Follow ${tournament.nameEn} live scores: ${shareUrl}`;

  const list = activeTab === 'live' ? matches.filter(m => m.status === 'live' || m.status === 'innings_break') : activeTab === 'upcoming' ? upcoming : done;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-title">{lang === 'te' ? tournament.nameTe : tournament.nameEn}</h1>
          <div className="muted">{tournament.village || t('shareTournament')}</div>
          <div className="tiny muted" style={{ marginTop: 6, wordBreak: 'break-all' }}>{shareUrl}{analytics ? ` • ${analytics.views.toLocaleString()} ${t('viewCount')}` : ''}</div>
        </div>
        <button className="btn whatsapp" onClick={() => shareWhatsApp(shareText)}>{t('share')}</button>
      </div>

      {live && liveState ? (
        <section className="card hero-live stack">
          <div className="between">
            <div className="row"><StatusPill status={live.status} /><span className="muted small">{live.venue || t('ground')}</span></div>
            <div className="row small muted"><span className="dot" /> {t('updatedNow')}</div>
          </div>
          <div className="muted small">{t('match')} {live.matchNumber}: {getTeam(live.teamAId)?.name} {t('vs')} {getTeam(live.teamBId)?.name}</div>
          <div>
            <div className="score-big">{getTeam(liveState.battingTeamId)?.name} {liveState.score}/{liveState.wickets}</div>
            <div className="statline">{oversText(liveState.oversCompleted, liveState.ballsInOver, effectiveOvers(live, liveState))} • {t('runRate')}: {(liveState.score / Math.max(0.1, liveState.oversCompleted + liveState.ballsInOver / 6)).toFixed(2)}</div>
            {liveState.target ? <div className="small muted" style={{ marginTop: 4 }}>{t('target')} {liveState.target} • {t('need')} {Math.max(0, liveState.target - liveState.score)} {t('runs')}</div> : null}
          </div>
          {(liveState.striker || liveState.bowler) && (
            <div className="small muted">
              {liveState.striker && <span>{liveState.striker.name}* {liveState.striker.runs}({liveState.striker.balls})</span>}
              {liveState.nonStriker && <span> • {liveState.nonStriker.name} {liveState.nonStriker.runs}({liveState.nonStriker.balls})</span>}
              {liveState.bowler && <span> • {t('bowler')}: {liveState.bowler.name} {liveState.bowler.wickets}-{liveState.bowler.runs}</span>}
            </div>
          )}
          <div>
            <div className="tiny muted" style={{ marginBottom: 6 }}>{t('thisOver')}</div>
            <div className="balls-row">{liveState.currentOverBalls.map((b, i) => <BallChip key={i} value={b} />)}</div>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <Link className="btn btn-primary" to={withTournamentPath(`/m/${live.id}`, slug)}>{t('watchLive')}</Link>
            <button className="btn whatsapp" onClick={() => shareWhatsApp(shareText)}>{t('shareWhatsApp')}</button>
          </div>
        </section>
      ) : (
        <section className="card">
          <div className="section-title">{t('nextMatch')}</div>
          {upcoming[0] ? (
            <div>
              <div className="teams" style={{ fontWeight: 800, fontSize: 18 }}>{getTeam(upcoming[0].teamAId)?.name} {t('vs')} {getTeam(upcoming[0].teamBId)?.name}</div>
              <div className="muted">{formatTime(upcoming[0].scheduledAt)} • {upcoming[0].oversLimit} {t('overs')} • {upcoming[0].venue || t('ground')}</div>
            </div>
          ) : <div className="muted">{t('scoreWillAppear')}</div>}
        </section>
      )}

      <section className="stack">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {(['live', 'upcoming', 'completed'] as Tab[]).map(x => (
            <button key={x} className={`btn small ${activeTab === x ? 'btn-primary' : ''}`} onClick={() => setTab(x)}>
              {x === 'live' ? t('liveTab') : x === 'upcoming' ? t('upcomingTab') : t('completedTab')}
            </button>
          ))}
        </div>
        <div className="list">
          {list.length === 0 && <div className="card muted">{activeTab === 'live' ? t('noLive') : activeTab === 'upcoming' ? t('noUpcoming') : t('noCompleted')}</div>}
          {list.map(m => {
            const s = getState(m.id);
            const a = getTeam(m.teamAId); const b = getTeam(m.teamBId);
            return (
              <Link key={m.id} to={withTournamentPath(`/m/${m.id}`, slug)} className="card match-card">
                <div className="between meta">
                  <span>{t('match')} {m.matchNumber} • {formatTime(m.scheduledAt)}</span>
                  <StatusPill status={m.status} />
                </div>
                <div className="teams">{a?.name} {t('vs')} {b?.name}</div>
                <div className="sub">
                  {s ? `${getTeam(s.battingTeamId)?.shortName || getTeam(s.battingTeamId)?.name || t('batting')} ${s.score}/${s.wickets} (${oversText(s.oversCompleted, s.ballsInOver, effectiveOvers(m, s))})` : `${m.oversLimit} ${t('overs')} • ${m.venue || t('ground')}`}
                  {s?.target && (m.status === 'live' || m.status === 'innings_break') ? <span> • {t('target')} {s.target}</span> : null}
                  {s?.resultTextEn && ['completed', 'abandoned', 'no_result'].includes(m.status) ? <span> • {lang === 'te' && s.resultTextTe ? s.resultTextTe : s.resultTextEn}</span> : null}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="card">
        <div className="between" style={{ marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
          <h2 className="section-title" style={{ margin: 0 }}>{t('pointsTable')}</h2>
          <span className="tiny muted">{t('autoCalculated')}</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>#</th><th>{t('teams')}</th><th className="num">{t('played')}</th><th className="num">{t('won')}</th><th className="num">{t('lost')}</th><th className="num">{t('tied')}</th><th className="num">{t('nrr')}</th><th className="num">{t('points')}</th></tr></thead>
            <tbody>
              {[...points].sort((x, y) => y.points - x.points || y.nrr - x.nrr || y.won - x.won).map((r, i) => (
                <tr key={r.teamId}>
                  <td>{i + 1}</td>
                  <td style={{ fontWeight: 700 }}>{getTeam(r.teamId)?.shortName} <span className="muted small" style={{ fontWeight: 500 }}>{getTeam(r.teamId)?.name}</span></td>
                  <td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.lost}</td><td className="num">{r.tied}</td>
                  <td className="num">{r.nrr > 0 ? '+' : ''}{r.nrr.toFixed(3)}</td><td className="num" style={{ fontWeight: 800 }}>{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
