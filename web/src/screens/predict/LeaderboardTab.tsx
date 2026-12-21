import { ArrowDown, ArrowUp, Crown, Minus } from 'lucide-react';
import { Avatar } from '../../components/ui/Cricket';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { cn } from '../../lib/cn';
import { useCountUp, useFlip } from '../../lib/hooks';
import type { LeaderRow } from '../../lib/types';
import { useAuth } from '../../store/auth';
import { usePredict } from '../../store/predict';

function Pts({ value, className }: { value: number; className?: string }) {
  return <span className={cn('num', className)}>{useCountUp(value)}</span>;
}

function Movement({ row, prev }: { row: LeaderRow; prev: Record<string, number> }) {
  const was = prev[row.userId];
  if (was == null || was === row.rank) return <Minus size={14} className="text-muted/50" aria-label="no change" />;
  return was > row.rank
    ? <span className="flex items-center text-success" aria-label={`up ${was - row.rank}`}><ArrowUp size={14} />{was - row.rank}</span>
    : <span className="flex items-center text-wicket" aria-label={`down ${row.rank - was}`}><ArrowDown size={14} />{row.rank - was}</span>;
}

function Podium({ rows, meId }: { rows: LeaderRow[]; meId?: string }) {
  const order = [rows[1], rows[0], rows[2]];
  const height = ['h-20', 'h-28', 'h-16'];
  const tone = ['bg-[#c9c5dd]', 'bg-[#f1c24b]', 'bg-[#d79a6b]'];
  return (
    <div className="flex items-end justify-center gap-3 px-2 pb-1 pt-4">
      {order.map((r, i) =>
        r ? (
          <div key={r.userId} className="flex w-[30%] flex-col items-center">
            {i === 1 && <Crown size={22} className="mb-1 text-[#e0a800]" />}
            <Avatar name={r.name} size={i === 1 ? 60 : 50} className={cn(r.userId === meId && 'ring-2 ring-brand ring-offset-2 ring-offset-bg')} />
            <div className="mt-1.5 max-w-full truncate text-[13px] font-semibold">{r.userId === meId ? 'You' : r.name}</div>
            <Pts value={r.points} className="text-[15px] font-bold text-brand" />
            <div className={cn('mt-2 grid w-full place-items-start justify-items-center rounded-t-2xl pt-2 font-heading text-xl font-bold text-white', height[i], tone[i])}>{r.rank}</div>
          </div>
        ) : <div key={i} className="w-[30%]" />,
      )}
    </div>
  );
}

function Row({ r, meId, prev, setRef }: { r: LeaderRow; meId?: string; prev: Record<string, number>; setRef?: (el: HTMLDivElement | null) => void }) {
  const me = r.userId === meId;
  return (
    <div ref={setRef} className={cn('flex items-center gap-3 rounded-2xl border px-3.5 py-3', me ? 'border-brand/50 bg-brand/10' : 'border-line bg-surface', me && prev[r.userId] != null && prev[r.userId] > r.rank && 'gold-card')}>
      <span className="num w-6 text-center text-sm font-bold text-muted">{r.rank}</span>
      <Avatar name={r.name} size={38} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{me ? `${r.name} (you)` : r.name}</div>
        <div className="text-xs text-muted">{r.accuracy}% accuracy · {r.scored} over{r.scored === 1 ? "" : "s"}</div>
      </div>
      <Movement row={r} prev={prev} />
      <div className="w-12 text-right"><Pts value={r.points} className="text-[17px] font-bold" /><div className="text-[10px] uppercase tracking-wide text-muted">pts</div></div>
    </div>
  );
}

export function LeaderboardTab() {
  const board = usePredict((s) => s.board);
  const prev = usePredict((s) => s.prevRank);
  const meId = useAuth((s) => s.user?.id);
  const rest = board ? board.top.slice(3) : [];
  const flip = useFlip<HTMLDivElement>(rest.map((r) => r.userId));

  if (!board) return <div className="space-y-3 px-4"><Skeleton className="h-44" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;
  if (!board.top.length) return <EmptyState icon={<Crown size={24} />} title="No scores yet" body="Make a prediction. The board fills in after the first over is scored." />;

  const meInTop = board.top.some((r) => r.userId === meId);
  return (
    <div className="px-4 pb-6">
      <Card className="mb-4 overflow-hidden px-2 pb-0">
        <Podium rows={board.top.slice(0, 3)} meId={meId} />
      </Card>
      <div className="space-y-2">
        {rest.map((r) => <Row key={r.userId} r={r} meId={meId} prev={prev} setRef={flip(r.userId)} />)}
      </div>
      {board.me && !meInTop && (
        <div className="sticky bottom-2 mt-3">
          <Row r={board.me} meId={meId} prev={prev} />
        </div>
      )}
      <p className="mt-4 text-center text-[11px] text-muted">{board.total} fan{board.total === 1 ? '' : 's'} on the board · 10 exact, 3 adjacent</p>
    </div>
  );
}
