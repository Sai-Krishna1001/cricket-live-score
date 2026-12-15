import { Link, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';
import { BallChip, StatusPill, formatTime, oversText, shareWhatsApp } from '../components/ScoreBits';

export function MatchLive() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { getMatch, getState, getTeam, tournament } = useStore();
  const match = getMatch(id);
  const state = getState(id);

  if (!match) return <div className="card">Match not found. <Link to="/">{t('home')}</Link></div>;
  const a = getTeam(match.teamAId);
  const b = getTeam(match.teamBId);
  const batting = state ? getTeam(state.battingTeamId) : undefined;
  const bowling = state ? getTeam(state.bowlingTeamId) : undefined;

  const shareText = state
    ? `🏏 ${tournament.nameEn} ${match.status === 'completed' ? 'RESULT' : 'LIVE'}: ${a?.name} vs ${b?.name} - ${batting?.name} ${state.score}/${state.wickets} (${oversText(state.oversCompleted, state.ballsInOver, match.oversLimit)}). ${window.location.origin}/m/${match.id}`
    : `${a?.name} vs ${b?.name} - ${t('scoreWillAppear')} ${window.location.origin}/m/${match.id}`;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="between">
        <Link to="/" className="btn">← {t('home')}</Link>
        <button className="btn whatsapp" onClick={() => shareWhatsApp(shareText)}>{t('shareWhatsApp')}</button>
      </div>

      <div className="card stack">
        <div className="between">
          <div>
            <div className="tiny muted">{tournament.nameEn} • {t('ground')} • {match.oversLimit} {t('overs')}</div>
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
                <div className="small muted">{oversText(state.oversCompleted, state.ballsInOver, match.oversLimit)}</div>
              </div>
            </div>
            <div className="team-row">
              <div>
                <div className="name">{bowling?.name || (match.battingTeamId === match.teamAId ? b?.name : a?.name)}</div>
                <div className="small muted">{t('bowling')}</div>
              </div>
              <div style={{ textAlign: 'right' }} className="muted">
                {state.innings === 2 && state.firstInningsScore != null ? <span>{state.firstInningsScore} ({match.oversLimit} ov)</span> : <span>{t('yetToBat')}</span>}
              </div>
            </div>

            <div className="notice" style={{ background: '#f8fbf8', borderColor: '#dceee3', color: '#1f5138' }}>
              {state.status === 'completed'
                ? (lang === 'te' && state.resultTextTe ? state.resultTextTe : state.resultTextEn)
                : state.innings === 2 && state.target
                  ? <><strong>{t('target')} {state.target}</strong> • {t('need')} {Math.max(0, state.target - state.score)} {t('runs')}</>
                  : <>{t('runRate')}: {(state.score / Math.max(0.1, state.oversCompleted + state.ballsInOver / 6)).toFixed(2)}</>}
            </div>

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
        <div style={{ marginTop: 6 }}><strong>{t('ground')}:</strong> {match.venue} • {match.oversLimit} {t('overs')}</div>
      </div>
    </div>
  );
}
