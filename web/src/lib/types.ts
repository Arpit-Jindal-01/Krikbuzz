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

export type Bucket = '0-5' | '6-10' | '11+';

export interface LeaderRow {
  rank: number; userId: string; name: string; points: number;
  scored: number; exact: number; adjacent: number; accuracy: number;
}

export interface MyPrediction {
  cycle: number; innings: number; over: number; bucket: Bucket;
  points: number | null; createdAt: string; actual: number | null;
}

export interface OverRef { cycle: number; innings: number; over: number }
export interface CrowdSplit extends OverRef { total: number; buckets: Record<Bucket, number> }
export interface CrowdInfo { open: (OverRef & { total: number }) | null; current: CrowdSplit | null }

export interface ScoredMsg extends OverRef {
  userId: string; bucket: Bucket; points: number; actual: number;
}
