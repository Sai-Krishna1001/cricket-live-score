import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';
import { StatusPill, formatTime, shareWhatsApp } from '../components/ScoreBits';

export function AdminDashboard() {
  const { t, lang } = useI18n();
  const { tournament, teams, players, matches, getTeam, points, resetDemo } = useStore();
  const authed = sessionStorage.getItem('admin') === '1';
  if (!authed) return <div className="card stack"><div>{t('adminOnly')}</div><Link className="btn btn-primary" to="/admin">{t('login')}</Link></div>;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="between">
        <div>
          <h1 className="page-title">{t('admin')} {t('dashboard')}</h1>
          <div className="muted">{lang === 'te' ? tournament.nameTe : tournament.nameEn}</div>
        </div>
        <div className="toolbar">
          <Link className="btn btn-primary" to="/admin/setup">{t('editSetup')}</Link>
          <button className="btn" onClick={() => { if (window.confirm('Reset all tournament data to demo?')) { resetDemo(); location.reload(); } }}>Reset demo data</button>
        </div>
      </div>

      <section className="card stack">
        <div className="between"><h2 className="section-title" style={{ margin: 0 }}>{t('teams')}</h2></div>
        <div className="list">
          {teams.map(team => (
            <div key={team.id} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
              <div><strong>{team.shortName}</strong> <span className="muted">{team.name}</span></div>
              <span className="tiny muted">{players.filter(p => p.teamId === team.id).length} {t('players')}</span>
            </div>
          ))}
        </div>
        <div className="tiny muted">{teams.length} {t('teams')} • {players.length} {t('players')} • <Link to="/admin/setup" style={{ textDecoration: 'underline' }}>{t('editSetup')}</Link></div>
      </section>

      <section className="card stack">
        <div className="between">
          <h2 className="section-title" style={{ margin: 0 }}>{t('fixtures')}</h2>
          <button className="btn whatsapp small" onClick={() => shareWhatsApp(`Follow ${tournament.nameEn} live scores: ${window.location.origin}/`)}>{t('share')}</button>
        </div>
        <div className="list">
          {matches.map(m => (
            <div key={m.id} className="card" style={{ padding: 12 }}>
              <div className="between">
                <div>
                  <div className="tiny muted">{t('match')} {m.matchNumber} • {formatTime(m.scheduledAt)}</div>
                  <div style={{ fontWeight: 800 }}>{getTeam(m.teamAId)?.name} {t('vs')} {getTeam(m.teamBId)?.name}</div>
                  <div className="tiny muted">{m.oversLimit} {t('overs')} • PIN: {m.scorerPin}</div>
                </div>
                <StatusPill status={m.status} />
              </div>
              <div className="toolbar" style={{ marginTop: 10 }}>
                <Link className="btn small" to={`/score/${m.id}`}>{t('scorer')}</Link>
                <Link className="btn small" to={`/m/${m.id}`}>{t('watchLive')}</Link>
              </div>
            </div>
          ))}
        </div>
      </section>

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
                  <td style={{ fontWeight: 700 }}>{getTeam(r.teamId)?.name}</td>
                  <td className="num">{r.played}</td><td className="num">{r.won}</td><td className="num">{r.lost}</td>
                  <td className="num">{r.nrr > 0 ? '+' : ''}{r.nrr.toFixed(3)}</td><td className="num" style={{ fontWeight: 800 }}>{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>{t('manualCorrection')}</h2>
        <div className="small muted">Emergency score corrections and Firestore-backed audit log will be added in the production data integration step.</div>
      </section>
    </div>
  );
}
