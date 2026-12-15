import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';

export function ScorerEntry() {
  const { id } = useParams();
  const { t } = useI18n();
  const { matches, getMatch, getTeam } = useStore();
  const nav = useNavigate();
  const [matchId, setMatchId] = useState(id || matches[0]?.id || '');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const match = getMatch(matchId);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const m = getMatch(matchId);
    if (!m) return;
    if (pin === m.scorerPin) {
      sessionStorage.setItem(`scorer:${m.id}`, '1');
      nav(m.status === 'upcoming' ? `/score/${m.id}/setup` : `/score/${m.id}/console`);
    } else {
      setErr(t('wrongPin'));
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 480, margin: '0 auto' }}>
      <div>
        <h1 className="page-title">{t('scorer')} {t('login')}</h1>
        <p className="muted">{t('scorerOnly')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        <div className="field">
          <label>{t('match')}</label>
          <select value={matchId} onChange={e => setMatchId(e.target.value)}>
            {matches.map(m => {
              const a = getTeam(m.teamAId); const b = getTeam(m.teamBId);
              return <option key={m.id} value={m.id}>#{m.matchNumber} {a?.shortName} vs {b?.shortName}</option>;
            })}
          </select>
        </div>
        {match && <div className="small muted">{getTeam(match.teamAId)?.name} {t('vs')} {getTeam(match.teamBId)?.name}</div>}
        <div className="field">
          <label>PIN</label>
          <input inputMode="numeric" value={pin} onChange={e => setPin(e.target.value)} placeholder="1234" maxLength={6} />
        </div>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit">{t('continue')}</button>
      </form>
    </div>
  );
}
