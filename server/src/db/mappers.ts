import type { BallRecord, ExtraType, WicketKind } from '@krik/shared';

export interface BallRow {
  match_id: string;
  seq: number;
  cycle: number;
  innings: number;
  over: number;
  ball_in_over: number;
  legal: boolean;
  batter: string;
  non_striker: string;
  bowler: string;
  runs_bat: number;
  extras: number;
  extra_type: ExtraType | null;
  wicket_kind: WicketKind | null;
  player_out: string | null;
  wicket_fielder: string | null;
  commentary: unknown;
  ts: Date;
}

export function rowToBall(r: BallRow): BallRecord {
  return {
    seq: r.seq,
    innings: r.innings,
    over: r.over,
    ballInOver: r.ball_in_over,
    legal: r.legal,
    batter: r.batter,
    nonStriker: r.non_striker,
    bowler: r.bowler,
    runsBat: r.runs_bat,
    extras: r.extras,
    extraType: r.extra_type,
    wicket: r.wicket_kind
      ? { kind: r.wicket_kind, playerOut: r.player_out ?? '', fielder: r.wicket_fielder }
      : null,
  };
}
