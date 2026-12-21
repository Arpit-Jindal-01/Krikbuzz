import { useEffect, useRef, useState } from 'react';
import { describeBall } from '../lib/derive';
import { useMatch } from '../store/match';

/**
 * Screen-reader announcements for live balls. Visually hidden, polite (never interrupts), and
 * throttled: during a fast spell only the newest ball is read, at most once every 3 seconds.
 */
export function Announcer() {
  const [text, setText] = useState('');
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useMatch((m) => m.lastLiveSeq);

  useEffect(() => {
    if (seq == null) return;
    const speak = () => {
      const { balls, commentary } = useMatch.getState();
      const b = balls[balls.length - 1];
      if (!b) return;
      last.current = Date.now();
      const s = b.score;
      setText(`${commentary[b.seq]?.en ?? describeBall(b)} Score ${s.runs} for ${s.wkts}, ${s.overs} overs.`);
    };
    const wait = 3000 - (Date.now() - last.current);
    if (timer.current) clearTimeout(timer.current);
    if (wait <= 0) speak();
    else timer.current = setTimeout(speak, wait);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [seq]);

  return <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{text}</div>;
}
