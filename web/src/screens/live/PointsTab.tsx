import { Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { TeamCrest } from '../../components/ui/Cricket';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { api } from '../../lib/api';
import { cn } from '../../lib/cn';
import { useMatch } from '../../store/match';

interface Row { teamId: string; played: number; won: number; lost: number; tied: number; points: number; nrr: number }

/** Standings computed by the server from the stored result of every finished match on this fixture. */
export function PointsTab() {
  const { meta, matchId, cycle } = useMatch();
  const [data, setData] = useState<{ rows: Row[]; matches: number } | null | 'error'>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let off = false;
    api<{ rows: Row[]; matches: number }>(`/api/matches/${matchId}/standings`).then((r) => !off && setData(r)).catch(() => !off && setData('error'));
    return () => { off = true; };
  }, [matchId, cycle, n]);
  if (!meta || data === null) return <div className="space-y-3 px-4"><Skeleton className="h-40" /></div>;
  if (data === 'error') return <ErrorState message="Could not load the points table" onRetry={() => { setData(null); setN((x) => x + 1); }} />;
  if (!data.matches) return <EmptyState icon={<Trophy size={24} />} title="No completed matches yet" body="The points table fills in as soon as a match finishes." />;
  const team = (id: string) => (id === meta.teams.a.id ? meta.teams.a : meta.teams.b);
  return (
    <div className="px-4 pb-6">
      <Card className="overflow-hidden">
        <div className="border-b border-line px-4 py-2.5 text-[12px] font-bold uppercase tracking-wider text-lime">{meta.title.split(' · ')[0]}</div>
        <table className="w-full table-fixed text-[13px]">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-muted">
              <th className="w-10 py-2 pl-4 text-left">#</th>
              <th className="py-2 text-left">Team</th>
              {['P', 'W', 'L', 'T'].map((h) => <th key={h} className="w-8 py-2 text-right">{h}</th>)}
              <th className="w-[68px] py-2 text-right">NRR</th>
              <th className="w-12 py-2 pr-4 text-right">Pts</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r, i) => {
              const t = team(r.teamId);
              return (
                <tr key={r.teamId} className="border-t border-line/60">
                  <td className="num py-3 pl-4 text-left text-muted">{i + 1}</td>
                  <td className="py-3"><span className="flex items-center gap-2"><TeamCrest short={t.short} color={t.color} size={24} /><span className="truncate font-semibold">{t.short}</span></span></td>
                  <td className="num py-3 text-right">{r.played}</td>
                  <td className="num py-3 text-right">{r.won}</td>
                  <td className="num py-3 text-right text-muted">{r.lost}</td>
                  <td className="num py-3 text-right text-muted">{r.tied}</td>
                  <td className={cn('num py-3 text-right', r.nrr > 0 ? 'text-success' : r.nrr < 0 ? 'text-wicket' : 'text-muted')}>{r.nrr > 0 ? '+' : ''}{r.nrr.toFixed(3)}</td>
                  <td className="num py-3 pr-4 text-right text-[15px] font-bold text-lime">{r.points}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
      <p className="mt-3 px-1 text-[11px] leading-relaxed text-muted">Based on {data.matches} finished simulated demo match{data.matches === 1 ? '' : 'es'}. A win is 2 points and a tie is 1. NRR counts a full quota of overs when a team is bowled out.</p>
    </div>
  );
}
