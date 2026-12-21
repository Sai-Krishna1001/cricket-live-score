import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';
import { effectiveOvers } from '../lib/scoring';
import { BallChip, StatusPill, formatTime, oversText, shareWhatsApp } from '../components/ScoreBits';

export function Home() {
  const { t, lang } = useI18n();
  const { tournament, matches, getTeam, getState, points } = useStore();
  const live = matches.find(m => m.status === 'live');
  const liveState = live ? getState(live.id) : undefined;
  const upcoming = matches.filter(m => m.status === 'upcoming');
  const done = matches.filter(m => ['completed', 'abandoned', 'no_result'].includes(m.status));

  const shareText = live && liveState
    ? `🏏 ${tournament.nameEn} LIVE: ${getTeam(liveState.battingTeamId)?.name} ${liveState.score}/${liveState.wickets} (${oversText(liveState.oversCompleted, liveState.ballsInOver)}) vs ${getTeam(liveState.battingTeamId === live.teamAId ? live.teamBId : live.teamAId)?.name}. Watch: ${window.location.origin}/m/${live.id}`
    : `Follow ${tournament.nameEn} live scores: ${window.location.origin}/`;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="between">
        <div>
          <h1 className="page-title">{lang === 'te' ? tournament.nameTe : tournament.nameEn}</h1>
          <div className="muted">{tournament.village} • {t('ground')}</div>
        </div>
        <button className="btn whatsapp" onClick={() => shareWhatsApp(shareText)}>{t('share')}</button>
      </div>

      {live && liveState ? (
        <section className="card hero-live stack">
          <div className="between">
            <div className="row"><StatusPill status="live" /><span className="muted small">{t('ground')}</span></div>
            <div className="row small muted"><span className="dot" /> {t('updated')} 5{t('seconds')} {t('ago')}</div>
          </div>
          <div className="muted small">{t('match')} {live.matchNumber}: {getTeam(live.teamAId)?.name} {t('vs')} {getTeam(live.teamBId)?.name}</div>
          <div>
            <div className="score-big">{getTeam(liveState.battingTeamId)?.name} {liveState.score}/{liveState.wickets}</div>
            <div className="statline">{oversText(liveState.oversCompleted, liveState.ballsInOver, effectiveOvers(live, liveState))} • {t('runRate')}: {(liveState.score / Math.max(0.1, liveState.oversCompleted + liveState.ballsInOver / 6)).toFixed(2)}</div>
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
          <div className="row">
            <Link className="btn btn-primary" to={`/m/${live.id}`}>{t('watchLive')}</Link>
            <button className="btn whatsapp" onClick={() => shareWhatsApp(shareText)}>{t('shareWhatsApp')}</button>
          </div>
        </section>
      ) : (
        <section className="card">
          <div className="section-title">{t('nextMatch')}</div>
          {upcoming[0] ? (
            <div>
              <div className="teams" style={{ fontWeight: 800, fontSize: 18 }}>{getTeam(upcoming[0].teamAId)?.name} {t('vs')} {getTeam(upcoming[0].teamBId)?.name}</div>
              <div className="muted">{formatTime(upcoming[0].scheduledAt)} • {upcoming[0].oversLimit} {t('overs')}</div>
            </div>
          ) : <div className="muted">{t('scoreWillAppear')}</div>}
        </section>
      )}

      <section className="stack">
        <h2 className="section-title">{t('schedule')}</h2>
        <div className="list">
          {matches.map(m => {
            const s = getState(m.id);
            const a = getTeam(m.teamAId); const b = getTeam(m.teamBId);
            return (
              <Link key={m.id} to={`/m/${m.id}`} className="card match-card">
                <div className="between meta">
                  <span>{t('match')} {m.matchNumber} • {formatTime(m.scheduledAt)}</span>
                  <StatusPill status={m.status} />
                </div>
                <div className="teams">{a?.name} {t('vs')} {b?.name}</div>
                <div className="sub">
                  {s ? `${getTeam(s.battingTeamId)?.name} ${s.score}/${s.wickets} (${oversText(s.oversCompleted, s.ballsInOver, m.oversLimit)})` : `${m.oversLimit} ${t('overs')} • ${t('ground')}`}
                  {s?.resultTextEn && m.status === 'completed' ? <span> • {lang === 'te' && s.resultTextTe ? s.resultTextTe : s.resultTextEn}</span> : null}
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {done.length > 0 && (
        <section className="stack">
          <h2 className="section-title">{t('recentResults')}</h2>
          <div className="list">
            {done.map(m => {
              const s = getState(m.id); const a = getTeam(m.teamAId); const b = getTeam(m.teamBId);
              return (
                <Link key={m.id} to={`/m/${m.id}`} className="card match-card">
                  <div className="teams">{a?.name} {t('vs')} {b?.name}</div>
                  <div className="sub">{lang === 'te' ? s?.resultTextTe : s?.resultTextEn}</div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="card">
        <div className="between" style={{ marginBottom: 10 }}>
          <h2 className="section-title" style={{ margin: 0 }}>{t('pointsTable')}</h2>
          <span className="tiny muted">{t('autoCalculated')}</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>#</th><th>{t('teams')}</th><th className="num">{t('played')}</th><th className="num">{t('won')}</th><th className="num">{t('lost')}</th><th className="num">{t('nrr')}</th><th className="num">{t('points')}</th></tr></thead>
            <tbody>
              {[...points].sort((x, y) => y.points - x.points || y.nrr - x.nrr).map((r, i) => (
                <tr key={r.teamId}>
                  <td>{i + 1}</td>
                  <td style={{ fontWeight: 700 }}>{getTeam(r.teamId)?.shortName} <span className="muted small" style={{ fontWeight: 500 }}>{getTeam(r.teamId)?.name}</span></td>
                  <td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.lost}</td>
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
