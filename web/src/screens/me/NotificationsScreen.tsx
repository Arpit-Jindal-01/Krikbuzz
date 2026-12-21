import { Bell, CheckCheck, Flag, Target, TrendingUp, Zap } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { EmptyState } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { Chip } from '../../components/ui/Surface';
import { cn } from '../../lib/cn';
import { ago } from '../../lib/time';
import { useNotifs, type NotifKind } from '../../store/notifs';
import { useNav } from '../../store/ui';

const ICON: Record<NotifKind, ReactNode> = {
  wicket: <Zap size={16} />, boundary: <Flag size={16} />, prediction: <Target size={16} />, rank: <TrendingUp size={16} />, match: <Bell size={16} />,
};
const TONE: Record<NotifKind, string> = {
  wicket: 'bg-wicket/15 text-wicket', boundary: 'bg-brand/15 text-brand', prediction: 'bg-success/15 text-success', rank: 'bg-[#f0a21a]/20 text-[#b9770e]', match: 'bg-elevated text-muted',
};
const FILTERS: { id: 'all' | NotifKind; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'wicket', label: 'Wickets' }, { id: 'boundary', label: 'Boundaries' }, { id: 'prediction', label: 'Predictions' }, { id: 'rank', label: 'Rank' },
];

export function NotificationsScreen() {
  const { items, unread, markAllRead, clear } = useNotifs();
  const pop = useNav((s) => s.pop);
  const [filter, setFilter] = useState<'all' | NotifKind>('all');
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  const shown = filter === 'all' ? items : items.filter((n) => n.kind === filter);

  return (
    <>
      <TopBar
        title="Notifications"
        subtitle={unread ? `${unread} unread` : 'All caught up'}
        onBack={pop}
        right={
          <button onClick={markAllRead} disabled={!unread} aria-label="Mark all as read" className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40 active:scale-95">
            <CheckCheck size={15} /> Mark all read
          </button>
        }
      />
      <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto px-4 pb-1 pt-4" role="group" aria-label="Filter">
        {FILTERS.map((f) => <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</Chip>)}
      </div>
      <div className="scroll-y flex-1 px-4 pb-8 pt-3">
        {shown.length === 0 ? (
          <EmptyState icon={<Bell size={26} />} title={filter === 'all' ? 'Nothing yet' : 'Nothing here'} body="Wickets, boundaries and your prediction results show up here as the match happens." />
        ) : (
          <ul className="flex flex-col gap-2">
            {shown.map((n) => (
              <li key={n.id} className={cn('flex items-start gap-3 rounded-2xl border bg-surface p-3.5', n.read ? 'border-line' : 'border-brand/30 shadow-[0_6px_18px_-12px_rgb(108_63_245/0.5)]')}>
                <span className={cn('mt-0.5 grid size-9 shrink-0 place-items-center rounded-full', TONE[n.kind])}>{ICON[n.kind]}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[14px] font-semibold leading-snug">{n.title}</span>
                    <span className="shrink-0 text-[11px] text-muted">{ago(n.ts)}</span>
                  </div>
                  <p className="mt-0.5 text-[13px] leading-snug text-muted">{n.body}</p>
                </div>
                {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
              </li>
            ))}
          </ul>
        )}
        {items.length > 0 && <button onClick={clear} className="mx-auto mt-6 block text-xs font-medium text-muted underline">Clear all</button>}
      </div>
    </>
  );
}
