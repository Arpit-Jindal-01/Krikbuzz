export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const validateEmail = (v: string): string | null =>
  !v.trim() ? 'Enter your email' : EMAIL_RE.test(v.trim()) ? null : 'Enter a valid email address';

export const validatePassword = (v: string): string | null =>
  !v ? 'Enter a password' : v.length < 8 ? 'Use at least 8 characters' : null;

export const validateName = (v: string): string | null =>
  !v.trim() ? 'Enter your name' : v.trim().length > 50 ? 'Keep your name under 50 characters' : null;

export type Strength = { score: 0 | 1 | 2 | 3; label: 'WEAK' | 'FAIR' | 'STRONG' | '' };

/** Rough, honest strength hint: length and character variety. Not a security check. */
export function passwordStrength(v: string): Strength {
  if (!v) return { score: 0, label: '' };
  let pts = 0;
  if (v.length >= 8) pts++;
  if (v.length >= 12) pts++;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) pts++;
  if (/\d/.test(v)) pts++;
  if (/[^A-Za-z0-9]/.test(v)) pts++;
  if (v.length < 8 || pts <= 2) return { score: 1, label: 'WEAK' };
  return pts === 3 ? { score: 2, label: 'FAIR' } : { score: 3, label: 'STRONG' };
}
