export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const validateEmail = (v: string): string | null =>
  !v.trim() ? 'Enter your email' : EMAIL_RE.test(v.trim()) ? null : 'Enter a valid email address';

export const validatePassword = (v: string): string | null =>
  !v ? 'Enter a password' : v.length < 8 ? 'Use at least 8 characters' : null;

export const validateName = (v: string): string | null =>
  !v.trim() ? 'Enter your name' : v.trim().length > 50 ? 'Keep your name under 50 characters' : null;
