import { describe, expect, it } from 'vitest';
import { SlidingWindow } from './limiter.js';

describe('SlidingWindow', () => {
  it('allows N hits per window, reports wait, and slides', () => {
    let t = 0;
    const w = new SlidingWindow(5, 10_000, () => t);
    for (let i = 0; i < 5; i++) {
      expect(w.hit('u')).toBe(0);
      t += 100;
    }
    const wait = w.hit('u');
    expect(wait).toBeGreaterThan(9_000);
    expect(wait).toBeLessThanOrEqual(10_000);
    t = 10_001; // the first hit (t=0) has aged out, the others have not
    expect(w.hit('u')).toBe(0);
    expect(w.hit('u')).toBeGreaterThan(0);
  });

  it('keys are independent and rejected hits do not extend the penalty', () => {
    let t = 0;
    const w = new SlidingWindow(1, 1_000, () => t);
    expect(w.hit('a')).toBe(0);
    expect(w.hit('b')).toBe(0);
    t = 500;
    expect(w.hit('a')).toBeGreaterThan(0);
    t = 1_001;
    expect(w.hit('a')).toBe(0); // only the accepted hit counted
  });

  it('sweep drops idle keys', () => {
    let t = 0;
    const w = new SlidingWindow(1, 1_000, () => t);
    w.hit('x');
    t = 5_000;
    w.sweep();
    expect(w.hit('x')).toBe(0);
  });
});
