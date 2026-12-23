import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { friendlyAuthError, useAuth } from '../lib/auth';
import { listOwnedTournaments, useStore, withTournamentPath } from '../lib/store';
import type { OwnedTournament } from '../lib/store';
import { hasFirebase } from '../lib/firebase';
import { makePin, slugify } from '../lib/id';
import { Icon } from '../components/Icon';

function localNow() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad((Math.floor(d.getMinutes() / 15) + 1) * 15 % 60)}`;
}

function toIso(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

type Mode = 'single' | 'existing';

export function CreateMatch() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { teams, tournament, slug, createStandaloneMatch, addMatchToTournament } = useStore();
  const nav = useNavigate();
  const [mode, setMode] = useState<Mode>('single');
  const [owned, setOwned] = useState<OwnedTournament[]>([]);
  const [loadingOwned, setLoadingOwned] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [title, setTitle] = useState('');
  const [linkSlug, setLinkSlug] = useState('');
  const [teamAName, setTeamAName] = useState('');
  const [teamAShort, setTeamAShort] = useState('');
  const [teamBName, setTeamBName] = useState('');
  const [teamBShort, setTeamBShort] = useState('');
  const [teamAId, setTeamAId] = useState(teams[0]?.id ?? '');
  const [teamBId, setTeamBId] = useState(teams[1]?.id ?? '');
  const [overs, setOvers] = useState(10);
  const [dateTime, setDateTime] = useState(localNow);
  const [venue, setVenue] = useState('Ground 1');
  const [pin, setPin] = useState(makePin);
  const [showPin, setShowPin] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!hasFirebase || !user) return;
    let cancelled = false;
    setLoadingOwned(true);
    void listOwnedTournaments(user).then(list => {
      if (cancelled) return;
      setOwned(list);
      setSelectedSlug(prev => prev && list.some(x => x.slug === prev) ? prev : (list[0]?.slug ?? ''));
    }).catch(() => { if (!cancelled) setOwned([]); }).finally(() => { if (!cancelled) setLoadingOwned(false); });
    return () => { cancelled = true; };
  }, [user]);

  const chosen = owned.find(x => x.slug === selectedSlug);
  const availableTeams = mode === 'existing' ? (chosen?.teams ?? []) : [];
  const currentOvers = mode === 'existing' ? (chosen?.oversPerMatch ?? overs) : (hasFirebase ? overs : tournament.oversPerMatch);

  function pickTournament(nextSlug: string) {
    setSelectedSlug(nextSlug);
    const next = owned.find(x => x.slug === nextSlug);
    setTeamAId(next?.teams[0]?.id ?? '');
    setTeamBId(next?.teams[1]?.id ?? '');
    if (next) setOvers(next.oversPerMatch);
    setErr('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const input = {
        teamAId: mode === 'existing' ? teamAId : undefined,
        teamBId: mode === 'existing' ? teamBId : undefined,
        teamAName, teamAShortName: teamAShort, teamBName, teamBShortName: teamBShort,
        oversLimit: Math.max(1, Math.floor(Number(currentOvers)) || 10),
        scheduledAt: toIso(dateTime),
        venue: venue.trim() || 'Ground 1',
        scorerPin: pin.trim(),
      };
      if (!input.scorerPin) throw new Error('Enter a scorer PIN.');
      let result: { slug: string; matchId: string };
      if (mode === 'existing') {
        if (!chosen) throw new Error(t('chooseTournament'));
        result = await addMatchToTournament(chosen.slug, input);
      } else if (hasFirebase) {
        if (teamAName.trim().length < 2 || teamBName.trim().length < 2) throw new Error('Enter both team names.');
        if (teamAName.trim().toLowerCase() === teamBName.trim().toLowerCase()) throw new Error('Choose two different team names.');
        const cleanTitle = title.trim() || `${teamAName.trim()} vs ${teamBName.trim()}`;
        const rawSlug = linkSlug.trim() || cleanTitle;
        if (!/[a-z0-9]/i.test(rawSlug)) throw new Error('Choose a link name with letters or numbers.');
        result = await createStandaloneMatch(cleanTitle, rawSlug, input);
      } else {
        if (teams.length < 2) throw new Error(t('needTwoTeams'));
        result = await addMatchToTournament(slug, { ...input, teamAId, teamBId });
      }
      sessionStorage.setItem(`admin:${result.slug}`, '1');
      nav(withTournamentPath('/admin/dashboard', result.slug));
    } catch (error) {
      setErr(friendlyAuthError(error));
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ maxWidth: 560, margin: '0 auto' }}>
      <div>
        <div className="eyebrow">{t('createMatch')}</div>
        <h1 className="page-title">{t('createMatch')}</h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>{t('createMatchHint')}</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        {user && (
          <div className="notice success small between">
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('signedInAs')}: <strong>{user.email}</strong></span>
          </div>
        )}
        {hasFirebase && (
          <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button type="button" className={mode === 'single' ? 'active' : ''} onClick={() => { setMode('single'); setErr(''); }}>{t('standaloneMatch')}</button>
            <button type="button" className={mode === 'existing' ? 'active' : ''} onClick={() => { setMode('existing'); setErr(''); }}>{t('addToTournament')}</button>
          </div>
        )}

        {mode === 'existing' ? (
          loadingOwned ? <div className="small muted">{t('syncing')}</div> : owned.length === 0 ? (
            <div className="stack">
              <div className="notice small">{t('noOwnedTournaments')}</div>
              <Link className="btn btn-primary btn-block" to="/new"><Icon name="plus" size={16} /> {t('createTournament')}</Link>
            </div>
          ) : (
            <>
              <div className="field">
                <label>{t('chooseTournament')}</label>
                <select value={selectedSlug} onChange={e => pickTournament(e.target.value)}>
                  {owned.map(x => <option key={x.slug} value={x.slug}>{x.name}</option>)}
                </select>
              </div>
              {chosen && chosen.teams.length < 2 && (
                <div className="notice small">
                  {t('needTwoTeams')}{' '}
                  <Link to={withTournamentPath('/admin/setup', chosen.slug)} style={{ textDecoration: 'underline' }}>{t('setupTournament')}</Link>
                </div>
              )}
              <div className="grid2 form-grid">
                <div className="field">
                  <label>{t('teamA')}</label>
                  <select value={teamAId} onChange={e => setTeamAId(e.target.value)} required>
                    <option value="">{t('chooseTeam')}</option>
                    {availableTeams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>{t('teamB')}</label>
                  <select value={teamBId} onChange={e => setTeamBId(e.target.value)} required>
                    <option value="">{t('chooseTeam')}</option>
                    {availableTeams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </div>
              </div>
            </>
          )
        ) : (
          <>
            {hasFirebase && (
              <>
                <div className="field">
                  <label>{t('matchOrEventName')}</label>
                  <input value={title} onChange={e => { setTitle(e.target.value); if (!linkSlug) setLinkSlug(slugify(e.target.value)); }} placeholder="Pongal Final 2026" maxLength={80} />
                </div>
                <div className="field">
                  <label>{t('slugLabel')}</label>
                  <input value={linkSlug} onChange={e => setLinkSlug(e.target.value.toLowerCase().replace(/[^a-z0-9\s-]/g, ''))} placeholder="pongal-final-2026" maxLength={48} />
                  <small className="muted" style={{ wordBreak: 'break-all' }}>{t('slugHint')} → <strong>/t/{slugify(linkSlug || 'your-link')}</strong></small>
                </div>
              </>
            )}
            {hasFirebase ? (
              <div className="grid2 form-grid">
                <div className="field">
                  <label>{t('teamA')}</label>
                  <input value={teamAName} onChange={e => { setTeamAName(e.target.value); if (!teamAShort) setTeamAShort(e.target.value.slice(0, 3).toUpperCase()); }} placeholder="Team A" maxLength={60} required />
                </div>
                <div className="field">
                  <label>{t('teamB')}</label>
                  <input value={teamBName} onChange={e => { setTeamBName(e.target.value); if (!teamBShort) setTeamBShort(e.target.value.slice(0, 3).toUpperCase()); }} placeholder="Team B" maxLength={60} required />
                </div>
              </div>
            ) : (
              <div className="grid2 form-grid">
                <div className="field">
                  <label>{t('teamA')}</label>
                  <select value={teamAId} onChange={e => setTeamAId(e.target.value)} required>
                    <option value="">{t('chooseTeam')}</option>
                    {teams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>{t('teamB')}</label>
                  <select value={teamBId} onChange={e => setTeamBId(e.target.value)} required>
                    <option value="">{t('chooseTeam')}</option>
                    {teams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </div>
              </div>
            )}
          </>
        )}

        <div className="grid3 form-grid">
          <div className="field">
            <label>{t('defaultOvers')}</label>
            <input type="number" min={1} max={50} value={currentOvers} onChange={e => setOvers(Number(e.target.value))} />
          </div>
          <div className="field" style={{ gridColumn: 'span 2' }}>
            <label>{t('dateTime')}</label>
            <input type="datetime-local" value={dateTime} onChange={e => setDateTime(e.target.value)} required />
          </div>
        </div>
        <div className="field">
          <label>{t('venue')}</label>
          <input value={venue} onChange={e => setVenue(e.target.value)} placeholder="Ground 1" maxLength={80} />
        </div>
        <div className="field">
          <label>{t('scorerPin')}</label>
          <div className="row">
            <input style={{ flex: 1 }} type={showPin ? 'text' : 'password'} inputMode="numeric" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} maxLength={8} autoComplete="off" required />
            <button type="button" className="btn small" onClick={() => setShowPin(v => !v)}>{showPin ? '🙈' : '👁'}</button>
            <button type="button" className="btn small" onClick={() => setPin(makePin())}>{t('regeneratePin')}</button>
          </div>
          <small className="muted">{t('pinHiddenHint')}</small>
        </div>
        {err && <div className="notice error">{err}</div>}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy || (mode === 'existing' && (!chosen || chosen.teams.length < 2))}>
          <Icon name="plus" size={17} /> {busy ? '...' : t('createMatch')}
        </button>
        <Link to="/" className="tiny muted" style={{ textAlign: 'center' }}>← {t('home')}</Link>
      </form>
    </div>
  );
}
