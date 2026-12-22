import { create } from 'zustand';

export interface RealTeam {
  name: string;
  short: string;
  img: string | null;
  score: { runs: number; wickets: number; overs: number } | null;
}
export interface RealMatch {
  id: string;
  name: string;
  format: string;
  status: string;
  live: boolean;
  ended: boolean;
  upcoming?: boolean;
  venue: string;
  date: string;
  teams: RealTeam[];
}

/** The real match whose full scorecard is open. */
export const useReal = create<{ selected: RealMatch | null; select: (m: RealMatch | null) => void }>((set) => ({
  selected: null,
  select: (selected) => set({ selected }),
}));
