import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { matches as seedMatches, matchStates as seedStates, players as seedPlayers, teams as seedTeams, tournament as seedTournament } from '../data/seed';
import type { Match, MatchState, Player, PointsRow, Team, Tournament } from './types';
import { db, hasFirebase } from './firebase';
import { calcPoints } from './cricket';

export type DB = {
  tournament: Tournament;
  teams: Team[];
  players: Player[];
  matches: Match[];
  states: Record<string, MatchState>;
  points: PointsRow[];
};

const KEY = 'pcl_db_v1';
const DOC_PATH = ['tournaments', 'default'];

function seedDb(): DB {
  const base = { tournament: seedTournament, teams: seedTeams, players: seedPlayers, matches: seedMatches, states: seedStates };
  return { ...base, points: calcPoints(base.matches, base.states, base.teams, base.tournament) };
}

function loadLocal(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      // ensure points exist/recomputed
      return { ...parsed, points: calcPoints(parsed.matches, parsed.states, parsed.teams, parsed.tournament) };
    }
  } catch { /* ignore */ }
  return seedDb();
}

function saveLocal(dbData: DB) { localStorage.setItem(KEY, JSON.stringify(dbData)); }

type Store = DB & {
  mode: 'local' | 'firebase';
  ready: boolean;
  syncState: 'ok' | 'saving' | 'error';
  syncError: string;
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
  applySetup: (setup: { tournament: Tournament; teams: Team[]; players: Player[]; matches: Match[] }) => void;
  resetDemo: () => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [dbState, setDbState] = useState<DB>(loadLocal);
  const [ready, setReady] = useState(!hasFirebase);
  const [syncState, setSyncState] = useState<'ok' | 'saving' | 'error'>(hasFirebase ? 'saving' : 'ok');
  const [syncError, setSyncError] = useState('');

  // Firebase realtime subscription
  useEffect(() => {
    if (!hasFirebase || !db) return;
    const ref = doc(db, DOC_PATH[0], DOC_PATH[1]);
    const unsub = onSnapshot(ref, (snap) => {
      if (snap.exists()) {
        const data = snap.data() as DB;
        setDbState({ ...data, points: calcPoints(data.matches, data.states, data.teams, data.tournament) });
        setSyncState('ok');
        setSyncError('');
      } else {
        // seed remote doc on first run
        const seeded = seedDb();
        void setDoc(ref, seeded).catch((err: unknown) => {
          console.error('Firestore seed write error', err);
          setSyncState('error');
          setSyncError(err instanceof Error ? err.message : String(err));
        });
        setDbState(seeded);
      }
      setReady(true);
    }, (err) => {
      console.error('Firestore subscription error', err);
      setSyncState('error');
      setSyncError(err instanceof Error ? err.message : String(err));
      setReady(true); // fall back to local state already loaded
    });
    return () => unsub();
  }, []);

  // local persistence + cross-tab sync (demo mode only)
  useEffect(() => { if (!hasFirebase) saveLocal(dbState); }, [dbState]);
  useEffect(() => {
    if (hasFirebase) return;
    const on = (e: StorageEvent) => { if (e.key === KEY && e.newValue) { try { const p = JSON.parse(e.newValue) as DB; setDbState({ ...p, points: calcPoints(p.matches, p.states, p.teams, p.tournament) }); } catch {} } };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);

  function commit(next: DB) {
    const withPoints = { ...next, points: calcPoints(next.matches, next.states, next.teams, next.tournament) };
    setDbState(withPoints);
    if (!hasFirebase || !db) {
      setSyncState('ok');
      setSyncError('');
      return;
    }
    setSyncState('saving');
    const ref = doc(db, DOC_PATH[0], DOC_PATH[1]);
    void setDoc(ref, withPoints).then(() => {
      setSyncState('ok');
      setSyncError('');
    }).catch((err: unknown) => {
      console.error('Firestore write error', err);
      setSyncState('error');
      setSyncError(err instanceof Error ? err.message : String(err));
    });
  }

  function retrySync() { commit(dbState); }

  const value = useMemo<Store>(() => ({
    ...dbState,
    mode: hasFirebase ? 'firebase' : 'local',
    ready,
    syncState,
    syncError,
    retrySync,
    getTeam: (id) => dbState.teams.find(t => t.id === id),
    getMatch: (id) => dbState.matches.find(m => m.id === id),
    getState: (id) => (id ? dbState.states[id] : undefined),
    setState: (id, next) => commit({ ...dbState, states: { ...dbState.states, [id]: next } }),
    setMatch: (id, patch) => commit({ ...dbState, matches: dbState.matches.map(m => m.id === id ? { ...m, ...patch } : m) }),
    updateMatchAndState: (id, patch, state, addedPlayers = []) => commit({
      ...dbState,
      players: addedPlayers.length
        ? [...dbState.players.filter(p => !addedPlayers.some(a => a.id === p.id)), ...addedPlayers]
        : dbState.players,
      matches: dbState.matches.map(m => m.id === id ? { ...m, ...patch } : m),
      states: { ...dbState.states, [id]: state },
    }),
    upsertTeam: (team) => commit({ ...dbState, teams: dbState.teams.some(t => t.id === team.id) ? dbState.teams.map(t => t.id === team.id ? team : t) : [...dbState.teams, team] }),
    deleteTeam: (id) => commit({ ...dbState, teams: dbState.teams.filter(t => t.id !== id), players: dbState.players.filter(p => p.teamId !== id) }),
    upsertPlayer: (player) => commit({ ...dbState, players: dbState.players.some(p => p.id === player.id) ? dbState.players.map(p => p.id === player.id ? player : p) : [...dbState.players, player] }),
    deletePlayer: (id) => commit({ ...dbState, players: dbState.players.filter(p => p.id !== id) }),
    upsertMatch: (match) => commit({ ...dbState, matches: dbState.matches.some(m => m.id === match.id) ? dbState.matches.map(m => m.id === match.id ? match : m) : [...dbState.matches, match].sort((a,b)=>a.scheduledAt.localeCompare(b.scheduledAt)) }),
    deleteMatch: (id) => { const { [id]: _, ...rest } = dbState.states; commit({ ...dbState, matches: dbState.matches.filter(m => m.id !== id), states: rest }); },
    setTournament: (patch) => commit({ ...dbState, tournament: { ...dbState.tournament, ...patch } }),
    applySetup: ({ tournament, teams: nextTeams, players: nextPlayers, matches: nextMatches }) => {
      const sorted = [...nextMatches].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
      const kept = new Set(sorted.map(m => m.id));
      const states = Object.keys(dbState.states).reduce<Record<string, MatchState>>((acc, id) => {
        if (kept.has(id)) acc[id] = dbState.states[id];
        return acc;
      }, {});
      commit({ ...dbState, tournament, teams: nextTeams, players: nextPlayers, matches: sorted, states });
    },
    resetDemo: () => commit(seedDb()),
  }), [dbState, ready, syncState, syncError]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside provider');
  return v;
}
