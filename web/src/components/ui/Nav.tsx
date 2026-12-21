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
      className="relative z-20 shrink-0 border-t border-line bg-surface/95 backdrop-blur"
      style={{ paddingBottom: 'var(--safe-bottom)' }}
    >
      <span
        aria-hidden="true"
        className="absolute top-0 h-[3px] w-1/5 transition-transform duration-200 ease-out"
        style={{ transform: `translateX(${idx * 100}%)` }}
      >
        <span className="mx-auto block h-full w-8 rounded-b-full bg-lime shadow-[0_0_12px_rgb(199_243_107/0.7)]" />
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
                  'flex h-[58px] w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors active:scale-95',
                  active ? 'text-lime' : 'text-muted hover:text-ink',
                )}
              >
                <Icon size={21} strokeWidth={active ? 2.3 : 1.8} />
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
    <header className={cn('flex shrink-0 items-center gap-2 px-4 pb-3 pt-3', className)} style={{ paddingTop: 'calc(var(--safe-top) + 12px)' }}>
      {onBack && (
        <button onClick={onBack} aria-label="Back" className="-ml-2 grid size-10 place-items-center rounded-full text-ink hover:bg-elevated active:scale-95">
          <ChevronLeft size={22} />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-heading text-[17px] font-semibold">{title}</h1>
        {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}
