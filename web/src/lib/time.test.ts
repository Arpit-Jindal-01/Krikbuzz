import { describe, expect, it } from 'vitest';
import { ago } from './time';

describe('ago', () => {
  const now = 1_000_000_000_000;
  it('formats relative times', () => {
    expect(ago(now - 3_000, now)).toBe('just now');
    expect(ago(now - 42_000, now)).toBe('42s ago');
    expect(ago(now - 5 * 60_000, now)).toBe('5m ago');
    expect(ago(now - 3 * 3_600_000, now)).toBe('3h ago');
    expect(ago(now + 5_000, now)).toBe('just now');
  });
});
