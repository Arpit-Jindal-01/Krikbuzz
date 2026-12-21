import { PlayerPhoto } from '../../components/ui/Player';
import { CalendarClock, MapPin } from 'lucide-react';
import { TeamCrest } from '../../components/ui/Cricket';
import { Skeleton } from '../../components/ui/Feedback';
import { Card, SectionTitle } from '../../components/ui/Surface';
import { useMatch } from '../../store/match';

export function InfoTab() {
  const { meta, squads } = useMatch();
  if (!meta) return <div className="space-y-3 px-4"><Skeleton className="h-28" /><Skeleton className="h-48" /></div>;
  return (
    <div className="space-y-4 px-4 pb-6">
      <Card className="p-4">
        <h2 className="font-heading text-lg font-semibold">{meta.title}</h2>
        <p className="mt-2 flex items-center gap-2 text-sm text-muted"><MapPin size={15} /> {meta.venue}</p>
        {meta.startsAt && (
          <p className="mt-1.5 flex items-center gap-2 text-sm text-muted">
            <CalendarClock size={15} /> {new Date(meta.startsAt).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </p>
        )}
        <p className="mt-1.5 text-sm text-muted">{meta.config.maxOvers} overs a side · {meta.status}</p>
      </Card>
      {[meta.teams.a, meta.teams.b].map((t) => (
        <section key={t.id}>
          <SectionTitle>{t.name} squad</SectionTitle>
          <Card className="divide-y divide-line/60">
            <div className="flex items-center gap-3 p-3.5">
              <TeamCrest short={t.short} color={t.color} size={32} />
              <div className="text-sm text-muted">{t.city}</div>
            </div>
            {(squads?.[t.id] ?? []).map((p) => (
              <div key={p.name} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                <span className="flex min-w-0 items-center gap-2.5"><PlayerPhoto name={p.name} size={32} /><span className="truncate font-medium">{p.name}</span></span>
                <span className="ml-3 shrink-0 text-xs capitalize text-muted">{p.role.replace('_', ' ')}</span>
              </div>
            ))}
          </Card>
        </section>
      ))}
    </div>
  );
}
