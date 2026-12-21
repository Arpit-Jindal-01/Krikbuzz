import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

export function Card({ className, tone = 'surface', ...rest }: HTMLAttributes<HTMLDivElement> & { tone?: 'surface' | 'elevated' | 'lime' }) {
  return (
    <div
      {...rest}
      className={cn(
        'rounded-[16px] border',
        tone === 'surface' && 'border-line bg-surface',
        tone === 'elevated' && 'border-line bg-elevated',
        tone === 'lime' && 'border-lime/40 bg-lime/10',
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
        active ? 'border-lime bg-lime text-bg' : 'border-line bg-surface text-muted hover:text-ink',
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
