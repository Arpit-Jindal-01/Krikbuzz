import { Skeleton } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { useMatch } from '../../store/match';

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[96px_1fr] gap-3 border-t border-line px-4 py-3 text-[14px] first:border-t-0">
      <div className="font-semibold">{k}</div>
      <div className="text-ink/80">{v}</div>
    </div>
  );
}

export function InfoTab() {
  const meta = useMatch((s) => s.meta);
  if (!meta) return <div className="space-y-3 px-4"><Skeleton className="h-28" /><Skeleton className="h-48" /></div>;
  const [series, ...rest] = meta.title.split(' · ');
  const start = meta.startsAt ? new Date(meta.startsAt) : null;
  const status = meta.status === 'live' ? 'In progress' : meta.status === 'completed' ? 'Completed' : 'Upcoming';
  return (
    <div className="space-y-3 px-4 pb-6">
      <Card className="overflow-hidden">
        <div className="bg-brand/10 px-4 py-2 text-[12px] font-bold uppercase tracking-wider text-brand">Match info</div>
        <Row k="Match" v={`${meta.teams.a.short} vs ${meta.teams.b.short}${rest.length ? `, ${rest.join(' · ')}` : ''}`} />
        <Row k="Series" v={series} />
        <Row k="Date" v={start ? start.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) : 'Today'} />
        {start && <Row k="Time" v={start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} />}
        <Row k="Venue" v={meta.venue} />
        <Row k="Format" v={`${meta.config.maxOvers} overs a side · ${meta.config.maxWickets} wickets`} />
        <Row k="Status" v={status} />
        <Row k="Type" v="DEMO DATA: a simulated match with real team names, so you can predict, chat and ask any time. Not a real fixture." />
      </Card>
      <Card className="overflow-hidden">
        <div className="bg-brand/10 px-4 py-2 text-[12px] font-bold uppercase tracking-wider text-brand">Teams</div>
        <Row k={meta.teams.a.short} v={`${meta.teams.a.name}, ${meta.teams.a.city}`} />
        <Row k={meta.teams.b.short} v={`${meta.teams.b.name}, ${meta.teams.b.city}`} />
      </Card>
    </div>
  );
}
