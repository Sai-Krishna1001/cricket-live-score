import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { effectiveOvers, effectiveTarget } from '../lib/scoring';
import { displayBattingCard, displayBowlingCard, displayCrease, displayOverBalls } from '../lib/scorecard';
import { BallChip, StatusPill, TeamCrest, copyText, formatTime, oversText, shareWhatsApp } from '../components/ScoreBits';
import { BallCommentary } from '../components/BallCommentary';
import { Icon } from '../components/Icon';

export function MatchLive() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { getMatch, getState, getTeam, tournament, slug, analytics, recordView, ready } = useStore();
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (id) recordView(id); }, [slug, id, recordView]);
  const match = getMatch(id);
  const state = getState(id);
  const commentaryLocation = [tournament.village, match?.venue, tournament.nameEn, tournament.nameTe].filter(Boolean).join(' · ');

  if (!ready) {
    return (
      <div className="stack">
        <div className="skeleton" style={{ height: 44, width: 160 }} />
        <div className="skeleton" style={{ height: 260, borderRadius: 24 }} />
        <div className="skeleton" style={{ height: 140 }} />
      </div>
    );
  }
  if (!match) return <div className="card empty">Match not found. <Link to={withTournamentPath('/', slug)} style={{ textDecoration: 'underline' }}>{t('home')}</Link></div>;
  const a = getTeam(match.teamAId);
  const b = getTeam(match.teamBId);
  const batting = state ? getTeam(state.battingTeamId) : undefined;
  const bowling = state ? getTeam(state.bowlingTeamId) : undefined;
  const oversLimit = effectiveOvers(match, state ?? undefined);
  const legalBalls = state ? state.oversCompleted * 6 + state.ballsInOver : 0;
  const ballsLeft = Math.max(0, oversLimit * 6 - legalBalls);
  const runRate = state && legalBalls > 0 ? state.score / (legalBalls / 6) : 0;
  const target = state && (state.innings === 2 || match.status === 'innings_break') ? effectiveTarget(state) : undefined;
  const chaseLive = match.status === 'live' && state?.innings === 2 && Boolean(target);
  const needed = chaseLive && target ? Math.max(0, target - state!.score) : 0;
  const reqRate = chaseLive && target && ballsLeft > 0 ? needed / (ballsLeft / 6) : 0;
  const finished = ['completed', 'abandoned', 'no_result'].includes(match.status);
  const resultText = state ? (lang === 'te' && state.resultTextTe ? state.resultTextTe : state.resultTextEn) : undefined;
  const battingRows = state ? displayBattingCard(state) : [];
  const bowlingRows = state ? displayBowlingCard(state) : [];
  const crease = state ? displayCrease(state) : {};
  const overBalls = state ? displayOverBalls(state) : [];
  const recentBalls = state ? (state.ballEvents ?? []).filter(b => b.innings === state.innings).slice(-12) : [];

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

            {finished && resultText ? (
              <div className="notice"><strong>{resultText}</strong></div>
            ) : chaseLive && target ? (
              <div className="notice"><strong>{t('need')} {needed} {t('runs')}</strong> · {t('reqRate')} {reqRate.toFixed(2)}</div>
            ) : null}

            <div className="stat-strip" style={{ margin: '2px 0' }}>
              <div className="stat"><div className="stat-val">{runRate.toFixed(2)}</div><div className="stat-label">{t('runRate')}</div></div>
              <div className="stat"><div className="stat-val">{target ?? '—'}</div><div className="stat-label">{t('target')}</div></div>
              <div className="stat"><div className="stat-val">{ballsLeft}</div><div className="stat-label">{t('balls')}</div></div>
            </div>

            <div>
              <div className="between tiny" style={{ marginBottom: 6 }}>
                <span>{t('thisOver')}</span>
                {state.lastBallLabel && <span>{t('lastBall')}: {state.lastBallLabel}</span>}
              </div>
              <div className="balls-row">
                {overBalls.length ? overBalls.map((ball, i) => <BallChip key={i} value={ball} />) : <span className="tiny">—</span>}
              </div>
            </div>

            <div className="between tiny">
              <span>{t('updated')} {new Date(state.lastUpdatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span>
              <span className="row"><span className="dot" /> {t('synced')} · {t('autoUpdates')}</span>
            </div>
          </>
        ) : (
          <div className="notice">{t('scoreWillAppear')} · {formatTime(match.scheduledAt)}</div>
        )}
      </section>

      {state && <BallCommentary state={state} location={commentaryLocation} limit={18} />}

      {state && (
        <div className="two-col">
          <section className="card stack" style={{ gap: 8 }}>
            <h2 className="section-title"><span className="row" style={{ gap: 8 }}>{batting && <TeamCrest id={batting.id} name={batting.name} shortName={batting.shortName} size="sm" />} {batting?.name} · {t('batting')}</span></h2>
            <div className="table-wrap">
              <table>
                <thead><tr><th>{t('batsman')}</th><th className="num">R</th><th className="num">B</th><th className="num">4s</th><th className="num">6s</th></tr></thead>
                <tbody>
                  {battingRows.map(p => (
                    <tr key={p.playerId}>
                      <td style={{ fontWeight: 700 }}>{p.name}{p.out ? <div className="tiny muted">{p.out}</div> : (crease.striker?.playerId === p.playerId ? ' *' : '')}</td>
                      <td className="num">{p.runs}</td><td className="num">{p.balls}</td><td className="num">{p.fours}</td><td className="num">{p.sixes}</td>
                    </tr>
                  ))}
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
                  {bowlingRows.map(p => (
                    <tr key={p.playerId}>
                      <td style={{ fontWeight: 700 }}>{p.name}</td>
                      <td className="num">{p.overs}.{p.balls}</td><td className="num">{p.maidens}</td><td className="num">{p.runs}</td><td className="num">{p.wickets}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {recentBalls.length > 0 && (
              <>
                <div className="divider" style={{ margin: '4px 0' }} />
                <div className="small" style={{ fontWeight: 800 }}>{t('recentBalls')}</div>
                <div className="balls-row">{recentBalls.map(b => <BallChip key={b.id} value={b.label} />)}</div>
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
