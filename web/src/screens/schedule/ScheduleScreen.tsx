import { CalendarX2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { api } from '../../lib/api';
import { ago } from '../../lib/time';
import type { RealMatch } from '../../store/real';
import { useNav } from '../../store/ui';

const utc = (iso: string) => new Date(/Z|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
const title = (n: string) => n.replace(/^tbc vs tbc,\s*/i, '');
const known = (v: string) => !!v && !/^tbc\b/i.test(v.trim());
const dayKey = (d: Date) => d.toDateString();
const dayLabel = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: '2-digit', year: 'numeric' }).replace(/,/g, '').toUpperCase().replace(/^(\w+) (\w+) (\d+) (\d+)$/, '$1, $2 $3 $4');

/** Upcoming real fixtures as one flat list under date bars, soonest first. */
export function ScheduleScreen() {
  const pop = useNav((n) => n.pop);
  const [data, setData] = useState<{ matches: RealMatch[]; updatedAt: number | null } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let off = false;
    api<{ enabled: boolean; matches: RealMatch[]; updatedAt: number | null }>('/api/real-matches/schedule')
      .then((r) => !off && setData({ matches: r.matches, updatedAt: r.updatedAt }))
      .catch(() => !off && setFailed(true));
    return () => { off = true; };
  }, []);

  const days = useMemo(() => {
    const out: { key: string; date: Date; items: RealMatch[] }[] = [];
    for (const m of data?.matches ?? []) {
      const d = utc(m.date);
      if (Number.isNaN(d.getTime())) continue;
      const last = out[out.length - 1];
      if (last && last.key === dayKey(d)) last.items.push(m);
      else out.push({ key: dayKey(d), date: d, items: [m] });
    }
    return out;
  }, [data]);

  const today = dayKey(new Date());
  return (
    <>
      <TopBar onBack={pop} title="Cricket Schedule" subtitle="Upcoming matches" />
      <div className="scroll-y flex-1 pb-6">
        {!data && !failed && <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}
        {failed && <EmptyState icon={<CalendarX2 size={24} />} title="Couldn't load the schedule" body="Check your connection and open this page again." />}
        {data && !days.length && <EmptyState icon={<CalendarX2 size={24} />} title="No upcoming matches listed" body="Fixtures appear here as soon as the data provider publishes them." />}
        {days.length > 0 && (
          <div className="bg-surface">
            {days.map((d) => (
              <section key={d.key}>
                <h2 className="bg-elevated px-4 py-2 font-heading text-[12px] font-bold uppercase tracking-wide text-ink/80">{dayLabel(d.date)}</h2>
                {d.items.map((m) => (
                  <div key={m.id} className="flex items-start justify-between gap-4 border-b border-line px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold leading-snug">{title(m.name)}</div>
                      {known(m.venue) && <div className="mt-0.5 truncate text-[12px] text-muted">{m.venue}</div>}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-[14px] font-medium">{utc(m.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{dayKey(d.date) === today && <span className="text-muted"> (Today)</span>}</div>
                      <div className="mt-0.5 text-[11px] uppercase text-muted">{m.format || 'Match'}</div>
                    </div>
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
        {data?.updatedAt && days.length > 0 && <p className="px-4 pt-2 text-[11px] text-muted">Fixtures updated {ago(data.updatedAt)}. Times are in your local time.</p>}
      </div>
    </>
  );
}
