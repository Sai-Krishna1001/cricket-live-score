import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';
import type { MatchState } from '../lib/types';

export function MatchSetup() {
  const { id } = useParams();
  const nav = useNavigate();
  const { t } = useI18n();
  const { getMatch, getTeam, players, setState, setMatch } = useStore();
  const match = getMatch(id);
  const a = getTeam(match?.teamAId);
  const b = getTeam(match?.teamBId);
  const teamAPlayers = players.filter(p => p.teamId === match?.teamAId);
  const teamBPlayers = players.filter(p => p.teamId === match?.teamBId);
  const [battingTeamId, setBattingTeamId] = useState(match?.teamAId || '');
  const [striker, setStriker] = useState(teamAPlayers[0]?.name || '');
  const [nonStriker, setNonStriker] = useState(teamAPlayers[1]?.name || '');
  const bowlingTeamId = battingTeamId === match?.teamAId ? match?.teamBId : match?.teamAId;
  const bowlingPlayers = battingTeamId === match?.teamAId ? teamBPlayers : teamAPlayers;
  const [bowler, setBowler] = useState(bowlingPlayers[0]?.name || '');
  if (!match || !a || !b) return <div className="card">Match not found.</div>;

  function start(e: React.FormEvent) {
    e.preventDefault();
    if (!match) return;
    if (!striker || !nonStriker || !bowler || striker === nonStriker) return;
    const now = new Date().toISOString();
    const state: MatchState = {
      matchId: match.id, status: 'live', innings: 1, battingTeamId: battingTeamId || match.teamAId, bowlingTeamId: bowlingTeamId || match.teamBId,
      score: 0, wickets: 0, oversCompleted: 0, ballsInOver: 0,
      striker: { playerId: 's1', name: striker, runs: 0, balls: 0, fours: 0, sixes: 0 },
      nonStriker: { playerId: 's2', name: nonStriker, runs: 0, balls: 0, fours: 0, sixes: 0 },
      bowler: { playerId: 'b1', name: bowler, overs: 0, balls: 0, maidens: 0, runs: 0, wickets: 0 },
      currentOverBalls: [], extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 },
      battingCard: [], bowlingCard: [], lastBallLabel: 'Match started', lastUpdatedAt: now,
    };
    setState(match.id, state);
    setMatch(match.id, { status: 'live', battingTeamId: battingTeamId || match.teamAId, bowlingTeamId: bowlingTeamId || match.teamBId });
    nav(`/score/${match.id}/console`);
  }

  return (
    <div className="stack" style={{ maxWidth: 560, margin: '0 auto' }}>
      <div className="between">
        <div>
          <h1 className="page-title">{t('setupMatch')}</h1>
          <div className="muted">{a.name} {t('vs')} {b.name}</div>
        </div>
        <Link to="/score" className="btn">{t('back')}</Link>
      </div>
      <form className="card stack" onSubmit={start}>
        <div className="field">
          <label>{t('batting')} {t('team')}</label>
          <select value={battingTeamId} onChange={e => setBattingTeamId(e.target.value)}>
            <option value={match.teamAId}>{a.name}</option>
            <option value={match.teamBId}>{b.name}</option>
          </select>
        </div>
        <div className="notice small">{t('selectPlayers')}</div>
        <div className="field">
          <label>{t('striker')}</label>
          <input value={striker} onChange={e => setStriker(e.target.value)} list="bat-list" placeholder="Ravi" />
        </div>
        <div className="field">
          <label>{t('nonStriker')}</label>
          <input value={nonStriker} onChange={e => setNonStriker(e.target.value)} list="bat-list" placeholder="Kumar" />
        </div>
        <div className="field">
          <label>{t('openingBowler')}</label>
          <input value={bowler} onChange={e => setBowler(e.target.value)} list="bowl-list" placeholder="Suresh" />
        </div>
        <datalist id="bat-list">{(battingTeamId === match.teamAId ? teamAPlayers : teamBPlayers).map(p => <option key={p.id} value={p.name} />)}</datalist>
        <datalist id="bowl-list">{bowlingPlayers.map(p => <option key={p.id} value={p.name} />)}</datalist>
        <button className="btn btn-primary btn-block" type="submit">{t('startInnings')}</button>
      </form>
    </div>
  );
}
