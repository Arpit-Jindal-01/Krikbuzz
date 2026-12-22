import { TeamCrest } from '../../components/ui/Cricket';
import { Skeleton } from '../../components/ui/Feedback';
import { PlayerPhoto } from '../../components/ui/Player';
import { Card } from '../../components/ui/Surface';
import { useMatch } from '../../store/match';

const roleOf = (r: string) => r.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export function SquadsTab() {
  const { meta, squads } = useMatch();
  if (!meta) return <div className="space-y-3 px-4"><Skeleton className="h-14" /><Skeleton className="h-64" /></div>;
  const a = squads?.[meta.teams.a.id] ?? [];
  const b = squads?.[meta.teams.b.id] ?? [];
  const n = Math.max(a.length, b.length);
  return (
    <div className="space-y-3 px-4 pb-6">
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between bg-brand/10 px-4 py-2.5">
          <span className="flex items-center gap-2 font-heading text-[14px] font-bold"><TeamCrest short={meta.teams.a.short} color={meta.teams.a.color} size={24} />{meta.teams.a.short}</span>
          <span className="flex items-center gap-2 font-heading text-[14px] font-bold">{meta.teams.b.short}<TeamCrest short={meta.teams.b.short} color={meta.teams.b.color} size={24} /></span>
        </div>
        <div className="py-2 text-center font-heading text-[15px] font-semibold">Squad</div>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="grid grid-cols-2 border-t border-line">
            <div className="flex min-w-0 items-center gap-2.5 border-r border-line px-3 py-2.5">
              {a[i] && <><PlayerPhoto name={a[i].name} size={36} /><span className="min-w-0"><span className="block truncate text-[13px] font-semibold">{a[i].name}</span><span className="block text-[11px] text-muted">{roleOf(a[i].role)}</span></span></>}
            </div>
            <div className="flex min-w-0 flex-row-reverse items-center gap-2.5 px-3 py-2.5 text-right">
              {b[i] && <><PlayerPhoto name={b[i].name} size={36} /><span className="min-w-0"><span className="block truncate text-[13px] font-semibold">{b[i].name}</span><span className="block text-[11px] text-muted">{roleOf(b[i].role)}</span></span></>}
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}
