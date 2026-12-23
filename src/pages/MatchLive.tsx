import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { effectiveOvers } from '../lib/scoring';
import { BallChip, StatusPill, TeamCrest, copyText, formatTime, oversText, shareWhatsApp } from '../components/ScoreBits';
import { Icon } from '../components/Icon';

export function MatchLive() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { getMatch, getState, getTeam, tournament, slug, analytics, recordView } = useStore();
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (id) recordView(id); }, [slug, id, recordView]);
  const match = getMatch(id);
  const state = getState(id);

  if (!match) return <div className="card empty">Match not found. <Link to={withTournamentPath('/', slug)} style={{ textDecoration: 'underline' }}>{t('home')}</Link></div>;
  const a = getTeam(match.teamAId);
  const b = getTeam(match.teamBId);
  const batting = state ? getTeam(state.battingTeamId) : undefined;
  const bowling = state ? getTeam(state.bowlingTeamId) : undefined;
  const oversLimit = effectiveOvers(match, state ?? undefined);
  const legalBalls = state ? state.oversCompleted * 6 + state.ballsInOver : 0;
  const ballsLeft = Math.max(0, oversLimit * 6 - legalBalls);
  const runRate = state && legalBalls > 0 ? state.score / (legalBalls / 6) : 0;
  const needed = state?.target ? Math.max(0, state.target - state.score) : 0;
  const reqRate = state?.target && ballsLeft > 0 ? needed / (ballsLeft / 6) : 0;
  const finished = ['completed', 'abandoned', 'no_result'].includes(match.status);
  const resultText = state ? (lang === 'te' && state.resultTextTe ? state.resultTextTe : state.resultTextEn) : undefined;

  const matchUrl = `${window.location.origin}${withTournamentPath(`/m/${match.id}`, slug)}`;
  const shareText = state
    ? `🏏 ${tournament.nameEn} ${finished ? 'RESULT' : 'LIVE'}: ${a?.name} vs ${b?.name} - ${batting?.name} ${state.score}/${state.wickets} (${oversText(state.oversCompleted, state.ballsInOver, oversLimit)}). ${matchUrl}`
    : `${a?.name} vs ${b?.name} - ${t('scoreWillAppear')} ${matchUrl}`;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between">
        <Link to={withTournamentPath('/', slug)} className="btn small"><Icon name="back" size={16} /> {t('home')}</Link>
        <div className="toolbar">
          <button className="btn small" onClick={() => void copyText(matchUrl).then(ok => { if (ok) { setCopied(true); window.setTimeout(() => setCopied(false), 1800); } })}>
            <Icon name="copy" size={15} /> {copied ? t('copied') : t('copyLink')}
          </button>
          <button className="btn whatsapp small" onClick={() => shareWhatsApp(shareText)}><Icon name="share" size={15} /> {t('share')}</button>
        </div>
      </div>

      <section className="card hero stack" style={{ gap: 10 }}>
        <div className="between">
          <div className="row">
            <StatusPill status={match.status} />
            <span className="tiny">{t('match')} {match.matchNumber} · {oversLimit} {t('overs')}</span>
          </div>
          {analytics?.popular?.[match.id] ? <span className="tiny">{analytics.popular[match.id].toLocaleString()} {t('viewCount')}</span> : null}
        </div>
        <div className="tiny">{tournament.nameEn} · {match.venue || t('ground')}</div>
        <div className="hero-matchup">
          {a && <TeamCrest id={a.id} name={a.name} shortName={a.shortName} size="lg" />}
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 className="page-title" style={{ fontSize: 17 }}>{a?.name}</h1>
            <div className="tiny">{t('vs')} {b?.name}</div>
          </div>
          {b && <TeamCrest id={b.id} name={b.name} shortName={b.shortName} size="lg" />}
        </div>

        {state ? (
          <>
            <div className="team-row active">
              <div>
                <div className="name">{batting?.name || 'Batting'}</div>
                <div className="tiny">{t('batting')}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="score">{state.score}/{state.wickets}</div>
                <div className="tiny">{oversText(state.oversCompleted, state.ballsInOver, oversLimit)}</div>
              </div>
            </div>
            <div className="team-row">
              <div>
                <div className="name">{bowling?.name || b?.name}</div>
                <div className="tiny">{t('bowling')}</div>
              </div>
              <div style={{ textAlign: 'right' }} className="small">
                {state.innings === 2 && state.firstInningsScore != null ? <span>{state.firstInningsScore} ({oversLimit} ov)</span> : <span>{t('yetToBat')}</span>}
              </div>
            </div>

            <div className="notice">
              {finished && resultText
                ? <strong>{resultText}</strong>
                : state.innings === 2 && state.target
                  ? <><strong>{t('target')} {state.target}</strong> · {t('need')} {needed} {t('runs')}, {ballsLeft} {t('balls')} · {t('reqRate')} {reqRate.toFixed(2)}</>
                  : <>{t('runRate')}: {runRate.toFixed(2)}</>}
            </div>

            <div className="stat-strip" style={{ margin: '2px 0' }}>
              <div className="stat"><div className="stat-val">{runRate.toFixed(2)}</div><div className="stat-label">{t('runRate')}</div></div>
              <div className="stat"><div className="stat-val">{state.target ?? '—'}</div><div className="stat-label">{t('target')}</div></div>
              <div className="stat"><div className="stat-val">{ballsLeft}</div><div className="stat-label">{t('balls')}</div></div>
            </div>

            {state.innings === 2 && state.target ? (
              <div className="hero-chase">
                <span>🎯 {t('target')} {state.target}</span>
                <span>{t('need')} {needed} {t('runs')} · {ballsLeft} {t('balls')}</span>
              </div>
            ) : null}

            <div>
              <div className="between tiny" style={{ marginBottom: 6 }}>
                <span>{t('thisOver')}</span>
                {state.lastBallLabel && <span>{t('lastBall')}: {state.lastBallLabel}</span>}
              </div>
              <div className="balls-row">
                {state.currentOverBalls.length ? state.currentOverBalls.map((ball, i) => <BallChip key={i} value={ball} />) : <span className="tiny">—</span>}
              </div>
            </div>

            {(state.striker || state.nonStriker || state.bowler) && (
              <div className="tiny">
                {state.striker && <span>{state.striker.name}* {state.striker.runs}({state.striker.balls})</span>}
                {state.nonStriker && <span> · {state.nonStriker.name} {state.nonStriker.runs}({state.nonStriker.balls})</span>}
                {state.bowler && <span> · {state.bowler.name} {state.bowler.wickets}-{state.bowler.runs}</span>}
              </div>
            )}

            <div className="between tiny">
              <span>{t('updated')} {new Date(state.lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span>
              <span className="row"><span className="dot" /> {t('synced')} · {t('autoUpdates')}</span>
            </div>
          </>
        ) : (
          <div className="notice">{t('scoreWillAppear')} · {formatTime(match.scheduledAt)}</div>
        )}
      </section>

      {state && (
        <div className="two-col">
          <section className="card stack" style={{ gap: 8 }}>
            <h2 className="section-title"><span className="row" style={{ gap: 8 }}>{batting && <TeamCrest id={batting.id} name={batting.name} shortName={batting.shortName} size="sm" />} {batting?.name} · {t('batting')}</span></h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>{t('batsman')}</th><th className="num">R</th><th className="num">B</th><th className="num">4s</th><th className="num">6s</th></tr></thead>
                <tbody>
                  {(state.battingCard || []).map(p => (
                    <tr key={p.playerId}>
                      <td style={{ fontWeight: 700 }}>{p.name}{p.out ? <div className="tiny muted">{p.out}</div> : (state.striker?.playerId === p.playerId ? ' *' : '')}</td>
                      <td className="num">{p.runs}</td><td className="num">{p.balls}</td><td className="num">{p.fours}</td><td className="num">{p.sixes}</td>
                    </tr>
                  ))}
                  {state.striker && !(state.battingCard || []).some(p => p.playerId === state.striker?.playerId) && (
                    <tr><td style={{ fontWeight: 700 }}>{state.striker.name} *</td><td className="num">{state.striker.runs}</td><td className="num">{state.striker.balls}</td><td className="num">{state.striker.fours}</td><td className="num">{state.striker.sixes}</td></tr>
                  )}
                  {state.nonStriker && !(state.battingCard || []).some(p => p.playerId === state.nonStriker?.playerId) && (
                    <tr><td style={{ fontWeight: 700 }}>{state.nonStriker.name}</td><td className="num">{state.nonStriker.runs}</td><td className="num">{state.nonStriker.balls}</td><td className="num">{state.nonStriker.fours}</td><td className="num">{state.nonStriker.sixes}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="tiny muted">
              {t('extras')}: {state.extras?.total ?? 0} (WD {state.extras?.wides ?? 0}, NB {state.extras?.noballs ?? 0}, B {state.extras?.byes ?? 0}, LB {state.extras?.legbyes ?? 0})
            </div>
            <div className="small" style={{ fontWeight: 850 }}>{t('total')}: {state.score}/{state.wickets} ({oversText(state.oversCompleted, state.ballsInOver, oversLimit)})</div>
          </section>

          <section className="card stack" style={{ gap: 8 }}>
            <h2 className="section-title"><span className="row" style={{ gap: 8 }}>{bowling && <TeamCrest id={bowling.id} name={bowling.name} shortName={bowling.shortName} size="sm" />} {bowling?.name} · {t('bowling')}</span></h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>{t('bowler')}</th><th className="num">O</th><th className="num">M</th><th className="num">R</th><th className="num">W</th></tr></thead>
                <tbody>
                  {(state.bowlingCard || []).map(p => (
                    <tr key={p.playerId}>
                      <td style={{ fontWeight: 700 }}>{p.name}</td>
                      <td className="num">{p.overs}.{p.balls}</td><td className="num">{p.maidens}</td><td className="num">{p.runs}</td><td className="num">{p.wickets}</td>
                    </tr>
                  ))}
                  {state.bowler && !(state.bowlingCard || []).some(p => p.playerId === state.bowler?.playerId) && (
                    <tr><td style={{ fontWeight: 700 }}>{state.bowler.name}</td><td className="num">{state.bowler.overs}.{state.bowler.balls}</td><td className="num">{state.bowler.maidens}</td><td className="num">{state.bowler.runs}</td><td className="num">{state.bowler.wickets}</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {state.ballEvents && state.ballEvents.length > 0 && (
              <>
                <div className="divider" style={{ margin: '4px 0' }} />
                <div className="small" style={{ fontWeight: 800 }}>{t('recentBalls')}</div>
                <div className="balls-row">{state.ballEvents.slice(-12).map(b => <BallChip key={b.id} value={b.label} />)}</div>
              </>
            )}
          </section>
        </div>
      )}

      {(match.tossWinnerTeamId || state?.revision) && (
        <div className="card tiny muted stack" style={{ gap: 6 }}>
          {match.tossWinnerTeamId && <div><strong>{t('toss')}:</strong> {getTeam(match.tossWinnerTeamId)?.name} {t('wonToss')} {match.tossDecision === 'bat' ? t('bat') : t('bowl')}</div>}
          {state?.revision && <div><strong>{t('applyRevision')}:</strong> {state.revision.oversLimit ?? '—'} {t('overs')} · {t('revisedTarget')} {state.revision.target ?? '—'} · {state.revision.note}</div>}
        </div>
      )}
    </div>
  );
}
