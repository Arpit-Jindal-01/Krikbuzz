import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-4 animate-spin-slow rounded-full border-2 border-current border-t-transparent', className)}
    />
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
  block?: boolean;
  size?: 'md' | 'sm';
  icon?: ReactNode;
}

const styles: Record<Variant, string> = {
  primary: 'bg-gradient-to-r from-lime to-lime-deep text-[#1a1033] shadow-[0_10px_22px_-10px_rgb(150_220_69/0.9)] hover:brightness-105',
  secondary: 'bg-surface text-ink border border-line shadow-sm hover:bg-surface2',
  ghost: 'bg-transparent text-muted hover:text-ink',
  danger: 'bg-wicket/10 text-wicket border border-wicket/30 hover:bg-wicket/20',
};

export function Button({ variant = 'primary', loading, block, size = 'md', icon, className, children, disabled, ...rest }: Props) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 rounded-2xl font-heading font-semibold transition duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none disabled:active:scale-100',
        size === 'md' ? 'min-h-12 px-5 text-[15px]' : 'min-h-9 rounded-xl px-3.5 text-sm',
        block && 'w-full',
        styles[variant],
        className,
      )}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
}
