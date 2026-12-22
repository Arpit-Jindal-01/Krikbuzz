import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

export function Card({ className, tone = 'surface', ...rest }: HTMLAttributes<HTMLDivElement> & { tone?: 'surface' | 'elevated' | 'brand' | 'dark' }) {
  return (
    <div
      {...rest}
      className={cn(
        'rounded-[10px] border',
        tone === 'surface' && 'border-line bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.06)]',
        tone === 'elevated' && 'border-line bg-elevated',
        tone === 'brand' && 'border-brand/25 bg-brand/10',
        tone === 'dark' && 'border-transparent bg-night text-white shadow-[0_14px_30px_-14px_rgb(23_19_43/0.7)]',
        className,
      )}
    />
  );
}

export function Chip({ active, children, onClick, className }: { active?: boolean; children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition active:scale-[0.97]',
        active ? 'border-brand bg-brand text-bg' : 'border-line bg-surface text-muted hover:text-ink',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between">
      <h2 className="font-heading text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{children}</h2>
      {action}
    </div>
  );
}
