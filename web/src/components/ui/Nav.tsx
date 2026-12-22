import { ChevronLeft, House, CircleHelp, Radio, Target, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { useNav, type Tab } from '../../store/ui';

const TABS: { id: Tab; label: string; Icon: typeof House }[] = [
  { id: 'home', label: 'Home', Icon: House },
  { id: 'live', label: 'Live', Icon: Radio },
  { id: 'predict', label: 'Predict', Icon: Target },
  { id: 'fans', label: 'Fans', Icon: Users },
  { id: 'ask', label: 'Ask', Icon: CircleHelp },
];

export function TabBar() {
  const tab = useNav((s) => s.tab);
  const go = useNav((s) => s.go);
  const idx = TABS.findIndex((t) => t.id === tab);
  return (
    <nav
      aria-label="Main"
      className="relative z-20 shrink-0 border-t border-line bg-surface shadow-[0_-1px_0_rgb(0_0_0/0.04)]"
      style={{ paddingBottom: 'var(--safe-bottom)' }}
    >
      <ul className="grid grid-cols-5">
        {TABS.map(({ id, label, Icon }) => {
          const active = id === tab;
          return (
            <li key={id}>
              <button
                onClick={() => go(id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative z-10 flex h-[58px] w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:scale-95',
                  active ? 'font-bold text-ink' : 'text-muted hover:text-ink',
                )}
              >
                <Icon size={21} strokeWidth={active ? 2.6 : 1.8} fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.12 : 0} />
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function TopBar({ title, subtitle, onBack, right, className }: { title: ReactNode; subtitle?: ReactNode; onBack?: () => void; right?: ReactNode; className?: string }) {
  return (
    <header
      className={cn('flex shrink-0 items-center gap-2 bg-brand px-4 pb-3 text-white', className)}
      style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}
    >
      {onBack && (
        <button onClick={onBack} aria-label="Back" className="-ml-2 grid size-10 place-items-center rounded-full text-white hover:bg-white/15 active:scale-95">
          <ChevronLeft size={22} />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-heading text-[19px] font-semibold">{title}</h1>
        {subtitle && <p className="truncate text-xs text-white/70">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}
