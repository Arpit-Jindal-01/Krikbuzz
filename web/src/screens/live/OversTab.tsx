import { ListOrdered } from 'lucide-react';
import { useMemo } from 'react';
import { BallChip } from '../../components/ui/Cricket';
import { EmptyState } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { battingTeamOf, chipOf, groupOvers } from '../../lib/derive';
import { useMatch } from '../../store/match';

export function OversTab() {
  const { meta, balls } = useMatch();
  const innings = useMemo(() => {
    const g = groupOvers(balls);
    const nums = [...new Set(g.map((o) => o.innings))].sort((x, y) => y - x);
    return nums.map((n) => ({ n, overs: g.filter((o) => o.innings === n).reverse() }));
  }, [balls]);
  if (!meta || !innings.length) return <EmptyState icon={<ListOrdered size={24} />} title="No overs yet" body="Over-by-over summaries appear as the match goes on." />;
  return (
    <div className="space-y-4 px-4 pb-6">
      {innings.map(({ n, overs }) => {
        const team = battingTeamOf(meta, n);
        return (
          <Card key={n} className="overflow-hidden">
            <div className="bg-brand/10 px-4 py-2 text-[12px] font-bold uppercase tracking-wider text-brand">{team.name} · Innings {n}</div>
            {overs.map((o) => (
              <div key={o.over} className="border-t border-line px-4 py-3">
                <div className="flex items-baseline justify-between">
                  <span className="font-heading text-[14px] font-semibold">Over {o.over + 1}</span>
                  <span className="num text-[13px] font-semibold">{o.runs} runs{o.wickets ? ` · ${o.wickets} wkt` : ''}</span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[11px] text-muted"><span>{o.bowler}</span><span className="num">{o.score}</span></div>
                <div className="mt-2 flex flex-wrap gap-1.5">{o.balls.map((b) => <BallChip key={b.seq} value={chipOf(b)} size="sm" />)}</div>
              </div>
            ))}
          </Card>
        );
      })}
    </div>
  );
}
