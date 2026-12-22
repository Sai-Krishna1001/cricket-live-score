import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { useAuth } from '../lib/auth';

export function ScorerEntry() {
  const { id } = useParams();
  const { t } = useI18n();
  const { matches, getMatch, getTeam, tournament, slug, canWrite } = useStore();
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [matchId, setMatchId] = useState(id || matches[0]?.id || '');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const match = getMatch(matchId || id);
  const hasOwner = Boolean(tournament.ownerEmail);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    const m = getMatch(matchId);
    try {
      if (!m) return;
      if (pin.trim() !== m.scorerPin) { setErr(t('wrongPin')); return; }
      if (hasOwner && !canWrite) await signIn(email, password);
      sessionStorage.setItem(`scorer:${slug}:${m.id}`, '1');
      nav(withTournamentPath(m.status === 'upcoming' ? `/score/${m.id}/setup` : `/score/${m.id}/console`, slug));
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    }
    setBusy(false);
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
          <input inputMode="numeric" value={pin} onChange={e => setPin(e.target.value)} placeholder="1234" maxLength={8} />
        </div>
        {hasOwner && !canWrite && (
          <div className="stack" style={{ gap: 10 }}>
            <div className="tiny muted">{t('ownerLoginHint')}</div>
            <div className="field"><label>{t('email')}</label><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></div>
            <div className="field"><label>{t('password')}</label><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></div>
          </div>
        )}
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? '...' : t('continue')}</button>
      </form>
    </div>
  );
}
