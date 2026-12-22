import { Eye, EyeOff } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | null;
  hint?: string;
  trailing?: ReactNode;
}

export function Input({ label, error, hint, trailing, className, id, ...rest }: FieldProps) {
  const auto = useId();
  const fid = id ?? auto;
  const desc = error ? `${fid}-err` : hint ? `${fid}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={fid} className="mb-1.5 block text-[13px] font-medium text-muted">
        {label}
      </label>
      <div
        className={cn(
          'flex items-center rounded-xl border bg-surface transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20',
          error ? 'border-wicket/70' : 'border-[rgb(255_255_255/0.14)]',
        )}
      >
        <input
          id={fid}
          aria-invalid={!!error || undefined}
          aria-describedby={desc}
          {...rest}
          className="h-12 min-w-0 flex-1 bg-transparent px-3.5 text-[15px] text-ink outline-none placeholder:text-muted/60"
        />
        {trailing}
      </div>
      {error ? (
        <p id={`${fid}-err`} role="alert" className="mt-1.5 text-[13px] text-wicket">
          {error}
        </p>
      ) : hint ? (
        <p id={`${fid}-hint`} className="mt-1.5 text-[12px] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function PasswordInput(props: Omit<FieldProps, 'type' | 'trailing'>) {
  const [show, setShow] = useState(false);
  return (
    <Input
      {...props}
      type={show ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          aria-pressed={show}
          className="grid size-11 place-items-center text-muted hover:text-ink"
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      }
    />
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50', checked ? 'bg-brand' : 'bg-[#cdc8e4]')}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 size-6 rounded-full shadow transition-transform duration-200',
          checked ? 'translate-x-5 bg-white' : 'translate-x-0 bg-white',
        )}
      />
    </button>
  );
}

export function Checkbox({ checked, onChange, children, error }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; error?: string | null }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="flex cursor-pointer items-start gap-2.5 text-[13px] text-muted">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" aria-invalid={!!error || undefined} />
        <span
          aria-hidden="true"
          className={cn(
            'mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border transition peer-focus-visible:outline-2 peer-focus-visible:outline-brand',
            checked ? 'border-brand bg-brand text-bg' : error ? 'border-wicket' : 'border-[rgb(255_255_255/0.3)] bg-surface',
          )}
        >
          {checked && (
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2.5 6.3 5 8.8l4.5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </span>
        <span>{children}</span>
      </label>
      {error && (
        <p role="alert" className="mt-1.5 text-[13px] text-wicket">
          {error}
        </p>
      )}
    </div>
  );
}
