import { bucketOf } from '@krik/shared';
import { cn } from '../../lib/cn';
import type { Bucket, MyPrediction } from '../../lib/types';

export const BUCKET_INFO: { id: Bucket; label: string; note: string }[] = [
  { id: '0-5', label: '0–5', note: 'A low-scoring over.' },
  { id: '6-10', label: '6–10', note: 'A steady scoring over.' },
  { id: '11+', label: '11+', note: 'A big scoring over.' },
];
export const bucketLabel = (b: Bucket) => `${BUCKET_INFO.find((x) => x.id === b)!.label} runs`;
export const actualBucket = (runs: number) => bucketOf(runs) as Bucket;

export type Outcome = 'exact' | 'adjacent' | 'missed' | 'pending';
export const outcomeOf = (p: Pick<MyPrediction, 'points'>): Outcome => (p.points == null ? 'pending' : p.points === 10 ? 'exact' : p.points === 3 ? 'adjacent' : 'missed');

const TONE: Record<Outcome, [string, string]> = {
  exact: ['Exact', 'bg-success/15 text-success'],
  adjacent: ['Adjacent', 'bg-gold/15 text-gold'],
  missed: ['Incorrect', 'bg-wicket/10 text-wicket'],
  pending: ['Pending', 'bg-white/10 text-muted'],
};
export function OutcomeBadge({ o }: { o: Outcome }) {
  return <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider', TONE[o][1])}>{TONE[o][0]}</span>;
}

export function HistoryRow({ p, matchName }: { p: MyPrediction; matchName: string }) {
  const o = outcomeOf(p);
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2"><span className="truncate text-[14px] font-semibold">{matchName}</span><OutcomeBadge o={o} /></div>
        <div className="mt-0.5 text-[12px] text-muted">Innings {p.innings} · Over {p.over + 1} · Predicted <b className="text-ink">{p.bucket}</b></div>
        <div className="text-[12px] text-muted">{p.actual != null ? <>Actual <b className="num text-ink">{p.actual}</b> runs ({actualBucket(p.actual)})</> : 'Waiting for the over to finish'}</div>
      </div>
      <span className={cn('num text-[18px] font-bold', o === 'exact' ? 'text-success' : o === 'adjacent' ? 'text-gold' : 'text-muted')}>{p.points == null ? '–' : p.points > 0 ? `+${p.points}` : '0'}</span>
    </li>
  );
}
