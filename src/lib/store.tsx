import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection, doc, getDoc, getDocs, increment, onSnapshot, serverTimestamp, setDoc, writeBatch,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { useLocation } from 'react-router-dom';
import { matches as seedMatches, matchStates as seedStates, players as seedPlayers, teams as seedTeams, tournament as seedTournament } from '../data/seed';
import type { Match, MatchState, Player, PointsRow, Team, Tournament } from './types';
import { app, db, hasFirebase } from './firebase';
import { calcPoints } from './cricket';
import { makePin, slugify, uid } from './id';
import { friendlyAuthError, useAuth } from './auth';

export type DB = {
  tournament: Tournament;
  teams: Team[];
  players: Player[];
  matches: Match[];
  states: Record<string, MatchState>;
  points: PointsRow[];
};

export type MatchSummary = {
  battingTeamId: string;
  score: number;
  wickets: number;
  overs: number;
  balls: number;
  target?: number;
  innings?: 1 | 2;
  firstInningsScore?: number;
  result?: MatchState['result'];
  revision?: MatchState['revision'];
  resultTextEn?: string;
  resultTextTe?: string;
};

type MetaDoc = {
  tournament: Tournament;
  teams: Team[];
  players: Player[];
  matches: Match[];
  points: PointsRow[];
  results: Record<string, MatchSummary>;
  live?: { matchId: string; state: MatchState } | null;
  states?: Record<string, MatchState>; // legacy single-document format
  updatedAt?: unknown;
};

type PendingWrite = {
  meta: MetaDoc;
  statesToSet: Record<string, MatchState>;
  statesToDelete: string[];
};

const KEY = 'pcl_db_v1';
const WRITE_THROTTLE_MS = 2500; // Scales to large audiences: at most one public score update per 2.5s.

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

function statesFromMeta(meta: MetaDoc | null): Record<string, MatchState> {
  const out: Record<string, MatchState> = {};
  if (!meta) return out;
  if (meta.states) Object.assign(out, meta.states);
  if (meta.live?.state) out[meta.live.matchId] = meta.live.state;
  for (const [id, r] of Object.entries(meta.results || {})) {
    out[id] = {
      ...emptyDisplayState(r),
    } as MatchState;
  }
  return out;
}

function emptyDisplayState(r: MatchSummary): Partial<MatchState> {
  return {
    battingTeamId: r.battingTeamId,
    score: r.score,
    wickets: r.wickets,
    oversCompleted: r.overs,
    ballsInOver: r.balls,
    target: r.target,
    innings: r.innings,
    firstInningsScore: r.firstInningsScore,
    result: r.result,
    revision: r.revision,
    resultTextEn: r.resultTextEn,
    resultTextTe: r.resultTextTe,
    currentOverBalls: [],
    lastUpdatedAt: new Date(0).toISOString(),
  };
}

function combineDb(meta: MetaDoc | null, states: Record<string, MatchState>): DB {
  const merged = { ...statesFromMeta(meta), ...states };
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
  const [ready, setReady] = useState(!hasFirebase);
  const [syncState, setSyncState] = useState<'ok' | 'saving' | 'error'>(hasFirebase ? 'saving' : 'ok');
  const [syncError, setSyncError] = useState('');
  const [analytics, setAnalytics] = useState<{ views: number; popular: Record<string, number> } | null>(null);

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
  const canWrite = !hasFirebase || !db || !dbState.tournament.ownerUid
    || Boolean(activeUser && (activeUser.uid === dbState.tournament.ownerUid
      || (dbState.tournament.ownerEmail && activeUser.email?.toLowerCase() === dbState.tournament.ownerEmail.toLowerCase())));

  const flush = useCallback(async (force = false) => {
    if (!hasFirebase || !db) return;
    const pending = pendingRef.current;
    if (!pending) return;
    if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    const id = docIdRef.current;
    const batch = writeBatch(db);
    batch.set(doc(db, 'tournaments', id), { ...pending.meta, updatedAt: serverTimestamp() }, { merge: true });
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
          void setDoc(ref, { ...toMeta(seeded), updatedAt: serverTimestamp() }, { merge: true }).catch((err: unknown) => {
            setSyncState('error');
            setSyncError(err instanceof Error ? err.message : String(err));
          });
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
    setDbState(combineDb(meta, states));
  }, [meta, states]);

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
    setDbState(withPoints);
    if (!canWrite) {
      setSyncState('error');
      setSyncError('Sign in as the tournament owner to save changes.');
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
      } catch (e) {
        throw new Error(friendlyAuthError(e));
      }
    } else {
      setDbState(fresh);
      saveLocal(fresh);
    }
    return nextSlug;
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
    canWrite,
    analytics,
    recordView,
    retrySync,
    getTeam: (id) => dbState.teams.find(t => t.id === id),
    getMatch: (id) => dbState.matches.find(m => m.id === id),
    getState: (id) => (id ? dbState.states[id] : undefined),
    setState: (id, next) => commit({ ...dbState, states: { ...dbState.states, [id]: next } }),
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
          // Clean up the old link once the new one is live (Firestore does not cascade subcollections).
          if (docId !== 'default' && dbState.tournament.ownerUid) {
            try {
              const oldStates = await getDocs(collection(db, 'tournaments', docId, 'states'));
              const cleanup = writeBatch(db);
              oldStates.forEach(s => cleanup.delete(s.ref));
              cleanup.delete(doc(db, 'tournaments', docId));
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
    ensureTournament,
  }), [dbState, ready, syncState, syncError, slug, docId, canWrite, user, analytics]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside provider');
  return v;
}
