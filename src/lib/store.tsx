import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection, doc, getDoc, getDocs, increment, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where, writeBatch,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { useLocation } from 'react-router-dom';
import { matches as seedMatches, matchStates as seedStates, players as seedPlayers, teams as seedTeams, tournament as seedTournament } from '../data/seed';
import type { Match, MatchState, Player, PointsRow, Team, Tournament } from './types';
import { statesFromMeta } from './metaState';
import type { MatchSummary, MetaDoc } from './metaState';
import { app, db, hasFirebase } from './firebase';
import { calcPoints } from './cricket';
import { emptyMatchState } from './scoring';
import { makePin, slugify, uid } from './id';
import { friendlyAuthError, useAuth } from './auth';
import { feedFromDb, isCompletedStatus, isLiveStatus } from './feed';
import type { FeedDoc } from './feed';

export type DB = {
  tournament: Tournament;
  teams: Team[];
  players: Player[];
  matches: Match[];
  states: Record<string, MatchState>;
  points: PointsRow[];
};

export type { MatchSummary, MetaDoc };

export type NewMatchInput = {
  teamAId?: string;
  teamBId?: string;
  teamAName?: string;
  teamAShortName?: string;
  teamBName?: string;
  teamBShortName?: string;
  oversLimit: number;
  scheduledAt: string;
  venue: string;
  scorerPin: string;
};

export type OwnedTournament = {
  slug: string;
  name: string;
  teams: Team[];
  oversPerMatch: number;
};

export type OwnedEvent = {
  slug: string;
  name: string;
  nameTe: string;
  kind: 'tournament' | 'match';
  village: string;
  matches: number;
  live: number;
  upcoming: number;
  completed: number;
};

type PendingWrite = {
  meta: MetaDoc;
  feed: FeedDoc;
  statesToSet: Record<string, MatchState>;
  statesToDelete: string[];
};

const KEY = 'pcl_db_v1';
const WRITE_THROTTLE_MS = 2500; // Scales to large audiences: at most one public score update per 2.5s.
export const DEMO_OWNER_EMAIL = 'ksai58247@gmail.com';

function safeText(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

export function normalizeDb(input: Partial<DB> | null | undefined): DB {
  const t = input?.tournament ?? seedTournament;
  const tournament: Tournament = {
    id: safeText(t.id, uid('t')),
    slug: slugify(safeText(t.slug || t.id || t.nameEn, 'default')),
    nameEn: safeText(t.nameEn, 'Cricket Tournament'),
    nameTe: safeText(t.nameTe, safeText(t.nameEn, 'Cricket Tournament')),
    village: safeText(t.village, ''),
    startDate: safeText(t.startDate, new Date().toISOString().slice(0, 10)),
    endDate: safeText(t.endDate, new Date().toISOString().slice(0, 10)),
    oversPerMatch: Math.max(1, Number(t.oversPerMatch) || 10),
    pointsWin: Number.isFinite(t.pointsWin) ? Number(t.pointsWin) : 2,
    pointsTie: Number.isFinite(t.pointsTie) ? Number(t.pointsTie) : 1,
    pointsLoss: Number.isFinite(t.pointsLoss) ? Number(t.pointsLoss) : 0,
    adminPin: safeText(t.adminPin, '9999'),
    kind: t.kind === 'match' ? 'match' : 'tournament',
    ownerUid: typeof t.ownerUid === 'string' && t.ownerUid ? t.ownerUid : undefined,
    ownerEmail: typeof t.ownerEmail === 'string' && t.ownerEmail ? t.ownerEmail : undefined,
    createdAt: safeText(t.createdAt, new Date().toISOString()),
  };
  const teams = Array.isArray(input?.teams) ? input!.teams.filter(Boolean) : [];
  const players = Array.isArray(input?.players) ? input!.players.filter(Boolean) : [];
  const matches = Array.isArray(input?.matches) ? [...input!.matches].sort((a, b) => (a.scheduledAt || '').localeCompare(b.scheduledAt || '')) : [];
  const states = input?.states && typeof input.states === 'object' ? input.states : {};
  const base = { tournament, teams, players, matches, states };
  return { ...base, points: calcPoints(base.matches, base.states, base.teams, base.tournament) };
}

function seedDb(): DB {
  return normalizeDb({ tournament: { ...seedTournament, slug: 'default', adminPin: '9999' }, teams: seedTeams, players: seedPlayers, matches: seedMatches, states: seedStates });
}

export function createFreshDb(name = 'New Tournament'): DB {
  const id = uid('t');
  const tournament: Tournament = {
    id,
    slug: slugify(name),
    nameEn: name,
    nameTe: name,
    village: '',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    oversPerMatch: 6,
    pointsWin: 2,
    pointsTie: 1,
    pointsLoss: 0,
    adminPin: makePin(),
    createdAt: new Date().toISOString(),
  };
  return normalizeDb({ tournament, teams: [], players: [], matches: [], states: {} });
}

function loadLocal(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalizeDb(JSON.parse(raw) as DB);
  } catch { /* ignore */ }
  return seedDb();
}

function saveLocal(dbData: DB) { localStorage.setItem(KEY, JSON.stringify(dbData)); }

export function getTournamentSlug() {
  const parts = window.location.pathname.split('/').filter(Boolean);
  if (parts[0] === 't' && parts[1]) return slugify(parts[1]);
  const q = new URLSearchParams(window.location.search).get('t');
  return q ? slugify(q) : 'default';
}

export function withTournamentPath(path: string, slug?: string) {
  const s = slugify(slug || getTournamentSlug());
  if (s === 'default') return path;
  return `/t/${encodeURIComponent(s)}${path === '/' ? '' : path}`;
}

function ownsTournamentDoc(t: Tournament, u: Pick<User, 'uid' | 'email'> | null | undefined) {
  if (!u) return false;
  if (t.ownerUid) return t.ownerUid === u.uid;
  if (t.ownerEmail) return t.ownerEmail.toLowerCase() === (u.email ?? '').toLowerCase();
  return (u.email ?? '').toLowerCase() === DEMO_OWNER_EMAIL;
}

/** Documents owned by this Auth account (never other accounts' events). */
async function listOwnerDocs(u: Pick<User, 'uid' | 'email'> | null | undefined): Promise<{ id: string; data: MetaDoc }[]> {
  if (!hasFirebase || !db || !u) return [];
  const col = collection(db, 'tournaments');
  const [byUid, byEmail, demo] = await Promise.all([
    getDocs(query(col, where('tournament.ownerUid', '==', u.uid))),
    u.email ? getDocs(query(col, where('tournament.ownerEmail', '==', u.email.toLowerCase()))) : Promise.resolve(null),
    u.email?.toLowerCase() === DEMO_OWNER_EMAIL ? getDoc(doc(db, 'tournaments', 'default')) : Promise.resolve(null),
  ]);
  const found = new Map<string, MetaDoc>();
  byUid.forEach(s => found.set(s.id, s.data() as MetaDoc));
  byEmail?.forEach(s => found.set(s.id, s.data() as MetaDoc));
  if (demo?.exists()) found.set('default', demo.data() as MetaDoc);
  return [...found.entries()].map(([id, data]) => ({ id, data }));
}

/** Tournaments the signed-in account is allowed to manage (for Create match). */
export async function listOwnedTournaments(u: Pick<User, 'uid' | 'email'> | null | undefined): Promise<OwnedTournament[]> {
  return (await listOwnerDocs(u)).map(({ id, data }) => ({
    slug: id,
    name: data.tournament?.nameEn || id,
    teams: data.teams ?? [],
    oversPerMatch: data.tournament?.oversPerMatch ?? 10,
  })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Every tournament and individual match created by this account, with live/upcoming/completed counts. */
export async function listMyEvents(u: Pick<User, 'uid' | 'email'> | null | undefined): Promise<OwnedEvent[]> {
  return (await listOwnerDocs(u)).map(({ id, data }): OwnedEvent => {
    const ms = data.matches ?? [];
    return {
      slug: id,
      name: data.tournament?.nameEn || id,
      nameTe: data.tournament?.nameTe || data.tournament?.nameEn || id,
      kind: data.tournament?.kind === 'match' ? 'match' : 'tournament',
      village: data.tournament?.village || '',
      matches: ms.length,
      live: ms.filter(m => isLiveStatus(m.status)).length,
      upcoming: ms.filter(m => m.status === 'upcoming').length,
      completed: ms.filter(m => isCompletedStatus(m.status)).length,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

function toMeta(dbData: DB): MetaDoc {
  const liveMatch = dbData.matches.find(m => m.status === 'live' || m.status === 'innings_break');
  const results: Record<string, MatchSummary> = {};
  for (const m of dbData.matches) {
    const s = dbData.states[m.id];
    if (s && m.id !== liveMatch?.id) {
      results[m.id] = {
        battingTeamId: s.battingTeamId, score: s.score, wickets: s.wickets,
        overs: s.oversCompleted, balls: s.ballsInOver, target: s.target,
        innings: s.innings, firstInningsScore: s.firstInningsScore, result: s.result, revision: s.revision,
        resultTextEn: s.resultTextEn, resultTextTe: s.resultTextTe,
      };
    }
  }
  return {
    tournament: dbData.tournament,
    teams: dbData.teams,
    players: dbData.players,
    matches: dbData.matches,
    points: dbData.points,
    results,
    live: liveMatch && dbData.states[liveMatch.id] ? { matchId: liveMatch.id, state: dbData.states[liveMatch.id] } : null,
  };
}

function combineDb(meta: MetaDoc | null, states: Record<string, MatchState>): DB {
  const fromMeta = statesFromMeta(meta);
  const merged: Record<string, MatchState> = { ...fromMeta };
  for (const [id, detailed] of Object.entries(states)) {
    // Detailed states/{matchId} are authoritative; fill only missing keys from the
    // throttled meta summary so partial/legacy docs never lose batter or bowler names.
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(detailed ?? {})) if (v !== undefined) clean[k] = v;
    merged[id] = { ...(fromMeta[id] ?? {}), ...clean } as MatchState;
  }
  const teams = meta?.teams ?? [];
  const players = meta?.players ?? [];
  const matches = meta?.matches ?? [];
  const tournament = meta?.tournament ?? seedTournament;
  const base = normalizeDb({ tournament, teams, players, matches, states: merged });
  return meta?.points && meta.points.length ? { ...base, points: meta.points } : base;
}

type Store = DB & {
  mode: 'local' | 'firebase';
  ready: boolean;
  syncState: 'ok' | 'saving' | 'error';
  syncError: string;
  slug: string;
  retrySync: () => void;
  getTeam: (id?: string) => Team | undefined;
  getMatch: (id?: string) => Match | undefined;
  getState: (id?: string) => MatchState | undefined;
  setState: (id: string, next: MatchState) => void;
  /** Additive commentary update on one ball event; never alters scoring or lastUpdatedAt. */
  patchBallCommentary: (matchId: string, ballId: string, text: string, ai?: boolean) => void;
  setMatch: (id: string, patch: Partial<Match>) => void;
  updateMatchAndState: (id: string, patch: Partial<Match>, state: MatchState, addedPlayers?: Player[]) => void;
  upsertTeam: (team: Team) => void;
  deleteTeam: (id: string) => void;
  upsertPlayer: (player: Player) => void;
  deletePlayer: (id: string) => void;
  upsertMatch: (match: Match) => void;
  deleteMatch: (id: string) => void;
  setTournament: (patch: Partial<Tournament>) => void;
  applySetup: (setup: { tournament: Tournament; teams: Team[]; players: Player[]; matches: Match[] }) => Promise<string>;
  resetDemo: () => void;
  createTournament: (name: string, preferredSlug?: string) => Promise<string>;
  /** Create a one-match tournament with its own shareable link, owned by the signed-in account. */
  createStandaloneMatch: (title: string, preferredSlug: string, input: NewMatchInput) => Promise<{ slug: string; matchId: string }>;
  /** Add a fixture to an existing tournament owned by the signed-in account. */
  addMatchToTournament: (targetSlug: string, input: NewMatchInput) => Promise<{ slug: string; matchId: string }>;
  /** True for the tournament owner/admin (full management including scorer invitations). */
  isAdmin: boolean;
  /** True for an admin-invited scorer signed in with their own account. */
  invitedScorer: boolean;
  userEmail: string;
  canWrite: boolean;
  analytics: { views: number; popular: Record<string, number> } | null;
  recordView: (matchId?: string) => void;
  ensureTournament: (name?: string) => Promise<string>;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { user } = useAuth();
  const slug = getTournamentSlug();
  const [docId, setDocId] = useState(slug);
  const [meta, setMeta] = useState<MetaDoc | null>(null);
  const [states, setStates] = useState<Record<string, MatchState>>({});
  const [dbState, setDbState] = useState<DB>(() => hasFirebase ? seedDb() : loadLocal());
  // Lets async commentary updates build on the latest state instead of a stale render closure.
  const dbRef = useRef(dbState);
  const [ready, setReady] = useState(!hasFirebase);
  const [syncState, setSyncState] = useState<'ok' | 'saving' | 'error'>(hasFirebase ? 'saving' : 'ok');
  const [syncError, setSyncError] = useState('');
  const [analytics, setAnalytics] = useState<{ views: number; popular: Record<string, number> } | null>(null);
  const [flushTick, setFlushTick] = useState(0);

  const pendingRef = useRef<PendingWrite | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastSentRef = useRef<Record<string, string>>({});
  const docIdRef = useRef(docId);
  useEffect(() => { docIdRef.current = docId; }, [docId]);

  // Determine which state docs this page needs. Home only listens to the small meta doc.
  const path = location.pathname.replace(/^\/t\/[^/]+/, '') || '/';
  const matchPageId = /^\/m\/([^/]+)/.exec(path)?.[1];
  const consolePageId = /^\/score\/([^/]+)/.exec(path)?.[1];
  const needsAllStates = /^\/admin/.test(path) || /^\/score\//.test(path);
  const needsStates = Boolean(matchPageId || consolePageId || needsAllStates);

  const activeUser = user ?? (app ? getAuth(app).currentUser : null);
  const userEmail = activeUser?.email?.toLowerCase() ?? '';
  const isAdmin = !hasFirebase || !db || Boolean(dbState.tournament.ownerUid
    ? activeUser && (activeUser.uid === dbState.tournament.ownerUid
      || (dbState.tournament.ownerEmail && userEmail === dbState.tournament.ownerEmail.toLowerCase()))
    : userEmail === DEMO_OWNER_EMAIL);
  const [inviteSnapshot, setInviteSnapshot] = useState(false);
  const invitedScorer = hasFirebase && db && docId && userEmail && !isAdmin ? inviteSnapshot : false;
  const canWrite = isAdmin || invitedScorer;

  // Live scorer invitation check: revocation takes effect immediately.
  useEffect(() => {
    if (!hasFirebase || !db || !docId || !userEmail || isAdmin) return;
    return onSnapshot(doc(db, 'tournaments', docId, 'scorerInvites', userEmail), (s) => {
      setInviteSnapshot(s.exists() && s.data().active === true);
    }, () => setInviteSnapshot(false));
  }, [docId, userEmail, isAdmin]);

  const flush = useCallback(async (force = false) => {
    if (!hasFirebase || !db) return;
    const pending = pendingRef.current;
    if (!pending) return;
    if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    const id = docIdRef.current;
    const batch = writeBatch(db);
    batch.set(doc(db, 'tournaments', id), { ...pending.meta, updatedAt: serverTimestamp() }, { merge: true });
    batch.set(doc(db, 'feed', id), { ...pending.feed, updatedAt: serverTimestamp() }, { merge: true });
    for (const [matchId, state] of Object.entries(pending.statesToSet)) {
      batch.set(doc(db, 'tournaments', id, 'states', matchId), state, { merge: true });
    }
    for (const matchId of pending.statesToDelete) {
      batch.delete(doc(db, 'tournaments', id, 'states', matchId));
    }
    pendingRef.current = null;
    setSyncState('saving');
    try {
      await batch.commit();
      for (const [matchId, state] of Object.entries(pending.statesToSet)) lastSentRef.current[matchId] = JSON.stringify(state);
      for (const matchId of pending.statesToDelete) delete lastSentRef.current[matchId];
      setFlushTick(v => v + 1);
      setSyncState('ok');
      setSyncError('');
    } catch (err) {
      pendingRef.current = pending;
      console.error('Firestore write error', err);
      setSyncState('error');
      setSyncError(err instanceof Error ? err.message : String(err));
      if (force) throw err;
    }
  }, []);

  // Realtime public metadata (includes throttled live score + final results + points).
  useEffect(() => {
    if (!hasFirebase || !db) return;
    let cancelled = false;
    let unsub = () => {};
    (async () => {
      const ref = doc(db, 'tournaments', slug);
      const snap = await getDoc(ref);
      if (cancelled) return;
      setDocId(slug);
      if (!snap.exists()) {
        if (slug === 'default') {
          const seeded = seedDb();
          setMeta(toMeta(seeded));
          setDbState(seeded);
          if (getAuth(app!).currentUser?.email?.toLowerCase() === DEMO_OWNER_EMAIL) {
            void (async () => {
              await setDoc(ref, { ...toMeta(seeded), updatedAt: serverTimestamp() }, { merge: true });
              await setDoc(doc(db!, 'feed', 'default'), { ...feedFromDb(seeded), updatedAt: serverTimestamp() }, { merge: true });
            })().catch((err: unknown) => {
              setSyncState('error');
              setSyncError(err instanceof Error ? err.message : String(err));
            });
          }
        } else {
          const fresh = normalizeDb({ tournament: { ...createFreshDb(slug).tournament, slug, nameEn: slug, nameTe: slug } });
          setMeta(toMeta(fresh));
          setDbState(fresh);
        }
        setSyncState('ok');
        setReady(true);
        return;
      }
      const initial = snap.data() as MetaDoc;
      setMeta(initial);
      setDbState(combineDb(initial, {}));
      setSyncState('ok');
      setReady(true);
      unsub = onSnapshot(ref, (s) => {
        if (!s.exists()) return;
        const next = s.data() as MetaDoc;
        setMeta(next);
        setSyncState('ok');
        setSyncError('');
      }, (err) => {
        console.error('Firestore subscription error', err);
        setSyncState('error');
        setSyncError(err instanceof Error ? err.message : String(err));
      });
    })().catch((err: unknown) => {
      setSyncState('error');
      setSyncError(err instanceof Error ? err.message : String(err));
      setReady(true);
    });
    return () => { cancelled = true; unsub(); };
  }, [slug]);

  // Realtime detailed ball-by-ball states only on pages that need them.
  useEffect(() => {
    if (!hasFirebase || !db || !needsStates) { setStates({}); return; }
    const tournamentRef = doc(db, 'tournaments', docId);
    if (matchPageId || consolePageId) {
      const id = matchPageId || consolePageId!;
      return onSnapshot(doc(tournamentRef, 'states', id), (s) => {
        setStates(s.exists() ? { [id]: s.data() as MatchState } : {});
      }, (err) => console.error('State subscription error', err));
    }
    return onSnapshot(collection(tournamentRef, 'states'), (snap) => {
      const next: Record<string, MatchState> = {};
      snap.forEach(d => { next[d.id] = d.data() as MatchState; });
      setStates(next);
    }, (err) => console.error('States subscription error', err));
  }, [docId, needsStates, matchPageId, consolePageId]);

  useEffect(() => {
    if (hasFirebase && !meta) return;
    // Don't clobber optimistic local writes that haven't been flushed yet.
    if (pendingRef.current) return;
    setDbState(combineDb(meta, states));
  }, [meta, states, flushTick]);

  // Aggregate-only view analytics (one small document per tournament).
  useEffect(() => {
    if (!hasFirebase || !db) return;
    return onSnapshot(doc(db, 'tournaments', docId, 'analytics', 'overview'), (s) => {
      if (s.exists()) {
        const d = s.data();
        setAnalytics({ views: Number(d.views) || 0, popular: d.popular && typeof d.popular === 'object' ? d.popular : {} });
      }
    }, () => { /* analytics are best-effort */ });
  }, [docId]);

  const recordView = useCallback((matchId?: string) => {
    if (!hasFirebase || !db) return;
    const key = `viewed:${slug}:${matchId || 'home'}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    const patch: Record<string, unknown> = { views: increment(1), updatedAt: serverTimestamp() };
    if (matchId) patch[`popular.${matchId}`] = increment(1);
    void setDoc(doc(db, 'tournaments', docId, 'analytics', 'overview'), patch, { merge: true }).catch(() => {});
  }, [slug, docId]);

  // local persistence + cross-tab sync (demo mode only)
  useEffect(() => { if (!hasFirebase) saveLocal(dbState); }, [dbState]);
  useEffect(() => {
    if (hasFirebase) return;
    const on = (e: StorageEvent) => { if (e.key === KEY && e.newValue) { try { setDbState(normalizeDb(JSON.parse(e.newValue) as DB)); } catch {} } };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);

  // Offline queue: flush pending writes when connection returns.
  useEffect(() => {
    const onOnline = () => { if (pendingRef.current) void flush(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flush]);

  function commit(next: DB, urgent = false) {
    const withPoints = normalizeDb(next);
    dbRef.current = withPoints;
    setDbState(withPoints);
    if (!canWrite) {
      setSyncState('error');
      setSyncError('Only the tournament owner or an admin-invited scorer can save changes.');
      return;
    }
    if (!hasFirebase || !db) {
      setSyncState('ok');
      setSyncError('');
      return;
    }
    const nextMeta = toMeta(withPoints);
    const statesToSet: Record<string, MatchState> = {};
    const statesToDelete: string[] = [];
    for (const [id, state] of Object.entries(withPoints.states)) {
      // Never push display-only states reconstructed from the legacy meta doc
      // into the detailed states subcollection unless they actually changed.
      if (JSON.stringify(state) === JSON.stringify(dbState.states[id])) continue;
      const serialized = JSON.stringify(state);
      if (lastSentRef.current[id] !== serialized) statesToSet[id] = state;
    }
    for (const id of Object.keys(lastSentRef.current)) {
      if (!(id in withPoints.states)) statesToDelete.push(id);
    }
    const prev = pendingRef.current;
    pendingRef.current = {
      meta: nextMeta,
      feed: feedFromDb({ ...withPoints, tournament: { ...withPoints.tournament, slug } }),
      statesToSet: { ...(prev?.statesToSet || {}), ...statesToSet },
      statesToDelete: [...new Set([...(prev?.statesToDelete || []), ...statesToDelete])],
    };
    if (urgent || !navigator.onLine) {
      if (urgent) { void flush(true).catch(() => {}); }
      else setSyncState('error');
      return;
    }
    setSyncState('saving');
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { void flush(); }, WRITE_THROTTLE_MS);
  }

  function retrySync() { void flush(true).catch(() => {}); }

  async function createTournament(name: string, preferredSlug?: string) {
    const liveUser = app ? getAuth(app).currentUser : user;
    if (hasFirebase && db && !liveUser) throw new Error('Sign in or create an owner account first.');
    const rawSlug = (preferredSlug || name).trim();
    if (!/[a-z0-9]/i.test(rawSlug)) throw new Error('Choose a tournament link name with letters or numbers.');
    const nextSlug = slugify(rawSlug);
    if (!nextSlug || nextSlug === 'default') throw new Error('Choose a different tournament link name.');
    const fresh = createFreshDb(name);
    fresh.tournament.slug = nextSlug;
    fresh.tournament.ownerUid = liveUser?.uid ?? user?.uid;
    fresh.tournament.ownerEmail = liveUser?.email ?? user?.email ?? undefined;
    if (hasFirebase && db) {
      try {
        const existing = await getDoc(doc(db, 'tournaments', nextSlug));
        if (existing.exists()) throw new Error(`Link "${nextSlug}" is already taken. Try a different link name.`);
        await setDoc(doc(db, 'tournaments', nextSlug), { ...toMeta(fresh), updatedAt: serverTimestamp() }, { merge: true });
        await setDoc(doc(db, 'feed', nextSlug), { ...feedFromDb(fresh), updatedAt: serverTimestamp() }, { merge: true });
      } catch (e) {
        throw new Error(friendlyAuthError(e));
      }
    } else {
      setDbState(fresh);
      saveLocal(fresh);
    }
    return nextSlug;
  }

  async function createStandaloneMatch(title: string, preferredSlug: string, input: NewMatchInput) {
    const liveUser = app ? getAuth(app).currentUser : user;
    if (hasFirebase && db && !liveUser) throw new Error('Sign in to create a match.');
    const rawSlug = (preferredSlug || title).trim();
    if (!/[a-z0-9]/i.test(rawSlug)) throw new Error('Choose a link name with letters or numbers.');
    const nextSlug = slugify(rawSlug);
    if (!nextSlug || nextSlug === 'default') throw new Error('Choose a different link name.');
    const cleanTitle = title.trim() || `${input.teamAName || 'Team A'} vs ${input.teamBName || 'Team B'}`;
    const colors = ['#047857', '#F59E0B'];
    const teamA: Team = {
      id: uid('team'),
      name: (input.teamAName || 'Team A').trim(),
      shortName: (input.teamAShortName || (input.teamAName || 'A').slice(0, 3)).trim().toUpperCase(),
      color: colors[0],
    };
    const teamB: Team = {
      id: uid('team'),
      name: (input.teamBName || 'Team B').trim(),
      shortName: (input.teamBShortName || (input.teamBName || 'B').slice(0, 3)).trim().toUpperCase(),
      color: colors[1],
    };
    const match: Match = {
      id: uid('m'),
      matchNumber: 1,
      teamAId: teamA.id,
      teamBId: teamB.id,
      oversLimit: input.oversLimit,
      scheduledAt: input.scheduledAt,
      status: 'upcoming',
      scorerPin: input.scorerPin,
      venue: input.venue,
    };
    const base = createFreshDb(cleanTitle);
    const next = normalizeDb({
      ...base,
      tournament: {
        ...base.tournament,
        slug: nextSlug,
        nameEn: cleanTitle,
        nameTe: cleanTitle,
        kind: 'match',
        oversPerMatch: input.oversLimit,
        ownerUid: liveUser?.uid ?? user?.uid,
        ownerEmail: liveUser?.email ?? user?.email ?? undefined,
      },
      teams: [teamA, teamB],
      players: [],
      matches: [match],
      states: { [match.id]: emptyMatchState(match) },
    });
    if (hasFirebase && db) {
      try {
        const existing = await getDoc(doc(db, 'tournaments', nextSlug));
        if (existing.exists()) throw new Error(`Link "${nextSlug}" is already taken. Try a different link name.`);
        const ref = doc(db, 'tournaments', nextSlug);
        // Parent must be committed before writing its state subcollection (rules read the parent).
        await setDoc(ref, { ...toMeta(next), updatedAt: serverTimestamp() }, { merge: true });
        await setDoc(doc(ref, 'states', match.id), next.states[match.id], { merge: true });
        await setDoc(doc(db, 'feed', nextSlug), { ...feedFromDb(next), updatedAt: serverTimestamp() }, { merge: true });
      } catch (e) {
        throw new Error(friendlyAuthError(e));
      }
    } else {
      setDbState(next);
      saveLocal(next);
    }
    return { slug: nextSlug, matchId: match.id };
  }

  async function addMatchToTournament(targetSlug: string, input: NewMatchInput) {
    const liveUser = app ? getAuth(app).currentUser : user;
    if (hasFirebase && db && !liveUser) throw new Error('Sign in to create a match.');
    const s = slugify(targetSlug);
    if (!s) throw new Error('Choose a tournament first.');
    const teamAId = input.teamAId;
    const teamBId = input.teamBId;
    if (!teamAId || !teamBId || teamAId === teamBId) throw new Error('Choose two different teams.');
    if (hasFirebase && db) {
      const ref = doc(db, 'tournaments', s);
      try {
        const match = await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) throw new Error('Tournament not found.');
          const data = snap.data() as MetaDoc;
          if (!ownsTournamentDoc(data.tournament, liveUser)) throw new Error('Only the tournament owner can add matches.');
          const teams = data.teams ?? [];
          if (!teams.some(x => x.id === teamAId) || !teams.some(x => x.id === teamBId)) {
            throw new Error('Choose two teams from this tournament.');
          }
          const nextMatch: Match = {
            id: uid('m'),
            matchNumber: (data.matches?.length ?? 0) + 1,
            teamAId,
            teamBId,
            oversLimit: input.oversLimit,
            scheduledAt: input.scheduledAt,
            status: 'upcoming',
            scorerPin: input.scorerPin,
            venue: input.venue,
          };
          const allMatches = [...(data.matches ?? []), nextMatch];
          tx.update(ref, { matches: allMatches, updatedAt: serverTimestamp() });
          tx.set(doc(db!, 'feed', s), { ...feedFromDb(combineDb({ ...data, matches: allMatches }, {})), updatedAt: serverTimestamp() }, { merge: true });
          return nextMatch;
        });
        return { slug: s, matchId: match.id };
      } catch (e) {
        throw new Error(friendlyAuthError(e));
      }
    }
    if (s !== slug) throw new Error('Select this tournament first to add a match in local mode.');
    const nextMatch: Match = {
      id: uid('m'),
      matchNumber: dbState.matches.length + 1,
      teamAId,
      teamBId,
      oversLimit: input.oversLimit,
      scheduledAt: input.scheduledAt,
      status: 'upcoming',
      scorerPin: input.scorerPin,
      venue: input.venue,
    };
    commit(normalizeDb({ ...dbState, matches: [...dbState.matches, nextMatch] }), true);
    return { slug, matchId: nextMatch.id };
  }

  async function ensureTournament(name?: string) {
    if (slug !== 'default') return slug;
    return createTournament(name || 'New Tournament');
  }

  const value = useMemo<Store>(() => ({
    ...dbState,
    mode: hasFirebase ? 'firebase' : 'local',
    ready,
    syncState,
    syncError,
    slug,
    isAdmin,
    invitedScorer,
    userEmail,
    canWrite,
    analytics,
    recordView,
    retrySync,
    getTeam: (id) => dbState.teams.find(t => t.id === id),
    getMatch: (id) => dbState.matches.find(m => m.id === id),
    getState: (id) => (id ? dbState.states[id] : undefined),
    setState: (id, next) => commit({ ...dbState, states: { ...dbState.states, [id]: next } }),
    patchBallCommentary: (matchId, ballId, text, ai = false) => {
      const current = dbRef.current.states[matchId];
      const events = current?.ballEvents;
      const idx = events?.findIndex(b => b.id === ballId) ?? -1;
      if (!current || idx < 0 || !events) return;
      const existing = events[idx];
      if (existing.commentary === text && existing.commentaryAi === ai) return;
      const updated = [...events];
      updated[idx] = { ...existing, commentary: text, commentaryAi: ai };
      commit({ ...dbRef.current, states: { ...dbRef.current.states, [matchId]: { ...current, ballEvents: updated } } });
    },
    setMatch: (id, patch) => commit({ ...dbState, matches: dbState.matches.map(m => m.id === id ? { ...m, ...patch } : m) }, true),
    updateMatchAndState: (id, patch, state, addedPlayers = []) => commit({
      ...dbState,
      players: addedPlayers.length
        ? [...dbState.players.filter(p => !addedPlayers.some(a => a.id === p.id)), ...addedPlayers]
        : dbState.players,
      matches: dbState.matches.map(m => m.id === id ? { ...m, ...patch } : m),
      states: { ...dbState.states, [id]: state },
    }, patch.status !== undefined || addedPlayers.length > 0 || state.needsBowler !== dbState.states[id]?.needsBowler),
    upsertTeam: (team) => commit({ ...dbState, teams: dbState.teams.some(t => t.id === team.id) ? dbState.teams.map(t => t.id === team.id ? team : t) : [...dbState.teams, team] }, true),
    deleteTeam: (id) => commit({ ...dbState, teams: dbState.teams.filter(t => t.id !== id), players: dbState.players.filter(p => p.teamId !== id) }, true),
    upsertPlayer: (player) => commit({ ...dbState, players: dbState.players.some(p => p.id === player.id) ? dbState.players.map(p => p.id === player.id ? player : p) : [...dbState.players, player] }, true),
    deletePlayer: (id) => commit({ ...dbState, players: dbState.players.filter(p => p.id !== id) }, true),
    upsertMatch: (match) => commit({ ...dbState, matches: dbState.matches.some(m => m.id === match.id) ? dbState.matches.map(m => m.id === match.id ? match : m) : [...dbState.matches, match].sort((a,b)=>a.scheduledAt.localeCompare(b.scheduledAt)) }, true),
    deleteMatch: (id) => { const { [id]: _, ...rest } = dbState.states; commit({ ...dbState, matches: dbState.matches.filter(m => m.id !== id), states: rest }, true); },
    setTournament: (patch) => commit({ ...dbState, tournament: { ...dbState.tournament, ...patch } }, true),
    applySetup: async ({ tournament, teams: nextTeams, players: nextPlayers, matches: nextMatches }) => {
      const sorted = [...nextMatches].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
      const kept = new Set(sorted.map(m => m.id));
      const states = Object.keys(dbState.states).reduce<Record<string, MatchState>>((acc, id) => {
        if (kept.has(id)) acc[id] = dbState.states[id];
        return acc;
      }, {});
      const rawSlug = (tournament.slug || tournament.nameEn || slug).trim();
      if (!/[a-z0-9]/i.test(rawSlug)) throw new Error('Choose a tournament link name with letters or numbers.');
      const nextSlug = slugify(rawSlug);
      if (!nextSlug || nextSlug === 'default') throw new Error('Choose a different tournament link name.');
      const next = normalizeDb({
        ...dbState,
        tournament: {
          ...tournament,
          slug: nextSlug,
          ownerUid: dbState.tournament.ownerUid ?? activeUser?.uid,
          ownerEmail: dbState.tournament.ownerEmail ?? activeUser?.email ?? undefined,
        },
        teams: nextTeams,
        players: nextPlayers,
        matches: sorted,
        states,
      });
      if (hasFirebase && db && nextSlug !== docId) {
        try {
          const existing = await getDoc(doc(db, 'tournaments', nextSlug));
          if (existing.exists()) throw new Error(`Link "${nextSlug}" is already taken. Try a different link name.`);
          await setDoc(doc(db, 'tournaments', nextSlug), { ...toMeta(next), updatedAt: serverTimestamp() }, { merge: true });
          for (const [id, state] of Object.entries(next.states)) {
            await setDoc(doc(db, 'tournaments', nextSlug, 'states', id), state, { merge: true });
          }
          await setDoc(doc(db, 'feed', nextSlug), { ...feedFromDb(next), updatedAt: serverTimestamp() }, { merge: true });
          // Clean up the old link once the new one is live (Firestore does not cascade subcollections).
          if (docId !== 'default' && dbState.tournament.ownerUid) {
            try {
              const oldStates = await getDocs(collection(db, 'tournaments', docId, 'states'));
              const cleanup = writeBatch(db);
              oldStates.forEach(s => cleanup.delete(s.ref));
              cleanup.delete(doc(db, 'tournaments', docId));
              cleanup.delete(doc(db, 'feed', docId));
              await cleanup.commit();
            } catch { /* new link is already saved; old cleanup is best effort */ }
          }
        } catch (e) {
          throw new Error(friendlyAuthError(e));
        }
        setDbState(next);
        setDocId(nextSlug);
        setSyncState('ok');
        return nextSlug;
      }
      commit(next, true);
      return nextSlug;
    },
    resetDemo: () => commit(seedDb(), true),
    createTournament,
    createStandaloneMatch,
    addMatchToTournament,
    ensureTournament,
  }), [dbState, ready, syncState, syncError, slug, docId, canWrite, isAdmin, invitedScorer, userEmail, user, analytics]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside provider');
  return v;
}
