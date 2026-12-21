import type { Scoreboard } from '@krik/shared';

export interface Team { id: string; name: string; short: string; color: string; city: string }

export interface MatchMeta {
  id: string;
  title: string;
  venue: string;
  status: 'live' | 'upcoming' | 'completed' | string;
  startsAt: string | null;
  cycle: number;
  lastSeq: number;
  battingFirst: string;
  config: { maxOvers: number; maxWickets: number };
  teams: { a: Team; b: Team };
  innings: { innings: number; battingTeam: string; score: Scoreboard }[];
}

export interface Player { teamId: string; name: string; role: string; battingOrder: number; bowlingStyle: string | null }
export type Squads = Record<string, Player[]>;

export interface PhaseMsg {
  cycle: number; innings: number; over: number;
  state: 'open' | 'locked' | 'void'; closesAt: number | null;
}
