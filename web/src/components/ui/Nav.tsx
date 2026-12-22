import { ChevronLeft, House, Radio, Sparkles, Target, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { useNav, type Tab } from '../../store/ui';

const TABS: { id: Tab; label: string; Icon: typeof House }[] = [
  { id: 'home', label: 'Home', Icon: House },
  { id: 'live', label: 'Live', Icon: Radio },
  { id: 'predict', label: 'Predict', Icon: Target },
  { id: 'fans', label: 'Fans', Icon: Users },
  { id: 'ask', label: 'Ask AI', Icon: Sparkles },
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
      <span aria-hidden="true" className="absolute left-0 top-0 h-[3px] w-1/5 transition-transform duration-300 ease-out" style={{ transform: `translateX(${idx * 100}%)` }}>
        <span className="mx-auto block h-full w-10 rounded-b-full bg-lime shadow-[0_0_14px_rgb(199_243_107/0.7)]" />
      </span>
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
                  active ? 'font-bold text-lime' : 'text-muted hover:text-ink',
                )}
              >
                <Icon size={21} strokeWidth={active ? 2.4 : 1.8} />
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
      className={cn('flex shrink-0 items-center gap-2 border-b border-line bg-surface px-4 pb-3 text-ink', className)}
      style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}
    >
      {onBack && (
        <button onClick={onBack} aria-label="Back" className="-ml-2 grid size-10 place-items-center rounded-full text-ink hover:bg-white/10 active:scale-95">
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
