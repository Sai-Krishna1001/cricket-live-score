import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useStore, withTournamentPath } from '../lib/store';
import { slugify, uid } from '../lib/id';
import { StatusPill, formatTime, shareWhatsApp } from '../components/ScoreBits';
import type { Match, Player, Team, Tournament } from '../lib/types';

type Step = 0 | 1 | 2 | 3;

type SetupDraft = {
  tournament: Tournament;
  teams: Team[];
  players: Player[];
  matches: Match[];
  defaultPin: string;
  defaultVenue: string;
};

const COLORS = ['#1F7A4A', '#F4A300', '#2E6FB3', '#D83A3A', '#7C3AED', '#0F766E'];

function toLocalInput(iso: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function shift(iso: string, minutes: number) {
  const d = new Date(iso);
  return new Date(d.getTime() + minutes * 60000).toISOString();
}

function roundRobin(ids: string[], count: number): Array<[string, string]> {
  if (ids.length < 2 || count < 1) return [];
  const base: Array<[string, string]> = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) base.push([ids[i], ids[j]]);
  }
  const out: Array<[string, string]> = [];
  for (let k = 0; k < count; k++) {
    const [a, b] = base[k % base.length];
    const reverse = Math.floor(k / base.length) % 2 === 1;
    out.push(reverse ? [b, a] : [a, b]);
  }
  return out;
}

export function AdminSetup() {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const store = useStore();
  const { slug } = store;
  const authed = sessionStorage.getItem(`admin:${slug}`) === '1';
  const [step, setStep] = useState<Step>(0);
  const [initialized, setInitialized] = useState(false);
  const [draft, setDraft] = useState<SetupDraft>({
    tournament: { ...store.tournament },
    teams: store.teams.map(x => ({ ...x })),
    players: store.players.map(x => ({ ...x })),
    matches: store.matches.map(x => ({ ...x })),
    defaultPin: store.matches[0]?.scorerPin || '1234',
    defaultVenue: store.matches[0]?.venue || 'Ground 1',
  });
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamShort, setNewTeamShort] = useState('');
  const [bulkTeamId, setBulkTeamId] = useState(store.teams[0]?.id || '');
  const [bulkNames, setBulkNames] = useState('');
  const [matchCount, setMatchCount] = useState(store.matches.length || 4);
  const [firstTime, setFirstTime] = useState(toLocalInput(store.matches[0]?.scheduledAt || ''));
  const [gap, setGap] = useState(45);
  const [flash, setFlash] = useState<{ text: string; ok: boolean } | null>(null);
  const [saved, setSaved] = useState(false);

  // Wait for Firebase data before seeding the editable draft.
  useEffect(() => {
    if (!store.ready || initialized) return;
    setDraft({
      tournament: { ...store.tournament },
      teams: store.teams.map(x => ({ ...x })),
      players: store.players.map(x => ({ ...x })),
      matches: store.matches.map(x => ({ ...x })),
      defaultPin: store.matches[0]?.scorerPin || '1234',
      defaultVenue: store.matches[0]?.venue || 'Ground 1',
    });
    setBulkTeamId(store.teams[0]?.id || '');
    setMatchCount(store.matches.length || 4);
    setFirstTime(toLocalInput(store.matches[0]?.scheduledAt || new Date().toISOString()));
    setInitialized(true);
  }, [store.ready, initialized, store.tournament, store.teams, store.players, store.matches]);

  if (!store.canWrite) {
    return <div className="card stack"><div>{t('readOnlyHint')}</div><Link className="btn btn-primary" to={withTournamentPath('/admin', slug)}>{t('login')}</Link></div>;
  }
  if (!authed) {
    return <div className="card stack"><div>{t('adminOnly')}</div><Link className="btn btn-primary" to={withTournamentPath('/admin', slug)}>{t('login')}</Link></div>;
  }

  const steps = [t('stepDetails'), t('stepTeams'), t('stepFixtures'), t('stepReview')];

  function patchTournament(patch: Partial<Tournament>) {
    setDraft(d => ({ ...d, tournament: { ...d.tournament, ...patch } }));
  }

  function patchMatch(id: string, patch: Partial<Match>) {
    setDraft(d => ({ ...d, matches: d.matches.map(m => m.id === id ? { ...m, ...patch } : m) }));
  }

  function addTeam() {
    const name = newTeamName.trim();
    if (!name) return;
    const id = uid('team');
    setDraft(d => ({
      ...d,
      teams: [...d.teams, {
        id,
        name,
        shortName: (newTeamShort.trim() || name.slice(0, 3)).toUpperCase(),
        color: COLORS[d.teams.length % COLORS.length],
      }],
    }));
    setBulkTeamId(id);
    setNewTeamName('');
    setNewTeamShort('');
    setFlash(null);
  }

  function removeTeam(id: string) {
    setDraft(d => ({
      ...d,
      teams: d.teams.filter(x => x.id !== id),
      players: d.players.filter(p => p.teamId !== id),
      matches: d.matches.filter(m => m.teamAId !== id && m.teamBId !== id),
    }));
    setBulkTeamId(current => current === id ? '' : current);
  }

  function addPlayers() {
    const teamId = bulkTeamId || draft.teams[0]?.id;
    if (!teamId) return;
    const names = bulkNames.split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
    const seen = new Set(draft.players.filter(p => p.teamId === teamId).map(p => p.name.toLowerCase()));
    const added: Player[] = [];
    for (const name of names) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      added.push({ id: uid('p'), teamId, name });
    }
    if (added.length) setDraft(d => ({ ...d, players: [...d.players, ...added] }));
    setBulkNames('');
    setFlash({ text: `${added.length} ${t('playersAdded')}`, ok: true });
  }

  function generateFixtures() {
    if (draft.matches.length > 0 && !window.confirm(t('regenerateConfirm'))) return;
    const count = Math.max(1, Math.min(100, Math.floor(matchCount) || 1));
    const start = fromLocalInput(firstTime);
    const gapMinutes = Math.max(5, Math.floor(gap) || 45);
    const generated: Match[] = roundRobin(draft.teams.map(x => x.id), count).map(([a, b], i) => ({
      id: uid('m'),
      matchNumber: i + 1,
      teamAId: a,
      teamBId: b,
      oversLimit: draft.tournament.oversPerMatch,
      scheduledAt: shift(start, i * gapMinutes),
      status: 'upcoming',
      scorerPin: draft.defaultPin,
      venue: draft.defaultVenue,
    }));
    setDraft(d => ({ ...d, matches: generated }));
    setFlash({ text: `${generated.length} ${t('matchesCreated')}`, ok: true });
  }

  function addMatch() {
    const last = draft.matches[draft.matches.length - 1];
    const start = last ? shift(last.scheduledAt, Math.max(5, Math.floor(gap) || 45)) : fromLocalInput(firstTime);
    const next: Match = {
      id: uid('m'),
      matchNumber: draft.matches.length + 1,
      teamAId: draft.teams[0]?.id || '',
      teamBId: draft.teams[1]?.id || '',
      oversLimit: draft.tournament.oversPerMatch,
      scheduledAt: start,
      status: 'upcoming',
      scorerPin: draft.defaultPin,
      venue: draft.defaultVenue,
    };
    setDraft(d => ({ ...d, matches: [...d.matches, next] }));
    setMatchCount(draft.matches.length + 1);
  }

  function stepError(s: Step): string {
    if (s === 1) {
      if (draft.teams.length < 2) return t('needTeams');
      if (draft.teams.some(x => draft.players.filter(p => p.teamId === x.id).length < 2)) return t('needPlayers');
    }
    if (s === 2) {
      if (draft.matches.length === 0) return t('needMatches');
      if (draft.matches.some(m => !m.teamAId || !m.teamBId || m.teamAId === m.teamBId)) return t('invalidFixture');
    }
    return '';
  }

  function goNext() {
    const err = stepError(step);
    if (err) { setFlash({ text: err, ok: false }); return; }
    setFlash(null);
    setStep(s => Math.min(3, s + 1) as Step);
  }

  async function save() {
    const err = stepError(1) || stepError(2);
    if (err) { setFlash({ text: err, ok: false }); setStep(stepError(1) ? 1 : 2); return; }
    const liveConflict = draft.matches.some(m => {
      if (m.status !== 'live' && m.status !== 'innings_break') return false;
      const prev = store.matches.find(x => x.id === m.id);
      return prev && (prev.teamAId !== m.teamAId || prev.teamBId !== m.teamBId || prev.oversLimit !== m.oversLimit);
    });
    if (liveConflict) { setFlash({ text: 'A live match cannot change teams or overs while scoring. Finish the match first.', ok: false }); return; }
    const nextSlug = slugify(draft.tournament.slug || draft.tournament.nameEn || slug);
    try {
      const savedSlug = await store.applySetup({
        tournament: { ...draft.tournament, slug: nextSlug, oversPerMatch: Math.max(1, Math.floor(draft.tournament.oversPerMatch) || 10) },
        teams: draft.teams,
        players: draft.players,
        matches: draft.matches.map((m, i) => ({ ...m, matchNumber: i + 1 })),
      });
      setSaved(true);
      setFlash({ text: t('setupSaved'), ok: true });
      if (savedSlug !== slug) nav(withTournamentPath('/admin/dashboard', savedSlug));
    } catch (e) {
      setFlash({ text: e instanceof Error ? e.message : String(e), ok: false });
    }
  }

  const teamName = (id?: string) => draft.teams.find(x => x.id === id)?.name || '—';

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="between">
        <div>
          <h1 className="page-title">{t('setupTournament')}</h1>
          <div className="muted small">{t('setupWizardHint')}</div>
        </div>
        <Link className="btn" to={withTournamentPath("/admin/dashboard", slug)}>{t('back')}</Link>
      </div>

      <div className="toolbar">
        {steps.map((label, i) => (
          <button key={label} className={`btn small ${i === step ? 'btn-primary' : ''}`} onClick={() => { setFlash(null); setStep(i as Step); }}>{label}</button>
        ))}
      </div>

      {flash && <div className={`notice ${flash.ok ? 'success' : 'error'}`}>{flash.text}</div>}

      {step === 0 && (
        <form className="card stack" onSubmit={e => { e.preventDefault(); goNext(); }}>
          <div className="grid2 form-grid">
            <div className="field"><label>{t('tournamentName')}</label><input value={draft.tournament.nameEn} onChange={e => patchTournament({ nameEn: e.target.value })} /></div>
            <div className="field"><label>{t('tournamentNameTe')}</label><input value={draft.tournament.nameTe} onChange={e => patchTournament({ nameTe: e.target.value })} /></div>
            <div className="field"><label>{t('village')}</label><input value={draft.tournament.village} onChange={e => patchTournament({ village: e.target.value })} /></div>
            <div className="field"><label>{t('defaultOvers')}</label><input type="number" min={1} max={50} value={draft.tournament.oversPerMatch} onChange={e => patchTournament({ oversPerMatch: Number(e.target.value) })} /></div>
            <div className="field"><label>{t('startDate')}</label><input type="date" value={draft.tournament.startDate} onChange={e => patchTournament({ startDate: e.target.value })} /></div>
            <div className="field"><label>{t('endDate')}</label><input type="date" value={draft.tournament.endDate} onChange={e => patchTournament({ endDate: e.target.value })} /></div>
            <div className="field"><label>{t('venue')}</label><input value={draft.defaultVenue} onChange={e => setDraft(d => ({ ...d, defaultVenue: e.target.value }))} /></div>
            <div className="field"><label>{t('scorerPin')}</label><input value={draft.defaultPin} onChange={e => setDraft(d => ({ ...d, defaultPin: e.target.value }))} /></div>
            <div className="field"><label>{t('adminPinLabel')}</label><input inputMode="numeric" value={draft.tournament.adminPin || ''} onChange={e => patchTournament({ adminPin: e.target.value })} /></div>
            <div className="field"><label>{t('slugLabel')}</label><input value={draft.tournament.slug || ''} onChange={e => patchTournament({ slug: slugify(e.target.value) })} /></div>
          </div>
          <h2 className="section-title" style={{ margin: '6px 0 0' }}>{t('pointsSettings')}</h2>
          <div className="grid3 form-grid">
            <div className="field"><label>{t('pointsWin')}</label><input type="number" value={draft.tournament.pointsWin} onChange={e => patchTournament({ pointsWin: Number(e.target.value) })} /></div>
            <div className="field"><label>{t('pointsTie')}</label><input type="number" value={draft.tournament.pointsTie} onChange={e => patchTournament({ pointsTie: Number(e.target.value) })} /></div>
            <div className="field"><label>{t('pointsLoss')}</label><input type="number" value={draft.tournament.pointsLoss} onChange={e => patchTournament({ pointsLoss: Number(e.target.value) })} /></div>
          </div>
          <button className="btn btn-primary btn-block" type="submit">{t('nextStep')}</button>
        </form>
      )}

      {step === 1 && (
        <div className="stack">
          <div className="card stack">
            <h2 className="section-title" style={{ margin: 0 }}>{t('teams')}</h2>
            <div className="grid2 form-grid">
              <div className="field"><label>{t('teamName')}</label><input value={newTeamName} onChange={e => setNewTeamName(e.target.value)} placeholder={lang === 'te' ? 'జట్టు పేరు' : 'Lakshmi Warriors'} /></div>
              <div className="field"><label>{t('shortName')}</label><input value={newTeamShort} onChange={e => setNewTeamShort(e.target.value)} placeholder="LW" /></div>
            </div>
            <button className="btn btn-gold" onClick={addTeam}>{t('addTeam')}</button>
            <div className="divider" />
            <div className="field">
              <label>{t('chooseTeam')}</label>
              <select value={bulkTeamId} onChange={e => setBulkTeamId(e.target.value)}>
                <option value="">{t('chooseTeam')}</option>
                {draft.teams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>{t('addPlayers')}</label>
              <textarea rows={4} value={bulkNames} onChange={e => setBulkNames(e.target.value)} placeholder={'Ravi\nKumar\nSiva'} />
            </div>
            <div className="tiny muted">{t('playersHint')}</div>
            <button className="btn btn-primary" onClick={addPlayers}>{t('addPlayers')}</button>
          </div>

          <div className="list">
            {draft.teams.map(team => {
              const roster = draft.players.filter(p => p.teamId === team.id);
              return (
                <div key={team.id} className="card stack" style={{ gap: 8 }}>
                  <div className="between">
                    <div className="row"><span className="pill pill-done">{team.shortName}</span><strong>{team.name}</strong><span className="tiny muted">{roster.length} {t('players')}</span></div>
                    <button className="btn small btn-danger" onClick={() => removeTeam(team.id)}>{t('remove')}</button>
                  </div>
                  <div className="toolbar">
                    {roster.map(p => <button key={p.id} className="btn small" onClick={() => setDraft(d => ({ ...d, players: d.players.filter(x => x.id !== p.id) }))}>{p.name} ×</button>)}
                    {roster.length === 0 && <span className="tiny muted">{t('noPlayers')}</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="between">
            <button className="btn" onClick={() => setStep(0)}>{t('previous')}</button>
            <button className="btn btn-primary" onClick={goNext}>{t('nextStep')}</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="stack">
          <div className="card stack">
            <h2 className="section-title" style={{ margin: 0 }}>{t('fixtures')}</h2>
            <div className="grid3 form-grid">
              <div className="field"><label>{t('numberOfMatches')}</label><input type="number" min={1} max={100} value={matchCount} onChange={e => setMatchCount(Number(e.target.value))} /></div>
              <div className="field"><label>{t('firstMatchTime')}</label><input type="datetime-local" value={firstTime} onChange={e => setFirstTime(e.target.value)} /></div>
              <div className="field"><label>{t('gapMinutes')}</label><input type="number" min={5} step={15} value={gap} onChange={e => setGap(Number(e.target.value))} /></div>
            </div>
            <div className="toolbar">
              <button className="btn btn-gold" onClick={generateFixtures}>{t('generateFixtures')}</button>
              <button className="btn" onClick={addMatch}>{t('create')}</button>
            </div>
            <div className="tiny muted">{t('fixturesHint')}</div>
          </div>

          <div className="list">
            {draft.matches.map((m, i) => (
              <div key={m.id} className="card stack" style={{ gap: 8 }}>
                <div className="between"><strong>{t('match')} {i + 1}</strong><StatusPill status={m.status} /></div>
                <div className="grid2 form-grid">
                  <div className="field">
                    <label>{t('teamA')}</label>
                    <select value={m.teamAId} onChange={e => patchMatch(m.id, { teamAId: e.target.value })}>
                      <option value="">{t('chooseTeam')}</option>
                      {draft.teams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label>{t('teamB')}</label>
                    <select value={m.teamBId} onChange={e => patchMatch(m.id, { teamBId: e.target.value })}>
                      <option value="">{t('chooseTeam')}</option>
                      {draft.teams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </div>
                  <div className="field"><label>{t('dateTime')}</label><input type="datetime-local" value={toLocalInput(m.scheduledAt)} onChange={e => patchMatch(m.id, { scheduledAt: fromLocalInput(e.target.value) })} /></div>
                  <div className="field"><label>{t('defaultOvers')}</label><input type="number" min={1} max={50} value={m.oversLimit} onChange={e => patchMatch(m.id, { oversLimit: Number(e.target.value) })} /></div>
                  <div className="field"><label>{t('scorerPin')}</label><input value={m.scorerPin} onChange={e => patchMatch(m.id, { scorerPin: e.target.value })} /></div>
                  <div className="field"><label>{t('venue')}</label><input value={m.venue} onChange={e => patchMatch(m.id, { venue: e.target.value })} /></div>
                </div>
                <div className="between">
                  <button className="btn small btn-danger" onClick={() => setDraft(d => ({ ...d, matches: d.matches.filter(x => x.id !== m.id) }))}>{t('remove')}</button>
                  <span className="tiny muted">{formatTime(m.scheduledAt)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="between">
            <button className="btn" onClick={() => setStep(1)}>{t('previous')}</button>
            <button className="btn btn-primary" onClick={goNext}>{t('nextStep')}</button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="stack">
          <div className="card stack">
            <h2 className="section-title" style={{ margin: 0 }}>{t('stepReview')}</h2>
            <div className="statline">{lang === 'te' ? draft.tournament.nameTe : draft.tournament.nameEn} • {draft.tournament.village}</div>
            <div className="small muted">{draft.tournament.startDate} — {draft.tournament.endDate} • {draft.tournament.oversPerMatch} {t('overs')} • {draft.teams.length} {t('teams')} • {draft.players.length} {t('players')} • {draft.matches.length} {t('fixtures')}</div>
            <div className="tiny muted">{t('reviewHint')}</div>
          </div>

          <div className="card stack">
            <h2 className="section-title" style={{ margin: 0 }}>{t('teams')} &amp; {t('players')}</h2>
            {draft.teams.map(team => (
              <div key={team.id} className="small">
                <strong>{team.name}</strong> <span className="muted">({team.shortName})</span>: {draft.players.filter(p => p.teamId === team.id).map(p => p.name).join(', ') || '—'}
              </div>
            ))}
          </div>

          <div className="card stack">
            <h2 className="section-title" style={{ margin: 0 }}>{t('fixtures')}</h2>
            {draft.matches.map((m, i) => (
              <div key={m.id} className="between small" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 6 }}>
                <div><strong>{t('match')} {i + 1}:</strong> {teamName(m.teamAId)} {t('vs')} {teamName(m.teamBId)}</div>
                <span className="tiny muted">{formatTime(m.scheduledAt)} • {m.oversLimit} {t('overs')}</span>
              </div>
            ))}
          </div>

          {store.syncState === 'error' && <div className="notice error small">{store.syncError} <button className="btn small" onClick={store.retrySync}>{t('retry')}</button></div>}
          {store.syncState === 'saving' && <div className="notice small">{t('syncing')}</div>}

          <div className="toolbar">
            <button className="btn" onClick={() => setStep(2)}>{t('previous')}</button>
            <button className="btn btn-primary" onClick={() => void save()}>{t('saveSetup')}</button>
            <button className="btn whatsapp" onClick={() => shareWhatsApp(`🏏 ${lang === 'te' ? draft.tournament.nameTe : draft.tournament.nameEn} — live scores: ${window.location.origin}${withTournamentPath('/', slug)}`)}>{t('shareWhatsApp')}</button>
            {saved && <button className="btn btn-gold" onClick={() => nav(withTournamentPath('/admin/dashboard', slug))}>{t('openDashboard')}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
