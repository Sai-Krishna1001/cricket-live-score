import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { effectiveOvers } from '../lib/scoring';
import { BallChip, StatusPill, formatTime, oversText, shareWhatsApp } from '../components/ScoreBits';

export function MatchLive() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { getMatch, getState, getTeam, tournament, slug, analytics, recordView } = useStore();
  useEffect(() => { if (id) recordView(id); }, [slug, id, recordView]);
  const match = getMatch(id);
  const state = getState(id);

  if (!match) return <div className="card">Match not found. <Link to={withTournamentPath('/', slug)}>{t('home')}</Link></div>;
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

  const shareText = state
    ? `🏏 ${tournament.nameEn} ${finished ? 'RESULT' : 'LIVE'}: ${a?.name} vs ${b?.name} - ${batting?.name} ${state.score}/${state.wickets} (${oversText(state.oversCompleted, state.ballsInOver, oversLimit)}). ${window.location.origin}${withTournamentPath(`/m/${match.id}`, slug)}`
    : `${a?.name} vs ${b?.name} - ${t('scoreWillAppear')} ${window.location.origin}${withTournamentPath(`/m/${match.id}`, slug)}`;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="between">
        <Link to={withTournamentPath("/", slug)} className="btn">← {t('home')}</Link>
        <button className="btn whatsapp" onClick={() => shareWhatsApp(shareText)}>{t('shareWhatsApp')}</button>
      </div>

      <div className="card stack">
        <div className="between">
          <div>
            <div className="tiny muted">{tournament.nameEn} • {match.venue || t('ground')} • {oversLimit} {t('overs')}{analytics?.popular?.[match.id] ? ` • ${analytics.popular[match.id].toLocaleString()} ${t('viewCount')}` : ''}</div>
            <h1 className="page-title" style={{ marginTop: 4 }}>{t('match')} {match.matchNumber}: {a?.name} {t('vs')} {b?.name}</h1>
          </div>
          <StatusPill status={match.status} />
        </div>

        {state ? (
          <>
            <div className="divider" />
            <div className="team-row active">
              <div>
                <div className="name">{batting?.name || 'Batting'}</div>
                <div className="small muted">{t('batting')}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="score">{state.score}/{state.wickets}</div>
                <div className="small muted">{oversText(state.oversCompleted, state.ballsInOver, oversLimit)}</div>
              </div>
            </div>
            <div className="team-row">
              <div>
                <div className="name">{bowling?.name || (match.battingTeamId === match.teamAId ? b?.name : a?.name)}</div>
                <div className="small muted">{t('bowling')}</div>
              </div>
              <div style={{ textAlign: 'right' }} className="muted">
                {state.innings === 2 && state.firstInningsScore != null ? <span>{state.firstInningsScore} ({oversLimit} ov)</span> : <span>{t('yetToBat')}</span>}
              </div>
            </div>

            <div className="notice" style={{ background: '#f8fbf8', borderColor: '#dceee3', color: '#1f5138' }}>
              {finished && resultText
                ? <strong>{resultText}</strong>
                : state.innings === 2 && state.target
                  ? <><strong>{t('target')} {state.target}</strong> • {t('need')} {needed} {t('runs')} {t('balls')} {ballsLeft} • {t('reqRate')} {reqRate.toFixed(2)}</>
                  : <>{t('runRate')}: {runRate.toFixed(2)}</>}
            </div>

            {state.revision && (
              <div className="tiny muted">
                {t('revisedOvers')}: {state.revision.oversLimit ?? oversLimit} • {t('revisedTarget')}: {state.revision.target ?? state.target ?? '-'} • {state.revision.note}
              </div>
            )}

            <div>
              <div className="between" style={{ marginBottom: 8 }}>
                <div className="small" style={{ fontWeight: 700 }}>{t('thisOver')}</div>
                {state.lastBallLabel && <div className="tiny muted">{t('lastBall')}: {state.lastBallLabel}</div>}
              </div>
              <div className="balls-row">
                {state.currentOverBalls.length ? state.currentOverBalls.map((ball, i) => <BallChip key={i} value={ball} />) : <span className="muted small">-</span>}
              </div>
            </div>

            {(state.striker || state.nonStriker || state.bowler) && (
              <>
                <div className="divider" />
                <div className="two-col">
                  <div>
                    <div className="small" style={{ fontWeight: 800, marginBottom: 6 }}>{t('batting')}</div>
                    {state.striker && (
                      <div className="player-row">
                        <div><div className="player-name">{state.striker.name} *</div><div className="player-meta">{t('striker')}</div></div>
                        <div className="mono" style={{ fontWeight: 800 }}>{state.striker.runs} <span className="muted" style={{ fontWeight: 500 }}>({state.striker.balls})</span></div>
                      </div>
                    )}
                    {state.nonStriker && (
                      <div className="player-row">
                        <div><div className="player-name">{state.nonStriker.name}</div><div className="player-meta">{t('nonStriker')}</div></div>
                        <div className="mono" style={{ fontWeight: 800 }}>{state.nonStriker.runs} <span className="muted" style={{ fontWeight: 500 }}>({state.nonStriker.balls})</span></div>
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="small" style={{ fontWeight: 800, marginBottom: 6 }}>{t('bowling')}</div>
                    {state.bowler ? (
                      <div className="player-row">
                        <div><div className="player-name">{state.bowler.name}</div><div className="player-meta">{t('bowler')}</div></div>
                        <div className="mono small">{state.bowler.overs}.{state.bowler.balls} ov • {state.bowler.runs}-{state.bowler.wickets}</div>
                      </div>
                    ) : <div className="muted small">-</div>}
                  </div>
                </div>
              </>
            )}

            <div className="divider" />
            <div className="between small muted">
              <span>{t('updated')} {new Date(state.lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span>
              <span className="row"><span className="dot" /> {t('synced')}</span>
            </div>
          </>
        ) : (
          <div className="notice">{t('scoreWillAppear')} ({formatTime(match.scheduledAt)})</div>
        )}
      </div>

      <div className="card small muted">
        <div><strong>{t('toss')}:</strong> {match.tossWinnerTeamId ? `${getTeam(match.tossWinnerTeamId)?.name} ${t('wonToss')} ${match.tossDecision === 'bat' ? t('bat') : t('bowl')}` : '-'}</div>
        <div style={{ marginTop: 6 }}><strong>{t('ground')}:</strong> {match.venue || t('ground')} • {oversLimit} {t('overs')}</div>
        {state?.extras && <div style={{ marginTop: 6 }}><strong>{t('extras')}:</strong> {state.extras.total} (WD {state.extras.wides}, NB {state.extras.noballs}, B {state.extras.byes}, LB {state.extras.legbyes})</div>}
      </div>

      {state && ((state.battingCard?.length ?? 0) > 0 || (state.bowlingCard?.length ?? 0) > 0) && (
        <div className="stack">
          <h2 className="section-title" style={{ margin: 0 }}>{t('scorecard')}</h2>
          <div className="two-col">
            <section className="card" style={{ overflowX: 'auto' }}>
              <div className="small" style={{ fontWeight: 800, marginBottom: 8 }}>{batting?.name} {t('batting')}</div>
              <table>
                <thead><tr><th>{t('batsman')}</th><th className="num">R</th><th className="num">B</th><th className="num">4s</th><th className="num">6s</th></tr></thead>
                <tbody>
                  {(state.battingCard || []).map(p => (
                    <tr key={p.playerId}>
                      <td style={{ fontWeight: 700 }}>{p.name}{p.out ? <div className="tiny muted">{p.out}</div> : (state.striker?.playerId === p.playerId ? ' *' : '')}</td>
                      <td className="num">{p.runs}</td><td className="num">{p.balls}</td><td className="num">{p.fours}</td><td className="num">{p.sixes}</td>
                    </tr>
                  ))}
                  {state.striker && !state.battingCard.some(p => p.playerId === state.striker?.playerId) && (
                    <tr><td style={{ fontWeight: 700 }}>{state.striker.name} *</td><td className="num">{state.striker.runs}</td><td className="num">{state.striker.balls}</td><td className="num">{state.striker.fours}</td><td className="num">{state.striker.sixes}</td></tr>
                  )}
                  {state.nonStriker && !state.battingCard.some(p => p.playerId === state.nonStriker?.playerId) && (
                    <tr><td style={{ fontWeight: 700 }}>{state.nonStriker.name}</td><td className="num">{state.nonStriker.runs}</td><td className="num">{state.nonStriker.balls}</td><td className="num">{state.nonStriker.fours}</td><td className="num">{state.nonStriker.sixes}</td></tr>
                  )}
                </tbody>
              </table>
              <div className="tiny muted" style={{ marginTop: 8 }}>
                {t('extras')}: {state.extras.total} (WD {state.extras.wides}, NB {state.extras.noballs}, B {state.extras.byes}, LB {state.extras.legbyes})
              </div>
              <div className="small" style={{ fontWeight: 800, marginTop: 8 }}>{t('total')}: {state.score}/{state.wickets} ({oversText(state.oversCompleted, state.ballsInOver, oversLimit)})</div>
            </section>

            <section className="card" style={{ overflowX: 'auto' }}>
              <div className="small" style={{ fontWeight: 800, marginBottom: 8 }}>{bowling?.name} {t('bowling')}</div>
              <table>
                <thead><tr><th>{t('bowler')}</th><th className="num">O</th><th className="num">M</th><th className="num">R</th><th className="num">W</th></tr></thead>
                <tbody>
                  {(state.bowlingCard || []).map(p => (
                    <tr key={p.playerId}>
                      <td style={{ fontWeight: 700 }}>{p.name}</td>
                      <td className="num">{p.overs}.{p.balls}</td><td className="num">{p.maidens}</td><td className="num">{p.runs}</td><td className="num">{p.wickets}</td>
                    </tr>
                  ))}
                  {state.bowler && !state.bowlingCard.some(p => p.playerId === state.bowler?.playerId) && (
                    <tr><td style={{ fontWeight: 700 }}>{state.bowler.name}</td><td className="num">{state.bowler.overs}.{state.bowler.balls}</td><td className="num">{state.bowler.maidens}</td><td className="num">{state.bowler.runs}</td><td className="num">{state.bowler.wickets}</td></tr>
                  )}
                </tbody>
              </table>
              {state.ballEvents && state.ballEvents.length > 0 && (
                <>
                  <div className="divider" />
                  <div className="small" style={{ fontWeight: 800, marginBottom: 8 }}>{t('recentBalls')}</div>
                  <div className="balls-row">
                    {state.ballEvents.slice(-12).map(b => <BallChip key={b.id} value={b.label} />)}
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
