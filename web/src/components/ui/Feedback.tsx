import { CircleAlert, CircleCheck, Info, WifiOff, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/cn';
import { useLive } from '../../store/live';
import { useMatch } from '../../store/match';
import { useToasts } from '../../store/ui';
import { Button } from './Button';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('skeleton', className)} />;
}

export function LiveDot({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn('inline-block size-2 animate-pulse-live rounded-full bg-wicket', className)} />;
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="grid place-items-center px-8 py-14 text-center animate-fade-up">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl border border-line bg-elevated text-brand">{icon}</div>
      <h3 className="font-heading text-lg font-semibold">{title}</h3>
      <p className="mt-1.5 max-w-[26ch] text-sm text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="grid place-items-center px-8 py-12 text-center">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl border border-wicket/30 bg-wicket/10 text-wicket">
        <CircleAlert size={24} />
      </div>
      <h3 className="font-heading text-lg font-semibold">Something went wrong</h3>
      <p className="mt-1.5 max-w-[28ch] text-sm text-muted">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-5" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Portals into the phone frame so overlays never escape it on desktop. */
function Overlay({ children }: { children: ReactNode }) {
  const root = document.getElementById('frame-overlay');
  return root ? createPortal(children, root) : null;
}

export function ToastHost() {
  const { toasts, dismiss } = useToasts();
  return (
    <Overlay>
      <div
        aria-live="polite"
        className="pointer-events-none absolute inset-x-0 top-0 z-50 flex flex-col items-center gap-2 px-4"
        style={{ paddingTop: 'calc(var(--safe-top) + 12px)' }}
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex w-full max-w-sm animate-toast items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-sm shadow-[0_12px_30px_-10px_rgb(0_0_0/0.1)]',
              t.kind === 'error' && 'border-wicket/40 bg-elevated text-ink',
              t.kind === 'success' && 'border-success/40 bg-elevated text-ink',
              t.kind === 'info' && 'border-line bg-elevated text-ink',
            )}
          >
            {t.kind === 'error' ? <CircleAlert size={18} className="shrink-0 text-wicket" /> : t.kind === 'success' ? <CircleCheck size={18} className="shrink-0 text-success" /> : <Info size={18} className="shrink-0 text-brand" />}
            <span className="flex-1">{t.text}</span>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-muted hover:text-ink">
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </Overlay>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <Overlay>
      <div className="pointer-events-auto absolute inset-0 z-40 flex items-end animate-fade-in bg-[#17132b]/50" onClick={onClose}>
        <div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          className="max-h-[85%] w-full animate-sheet overflow-y-auto rounded-t-[28px] border border-line bg-surface p-5 outline-none"
          style={{ paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}
        >
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#cdc8e4]" />
          <h2 className="mb-3 font-heading text-lg font-semibold">{title}</h2>
          {children}
        </div>
      </div>
    </Overlay>
  );
}

const OFFLINE_TEXT = "Connection interrupted. Your last score is saved. We'll catch you up when you're back.";

export function ConnectionBanner() {
  const status = useLive((s) => s.status);
  const recovered = useLive((s) => s.justRecovered);
  const clear = useLive((s) => s.clearRecovered);
  useEffect(() => {
    if (!recovered) return;
    const t = setTimeout(clear, 3000);
    return () => clearTimeout(t);
  }, [recovered, clear]);

  const staleSince = useMatch((s) => s.staleSince);
  const rawDown = status === 'reconnecting' || status === 'offline' || staleSince != null;
  // A blip (server restart, tunnel switch) usually heals in a second or two: only warn if it lasts.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!rawDown) return setShown(false);
    const t = setTimeout(() => setShown(true), staleSince != null || status === 'offline' ? 0 : 3000);
    return () => clearTimeout(t);
  }, [rawDown, status, staleSince]);
  const down = rawDown && shown;
  if (!down && !recovered) return null;
  const savedAt = staleSince ? new Date(staleSince).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex animate-fade-up items-center gap-2.5 px-4 py-2.5 text-[13px] leading-snug',
        down ? 'bg-gold/15 text-gold' : 'bg-success/15 text-success',
      )}
    >
      {down ? <WifiOff size={16} className="shrink-0" /> : <CircleCheck size={16} className="shrink-0" />}
      <span>{down ? (savedAt ? `You're offline. Showing the scorecard saved at ${savedAt}.` : OFFLINE_TEXT) : "You're back! Match synced."}</span>
    </div>
  );
}
