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
      className="relative z-20 shrink-0 border-t border-line bg-surface shadow-[0_-8px_24px_-16px_rgb(40_20_120/0.25)]"
      style={{ paddingBottom: 'var(--safe-bottom)' }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1/5 p-1 transition-transform duration-200 ease-out"
        style={{ transform: `translateX(${idx * 100}%)` }}
      >
        <span className="block h-full rounded-xl bg-gradient-to-b from-lime to-lime-deep shadow-[0_6px_14px_-6px_rgb(150_220_69/0.9)]" />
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
                  active ? 'text-[#1a1033]' : 'text-muted hover:text-ink',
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
    <header
      className={cn('flex shrink-0 items-center gap-2 rounded-b-[28px] bg-gradient-to-b from-brand to-brand-deep px-4 pb-5 text-white shadow-[0_12px_28px_-16px_rgb(74_33_214/0.8)]', className)}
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
