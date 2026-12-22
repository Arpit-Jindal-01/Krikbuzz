import { Mail, UserRound } from 'lucide-react';
import { useState, type CSSProperties, type FormEvent } from 'react';
import { Stadium } from '../components/Stadium';
import { Button } from '../components/ui/Button';
import { Checkbox, Input, PasswordInput } from '../components/ui/Fields';
import { Logo } from '../components/ui/Logo';
import { ApiError } from '../lib/api';
import { cn } from '../lib/cn';
import { passwordStrength, validateEmail, validateName, validatePassword } from '../lib/validate';
import { useAuth } from '../store/auth';

const DEMO_EMAIL = 'demo@krikbuzz.live';
const DEMO_PASSWORD = 'demo-fan-2026';

type Errors = Partial<Record<'name' | 'email' | 'password' | 'terms' | 'form', string>>;

const HEADER: Record<'signin' | 'signup', CSSProperties> = {
  signin: { background: 'linear-gradient(180deg,#1b2735 0%,#111a25 55%,#090e16 100%)' },
  signup: { background: 'radial-gradient(70% 90% at 100% 0%,rgba(199,243,107,0.22) 0%,rgba(199,243,107,0) 70%),linear-gradient(180deg,#1b2735 0%,#111a25 60%,#090e16 100%)' },
};

function Strength({ value }: { value: string }) {
  const s = passwordStrength(value);
  if (!s.label) return <p className="mt-1.5 text-[12px] text-muted">At least 8 characters</p>;
  const color = s.score === 1 ? 'bg-wicket' : s.score === 2 ? 'bg-[#f0a21a]' : 'bg-success';
  return (
    <div className="mt-2 flex items-center gap-2.5" aria-live="polite">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-elevated">
        <div className={cn('h-full origin-left rounded-full transition-transform duration-300', color)} style={{ transform: `scaleX(${s.score / 3})`, width: '100%' }} />
      </div>
      <span className={cn('text-[11px] font-bold tracking-wider', s.score === 1 ? 'text-wicket' : s.score === 2 ? 'text-gold' : 'text-success')}>{s.label}</span>
    </div>
  );
}

export function Auth({ initial = 'signin' }: { initial?: 'signin' | 'signup' }) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initial);
  const { login, signup, continueAsGuest } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const signupMode = mode === 'signup';

  const switchMode = (m: typeof mode) => {
    setMode(m);
    setErrors({});
  };

  const validate = (): Errors => {
    const e: Errors = {};
    if (signupMode) e.name = validateName(name) ?? undefined;
    e.email = validateEmail(email) ?? undefined;
    e.password = (signupMode ? validatePassword(password) : password ? null : 'Enter your password') ?? undefined;
    if (signupMode && !terms) e.terms = 'Please accept the terms to continue';
    return e;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setBusy(true);
    try {
      if (signupMode) await signup(name.trim(), email.trim().toLowerCase(), password);
      else await login(email.trim().toLowerCase(), password);
    } catch (err) {
      const a = err as ApiError;
      if (a.code === 'email_taken') setErrors({ email: 'That email is already registered. Try signing in.' });
      else if (a.code === 'invalid_credentials') setErrors({ form: 'Wrong email or password. Please try again.' });
      else setErrors({ form: a.message || 'Something went wrong. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#090e16]">
      <div className="on-brand relative shrink-0 overflow-hidden pb-9" style={{ ...HEADER[mode], paddingTop: 'calc(var(--safe-top) + 30px)' }}>
        <div className="absolute inset-0 opacity-40"><Stadium specks={false} rigs={false} className="!bg-transparent" /></div>
        <Logo size="lg" className="relative" />
      </div>

      <form key={mode} onSubmit={submit} noValidate className="scroll-y relative -mt-5 flex flex-1 animate-fade-up flex-col rounded-t-[28px] border-t border-line bg-surface px-6 pt-7 text-ink">
        <h1 className="text-center font-heading text-[26px] font-bold">{signupMode ? 'Create Account' : 'Welcome Back'}</h1>
        <p className="mb-6 mt-1 text-center text-[13px] text-muted">
          {signupMode ? 'Join the live cricket community' : 'Sign in to join the live cricket arena'}
        </p>

        <div className="flex flex-col gap-4">
          {signupMode && (
            <Input label="Full Name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} placeholder="Rahul Sharma" trailing={<UserRound size={18} className="mr-3.5 text-muted" />} />
          )}
          <Input label="Email Address" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} placeholder="you@example.com" trailing={<Mail size={18} className="mr-3.5 text-muted" />} />
          <div>
            <PasswordInput
              label="Password"
              autoComplete={signupMode ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              placeholder="••••••••"
            />
            {signupMode && !errors.password && <Strength value={password} />}
          </div>
          {signupMode && (
            <Checkbox checked={terms} onChange={setTerms} error={errors.terms}>
              I agree to the <span className="font-medium text-brand">Rules of Play</span> &amp; <span className="font-medium text-brand">Privacy Policy</span>
            </Checkbox>
          )}
        </div>

        {errors.form && (
          <p role="alert" className="mt-4 rounded-xl border border-wicket/30 bg-wicket/10 px-3.5 py-2.5 text-[13px] text-wicket">
            {errors.form}
          </p>
        )}

        <Button type="submit" block loading={busy} className="mt-6 uppercase tracking-wide">
          {busy ? (signupMode ? 'Creating account…' : 'Signing in…') : signupMode ? 'Create Account' : 'Sign In'}
        </Button>

        {!signupMode && (
          <button
            type="button"
            onClick={() => { setEmail(DEMO_EMAIL); setPassword(DEMO_PASSWORD); setErrors({}); }}
            className="mt-4 rounded-xl border border-dashed border-brand/40 bg-brand/5 px-3.5 py-2.5 text-left text-[12.5px] leading-snug text-ink active:scale-[0.99]"
          >
            <span className="font-semibold text-brand">Try the demo account</span> · tap to fill in<br />
            <span className="font-mono text-muted">{DEMO_EMAIL} / {DEMO_PASSWORD}</span>
          </button>
        )}

        <button type="button" onClick={continueAsGuest} className="mt-4 h-11 rounded-full border border-[rgb(255_255_255/0.14)] text-[14px] font-semibold text-ink active:scale-[0.98]">
          Just want the score? Continue as guest
        </button>

        <p className="mt-auto pb-[calc(var(--safe-bottom)+20px)] pt-6 text-center text-sm text-muted">
          {signupMode ? 'Already have an account? ' : "Don't have an account? "}
          <button type="button" onClick={() => switchMode(signupMode ? 'signin' : 'signup')} className="font-semibold text-brand">
            {signupMode ? 'Log In' : 'Sign Up'}
          </button>
        </p>
      </form>
    </div>
  );
}
