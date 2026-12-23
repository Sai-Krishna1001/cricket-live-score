import type { DB } from './store';
import type { MatchStatus } from './types';

/** Lightweight public projection used by the all-matches home feed.
 *  Contains no PINs, player lists, or private details so 10K viewers can follow cheaply. */
export type FeedMatch = {
  id: string;
  matchNumber: number;
  scheduledAt: string;
  venue: string;
  status: MatchStatus;
  teamAName: string;
  teamAShort: string;
  teamBName: string;
  teamBShort: string;
  score?: number;
  wickets?: number;
  overs?: number;
  balls?: number;
  battingTeamName?: string;
  target?: number;
  resultTextEn?: string;
  resultTextTe?: string;
  updatedAt?: string;
};

export type FeedDoc = {
  slug: string;
  nameEn: string;
  nameTe: string;
  kind?: 'tournament' | 'match';
  village?: string;
  matches: FeedMatch[];
  updatedAt?: unknown;
};

export function feedFromDb(data: Pick<DB, 'tournament' | 'teams' | 'matches' | 'states'>): FeedDoc {
  const teamById = new Map(data.teams.map(t => [t.id, t]));
  const matches: FeedMatch[] = [...data.matches]
    .sort((a, b) => (a.scheduledAt || '').localeCompare(b.scheduledAt || ''))
    .map(m => {
      const a = teamById.get(m.teamAId);
      const b = teamById.get(m.teamBId);
      const s = data.states[m.id];
      return {
        id: m.id,
        matchNumber: m.matchNumber,
        scheduledAt: m.scheduledAt || '',
        venue: m.venue || '',
        status: m.status,
        teamAName: a?.name || 'Team A',
        teamAShort: a?.shortName || 'A',
        teamBName: b?.name || 'Team B',
        teamBShort: b?.shortName || 'B',
        score: s?.score,
        wickets: s?.wickets,
        overs: s?.oversCompleted,
        balls: s?.ballsInOver,
        battingTeamName: s?.battingTeamId ? teamById.get(s.battingTeamId)?.name : undefined,
        target: s?.target,
        resultTextEn: s?.resultTextEn,
        resultTextTe: s?.resultTextTe,
        updatedAt: s?.lastUpdatedAt,
      };
    });
  return {
    slug: data.tournament.slug || 'default',
    nameEn: data.tournament.nameEn,
    nameTe: data.tournament.nameTe,
    kind: data.tournament.kind,
    village: data.tournament.village,
    matches,
  };
}

export function normalizeFeed(raw: unknown): FeedDoc | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<FeedDoc>;
  if (typeof d.slug !== 'string' || !d.slug) return null;
  const matches: FeedMatch[] = Array.isArray(d.matches)
    ? d.matches.filter((m): m is FeedMatch => Boolean(m && typeof m === 'object' && typeof m.id === 'string'))
    : [];
  return {
    slug: d.slug,
    nameEn: typeof d.nameEn === 'string' ? d.nameEn : d.slug,
    nameTe: typeof d.nameTe === 'string' ? d.nameTe : (typeof d.nameEn === 'string' ? d.nameEn : d.slug),
    kind: d.kind === 'match' ? 'match' : 'tournament',
    village: typeof d.village === 'string' ? d.village : '',
    matches,
  };
}

export function isLiveStatus(status: string) {
  return status === 'live' || status === 'innings_break';
}

export function isCompletedStatus(status: string) {
  return status === 'completed' || status === 'abandoned' || status === 'no_result';
}
