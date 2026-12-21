import { Mail, UserRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Stadium } from '../components/Stadium';
import { Button } from '../components/ui/Button';
import { Checkbox, Input, PasswordInput } from '../components/ui/Fields';
import { Logo } from '../components/ui/Logo';
import { ApiError } from '../lib/api';
import { validateEmail, validateName, validatePassword } from '../lib/validate';
import { useAuth } from '../store/auth';

type Errors = Partial<Record<'name' | 'email' | 'password' | 'terms' | 'form', string>>;

export function Auth({ initial = 'signin' }: { initial?: 'signin' | 'signup' }) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initial);
  const { login, signup } = useAuth();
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
      if (signupMode) await signup(name.trim(), email.trim(), password);
      else await login(email.trim(), password);
    } catch (err) {
      const a = err as ApiError;
      if (a.code === 'email_taken') setErrors({ email: 'That email is already registered. Try signing in.' });
      else if (a.code === 'invalid_credentials') setErrors({ form: 'Wrong email or password. Please try again.' });
      else if (a.code === 'validation_error') setErrors({ form: a.message });
      else setErrors({ form: a.message || 'Something went wrong. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="on-brand relative flex flex-1 flex-col overflow-hidden">
      <Stadium specks={false} rigs={false} />
      <form key={mode} onSubmit={submit} noValidate className="scroll-y relative flex flex-1 flex-col px-6 animate-fade-up" style={{ paddingTop: 'calc(var(--safe-top) + 36px)' }}>
        <Logo size="md" className="mb-7" />
        <h1 className="text-center font-heading text-[28px] font-bold">{signupMode ? 'Create Account' : 'Welcome Back'}</h1>
        <p className="mb-7 mt-1.5 text-center text-sm text-muted">
          {signupMode ? 'Join the community & start predicting' : 'Sign in to join the live cricket action'}
        </p>

        <div className="flex flex-col gap-4">
          {signupMode && (
            <Input label="Full Name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} placeholder="Rahul Sharma" trailing={<UserRound size={18} className="mr-3.5 text-muted" />} />
          )}
          <Input label="Email Address" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} placeholder="you@example.com" trailing={<Mail size={18} className="mr-3.5 text-muted" />} />
          <PasswordInput
            label="Password"
            autoComplete={signupMode ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
            hint={signupMode ? 'At least 8 characters' : undefined}
            placeholder="••••••••"
          />
          {signupMode && (
            <Checkbox checked={terms} onChange={setTerms} error={errors.terms}>
              I agree to the <span className="text-brand">Terms</span> &amp; <span className="text-brand">Privacy Policy</span>
            </Checkbox>
          )}
        </div>

        {errors.form && (
          <p role="alert" className="mt-4 rounded-xl border border-wicket/30 bg-wicket/10 px-3.5 py-2.5 text-[13px] text-wicket">
            {errors.form}
          </p>
        )}

        <Button type="submit" block loading={busy} className="mt-6">
          {busy ? (signupMode ? 'Creating account…' : 'Signing in…') : signupMode ? 'Create Account' : 'Sign In'}
        </Button>

        <p className="mt-auto pb-[calc(var(--safe-bottom)+22px)] pt-7 text-center text-sm text-muted">
          {signupMode ? 'Already have an account? ' : "Don't have an account? "}
          <button type="button" onClick={() => switchMode(signupMode ? 'signin' : 'signup')} className="font-semibold text-brand">
            {signupMode ? 'Log In' : 'Sign Up'}
          </button>
        </p>
      </form>
    </div>
  );
}
