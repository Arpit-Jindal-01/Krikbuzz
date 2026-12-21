import { describe, expect, it } from 'vitest';
import { validateEmail, validateName, validatePassword } from './validate';

describe('validate', () => {
  it('email', () => {
    expect(validateEmail('')).toBe('Enter your email');
    expect(validateEmail('nope')).toMatch(/valid/);
    expect(validateEmail('a@b')).toMatch(/valid/);
    expect(validateEmail(' rahul@example.com ')).toBeNull();
  });
  it('password', () => {
    expect(validatePassword('')).toBeTruthy();
    expect(validatePassword('short')).toMatch(/8/);
    expect(validatePassword('longenough')).toBeNull();
  });
  it('name', () => {
    expect(validateName('  ')).toBeTruthy();
    expect(validateName('Rahul')).toBeNull();
    expect(validateName('x'.repeat(51))).toBeTruthy();
  });
});
