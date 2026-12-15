import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { matches as seedMatches, matchStates as seedStates, players as seedPlayers, pointsTable as seedPoints, teams as seedTeams, tournament as seedTournament } from '../data/seed';
import type { Match, MatchState, Player, PointsRow, Team, Tournament } from './types';

type DB = {
  tournament: Tournament;
  teams: Team[];
  players: Player[];
  matches: Match[];
  states: Record<string, MatchState>;
  points: PointsRow[];
};

const KEY = 'pcl_db_v1';

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as DB;
  } catch { /* ignore */ }
  return { tournament: seedTournament, teams: seedTeams, players: seedPlayers, matches: seedMatches, states: seedStates, points: seedPoints };
}

function save(db: DB) { localStorage.setItem(KEY, JSON.stringify(db)); }

type Store = DB & {
  getTeam: (id?: string) => Team | undefined;
  getMatch: (id?: string) => Match | undefined;
  getState: (id?: string) => MatchState | undefined;
  setState: (id: string, next: MatchState) => void;
  setMatch: (id: string, patch: Partial<Match>) => void;
  resetDemo: () => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DB>(load);
  useEffect(() => { save(db); }, [db]);
  // cross-tab "instant" sync
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === KEY && e.newValue) { try { setDb(JSON.parse(e.newValue)); } catch {} } };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);

  const value = useMemo<Store>(() => ({
    ...db,
    getTeam: (id) => db.teams.find(t => t.id === id),
    getMatch: (id) => db.matches.find(m => m.id === id),
    getState: (id) => (id ? db.states[id] : undefined),
    setState: (id, next) => setDb(prev => ({ ...prev, states: { ...prev.states, [id]: next } })),
    setMatch: (id, patch) => setDb(prev => ({ ...prev, matches: prev.matches.map(m => m.id === id ? { ...m, ...patch } : m) })),
    resetDemo: () => setDb({ tournament: seedTournament, teams: seedTeams, players: seedPlayers, matches: seedMatches, states: seedStates, points: seedPoints }),
  }), [db]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside provider');
  return v;
}
