import { describe, expect, it } from 'vitest';
import { passwordStrength, validateEmail, validateName, validatePassword } from './validate';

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
  it('strength', () => {
    expect(passwordStrength('').label).toBe('');
    expect(passwordStrength('short').label).toBe('WEAK');
    expect(passwordStrength('alllowercase').label).toBe('WEAK');
    expect(passwordStrength('Password12').label).toBe('FAIR');
    expect(passwordStrength('Str0ng!Passw0rd').label).toBe('STRONG');
  });
});
