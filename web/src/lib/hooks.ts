import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from '../store/fx';
import { useSettings } from '../store/ui';

const motionOff = () => useSettings.getState().lite || prefersReducedMotion();

/** Re-renders every `ms` so countdowns stay live without any per-second server traffic. */
export function useNow(ms = 250): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Eases a number toward `value` (350-700ms). The final value is always exact and set immediately when motion is off. */
export function useCountUp(value: number, ms = 600): number {
  const [v, setV] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (motionOff() || from.current === value) {
      from.current = value;
      setV(value);
      return;
    }
    const a = from.current;
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setV(Math.round(a + (value - a) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, ms]);
  return v;
}

/** FLIP: when keyed children change order, animate each from its old position to its new one (transform only). */
export function useFlip<T extends HTMLElement>(keys: string[]) {
  const refs = useRef(new Map<string, T>());
  const prev = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const next = new Map<string, number>();
    refs.current.forEach((el, k) => next.set(k, el.getBoundingClientRect().top));
    if (!motionOff()) {
      refs.current.forEach((el, k) => {
        const before = prev.current.get(k);
        const dy = before == null ? 0 : before - (next.get(k) ?? 0);
        if (!dy) return;
        el.style.transition = 'none';
        el.style.transform = `translateY(${dy}px)`;
        requestAnimationFrame(() => {
          el.style.transition = 'transform 420ms cubic-bezier(0.16, 1, 0.3, 1)';
          el.style.transform = '';
        });
      });
    }
    prev.current = next;
  }, [keys.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  return (key: string) => (el: T | null) => {
    if (el) refs.current.set(key, el);
    else refs.current.delete(key);
  };
}

export type { ReactNode };
